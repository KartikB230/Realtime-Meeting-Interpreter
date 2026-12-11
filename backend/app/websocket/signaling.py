"""
WebSocket endpoint used for everything real-time (Section 3.2):
  - joining a room / announcing presence
  - relaying WebRTC SDP offers/answers and ICE candidates between peers
  - broadcasting participant preference changes
  - carrying caption input (Milestone M1/M2: typed/recognized text standing
    in for streaming ASR) through the translation pipeline and back out as
    per-participant captions + TTS metadata/audio (Section 6 routing)

One WebSocket connection per participant, scoped to one meeting:
    ws://<host>:<port>/ws/{meeting_id}/{participant_id}
"""
from __future__ import annotations

import asyncio
import json
from typing import Dict, Tuple

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.meetings.manager import meeting_manager
from app.translation.pipeline import pipeline

router = APIRouter()

# Grace periods before marking disconnected / evicting on unintentional drops
# (prevents React StrictMode double-mounts, page refreshes, and brief mobile
# Wi-Fi drops from destroying meetings or removing active participants).
_DISCONNECT_STATUS_DELAY_S = 3.0
_EVICT_PARTICIPANT_DELAY_S = 45.0


class ConnectionManager:
    """Tracks live WebSocket connections per meeting so messages can be
    relayed to specific participants or broadcast to everyone else."""

    def __init__(self) -> None:
        self._rooms: Dict[str, Dict[str, WebSocket]] = {}
        self._cleanup_tasks: Dict[Tuple[str, str], asyncio.Task] = {}

    def cancel_cleanup(self, meeting_id: str, participant_id: str) -> None:
        key = (meeting_id.upper(), participant_id)
        task = self._cleanup_tasks.pop(key, None)
        if task and not task.done():
            task.cancel()

    async def connect(self, meeting_id: str, participant_id: str, ws: WebSocket) -> None:
        await ws.accept()
        key = meeting_id.upper()
        self.cancel_cleanup(key, participant_id)
        self._rooms.setdefault(key, {})[participant_id] = ws

    def disconnect(self, meeting_id: str, participant_id: str, ws: WebSocket) -> bool:
        """
        Remove `ws` only if it is still the active connection for `participant_id`.
        Returns True if the participant now has no active socket.
        """
        key = meeting_id.upper()
        room = self._rooms.get(key)
        if not room:
            return True
        if room.get(participant_id) is ws:
            room.pop(participant_id, None)
            if not room:
                self._rooms.pop(key, None)
            return True
        return participant_id not in room

    def is_connected(self, meeting_id: str, participant_id: str) -> bool:
        return participant_id in self._rooms.get(meeting_id.upper(), {})

    async def send_to(self, meeting_id: str, participant_id: str, message: dict) -> None:
        ws = self._rooms.get(meeting_id.upper(), {}).get(participant_id)
        if ws is None:
            return
        try:
            await ws.send_text(json.dumps(message))
        except Exception:
            self.disconnect(meeting_id, participant_id, ws)

    async def broadcast(self, meeting_id: str, message: dict, exclude: str | None = None) -> None:
        payload = json.dumps(message)
        for pid, ws in list(self._rooms.get(meeting_id.upper(), {}).items()):
            if pid != exclude:
                try:
                    await ws.send_text(payload)
                except Exception:
                    self.disconnect(meeting_id, pid, ws)

    def schedule_cleanup(self, meeting_id: str, participant_id: str) -> None:
        key = (meeting_id.upper(), participant_id)
        self.cancel_cleanup(meeting_id, participant_id)

        async def _grace_period() -> None:
            try:
                await asyncio.sleep(_DISCONNECT_STATUS_DELAY_S)
                if self.is_connected(meeting_id, participant_id):
                    return
                updated = await meeting_manager.set_participant_connected(
                    meeting_id, participant_id, False
                )
                if updated is not None:
                    await self.broadcast(
                        meeting_id,
                        {
                            "type": "participant_status",
                            "participant_id": participant_id,
                            "connected": False,
                        },
                    )

                await asyncio.sleep(_EVICT_PARTICIPANT_DELAY_S)
                if self.is_connected(meeting_id, participant_id):
                    return
                removed = await meeting_manager.leave_meeting(meeting_id, participant_id)
                if removed:
                    await self.broadcast(
                        meeting_id,
                        {"type": "participant_left", "participant_id": participant_id},
                    )
            except asyncio.CancelledError:
                return
            finally:
                self._cleanup_tasks.pop(key, None)

        self._cleanup_tasks[key] = asyncio.create_task(_grace_period())


connections = ConnectionManager()


@router.websocket("/ws/{meeting_id}/{participant_id}")
async def meeting_socket(ws: WebSocket, meeting_id: str, participant_id: str):
    meeting_id = meeting_id.strip().upper()
    meeting = await meeting_manager.get_meeting(meeting_id)
    if meeting is None or participant_id not in meeting.participants:
        await ws.close(code=4404)
        return

    await connections.connect(meeting_id, participant_id, ws)
    participant = await meeting_manager.set_participant_connected(
        meeting_id, participant_id, True
    )
    if participant is not None:
        await connections.broadcast(
            meeting_id,
            {"type": "participant_joined", "participant": participant.model_dump()},
            exclude=participant_id,
        )

    explicit_leave = False

    try:
        while True:
            raw = await ws.receive_text()
            message = json.loads(raw)
            msg_type = message.get("type")

            # --- WebRTC signaling relay (Milestone M4) ---
            if msg_type in ("webrtc_offer", "webrtc_answer", "webrtc_ice"):
                target = message.get("to")
                if target:
                    await connections.send_to(
                        meeting_id,
                        target,
                        {**message, "from": participant_id},
                    )

            # --- Preference updates (Milestone M5) ---
            elif msg_type == "update_preferences":
                updated = await meeting_manager.update_preferences(
                    meeting_id, participant_id, message.get("preferences", {})
                )
                if updated:
                    await connections.broadcast(
                        meeting_id,
                        {"type": "preferences_updated", "participant": updated.model_dump()},
                    )

            # --- Interim streaming speech (Milestone M2) ---
            elif msg_type == "interim_speech":
                meeting = await meeting_manager.get_meeting(meeting_id)
                if meeting:
                    speaker = meeting.participants.get(participant_id)
                    speaker_name = speaker.display_name if speaker else "Speaker"
                    await connections.broadcast(
                        meeting_id,
                        {
                            "type": "interim_caption",
                            "from": participant_id,
                            "speaker_name": speaker_name,
                            "text": message.get("text", ""),
                        },
                        exclude=participant_id,
                    )

            # --- Caption/translation pipeline input (Milestone M1/M2/M5/M6) ---
            elif msg_type == "caption_input":
                meeting = await meeting_manager.get_meeting(meeting_id)
                if meeting is None:
                    continue
                speaker = meeting.participants.get(participant_id)
                if speaker is None:
                    continue

                raw_text = message.get("text", "")
                if not raw_text.strip():
                    continue

                listeners = [
                    {
                        "id": p.id,
                        "target_language": p.preferences.target_language,
                        "caption_choice": p.preferences.caption_choice,
                        "voice": p.preferences.voice,
                        "audio_enabled": p.preferences.audio_enabled,
                    }
                    for p in meeting.participants.values()
                    if p.id != participant_id and p.preferences.captions_enabled
                ]

                routed, translation = await pipeline.process_typed_caption(
                    speaker_id=participant_id,
                    source_language=message.get(
                        "source_language", speaker.preferences.source_language
                    ),
                    text=raw_text,
                    listeners=listeners,
                )

                for item in routed:
                    await connections.send_to(
                        meeting_id,
                        item.participant_id,
                        {
                            "type": "caption_output",
                            "from": participant_id,
                            "speaker_name": speaker.display_name,
                            "text": item.caption_text,
                            "secondary_text": item.secondary_text,
                            "secondary_tts_text": translation.text_hi if item.secondary_text else None,
                            "secondary_tts_voice": "hi-IN" if item.secondary_text else None,
                            "caption_choice": item.caption_choice,
                            "tts_text": item.tts_text,
                            "tts_voice": item.tts_voice,
                            "latency_ms": item.latency_ms,
                            "audio": (
                                {
                                    "audio_base64": item.audio.audio_base64,
                                    "mime_type": item.audio.mime_type,
                                    "voice": item.audio.voice,
                                }
                                if item.audio
                                else None
                            ),
                        },
                    )

                self_primary, self_secondary, self_tts_text, self_tts_voice = (
                    pipeline.resolve_speaker_echo(
                        translation,
                        speaker.preferences.model_dump(),
                        raw_text,
                    )
                )
                await connections.send_to(
                    meeting_id,
                    participant_id,
                    {
                        "type": "caption_echo",
                        "from": participant_id,
                        "speaker_name": speaker.display_name,
                        "text": self_primary,
                        "secondary_text": self_secondary,
                        "secondary_tts_text": translation.text_hi if self_secondary else None,
                        "secondary_tts_voice": "hi-IN" if self_secondary else None,
                        "caption_choice": speaker.preferences.caption_choice,
                        "tts_text": self_tts_text,
                        "tts_voice": self_tts_voice,
                        "original_text": raw_text,
                    },
                )

            elif msg_type == "leave":
                explicit_leave = True
                break

    except WebSocketDisconnect:
        pass
    finally:
        no_active_socket = connections.disconnect(meeting_id, participant_id, ws)
        if explicit_leave:
            connections.cancel_cleanup(meeting_id, participant_id)
            if no_active_socket:
                await meeting_manager.leave_meeting(meeting_id, participant_id)
                await connections.broadcast(
                    meeting_id,
                    {"type": "participant_left", "participant_id": participant_id},
                )
        elif no_active_socket:
            connections.schedule_cleanup(meeting_id, participant_id)
