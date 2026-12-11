"""
Abstract interfaces for each AI pipeline stage (Section 4 of the technical plan):

    Audio -> VAD -> Streaming ASR -> Translation -> TTS -> Participant

Every stage is defined as a small interface so the mock implementation used by
this prototype (providers/mock_provider.py) can later be swapped for a real
one (Silero VAD, SeamlessStreaming, a managed speech-translation API, etc.)
without touching pipeline.py or the WebSocket layer.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass
class VADResult:
    is_speech: bool
    energy: float


@dataclass
class TranscriptResult:
    text: str
    is_final: bool
    language: str


@dataclass
class TranslationResult:
    text: str
    source_language: str
    target_language: str
    text_en: str = ""
    text_hi: str = ""
    text_hinglish: str = ""
    original: str = ""
    detected_language: str = ""


@dataclass
class SynthesisResult:
    audio_base64: str
    mime_type: str
    voice: str


class VoiceActivityDetector(ABC):
    @abstractmethod
    def process(self, pcm16_chunk: bytes) -> VADResult:
        """Return whether this chunk of 16-bit PCM audio contains speech."""


class SpeechRecognizer(ABC):
    @abstractmethod
    async def transcribe(self, pcm16_chunk: bytes, language_hint: str) -> TranscriptResult:
        """Turn audio into text (partial or final)."""


class Translator(ABC):
    @abstractmethod
    async def translate(
        self, text: str, source_language: str, target_language: str
    ) -> TranslationResult:
        """Translate text from source_language to target_language."""


class SpeechSynthesizer(ABC):
    @abstractmethod
    async def synthesize(self, text: str, voice: str) -> SynthesisResult:
        """Turn translated text into speech audio for playback."""
