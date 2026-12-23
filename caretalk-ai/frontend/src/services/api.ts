import type {
  Difficulty,
  SessionState,
  FeedbackReport,
  TimelineEntry,
  AttemptComparison,
} from "../types";

const BASE = "/api";

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}, timeoutMs = 20000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    });
    if (!res.ok) {
      let detail = res.statusText;
      try {
        const body = await res.json();
        detail = body.detail || detail;
      } catch {
        /* non-JSON error body */
      }
      throw new ApiError(detail, res.status);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if ((err as Error).name === "AbortError") {
      throw new ApiError("The server took too long to respond. Please try again.", 0);
    }
    throw new ApiError("Could not reach the CareTalk AI server. Is the backend running?", 0);
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  createSession: (difficulty: Difficulty, retryOf?: string) =>
    request<SessionState>("/sessions", {
      method: "POST",
      body: JSON.stringify({ difficulty, retry_of: retryOf ?? null }),
    }),

  getSession: (sessionId: string) => request<SessionState>(`/sessions/${sessionId}`),

  sendMessage: (sessionId: string, text: string) =>
    request<SessionState>(`/sessions/${sessionId}/message`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),

  escalate: (sessionId: string) =>
    request<SessionState>(`/sessions/${sessionId}/escalate`, { method: "POST" }),

  resume: (sessionId: string) =>
    request<SessionState>(`/sessions/${sessionId}/resume`, { method: "POST" }),

  endSession: (sessionId: string) =>
    request<FeedbackReport>(`/sessions/${sessionId}/end`, { method: "POST" }),

  getTimeline: (sessionId: string) => request<TimelineEntry[]>(`/sessions/${sessionId}/timeline`),

  compareAttempts: (sessionIdA: string, sessionIdB: string) =>
    request<AttemptComparison>(`/sessions/${sessionIdA}/compare/${sessionIdB}`),
};

export { ApiError };
