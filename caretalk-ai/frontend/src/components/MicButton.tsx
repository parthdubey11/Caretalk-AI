import { motion } from "framer-motion";
import { Mic, Square } from "lucide-react";
import type { MicStatus } from "../hooks/useVoiceInput";

export function MicButton({
  status,
  disabled,
  onClick,
}: {
  status: MicStatus;
  disabled?: boolean;
  onClick: () => void;
}) {
  const listening = status === "listening";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="relative w-20 h-20 rounded-full flex items-center justify-center text-white shadow-lg disabled:opacity-40 disabled:cursor-not-allowed"
      style={{ backgroundColor: listening ? "var(--color-resistance)" : "var(--color-teal)" }}
      aria-label={listening ? "Stop recording" : "Start recording"}
    >
      {listening && (
        <motion.span
          className="absolute inset-0 rounded-full"
          style={{ backgroundColor: "var(--color-resistance)" }}
          animate={{ scale: [1, 1.5], opacity: [0.5, 0] }}
          transition={{ duration: 1.2, repeat: Infinity, ease: "easeOut" }}
        />
      )}
      {listening ? <Square size={26} /> : <Mic size={28} />}
    </button>
  );
}
