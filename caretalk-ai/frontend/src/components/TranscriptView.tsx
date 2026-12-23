import { useEffect, useRef } from "react";
import type { TranscriptTurn } from "../types";

const LABELS: Record<TranscriptTurn["speaker"], string> = {
  margaret: "Margaret",
  student: "You",
  system: "System",
  trainer: "Trainer note",
};

const BUBBLE_STYLES: Record<TranscriptTurn["speaker"], string> = {
  margaret: "bg-[var(--color-sage-light)]/60 self-start rounded-bl-sm",
  student: "bg-[var(--color-cream-dark)] self-end rounded-br-sm",
  system: "bg-amber-50 text-amber-800 self-center text-xs text-center",
  trainer: "bg-white border border-dashed border-[var(--color-teal)] self-center text-sm",
};

export function TranscriptView({ turns }: { turns: TranscriptTurn[] }) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length]);

  return (
    <div className="flex flex-col gap-3 overflow-y-auto px-1" style={{ maxHeight: "60vh" }}>
      {turns.map((t) => (
        <div
          key={t.id}
          className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${BUBBLE_STYLES[t.speaker]}`}
        >
          <span className="block text-[10px] uppercase tracking-wide opacity-60 mb-0.5">
            {LABELS[t.speaker]}
          </span>
          {t.text}
        </div>
      ))}
      <div ref={endRef} />
    </div>
  );
}
