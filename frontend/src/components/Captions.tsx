import { useEffect, useRef, useState } from "react";
import type { CaptionEntry, InterimSpeaker } from "../types";

interface Props {
  entries: CaptionEntry[];
  interimSpeakers?: InterimSpeaker[];
  fontSize?: "sm" | "base" | "lg";
  speakingKey?: string | null;
  onSpeak?: (key: string, text: string, voice?: string) => void;
  onStopSpeaking?: () => void;
  onClear?: () => void;
}

/**
 * Clean live captions feed with widened search, hamburger menu for
 * Copy / Export / Clear, and per-message Listen speaker buttons.
 */
export default function Captions({
  entries,
  interimSpeakers = [],
  fontSize = "base",
  speakingKey = null,
  onSpeak,
  onStopSpeaking,
  onClear,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (autoScroll && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [entries, interimSpeakers, autoScroll]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  const handleScroll = () => {
    if (!containerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = containerRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
    setAutoScroll(isAtBottom);
  };

  const copyTranscript = () => {
    if (entries.length === 0) return;
    const text = entries
      .map((c) => {
        const time = new Date(c.timestamp).toLocaleTimeString();
        let line = `[${time}] ${c.speakerName}: ${c.text}`;
        if (c.secondaryText) {
          line += ` (${c.secondaryText})`;
        }
        return line;
      })
      .join("\n");

    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      setMenuOpen(false);
    }, 900);
  };

  const downloadTranscript = () => {
    if (entries.length === 0) return;
    const header = `Meeting Transcript — ${new Date().toLocaleString()}\n\n`;
    const text =
      header +
      entries
        .map((c) => {
          const time = new Date(c.timestamp).toLocaleTimeString();
          let line = `[${time}] ${c.speakerName}: ${c.text}`;
          if (c.secondaryText) {
            line += `\n       ${c.secondaryText}`;
          }
          return line;
        })
        .join("\n\n");

    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `meeting-transcript-${Date.now()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    setMenuOpen(false);
  };

  const handleToggleSpeak = (key: string, text: string, voice?: string) => {
    if (!onSpeak) return;
    if (speakingKey === key) {
      onStopSpeaking?.();
      return;
    }
    onSpeak(key, text, voice);
  };

  const filteredEntries = searchQuery
    ? entries.filter(
        (c) =>
          c.text.toLowerCase().includes(searchQuery.toLowerCase()) ||
          c.secondaryText?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          c.speakerName.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : entries;

  const fontClasses =
    fontSize === "sm"
      ? "text-xs"
      : fontSize === "lg"
      ? "text-lg"
      : "text-sm";

  return (
    <div className="flex flex-col rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden min-h-[400px] max-h-[580px]">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-800 gap-3">
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-sm font-medium text-zinc-200">Captions</span>
          {entries.length > 0 && (
            <span className="text-xs text-zinc-500">({entries.length})</span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-1 justify-end">
          <input
            type="text"
            placeholder="Search captions..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-8 flex-1 min-w-0 max-w-xs sm:w-72 sm:flex-none bg-zinc-950 text-xs text-zinc-200 placeholder-zinc-500 border border-zinc-800 rounded-md px-2.5 focus:outline-none focus:border-blue-500 transition"
          />

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Caption actions menu"
              aria-expanded={menuOpen}
              className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white border border-zinc-700 transition"
            >
              <HamburgerIcon />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-1.5 w-40 rounded-lg bg-zinc-900 border border-zinc-700 shadow-xl py-1 z-30">
                <button
                  type="button"
                  onClick={copyTranscript}
                  disabled={entries.length === 0}
                  className="w-full text-left px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition"
                >
                  {copied ? "Copied" : "Copy transcript"}
                </button>
                <button
                  type="button"
                  onClick={downloadTranscript}
                  disabled={entries.length === 0}
                  className="w-full text-left px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition"
                >
                  Export .txt
                </button>
                {onClear && (
                  <button
                    type="button"
                    onClick={() => {
                      onClear();
                      setMenuOpen(false);
                    }}
                    disabled={entries.length === 0}
                    className="w-full text-left px-3 py-2 text-xs text-red-400 hover:bg-zinc-800 disabled:opacity-40 disabled:pointer-events-none transition border-t border-zinc-800"
                  >
                    Clear captions
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Caption List */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto p-4 space-y-2.5"
      >
        {filteredEntries.length === 0 && interimSpeakers.length === 0 && (
          <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center p-6">
            <p className="text-sm text-zinc-400">
              {searchQuery ? "No matching captions" : "No captions yet"}
            </p>
            <p className="text-xs text-zinc-500 mt-1 max-w-xs">
              {searchQuery
                ? "Try a different search keyword."
                : "Use the mic or send a message below to start translating."}
            </p>
          </div>
        )}

        {filteredEntries.map((c) => {
          const isSelf = c.isSelf;
          const primarySpeakKey = `${c.id}:primary`;
          const secondarySpeakKey = `${c.id}:secondary`;
          const isPrimarySpeaking = speakingKey === primarySpeakKey;
          const isSecondarySpeaking = speakingKey === secondarySpeakKey;
          const primaryTextToSpeak = c.ttsText || c.text;
          const secondaryTextToSpeak = c.secondaryTtsText || c.secondaryText || "";

          return (
            <div
              key={c.id}
              className={`px-3.5 py-2.5 rounded-lg border ${
                isSelf
                  ? "bg-zinc-800/60 border-zinc-700/80"
                  : "bg-zinc-950/60 border-zinc-800"
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-medium ${
                      isSelf ? "text-zinc-300" : "text-blue-400"
                    }`}
                  >
                    {isSelf ? "You" : c.speakerName}
                  </span>
                  <span className="text-[11px] text-zinc-500">
                    {new Date(c.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                {onSpeak && primaryTextToSpeak && (
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleSpeak(primarySpeakKey, primaryTextToSpeak, c.ttsVoice)
                    }
                    aria-label={
                      isPrimarySpeaking
                        ? "Stop playback"
                        : "Listen to translated text"
                    }
                    className={`inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs border transition ${
                      isPrimarySpeaking
                        ? "bg-blue-600/20 border-blue-500 text-blue-300"
                        : "bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-300 hover:text-white"
                    }`}
                  >
                    <SpeakerIcon />
                    <span>{isPrimarySpeaking ? "Stop" : "Listen"}</span>
                  </button>
                )}
              </div>

              <p className={`text-zinc-100 leading-relaxed ${fontClasses}`}>
                {c.text}
              </p>

              {c.secondaryText && (
                <div className="mt-2 pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {c.secondaryText}
                  </p>
                  {onSpeak && secondaryTextToSpeak && (
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleSpeak(
                          secondarySpeakKey,
                          secondaryTextToSpeak,
                          c.secondaryTtsVoice || "hi-IN"
                        )
                      }
                      aria-label={
                        isSecondarySpeaking
                          ? "Stop secondary playback"
                          : "Listen to secondary text"
                      }
                      className={`inline-flex items-center justify-center w-7 h-7 rounded-md border transition shrink-0 ${
                        isSecondarySpeaking
                          ? "bg-blue-600/20 border-blue-500 text-blue-300"
                          : "bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-400 hover:text-white"
                      }`}
                    >
                      <SpeakerIcon />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {interimSpeakers.map((s) => (
          <div
            key={`interim-${s.speakerId}`}
            className="px-3.5 py-2.5 rounded-lg border border-zinc-800 bg-zinc-950/40"
          >
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-medium text-blue-400">
                {s.speakerName}
              </span>
              <span className="text-[11px] text-zinc-500">speaking...</span>
            </div>
            <p className={`text-zinc-300 italic leading-relaxed ${fontClasses}`}>
              {s.text}
            </p>
          </div>
        ))}
      </div>

      {!autoScroll && (
        <div className="px-4 py-2 bg-zinc-950 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-300">
          <span>Scroll paused</span>
          <button
            type="button"
            onClick={() => {
              setAutoScroll(true);
              if (containerRef.current) {
                containerRef.current.scrollTop = containerRef.current.scrollHeight;
              }
            }}
            className="text-blue-400 hover:text-blue-300 font-medium"
          >
            Jump to latest
          </button>
        </div>
      )}
    </div>
  );
}

function HamburgerIcon() {
  return (
    <svg
      className="w-4 h-4"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
    </svg>
  );
}

function SpeakerIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className="w-3.5 h-3.5"
      aria-hidden="true"
    >
      <path d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 5.343a1 1 0 011.414 0A6.972 6.972 0 0118 10a6.972 6.972 0 01-1.929 4.657 1 1 0 11-1.414-1.414A4.978 4.978 0 0016 10a4.978 4.978 0 00-1.343-3.243 1 1 0 010-1.414zm-2.829 2.829a1 1 0 011.415 0A2.983 2.983 0 0114 10a2.983 2.983 0 01-.757 1.828 1 1 0 11-1.415-1.414A.993.993 0 0012 10a.993.993 0 00-.172-.414 1 1 0 010-1.414z" />
    </svg>
  );
}
