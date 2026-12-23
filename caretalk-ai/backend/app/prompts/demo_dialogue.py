"""Rule-based line bank used when no Gemini API key is configured (demo
mode), or as a one-turn fallback if a live Gemini call fails. Clearly
labelled to the user as demo/fallback content — see app/services/
session_service.py and the frontend's demoMode flag — never presented as a
real AI response."""
from __future__ import annotations

import random

from app.memory.memory_store import SessionRecord

# First-person phrasing for Margaret's own spoken lines. Kept separate from
# CONCERN_TEXTS in app/memory/memory_store.py, which is written in third
# person deliberately — that version is background context fed to the LLM
# prompt (narrator-style notes), not something Margaret says out loud.
FIRST_PERSON_CONCERN = {
    "cold_bathroom": "that bathroom always feels so cold",
    "privacy": "I'd like a bit of privacy while I'm getting washed",
    "independence": "I'm worried about losing my independence if everyone starts doing things for me",
    "already_showered": "I'm quite sure I already had a wash earlier today",
    "rushed": "I don't like feeling rushed or told what to do",
    "stranger_discomfort": "I'm not fully comfortable yet with someone I don't know well helping me",
}

OPENING_LINES = [
    "Oh — who are you? I don't need a wash, thank you very much. I had one yesterday.",
    "I'm quite comfortable as I am. I don't see why everyone keeps going on about a shower.",
    "Not now, dear. I'm watching my programme.",
]

LOW_TRUST_LINES = [
    "No! I said no. Why won't anybody listen to me in this place?",
    "You're all the same — rushing me about. I don't want it and that's final.",
    "I don't like your tone. I'm not a child.",
    "Please, just leave me be for a moment.",
]

MID_TRUST_LINES = [
    "I just... I don't like the water. It's always too cold here.",
    "Nobody ever tells me why. Why do I have to do it right this minute?",
    "Maybe... maybe later. Not right now, my dear.",
    "I don't want a fuss, that's all.",
]

HIGH_TRUST_LINES = [
    "Well... if it's warm water, I suppose. You will stay with me, won't you?",
    "You're very patient with me. Alright, but gently.",
    "I don't want a fuss. If we can do it my way, slowly, I think I could manage.",
    "Alright. But let me finish my tea first, and explain what you're doing as we go.",
]

RESOLUTION_LINES = [
    "...Alright. A warm flannel wash, and you stay and talk to me. That I can manage.",
    "If you truly won't rush me, and you explain each step... yes, let's try.",
    "Just this once, and gently. You've been kind about it, I'll say that.",
]

SHUTDOWN_LINES = [
    "I don't want to talk about this anymore. Please leave me be.",
    "...I'm tired. Just leave me alone, won't you.",
]

CONCERN_REVEAL_TEMPLATES = [
    "If I'm honest, {concern}.",
    "It's just... {concern}, that's all.",
    "Nobody ever asks, but {concern}.",
]


def _tier(trust: float) -> str:
    if trust < 35:
        return "low"
    if trust < 70:
        return "mid"
    return "high"


def build_reply(record: SessionRecord, classification: str) -> str:
    if record.phase == "resolution":
        return random.choice(RESOLUTION_LINES)
    if record.phase == "shutdown":
        return random.choice(SHUTDOWN_LINES)
    if record.phase == "opening":
        return random.choice(OPENING_LINES)

    # Occasionally weave in a not-yet-revealed concern once trust allows it.
    unrevealed = [c for c in record.memory.concern_pool if c not in record.memory.revealed_concerns]
    if unrevealed and record.emotion.trust >= 45 and random.random() < 0.45:
        concern_key = unrevealed[0]
        record.memory.revealed_concerns.append(concern_key)
        template = random.choice(CONCERN_REVEAL_TEMPLATES)
        phrase = FIRST_PERSON_CONCERN.get(concern_key, record.memory.concern_text(concern_key))
        return template.format(concern=phrase)

    tier = _tier(record.emotion.trust)
    pool = {"low": LOW_TRUST_LINES, "mid": MID_TRUST_LINES, "high": HIGH_TRUST_LINES}[tier]
    line = random.choice(pool)
    if record.memory.student_name and random.random() < 0.5 and not line.endswith("?"):
        line = line.rstrip(".") + f", {record.memory.student_name}."
    return line
