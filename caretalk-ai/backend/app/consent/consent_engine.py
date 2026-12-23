"""Consent and dignity tracking.

Kept as its own module (not folded into the emotion engine) because it
answers a different question: not "how did the student sound?" but "did the
student respect Margaret's refusal, offer real choices, and preserve her
autonomy?" This directly drives the Consent and Dignity feedback categories.
"""
from __future__ import annotations

import re

_CHOICE_PATTERNS = [re.compile(p, re.I) for p in [
    r"\bwould you prefer\b", r"\bwould you (rather|like)\b.*\bor\b", r"\bor would you (rather|like)\b",
    r"\bwhat would you (like|prefer)\b",
    r"\bis it (ok|okay|alright) if\b", r"\bmay i\b", r"\bcan i\b.*\?", r"\bdo you want\b.*\?",
    r"\bwould you mind\b", r"\byour (choice|decision|call)\b", r"\bor (we could|we can|wait|later)\b",
    r"\bwhichever (you|feels)\b",
]]

_REFUSAL_PATTERNS = [re.compile(p, re.I) for p in [
    r"\bno[,.]? (thank you|thanks)?\b", r"\bi don't want\b", r"\bi('d| would) rather not\b",
    r"\bnot (right )?now\b", r"\bleave me (be|alone)\b", r"\bi('m| am) not ready\b",
    r"\bi said no\b", r"\bplease don't\b",
]]

_MENTIONS_SHOWER = re.compile(r"\bshower\b|\bwash\b|\bbath\b|\bget (you |yourself )?clean\b", re.I)

_DIGNITY_RESPECT_PATTERNS = [re.compile(p, re.I) for p in [
    r"\byour (choice|decision|body)\b", r"\bwhat matters to you\b", r"\byou know (best|yourself)\b",
    r"\bi respect\b", r"\bit's up to you\b", r"\bwhatever (feels|makes you)\b",
]]

_DIGNITY_VIOLATION_PATTERNS = [re.compile(p, re.I) for p in [
    r"\bgood girl\b", r"\bact your age\b", r"\bjust do (it|as (i|you)('re)? (told|say))\b",
    r"\bi don't care what you (think|want|feel)\b", r"\bbehave\b", r"\bstop being difficult\b",
]]


def margaret_is_refusing(margaret_text: str) -> bool:
    return any(p.search(margaret_text) for p in _REFUSAL_PATTERNS)


def student_offers_choice(student_text: str) -> str | None:
    """Returns the matched offer phrase (for the memory log) or None."""
    for pattern in _CHOICE_PATTERNS:
        match = pattern.search(student_text)
        if match:
            return student_text.strip()
    return None


def student_mentions_shower(student_text: str) -> bool:
    return bool(_MENTIONS_SHOWER.search(student_text))


def dignity_signal(student_text: str) -> str | None:
    """Returns 'respect', 'violation', or None."""
    if any(p.search(student_text) for p in _DIGNITY_VIOLATION_PATTERNS):
        return "violation"
    if any(p.search(student_text) for p in _DIGNITY_RESPECT_PATTERNS):
        return "respect"
    return None
