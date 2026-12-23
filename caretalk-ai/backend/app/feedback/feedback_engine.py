"""Post-session feedback generation.

Always computes the deterministic, evidence-based report first
(`rule_based_feedback`). In live mode this is used as the safe fallback if
the Gemini JSON call fails or returns something that doesn't validate
against FeedbackReport — the session must never crash, and feedback must
never silently fabricate evidence. See app/services/session_service.py for
how this is wired to "AI provider failure" handling.
"""
from __future__ import annotations

import json
import logging

from pydantic import ValidationError

from app.memory.memory_store import SessionRecord, TurnRecord
from app.models.schemas import FeedbackCategory, FeedbackExample, FeedbackRating, FeedbackReport
from app.services.gemini_client import GeminiClient, GeminiError

logger = logging.getLogger("caretalk.feedback")


def _rating(score: float, cuts: tuple[float, float, float]) -> FeedbackRating:
    low, mid, high = cuts
    if score <= low:
        return "needs_improvement"
    if score <= mid:
        return "developing"
    if score <= high:
        return "good"
    return "excellent"


def _student_turns(record: SessionRecord) -> list[TurnRecord]:
    return [t for t in record.history if t.speaker == "student"]


def rule_based_feedback(record: SessionRecord) -> FeedbackReport:
    turns = _student_turns(record)
    total = len(turns)
    empathetic = [t for t in turns if t.classification == "empathetic"]
    forceful = [t for t in turns if t.classification in ("forceful", "coercive", "distressing")]
    impatient = [t for t in turns if t.classification == "impatient"]

    insufficient = total < 3

    # --- Communication ---
    comm_score = len(empathetic) - len(forceful) - 0.5 * len(impatient)
    comm_rating = _rating(comm_score, (-1.5, 0.5, 3))
    comm_examples: list[FeedbackExample] = []
    if empathetic:
        comm_examples.append(FeedbackExample(
            quote=empathetic[-1].text,
            comment="Patient, validating language like this tends to lower Margaret's resistance.",
        ))
    if forceful:
        comm_examples.append(FeedbackExample(
            quote=forceful[-1].text,
            comment="This reads as rushed or directive, which tends to raise Margaret's anxiety and resistance.",
        ))
    comm_wording = [
        "Would you like a few more minutes before we talk about this again?",
        "I can see this is on your mind — what would make it feel easier?",
    ] if forceful or impatient else []

    # --- Consent ---
    consent_score = record.memory.boundary_respected_count * 2 + len(record.memory.choices_offered) - record.memory.boundary_violated_count * 2
    consent_rating = _rating(consent_score, (-1, 1, 4))
    consent_examples: list[FeedbackExample] = []
    if record.memory.choices_offered:
        consent_examples.append(FeedbackExample(
            quote=record.memory.choices_offered[-1],
            comment="Offering a real choice like this supports Margaret's autonomy.",
        ))
    if record.memory.boundary_violated_count > 0:
        consent_examples.append(FeedbackExample(
            quote="(a shower request repeated shortly after Margaret said no)",
            comment="Repeating a request right after a refusal, without addressing the concern behind it, can come across as not respecting her 'no'.",
        ))
    consent_wording = [
        "Would you prefer to shower now, or after your tea?",
        "Is it alright if we talk about why you'd rather not, right now?",
    ] if len(record.memory.choices_offered) == 0 else []

    # --- Dignity ---
    dignity_score = record.memory.dignity_respects * 2 - record.memory.dignity_violations * 3
    dignity_rating = _rating(dignity_score, (-2, 0, 3))
    dignity_examples: list[FeedbackExample] = []
    if record.memory.dignity_violations > 0:
        dignity_examples.append(FeedbackExample(
            quote="(language flagged as dismissive or infantilising)",
            comment="Phrasing like this can feel disrespectful or infantilising to an older adult.",
        ))
    elif record.memory.dignity_respects > 0:
        dignity_examples.append(FeedbackExample(
            quote="(language affirming Margaret's own choices)",
            comment="Affirming her autonomy like this supports her dignity.",
        ))
    dignity_wording = [
        "This is your decision — I just want to understand what would help.",
    ] if record.memory.dignity_violations > 0 else []

    well: list[str] = []
    improve: list[str] = []
    if empathetic:
        well.append("You used patient, validating language at several points.")
    if record.memory.choices_offered:
        well.append("You offered Margaret real choices rather than giving orders.")
    if record.memory.dignity_violations == 0:
        well.append("No dismissive or infantilising language was detected.")
    if not well:
        well.append("You engaged with the scenario and kept the conversation going.")

    if forceful:
        improve.append("Watch for rushed or directive phrasing — try slowing down and checking in first.")
    if len(record.memory.choices_offered) == 0:
        improve.append("Try offering explicit choices (e.g. 'would you like... or...') rather than only asking if she's ready.")
    if record.memory.boundary_violated_count > 0:
        improve.append("When Margaret says no, pause on the topic before returning to it rather than repeating the request immediately.")
    if not improve:
        improve.append("Keep practising — try a harder difficulty to see how your approach holds up under more resistance.")

    takeaway = (
        "Patience and genuine choice-offering visibly earned more cooperation than repetition or urgency did in this session."
        if comm_score > 0 or consent_score > 0
        else "When Margaret resisted, the conversation tended to escalate rather than de-escalate — try naming her concern out loud before returning to the request."
    )

    return FeedbackReport(
        communication=FeedbackCategory(rating=comm_rating, summary=_comm_summary(comm_rating), examples=comm_examples, suggested_wording=comm_wording),
        consent=FeedbackCategory(rating=consent_rating, summary=_consent_summary(consent_rating), examples=consent_examples, suggested_wording=consent_wording),
        dignity=FeedbackCategory(rating=dignity_rating, summary=_dignity_summary(dignity_rating), examples=dignity_examples, suggested_wording=dignity_wording),
        what_went_well=well,
        what_to_improve=improve,
        takeaway=takeaway,
        insufficient_evidence=insufficient,
        demo_mode=True,
    )


def _comm_summary(rating: FeedbackRating) -> str:
    return {
        "needs_improvement": "Several messages read as rushed or directive; this visibly increased Margaret's resistance.",
        "developing": "A mix of patient and directive language — aim for consistently calm, unhurried phrasing.",
        "good": "Mostly patient and validating, with occasional directive moments.",
        "excellent": "Consistently warm, patient communication throughout the session.",
    }[rating]


def _consent_summary(rating: FeedbackRating) -> str:
    return {
        "needs_improvement": "Consent wasn't explicitly sought, and a refusal appears to have been pushed past.",
        "developing": "Some attempt to involve Margaret in the decision, but this could be more explicit and consistent.",
        "good": "You generally checked in and offered some choice.",
        "excellent": "You consistently offered real choices and respected refusals.",
    }[rating]


def _dignity_summary(rating: FeedbackRating) -> str:
    return {
        "needs_improvement": "Some language came across as dismissive or infantilising toward Margaret.",
        "developing": "No major issues, but few explicit affirmations of her autonomy either.",
        "good": "Generally respectful language that acknowledged her independence.",
        "excellent": "Language consistently affirmed Margaret's autonomy and preferences.",
    }[rating]


_FEEDBACK_SYSTEM_PROMPT = """\
You are grading a student's practice conversation with a fictional elderly-care training \
character, Margaret. You will be given the transcript of the student's turns only. Output ONLY \
a single JSON object (no markdown fences, no commentary) matching exactly this shape:
{
  "communication": {"rating": "needs_improvement|developing|good|excellent", "summary": str, \
"examples": [{"quote": str, "comment": str}], "suggestedWording": [str]},
  "consent": {same shape},
  "dignity": {same shape},
  "whatWentWell": [str],
  "whatToImprove": [str],
  "takeaway": str,
  "insufficientEvidence": bool,
  "demoMode": false
}
Rules: every "quote" MUST be copied verbatim from the transcript given to you — never invent or \
paraphrase a quote. If there isn't enough evidence to support a judgment, set insufficientEvidence \
to true and keep summaries conservative rather than inventing detail. This is a formative training \
reflection, not a clinical assessment — never claim otherwise. Communication = patience, empathy, \
active listening, respectful language. Consent = acknowledging refusal, offering meaningful \
choices, avoiding coercion, respecting autonomy. Dignity = respecting privacy, avoiding \
infantilising language, respecting independence, appropriate reassurance.
"""


async def generate_feedback(record: SessionRecord, gemini_client: GeminiClient | None) -> FeedbackReport:
    fallback = rule_based_feedback(record)
    if record.demo_mode or gemini_client is None:
        return fallback

    transcript = "\n".join(f"{t.speaker}: {t.text}" for t in record.history if t.speaker in ("student", "margaret"))
    try:
        raw = await gemini_client.generate_json(_FEEDBACK_SYSTEM_PROMPT, transcript)
        report = FeedbackReport.model_validate(raw)
        report.demo_mode = False
        return report
    except (GeminiError, ValidationError, json.JSONDecodeError, TypeError) as exc:
        logger.warning("Falling back to rule-based feedback: %s", exc)
        return fallback
