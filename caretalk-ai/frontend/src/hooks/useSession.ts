import { useCallback, useState } from "react";
import { api, ApiError } from "../services/api";
import type { Difficulty, FeedbackReport, SessionState } from "../types";

interface UseSessionResult {
  session: SessionState | null;
  loading: boolean;
  error: string | null;
  feedback: FeedbackReport | null;
  startSession: (difficulty: Difficulty, retryOf?: string) => Promise<SessionState | null>;
  sendMessage: (text: string) => Promise<SessionState | null>;
  escalate: () => Promise<void>;
  resume: () => Promise<void>;
  endSession: () => Promise<FeedbackReport | null>;
  hydrate: (sessionId: string) => Promise<SessionState | null>;
  clearError: () => void;
}

export function useSession(): UseSessionResult {
  const [session, setSession] = useState<SessionState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackReport | null>(null);

  const runGuarded = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    setLoading(true);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Something went wrong.";
      setError(message);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const startSession = useCallback(
    (difficulty: Difficulty, retryOf?: string) =>
      runGuarded(async () => {
        const s = await api.createSession(difficulty, retryOf);
        setSession(s);
        setFeedback(null);
        return s;
      }),
    [runGuarded]
  );

  const sendMessage = useCallback(
    (text: string) =>
      runGuarded(async () => {
        if (!session) throw new ApiError("No active session.", 0);
        const s = await api.sendMessage(session.sessionId, text);
        setSession(s);
        return s;
      }),
    [session, runGuarded]
  );

  const escalate = useCallback(async () => {
    if (!session) return;
    await runGuarded(async () => {
      const s = await api.escalate(session.sessionId);
      setSession(s);
      return s;
    });
  }, [session, runGuarded]);

  const resume = useCallback(async () => {
    if (!session) return;
    await runGuarded(async () => {
      const s = await api.resume(session.sessionId);
      setSession(s);
      return s;
    });
  }, [session, runGuarded]);

  const endSession = useCallback(
    () =>
      runGuarded(async () => {
        if (!session) throw new ApiError("No active session.", 0);
        const report = await api.endSession(session.sessionId);
        setFeedback(report);
        setSession((prev) => (prev ? { ...prev, ended: true } : prev));
        return report;
      }),
    [session, runGuarded]
  );

  const hydrate = useCallback(
    (sessionId: string) =>
      runGuarded(async () => {
        const s = await api.getSession(sessionId);
        setSession(s);
        return s;
      }),
    [runGuarded]
  );

  return {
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
    clearError: () => setError(null),
  };
}
