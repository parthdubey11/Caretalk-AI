from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    gemini_api_key: str = ""
    # gemini-2.0-flash was retired by Google and now returns 404 — pinned to
    # a current stable model instead of an auto-updating "-latest" alias, so
    # behavior doesn't shift without warning; see docs/limitations.md.
    gemini_model: str = "gemini-3.8-flash"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    rate_limit_per_minute: int = 30
    request_timeout_seconds: float = 20.0

    # Optional: a top-quality elderly-sounding voice via ElevenLabs, used
    # instead of the browser's built-in speechSynthesis when configured.
    # The API key lives only on the backend — the frontend never sees it,
    # it only calls POST /api/tts. See .env.example for how to get a
    # voice id (ElevenLabs' Voice Library has several "grandma"/elderly
    # premade and shared voices).
    elevenlabs_api_key: str = ""
    elevenlabs_voice_id: str = ""
    elevenlabs_model: str = "eleven_turbo_v2_5"

    @property
    def demo_mode(self) -> bool:
        """True whenever no real Gemini API key is configured."""
        return not self.gemini_api_key.strip()

    @property
    def tts_enabled(self) -> bool:
        """True whenever ElevenLabs is fully configured (key + voice id)."""
        return bool(self.elevenlabs_api_key.strip() and self.elevenlabs_voice_id.strip())

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
