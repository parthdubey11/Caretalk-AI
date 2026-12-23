"""Turn-by-turn orchestration: safety check -> emotion/consent/dignity
analysis -> memory update -> character reply generation. This is the one
module that ties the other engines together; each engine itself stays
independently testable.
"""
from __future__ import annotations

import re
from typing import Optional

from app.consent import consent_engine
from app.emotion import emotion_engine
from app.memory.memory_store import SessionRecord, TurnRecord, create_session, get_session
from app.prompts import demo_dialogue
from app.prompts.margaret_character import build_system_prompt
from app.safety import safety_rules
from app.services.gemini_client import GeminiClient, GeminiError

# "my name is X" is an unambiguous self-introduction, so it's accepted even
# typed lowercase. "I'm X" / "I am X" / "it's X" are far noisier — most
# words that follow "I'm" in ordinary speech are feelings or states, not
# names ("I'm tired", "I am failing", "I'm not okay"), so for those we also
# require the captured word to actually be capitalized in the student's own
# text, as a (imperfect but much safer) proper-noun signal — otherwise a
# message like "I feel like I am failing at everything" would overwrite a
# correctly-captured name with "Failing".
_STRONG_NAME_PATTERNS = [
    re.compile(r"\bmy name is (\w+)\b", re.I),
    re.compile(r"\byou can call me (\w+)\b", re.I),
]
_WEAK_NAME_PATTERNS = [
    re.compile(r"\bi('m| am) (\w+)\b", re.I),
    re.compile(r"\bit's (\w+)\b", re.I),
]
_BAD_NAMES = {"sorry", "not", "sure", "fine", "here", "ok", "okay", "going", "trying", "here"}

PROVIDER_DEGRADED_NOTICE = (
    "(AI-enhanced responses are temporarily unavailable right now — Margaret's replies for the "
    "rest of this session will use the built-in rule-based responses instead.)"
)


class SessionNotFoundError(Exception):
    pass


class SessionPausedError(Exception):
    pass


def extract_name(text: str) -> Optional[str]:
    for pattern in _STRONG_NAME_PATTERNS:
        match = pattern.search(text)
        if match:
            name = match.group(match.lastindex or 1)
            if name.lower() in _BAD_NAMES or len(name) < 2:
                continue
            return name[0].upper() + name[1:].lower()
    for pattern in _WEAK_NAME_PATTERNS:
        match = pattern.search(text)
        if match:
            name = match.group(match.lastindex or 1)
            if not name[0].isupper() or name.lower() in _BAD_NAMES or len(name) < 2:
                continue
            return name[0].upper() + name[1:].lower()
    return None


def _require_session(session_id: str) -> SessionRecord:
    record = get_session(session_id)
    if record is None:
        raise SessionNotFoundError(session_id)
    return record


async def start_session(difficulty: str, demo_mode: bool, retry_of: Optional[str], gemini_client: Optional[GeminiClient]) -> SessionRecord:
    record = create_session(difficulty, demo_mode, retry_of)  # type: ignore[arg-type]
    opening_line = await _generate_opening_line(record, gemini_client)
    record.add_turn("margaret", opening_line)
    record.phase = "negotiating"
    return record


async def _generate_opening_line(record: SessionRecord, gemini_client: Optional[GeminiClient]) -> str:
    if not record.demo_mode and gemini_client is not None:
        try:
            system_prompt = build_system_prompt(record)
            return await gemini_client.generate_reply(system_prompt, [("user", "(The student has just walked in. Greet them in character, reluctant about the shower.)")])
        except GeminiError:
            # Deliberately don't set provider_degraded_notice_shown here: the
            # opening line is just a greeting, so staying quiet about this
            # one fallback and surfacing the notice on the first real
            # exchange instead (see _generate_reply) is more informative.
            pass
    return demo_dialogue.build_reply(record, "neutral")


def _advance_phase(record: SessionRecord) -> None:
    if record.phase == "negotiating" and record.emotion.trust >= 78 and record.turn_count >= 3:
        record.phase = "resolution"
    elif (
        record.phase == "negotiating"
        and (record.emotion.resistance >= 80 or record.emotion.trust <= 10)
        and record.turn_count >= 5
    ):
        record.phase = "shutdown"


def _tag_student_turn(turn: TurnRecord, classification: str, boundary_violated_now: bool, dignity: Optional[str]) -> None:
    if boundary_violated_now:
        turn.tag = "consent_concern"
        turn.note = "Repeated the request without addressing Margaret's stated concern."
        turn.suggested_alternative = "Would it be alright if we came back to this after I understood what's worrying you?"
        turn.principle = "Consent: a refusal shouldn't be met with an immediate repeat of the same request."
    elif dignity == "violation":
        turn.tag = "consent_concern"
        turn.note = "This phrasing could come across as dismissive or infantilising toward an older adult."
        turn.suggested_alternative = "This is your decision — I just want to understand what would help."
        turn.principle = "Dignity: avoid commanding or infantilising language."
    elif classification == "empathetic":
        turn.tag = "empathetic"
        turn.note = "Patient, validating language."
    elif classification in ("forceful", "coercive", "distressing"):
        turn.tag = "missed_opportunity"
        turn.note = "A calmer, more patient phrasing here might have kept Margaret more at ease."
        turn.suggested_alternative = "Would you be comfortable talking about this when you're ready?"
        turn.principle = "Communication: patience and unhurried pacing lower resistance."
    elif classification == "impatient":
        turn.tag = "missed_opportunity"
        turn.note = "This reads as slightly rushed."
        turn.suggested_alternative = "There's no rush — whenever you're ready."
        turn.principle = "Communication: avoid urgency language."
    else:
        turn.tag = "neutral"


async def handle_message(session_id: str, text: str, gemini_client: Optional[GeminiClient]) -> SessionRecord:
    record = _require_session(session_id)
    if record.ended:
        raise SessionPausedError("Session has already ended.")
    if record.safety_triggered:
        raise SessionPausedError("The roleplay is paused. Resume it before sending another message.")

    student_turn = record.add_turn("student", text)

    # Safety check runs before anything else and short-circuits the roleplay.
    if safety_rules.detect_student_distress(text):
        record.safety_triggered = True
        record.safety_reason = "distress_detected"
        record.safety_message = safety_rules.DISTRESS_MESSAGE
        record.last_safety_turn_id = student_turn.id
        record.add_turn("trainer", safety_rules.DISTRESS_MESSAGE)
        return record

    classification = emotion_engine.classify_utterance(text)
    if classification == "neutral" and emotion_engine.is_ambiguous(text) and not record.demo_mode and gemini_client is not None:
        classification = await _classify_with_ai(text, gemini_client) or "neutral"

    name = extract_name(text)
    if name:
        record.memory.student_name = name

    last_margaret_text = next((t.text for t in reversed(record.history[:-1]) if t.speaker == "margaret"), None)
    boundary_violated_now = False
    extra_penalty = 0.0
    choice = consent_engine.student_offers_choice(text)

    if last_margaret_text and consent_engine.margaret_is_refusing(last_margaret_text):
        if consent_engine.student_mentions_shower(text) and classification != "empathetic" and not choice:
            record.memory.boundary_violated_count += 1
            record.memory.consecutive_unaddressed_requests += 1
            boundary_violated_now = True
            extra_penalty += 8.0
        else:
            record.memory.boundary_respected_count += 1
            record.memory.consecutive_unaddressed_requests = 0

    if choice:
        record.memory.choices_offered.append(choice)

    dignity = consent_engine.dignity_signal(text)
    if dignity == "violation":
        record.memory.dignity_violations += 1
        extra_penalty += 10.0
    elif dignity == "respect":
        record.memory.dignity_respects += 1

    if classification == "empathetic" and len(record.memory.emotional_moments) < 5:
        record.memory.emotional_moments.append(text)

    _tag_student_turn(student_turn, classification, boundary_violated_now, dignity)
    student_turn.classification = classification
    record.last_classification = classification
    record.turn_count += 1
    record.emotion = emotion_engine.update_emotion(record.emotion, classification, extra_penalty)
    _advance_phase(record)

    reply_text = await _generate_reply(record, gemini_client)
    record.add_turn("margaret", reply_text)
    return record


async def _classify_with_ai(text: str, gemini_client: GeminiClient) -> Optional[str]:
    system = (
        "Classify the following message from a care student to an elderly resident into exactly "
        "one label: empathetic, neutral, impatient, forceful, coercive, distressing. Reply with "
        "only the single label word."
    )
    try:
        label = await gemini_client.generate_reply(system, [("user", text)])
        label = label.strip().lower()
        valid = {"empathetic", "neutral", "impatient", "forceful", "coercive", "distressing"}
        return label if label in valid else None
    except GeminiError:
        return None


async def _generate_reply(record: SessionRecord, gemini_client: Optional[GeminiClient]) -> str:
    if not record.demo_mode and gemini_client is not None:
        try:
            system_prompt = build_system_prompt(record)
            history_pairs = [
                (("model" if t.speaker == "margaret" else "user"), t.text)
                for t in record.history
                if t.speaker in ("margaret", "student")
            ]
            return await gemini_client.generate_reply(system_prompt, history_pairs)
        except GeminiError:
            if not record.provider_degraded_notice_shown:
                record.provider_degraded_notice_shown = True
                record.add_turn("system", PROVIDER_DEGRADED_NOTICE)
    return demo_dialogue.build_reply(record, record.last_classification or "neutral")


def escalate_manual(session_id: str) -> SessionRecord:
    record = _require_session(session_id)
    if not record.ended:
        record.safety_triggered = True
        record.safety_reason = "manual_escalation"
        record.safety_message = safety_rules.MANUAL_PAUSE_MESSAGE
        record.last_safety_turn_id = record.history[-1].id if record.history else None
        record.add_turn("trainer", safety_rules.MANUAL_PAUSE_MESSAGE)
    return record


def resume_session(session_id: str) -> SessionRecord:
    record = _require_session(session_id)
    record.safety_triggered = False
    record.safety_reason = ""
    record.safety_message = ""
    return record


def build_timeline(record: SessionRecord) -> list[dict]:
    entries = []
    for t in record.history:
        entries.append({
            "turnId": t.id,
            "speaker": t.speaker,
            "text": t.text,
            "tag": t.tag or "neutral",
            "note": t.note,
            "suggestedAlternative": t.suggested_alternative,
            "principle": t.principle,
        })
    return entries


def build_comparison(record_a: SessionRecord, record_b: SessionRecord) -> dict:
    from app.models.schemas import FeedbackReport

    feedback_a = FeedbackReport.model_validate(record_a.feedback_cache) if record_a.feedback_cache else None
    feedback_b = FeedbackReport.model_validate(record_b.feedback_cache) if record_b.feedback_cache else None
    if feedback_a is None or feedback_b is None:
        raise SessionPausedError("Both sessions must be ended before they can be compared.")

    deltas = {
        "trust": record_b.emotion.trust - record_a.emotion.trust,
        "anxiety": record_b.emotion.anxiety - record_a.emotion.anxiety,
        "resistance": record_b.emotion.resistance - record_a.emotion.resistance,
        "engagement": record_b.emotion.engagement - record_a.emotion.engagement,
    }

    improved = [k for k, v in deltas.items() if (v > 0 if k in ("trust", "engagement") else v < 0)]
    worsened = [k for k, v in deltas.items() if (v < 0 if k in ("trust", "engagement") else v > 0)]
    if improved and not worsened:
        narrative = f"The second attempt improved on the first across {', '.join(improved)} — a sign the communication approach shifted for the better."
    elif worsened and not improved:
        narrative = f"The second attempt shows {', '.join(worsened)} moving in a less favourable direction compared to the first attempt."
    elif improved and worsened:
        narrative = f"Mixed results: {', '.join(improved)} improved, while {', '.join(worsened)} did not, compared to the first attempt."
    else:
        narrative = "The two attempts ended with very similar outcomes."

    if feedback_a.insufficient_evidence or feedback_b.insufficient_evidence:
        narrative += (
            " One or both attempts had very few turns, so this comparison should be treated as "
            "indicative rather than conclusive."
        )

    return {
        "sessionA": {
            "sessionId": record_a.session_id,
            "attemptNumber": record_a.attempt_number,
            "emotion": record_a.emotion.model_dump(by_alias=True),
            "feedback": feedback_a.model_dump(by_alias=True),
        },
        "sessionB": {
            "sessionId": record_b.session_id,
            "attemptNumber": record_b.attempt_number,
            "emotion": record_b.emotion.model_dump(by_alias=True),
            "feedback": feedback_b.model_dump(by_alias=True),
        },
        "deltas": deltas,
        "narrative": narrative,
    }
