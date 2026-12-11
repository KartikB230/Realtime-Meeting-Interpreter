"""
Mock implementations of the pipeline interfaces so the full architecture
(VAD -> ASR -> Translation -> TTS -> delivery) can be demonstrated end-to-end
on day one, with no external model downloads, API keys or GPU required.

Replace these with real providers before Milestone M1 is considered "done":
  - VAD          -> Silero VAD (see references in the technical plan, Section 18)
  - ASR / Xlate  -> Meta SeamlessM4T / SeamlessStreaming, or a managed API
  - TTS          -> a provider with en-IN / en-US / en-GB voice coverage

Everything here is clearly labeled MOCK so it can't be mistaken for a working
translation engine.
"""
from __future__ import annotations

import audioop
import base64
import io
import math
import struct
import wave

from app.translation.base import (
    SpeechRecognizer,
    SpeechSynthesizer,
    SynthesisResult,
    Translator,
    TranslationResult,
    TranscriptResult,
    VADResult,
    VoiceActivityDetector,
)

# A tiny built-in phrase table just so a demo shows *something* meaningful
# translating both directions. Anything not in the table falls through to a
# clearly-tagged passthrough so it's obvious this is a placeholder.
_HI_EN_PHRASES = {
    "namaste": "hello",
    "aap kaise hain": "how are you",
    "dhanyavaad": "thank you",
    "kya haal hai": "what's up",
    "shukriya": "thanks",
}
_EN_HI_PHRASES = {v: k for k, v in _HI_EN_PHRASES.items()}


class EnergyVAD(VoiceActivityDetector):
    """
    Simple RMS-energy voice activity detector over 16-bit PCM audio.
    This stands in for Silero VAD (Section 3.2 / 18) -- good enough to prove
    the "only process audio when someone is actually speaking" behavior
    without pulling in a torch/ONNX dependency for the prototype stage.
    """

    def __init__(self, threshold: int = 500):
        self.threshold = threshold

    def process(self, pcm16_chunk: bytes) -> VADResult:
        if not pcm16_chunk:
            return VADResult(is_speech=False, energy=0.0)
        try:
            energy = audioop.rms(pcm16_chunk, 2)
        except audioop.error:
            energy = 0
        return VADResult(is_speech=energy > self.threshold, energy=float(energy))


class MockSpeechRecognizer(SpeechRecognizer):
    """
    Stand-in for streaming ASR (Section 4/18). Real audio-to-text needs a real
    model, so this mock is meant to be driven by text the client already has
    (e.g. the browser's own SpeechRecognition API during early development,
    or a manually typed caption for testing) rather than by decoding PCM.
    """

    async def transcribe(self, pcm16_chunk: bytes, language_hint: str) -> TranscriptResult:
        return TranscriptResult(
            text="[MOCK ASR: connect Seamless/managed ASR to transcribe real audio]",
            is_final=True,
            language=language_hint,
        )


class MockTranslator(Translator):
    async def translate(
        self, text: str, source_language: str, target_language: str
    ) -> TranslationResult:
        key = text.strip().lower()
        if source_language == "hi" and target_language == "en":
            translated = _HI_EN_PHRASES.get(key, f"[mock-en] {text}")
        elif source_language == "en" and target_language == "hi":
            translated = _EN_HI_PHRASES.get(key, f"[mock-hi] {text}")
        else:
            translated = text
        return TranslationResult(
            text=translated, source_language=source_language, target_language=target_language
        )


class MockSpeechSynthesizer(SpeechSynthesizer):
    """
    Generates a short sine-wave tone as a stand-in for real TTS audio, purely
    so the browser has real audio bytes to receive and play -- this proves
    the delivery path (backend -> WebSocket -> browser playback) works before
    a real TTS voice is wired in.
    """

    _VOICE_TONES = {"en-IN": 440.0, "en-US": 523.25, "en-GB": 349.23}

    async def synthesize(self, text: str, voice: str) -> SynthesisResult:
        freq = self._VOICE_TONES.get(voice, 440.0)
        audio_bytes = self._generate_tone(freq, duration_s=0.35)
        return SynthesisResult(
            audio_base64=base64.b64encode(audio_bytes).decode("ascii"),
            mime_type="audio/wav",
            voice=voice,
        )

    @staticmethod
    def _generate_tone(freq: float, duration_s: float, sample_rate: int = 16000) -> bytes:
        n_samples = int(sample_rate * duration_s)
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            frames = bytearray()
            for i in range(n_samples):
                # Fade in/out slightly to avoid a harsh click.
                envelope = min(i / 200, 1.0, (n_samples - i) / 200)
                sample = int(3000 * envelope * math.sin(2 * math.pi * freq * i / sample_rate))
                frames += struct.pack("<h", sample)
            wf.writeframes(bytes(frames))
        return buf.getvalue()
