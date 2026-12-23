from app.memory.memory_store import create_session


def test_create_session_sets_difficulty_baseline_and_concern_pool():
    record = create_session("beginner", demo_mode=True)
    assert record.difficulty == "beginner"
    assert record.attempt_number == 1
    assert len(record.memory.concern_pool) == 6
    assert record.memory.revealed_concerns == []


def test_retry_session_increments_attempt_number():
    first = create_session("intermediate", demo_mode=True)
    second = create_session("intermediate", demo_mode=True, retry_of=first.session_id)
    assert second.attempt_number == 2
    assert second.retry_of == first.session_id


def test_memory_summarization_triggers_after_long_history():
    record = create_session("beginner", demo_mode=True)
    for i in range(25):
        record.add_turn("student", f"message number {i}")
        record.add_turn("margaret", f"reply number {i}")
    # Raw history should have been trimmed to the recent window...
    assert len(record.history) <= 16
    # ...and the dropped turns folded into a rolling summary instead of lost.
    assert record.memory.summary != ""
    assert "Earlier in the conversation" in record.memory.summary


def test_stable_facts_reflect_known_student_name():
    record = create_session("beginner", demo_mode=True)
    assert "Margaret Wilson" in record.memory.stable_facts_list()[0]
    record.memory.student_name = "Alex"
    facts = record.memory.stable_facts_list()
    assert any("Alex" in f for f in facts)
