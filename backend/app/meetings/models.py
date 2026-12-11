"""
Data models for meetings and participants.
Kept as simple dataclasses/pydantic models backed by in-memory storage for the
prototype (M0-M5). Swap the storage layer for Redis/Postgres later without
changing these shapes much (see Section 3.2 / 11 of the technical plan).
"""
from __future__ import annotations

import time
import uuid
from typing import Dict, Literal, Optional

from pydantic import BaseModel, Field

Language = Literal["hi", "en"]
Voice = Literal["en-IN", "en-US", "en-GB", "hi-IN"]
EnglishVoice = Literal["en-IN", "en-US", "en-GB", "hi-IN"]
CaptionChoice = Literal[
    "english",
    "hindi_devanagari",
    "hinglish",
    "original",
    "bilingual_en_hi",
    "bilingual_en_hinglish",
]


class ParticipantPreferences(BaseModel):
    """What a single participant wants to speak/hear (Section 6 of the plan)."""

    source_language: Language = "hi"
    target_language: Language = "en"
    caption_choice: CaptionChoice = "english"
    captions_enabled: bool = True
    audio_enabled: bool = True
    voice: Voice = "en-US"
    tts_engine: Literal["browser", "server"] = "browser"
    echo_prevention: bool = True
    font_size: Literal["sm", "base", "lg"] = "base"


class Participant(BaseModel):
    id: str = Field(default_factory=lambda: uuid.uuid4().hex[:8])
    display_name: str
    is_host: bool = False
    joined_at: float = Field(default_factory=time.time)
    preferences: ParticipantPreferences = Field(default_factory=ParticipantPreferences)
    connected: bool = True


class Meeting(BaseModel):
    id: str = Field(default_factory=lambda: uuid.uuid4().hex[:6].upper())
    created_at: float = Field(default_factory=time.time)
    host_id: Optional[str] = None
    participants: Dict[str, Participant] = Field(default_factory=dict)

    def add_participant(self, participant: Participant) -> None:
        self.participants[participant.id] = participant

    def remove_participant(self, participant_id: str) -> None:
        self.participants.pop(participant_id, None)

    def to_public_dict(self) -> dict:
        return {
            "id": self.id,
            "created_at": self.created_at,
            "host_id": self.host_id,
            "participant_count": len(self.participants),
            "participants": [p.model_dump() for p in self.participants.values()],
        }
