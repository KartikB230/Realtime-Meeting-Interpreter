import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Real-time Speech Recognition Hook (Milestones M1 & M2):
 * Captures speech continuously, emits live interim transcripts as words are spoken,
 * and passes finalized utterances to the translation pipeline.
 *
 * Properly stops and ignores late recognition events when muted or disabled,
 * and supports anti-feedback pause while local TTS is speaking.
 */
export function useSpeechToCaptions(
  language: "hi" | "en",
  onResult: (text: string, isFinal: boolean) => void,
  options?: {
    dialect?: string;
    echoPrevention?: boolean;
  }
) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(true);
  const [interimText, setInterimText] = useState("");
  const recognitionRef = useRef<any>(null);
  const isManuallyStoppedRef = useRef(true);
  const isPausedForTTSRef = useRef(false);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  // Determine recognition language:
  // For Hindi: "hi-IN"
  // For English: "en-IN" (preferred for Indian English / Hinglish code-switching) or "en-US"
  const recognitionLang =
    language === "hi"
      ? "hi-IN"
      : options?.dialect === "en-US"
      ? "en-US"
      : options?.dialect === "en-GB"
      ? "en-GB"
      : "en-IN";

  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = recognitionLang;

    recognition.onstart = () => {
      if (!isManuallyStoppedRef.current) {
        setListening(true);
      }
    };

    recognition.onresult = (event: any) => {
      if (isManuallyStoppedRef.current || isPausedForTTSRef.current) return;
      const last = event.results[event.results.length - 1];
      const transcript = last[0]?.transcript?.trim() || "";
      if (!transcript) return;

      if (last.isFinal) {
        setInterimText("");
        onResultRef.current(transcript, true);
      } else {
        setInterimText(transcript);
        onResultRef.current(transcript, false);
      }
    };

    recognition.onerror = (event: any) => {
      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed" ||
        event.error === "audio-capture"
      ) {
        isManuallyStoppedRef.current = true;
        setListening(false);
        setInterimText("");
        return;
      }
      if (event.error === "aborted" || event.error === "no-speech") return;
      console.warn("Speech recognition error:", event.error);
    };

    recognition.onend = () => {
      if (isManuallyStoppedRef.current) {
        setListening(false);
        return;
      }
      if (!isPausedForTTSRef.current && recognitionRef.current === recognition) {
        try {
          recognition.start();
        } catch {
          /* already started */
        }
      }
    };

    recognitionRef.current = recognition;

    if (!isManuallyStoppedRef.current) {
      try {
        recognition.start();
      } catch {
        /* already active */
      }
    }

    return () => {
      recognitionRef.current = null;
      try {
        recognition.abort();
      } catch {
        try {
          recognition.stop();
        } catch {
          /* ignore */
        }
      }
    };
  }, [recognitionLang]);

  const start = useCallback(() => {
    if (!recognitionRef.current) return;
    isManuallyStoppedRef.current = false;
    isPausedForTTSRef.current = false;
    try {
      recognitionRef.current.start();
      setListening(true);
    } catch {
      /* already started */
    }
  }, []);

  const stop = useCallback(() => {
    isManuallyStoppedRef.current = true;
    isPausedForTTSRef.current = false;
    setInterimText("");
    setListening(false);
    const rec = recognitionRef.current;
    if (!rec) return;
    try {
      // abort() immediately stops capture and discards pending unfinalized audio
      // so muted/disabled microphones do not emit late translations.
      rec.abort();
    } catch {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
    }
  }, []);

  // Anti-feedback: temporarily mute recognition while local TTS is playing
  const pauseForTTS = useCallback(() => {
    if (options?.echoPrevention && !isManuallyStoppedRef.current) {
      isPausedForTTSRef.current = true;
    }
  }, [options?.echoPrevention]);

  const resumeAfterTTS = useCallback(() => {
    if (options?.echoPrevention) {
      isPausedForTTSRef.current = false;
    }
  }, [options?.echoPrevention]);

  return {
    listening,
    supported,
    interimText,
    start,
    stop,
    pauseForTTS,
    resumeAfterTTS,
  };
}
