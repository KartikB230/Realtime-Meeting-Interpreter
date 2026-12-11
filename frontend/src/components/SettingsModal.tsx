import { useEffect, useState } from "react";
import type {
  ParticipantPreferences,
  Voice,
  Language,
  CaptionChoice,
} from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  preferences: ParticipantPreferences;
  onChange: (updates: Partial<ParticipantPreferences>) => void;
  onTestAudio: () => void;
}

type CategoryId = "language" | "audio" | "display";

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: "language", label: "Language & Captions" },
  { id: "audio", label: "Audio & Voice" },
  { id: "display", label: "Display" },
];

const SOURCE_LANGUAGES: { value: Language; label: string }[] = [
  { value: "hi", label: "Hindi (Devanagari / Hinglish)" },
  { value: "en", label: "English" },
];

const TARGET_LANGUAGES: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
];

const CAPTION_OPTIONS: {
  value: CaptionChoice;
  label: string;
  hint: string;
}[] = [
  {
    value: "english",
    label: "English",
    hint: "Translated into clear English.",
  },
  {
    value: "hindi_devanagari",
    label: "Hindi (Devanagari)",
    hint: "Translated into standard Hindi script.",
  },
  {
    value: "hinglish",
    label: "Hinglish (Roman Hindi)",
    hint: "Hindi words written using English letters.",
  },
  {
    value: "bilingual_en_hi",
    label: "Bilingual (English + Hindi)",
    hint: "Shows English above Hindi Devanagari.",
  },
  {
    value: "bilingual_en_hinglish",
    label: "Bilingual (English + Hinglish)",
    hint: "Shows English above Romanized Hindi.",
  },
  {
    value: "original",
    label: "Original speech",
    hint: "Shows speech exactly as recognized without translation.",
  },
];

const ENGLISH_VOICES: { value: Voice; label: string }[] = [
  { value: "en-IN", label: "Indian English" },
  { value: "en-US", label: "American English" },
  { value: "en-GB", label: "British English" },
];

const HINDI_VOICES: { value: Voice; label: string }[] = [
  { value: "hi-IN", label: "Hindi (India)" },
];

export default function SettingsModal({
  open,
  onClose,
  preferences,
  onChange,
  onTestAudio,
}: Props) {
  const [category, setCategory] = useState<CategoryId>("language");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const voiceOptions =
    preferences.target_language === "hi" ? HINDI_VOICES : ENGLISH_VOICES;

  const selectedCaptionOption = CAPTION_OPTIONS.find(
    (c) => c.value === (preferences.caption_choice || "english")
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div
        className="w-full max-w-xl rounded-xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
          <h2 id="settings-modal-title" className="text-base font-semibold text-zinc-100">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
          >
            <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        </div>

        {/* Category Navigation */}
        <div className="flex gap-1 px-5 pt-3 border-b border-zinc-800 bg-zinc-950/40 overflow-x-auto">
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-2 text-sm font-medium border-b-2 transition whitespace-nowrap ${
                  active
                    ? "border-blue-500 text-zinc-100"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Category Content */}
        <div className="p-5 space-y-5 max-h-[68vh] overflow-y-auto">
          {category === "language" && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    I speak
                  </label>
                  <select
                    value={preferences.source_language}
                    onChange={(e) =>
                      onChange({ source_language: e.target.value as Language })
                    }
                    className="w-full h-10 bg-zinc-950 border border-zinc-700 text-zinc-100 rounded-lg px-3 text-sm focus:outline-none focus:border-blue-500"
                  >
                    {SOURCE_LANGUAGES.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    Translate audio to
                  </label>
                  <select
                    value={preferences.target_language}
                    onChange={(e) => {
                      const nextLang = e.target.value as Language;
                      const updates: Partial<ParticipantPreferences> = {
                        target_language: nextLang,
                      };
                      if (nextLang === "hi") {
                        updates.voice = "hi-IN";
                        if (preferences.caption_choice === "english") {
                          updates.caption_choice = "hindi_devanagari";
                        }
                      } else {
                        updates.voice = "en-US";
                        if (preferences.caption_choice === "hindi_devanagari") {
                          updates.caption_choice = "english";
                        }
                      }
                      onChange(updates);
                    }}
                    className="w-full h-10 bg-zinc-950 border border-zinc-700 text-zinc-100 rounded-lg px-3 text-sm focus:outline-none focus:border-blue-500"
                  >
                    {TARGET_LANGUAGES.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Caption format
                </label>
                <select
                  value={preferences.caption_choice || "english"}
                  onChange={(e) =>
                    onChange({ caption_choice: e.target.value as CaptionChoice })
                  }
                  className="w-full h-10 bg-zinc-950 border border-zinc-700 text-zinc-100 rounded-lg px-3 text-sm focus:outline-none focus:border-blue-500"
                >
                  {CAPTION_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                {selectedCaptionOption && (
                  <p className="text-xs text-zinc-500 mt-1.5">
                    {selectedCaptionOption.hint}
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-zinc-800">
                <SettingToggleRow
                  label="Show live captions"
                  description="Display incoming and outgoing transcripts in the feed."
                  checked={preferences.captions_enabled}
                  onChange={(v) => onChange({ captions_enabled: v })}
                />
              </div>
            </div>
          )}

          {category === "audio" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Voice accent
                </label>
                <select
                  value={preferences.voice || "en-US"}
                  onChange={(e) => onChange({ voice: e.target.value as Voice })}
                  className="w-full h-10 bg-zinc-950 border border-zinc-700 text-zinc-100 rounded-lg px-3 text-sm focus:outline-none focus:border-blue-500"
                >
                  {voiceOptions.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-3 pt-2 border-t border-zinc-800">
                <SettingToggleRow
                  label="Auto-play translated speech"
                  description="Speak incoming translations aloud using your selected voice."
                  checked={preferences.audio_enabled}
                  onChange={(v) => onChange({ audio_enabled: v })}
                />
                <SettingToggleRow
                  label="Echo prevention"
                  description="Pause speech recognition while translated audio is playing."
                  checked={preferences.echo_prevention ?? true}
                  onChange={(v) => onChange({ echo_prevention: v })}
                />
              </div>

              <div className="pt-3 border-t border-zinc-800 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm text-zinc-200">Speaker check</p>
                  <p className="text-xs text-zinc-500">
                    Test playback or unlock audio on mobile browsers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onTestAudio}
                  className="h-9 px-3.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-sm text-zinc-100 transition shrink-0"
                >
                  Play test sound
                </button>
              </div>
            </div>
          )}

          {category === "display" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-2">
                  Caption text size
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["sm", "base", "lg"] as const).map((size) => {
                    const active = (preferences.font_size || "base") === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => onChange({ font_size: size })}
                        className={`h-9 text-sm rounded-lg border transition ${
                          active
                            ? "bg-zinc-100 text-zinc-900 border-zinc-100 font-medium"
                            : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                        }`}
                      >
                        {size === "sm" ? "Small" : size === "base" ? "Medium" : "Large"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-5 py-3 border-t border-zinc-800 bg-zinc-950/40">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-medium text-white transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <span className="text-sm text-zinc-200 block">{label}</span>
        <span className="text-xs text-zinc-500">{description}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`w-10 h-6 rounded-full transition relative shrink-0 ${
          checked ? "bg-blue-600" : "bg-zinc-700"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
            checked ? "translate-x-4" : ""
          }`}
        />
      </button>
    </div>
  );
}
