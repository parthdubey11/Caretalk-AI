import type { Difficulty } from "../types";

export interface SessionHistoryEntry {
  sessionId: string;
  difficulty: Difficulty;
  attemptNumber: number;
  retryOf: string | null;
  startedAt: string;
  endedAt: string | null;
}

const KEY = "caretalk_session_history";

function readAll(): SessionHistoryEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SessionHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function writeAll(entries: SessionHistoryEntry[]) {
  localStorage.setItem(KEY, JSON.stringify(entries));
}

export const sessionHistory = {
  recordStart(sessionId: string, difficulty: Difficulty, attemptNumber: number, retryOf: string | null) {
    const entries = readAll();
    entries.unshift({
      sessionId,
      difficulty,
      attemptNumber,
      retryOf,
      startedAt: new Date().toISOString(),
      endedAt: null,
    });
    writeAll(entries.slice(0, 50));
  },
  recordEnd(sessionId: string) {
    const entries = readAll();
    const entry = entries.find((e) => e.sessionId === sessionId);
    if (entry) entry.endedAt = new Date().toISOString();
    writeAll(entries);
  },
  list(): SessionHistoryEntry[] {
    return readAll();
  },
  get(sessionId: string): SessionHistoryEntry | undefined {
    return readAll().find((e) => e.sessionId === sessionId);
  },
};
