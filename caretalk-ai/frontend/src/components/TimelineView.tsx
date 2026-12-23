import { Heart, AlertTriangle, ShieldQuestion, Circle } from "lucide-react";
import type { TimelineEntry } from "../types";

const TAG_META: Record<TimelineEntry["tag"], { icon: typeof Heart; color: string; label: string }> = {
  empathetic: { icon: Heart, color: "var(--color-trust)", label: "Empathetic moment" },
  missed_opportunity: { icon: ShieldQuestion, color: "var(--color-anxiety)", label: "Missed opportunity" },
  consent_concern: { icon: AlertTriangle, color: "var(--color-resistance)", label: "Consent concern" },
  neutral: { icon: Circle, color: "var(--color-sage)", label: "Neutral" },
};

export function TimelineView({ entries }: { entries: TimelineEntry[] }) {
  const notable = entries.filter((e) => e.tag !== "neutral");

  if (notable.length === 0) {
    return (
      <p className="text-sm" style={{ color: "var(--color-navy-light)" }}>
        No particularly notable moments were flagged in this session.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {notable.map((entry) => {
        const meta = TAG_META[entry.tag];
        const Icon = meta.icon;
        return (
          <div key={entry.turnId} className="flex gap-3 bg-white rounded-xl card-shadow p-4">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${meta.color}22` }}
            >
              <Icon size={16} style={{ color: meta.color }} />
            </div>
            <div className="flex-1">
              <p className="text-xs font-semibold mb-1" style={{ color: meta.color }}>
                {meta.label}
              </p>
              <p className="text-sm italic" style={{ color: "var(--color-navy)" }}>
                &ldquo;{entry.text}&rdquo;
              </p>
              {entry.note && (
                <p className="text-xs mt-1" style={{ color: "var(--color-navy-light)" }}>
                  {entry.note}
                </p>
              )}
              {entry.suggestedAlternative && (
                <div className="mt-2 text-xs bg-[var(--color-cream)] rounded-lg p-2">
                  <span className="font-medium" style={{ color: "var(--color-teal-dark)" }}>
                    Try instead:{" "}
                  </span>
                  <span style={{ color: "var(--color-navy-light)" }}>
                    &ldquo;{entry.suggestedAlternative}&rdquo;
                  </span>
                  {entry.principle && (
                    <p className="mt-1" style={{ color: "var(--color-navy-light)" }}>
                      Principle: {entry.principle}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
