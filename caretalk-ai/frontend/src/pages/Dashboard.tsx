import { Link } from "react-router-dom";
import { Heart, MessageCircle, ShieldCheck, GraduationCap } from "lucide-react";
import { MargaretProfileCard } from "../components/MargaretProfileCard";

const OBJECTIVES = [
  { icon: MessageCircle, text: "Communicate patiently and respectfully" },
  { icon: Heart, text: "Understand feelings and respond with empathy" },
  { icon: ShieldCheck, text: "Respect boundaries, consent and dignity" },
  { icon: GraduationCap, text: "Recognise when to ask a trainer for help" },
];

export function Dashboard() {
  return (
    <div className="max-w-5xl mx-auto px-6 py-12">
      <header className="mb-10">
        <p className="text-sm font-semibold tracking-wide uppercase mb-2" style={{ color: "var(--color-teal-dark)" }}>
          CareTalk AI
        </p>
        <h1 className="text-4xl font-semibold mb-3" style={{ color: "var(--color-navy)" }}>
          Practice a difficult conversation, safely
        </h1>
        <p className="text-base max-w-2xl" style={{ color: "var(--color-navy-light)" }}>
          CareTalk AI is a voice-based communication training simulator. You'll speak with
          Margaret, a fictional 82-year-old care-home resident who is reluctant to have a shower
          today. The goal isn't to get her into the shower — it's to practise patient,
          consent-aware, dignity-preserving communication.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-5 mb-10">
        <div className="md:col-span-3">
          <MargaretProfileCard />
        </div>
        <div className="md:col-span-2 bg-white rounded-2xl card-shadow p-6 flex flex-col justify-between">
          <div>
            <h3 className="font-semibold mb-2" style={{ color: "var(--color-navy)" }}>
              You will be practising
            </h3>
            <ul className="space-y-2.5">
              {OBJECTIVES.map((o, i) => (
                <li key={i} className="flex items-center gap-2.5 text-sm" style={{ color: "var(--color-navy-light)" }}>
                  <o.icon size={16} style={{ color: "var(--color-teal)" }} />
                  {o.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-4">
        <Link
          to="/practice"
          className="px-6 py-3 rounded-xl text-white font-medium card-shadow"
          style={{ backgroundColor: "var(--color-teal)" }}
        >
          Start Practice
        </Link>
        <Link
          to="/trainer"
          className="px-6 py-3 rounded-xl font-medium border"
          style={{ borderColor: "var(--color-cream-dark)", color: "var(--color-navy)" }}
        >
          Trainer Mode
        </Link>
      </div>

      <p className="mt-10 text-xs max-w-2xl" style={{ color: "var(--color-navy-light)" }}>
        Margaret Wilson is an entirely fictional character. No real resident or student data is
        collected or stored. This tool supports training and reflection — it is not a clinical
        assessment and not a substitute for supervised practice.
      </p>
    </div>
  );
}
