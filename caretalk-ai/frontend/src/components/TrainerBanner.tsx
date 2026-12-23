import { motion, AnimatePresence } from "framer-motion";
import { ShieldAlert } from "lucide-react";
import type { SafetyEvent } from "../types";

export function TrainerBanner({
  safety,
  onResume,
  onEnd,
}: {
  safety: SafetyEvent | null;
  onResume: () => void;
  onEnd: () => void;
}) {
  return (
    <AnimatePresence>
      {safety?.triggered && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-[var(--color-navy)]/50 flex items-center justify-center z-50 p-4"
        >
          <motion.div
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="bg-white rounded-2xl p-6 max-w-md w-full card-shadow border-l-4"
            style={{ borderColor: "var(--color-teal)" }}
          >
            <div className="flex items-center gap-2 mb-3">
              <ShieldAlert size={22} style={{ color: "var(--color-teal-dark)" }} />
              <h3 className="font-semibold" style={{ color: "var(--color-navy)" }}>
                Pausing the roleplay
              </h3>
            </div>
            <p className="text-sm leading-relaxed mb-5" style={{ color: "var(--color-navy-light)" }}>
              {safety.message}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={onEnd}
                className="px-4 py-2 rounded-lg text-sm border border-[var(--color-cream-dark)]"
                style={{ color: "var(--color-navy-light)" }}
              >
                End session instead
              </button>
              <button
                onClick={onResume}
                className="px-4 py-2 rounded-lg text-sm text-white font-medium"
                style={{ backgroundColor: "var(--color-teal)" }}
              >
                Resume roleplay
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
