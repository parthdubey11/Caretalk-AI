"""Thin wrapper around the Google GenAI SDK.

Isolated behind this class so the rest of the backend never imports
`google.genai` directly, and so tests can substitute a fake client without
needing network access or a real API key.
"""
from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

logger = logging.getLogger("caretalk.gemini")


class GeminiError(RuntimeError):
    """Raised when the Gemini API call fails or times out after retries."""


class GeminiClient:
    def __init__(self, api_key: str, model: str, timeout_seconds: float = 20.0):
        self._api_key = api_key
        self._model = model
        self._timeout = timeout_seconds
        self._client: Any = None

    def _ensure_client(self) -> Any:
        if self._client is None:
            from google import genai  # imported lazily so demo mode never needs the package installed to run

            self._client = genai.Client(api_key=self._api_key)
        return self._client

    async def generate_reply(self, system_prompt: str, history: list[tuple[str, str]], retries: int = 1) -> str:
        """history: list of (role, text) where role is 'user' or 'model'."""
        last_error: Exception | None = None
        for attempt in range(retries + 1):
            try:
                return await asyncio.wait_for(
                    asyncio.to_thread(self._call_sync, system_prompt, history), timeout=self._timeout
                )
            except Exception as exc:  # noqa: BLE001 - we deliberately want to catch and retry any provider error
                last_error = exc
                logger.warning("Gemini call failed (attempt %s/%s): %s", attempt + 1, retries + 1, exc)
        raise GeminiError(str(last_error)) from last_error

    def _call_sync(self, system_prompt: str, history: list[tuple[str, str]]) -> str:
        from google.genai import types

        client = self._ensure_client()
        contents = [
            types.Content(role=role, parts=[types.Part(text=text)]) for role, text in history
        ]
        response = client.models.generate_content(
            model=self._model,
            contents=contents,
            config=types.GenerateContentConfig(system_instruction=system_prompt, max_output_tokens=200),
        )
        text = (response.text or "").strip()
        if not text:
            raise GeminiError("Gemini returned an empty response")
        return text

    async def generate_json(self, system_prompt: str, user_prompt: str, retries: int = 1) -> dict:
        last_error: Exception | None = None
        for attempt in range(retries + 1):
            try:
                raw = await asyncio.wait_for(
                    asyncio.to_thread(self._call_json_sync, system_prompt, user_prompt), timeout=self._timeout
                )
                return json.loads(raw)
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                logger.warning("Gemini JSON call failed (attempt %s/%s): %s", attempt + 1, retries + 1, exc)
        raise GeminiError(str(last_error)) from last_error

    def _call_json_sync(self, system_prompt: str, user_prompt: str) -> str:
        from google.genai import types

        client = self._ensure_client()
        response = client.models.generate_content(
            model=self._model,
            contents=[types.Content(role="user", parts=[types.Part(text=user_prompt)])],
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                response_mime_type="application/json",
                max_output_tokens=1200,
            ),
        )
        text = (response.text or "").strip()
        if not text:
            raise GeminiError("Gemini returned an empty JSON response")
        return text

    async def transcribe_audio(self, audio_bytes: bytes, mime_type: str, retries: int = 1) -> str:
        """Speech-to-text via Gemini's native audio understanding — used as a
        fallback when the browser's own SpeechRecognition can't reach
        Google's recognition service (e.g. a network/firewall/extension
        blocking that specific endpoint, which is independent of whether our
        own HTTPS calls to the Gemini API succeed)."""
        last_error: Exception | None = None
        for attempt in range(retries + 1):
            try:
                return await asyncio.wait_for(
                    asyncio.to_thread(self._transcribe_sync, audio_bytes, mime_type), timeout=self._timeout
                )
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                logger.warning("Gemini transcription failed (attempt %s/%s): %s", attempt + 1, retries + 1, exc)
        raise GeminiError(str(last_error)) from last_error

    def _transcribe_sync(self, audio_bytes: bytes, mime_type: str) -> str:
        from google.genai import types

        client = self._ensure_client()
        response = client.models.generate_content(
            model=self._model,
            contents=[
                types.Content(
                    role="user",
                    parts=[
                        types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
                        types.Part(
                            text="Transcribe exactly what is spoken in this audio clip. "
                            "Respond with only the transcript, nothing else. If nothing "
                            "intelligible was spoken, respond with an empty string."
                        ),
                    ],
                )
            ],
            config=types.GenerateContentConfig(max_output_tokens=200),
        )
        return (response.text or "").strip()
