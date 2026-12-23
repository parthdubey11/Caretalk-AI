from fastapi.testclient import TestClient

from app.main import app
from app.core.config import Settings
import app.api.stt as stt_module
from app.services.gemini_client import GeminiClient, GeminiError

client = TestClient(app)


def _live_settings() -> Settings:
    return Settings(gemini_api_key="fake-gemini-key")


def _demo_settings() -> Settings:
    return Settings(gemini_api_key="")


def test_stt_disabled_in_demo_mode_returns_503(monkeypatch):
    monkeypatch.setattr(stt_module, "get_settings", _demo_settings)
    resp = client.post("/api/stt", files={"file": ("clip.webm", b"fake-audio-bytes", "audio/webm")})
    assert resp.status_code == 503


def test_stt_rejects_empty_audio_when_enabled(monkeypatch):
    monkeypatch.setattr(stt_module, "get_settings", _live_settings)
    resp = client.post("/api/stt", files={"file": ("clip.webm", b"", "audio/webm")})
    assert resp.status_code == 422


def test_stt_returns_transcript_on_success(monkeypatch):
    monkeypatch.setattr(stt_module, "get_settings", _live_settings)

    async def fake_transcribe(self, audio_bytes: bytes, mime_type: str, retries: int = 1) -> str:
        return "I'll come back later, Margaret."

    monkeypatch.setattr(GeminiClient, "transcribe_audio", fake_transcribe)

    resp = client.post("/api/stt", files={"file": ("clip.webm", b"fake-audio-bytes", "audio/webm")})
    assert resp.status_code == 200
    assert resp.json()["text"] == "I'll come back later, Margaret."


def test_stt_provider_failure_returns_502(monkeypatch):
    monkeypatch.setattr(stt_module, "get_settings", _live_settings)

    async def failing_transcribe(self, audio_bytes: bytes, mime_type: str, retries: int = 1) -> str:
        raise GeminiError("simulated provider failure")

    monkeypatch.setattr(GeminiClient, "transcribe_audio", failing_transcribe)

    resp = client.post("/api/stt", files={"file": ("clip.webm", b"fake-audio-bytes", "audio/webm")})
    assert resp.status_code == 502
