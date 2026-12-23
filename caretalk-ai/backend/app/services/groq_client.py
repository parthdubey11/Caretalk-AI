"""Thin wrapper around Groq's OpenAI-compatible API.

Isolated behind this class so the rest of the backend never builds Groq
HTTP requests directly, and so tests can substitute a fake client without
needing network access or a real API key. Mirrors the method signatures of
the Gemini client it replaced (generate_reply/generate_json/transcribe_audio)
so the rest of the app didn't need to change shape when the LLM provider did.
"""
from __future__ import annotations

import json
import logging

import httpx

logger = logging.getLogger("caretalk.groq")

_BASE_URL = "https://api.groq.com/openai/v1"


class GroqError(RuntimeError):
    """Raised when the Groq API call fails or times out after retries."""


class GroqClient:
    def __init__(self, api_key: str, model: str, stt_model: str, timeout_seconds: float = 20.0):
        self._api_key = api_key
        self._model = model
        self._stt_model = stt_model
        self._timeout = timeout_seconds

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {self._api_key}"}

    async def generate_reply(self, system_prompt: str, history: list[tuple[str, str]], retries: int = 1) -> str:
        """history: list of (role, text) where role is 'user' or 'model' (kept
        as 'model' for compatibility with existing callers); 'model' maps to
        the OpenAI-style 'assistant' role Groq's chat API expects."""
        messages = [{"role": "system", "content": system_prompt}]
        messages += [{"role": "assistant" if role == "model" else "user", "content": text} for role, text in history]
        last_error: Exception | None = None
        for attempt in range(retries + 1):
            try:
                return await self._chat(messages, max_tokens=200)
            except Exception as exc:  # noqa: BLE001 - we deliberately want to catch and retry any provider error
                last_error = exc
                logger.warning("Groq call failed (attempt %s/%s): %s", attempt + 1, retries + 1, exc)
        raise GroqError(str(last_error)) from last_error

    async def _chat(self, messages: list[dict], max_tokens: int, json_mode: bool = False) -> str:
        payload: dict = {"model": self._model, "messages": messages, "max_tokens": max_tokens, "temperature": 0.7}
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.post(f"{_BASE_URL}/chat/completions", headers=self._headers(), json=payload)
        if response.status_code != 200:
            raise GroqError(f"{response.status_code} {response.text}")
        text = (response.json()["choices"][0]["message"]["content"] or "").strip()
        if not text:
            raise GroqError("Groq returned an empty response")
        return text

    async def generate_json(self, system_prompt: str, user_prompt: str, retries: int = 1) -> dict:
        messages = [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}]
        last_error: Exception | None = None
        for attempt in range(retries + 1):
            try:
                raw = await self._chat(messages, max_tokens=1200, json_mode=True)
                return json.loads(raw)
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                logger.warning("Groq JSON call failed (attempt %s/%s): %s", attempt + 1, retries + 1, exc)
        raise GroqError(str(last_error)) from last_error

    async def transcribe_audio(self, audio_bytes: bytes, mime_type: str, retries: int = 1) -> str:
        """Speech-to-text via Groq's hosted Whisper endpoint — used as a
        fallback when the browser's own SpeechRecognition can't reach
        Google's recognition service (e.g. a network/firewall/extension
        blocking that specific endpoint, independent of whether our own
        calls to Groq succeed)."""
        last_error: Exception | None = None
        for attempt in range(retries + 1):
            try:
                return await self._transcribe(audio_bytes, mime_type)
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                logger.warning("Groq transcription failed (attempt %s/%s): %s", attempt + 1, retries + 1, exc)
        raise GroqError(str(last_error)) from last_error

    async def _transcribe(self, audio_bytes: bytes, mime_type: str) -> str:
        ext = (mime_type.split("/")[-1].split(";")[0] or "webm") if mime_type else "webm"
        files = {"file": (f"audio.{ext}", audio_bytes, mime_type or "audio/webm")}
        # language="en" avoids occasional language misdetection on short
        # clips, which otherwise silently degrades transcription quality.
        data = {"model": self._stt_model, "response_format": "json", "language": "en"}
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.post(
                f"{_BASE_URL}/audio/transcriptions", headers=self._headers(), data=data, files=files
            )
        if response.status_code != 200:
            raise GroqError(f"{response.status_code} {response.text}")
        return (response.json().get("text") or "").strip()
