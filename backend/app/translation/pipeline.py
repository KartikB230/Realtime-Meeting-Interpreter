"""
Orchestrates one "utterance" through the AI pipeline described in Section 4:

    text/audio -> (VAD) -> ASR -> Translation -> TTS -> per-participant delivery

Section 6 (participant-specific routing) is implemented here:
Translation happens once to produce unified multi-script representations:
  - English
  - Hindi (Devanagari)
  - Hinglish (Roman Hindi)
  - Original (As spoken)

Each participant receives the exact caption of their choice (English, Devanagari,
Hinglish, Bilingual, or Original) and audio in their chosen accent.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, Iterable, Optional

from app.config import settings
from app.metrics.latency import LatencyTrace
from app.translation.base import SynthesisResult, TranslationResult
from app.translation.providers.mock_provider import (
    EnergyVAD,
    MockSpeechRecognizer,
    MockSpeechSynthesizer,
    MockTranslator,
)
from app.translation.providers.translator_service import RealTranslator


@dataclass
class RoutedCaption:
    participant_id: str
    caption_text: str
    secondary_text: Optional[str] = None
    caption_choice: str = "english"
    audio: Optional[SynthesisResult] = None
    tts_text: str = ""
    tts_voice: str = "en-US"
    latency_ms: Dict[str, float] = field(default_factory=dict)


class TranslationPipeline:
    """
    A single instance is shared by a meeting.
    Uses RealTranslator for accurate multilingual Hindi <-> English translation
    and multi-script caption routing.
    """

    def __init__(self) -> None:
        self.vad = EnergyVAD()
        self.asr = MockSpeechRecognizer()
        if settings.TRANSLATION_PROVIDER == "real":
            self.translator = RealTranslator()
        else:
            self.translator = MockTranslator()
        self.tts = MockSpeechSynthesizer()

    def _resolve_caption_text(
        self,
        translation: TranslationResult,
        choice: str,
        target_lang: str,
        raw_text: str,
    ) -> tuple[str, Optional[str]]:
        """
        Determines the primary and optional secondary caption text based on
        the participant's caption choice.
        """
        if choice == "english":
            return translation.text_en or raw_text, None
        elif choice == "hindi_devanagari":
            return translation.text_hi or raw_text, None
        elif choice == "hinglish":
            return translation.text_hinglish or raw_text, None
        elif choice == "original":
            return translation.original or raw_text, None
        elif choice == "bilingual_en_hi":
            primary = translation.text_en or raw_text
            secondary = translation.text_hi or raw_text
            return primary, secondary
        elif choice == "bilingual_en_hinglish":
            primary = translation.text_en or raw_text
            secondary = translation.text_hinglish or raw_text
            return primary, secondary
        else:
            # Fallback based on target language
            if target_lang == "hi":
                return translation.text_hi or raw_text, None
            return translation.text_en or raw_text, None

    def _resolve_tts(
        self,
        translation: TranslationResult,
        choice: str,
        target_lang: str,
        preferred_voice: str,
        raw_text: str,
    ) -> tuple[str, str]:
        """Choose the most natural spoken text and voice tag for playback."""
        if choice in ("hindi_devanagari", "hinglish") or (
            choice not in ("english", "bilingual_en_hi", "bilingual_en_hinglish", "original")
            and target_lang == "hi"
        ):
            return translation.text_hi or raw_text, "hi-IN"
        if choice == "original":
            voice = (
                "hi-IN"
                if translation.detected_language == "hi"
                else (preferred_voice if preferred_voice.startswith("en-") else "en-IN")
            )
            return translation.original or raw_text, voice

        en_voice = preferred_voice if preferred_voice.startswith("en-") else "en-US"
        return translation.text_en or raw_text, en_voice

    async def process_typed_caption(
        self,
        *,
        speaker_id: str,
        source_language: str,
        text: str,
        listeners: Iterable[dict],
    ) -> tuple[list[RoutedCaption], TranslationResult]:
        """
        Processes incoming caption input from a speaker and routes customized
        captions and audio to each listener.
        """
        trace = LatencyTrace()
        trace.mark("received")

        # 1. Translate once into all representations (Section 6 optimization)
        trace.mark("translate_start")
        if isinstance(self.translator, RealTranslator):
            translation = await self.translator.translate_all_formats(
                text, source_language_hint=source_language
            )
        else:
            std_res = await self.translator.translate(
                text=text,
                source_language=source_language,
                target_language="en",
            )
            translation = TranslationResult(
                text=std_res.text,
                source_language=source_language,
                target_language="en",
                text_en=std_res.text,
                text_hi=text,
                text_hinglish=text,
                original=text,
                detected_language=source_language,
            )
        trace.mark("translate_end")

        results: list[RoutedCaption] = []

        # 2. Route to each listener according to their preferences
        for listener in listeners:
            listener_trace = LatencyTrace()
            listener_trace.stage_timestamps = dict(trace.stage_timestamps)

            target_language = listener.get("target_language", "en")
            caption_choice = listener.get("caption_choice", "english")
            preferred_voice = listener.get("voice", "en-US")
            audio_enabled = listener.get("audio_enabled", True)

            primary_text, secondary_text = self._resolve_caption_text(
                translation, caption_choice, target_language, text
            )
            tts_text, tts_voice = self._resolve_tts(
                translation, caption_choice, target_language, preferred_voice, text
            )

            audio_result = None
            if audio_enabled:
                listener_trace.mark("tts_start")
                audio_result = await self.tts.synthesize(text=tts_text, voice=tts_voice)
                listener_trace.mark("tts_end")

            listener_trace.mark("routed")
            results.append(
                RoutedCaption(
                    participant_id=listener["id"],
                    caption_text=primary_text,
                    secondary_text=secondary_text,
                    caption_choice=caption_choice,
                    audio=audio_result,
                    tts_text=tts_text,
                    tts_voice=tts_voice,
                    latency_ms=listener_trace.durations_ms(),
                )
            )

        return results, translation

    def resolve_speaker_echo(
        self,
        translation: TranslationResult,
        speaker_preferences: dict,
        raw_text: str,
    ) -> tuple[str, Optional[str], str, str]:
        """Resolves caption display and TTS playback info for the speaker."""
        choice = speaker_preferences.get("caption_choice", "original")
        target_lang = speaker_preferences.get("target_language", "en")
        preferred_voice = speaker_preferences.get("voice", "en-US")
        primary, secondary = self._resolve_caption_text(
            translation, choice, target_lang, raw_text
        )
        tts_text, tts_voice = self._resolve_tts(
            translation, choice, target_lang, preferred_voice, raw_text
        )
        return primary, secondary, tts_text, tts_voice


pipeline = TranslationPipeline()
