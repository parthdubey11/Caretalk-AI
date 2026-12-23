import type { EmotionState } from "../types";

const METERS: { key: keyof EmotionState; label: string; color: string; help: string }[] = [
  { key: "trust", label: "Trust", color: "var(--color-trust)", help: "How much Margaret trusts the student right now." },
  { key: "anxiety", label: "Anxiety", color: "var(--color-anxiety)", help: "Margaret's anxiety about the situation." },
  { key: "resistance", label: "Resistance", color: "var(--color-resistance)", help: "How much Margaret is resisting the shower request." },
  { key: "engagement", label: "Engagement", color: "var(--color-engagement)", help: "How engaged Margaret is in the conversation." },
];

export function EmotionMeters({ emotion, compact = false }: { emotion: EmotionState; compact?: boolean }) {
  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      {METERS.map((m) => (
        <div key={m.key} title={m.help}>
          <div className="flex justify-between text-xs text-navy-light mb-1">
            <span className="font-medium" style={{ color: "var(--color-navy-light)" }}>
              {m.label}
            </span>
            <span className="tabular-nums" style={{ color: "var(--color-navy-light)" }}>
              {Math.round(emotion[m.key])}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[var(--color-cream-dark)] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${emotion[m.key]}%`, backgroundColor: m.color }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
