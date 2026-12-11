import { useCallback, useEffect, useRef, useState } from "react";
import { WS_BASE } from "../api/client";

export type WSMessage = { type: string; [key: string]: any };
export type MessageHandler = (msg: WSMessage) => void;

/**
 * One signaling/data WebSocket per participant (Section 3.2). Used for:
 *  - WebRTC offer/answer/ICE relay (Milestone M4)
 *  - preference updates (Milestone M5)
 *  - caption input/output + TTS metadata (Milestone M1/M2/M6)
 *
 * Includes automatic reconnection if a mobile screen locks or Wi-Fi briefly
 * drops, while stopping immediately if the meeting no longer exists (4404).
 */
export function useMeetingSocket(meetingId: string | null, participantId: string | null) {
  const wsRef = useRef<WebSocket | null>(null);
  const handlersRef = useRef<Set<MessageHandler>>(new Set());
  const [connected, setConnected] = useState(false);
  const [closedReason, setClosedReason] = useState<string | null>(null);

  useEffect(() => {
    if (!meetingId || !participantId) return;

    let disposed = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;

      const ws = new WebSocket(`${WS_BASE}/ws/${meetingId}/${participantId}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        attempt = 0;
        setClosedReason(null);
        setConnected(true);
      };

      ws.onclose = (event) => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        setConnected(false);
        if (disposed) return;

        // 4404 = meeting/participant does not exist on backend -> don't retry forever
        if (event.code === 4404) {
          setClosedReason("Meeting session expired or not found.");
          return;
        }

        const delayMs = Math.min(1000 * Math.pow(1.5, attempt), 8000);
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        setConnected(false);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          handlersRef.current.forEach((h) => h(msg));
        } catch {
          // ignore malformed frames
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      wsRef.current?.close();
      wsRef.current = null;
      setConnected(false);
    };
  }, [meetingId, participantId]);

  const send = useCallback((msg: WSMessage) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  }, []);

  const onMessage = useCallback((handler: MessageHandler) => {
    handlersRef.current.add(handler);
    return () => {
      handlersRef.current.delete(handler);
    };
  }, []);

  return { connected, closedReason, send, onMessage };
}
