import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import JoinQR from "../components/JoinQR";
import SettingsModal from "../components/SettingsModal";
import { loadPreferences, savePreferences } from "../preferences";
import type { ParticipantPreferences } from "../types";

/**
 * Home screen: Host a new meeting or join an existing one.
 * When opened from a QR code (/join/:meetingId), the Join form is shown first
 * with the meeting code pre-filled.
 */
export default function Home() {
  const navigate = useNavigate();
  const { meetingId: meetingIdFromUrl } = useParams();
  const normalizedUrlId = (meetingIdFromUrl ?? "").trim().toUpperCase();
  const isJoinInvite = Boolean(normalizedUrlId);

  const [hostName, setHostName] = useState("Host");
  const [joinName, setJoinName] = useState("");
  const [joinId, setJoinId] = useState(normalizedUrlId);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [preferences, setPreferences] = useState<ParticipantPreferences>(loadPreferences);
  const [created, setCreated] = useState<{ meetingId: string; joinUrl: string } | null>(
    null
  );

  useEffect(() => {
    if (normalizedUrlId) {
      setJoinId(normalizedUrlId);
    }
  }, [normalizedUrlId]);

  const handlePreferenceChange = (updates: Partial<ParticipantPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...updates };
      savePreferences(next);
      return next;
    });
  };

  const handleTestAudio = () => {
    if (!window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance("Speaker audio is working.");
      utterance.lang = preferences.voice;
      window.speechSynthesis.speak(utterance);
    } catch {
      /* ignore */
    }
  };

  async function handleCreate(e?: React.FormEvent) {
    e?.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const name = hostName.trim() || "Host";
      const res = await api.createMeeting(name);
      sessionStorage.setItem("participant_id", res.host_participant_id);
      sessionStorage.setItem("display_name", name);
      setCreated({ meetingId: res.meeting_id, joinUrl: res.join_url });
    } catch (err: any) {
      setError(err?.message ?? "Could not create meeting");
    } finally {
      setCreating(false);
    }
  }

  async function handleJoin(e?: React.FormEvent) {
    e?.preventDefault();
    const cleanId = joinId.trim().toUpperCase();
    const cleanName = joinName.trim();
    if (!cleanName) {
      setError("Please enter your name before joining.");
      return;
    }
    if (!cleanId) {
      setError("Please enter a Meeting ID.");
      return;
    }
    setJoining(true);
    setError(null);
    try {
      const res = await api.joinMeeting(cleanId, cleanName);
      sessionStorage.setItem("participant_id", res.participant_id);
      sessionStorage.setItem("display_name", cleanName);
      navigate(`/meeting/${res.meeting_id}`);
    } catch (err: any) {
      setError(err?.message ?? "Could not join meeting");
    } finally {
      setJoining(false);
    }
  }

  const joinCard = (
    <form
      onSubmit={handleJoin}
      className={`rounded-xl bg-zinc-900 p-6 space-y-4 border ${
        isJoinInvite ? "border-blue-500/70" : "border-zinc-800"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-zinc-100">Join a meeting</h2>
        {isJoinInvite && (
          <span className="text-xs font-mono text-blue-400">{normalizedUrlId}</span>
        )}
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-xs text-zinc-400 mb-1">Your name</label>
          <input
            className="w-full h-10 bg-zinc-950 border border-zinc-700 rounded-lg px-3 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-blue-500"
            placeholder="Enter your name"
            value={joinName}
            autoFocus={isJoinInvite}
            onChange={(e) => setJoinName(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs text-zinc-400 mb-1">Meeting ID</label>
          <input
            className="w-full h-10 bg-zinc-950 border border-zinc-700 rounded-lg px-3 text-sm uppercase text-zinc-100 font-mono placeholder-zinc-500 focus:outline-none focus:border-blue-500"
            placeholder="e.g. ABC123"
            value={joinId}
            onChange={(e) => setJoinId(e.target.value)}
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={joining}
        className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-medium text-white transition disabled:opacity-50"
      >
        {joining ? "Joining..." : "Join meeting"}
      </button>
      <p className="text-xs text-zinc-500">
        On the same Wi-Fi, you can also scan the host's QR code.
      </p>
    </form>
  );

  const hostCard = (
    <form
      onSubmit={handleCreate}
      className="rounded-xl bg-zinc-900 border border-zinc-800 p-6 space-y-4"
    >
      <h2 className="text-base font-semibold text-zinc-100">Host a meeting</h2>

      <div>
        <label className="block text-xs text-zinc-400 mb-1">Your name</label>
        <input
          className="w-full h-10 bg-zinc-950 border border-zinc-700 rounded-lg px-3 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-blue-500"
          placeholder="Host"
          value={hostName}
          onChange={(e) => setHostName(e.target.value)}
        />
      </div>

      <button
        type="submit"
        disabled={creating}
        className="w-full h-10 rounded-lg bg-zinc-100 hover:bg-white text-zinc-900 text-sm font-medium transition disabled:opacity-50"
      >
        {creating ? "Creating..." : "Create meeting"}
      </button>

      {created && (
        <div className="pt-2 space-y-3 border-t border-zinc-800">
          <div className="flex items-center justify-between text-sm">
            <span className="text-zinc-400">Meeting ID</span>
            <span className="font-mono font-semibold text-zinc-100">
              {created.meetingId}
            </span>
          </div>
          <JoinQR joinUrl={created.joinUrl} />
          <button
            type="button"
            onClick={() => navigate(`/meeting/${created.meetingId}`)}
            className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-medium text-white transition"
          >
            Enter room
          </button>
        </div>
      )}
    </form>
  );

  return (
    <div className="min-h-screen flex flex-col px-4 py-6">
      {/* Top Bar with Settings button */}
      <div className="w-full max-w-2xl mx-auto flex items-center justify-end mb-4">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-sm text-zinc-300 hover:text-zinc-100 transition"
        >
          <SettingsIcon />
          <span>Settings</span>
        </button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center pb-8">
        <div className="text-center max-w-md mb-8 space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-100">
            Meeting Interpreter
          </h1>
          <p className="text-sm text-zinc-400">
            Real-time Hindi and English captions and speech translation.
          </p>
        </div>

        {error && (
          <div className="w-full max-w-2xl mb-4 bg-red-950/70 border border-red-800 text-red-200 text-sm px-4 py-3 rounded-lg flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs text-red-300 hover:text-white underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="w-full max-w-2xl grid md:grid-cols-2 gap-5 items-start">
          {isJoinInvite ? (
            <>
              {joinCard}
              {hostCard}
            </>
          ) : (
            <>
              {hostCard}
              {joinCard}
            </>
          )}
        </div>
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
