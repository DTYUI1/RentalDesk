from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- Database ---
    DATABASE_URL: str = "postgresql+asyncpg://rental_user:rental_password@postgres:5432/rental_db"
    DATABASE_POOL_SIZE: int = 5
    DATABASE_MAX_OVERFLOW: int = 10

    # --- Redis ---
    REDIS_URL: str = "redis://redis:6379/0"
    REDIS_TTL_SESSION: int = 28800
    REDIS_TTL_EQUIPMENT: int = 60

    # --- Security ---
    SECRET_KEY: str = Field(default="change_me_secret_key")
    ENCRYPTION_KEY: str = Field(default="")
    SEARCH_HMAC_KEY: str = Field(default="change_me_search_hmac")

    # --- App ---
    BASE_URL: str = "http://localhost"
    PORT: int = 8000
    ENVIRONMENT: Literal["development", "production"] = "development"
    LOG_LEVEL: str = "INFO"
    DEBUG: bool = False

    # --- Cookie ---
    SESSION_COOKIE_NAME: str = "session_id"
    SESSION_COOKIE_SECURE: bool = False
    SESSION_COOKIE_HTTPONLY: bool = True
    SESSION_COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"
    SESSION_TTL_HOURS: int = 8

    # --- Rate limit ---
    LOGIN_RATE_LIMIT_ATTEMPTS: int = 5
    LOGIN_RATE_LIMIT_WINDOW: int = 900


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
