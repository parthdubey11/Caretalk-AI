from __future__ import annotations

import os

# Force demo mode for the whole test session, regardless of whatever real
# credentials a developer's own backend/.env happens to have (e.g. for live
# manual testing). Must run before any `app.*` module is imported anywhere
# in the suite — conftest.py's top-level code runs at collection time,
# before test modules are imported, and process env vars take precedence
# over the .env file in pydantic-settings' default source order. Without
# this, the suite silently starts making real, slow, rate-limited network
# calls to Groq whenever a real key is configured, instead of staying
# fast and deterministic — tests that want the "enabled" case monkeypatch
# get_settings directly (see test_tts.py, test_stt.py) rather than relying
# on real credentials.
os.environ["GROQ_API_KEY"] = ""
os.environ["ELEVENLABS_API_KEY"] = ""
os.environ["ELEVENLABS_VOICE_ID"] = ""

import pytest

from app.services.groq_client import GroqError


class _FakeFailingGroqClient:
    """Duck-types GroqClient but always raises, to exercise the AI
    provider failure fallback path deterministically and without network."""

    async def generate_reply(self, system_prompt: str, history, retries: int = 1) -> str:
        raise GroqError("simulated provider failure")

    async def generate_json(self, system_prompt: str, user_prompt: str, retries: int = 1) -> dict:
        raise GroqError("simulated provider failure")


class _FakeWorkingGroqClient:
    """Duck-types GroqClient and returns canned, deterministic output."""

    def __init__(self, reply: str = "I'm not sure about that, dear.", json_payload: dict | None = None):
        self._reply = reply
        self._json_payload = json_payload or {}

    async def generate_reply(self, system_prompt: str, history, retries: int = 1) -> str:
        return self._reply

    async def generate_json(self, system_prompt: str, user_prompt: str, retries: int = 1) -> dict:
        return self._json_payload


@pytest.fixture
def fake_failing_groq_client() -> _FakeFailingGroqClient:
    return _FakeFailingGroqClient()


@pytest.fixture
def fake_working_groq_client():
    def _make(reply: str = "I'm not sure about that, dear.", json_payload: dict | None = None):
        return _FakeWorkingGroqClient(reply, json_payload)

    return _make
