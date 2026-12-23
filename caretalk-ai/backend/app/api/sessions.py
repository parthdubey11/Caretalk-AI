from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.core.config import get_settings
from app.core.rate_limit import rate_limit
from app.feedback.feedback_engine import generate_feedback
from app.memory.memory_store import get_session
from app.models.schemas import (
    CreateSessionRequest,
    FeedbackReport,
    MessageRequest,
)
from app.services import session_service
from app.services.gemini_client import GeminiClient

router = APIRouter(prefix="/api/sessions", tags=["sessions"])

MAX_MESSAGE_LENGTH = 2000


def get_gemini_client() -> GeminiClient | None:
    settings = get_settings()
    if settings.demo_mode:
        return None
    return GeminiClient(settings.gemini_api_key, settings.gemini_model, settings.request_timeout_seconds)


@router.post("", dependencies=[Depends(rate_limit)])
async def create_session(body: CreateSessionRequest, client: GeminiClient | None = Depends(get_gemini_client)):
    settings = get_settings()
    if body.retry_of is not None and get_session(body.retry_of) is None:
        raise HTTPException(status_code=404, detail="The session you're retrying was not found.")
    record = await session_service.start_session(body.difficulty, settings.demo_mode, body.retry_of, client)
    return record.to_schema()


@router.get("/{session_id}")
async def get_session_state(session_id: str):
    record = get_session(session_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Session not found. It may have expired or the server restarted.")
    return record.to_schema()


@router.post("/{session_id}/message", dependencies=[Depends(rate_limit)])
async def send_message(session_id: str, body: MessageRequest, client: GeminiClient | None = Depends(get_gemini_client)):
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Message text cannot be empty.")
    if len(text) > MAX_MESSAGE_LENGTH:
        raise HTTPException(status_code=422, detail=f"Message is too long (max {MAX_MESSAGE_LENGTH} characters).")
    try:
        record = await session_service.handle_message(session_id, text, client)
    except session_service.SessionNotFoundError:
        raise HTTPException(status_code=404, detail="Session not found. It may have expired or the server restarted.")
    except session_service.SessionPausedError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    return record.to_schema()


@router.post("/{session_id}/escalate")
async def escalate(session_id: str):
    try:
        record = session_service.escalate_manual(session_id)
    except session_service.SessionNotFoundError:
        raise HTTPException(status_code=404, detail="Session not found.")
    return record.to_schema()


@router.post("/{session_id}/resume")
async def resume(session_id: str):
    try:
        record = session_service.resume_session(session_id)
    except session_service.SessionNotFoundError:
        raise HTTPException(status_code=404, detail="Session not found.")
    return record.to_schema()


@router.post("/{session_id}/end", response_model=FeedbackReport)
async def end_session(session_id: str, client: GeminiClient | None = Depends(get_gemini_client)):
    record = get_session(session_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Session not found.")
    if record.ended and record.feedback_cache is not None:
        return FeedbackReport.model_validate(record.feedback_cache)
    record.ended = True
    report = await generate_feedback(record, client)
    record.feedback_cache = report.model_dump(by_alias=True)
    return report


@router.get("/{session_id}/timeline")
async def get_timeline(session_id: str):
    record = get_session(session_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Session not found.")
    return session_service.build_timeline(record)


@router.get("/{session_id_a}/compare/{session_id_b}")
async def compare(session_id_a: str, session_id_b: str):
    record_a = get_session(session_id_a)
    record_b = get_session(session_id_b)
    if record_a is None or record_b is None:
        raise HTTPException(status_code=404, detail="One or both sessions were not found.")
    try:
        return session_service.build_comparison(record_a, record_b)
    except session_service.SessionPausedError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
