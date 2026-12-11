import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Captures the local microphone (Milestone M1 step 1-2 / Section 17 #1) and
 * exposes:
 *  - the raw MediaStream (for WebRTC to attach, Milestone M4)
 *  - a live 0-1 volume level (for the VU-meter in AudioControls)
 *  - mute/unmute and full stop/disable controls with clean track release
 */
export function useMicrophone() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [level, setLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setStream(null);
    setLevel(0);
    setMuted(false);
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError(
        window.isSecureContext === false
          ? "Mobile/LAN browsers block microphone access over plain HTTP. You can still hear translations, read live captions, and use the message box below to speak."
          : "Microphone API is not available in this browser."
      );
      return false;
    }

    // Ensure any previous stream/analyser is released before starting a new one
    stop();

    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = s;
      setStream(s);
      setMuted(false);
      setError(null);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(s);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!streamRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sumSquares = 0;
        for (const v of data) {
          const centered = v - 128;
          sumSquares += centered * centered;
        }
        const rms = Math.sqrt(sumSquares / data.length) / 128;
        setLevel(rms);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      return true;
    } catch (e: any) {
      setError(e?.message ?? "Microphone permission denied");
      return false;
    }
  }, [stop]);

  const setMuteState = useCallback((nextMuted: boolean) => {
    const active = streamRef.current;
    if (!active) return;
    active.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMuted(nextMuted);
    if (nextMuted) {
      setLevel(0);
    }
  }, []);

  const toggleMute = useCallback((): boolean => {
    const next = !muted;
    setMuteState(next);
    return next;
  }, [muted, setMuteState]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return { stream, level, muted, error, start, stop, toggleMute, setMuteState };
}
