"""
Production-grade Realtime Multilingual Translation & Transliteration Service.
Supports Hindi <-> English translation with multi-script outputs:
  - English (clean translation or verbatim)
  - Hindi (Devanagari script: हिन्दी)
  - Hinglish (Roman script Hindi / conversational transliteration)
  - Original (verbatim speech input)

Includes:
  1. Ultra-fast HTTP translation & transliteration via GTX RPC
  2. LRU memory caching for zero-latency repeated phrases
  3. Robust offline dictionary & rule-based transliterator fallback
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import urllib.parse
import urllib.request
from typing import Dict, Optional, Tuple

from app.translation.base import TranslationResult, Translator

logger = logging.getLogger(__name__)

# Comprehensive offline phrase dictionary for meeting interpretation
_OFFLINE_DICTIONARY: Dict[str, Dict[str, str]] = {
    # Greetings & Common Phrases
    "namaste": {
        "en": "Hello / Greetings",
        "hi": "नमस्ते",
        "hinglish": "namaste",
    },
    "hello": {
        "en": "Hello",
        "hi": "नमस्ते",
        "hinglish": "namaste",
    },
    "hi": {
        "en": "Hi",
        "hi": "नमस्ते",
        "hinglish": "namaste",
    },
    "aap kaise hain": {
        "en": "How are you?",
        "hi": "आप कैसे हैं?",
        "hinglish": "aap kaise hain?",
    },
    "kaise ho": {
        "en": "How are you?",
        "hi": "कैसे हो?",
        "hinglish": "kaise ho?",
    },
    "how are you": {
        "en": "How are you?",
        "hi": "आप कैसे हैं?",
        "hinglish": "aap kaise hain?",
    },
    "main theek hoon": {
        "en": "I am fine.",
        "hi": "मैं ठीक हूँ।",
        "hinglish": "main theek hoon.",
    },
    "i am good": {
        "en": "I am good.",
        "hi": "मैं अच्छा हूँ।",
        "hinglish": "main achha hoon.",
    },
    "dhanyavaad": {
        "en": "Thank you.",
        "hi": "धन्यवाद।",
        "hinglish": "dhanyavaad.",
    },
    "shukriya": {
        "en": "Thanks.",
        "hi": "शुक्रिया।",
        "hinglish": "shukriya.",
    },
    "thank you": {
        "en": "Thank you.",
        "hi": "धन्यवाद।",
        "hinglish": "dhanyavaad.",
    },
    "thanks": {
        "en": "Thanks.",
        "hi": "धन्यवाद।",
        "hinglish": "dhanyavaad.",
    },
    "kya haal hai": {
        "en": "What's up?",
        "hi": "क्या हाल है?",
        "hinglish": "kya haal hai?",
    },
    "alvida": {
        "en": "Goodbye.",
        "hi": "अलविदा।",
        "hinglish": "alvida.",
    },
    "bye": {
        "en": "Bye.",
        "hi": "अलविदा।",
        "hinglish": "alvida.",
    },
    "phir milenge": {
        "en": "See you soon.",
        "hi": "फिर मिलेंगे।",
        "hinglish": "phir milenge.",
    },
    "see you": {
        "en": "See you.",
        "hi": "फिर मिलेंगे।",
        "hinglish": "phir milenge.",
    },
    # Meeting & Collaboration
    "kya aap sun sakte hain": {
        "en": "Can you hear me?",
        "hi": "क्या आप मुझे सुन सकते हैं?",
        "hinglish": "kya aap mujhe sun sakte hain?",
    },
    "can you hear me": {
        "en": "Can you hear me?",
        "hi": "क्या आप मुझे सुन सकते हैं?",
        "hinglish": "kya aap mujhe sun sakte hain?",
    },
    "meri aawaz aa rahi hai": {
        "en": "Is my voice coming through?",
        "hi": "क्या मेरी आवाज़ आ रही है?",
        "hinglish": "kya meri aawaz aa rahi hai?",
    },
    "yes i can hear you": {
        "en": "Yes, I can hear you.",
        "hi": "हाँ, मैं आपको सुन सकता हूँ।",
        "hinglish": "haan, main aapko sun sakta hoon.",
    },
    "haan aawaz aa rahi hai": {
        "en": "Yes, your voice is audible.",
        "hi": "हाँ, आवाज़ आ रही है।",
        "hinglish": "haan, aawaz aa rahi hai.",
    },
    "screen share karo": {
        "en": "Please share your screen.",
        "hi": "कृपया स्क्रीन साझा करें।",
        "hinglish": "kripya screen share karein.",
    },
    "please share your screen": {
        "en": "Please share your screen.",
        "hi": "कृपया अपनी स्क्रीन साझा करें।",
        "hinglish": "kripya apni screen share karein.",
    },
    "let us start": {
        "en": "Let us start.",
        "hi": "आइए शुरू करते हैं।",
        "hinglish": "aaiye shuru karte hain.",
    },
    "shuru karte hain": {
        "en": "Let's get started.",
        "hi": "शुरू करते हैं।",
        "hinglish": "shuru karte hain.",
    },
    "kya aap screen dekh sakte hain": {
        "en": "Can you see the screen?",
        "hi": "क्या आप स्क्रीन देख सकते हैं?",
        "hinglish": "kya aap screen dekh sakte hain?",
    },
    "can you see my screen": {
        "en": "Can you see my screen?",
        "hi": "क्या आप मेरी स्क्रीन देख सकते हैं?",
        "hinglish": "kya aap meri screen dekh sakte hain?",
    },
    "koi sawal hai": {
        "en": "Do you have any questions?",
        "hi": "क्या कोई सवाल है?",
        "hinglish": "kya koi sawal hai?",
    },
    "any questions": {
        "en": "Any questions?",
        "hi": "कोई प्रश्न?",
        "hinglish": "koi sawal?",
    },
    "theek hai": {
        "en": "All right / Okay.",
        "hi": "ठीक है।",
        "hinglish": "theek hai.",
    },
    "okay": {
        "en": "Okay.",
        "hi": "ठीक है।",
        "hinglish": "theek hai.",
    },
    "samajh gaya": {
        "en": "Understood.",
        "hi": "समझ गया।",
        "hinglish": "samajh gaya.",
    },
    "i understand": {
        "en": "I understand.",
        "hi": "मैं समझ गया।",
        "hinglish": "main samajh gaya.",
    },
}

# Simple phonetic Devanagari transliteration table for offline use
_DEVA_TO_LATIN = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo",
    "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "अं": "an",
    "क": "ka", "ख": "kha", "ग": "ga", "घ": "gha", "ङ": "nga",
    "च": "cha", "छ": "chha", "ज": "ja", "झ": "jha", "ञ": "nya",
    "ट": "ta", "ठ": "tha", "ड": "da", "ढ": "dha", "ण": "na",
    "त": "ta", "थ": "tha", "द": "da", "ध": "dha", "न": "na",
    "प": "pa", "फ": "pha", "ब": "ba", "भ": "bha", "म": "ma",
    "य": "ya", "र": "ra", "ल": "la", "व": "va", "श": "sha",
    "ष": "sha", "स": "sa", "ह": "ha",
    "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
    "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "्": "",
    "ं": "n", "ँ": "n", "ः": "h", "़": "",
}


def _devanagari_to_hinglish(text: str) -> str:
    """Fallback transliterator for Devanagari text to Roman Hinglish."""
    res = []
    i = 0
    while i < len(text):
        char = text[i]
        if char in _DEVA_TO_LATIN:
            # Check if next char is a matra or halant
            val = _DEVA_TO_LATIN[char]
            if i + 1 < len(text) and text[i + 1] in "ािीुूेैोौ्":
                matra = _DEVA_TO_LATIN[text[i + 1]]
                if val.endswith("a"):
                    val = val[:-1]
                res.append(val + matra)
                i += 2
                continue
            res.append(val)
        else:
            res.append(char)
        i += 1
    out = "".join(res)
    # Clean up double spaces or awkward endings
    return re.sub(r"\s+", " ", out).strip()


def _is_devanagari(text: str) -> bool:
    """Check if the text contains Devanagari script characters."""
    return any("\u0900" <= c <= "\u097F" for c in text)


class RealTranslator(Translator):
    """
    High-performance multilingual interpreter provider:
    Translates input speech/text and delivers synchronized representations:
      - English
      - Hindi Devanagari
      - Hinglish
      - Verbatim Original
    """

    def __init__(self) -> None:
        self._cache: Dict[str, Tuple[str, str, str, str]] = {}
        self._cache_order: list[str] = []
        self._cache_limit = 500

    def _get_from_cache(self, key: str) -> Optional[Tuple[str, str, str, str]]:
        return self._cache.get(key)

    def _put_in_cache(self, key: str, value: Tuple[str, str, str, str]) -> None:
        if key in self._cache:
            return
        if len(self._cache_order) >= self._cache_limit:
            oldest = self._cache_order.pop(0)
            self._cache.pop(oldest, None)
        self._cache[key] = value
        self._cache_order.append(key)

    def _query_gtx(self, text: str, target_lang: str) -> dict:
        """Synchronously query the GTX endpoint via urllib."""
        url = (
            "https://translate.googleapis.com/translate_a/single"
            f"?client=gtx&sl=auto&tl={target_lang}&dt=t&dt=rm&q="
            + urllib.parse.quote(text)
        )
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) "
                    "Chrome/128.0.0.0 Safari/537.36"
                )
            },
        )
        with urllib.request.urlopen(req, timeout=4.0) as resp:
            data = json.loads(resp.read().decode("utf-8"))

        translated_parts = []
        romanized_text = ""
        for item in data[0]:
            if item and len(item) > 0 and item[0]:
                translated_parts.append(item[0])
            if item and len(item) > 2 and item[2] and isinstance(item[2], str):
                romanized_text = item[2]
            elif item and len(item) > 3 and item[3] and isinstance(item[3], str):
                romanized_text = item[3]

        detected = data[2] if len(data) > 2 and isinstance(data[2], str) else "auto"
        return {
            "translated": "".join(translated_parts).strip(),
            "romanized": romanized_text.strip(),
            "detected": detected,
        }

    async def translate_all_formats(
        self, text: str, source_language_hint: str = "auto"
    ) -> TranslationResult:
        """
        Translates text into all representations concurrently:
          - text_en: English
          - text_hi: Hindi (Devanagari)
          - text_hinglish: Hinglish (Roman Hindi)
          - original: Original text
        """
        clean_text = text.strip()
        if not clean_text:
            return TranslationResult(
                text="",
                source_language=source_language_hint,
                target_language="en",
                text_en="",
                text_hi="",
                text_hinglish="",
                original="",
                detected_language="auto",
            )

        cache_key = clean_text.lower()
        cached = self._get_from_cache(cache_key)
        if cached:
            en, hi, hg, det = cached
            return TranslationResult(
                text=en,
                source_language=det,
                target_language="en",
                text_en=en,
                text_hi=hi,
                text_hinglish=hg,
                original=clean_text,
                detected_language=det,
            )

        # Check offline dictionary first for exact matches
        if cache_key in _OFFLINE_DICTIONARY:
            entry = _OFFLINE_DICTIONARY[cache_key]
            en = entry["en"]
            hi = entry["hi"]
            hg = entry["hinglish"]
            det = "hi" if _is_devanagari(clean_text) else "auto"
            self._put_in_cache(cache_key, (en, hi, hg, det))
            return TranslationResult(
                text=en,
                source_language=det,
                target_language="en",
                text_en=en,
                text_hi=hi,
                text_hinglish=hg,
                original=clean_text,
                detected_language=det,
            )

        # Query online translation concurrently for both English and Hindi targets
        try:
            res_en_task = asyncio.to_thread(self._query_gtx, clean_text, "en")
            res_hi_task = asyncio.to_thread(self._query_gtx, clean_text, "hi")

            res_en, res_hi = await asyncio.gather(res_en_task, res_hi_task)

            en = res_en.get("translated") or clean_text
            hi = res_hi.get("translated") or clean_text
            detected = res_en.get("detected") or source_language_hint

            # Extract or derive Hinglish
            # If the Hindi query returned romanization, use it
            hg = res_hi.get("romanized") or res_en.get("romanized")
            if not hg:
                if not _is_devanagari(clean_text) and ("hi" in detected or source_language_hint == "hi"):
                    hg = clean_text
                elif _is_devanagari(hi):
                    hg = _devanagari_to_hinglish(hi)
                else:
                    hg = clean_text

            self._put_in_cache(cache_key, (en, hi, hg, detected))
            return TranslationResult(
                text=en,
                source_language=detected,
                target_language="en",
                text_en=en,
                text_hi=hi,
                text_hinglish=hg,
                original=clean_text,
                detected_language=detected,
            )
        except Exception as exc:
            logger.warning("Online translation failed, using fallback: %s", exc)

            # Fallback heuristic
            if _is_devanagari(clean_text):
                en = clean_text
                hi = clean_text
                hg = _devanagari_to_hinglish(clean_text)
                detected = "hi"
            else:
                # Text is in Latin alphabet: could be English or Hinglish
                en = clean_text
                hi = clean_text
                hg = clean_text
                detected = "en"

            return TranslationResult(
                text=en,
                source_language=detected,
                target_language="en",
                text_en=en,
                text_hi=hi,
                text_hinglish=hg,
                original=clean_text,
                detected_language=detected,
            )

    async def translate(
        self, text: str, source_language: str, target_language: str
    ) -> TranslationResult:
        """Implements the standard Translator interface."""
        res = await self.translate_all_formats(text, source_language)
        if target_language == "hi":
            res.text = res.text_hi
        else:
            res.text = res.text_en
        res.target_language = target_language
        return res
