import { MargaretAvatar } from "./MargaretAvatar";

export function MargaretProfileCard() {
  return (
    <div className="bg-white rounded-2xl card-shadow p-6 flex gap-5 items-start">
      <MargaretAvatar mood="calm" size={72} />
      <div className="flex-1">
        <h3 className="text-lg font-semibold" style={{ color: "var(--color-navy)" }}>
          Margaret Wilson
        </h3>
        <p className="text-sm text-[var(--color-teal-dark)] font-medium mb-2">
          82 &middot; Fictional care-home resident &middot; Mild memory loss
        </p>
        <p className="text-sm leading-relaxed" style={{ color: "var(--color-navy-light)" }}>
          Independent and values her privacy. Sometimes forgets recent details and can repeat
          herself. Dislikes being rushed or ordered about, and responds far better to patience,
          empathy and genuine choices. Today, she's reluctant to have a shower.
        </p>
        <p className="mt-3 text-xs italic" style={{ color: "var(--color-navy-light)" }}>
          Margaret is an entirely fictional character used for training purposes only. Her
          portrait is a simple illustration, not a depiction of any real person.
        </p>
      </div>
    </div>
  );
}
