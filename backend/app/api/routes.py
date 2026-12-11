"""
REST endpoints for meeting lifecycle (Milestone M0/M3).
Real-time signaling, captions and audio live on the WebSocket instead
(app/websocket/signaling.py) -- REST is only for the parts that are naturally
request/response: creating a meeting, fetching its join info, listing state.
"""
from __future__ import annotations

from urllib.parse import urlparse

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from app.config import settings
from app.meetings.manager import meeting_manager

router = APIRouter()

_LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0", "::1"}


class CreateMeetingRequest(BaseModel):
    host_name: str = "Host"


class JoinMeetingRequest(BaseModel):
    display_name: str


def _build_join_url(request: Request, meeting_id: str) -> tuple[str, str]:
    """
    Build a join URL reachable by other devices on the same LAN.
    Preserves the frontend's scheme and port from Origin/Referer when present,
    while replacing loopback hosts (localhost/127.0.0.1) with the machine's
    active LAN IPv4 address.
    """
    lan_ip = settings.get_lan_ip()
    origin_or_ref = request.headers.get("origin") or request.headers.get("referer")
    scheme = "http"
    port_part = ":5173"
    join_host = lan_ip

    if origin_or_ref:
        parsed = urlparse(origin_or_ref)
        if parsed.scheme:
            scheme = parsed.scheme
        if parsed.port:
            port_part = f":{parsed.port}"
        elif parsed.scheme in ("http", "https"):
            port_part = ""
        if parsed.hostname and parsed.hostname.lower() not in _LOOPBACK_HOSTS:
            join_host = parsed.hostname
    else:
        host_header = request.headers.get("host", "")
        header_host = host_header.split(":")[0].strip() if host_header else ""
        if header_host and header_host.lower() not in _LOOPBACK_HOSTS:
            join_host = header_host

    return f"{scheme}://{join_host}{port_part}/join/{meeting_id}", join_host


@router.get("/health")
async def health():
    return {"status": "ok", "lan_ip": settings.get_lan_ip()}


@router.post("/meetings")
async def create_meeting(payload: CreateMeetingRequest, request: Request):
    host_name = payload.host_name.strip() or "Host"
    meeting, host = await meeting_manager.create_meeting(host_name)
    join_url, lan_ip = _build_join_url(request, meeting.id)
    return {
        "meeting_id": meeting.id,
        "host_participant_id": host.id,
        "join_url": join_url,
        "lan_ip": lan_ip,
    }


@router.get("/meetings/{meeting_id}")
async def get_meeting(meeting_id: str):
    meeting = await meeting_manager.get_meeting(meeting_id)
    if meeting is None:
        raise HTTPException(
            status_code=404,
            detail=f"Meeting '{meeting_id.upper()}' not found or has ended.",
        )
    return meeting.to_public_dict()


@router.post("/meetings/{meeting_id}/join")
async def join_meeting(meeting_id: str, payload: JoinMeetingRequest):
    display_name = payload.display_name.strip()
    if not display_name:
        raise HTTPException(status_code=400, detail="Display name is required.")
    meeting, participant = await meeting_manager.join_meeting(meeting_id, display_name)
    if meeting is None:
        raise HTTPException(
            status_code=404,
            detail=f"Meeting '{meeting_id.upper()}' not found. Ask the host to create a new meeting.",
        )
    return {
        "meeting_id": meeting.id,
        "participant_id": participant.id,
        "participants": [p.model_dump() for p in meeting.participants.values()],
    }


@router.get("/languages")
async def supported_languages():
    return {
        "languages": settings.SUPPORTED_LANGUAGES,
        "voices": settings.SUPPORTED_VOICES,
        "english_voices": settings.SUPPORTED_ENGLISH_VOICES,
        "caption_choices": settings.SUPPORTED_CAPTION_CHOICES,
    }
