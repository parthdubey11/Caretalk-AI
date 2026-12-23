"""Thin wrapper around the ElevenLabs text-to-speech REST API.

Isolated behind this class for the same reason as GeminiClient: the API key
only ever lives server-side, callers never import `httpx`/ElevenLabs
specifics directly, and the HTTP call is easy to substitute with a fake in
tests. Audio synthesis is entirely optional — see Settings.tts_enabled —
and the frontend always has the browser's own TTS as a fallback if this
fails or isn't configured, so failures here must never crash a request.
"""
from __future__ import annotations

import httpx

_BASE_URL = "https://api.elevenlabs.io/v1/text-to-speech"


class ElevenLabsError(RuntimeError):
    """Raised when the ElevenLabs API call fails, times out, or the
    service isn't configured."""


class ElevenLabsClient:
    def __init__(self, api_key: str, voice_id: str, model_id: str, timeout_seconds: float = 20.0):
        self._api_key = api_key
        self._voice_id = voice_id
        self._model_id = model_id
        self._timeout = timeout_seconds

    async def synthesize(self, text: str) -> bytes:
        """Returns MP3 audio bytes for the given text, or raises
        ElevenLabsError."""
        url = f"{_BASE_URL}/{self._voice_id}"
        headers = {
            "xi-api-key": self._api_key,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg",
        }
        payload = {
            "text": text,
            "model_id": self._model_id,
            "voice_settings": {
                "stability": 0.55,
                "similarity_boost": 0.8,
                "style": 0.35,
                "use_speaker_boost": True,
            },
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                response = await client.post(url, headers=headers, json=payload)
        except httpx.HTTPError as exc:
            raise ElevenLabsError(f"Could not reach ElevenLabs: {exc}") from exc

        if response.status_code != 200:
            raise ElevenLabsError(f"ElevenLabs returned {response.status_code}: {response.text[:300]}")
        if not response.content:
            raise ElevenLabsError("ElevenLabs returned an empty audio response")
        return response.content
