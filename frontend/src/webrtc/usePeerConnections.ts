import { useCallback, useEffect, useRef, useState } from "react";
import type { MessageHandler, WSMessage } from "../hooks/useWebSocket";

const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

interface RemoteStreamEntry {
  participantId: string;
  stream: MediaStream;
}

/**
 * Simple full-mesh WebRTC audio (Milestone M4). Good for the 2-5 participant
 * target explicitly called out in the plan ("What Not to Build Yet" rules
 * out optimizing for 100+ participants before this works). Each pair of
 * participants gets one RTCPeerConnection; SDP/ICE is relayed through the
 * signaling WebSocket set up in useMeetingSocket.
 */
export function usePeerConnections(
  localStream: MediaStream | null,
  send: (msg: WSMessage) => void,
  onMessage: (handler: MessageHandler) => () => void,
  selfId: string | null
) {
  const [remoteStreams, setRemoteStreams] = useState<RemoteStreamEntry[]>([]);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(localStream);
  localStreamRef.current = localStream;

  const getOrCreatePeer = useCallback(
    (peerId: string): RTCPeerConnection => {
      let pc = peersRef.current.get(peerId);
      if (pc) return pc;

      pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peersRef.current.set(peerId, pc);

      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => pc!.addTrack(track, stream));
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          send({ type: "webrtc_ice", to: peerId, payload: event.candidate });
        }
      };

      pc.ontrack = (event) => {
        if (!event.streams[0]) return;
        setRemoteStreams((prev) => {
          const others = prev.filter((r) => r.participantId !== peerId);
          return [...others, { participantId: peerId, stream: event.streams[0] }];
        });
      };

      return pc;
    },
    [send]
  );

  const startCallWith = useCallback(
    async (peerId: string) => {
      try {
        const pc = getOrCreatePeer(peerId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        send({ type: "webrtc_offer", to: peerId, payload: offer });
      } catch {
        /* ignore WebRTC error if peer lacks media */
      }
    },
    [getOrCreatePeer, send]
  );

  // Sync local mic stream changes (attach tracks when started, or clear
  // tracks when mic is disabled) on already-connected WebRTC peers.
  useEffect(() => {
    if (!localStream) {
      peersRef.current.forEach((pc) => {
        pc.getSenders().forEach((sender) => {
          if (sender.track?.kind === "audio") {
            sender.replaceTrack(null).catch(() => {});
          }
        });
      });
      return;
    }

    peersRef.current.forEach(async (pc, peerId) => {
      try {
        const audioSender = pc
          .getSenders()
          .find((s) => s.track === null || s.track.kind === "audio");
        const firstTrack = localStream.getAudioTracks()[0];
        if (audioSender && firstTrack) {
          await audioSender.replaceTrack(firstTrack);
          return;
        }

        const existingTrackIds = new Set(
          pc.getSenders().map((s) => s.track?.id).filter(Boolean)
        );
        let added = false;
        localStream.getTracks().forEach((track) => {
          if (!existingTrackIds.has(track.id)) {
            pc.addTrack(track, localStream);
            added = true;
          }
        });
        if (added) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          send({ type: "webrtc_offer", to: peerId, payload: offer });
        }
      } catch {
        /* ignore renegotiation errors */
      }
    });
  }, [localStream, send]);

  useEffect(() => {
    const unsubscribe = onMessage(async (msg: WSMessage) => {
      const from = msg.from as string | undefined;
      if (!from || from === selfId) return;

      try {
        if (msg.type === "webrtc_offer") {
          const pc = getOrCreatePeer(from);
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          send({ type: "webrtc_answer", to: from, payload: answer });
        } else if (msg.type === "webrtc_answer") {
          const pc = peersRef.current.get(from);
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
          }
        } else if (msg.type === "webrtc_ice") {
          const pc = peersRef.current.get(from);
          if (pc && msg.payload) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.payload));
          }
        } else if (msg.type === "participant_joined" && msg.participant?.id) {
          await startCallWith(msg.participant.id);
        } else if (msg.type === "participant_left" && msg.participant_id) {
          const pc = peersRef.current.get(msg.participant_id);
          pc?.close();
          peersRef.current.delete(msg.participant_id);
          setRemoteStreams((prev) =>
            prev.filter((r) => r.participantId !== msg.participant_id)
          );
        }
      } catch {
        /* ignore transient SDP/ICE race errors */
      }
    });
    return unsubscribe;
  }, [onMessage, getOrCreatePeer, send, selfId, startCallWith]);

  useEffect(() => {
    return () => {
      peersRef.current.forEach((pc) => pc.close());
      peersRef.current.clear();
    };
  }, []);

  return { remoteStreams, startCallWith };
}
