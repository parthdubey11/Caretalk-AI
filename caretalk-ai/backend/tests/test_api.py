from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint_reports_current_mode():
    # demoMode reflects whatever GEMINI_API_KEY is actually configured in
    # this environment (none in CI, but a developer's own backend/.env may
    # have a real key for live testing) — the important invariant is that
    # it's a real boolean matching the live client, not a hardcoded value.
    from app.core.config import get_settings

    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["demoMode"] == get_settings().demo_mode
    assert body["ttsEnabled"] == get_settings().tts_enabled
    assert body["sttEnabled"] == (not get_settings().demo_mode)


def test_full_session_lifecycle_via_http():
    created = client.post("/api/sessions", json={"difficulty": "beginner"})
    assert created.status_code == 200
    session_id = created.json()["sessionId"]
    assert created.json()["history"][0]["speaker"] == "margaret"

    messaged = client.post(f"/api/sessions/{session_id}/message", json={"text": "Hi Margaret, how are you feeling?"})
    assert messaged.status_code == 200
    assert len(messaged.json()["history"]) >= 3

    timeline = client.get(f"/api/sessions/{session_id}/timeline")
    assert timeline.status_code == 200
    assert isinstance(timeline.json(), list)

    ended = client.post(f"/api/sessions/{session_id}/end")
    assert ended.status_code == 200
    body = ended.json()
    assert "communication" in body and "consent" in body and "dignity" in body

    # Ending twice should return the cached report rather than erroring or regenerating.
    ended_again = client.post(f"/api/sessions/{session_id}/end")
    assert ended_again.status_code == 200
    assert ended_again.json() == body


def test_empty_message_is_rejected():
    created = client.post("/api/sessions", json={"difficulty": "beginner"})
    session_id = created.json()["sessionId"]
    resp = client.post(f"/api/sessions/{session_id}/message", json={"text": "   "})
    assert resp.status_code == 422


def test_message_to_unknown_session_returns_404():
    resp = client.post("/api/sessions/does-not-exist/message", json={"text": "hello"})
    assert resp.status_code == 404


def test_message_too_long_is_rejected():
    created = client.post("/api/sessions", json={"difficulty": "beginner"})
    session_id = created.json()["sessionId"]
    resp = client.post(f"/api/sessions/{session_id}/message", json={"text": "a" * 3000})
    assert resp.status_code == 422


def test_sessions_are_isolated_from_each_other():
    a = client.post("/api/sessions", json={"difficulty": "beginner"}).json()
    b = client.post("/api/sessions", json={"difficulty": "advanced"}).json()
    assert a["sessionId"] != b["sessionId"]
    client.post(f"/api/sessions/{a['sessionId']}/message", json={"text": "I'm Alex, hello Margaret."})
    # session b must not have picked up session a's memory
    fetched_b = client.get(f"/api/sessions/{b['sessionId']}").json()
    assert fetched_b["memory"]["stableFacts"] == ["Her name is Margaret Wilson, she is 82"]


def test_manual_escalation_via_http_blocks_further_messages_until_resumed():
    created = client.post("/api/sessions", json={"difficulty": "beginner"}).json()
    session_id = created["sessionId"]
    escalated = client.post(f"/api/sessions/{session_id}/escalate")
    assert escalated.json()["safety"]["triggered"] is True

    blocked = client.post(f"/api/sessions/{session_id}/message", json={"text": "Let's continue."})
    assert blocked.status_code == 409

    resumed = client.post(f"/api/sessions/{session_id}/resume")
    assert resumed.json()["safety"]["triggered"] is False

    unblocked = client.post(f"/api/sessions/{session_id}/message", json={"text": "Let's continue."})
    assert unblocked.status_code == 200


def test_compare_requires_both_sessions_ended():
    a = client.post("/api/sessions", json={"difficulty": "beginner"}).json()
    b = client.post("/api/sessions", json={"difficulty": "beginner", "retryOf": a["sessionId"]}).json()
    resp = client.get(f"/api/sessions/{a['sessionId']}/compare/{b['sessionId']}")
    assert resp.status_code == 409  # neither has ended yet
