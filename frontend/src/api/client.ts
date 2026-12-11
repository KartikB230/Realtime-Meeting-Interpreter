import type { CreateMeetingResponse, JoinMeetingResponse } from "../types";

// Use same-origin /api and /ws paths through Vite's proxy by default so phones
// and laptops on the LAN never hit cross-origin (CORS) errors or blocked backend
// ports, and seamlessly work over both HTTP and HTTPS.
const API_BASE = import.meta.env.VITE_API_BASE ?? "/api";
const WS_PROTOCOL = window.location.protocol === "https:" ? "wss:" : "ws:";
export const WS_BASE =
  import.meta.env.VITE_WS_BASE ?? `${WS_PROTOCOL}//${window.location.host}`;

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const raw = await res.text();
    let detail = raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.detail) {
        detail =
          typeof parsed.detail === "string"
            ? parsed.detail
            : JSON.stringify(parsed.detail);
      }
    } catch {
      /* keep raw text */
    }
    throw new Error(detail || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  createMeeting: (hostName: string) =>
    fetch(`${API_BASE}/meetings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ host_name: hostName }),
    }).then((r) => handle<CreateMeetingResponse>(r)),

  joinMeeting: (meetingId: string, displayName: string) =>
    fetch(`${API_BASE}/meetings/${meetingId}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ display_name: displayName }),
    }).then((r) => handle<JoinMeetingResponse>(r)),

  getMeeting: (meetingId: string) =>
    fetch(`${API_BASE}/meetings/${meetingId}`).then((r) => handle<any>(r)),
};
