"""Async engine/session, and the search-transaction context manager.

Query results that feed GraphRAG's vendored functions come out as plain rows
(`.mappings().all()`) and get wrapped in `pd.DataFrame(...)` by the caller —
this module only owns the connection, not the DataFrame hand-off.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import get_settings

_settings = get_settings()

engine: AsyncEngine = create_async_engine(
    _settings.postgres.dsn,
    pool_size=_settings.postgres.pool_size,
    pool_pre_ping=True,
    # The corpus tables live in the `ai` schema of the one shared database
    # (app.* and rag.* belong to the backend). Setting the search path here
    # means the models stay unqualified while never touching public.*, and
    # `app.collections` in the composite FKs still resolves through the
    # trailing `public`/implicit pg_catalog entries.
    connect_args={"server_settings": {"search_path": "ai,public"}},
)

async_session = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency: one session per request."""
    async with async_session() as session:
        yield session


@asynccontextmanager
async def search_tx() -> AsyncIterator[AsyncSession]:
    """A session with pgvector's HNSW search knobs set for this transaction only.

    Filtered HNSW search under-returns without these — `SET LOCAL` so the
    tuning never leaks past this one query.
    """
    async with async_session() as session:
        async with session.begin():
            await session.execute(
                text(f"SET LOCAL hnsw.ef_search = {_settings.search.hnsw_ef_search}")
            )
            await session.execute(
                text(
                    f"SET LOCAL hnsw.iterative_scan = '{_settings.search.hnsw_iterative_scan}'"
                )
            )
            yield session


async def assert_embedding_dimensions_match() -> None:
    """Refuse to boot on a config/DB dimension mismatch.

    A `EMBEDDING__DIMENSIONS` change after the data volume exists is otherwise
    silent until the first insert throws a Postgres type error several frames
    away from the setting that caused it.
    """
    query = text(
        """
        SELECT a.attname AS column_name,
               format_type(a.atttypid, a.atttypmod) AS formatted_type
        FROM pg_attribute a
        JOIN pg_class c ON a.attrelid = c.oid
        JOIN pg_type t ON a.atttypid = t.oid
        WHERE t.typname = 'vector'
          AND a.attnum > 0
          AND NOT a.attisdropped
          AND c.relkind = 'r'
        """
    )
    async with engine.connect() as conn:
        try:
            rows = (await conn.execute(query)).mappings().all()
        except Exception:
            # Tables don't exist yet (pre-migration). Nothing to check.
            return
    expected = _settings.embedding.dimensions
    mismatches = []
    for row in rows:
        formatted = row["formatted_type"]  # e.g. "vector(1536)"
        if "(" not in formatted:
            continue
        dims = int(formatted.split("(")[1].rstrip(")"))
        if dims != expected:
            mismatches.append((row["column_name"], dims))
    if mismatches:
        details = ", ".join(f"{col}=vector({dims})" for col, dims in mismatches)
        raise RuntimeError(
            f"EMBEDDING__DIMENSIONS={expected} does not match live schema: {details}. "
            "Changing this setting requires a new Alembic migration, not a config flip."
        )
