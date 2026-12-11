import type { ParticipantPreferences } from "./types";

const STORAGE_KEY = "interpreter_preferences_v1";

export const DEFAULT_PREFS: ParticipantPreferences = {
  source_language: "hi",
  target_language: "en",
  caption_choice: "english",
  captions_enabled: true,
  audio_enabled: true,
  voice: "en-US",
  tts_engine: "browser",
  echo_prevention: true,
  font_size: "base",
};

export const CAPTION_LABELS: Record<string, string> = {
  english: "English",
  hindi_devanagari: "Hindi (Devanagari)",
  hinglish: "Hinglish",
  bilingual_en_hi: "English + Hindi",
  bilingual_en_hinglish: "English + Hinglish",
  original: "Original",
};

export function loadPreferences(): ParticipantPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_PREFS, ...parsed };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePreferences(prefs: ParticipantPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore storage quota errors */
  }
}
