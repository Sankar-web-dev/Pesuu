from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_ENV: str = "development"
    APP_NAME: str = "SpeakMate"
    API_HOST: str = "0.0.0.0"
    API_PORT: int = 8000
    CORS_ORIGINS: str = "http://localhost:8081,http://localhost:19006,exp://127.0.0.1:8081"
    ADMIN_API_KEY: str = "change-this-admin-review-key-for-local-dev"

    # SQLite
    DATABASE_URL: str = "sqlite:///./data/speakmate.db"
    SQLITE_BUSY_TIMEOUT_MS: int = 5000

    # JWT
    JWT_SECRET: str = "dev-only-insecure-secret-change-me-in-production-32bytes"
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    JWT_REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    # OpenRouter
    OPENROUTER_API_KEY: str = ""
    OPENROUTER_MODEL: str = "openrouter/free"
    OPENROUTER_BASE_URL: str = "https://openrouter.ai/api/v1"
    OPENROUTER_TIMEOUT_SECONDS: int = 45
    OPENROUTER_MAX_RETRIES: int = 3
    OPENROUTER_DAILY_REQUEST_LIMIT: int = 200

    # Faster Whisper
    WHISPER_MODEL: str = "base"
    WHISPER_DEVICE: str = "cpu"
    WHISPER_COMPUTE_TYPE: str = "int8"
    WHISPER_BEAM_SIZE: int = 3
    MAX_CONCURRENT_ANALYSIS_JOBS: int = 2

    # Call & WebRTC
    MAX_CALL_DURATION_SECONDS: int = 600
    CALL_JOIN_GRACE_SECONDS: int = 300
    STUN_SERVER_URL: str = "stun:stun.l.google.com:19302"
    TURN_SERVER_URL: str = ""
    TURN_SHARED_SECRET: str = ""
    TURN_CREDENTIAL_TTL_SECONDS: int = 3600

    # Recordings
    RECORDING_DIRECTORY: str = "./recordings"
    RECORDING_RETENTION_HOURS: int = 24
    MIN_SPEECH_SECONDS_FOR_AI: float = 6.0
    MIN_WORDS_FOR_AI: int = 8

    # Notifications
    EXPO_ACCESS_TOKEN: str = ""

    @field_validator("MAX_CALL_DURATION_SECONDS")
    @classmethod
    def clamp_call_duration(cls, v: int) -> int:
        if v < 30 or v > 600:
            raise ValueError("MAX_CALL_DURATION_SECONDS must be between 30 and 600")
        return v

    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def recording_path(self) -> Path:
        path = Path(self.RECORDING_DIRECTORY).resolve()
        path.mkdir(parents=True, exist_ok=True)
        return path


@lru_cache()
def get_settings() -> Settings:
    settings = Settings()
    # Ensure sqlite data folder exists when using file-based sqlite
    if settings.DATABASE_URL.startswith("sqlite:///") and ":memory:" not in settings.DATABASE_URL:
        db_file = settings.DATABASE_URL.replace("sqlite:///", "", 1)
        Path(db_file).parent.mkdir(parents=True, exist_ok=True)
    settings.recording_path
    return settings
