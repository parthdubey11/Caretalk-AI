import { motion } from "framer-motion";

interface MargaretAvatarProps {
  mood?: "calm" | "wary" | "upset" | "paused";
  size?: number;
  /** True while Margaret's voice is actually playing, to animate her talking. */
  speaking?: boolean;
}

const ringColor: Record<NonNullable<MargaretAvatarProps["mood"]>, string> = {
  calm: "#4f7f78",
  wary: "#c98a4b",
  upset: "#b5583f",
  paused: "#8fa98a",
};

export function MargaretAvatar({ mood = "calm", size = 88, speaking = false }: MargaretAvatarProps) {
  const color = ringColor[mood];
  return (
    <div className="relative inline-block" style={{ width: size, height: size }}>
      {speaking && (
        <motion.span
          className="absolute inset-0 rounded-full"
          style={{ backgroundColor: color }}
          animate={{ scale: [1, 1.18, 1], opacity: [0.35, 0, 0.35] }}
          transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        />
      )}
      <div
        className="relative rounded-full flex items-center justify-center bg-[var(--color-cream-dark)] transition-colors duration-500"
        style={{ width: size, height: size, border: `3px solid ${color}` }}
        role="img"
        aria-label={
          speaking
            ? "Illustrated portrait of Margaret, a fictional elderly care-home resident, currently speaking"
            : "Illustrated portrait of Margaret, a fictional elderly care-home resident"
        }
      >
        <svg viewBox="0 0 100 100" width={size * 0.78} height={size * 0.78} aria-hidden="true">
          <circle cx="50" cy="40" r="21" fill="#e8c9a0" />
          <path d="M18 98 Q50 58 82 98 Z" fill="#6c7fb0" />
          <path d="M27 32 Q50 10 73 32 Q75 20 50 16 Q25 20 27 32 Z" fill="#d9d4ca" />
          <circle cx="42" cy="40" r="1.6" fill="#3a2e22" />
          <circle cx="58" cy="40" r="1.6" fill="#3a2e22" />
          <motion.path
            d="M42 50 Q50 54 58 50"
            stroke="#a9775a"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
            style={{ transformOrigin: "50px 51px" }}
            animate={
              speaking
                ? { scaleY: [1, 2.4, 1.2, 2, 1], scaleX: [1, 0.92, 1, 0.95, 1] }
                : { scaleY: 1, scaleX: 1 }
            }
            transition={
              speaking
                ? { duration: 0.65, repeat: Infinity, ease: "easeInOut" }
                : { duration: 0.2 }
            }
          />
        </svg>
      </div>
    </div>
  );
}
