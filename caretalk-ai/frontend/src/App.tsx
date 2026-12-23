import { Routes, Route } from "react-router-dom";
import { TopNav } from "./components/TopNav";
import { Dashboard } from "./pages/Dashboard";
import { Conversation } from "./pages/Conversation";
import { TrainerMode } from "./pages/TrainerMode";

export default function App() {
  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--color-cream)" }}>
      <TopNav />
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/practice" element={<Conversation />} />
        <Route path="/practice/:sessionId" element={<Conversation />} />
        <Route path="/trainer" element={<TrainerMode />} />
        <Route path="/trainer/:sessionId" element={<TrainerMode />} />
      </Routes>
    </div>
  );
}
