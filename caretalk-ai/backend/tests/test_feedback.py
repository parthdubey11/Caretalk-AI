from app.feedback.feedback_engine import generate_feedback, rule_based_feedback
from app.memory.memory_store import create_session
from app.models.schemas import FeedbackReport


def test_rule_based_feedback_is_a_valid_report_with_no_turns():
    record = create_session("beginner", demo_mode=True)
    report = rule_based_feedback(record)
    assert isinstance(report, FeedbackReport)
    assert report.insufficient_evidence is True
    assert report.demo_mode is True


def test_rule_based_feedback_does_not_fabricate_quotes():
    record = create_session("beginner", demo_mode=True)
    record.add_turn("student", "Would you like to tell me what's bothering you?", classification="empathetic")
    record.memory.boundary_respected_count = 1
    report = rule_based_feedback(record)
    quotes = [ex.quote for cat in (report.communication, report.consent, report.dignity) for ex in cat.examples]
    # Every real (non-placeholder) quote must come verbatim from an actual student turn.
    student_texts = {t.text for t in record.history if t.speaker == "student"}
    for quote in quotes:
        if quote.startswith("("):
            continue  # placeholder notes like "(a shower request repeated...)" are allowed
        assert quote in student_texts


async def test_generate_feedback_uses_rule_based_in_demo_mode():
    record = create_session("beginner", demo_mode=True)
    report = await generate_feedback(record, None)
    assert report.demo_mode is True


async def test_generate_feedback_falls_back_when_ai_json_is_invalid(fake_working_gemini_client):
    record = create_session("advanced", demo_mode=False)
    record.add_turn("student", "You need to shower now.", classification="forceful")
    # The fake client returns a payload missing required fields -> validation must fail gracefully.
    client = fake_working_gemini_client(json_payload={"not": "a valid feedback report"})
    report = await generate_feedback(record, client)
    assert isinstance(report, FeedbackReport)
    assert report.demo_mode is True  # fell back to the rule-based engine


async def test_generate_feedback_uses_ai_result_when_valid(fake_working_gemini_client):
    record = create_session("beginner", demo_mode=False)
    valid_payload = {
        "communication": {"rating": "good", "summary": "Patient throughout.", "examples": [], "suggestedWording": []},
        "consent": {"rating": "excellent", "summary": "Always asked first.", "examples": [], "suggestedWording": []},
        "dignity": {"rating": "excellent", "summary": "Very respectful.", "examples": [], "suggestedWording": []},
        "whatWentWell": ["Stayed calm."],
        "whatToImprove": ["Nothing major."],
        "takeaway": "Great session.",
        "insufficientEvidence": False,
        "demoMode": False,
    }
    client = fake_working_gemini_client(json_payload=valid_payload)
    report = await generate_feedback(record, client)
    assert report.demo_mode is False
    assert report.takeaway == "Great session."
