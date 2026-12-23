import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../services/api";
import { sessionHistory, type SessionHistoryEntry } from "../services/sessionHistory";
import { TimelineView } from "../components/TimelineView";
import { FeedbackReportView } from "../components/FeedbackReportView";
import { AttemptComparisonView } from "../components/AttemptComparisonView";
import type { AttemptComparison, FeedbackReport, TimelineEntry } from "../types";

function TrainerModeList() {
  const entries = sessionHistory.list();
  return (
    <div className="max-w-3xl mx-auto px-6 py-10">
      <h2 className="text-2xl font-semibold mb-2" style={{ color: "var(--color-navy)" }}>
        Trainer Mode
      </h2>
      <p className="text-sm mb-6" style={{ color: "var(--color-navy-light)" }}>
        Review a past session's timeline, feedback, and compare attempts. Sessions you've
        practiced on this device appear below.
      </p>
      {entries.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--color-navy-light)" }}>
          No sessions yet.{" "}
          <Link to="/practice" className="underline" style={{ color: "var(--color-teal-dark)" }}>
            Start a practice session
          </Link>{" "}
          first.
        </p>
      ) : (
        <ul className="space-y-2">
          {entries.map((e) => (
            <li key={e.sessionId}>
              <Link
                to={`/trainer/${e.sessionId}`}
                className="flex items-center justify-between bg-white rounded-xl card-shadow px-4 py-3 hover:-translate-y-0.5 transition"
              >
                <span className="text-sm" style={{ color: "var(--color-navy)" }}>
                  {e.difficulty} &middot; Attempt {e.attemptNumber}
                </span>
                <span className="text-xs" style={{ color: "var(--color-navy-light)" }}>
                  {e.endedAt ? "Completed" : "In progress"} &middot;{" "}
                  {new Date(e.startedAt).toLocaleString()}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TrainerModeDetail({ sessionId }: { sessionId: string }) {
  const navigate = useNavigate();
  const [timeline, setTimeline] = useState<TimelineEntry[] | null>(null);
  const [feedback, setFeedback] = useState<FeedbackReport | null>(null);
  const [comparison, setComparison] = useState<AttemptComparison | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const entry = sessionHistory.get(sessionId);
  const linked: SessionHistoryEntry | undefined = entry
    ? sessionHistory.list().find((e) => e.retryOf === sessionId || e.sessionId === entry.retryOf)
    : undefined;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tl = await api.getTimeline(sessionId);
      setTimeline(tl);
    } catch {
      setTimeline([]);
    }
    try {
      const fb = await api.getSession(sessionId);
      if (fb.ended) {
        // feedback is cached server-side once a session ends; re-ending is a no-op read
        const report = await api.endSession(sessionId);
        setFeedback(report);
      }
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
    }
    setLoading(false);
  }, [sessionId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCompare() {
    if (!linked) return;
    try {
      const a = sessionId;
      const b = linked.sessionId;
      const result = await api.compareAttempts(a, b);
      setComparison(result);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
    }
  }

  async function handleRetry() {
    if (!entry) return;
    const s = await api.createSession(entry.difficulty, sessionId);
    sessionHistory.recordStart(s.sessionId, entry.difficulty, s.attemptNumber, sessionId);
    navigate(`/practice/${s.sessionId}`);
  }

  return (
    <div className="max-w-4xl mx-auto px-6 py-10 space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold" style={{ color: "var(--color-navy)" }}>
            Trainer Mode
          </h2>
          <p className="text-sm" style={{ color: "var(--color-navy-light)" }}>
            {entry ? `${entry.difficulty} · Attempt ${entry.attemptNumber}` : sessionId}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleRetry}
            className="px-4 py-2 rounded-lg text-sm font-medium border"
            style={{ borderColor: "var(--color-cream-dark)", color: "var(--color-navy)" }}
          >
            Second attempt
          </button>
          {linked?.endedAt && (
            <button
              onClick={handleCompare}
              className="px-4 py-2 rounded-lg text-sm font-medium text-white"
              style={{ backgroundColor: "var(--color-teal)" }}
            >
              Compare attempts
            </button>
          )}
        </div>
      </div>

      {error && <p className="text-sm text-rose-600">{error}</p>}
      {loading && <p className="text-sm" style={{ color: "var(--color-navy-light)" }}>Loading...</p>}

      {comparison && (
        <section>
          <h3 className="font-semibold mb-3" style={{ color: "var(--color-navy)" }}>
            Attempt comparison
          </h3>
          <AttemptComparisonView comparison={comparison} />
        </section>
      )}

      <section>
        <h3 className="font-semibold mb-3" style={{ color: "var(--color-navy)" }}>
          Conversation timeline
        </h3>
        {timeline && <TimelineView entries={timeline} />}
      </section>

      {feedback && (
        <section>
          <h3 className="font-semibold mb-3" style={{ color: "var(--color-navy)" }}>
            Session feedback
          </h3>
          <FeedbackReportView report={feedback} />
        </section>
      )}
    </div>
  );
}

export function TrainerMode() {
  const { sessionId } = useParams();
  if (!sessionId) return <TrainerModeList />;
  return <TrainerModeDetail sessionId={sessionId} />;
}
