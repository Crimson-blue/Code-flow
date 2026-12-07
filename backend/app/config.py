import os
from pathlib import Path
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    LLM_PROVIDER: str = "ollama"
    LLM_BASE_URL: str = "http://localhost:11434"
    LLM_MODEL: str = "qwen2.5:7b-instruct"
    EMBEDDING_MODEL: str = "nomic-embed-text"
    API_KEY: str = ""

    CACHE_DB_PATH: str = "./data/codeflow_cache.db"
    CHROMA_DB_PATH: str = "./data/chroma_store"
    CLONE_BASE_DIR: str = "/tmp/codeflow_repos"
    MAX_FILES_TO_PARSE: int = 250

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()

# Ensure storage directories exist
Path(settings.CACHE_DB_PATH).parent.mkdir(parents=True, exist_ok=True)
Path(settings.CHROMA_DB_PATH).mkdir(parents=True, exist_ok=True)
os.makedirs(settings.CLONE_BASE_DIR, exist_ok=True)