import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { LifeBuoy, Pause, Play, PhoneOff } from "lucide-react";
import { useSession } from "../hooks/useSession";
import { useVoiceInput } from "../hooks/useVoiceInput";
import { speechProvider } from "../services/speech";
import { sessionHistory } from "../services/sessionHistory";
import { MargaretAvatar } from "../components/MargaretAvatar";
import { EmotionMeters } from "../components/EmotionMeters";
import { DifficultySelector } from "../components/DifficultySelector";
import { TranscriptView } from "../components/TranscriptView";
import { MicButton } from "../components/MicButton";
import { TrainerBanner } from "../components/TrainerBanner";
import { FeedbackReportView } from "../components/FeedbackReportView";
import type { Difficulty } from "../types";

function moodFromEmotion(trust: number, resistance: number): "calm" | "wary" | "upset" {
  if (resistance > 65 || trust < 30) return "upset";
  if (resistance > 35 || trust < 60) return "wary";
  return "calm";
}

export function Conversation() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const {
    session,
    loading,
    error,
    feedback,
    startSession,
    sendMessage,
    escalate,
    resume,
    endSession,
    hydrate,
    clearError,
  } = useSession();

  const [textInput, setTextInput] = useState("");
  const [paused, setPaused] = useState(false);
  const [speakingReply, setSpeakingReply] = useState(false);
  const lastSpokenTurnId = useRef<string | null>(null);
  const hydratedRef = useRef<string | null>(null);

  const voice = useVoiceInput((text) => {
    void handleSend(text);
  });

  useEffect(() => {
    if (sessionId && hydratedRef.current !== sessionId && !session) {
      hydratedRef.current = sessionId;
      void hydrate(sessionId);
    }
  }, [sessionId, session, hydrate]);

  // Speak Margaret's newest line whenever it changes.
  useEffect(() => {
    if (!session || session.history.length === 0) return;
    const last = session.history[session.history.length - 1];
    if (last.speaker === "margaret" && last.id !== lastSpokenTurnId.current) {
      lastSpokenTurnId.current = last.id;
      setSpeakingReply(true);
      speechProvider.speak(last.text).finally(() => setSpeakingReply(false));
    }
    if (last.speaker === "trainer" && last.id !== lastSpokenTurnId.current) {
      lastSpokenTurnId.current = last.id;
      setSpeakingReply(true);
      speechProvider.speak(last.text, { rate: 1.0, pitch: 1.0, voiceNameHint: /male/i }).finally(() => setSpeakingReply(false));
    }
  }, [session]);

  async function handleStart(difficulty: Difficulty) {
    const s = await startSession(difficulty);
    if (s) {
      sessionHistory.recordStart(s.sessionId, difficulty, s.attemptNumber, null);
      navigate(`/practice/${s.sessionId}`, { replace: true });
    }
  }

  async function handleSend(text: string) {
    if (!text.trim() || !session || session.ended) return;
    speechProvider.cancelSpeech();
    await sendMessage(text.trim());
    setTextInput("");
  }

  async function handleEnd() {
    if (!session) return;
    speechProvider.cancelSpeech();
    await endSession();
    sessionHistory.recordEnd(session.sessionId);
  }

  async function handleRetry() {
    if (!session) return;
    const s = await startSession(session.difficulty, session.sessionId);
    if (s) {
      sessionHistory.recordStart(s.sessionId, s.difficulty, s.attemptNumber, session.sessionId);
      navigate(`/practice/${s.sessionId}`);
      window.location.reload(); // simplest way to reset local component state for a fresh attempt
    }
  }

  if (!sessionId) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-14">
        <h2 className="text-2xl font-semibold mb-2" style={{ color: "var(--color-navy)" }}>
          Choose a difficulty
        </h2>
        <p className="text-sm mb-6" style={{ color: "var(--color-navy-light)" }}>
          Consent and safety principles are identical at every level — only how calm or anxious
          Margaret starts out, and how much she repeats herself, changes.
        </p>
        <DifficultySelector onSelect={handleStart} disabled={loading} />
        {error && <p className="mt-4 text-sm text-rose-600">{error}</p>}
      </div>
    );
  }

  if (!session) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-14 text-sm" style={{ color: "var(--color-navy-light)" }}>
        {error ? (
          <p className="text-rose-600">{error}</p>
        ) : (
          <p>Loading session...</p>
        )}
      </div>
    );
  }

  if (feedback) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-10">
        <h2 className="text-2xl font-semibold mb-5" style={{ color: "var(--color-navy)" }}>
          Session Feedback
        </h2>
        <FeedbackReportView report={feedback} />
        <div className="flex gap-3 mt-8">
          <button
            onClick={() => navigate(`/trainer/${session.sessionId}`)}
            className="px-5 py-2.5 rounded-xl text-white font-medium"
            style={{ backgroundColor: "var(--color-teal)" }}
          >
            View in Trainer Mode
          </button>
          <button
            onClick={handleRetry}
            className="px-5 py-2.5 rounded-xl font-medium border"
            style={{ borderColor: "var(--color-cream-dark)", color: "var(--color-navy)" }}
          >
            Try again (second attempt)
          </button>
        </div>
      </div>
    );
  }

  const mood = moodFromEmotion(session.emotion.trust, session.emotion.resistance);
  const statusText = voice.status === "listening"
    ? "Listening..."
    : speakingReply
    ? "Margaret is speaking..."
    : loading
    ? "Margaret is thinking..."
    : "Press the microphone to speak";

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 grid md:grid-cols-[280px_1fr] gap-6">
      <aside className="space-y-5">
        <div className="bg-white rounded-2xl card-shadow p-5 text-center">
          <div className="flex justify-center mb-3">
            <MargaretAvatar mood={paused ? "paused" : mood} size={92} speaking={speakingReply} />
          </div>
          <h3 className="font-semibold" style={{ color: "var(--color-navy)" }}>
            Margaret Wilson
          </h3>
          <p className="text-xs mb-4" style={{ color: "var(--color-navy-light)" }}>
            {session.difficulty.charAt(0).toUpperCase() + session.difficulty.slice(1)} &middot; Attempt{" "}
            {session.attemptNumber}
          </p>
          <EmotionMeters emotion={session.emotion} compact />
        </div>

        <div className="bg-white rounded-2xl card-shadow p-4 flex flex-col gap-2">
          <button
            onClick={() => setPaused((p) => !p)}
            className="flex items-center gap-2 text-sm px-3 py-2 rounded-lg hover:bg-[var(--color-cream)]"
            style={{ color: "var(--color-navy)" }}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
            {paused ? "Resume session" : "Pause session"}
          </button>
          <button
            onClick={() => void escalate()}
            className="flex items-center gap-2 text-sm px-3 py-2 rounded-lg hover:bg-amber-50"
            style={{ color: "var(--color-anxiety)" }}
          >
            <LifeBuoy size={16} />
            Speak to trainer
          </button>
          <button
            onClick={handleEnd}
            className="flex items-center gap-2 text-sm px-3 py-2 rounded-lg hover:bg-rose-50"
            style={{ color: "var(--color-resistance)" }}
          >
            <PhoneOff size={16} />
            End session &amp; get feedback
          </button>
        </div>

        {session.demoMode && (
          <p className="text-[11px] px-1" style={{ color: "var(--color-navy-light)" }}>
            Demo mode: no Gemini API key configured. Margaret's replies come from the built-in
            rule-based engine.
          </p>
        )}
      </aside>

      <main className="bg-white rounded-2xl card-shadow p-5 flex flex-col">
        <TranscriptView turns={session.history} />

        {error && (
          <p className="text-sm text-rose-600 mt-3" onClick={clearError}>
            {error}
          </p>
        )}
        {voice.errorMessage && <p className="text-sm text-amber-700 mt-3">{voice.errorMessage}</p>}

        <div className="mt-6 flex flex-col items-center gap-3">
          <p className="text-xs" style={{ color: "var(--color-navy-light)" }}>
            {paused ? "Session paused" : statusText}
          </p>
          <MicButton
            status={voice.status}
            disabled={paused || loading || speakingReply}
            onClick={() => (voice.status === "listening" ? voice.stop() : voice.start())}
          />
          <form
            className="w-full flex gap-2 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend(textInput);
            }}
          >
            <input
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              disabled={paused || loading}
              placeholder="Type what you would say to Margaret..."
              className="flex-1 border rounded-lg px-3 py-2 text-sm"
              style={{ borderColor: "var(--color-cream-dark)" }}
            />
            <button
              type="submit"
              disabled={paused || loading || !textInput.trim()}
              className="px-4 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-40"
              style={{ backgroundColor: "var(--color-teal)" }}
            >
              Send
            </button>
          </form>
        </div>
      </main>

      <TrainerBanner
        safety={session.safety}
        onResume={() => void resume()}
        onEnd={() => void handleEnd()}
      />
    </div>
  );
}
