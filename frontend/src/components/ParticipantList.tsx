import type { Participant, ParticipantPreferences } from "../types";

export default function ParticipantList({
  participants,
  selfId,
  selfPreferences,
}: {
  participants: Participant[];
  selfId: string | null;
  selfPreferences?: ParticipantPreferences;
}) {
  return (
    <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-zinc-200">Participants</h3>
        <span className="text-xs text-zinc-500">{participants.length}</span>
      </div>
      <ul className="space-y-2.5">
        {participants.map((p) => {
          const isSelf = p.id === selfId;
          const displayNameIsHost =
            p.display_name.trim().toLowerCase() === "host";
          const activePrefs = isSelf && selfPreferences ? selfPreferences : p.preferences;

          return (
            <li key={p.id} className="flex items-center gap-2.5 text-sm">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  p.connected ? "bg-emerald-500" : "bg-zinc-600"
                }`}
              />
              <span className="flex-1 truncate text-zinc-200">
                {p.display_name}
                {isSelf && <span className="text-zinc-500"> (you)</span>}
                {p.is_host && !displayNameIsHost && (
                  <span className="ml-1.5 text-[11px] text-zinc-400">· Host</span>
                )}
              </span>
              {isSelf && (
                <span className="text-[11px] text-zinc-400 uppercase font-mono">
                  {activePrefs.source_language}→{activePrefs.target_language}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
