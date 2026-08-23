"""Settings — the only place a key, secret or model name appears.

Every section is a nested `env_nested_delimiter="__"` group, so `.env` keys
look like `POSTGRES__HOST`, `SCOPE__SECRET`, `EMBEDDING__DIMENSIONS`. Nothing
here reads a bare `os.environ` — that would create a second, unaudited path
for a secret to enter the process.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Literal
from urllib.parse import quote

from pydantic import BaseModel, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class PostgresSettings(BaseModel):
    host: str = "localhost"
    port: int = 5432
    db: str = "magna"
    user: str = "postgres"
    password: str = "postgres"
    ssl: str | None = None
    pool_size: int = 10

    @property
    def dsn(self) -> str:
        """Build an asyncpg URL with safely encoded credentials and optional TLS.

        ``ssl=require`` is required by hosted Postgres providers such as
        Supabase, while the default keeps the local Docker database unchanged.
        """
        user = quote(self.user, safe="")
        password = quote(self.password, safe="")
        database = quote(self.db, safe="")
        ssl_query = f"?ssl={quote(self.ssl, safe='')}" if self.ssl else ""
        return f"postgresql+asyncpg://{user}:{password}@{self.host}:{self.port}/{database}{ssl_query}"


class ScopeSettings(BaseModel):
    secret: str = "dev-only-secret-change-me-before-any-real-deployment-0000"
    algorithm: str = "HS256"
    audience: str = "magna-knowledge-service"
    issuer: str = "magna-os"
    leeway_seconds: int = 5


class EmbeddingSettings(BaseModel):
    model: str = "text-embedding-3-small"
    dimensions: int = 1536
    batch_size: int = 100

    @field_validator("dimensions")
    @classmethod
    def _under_hnsw_cap(cls, v: int) -> int:
        # pgvector's HNSW index caps at 2000 dims; text-embedding-3-large's
        # native 3072 is silently unindexable, so this is rejected at import
        # time rather than discovered when search gets slow.
        if v > 2000:
            raise ValueError(
                f"embedding.dimensions={v} exceeds pgvector's HNSW cap of 2000"
            )
        return v


class MinioSettings(BaseModel):
    endpoint: str = "localhost:9000"
    access_key: str = "minioadmin"
    secret_key: str = "minioadmin"
    bucket: str = "magna-ai"
    secure: bool = False


class OpenAISettings(BaseModel):
    api_key: str = ""
    base_url: str | None = None


class OpenRouterSettings(BaseModel):
    api_key: str = ""
    base_url: str = "https://openrouter.ai/api/v1"
    vision_model: str = "google/gemini-2.5-flash"
    completion_model: str = "openai/gpt-4.1-mini"


class ChunkingSettings(BaseModel):
    chunk_size: int = 1200
    overlap: int = 100


class GraphSettings(BaseModel):
    """Exactly the parameters GraphRAG's own operation functions take directly."""

    max_gleanings: int = 1
    entity_types: list[str] = Field(
        default_factory=lambda: ["organization", "person", "geo", "event"]
    )
    max_cluster_size: int = 10
    use_lcc: bool = True
    seed: int = 0xDEADBEEF
    community_level: int = 1


class SearchSettings(BaseModel):
    hnsw_ef_search: int = 200
    hnsw_iterative_scan: Literal["off", "relaxed_order", "strict_order"] = "relaxed_order"
    top_k_default: int = 20


class UploadSettings(BaseModel):
    max_upload_mb: int = 50
    max_pdf_pages: int = 200
    max_ocr_pages: int = 60


class OcrSettings(BaseModel):
    min_chars_per_page: int = 50
    min_known_word_ratio: float = 0.6
    max_bad_pages: int = 2
    pua_ratio_threshold: float = 0.02
    replacement_char_ratio_threshold: float = 0.02
    ocr_batch_size: int = 5


class ServiceSettings(BaseModel):
    env: Literal["dev", "staging", "prod"] = "dev"
    log_level: str = "INFO"
    cors_origins: list[str] = Field(default_factory=lambda: ["*"])


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        env_nested_delimiter="__",
        extra="ignore",
    )

    postgres: PostgresSettings = Field(default_factory=PostgresSettings)
    scope: ScopeSettings = Field(default_factory=ScopeSettings)
    embedding: EmbeddingSettings = Field(default_factory=EmbeddingSettings)
    minio: MinioSettings = Field(default_factory=MinioSettings)
    openai: OpenAISettings = Field(default_factory=OpenAISettings)
    openrouter: OpenRouterSettings = Field(default_factory=OpenRouterSettings)
    chunking: ChunkingSettings = Field(default_factory=ChunkingSettings)
    graph: GraphSettings = Field(default_factory=GraphSettings)
    search: SearchSettings = Field(default_factory=SearchSettings)
    upload: UploadSettings = Field(default_factory=UploadSettings)
    ocr: OcrSettings = Field(default_factory=OcrSettings)
    service: ServiceSettings = Field(default_factory=ServiceSettings)


@lru_cache
def get_settings() -> Settings:
    return Settings()
