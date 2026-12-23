interface MargaretAvatarProps {
  mood?: "calm" | "wary" | "upset" | "paused";
  size?: number;
}

const ringColor: Record<NonNullable<MargaretAvatarProps["mood"]>, string> = {
  calm: "#4f7f78",
  wary: "#c98a4b",
  upset: "#b5583f",
  paused: "#8fa98a",
};

export function MargaretAvatar({ mood = "calm", size = 88 }: MargaretAvatarProps) {
  return (
    <div
      className="rounded-full flex items-center justify-center bg-[var(--color-cream-dark)] transition-colors duration-500"
      style={{
        width: size,
        height: size,
        border: `3px solid ${ringColor[mood]}`,
      }}
      role="img"
      aria-label="Illustrated portrait of Margaret, a fictional elderly care-home resident"
    >
      <svg viewBox="0 0 100 100" width={size * 0.78} height={size * 0.78} aria-hidden="true">
        <circle cx="50" cy="40" r="21" fill="#e8c9a0" />
        <path d="M18 98 Q50 58 82 98 Z" fill="#6c7fb0" />
        <path d="M27 32 Q50 10 73 32 Q75 20 50 16 Q25 20 27 32 Z" fill="#d9d4ca" />
        <circle cx="42" cy="40" r="1.6" fill="#3a2e22" />
        <circle cx="58" cy="40" r="1.6" fill="#3a2e22" />
        <path d="M42 50 Q50 54 58 50" stroke="#a9775a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </svg>
    </div>
  );
}
