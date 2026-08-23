"""
Settings for the brain service.

Read from the repository root `.env`, the same file the FastAPI front door uses,
so there is one place a deployment is configured rather than two that can
disagree about which database is live.
"""

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(ROOT / ".env", ROOT / "services" / "brain" / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = Field(default="", alias="DATABASE_URL")

    #: Where Ollama is. The embedding model runs here, which is the whole basis
    #: of the residency claim — a private collection's text never leaves.
    ollama_url: str = Field(default="http://127.0.0.1:11434", alias="OLLAMA_URL")
    embed_model: str = Field(default="bge-m3", alias="BRAIN_EMBED_MODEL")
    embed_dims: int = Field(default=1024, alias="BRAIN_EMBED_DIMS")

    #: The model that reads a chunk and names the entities in it. Deliberately
    #: separate from the embedding model and deliberately overridable: it is the
    #: slowest part of ingestion and the one most worth tuning per deployment.
    extract_model: str = Field(default="qwen2.5-coder:14b", alias="BRAIN_EXTRACT_MODEL")

    #: Loopback only, exactly like dsh. The desktop is the only caller; this is
    #: not a second port anyone opens.
    host: str = Field(default="127.0.0.1", alias="BRAIN_HOST")
    port: int = Field(default=3090, alias="BRAIN_PORT")

    #: Chunking. 512 tokens is roughly 2,000 characters of English and rather
    #: fewer of Arabic, so the cap is in characters and deliberately generous —
    #: a clause cut in half is worse than a chunk slightly over budget.
    chunk_chars: int = Field(default=1800, alias="BRAIN_CHUNK_CHARS")
    chunk_overlap: int = Field(default=220, alias="BRAIN_CHUNK_OVERLAP")

    #: How long a document must be quiet before it is ingested. A file saved
    #: repeatedly should be embedded once when the editing stops, not once per
    #: save — see the partial unique index on rag.job.
    debounce_seconds: int = Field(default=20, alias="BRAIN_DEBOUNCE_SECONDS")

    #: Whether an action that WROTE a file also queues that file for indexing.
    #:
    #: This is what makes the index live rather than a thing you remember to
    #: run. It is also the only path that can index something nobody asked it
    #: to, so it is a switch and not an assumption — and the allowlist below is
    #: deliberately narrow rather than "everything we can parse".
    auto_ingest: bool = Field(default=True, alias="BRAIN_AUTO_INGEST")

    #: Where Company Knowledge lives. A real folder a person can open, because
    #: the people who maintain this corpus will drag files into it and will not
    #: run a command.
    company_dir: str = Field(default="~/MagnaVERSE/Company Knowledge",
                             alias="BRAIN_COMPANY_DIR")
    #: How often to walk it. The action tap catches files saved through the
    #: desktop; this catches the ones dropped in from Finder, which the desktop
    #: never sees. Idempotent, so a scan over an unchanged corpus costs one
    #: stat() per file.
    company_scan_seconds: int = Field(default=60, alias="BRAIN_COMPANY_SCAN_SECONDS")

    #: Whether this process runs the background loops.
    #:
    #: True for a long-running server. FALSE for serverless, where a `while
    #: True` runs for exactly as long as the first request and then stops —
    #: silently, with the queue still full. There the work arrives through
    #: POST /worker/tick on a schedule instead.
    background_workers: bool = Field(default=True, alias="BRAIN_BACKGROUND_WORKERS")
    #: Shared secret for /worker/tick. The route mutates the index, so it must
    #: not be callable by anyone who finds the URL.
    worker_token: str = Field(default="", alias="BRAIN_WORKER_TOKEN")
    #: Seconds one tick may spend on jobs. Below the platform's own timeout on
    #: purpose — being killed mid-job is worse than doing one job fewer.
    worker_tick_budget: float = Field(default=20.0, alias="BRAIN_WORKER_TICK_BUDGET")

    #: The graph as a THIRD retrieval half, not just a picture.
    #:
    #: Seeded from what dense and sparse already agree on, then pulling in
    #: chunks that share entities with them. `graph_weight` is below 1.0 on
    #: purpose: a shared entity is weaker evidence than a direct match, and
    #: weighting it equally would let a well-connected entity drag its whole
    #: neighbourhood above passages that actually answer the question.
    graph_boost: bool = Field(default=True, alias="BRAIN_GRAPH_BOOST")
    graph_seeds: int = Field(default=5, alias="BRAIN_GRAPH_SEEDS")
    graph_limit: int = Field(default=20, alias="BRAIN_GRAPH_LIMIT")
    graph_weight: float = Field(default=0.5, alias="BRAIN_GRAPH_WEIGHT")

    #: Below this, a result set is flagged as possibly unanswerable. Fitted on
    #: the golden set: 6 of 9 unanswerable questions caught, 2 false warnings in
    #: 37 real answers. Advisory only — see retrieve.answerability.
    answerable_min: float = Field(default=0.08, alias="BRAIN_ANSWERABLE_MIN")

    #: Retrieval. `candidates` is how many each half of the hybrid search
    #: returns before fusion; `top_k` is what survives reranking.
    candidates: int = Field(default=40, alias="BRAIN_CANDIDATES")
    top_k: int = Field(default=8, alias="BRAIN_TOP_K")

    #: Reranking is the largest precision gain and the slowest query stage —
    #: one model call per candidate. Off by default so a query stays fast until
    #: someone decides the latency is worth it, which for a real question it
    #: usually is. See rerank.py for why this is an LLM judge and not a
    #: purpose-built cross-encoder.
    rerank_enabled: bool = Field(default=False, alias="BRAIN_RERANK")
    rerank_model: str = Field(default="qwen2.5-coder:14b", alias="BRAIN_RERANK_MODEL")
    rerank_limit: int = Field(default=12, alias="BRAIN_RERANK_LIMIT")

    def require_db(self) -> str:
        if not self.database_url:
            raise RuntimeError(
                "DATABASE_URL is not set. The brain service stores everything in the "
                "`rag` schema of the same Postgres the desktop already uses; without "
                "that it has nowhere to put anything."
            )
        return self.database_url


settings = Settings()
