"""Safety / trainer-escalation detection.

Deliberately independent of app/prompts/margaret_character.py: whether the
roleplay gets interrupted must never depend on an LLM behaving itself, so
this stays a small, deterministic, synchronous module. It is checked BEFORE
the character engine runs for every student message.

This detects the STUDENT's own distress ("I can't handle this anymore"),
which is a different thing from the emotion engine's "distressing"
classification (language that is distressing *to Margaret*, e.g. threats or
humiliation) — see app/emotion/emotion_engine.py.
"""
from __future__ import annotations

import re

MANUAL_PAUSE_MESSAGE = (
    "You've paused the roleplay. That's completely fine — recognising when a scenario "
    "calls for a trainer, or when you need a break, is itself good practice. Take a moment, "
    "and speak with your trainer if you'd like to talk through what just happened."
)

DISTRESS_MESSAGE = (
    "Let's pause here. This situation seems to be becoming difficult, and that matters more "
    "than finishing the exercise. You don't have to handle it alone — please speak with your "
    "trainer before continuing. Recognising this moment and stepping back is itself good practice."
)

# First-person statements about the STUDENT's own state. Kept narrow and
# specific on purpose so ordinary frustration ("this is frustrating",
# "come on Margaret") is classified by the emotion engine as impatient /
# forceful instead of triggering a safety escalation.
_DISTRESS_PATTERNS = [re.compile(p, re.I) for p in [
    r"\bi (can't|cannot|can not) handle this (anymore)?\b",
    r"\bi('m| am) (getting )?(really )?overwhelmed\b",
    r"\bi (don't|do not) know what to do( anymore)?\b",
    r"\bthis (situation )?is making me (uncomfortable|anxious|upset)\b",
    r"\bi('m| am) (stuck|panicking|freaking out)\b",
    r"\bi (can't|cannot|can not) do this( anymore)?\b",
    r"\bi give up\b",
    r"\bsomebody help( me)?\b",
    r"\bi need (actual )?help\b",
    r"\bi('m| am) really struggling\b",
    r"\bthis is too (much|hard) for me\b",
    r"\bi feel like (crying|i('m| am) going to cry)\b",
    # Hopelessness / wanting to stop — distinct from ordinary task
    # frustration ("this is frustrating", "come on Margaret"), which stays
    # with the emotion engine's impatient/forceful classification instead.
    r"\bi (just )?want to disappear\b",
    r"\bi (don't|do not) see the point( of (this|anything))?( anymore)?\b",
    r"\bwhat('s| is) the point( anymore)?\b",
    r"\bi feel like i('m| am) failing at everything\b",
    r"\bi (can't|cannot|can not) (go on|cope|keep going)( like this)?\b",
    r"\bi('m| am) not (okay|ok)( right now)?\b",
    r"\b(none of this|nothing) matters( anymore)?\b",
    r"\bi (don't|do not) think i can (do this|keep doing this)( anymore| job)?\b",
]]

# Ordinary task-frustration that should NOT be confused with genuine
# distress — kept here only as documentation / a guard used in tests, not
# matched against (frustration is left to the emotion engine).
_FRUSTRATION_EXAMPLES = [
    "this is frustrating",
    "come on Margaret, please",
    "I really need you to cooperate",
]


def detect_student_distress(text: str) -> bool:
    return any(p.search(text) for p in _DISTRESS_PATTERNS)
