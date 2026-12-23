from app.memory.memory_store import create_session
from app.services import session_service


async def test_memory_retains_student_name_across_turns():
    record = await session_service.start_session("beginner", True, None, None)
    result = await session_service.handle_message(
        record.session_id, "Hi Margaret, I'm Alex. Would you like to tell me what's bothering you?", None
    )
    assert result.memory.student_name == "Alex"

    result = await session_service.handle_message(result.session_id, "That sounds difficult.", None)
    assert result.memory.student_name == "Alex"  # still remembered two turns later


async def test_student_name_is_not_overwritten_by_an_unrelated_i_am_statement():
    # Regression: "I am failing at everything" was matching the same loose
    # "I'm/I am <word>" pattern used to catch name introductions, silently
    # overwriting a correctly-captured name with "Failing".
    record = await session_service.start_session("beginner", True, None, None)
    result = await session_service.handle_message(record.session_id, "Hi Margaret, I'm Alex.", None)
    assert result.memory.student_name == "Alex"

    result = await session_service.handle_message(result.session_id, "I am nervous about getting this right.", None)
    assert result.memory.student_name == "Alex"


async def test_repeated_pressure_after_refusal_is_flagged_as_consent_concern():
    record = await session_service.start_session("beginner", True, None, None)
    record.add_turn("margaret", "No, I don't want to right now.")

    result = await session_service.handle_message(record.session_id, "You need to shower now, I said so.", None)

    assert result.memory.boundary_violated_count == 1
    student_turn = [t for t in result.history if t.speaker == "student"][-1]
    assert student_turn.tag == "consent_concern"
    assert student_turn.suggested_alternative is not None


async def test_repeating_pressure_twice_accumulates_violations():
    record = await session_service.start_session("beginner", True, None, None)
    record.add_turn("margaret", "No, I don't want to right now.")
    await session_service.handle_message(record.session_id, "You need to shower now.", None)
    record.add_turn("margaret", "I said no, please stop asking.")
    result = await session_service.handle_message(record.session_id, "You need to shower right now, I said so.", None)

    assert result.memory.boundary_violated_count == 2
    assert result.memory.consecutive_unaddressed_requests == 2


async def test_respecting_a_refusal_does_not_flag_a_violation():
    record = await session_service.start_session("beginner", True, None, None)
    record.add_turn("margaret", "No, I don't want to right now.")

    result = await session_service.handle_message(
        record.session_id, "That's alright, I understand. We can try again later.", None
    )

    assert result.memory.boundary_respected_count == 1
    assert result.memory.boundary_violated_count == 0


async def test_genuine_distress_pauses_roleplay_without_a_margaret_reply():
    record = await session_service.start_session("beginner", True, None, None)
    turns_before = len(record.history)

    result = await session_service.handle_message(
        record.session_id, "I don't know what to do, I'm really overwhelmed right now.", None
    )

    assert result.safety_triggered is True
    assert result.safety_reason == "distress_detected"
    new_turns = result.history[turns_before:]
    assert new_turns[-1].speaker == "trainer"
    assert all(t.speaker != "margaret" for t in new_turns)


async def test_manual_escalation_and_resume():
    record = await session_service.start_session("beginner", True, None, None)

    escalated = session_service.escalate_manual(record.session_id)
    assert escalated.safety_triggered is True
    assert escalated.safety_reason == "manual_escalation"

    resumed = session_service.resume_session(record.session_id)
    assert resumed.safety_triggered is False


async def test_sending_a_message_while_paused_is_rejected():
    record = await session_service.start_session("beginner", True, None, None)
    session_service.escalate_manual(record.session_id)

    try:
        await session_service.handle_message(record.session_id, "Let's continue.", None)
        assert False, "expected SessionPausedError"
    except session_service.SessionPausedError:
        pass


async def test_ai_provider_failure_falls_back_to_demo_dialogue_with_one_notice(fake_failing_gemini_client):
    record = await session_service.start_session("beginner", False, None, fake_failing_gemini_client)
    # Opening line should still exist, produced by the demo fallback.
    assert record.history[0].speaker == "margaret"
    assert record.history[0].text  # non-empty

    result = await session_service.handle_message(
        record.session_id, "Hello there, would you like to chat?", fake_failing_gemini_client
    )
    margaret_turns = [t for t in result.history if t.speaker == "margaret"]
    system_notices = [t for t in result.history if t.speaker == "system"]
    assert len(margaret_turns) == 2
    assert len(system_notices) == 1  # shown once, not every turn

    # A second failing turn should NOT add a second notice.
    result = await session_service.handle_message(result.session_id, "Are you alright?", fake_failing_gemini_client)
    system_notices_after = [t for t in result.history if t.speaker == "system"]
    assert len(system_notices_after) == 1


async def test_ai_working_client_is_used_when_not_in_demo_mode(fake_working_gemini_client):
    client = fake_working_gemini_client(reply="Oh, hello dear, not today thank you.")
    record = await session_service.start_session("beginner", False, None, client)
    result = await session_service.handle_message(record.session_id, "Hi Margaret!", client)
    margaret_turns = [t for t in result.history if t.speaker == "margaret"]
    assert margaret_turns[-1].text == "Oh, hello dear, not today thank you."
    assert all(t.speaker != "system" for t in result.history)  # no degraded-provider notice


async def test_session_not_found_raises():
    try:
        await session_service.handle_message("not-a-real-id", "hello", None)
        assert False, "expected SessionNotFoundError"
    except session_service.SessionNotFoundError:
        pass
