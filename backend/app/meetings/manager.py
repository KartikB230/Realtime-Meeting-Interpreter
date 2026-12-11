"""
In-memory meeting/session manager (M0-M5 storage layer).

This is intentionally a plain Python dict guarded by an asyncio lock rather
than Redis/Postgres -- Section 11 of the technical plan explicitly recommends
starting with in-memory state and only moving to Redis/Postgres once the
prototype needs multi-process or persistent storage (Milestone M9+).
"""
from __future__ import annotations

import asyncio
from typing import Dict, Optional

from pydantic import ValidationError

from app.meetings.models import Meeting, Participant, ParticipantPreferences


class MeetingManager:
    def __init__(self) -> None:
        self._meetings: Dict[str, Meeting] = {}
        self._lock = asyncio.Lock()

    async def create_meeting(self, host_name: str) -> tuple[Meeting, Participant]:
        async with self._lock:
            meeting = Meeting()
            host = Participant(display_name=host_name, is_host=True)
            meeting.host_id = host.id
            meeting.add_participant(host)
            self._meetings[meeting.id] = meeting
            return meeting, host

    async def get_meeting(self, meeting_id: str) -> Optional[Meeting]:
        async with self._lock:
            return self._meetings.get(meeting_id.strip().upper())

    async def join_meeting(
        self, meeting_id: str, display_name: str
    ) -> tuple[Optional[Meeting], Optional[Participant]]:
        async with self._lock:
            meeting = self._meetings.get(meeting_id.strip().upper())
            if meeting is None:
                return None, None
            participant = Participant(display_name=display_name)
            meeting.add_participant(participant)
            return meeting, participant

    async def set_participant_connected(
        self, meeting_id: str, participant_id: str, connected: bool
    ) -> Optional[Participant]:
        async with self._lock:
            meeting = self._meetings.get(meeting_id.strip().upper())
            if meeting is None or participant_id not in meeting.participants:
                return None
            participant = meeting.participants[participant_id]
            participant.connected = connected
            return participant

    async def leave_meeting(self, meeting_id: str, participant_id: str) -> bool:
        async with self._lock:
            key = meeting_id.strip().upper()
            meeting = self._meetings.get(key)
            if not meeting:
                return False
            existed = participant_id in meeting.participants
            meeting.remove_participant(participant_id)
            if not meeting.participants:
                self._meetings.pop(key, None)
            return existed

    async def update_preferences(
        self, meeting_id: str, participant_id: str, preferences: dict
    ) -> Optional[Participant]:
        async with self._lock:
            meeting = self._meetings.get(meeting_id.strip().upper())
            if meeting is None or participant_id not in meeting.participants:
                return None
            participant = meeting.participants[participant_id]
            allowed_keys = set(ParticipantPreferences.model_fields.keys())
            filtered = {k: v for k, v in preferences.items() if k in allowed_keys}
            if not filtered:
                return participant
            merged = {**participant.preferences.model_dump(), **filtered}
            try:
                participant.preferences = ParticipantPreferences.model_validate(merged)
            except ValidationError:
                return participant
            return participant

    async def list_meetings(self) -> list[Meeting]:
        async with self._lock:
            return list(self._meetings.values())


# Single process-wide instance for the prototype.
meeting_manager = MeetingManager()
