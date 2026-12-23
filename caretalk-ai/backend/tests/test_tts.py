from fastapi.testclient import TestClient

from app.main import app
from app.core.config import Settings
import app.api.tts as tts_module
from app.services.elevenlabs_client import ElevenLabsClient, ElevenLabsError

client = TestClient(app)


def _enabled_settings() -> Settings:
    return Settings(elevenlabs_api_key="fake-key", elevenlabs_voice_id="fake-voice", elevenlabs_model="eleven_turbo_v2_5")


def _disabled_settings() -> Settings:
    return Settings(elevenlabs_api_key="", elevenlabs_voice_id="")


def test_tts_disabled_by_default_returns_503(monkeypatch):
    monkeypatch.setattr(tts_module, "get_settings", _disabled_settings)
    resp = client.post("/api/tts", json={"text": "Hello there."})
    assert resp.status_code == 503


def test_tts_rejects_empty_text_when_enabled(monkeypatch):
    monkeypatch.setattr(tts_module, "get_settings", _enabled_settings)
    resp = client.post("/api/tts", json={"text": "   "})
    assert resp.status_code == 422


def test_tts_rejects_overly_long_text_when_enabled(monkeypatch):
    monkeypatch.setattr(tts_module, "get_settings", _enabled_settings)
    resp = client.post("/api/tts", json={"text": "a" * 2000})
    assert resp.status_code == 422


def test_tts_returns_audio_on_success(monkeypatch):
    monkeypatch.setattr(tts_module, "get_settings", _enabled_settings)

    async def fake_synthesize(self, text: str) -> bytes:
        return b"FAKE_MP3_BYTES"

    monkeypatch.setattr(ElevenLabsClient, "synthesize", fake_synthesize)

    resp = client.post("/api/tts", json={"text": "Not now, dear."})
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "audio/mpeg"
    assert resp.content == b"FAKE_MP3_BYTES"


def test_tts_provider_failure_returns_502(monkeypatch):
    monkeypatch.setattr(tts_module, "get_settings", _enabled_settings)

    async def failing_synthesize(self, text: str) -> bytes:
        raise ElevenLabsError("simulated provider failure")

    monkeypatch.setattr(ElevenLabsClient, "synthesize", failing_synthesize)

    resp = client.post("/api/tts", json={"text": "Not now, dear."})
    assert resp.status_code == 502
