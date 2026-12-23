export type Difficulty = "beginner" | "intermediate" | "advanced";

export interface EmotionState {
  trust: number;
  anxiety: number;
  resistance: number;
  engagement: number;
}

export type CommunicationStyle =
  | "empathetic"
  | "neutral"
  | "impatient"
  | "forceful"
  | "coercive"
  | "distressing";

export type Speaker = "margaret" | "student" | "system" | "trainer";

export interface TranscriptTurn {
  id: string;
  speaker: Speaker;
  text: string;
  timestamp: string;
  classification?: CommunicationStyle;
}

export interface SafetyEvent {
  triggered: boolean;
  reason: string;
  message: string;
  turnId?: string;
}

export interface MemorySummary {
  stableFacts: string[];
  preferences: string[];
  concernsRevealed: string[];
  choicesOffered: string[];
  emotionalMoments: string[];
  summary: string;
}

export interface SessionState {
  sessionId: string;
  difficulty: Difficulty;
  phase: string;
  emotion: EmotionState;
  memory: MemorySummary;
  history: TranscriptTurn[];
  safety: SafetyEvent | null;
  ended: boolean;
  demoMode: boolean;
  attemptNumber: number;
}

export type FeedbackRating = "needs_improvement" | "developing" | "good" | "excellent";

export interface FeedbackExample {
  quote: string;
  comment: string;
}

export interface FeedbackCategory {
  rating: FeedbackRating;
  summary: string;
  examples: FeedbackExample[];
  suggestedWording: string[];
}

export interface FeedbackReport {
  communication: FeedbackCategory;
  consent: FeedbackCategory;
  dignity: FeedbackCategory;
  whatWentWell: string[];
  whatToImprove: string[];
  takeaway: string;
  insufficientEvidence: boolean;
  demoMode: boolean;
}

export type TimelineTag = "empathetic" | "missed_opportunity" | "consent_concern" | "neutral";

export interface TimelineEntry {
  turnId: string;
  speaker: Speaker;
  text: string;
  tag: TimelineTag;
  note: string | null;
  suggestedAlternative: string | null;
  principle: string | null;
}

export interface AttemptComparison {
  sessionA: { sessionId: string; attemptNumber: number; emotion: EmotionState; feedback: FeedbackReport };
  sessionB: { sessionId: string; attemptNumber: number; emotion: EmotionState; feedback: FeedbackReport };
  deltas: { trust: number; anxiety: number; resistance: number; engagement: number };
  narrative: string;
}
