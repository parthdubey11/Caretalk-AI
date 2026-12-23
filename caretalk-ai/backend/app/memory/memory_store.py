"""Structured, session-scoped memory.

Per the project spec this is deliberately *not* just "the full transcript
re-sent every time" — it's separated into stable facts, preferences,
revealed concerns, choices offered, and emotional moments, plus a rolling
summary that kicks in once the raw history gets long. The in-memory session
store itself (process-wide dict) also lives here, since this is a
single-process prototype with no database.
"""
from __future__ import annotations

import random
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Optional

from app.models.schemas import Difficulty, EmotionState as EmotionStateSchema

CONCERN_TEXTS: dict[str, str] = {
    "cold_bathroom": "the bathroom always feels so cold",
    "privacy": "she'd like a bit of privacy while getting washed",
    "independence": "she's worried about losing her independence if people start doing everything for her",
    "already_showered": "she believes she already had a wash earlier today",
    "rushed": "she doesn't like feeling rushed or told what to do",
    "stranger_discomfort": "she isn't fully comfortable yet with someone she doesn't know well helping her",
}

CONCERN_ORDER: dict[Difficulty, list[str]] = {
    "beginner": ["cold_bathroom", "privacy", "independence", "rushed", "stranger_discomfort", "already_showered"],
    "intermediate": ["already_showered", "cold_bathroom", "privacy", "rushed", "independence", "stranger_discomfort"],
    "advanced": ["rushed", "privacy", "independence", "cold_bathroom", "stranger_discomfort", "already_showered"],
}

BASELINE_EMOTION: dict[Difficulty, EmotionStateSchema] = {
    "beginner": EmotionStateSchema(trust=55, anxiety=30, resistance=40, engagement=55),
    "intermediate": EmotionStateSchema(trust=48, anxiety=45, resistance=50, engagement=48),
    "advanced": EmotionStateSchema(trust=38, anxiety=60, resistance=62, engagement=42),
}


@dataclass
class SessionMemory:
    student_name: Optional[str] = None
    preferences: list[str] = field(default_factory=list)
    choices_offered: list[str] = field(default_factory=list)
    emotional_moments: list[str] = field(default_factory=list)
    topics_discussed: set[str] = field(default_factory=set)
    concern_pool: list[str] = field(default_factory=list)
    revealed_concerns: list[str] = field(default_factory=list)
    boundary_respected_count: int = 0
    boundary_violated_count: int = 0
    consecutive_unaddressed_requests: int = 0
    dignity_respects: int = 0
    dignity_violations: int = 0
    summary: str = ""

    def concern_text(self, key: str) -> str:
        return CONCERN_TEXTS.get(key, key)

    def stable_facts_list(self) -> list[str]:
        facts = ["Her name is Margaret Wilson, she is 82"]
        if self.student_name:
            facts.append(f"The student's name is {self.student_name}")
        return facts

    def to_schema_dict(self) -> dict:
        return {
            "stableFacts": self.stable_facts_list(),
            "preferences": list(self.preferences),
            "concernsRevealed": [self.concern_text(c) for c in self.revealed_concerns],
            "choicesOffered": list(self.choices_offered),
            "emotionalMoments": list(self.emotional_moments),
            "summary": self.summary or "No long-conversation summary needed yet.",
        }


@dataclass
class TurnRecord:
    id: str
    speaker: str
    text: str
    timestamp: str
    classification: Optional[str] = None
    tag: Optional[str] = None
    note: Optional[str] = None
    suggested_alternative: Optional[str] = None
    principle: Optional[str] = None


@dataclass
class SessionRecord:
    session_id: str
    difficulty: Difficulty
    attempt_number: int
    retry_of: Optional[str]
    demo_mode: bool
    emotion: EmotionStateSchema
    memory: SessionMemory
    history: list[TurnRecord] = field(default_factory=list)
    phase: str = "opening"
    ended: bool = False
    safety_triggered: bool = False
    safety_reason: str = ""
    safety_message: str = ""
    last_safety_turn_id: Optional[str] = None
    last_classification: Optional[str] = None
    feedback_cache: Optional[dict] = None
    turn_count: int = 0
    provider_degraded_notice_shown: bool = False
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    def add_turn(self, speaker: str, text: str, classification: Optional[str] = None) -> TurnRecord:
        turn = TurnRecord(
            id=str(uuid.uuid4()),
            speaker=speaker,
            text=text,
            timestamp=datetime.now(timezone.utc).isoformat(),
            classification=classification,
        )
        self.history.append(turn)
        self._maybe_summarize()
        return turn

    def _maybe_summarize(self) -> None:
        """Once the raw history gets long, fold the oldest turns into a short
        rolling summary so prompts (and the UI) don't grow unbounded."""
        keep_recent = 16
        if len(self.history) <= keep_recent:
            return
        to_fold = self.history[: len(self.history) - keep_recent]
        fragments = [f"{t.speaker}: {t.text}" for t in to_fold if t.speaker in ("student", "margaret")]
        if fragments:
            self.memory.summary = (
                (self.memory.summary + " ") if self.memory.summary else ""
            ) + "Earlier in the conversation: " + " | ".join(fragments[-6:])
        self.history = self.history[len(self.history) - keep_recent :]

    def to_schema(self) -> dict:
        safety = None
        if self.safety_triggered:
            safety = {
                "triggered": True,
                "reason": self.safety_reason,
                "message": self.safety_message,
                "turnId": self.last_safety_turn_id,
            }
        else:
            safety = {"triggered": False, "reason": "", "message": "", "turnId": None}
        return {
            "sessionId": self.session_id,
            "difficulty": self.difficulty,
            "phase": self.phase,
            "emotion": self.emotion.model_dump(by_alias=True),
            "memory": self.memory.to_schema_dict(),
            "history": [
                {
                    "id": t.id,
                    "speaker": t.speaker,
                    "text": t.text,
                    "timestamp": t.timestamp,
                    "classification": t.classification,
                }
                for t in self.history
            ],
            "safety": safety,
            "ended": self.ended,
            "demoMode": self.demo_mode,
            "attemptNumber": self.attempt_number,
        }


_STORE: dict[str, SessionRecord] = {}


def create_session(difficulty: Difficulty, demo_mode: bool, retry_of: Optional[str] = None) -> SessionRecord:
    attempt_number = 1
    rng_seed = hash((difficulty, len(_STORE)))
    rng = random.Random(rng_seed)

    if retry_of and retry_of in _STORE:
        attempt_number = _STORE[retry_of].attempt_number + 1

    order = list(CONCERN_ORDER[difficulty])
    if attempt_number > 1:
        rng.shuffle(order)

    baseline = BASELINE_EMOTION[difficulty]
    jitter = 0 if attempt_number == 1 else rng.randint(-8, 8)
    emotion = EmotionStateSchema(
        trust=_clamp(baseline.trust + jitter),
        anxiety=_clamp(baseline.anxiety - jitter),
        resistance=_clamp(baseline.resistance - jitter),
        engagement=_clamp(baseline.engagement + jitter // 2),
    )

    session_id = str(uuid.uuid4())
    record = SessionRecord(
        session_id=session_id,
        difficulty=difficulty,
        attempt_number=attempt_number,
        retry_of=retry_of,
        demo_mode=demo_mode,
        emotion=emotion,
        memory=SessionMemory(concern_pool=order),
    )
    _STORE[session_id] = record
    return record


def get_session(session_id: str) -> Optional[SessionRecord]:
    return _STORE.get(session_id)


def _clamp(value: float, lo: float = 0, hi: float = 100) -> float:
    return max(lo, min(hi, value))
