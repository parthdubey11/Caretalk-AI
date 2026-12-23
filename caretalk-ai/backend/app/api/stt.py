from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, UploadFile

from app.core.config import get_settings
from app.core.rate_limit import rate_limit
from app.models.schemas import CamelModel
from app.services.groq_client import GroqClient, GroqError

router = APIRouter(prefix="/api/stt", tags=["stt"])

MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10MB — a few minutes of compressed speech, generous for one turn


class TranscriptionResponse(CamelModel):
    text: str


def get_groq_client() -> GroqClient | None:
    settings = get_settings()
    if settings.demo_mode:
        return None
    return GroqClient(settings.groq_api_key, settings.groq_model, settings.groq_stt_model, settings.request_timeout_seconds)


@router.post("", dependencies=[Depends(rate_limit)])
async def transcribe(file: UploadFile, client: GroqClient | None = Depends(get_groq_client)) -> TranscriptionResponse:
    if client is None:
        raise HTTPException(
            status_code=503,
            detail="Cloud speech-to-text isn't configured on this server. The frontend should fall back to the browser's built-in speech recognition.",
        )

    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=422, detail="No audio data received.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=422, detail="Audio clip is too large.")

    mime_type = file.content_type or "audio/webm"
    try:
        text = await client.transcribe_audio(audio_bytes, mime_type)
    except GroqError as exc:
        raise HTTPException(status_code=502, detail=f"Transcription failed: {exc}")

    return TranscriptionResponse(text=text)
