import { Link } from "react-router-dom";
import { HeartHandshake } from "lucide-react";

export function TopNav() {
  return (
    <header className="border-b" style={{ borderColor: "var(--color-cream-dark)" }}>
      <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-semibold" style={{ color: "var(--color-navy)" }}>
          <HeartHandshake size={20} style={{ color: "var(--color-teal)" }} />
          CareTalk AI
        </Link>
        <nav className="flex gap-5 text-sm" style={{ color: "var(--color-navy-light)" }}>
          <Link to="/practice">Practice</Link>
          <Link to="/trainer">Trainer Mode</Link>
        </nav>
      </div>
    </header>
  );
}
