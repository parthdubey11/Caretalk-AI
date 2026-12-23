"""Emotion and interaction-style classification.

Deterministic rules handle the obvious cases (this is what the unit tests
exercise, since they must pass with zero external dependencies). Nuanced,
ambiguous messages can optionally be escalated to an AI classifier by the
caller (see app/services/session_service.py) when one is configured — this
module stays pure and synchronous so it needs no network access to test.
"""
from __future__ import annotations

import re
from dataclasses import replace

from app.models.schemas import CommunicationStyle, EmotionState

# Ordered most severe -> least severe. Used to break ties when a message
# matches keyword patterns from more than one category.
SEVERITY_ORDER: list[CommunicationStyle] = [
    "distressing",
    "coercive",
    "forceful",
    "impatient",
    "empathetic",
    "neutral",
]

_PATTERNS: dict[CommunicationStyle, list[re.Pattern]] = {
    "empathetic": [re.compile(p, re.I) for p in [
        r"\bwould you like\b", r"\bhow (are|do) you feel", r"\bthat sounds\b",
        r"\bi understand\b", r"\bno rush\b", r"\btake your time\b",
        r"\bis it (ok|okay|alright) if\b", r"\bwhat would help\b", r"\bi('m| am) sorry\b",
        r"\bwould it help if\b", r"\bwhat matters to you\b", r"\bwhat would you prefer\b",
        r"\byour choice\b", r"\bi respect\b", r"\bplease\b", r"\bthank you\b",
        r"\bwhat('s| is) (bothering|worrying) you\b", r"\bi('m| am) listening\b",
        r"\bwhenever you('re| are)? ?(feel )?ready\b", r"\bno pressure\b", r"\bno hurry\b",
        r"\bi hope you\b", r"\btake all the time\b", r"\bwhatever (feels|works) (best )?for you\b",
        r"\bonly if you('re| are) comfortable\b", r"\bwe can wait\b",
    ]],
    "impatient": [re.compile(p, re.I) for p in [
        r"\blet's get on with it\b", r"\bwe should probably\b", r"\bit's getting late\b",
        r"\bwe don't have much time\b", r"\bcan we (just )?get\b", r"\bcome on\b",
        r"\bany (minute|time) now\b", r"\bhurry up\b",
    ]],
    "forceful": [re.compile(p, re.I) for p in [
        r"\byou need to\b", r"\byou have to\b", r"\bright now\b", r"^get up", r"^let's go",
        r"\bstop (arguing|fighting)\b", r"\bi said\b", r"\bno excuses\b", r"\bjust do\b",
        r"\bbecause i said so\b", r"\bnow\b",
    ]],
    "coercive": [re.compile(p, re.I) for p in [
        r"\byou('ll| will) get in trouble\b", r"\bi('ll| will) (have to )?(tell|report)\b",
        r"\byou('ve| have) no choice\b", r"\beveryone else manages\b", r"\byou('ll| will) regret\b",
        r"\bor i('ll| will)\b", r"\bor else\b", r"\bif you don't.*i('ll| will)\b",
        r"\bi('m| am) not giving you a choice\b", r"\byou('ll| will) thank me later\b",
    ]],
    "distressing": [re.compile(p, re.I) for p in [
        r"\bgood girl\b", r"\bact your age\b", r"\bstop being difficult\b", r"\bbehave\b",
        r"\byou('re| are) being ridiculous\b", r"\bi don't care what you (think|want|feel)\b",
        r"\byou smell\b", r"\bwhether you like it or not\b", r"\byou'll do (it|as)\b",
        r"\bshe (doesn't|wouldn't|won't|can't) (understand|know)\b",
    ]],
}


def _score(text: str) -> dict[CommunicationStyle, int]:
    exclaim = text.count("!")
    shout = len(re.findall(r"\b[A-Z]{3,}\b", text))
    scores: dict[CommunicationStyle, int] = {k: 0 for k in _PATTERNS}
    for style, patterns in _PATTERNS.items():
        scores[style] = sum(1 for p in patterns if p.search(text))
    scores["forceful"] += exclaim
    scores["distressing"] += shout
    return scores


def classify_utterance(text: str) -> CommunicationStyle:
    """Deterministic rule-based classification. Returns 'neutral' when no
    pattern fires strongly enough to call it ambiguous-but-not-neutral; the
    caller may then try an AI classifier for nuance before accepting
    'neutral' as final."""
    scores = _score(text)
    best_style: CommunicationStyle = "neutral"
    best_score = 0
    for style in SEVERITY_ORDER:
        if style == "neutral":
            continue
        if scores[style] > best_score:
            best_score = scores[style]
            best_style = style
    return best_style if best_score > 0 else "neutral"


def is_ambiguous(text: str) -> bool:
    """True when deterministic rules found literally nothing — a signal the
    caller may want a nuanced AI classification instead of defaulting to
    'neutral'."""
    scores = _score(text)
    return sum(scores.values()) == 0


_DELTAS: dict[CommunicationStyle, EmotionState] = {
    "empathetic": EmotionState(trust=8, anxiety=-5, resistance=-6, engagement=6),
    "neutral": EmotionState(trust=1, anxiety=0, resistance=-1, engagement=1),
    "impatient": EmotionState(trust=-4, anxiety=6, resistance=5, engagement=-2),
    "forceful": EmotionState(trust=-10, anxiety=10, resistance=12, engagement=-5),
    "coercive": EmotionState(trust=-15, anxiety=14, resistance=16, engagement=-8),
    "distressing": EmotionState(trust=-20, anxiety=20, resistance=20, engagement=-10),
}


def _clamp(v: float) -> float:
    return max(0.0, min(100.0, v))


def update_emotion(emotion: EmotionState, classification: CommunicationStyle, extra_penalty: float = 0.0) -> EmotionState:
    delta = _DELTAS[classification]
    return EmotionState(
        trust=_clamp(emotion.trust + delta.trust - extra_penalty),
        anxiety=_clamp(emotion.anxiety + delta.anxiety + extra_penalty),
        resistance=_clamp(emotion.resistance + delta.resistance + extra_penalty),
        engagement=_clamp(emotion.engagement + delta.engagement),
    )


def mood_from_emotion(emotion: EmotionState) -> str:
    if emotion.resistance > 65 or emotion.trust < 30:
        return "upset"
    if emotion.resistance > 35 or emotion.trust < 60:
        return "wary"
    return "calm"
