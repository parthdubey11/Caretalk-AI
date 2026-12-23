import type { AttemptComparison, EmotionState } from "../types";

function DeltaRow({ label, value }: { label: string; value: number }) {
  const positive = value > 0;
  const color = value === 0 ? "var(--color-navy-light)" : positive ? "var(--color-trust)" : "var(--color-resistance)";
  return (
    <div className="flex items-center justify-between text-sm py-1.5 border-b border-[var(--color-cream-dark)] last:border-0">
      <span style={{ color: "var(--color-navy)" }}>{label}</span>
      <span className="font-semibold tabular-nums" style={{ color }}>
        {value > 0 ? "+" : ""}
        {value.toFixed(0)}
      </span>
    </div>
  );
}

export function AttemptComparisonView({ comparison }: { comparison: AttemptComparison }) {
  const keys: (keyof EmotionState)[] = ["trust", "anxiety", "resistance", "engagement"];
  const labels: Record<keyof EmotionState, string> = {
    trust: "Trust",
    anxiety: "Anxiety",
    resistance: "Resistance",
    engagement: "Engagement",
  };

  return (
    <div className="bg-white rounded-2xl card-shadow p-5">
      <h4 className="font-semibold mb-3" style={{ color: "var(--color-navy)" }}>
        Attempt {comparison.sessionA.attemptNumber} vs. Attempt {comparison.sessionB.attemptNumber}
      </h4>
      <div className="mb-4">
        {keys.map((k) => (
          <DeltaRow key={k} label={labels[k]} value={comparison.deltas[k]} />
        ))}
      </div>
      <p className="text-sm" style={{ color: "var(--color-navy-light)" }}>
        {comparison.narrative}
      </p>
    </div>
  );
}
