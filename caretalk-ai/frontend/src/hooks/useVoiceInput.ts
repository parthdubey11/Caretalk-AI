import { useCallback, useRef, useState } from "react";
import { speechProvider } from "../services/speech";

export type MicStatus = "idle" | "listening" | "error";

export function useVoiceInput(onFinalTranscript: (text: string, meta: { durationSec: number }) => void) {
  const [status, setStatus] = useState<MicStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const callbackRef = useRef(onFinalTranscript);
  callbackRef.current = onFinalTranscript;

  const supported = speechProvider.isSTTSupported();

  const start = useCallback(() => {
    if (!supported) {
      setErrorMessage("Voice input isn't supported in this browser. Use the text box below instead.");
      setStatus("error");
      return;
    }
    setErrorMessage(null);
    setStatus("listening");
    speechProvider.startListening(
      (text, meta) => {
        setStatus("idle");
        callbackRef.current(text, meta);
      },
      (message) => {
        setStatus("error");
        setErrorMessage(message);
      }
    );
  }, [supported]);

  const stop = useCallback(() => {
    speechProvider.stopListening();
  }, []);

  return { status, errorMessage, supported, start, stop };
}
