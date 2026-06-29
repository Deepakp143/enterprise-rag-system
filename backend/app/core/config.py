"""
core/config.py
──────────────
Centralised application settings loaded once from the .env file.
All other modules import `settings` from here — never read os.environ directly.
"""

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # ── Application ───────────────────────────────────────────────────
    app_env: str = "development"
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    debug: bool = True

    # ── Security (JWT) ────────────────────────────────────────────────
    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 60

    # ── Relational Database ───────────────────────────────────────────
    database_url: str = "sqlite+aiosqlite:///./enterprise_rag.db"

    # ── Vector Database ───────────────────────────────────────────────
    chroma_persist_path: str = "./chroma_db"

    # ── Embeddings ────────────────────────────────────────────────────
    embedding_model_name: str = "all-MiniLM-L6-v2"

    # ── Cloud LLM ─────────────────────────────────────────────────────
    groq_api_key: str = ""
    google_api_key: str = ""
    primary_llm: str = "groq"          # "groq" | "gemini"

    # ── RAG Config ────────────────────────────────────────────────────
    rag_top_k: int = 5
    chunk_size: int = 1000
    chunk_overlap: int = 150

    # ── CORS ──────────────────────────────────────────────────────────
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # ── Upload ────────────────────────────────────────────────────────
    max_upload_size_mb: int = 50

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def allowed_origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """
    Returns the cached Settings singleton.
    FastAPI Depends() and module-level code both call this.
    """
    return Settings()


# Convenient module-level alias
settings: Settings = get_settings()
