from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.sessions import router as sessions_router
from app.api.stt import router as stt_router
from app.api.tts import router as tts_router
from app.core.config import get_settings

settings = get_settings()

app = FastAPI(
    title="CareTalk AI",
    description="Backend for the CareTalk AI communication training simulator.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(sessions_router)
app.include_router(tts_router)
app.include_router(stt_router)


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "demoMode": settings.demo_mode,
        "model": settings.gemini_model,
        "ttsEnabled": settings.tts_enabled,
        "sttEnabled": not settings.demo_mode,
    }
