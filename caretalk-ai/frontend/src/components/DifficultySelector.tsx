import type { Difficulty } from "../types";

const OPTIONS: { value: Difficulty; label: string; description: string }[] = [
  { value: "beginner", label: "Beginner", description: "Margaret is calm but reluctant." },
  { value: "intermediate", label: "Intermediate", description: "Margaret repeats herself and becomes somewhat confused." },
  { value: "advanced", label: "Advanced", description: "Margaret is more anxious, resistant, and sensitive to being rushed." },
];

export function DifficultySelector({
  onSelect,
  disabled,
}: {
  onSelect: (d: Difficulty) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {OPTIONS.map((opt) => (
        <button
          key={opt.value}
          disabled={disabled}
          onClick={() => onSelect(opt.value)}
          className="text-left bg-white rounded-xl card-shadow p-5 hover:-translate-y-0.5 hover:shadow-md transition disabled:opacity-50 disabled:cursor-not-allowed border border-transparent hover:border-[var(--color-sage-light)]"
        >
          <h4 className="font-semibold mb-1" style={{ color: "var(--color-navy)" }}>
            {opt.label}
          </h4>
          <p className="text-sm" style={{ color: "var(--color-navy-light)" }}>
            {opt.description}
          </p>
        </button>
      ))}
    </div>
  );
}
