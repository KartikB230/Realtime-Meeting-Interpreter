import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import { useMeetingSocket } from "../hooks/useWebSocket";
import { useMicrophone } from "../hooks/useMicrophone";
import { useSpeechToCaptions } from "../hooks/useSpeechToCaptions";
import { usePeerConnections } from "../webrtc/usePeerConnections";
import SettingsModal from "../components/SettingsModal";
import ParticipantList from "../components/ParticipantList";
import Captions from "../components/Captions";
import { loadPreferences, savePreferences } from "../preferences";
import type {
  CaptionEntry,
  InterimSpeaker,
  Participant,
  ParticipantPreferences,
} from "../types";

export default function Meeting() {
  const { meetingId = "" } = useParams();
  const navigate = useNavigate();
  const participantId = sessionStorage.getItem("participant_id");

  const [participants, setParticipants] = useState<Participant[]>([]);
  const [preferences, setPreferences] = useState<ParticipantPreferences>(loadPreferences);
  const [captions, setCaptions] = useState<CaptionEntry[]>([]);
  const [remoteInterimSpeakers, setRemoteInterimSpeakers] = useState<InterimSpeaker[]>([]);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [manualText, setManualText] = useState("");
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(
    !participantId ? "Missing participant session. Please join the meeting with your name." : null
  );

  const { connected, closedReason, send, onMessage } = useMeetingSocket(
    meetingId,
    participantId
  );
  const mic = useMicrophone();
  const { remoteStreams } = usePeerConnections(mic.stream, send, onMessage, participantId);

  const remoteAudioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const activeSpeechTokenRef = useRef<number>(0);
  const speechPauseRef = useRef<{ pause: () => void; resume: () => void }>({
    pause: () => {},
    resume: () => {},
  });

  const unlockMobileAudio = useCallback(() => {
    if (window.speechSynthesis) {
      try {
        const silent = new SpeechSynthesisUtterance("");
        silent.volume = 0;
        window.speechSynthesis.speak(silent);
      } catch {
        /* ignore */
      }
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    activeSpeechTokenRef.current += 1;
    setSpeakingKey(null);
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    speechPauseRef.current.resume();
  }, []);

  const speakText = useCallback(
    (text: string, voiceName: string, key?: string, onEnd?: () => void) => {
      if (!window.speechSynthesis || !text) {
        onEnd?.();
        return;
      }
      const token = ++activeSpeechTokenRef.current;
      setSpeakingKey(key ?? null);
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = voiceName;
        const voices = window.speechSynthesis.getVoices();
        const matched = voices.find(
          (v) =>
            v.lang.startsWith(voiceName) ||
            v.lang.replace("_", "-").startsWith(voiceName)
        );
        if (matched) utterance.voice = matched;
        const finish = () => {
          if (activeSpeechTokenRef.current === token) {
            setSpeakingKey(null);
            onEnd?.();
          }
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        window.speechSynthesis.speak(utterance);
      } catch {
        if (activeSpeechTokenRef.current === token) {
          setSpeakingKey(null);
          onEnd?.();
        }
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* ignore */
      }
    };
  }, []);

  useEffect(() => {
    if (!meetingId || !participantId) return;
    api
      .getMeeting(meetingId)
      .then((data) => {
        const list: Participant[] = data.participants ?? [];
        setParticipants(list);
        const self = list.find((p) => p.id === participantId);
        if (self) {
          setSessionError(null);
        } else {
          setSessionError("Your session is no longer in this meeting. Please rejoin.");
        }
      })
      .catch((err: any) => {
        setSessionError(err?.message ?? "Meeting not found or has ended.");
      });
  }, [meetingId, participantId]);

  useEffect(() => {
    if (connected) {
      send({ type: "update_preferences", preferences });
    }
    // Sync saved local preferences whenever socket connects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  useEffect(() => {
    if (closedReason) {
      setSessionError(closedReason);
    }
  }, [closedReason]);

  useEffect(() => {
    const unsubscribe = onMessage((msg) => {
      if (msg.type === "participant_joined") {
        setParticipants((prev) => {
          const exists = prev.some((p) => p.id === msg.participant.id);
          if (exists) {
            return prev.map((p) =>
              p.id === msg.participant.id ? { ...msg.participant, connected: true } : p
            );
          }
          return [...prev, msg.participant];
        });
      } else if (msg.type === "participant_status") {
        setParticipants((prev) =>
          prev.map((p) =>
            p.id === msg.participant_id ? { ...p, connected: msg.connected } : p
          )
        );
      } else if (msg.type === "participant_left") {
        setParticipants((prev) => prev.filter((p) => p.id !== msg.participant_id));
        setRemoteInterimSpeakers((prev) =>
          prev.filter((s) => s.speakerId !== msg.participant_id)
        );
      } else if (msg.type === "preferences_updated") {
        setParticipants((prev) =>
          prev.map((p) => (p.id === msg.participant.id ? msg.participant : p))
        );
      } else if (msg.type === "interim_caption") {
        setRemoteInterimSpeakers((prev) => {
          const others = prev.filter((s) => s.speakerId !== msg.from);
          if (msg.text) {
            return [
              ...others,
              {
                speakerId: msg.from,
                speakerName: msg.speaker_name ?? "Speaker",
                text: msg.text,
              },
            ];
          }
          return others;
        });
      } else if (msg.type === "caption_output") {
        setRemoteInterimSpeakers((prev) =>
          prev.filter((s) => s.speakerId !== msg.from)
        );

        const entryId = `${msg.from}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        setCaptions((prev) => [
          ...prev.slice(-99),
          {
            id: entryId,
            fromParticipantId: msg.from,
            speakerName: msg.speaker_name ?? "Speaker",
            isSelf: false,
            text: msg.text,
            secondaryText: msg.secondary_text,
            secondaryTtsText: msg.secondary_tts_text,
            secondaryTtsVoice: msg.secondary_tts_voice,
            captionChoice: msg.caption_choice,
            ttsText: msg.tts_text,
            ttsVoice: msg.tts_voice,
            latencyMs: msg.latency_ms,
            timestamp: Date.now(),
          },
        ]);

        if (typeof msg.latency_ms?.total === "number") {
          setLastLatencyMs(msg.latency_ms.total);
        }

        if (preferences.audio_enabled) {
          const textToSpeak = msg.tts_text || msg.text;
          const targetVoice = msg.tts_voice || preferences.voice;
          if (preferences.tts_engine !== "server" && textToSpeak) {
            speechPauseRef.current.pause();
            speakText(textToSpeak, targetVoice, `${entryId}:primary`, () => {
              speechPauseRef.current.resume();
            });
          } else if (msg.audio?.audio_base64) {
            const audio = new Audio(
              `data:${msg.audio.mime_type};base64,${msg.audio.audio_base64}`
            );
            audio.play().catch(() => {});
          }
        }
      } else if (msg.type === "caption_echo") {
        const entryId = `self-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        setCaptions((prev) => [
          ...prev.slice(-99),
          {
            id: entryId,
            fromParticipantId: participantId || "self",
            speakerName: "You",
            isSelf: true,
            text: msg.text,
            secondaryText: msg.secondary_text,
            secondaryTtsText: msg.secondary_tts_text,
            secondaryTtsVoice: msg.secondary_tts_voice,
            captionChoice: msg.caption_choice,
            ttsText: msg.tts_text,
            ttsVoice: msg.tts_voice,
            timestamp: Date.now(),
          },
        ]);
      }
    });
    return unsubscribe;
  }, [
    onMessage,
    participantId,
    preferences.audio_enabled,
    preferences.tts_engine,
    preferences.voice,
    speakText,
  ]);

  useEffect(() => {
    remoteStreams.forEach(({ participantId: pid, stream }) => {
      let el = remoteAudioRefs.current.get(pid);
      if (!el) {
        el = new Audio();
        el.autoplay = true;
        remoteAudioRefs.current.set(pid, el);
      }
      el.srcObject = stream;
    });
  }, [remoteStreams]);

  const handlePreferenceChange = useCallback(
    (updates: Partial<ParticipantPreferences>) => {
      unlockMobileAudio();
      setPreferences((prev) => {
        const next = { ...prev, ...updates };
        savePreferences(next);
        send({ type: "update_preferences", preferences: updates });
        return next;
      });
    },
    [send, unlockMobileAudio]
  );

  const handleSpeechResult = useCallback(
    (text: string, isFinal: boolean) => {
      if (!text) return;
      if (isFinal) {
        send({ type: "interim_speech", text: "" });
        send({
          type: "caption_input",
          text,
          source_language: preferences.source_language,
        });
      } else {
        send({ type: "interim_speech", text });
      }
    },
    [send, preferences.source_language]
  );

  const speech = useSpeechToCaptions(
    preferences.source_language,
    handleSpeechResult,
    {
      echoPrevention: preferences.echo_prevention,
    }
  );

  speechPauseRef.current = {
    pause: speech.pauseForTTS,
    resume: speech.resumeAfterTTS,
  };

  const micActive = !!mic.stream;

  const handleToggleMic = useCallback(async () => {
    if (micActive) {
      speech.stop();
      send({ type: "interim_speech", text: "" });
      mic.stop();
    } else {
      unlockMobileAudio();
      const ok = await mic.start();
      if (ok) {
        speech.start();
      }
    }
  }, [mic, micActive, speech, send, unlockMobileAudio]);

  const handleSendManualText = (e: React.FormEvent) => {
    e.preventDefault();
    unlockMobileAudio();
    const trimmed = manualText.trim();
    if (!trimmed) return;
    send({
      type: "caption_input",
      text: trimmed,
      source_language: preferences.source_language,
    });
    setManualText("");
  };

  const handleSpeakCaption = useCallback(
    (key: string, text: string, voice?: string) => {
      unlockMobileAudio();
      speechPauseRef.current.pause();
      speakText(text, voice || preferences.voice, key, () => {
        speechPauseRef.current.resume();
      });
    },
    [preferences.voice, speakText, unlockMobileAudio]
  );

  const handleTestAudio = useCallback(() => {
    unlockMobileAudio();
    speechPauseRef.current.pause();
    speakText("Speaker audio is enabled.", preferences.voice, undefined, () => {
      speechPauseRef.current.resume();
    });
  }, [preferences.voice, speakText, unlockMobileAudio]);

  const handleLeave = () => {
    stopSpeaking();
    send({ type: "leave" });
    mic.stop();
    speech.stop();
    sessionStorage.removeItem("participant_id");
    navigate("/");
  };

  const allInterimSpeakers: InterimSpeaker[] = [
    ...remoteInterimSpeakers,
    ...(speech.interimText
      ? [
          {
            speakerId: "self",
            speakerName: "You",
            text: speech.interimText,
          },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen p-4 md:p-6 pb-12 max-w-5xl mx-auto space-y-4">
      {/* Clean Minimal Header */}
      <header className="flex items-center justify-between gap-3 pb-3 border-b border-zinc-800">
        <h1 className="text-lg font-semibold text-zinc-100">
          Meeting <span className="font-mono text-zinc-300">{meetingId}</span>
        </h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-sm text-zinc-200 transition"
          >
            <SettingsIcon />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={handleLeave}
            className="h-9 px-3 rounded-lg border border-zinc-800 text-sm text-red-400 hover:bg-red-500/10 hover:border-red-500/30 transition"
          >
            Leave
          </button>
        </div>
      </header>

      {sessionError && (
        <div className="p-3.5 rounded-lg bg-amber-950/50 border border-amber-800/70 flex items-center justify-between flex-wrap gap-3">
          <p className="text-sm text-amber-200">{sessionError}</p>
          <button
            type="button"
            onClick={() => navigate(`/join/${meetingId}`)}
            className="h-8 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition"
          >
            Rejoin
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="grid lg:grid-cols-[1fr_240px] gap-4 items-start">
        <main className="space-y-3">
          <Captions
            entries={captions}
            interimSpeakers={allInterimSpeakers}
            fontSize={preferences.font_size}
            speakingKey={speakingKey}
            onSpeak={handleSpeakCaption}
            onStopSpeaking={stopSpeaking}
            onClear={() => {
              stopSpeaking();
              setCaptions([]);
            }}
          />

          <form
            onSubmit={handleSendManualText}
            className="flex items-center gap-2 rounded-xl bg-zinc-900 border border-zinc-800 p-2"
          >
            <input
              type="text"
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Type a message in Hindi, Hinglish, or English..."
              className="flex-1 min-w-0 h-9 bg-zinc-950 text-sm text-zinc-100 placeholder-zinc-500 rounded-lg px-3 border border-zinc-800 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={!manualText.trim()}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-medium transition shrink-0"
            >
              Send
            </button>
            <LiveMicButton
              active={micActive}
              listening={speech.listening}
              level={mic.level}
              onClick={handleToggleMic}
              title={
                micActive
                  ? "Microphone on — click to disable"
                  : !speech.supported
                  ? "Speech recognition requires Chrome or Edge"
                  : "Click to enable microphone"
              }
            />
          </form>

          {mic.error && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200">
              {mic.error}
            </div>
          )}
        </main>

        <aside>
          <ParticipantList
            participants={participants}
            selfId={participantId}
            selfPreferences={preferences}
          />
        </aside>
      </div>

      {/* Bottom-left minimal connection dot + latency */}
      <div
        className="fixed bottom-3 left-4 z-20 inline-flex items-center gap-2 text-xs text-zinc-400 pointer-events-none select-none"
        title={connected ? "Connected" : "Connecting"}
      >
        <span
          className={`w-2 h-2 rounded-full ${
            connected ? "bg-emerald-500" : "bg-amber-500"
          }`}
        />
        {lastLatencyMs !== null && (
          <span className="tabular-nums text-zinc-400">
            {Math.round(lastLatencyMs)} ms
          </span>
        )}
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        preferences={preferences}
        onChange={handlePreferenceChange}
        onTestAudio={handleTestAudio}
      />
    </div>
  );
}

function LiveMicButton({
  active,
  listening,
  level,
  onClick,
  title,
}: {
  active: boolean;
  listening: boolean;
  level: number;
  onClick: () => void;
  title?: string;
}) {
  const clipId = useId();
  // Map RMS level to 0-100% fill height inside the microphone capsule
  const pct = active
    ? Math.min(100, Math.max(listening ? 10 : 0, Math.round(level * 480)))
    : 0;
  const capsuleHeight = 10;
  const fillHeight = (pct / 100) * capsuleHeight;
  const fillY = 2.5 + (capsuleHeight - fillHeight);

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={active ? "Disable microphone" : "Enable microphone"}
      aria-pressed={active}
      className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition shrink-0 ${
        active
          ? "bg-emerald-500/15 border-emerald-500/60 text-emerald-400 hover:bg-emerald-500/25"
          : "bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-300 hover:text-white"
      }`}
    >
      <svg className="w-4 h-4" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            <rect x="7" y="2.5" width="6" height="10" rx="3" />
          </clipPath>
        </defs>
        {active && fillHeight > 0 && (
          <rect
            x="7"
            y={fillY}
            width="6"
            height={fillHeight}
            fill="currentColor"
            clipPath={`url(#${clipId})`}
          />
        )}
        <rect
          x="7"
          y="2.5"
          width="6"
          height="10"
          rx="3"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path
          d="M4.5 9.5a5.5 5.5 0 0011 0M10 15v2.5M7.5 17.5h5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

function SettingsIcon() {
  return (
    <svg className="w-4 h-4 text-zinc-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M7.84 1.804A1 1 0 018.82 1h2.36a1 1 0 01.98.804l.331 1.652a6.993 6.993 0 011.929 1.115l1.598-.54a1 1 0 011.186.447l1.18 2.044a1 1 0 01-.205 1.251l-1.267 1.113a7.047 7.047 0 010 2.228l1.267 1.113a1 1 0 01.206 1.25l-1.18 2.045a1 1 0 01-1.187.447l-1.598-.54a6.993 6.993 0 01-1.929 1.115l-.33 1.652a1 1 0 01-.98.804H8.82a1 1 0 01-.98-.804l-.331-1.652a6.993 6.993 0 01-1.929-1.115l-1.598.54a1 1 0 01-1.186-.447l-1.18-2.044a1 1 0 01.205-1.251l1.267-1.114a7.05 7.05 0 010-2.227L1.821 7.773a1 1 0 01-.206-1.25l1.18-2.045a1 1 0 011.187-.447l1.598.54A6.993 6.993 0 017.51 3.456l.33-1.652zM10 13a3 3 0 100-6 3 3 0 000 6z"
        clipRule="evenodd"
      />
    </svg>
  );
}
