import os
from pathlib import Path
from typing import List
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    LLM_PROVIDER: str = "ollama"
    LLM_BASE_URL: str = "http://localhost:11434"
    LLM_MODEL: str = "qwen2.5:7b-instruct"
    EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"
    API_KEY: str = ""

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    CACHE_DB_PATH: str = "./data/codeflow_cache.db"
    CHROMA_DB_PATH: str = "./data/chroma_store"
    CLONE_BASE_DIR: str = "/tmp/codeflow_repos"
    MAX_FILES_TO_PARSE: int = 250

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("LLM_PROVIDER")
    @classmethod
    def validate_provider(cls, v: str) -> str:
        allowed = {"ollama", "openai", "gemini"}
        cleaned = v.strip().lower()
        if cleaned not in allowed:
            raise ValueError(f"LLM_PROVIDER must be one of {allowed}, got '{v}'")
        return cleaned

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


settings = Settings()

# Ensure storage directories exist
Path(settings.CACHE_DB_PATH).parent.mkdir(parents=True, exist_ok=True)
Path(settings.CHROMA_DB_PATH).mkdir(parents=True, exist_ok=True)
os.makedirs(settings.CLONE_BASE_DIR, exist_ok=True)