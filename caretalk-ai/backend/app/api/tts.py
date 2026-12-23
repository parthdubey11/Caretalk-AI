from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response

from app.core.config import get_settings
from app.core.rate_limit import rate_limit
from app.models.schemas import CamelModel
from app.services.elevenlabs_client import ElevenLabsClient, ElevenLabsError

router = APIRouter(prefix="/api/tts", tags=["tts"])

MAX_TTS_TEXT_LENGTH = 1000


class SynthesizeRequest(CamelModel):
    text: str


@router.post("")
async def synthesize(body: SynthesizeRequest, _: None = Depends(rate_limit)) -> Response:
    settings = get_settings()
    if not settings.tts_enabled:
        raise HTTPException(
            status_code=503,
            detail="Cloud text-to-speech isn't configured on this server. The frontend should fall back to the browser's built-in voice.",
        )

    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Text to synthesize cannot be empty.")
    if len(text) > MAX_TTS_TEXT_LENGTH:
        raise HTTPException(status_code=422, detail=f"Text is too long for speech synthesis (max {MAX_TTS_TEXT_LENGTH} characters).")

    client = ElevenLabsClient(
        settings.elevenlabs_api_key, settings.elevenlabs_voice_id, settings.elevenlabs_model, settings.request_timeout_seconds
    )
    try:
        audio = await client.synthesize(text)
    except ElevenLabsError as exc:
        raise HTTPException(status_code=502, detail=f"Speech synthesis failed: {exc}")

    return Response(content=audio, media_type="audio/mpeg")
