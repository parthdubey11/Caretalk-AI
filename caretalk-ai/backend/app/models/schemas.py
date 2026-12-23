"""Pydantic models shared across the API.

All models use a camelCase alias generator so the JSON wire format matches
the frontend's TypeScript types exactly, while the Python code itself stays
snake_case.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


Difficulty = Literal["beginner", "intermediate", "advanced"]
Speaker = Literal["margaret", "student", "system", "trainer"]
CommunicationStyle = Literal[
    "empathetic", "neutral", "impatient", "forceful", "coercive", "distressing"
]
FeedbackRating = Literal["needs_improvement", "developing", "good", "excellent"]
TimelineTag = Literal["empathetic", "missed_opportunity", "consent_concern", "neutral"]


class EmotionState(CamelModel):
    trust: float = 50.0
    anxiety: float = 40.0
    resistance: float = 50.0
    engagement: float = 50.0


class TranscriptTurn(CamelModel):
    id: str
    speaker: Speaker
    text: str
    timestamp: str
    classification: Optional[CommunicationStyle] = None


class SafetyEvent(CamelModel):
    triggered: bool = False
    reason: str = ""
    message: str = ""
    turn_id: Optional[str] = None


class MemorySummary(CamelModel):
    stable_facts: list[str] = []
    preferences: list[str] = []
    concerns_revealed: list[str] = []
    choices_offered: list[str] = []
    emotional_moments: list[str] = []
    summary: str = ""


class SessionState(CamelModel):
    session_id: str
    difficulty: Difficulty
    phase: str
    emotion: EmotionState
    memory: MemorySummary
    history: list[TranscriptTurn]
    safety: Optional[SafetyEvent]
    ended: bool
    demo_mode: bool
    attempt_number: int


class FeedbackExample(CamelModel):
    quote: str
    comment: str


class FeedbackCategory(CamelModel):
    rating: FeedbackRating
    summary: str
    examples: list[FeedbackExample] = []
    suggested_wording: list[str] = []


class FeedbackReport(CamelModel):
    communication: FeedbackCategory
    consent: FeedbackCategory
    dignity: FeedbackCategory
    what_went_well: list[str]
    what_to_improve: list[str]
    takeaway: str
    insufficient_evidence: bool = False
    demo_mode: bool = False


class TimelineEntry(CamelModel):
    turn_id: str
    speaker: Speaker
    text: str
    tag: TimelineTag
    note: Optional[str] = None
    suggested_alternative: Optional[str] = None
    principle: Optional[str] = None


class AttemptSummary(CamelModel):
    session_id: str
    attempt_number: int
    emotion: EmotionState
    feedback: FeedbackReport


class AttemptComparison(CamelModel):
    session_a: AttemptSummary
    session_b: AttemptSummary
    deltas: EmotionState
    narrative: str


class CreateSessionRequest(CamelModel):
    difficulty: Difficulty = "beginner"
    retry_of: Optional[str] = None


class MessageRequest(CamelModel):
    text: str
