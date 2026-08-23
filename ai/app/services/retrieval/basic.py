"""Basic search — pgvector cosine + Postgres full-text, fused with RRF.
Deliberately ours: no GraphRAG context-builder machinery needed, this is the
baseline vector-RAG mode kept for comparison against local/global search.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import text

from app.db import search_tx
from app.llm import OpenAIEmbedding

_RRF_K = 60

_VECTOR_SQL = """
SELECT id, document_id, page_from, page_to, heading_path, content,
       1 - (embedding <=> CAST(:qvec AS vector)) AS score
FROM chunks
WHERE collection_id = ANY(:ids) AND embedding IS NOT NULL
ORDER BY embedding <=> CAST(:qvec AS vector)
LIMIT :top_k
"""

_FTS_SQL = """
SELECT id, document_id, page_from, page_to, heading_path, content,
       ts_rank(tsv, plainto_tsquery('simple', :q)) AS score
FROM chunks
WHERE collection_id = ANY(:ids) AND tsv @@ plainto_tsquery('simple', :q)
ORDER BY score DESC
LIMIT :top_k
"""


@dataclass(frozen=True, slots=True)
class BasicHit:
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    page_from: int | None
    page_to: int | None
    heading_path: list[str]
    text: str
    score: float
    scores: dict[str, float]


async def basic_search(query: str, collection_ids: list[uuid.UUID], top_k: int = 20) -> list[BasicHit]:
    if not collection_ids:
        return []

    embedder = OpenAIEmbedding()
    query_vector = await embedder.embed_one(query)
    qvec = "[" + ",".join(repr(v) for v in query_vector) + "]"

    async with search_tx() as session:
        vector_rows = (
            await session.execute(
                text(_VECTOR_SQL), {"qvec": qvec, "ids": collection_ids, "top_k": top_k}
            )
        ).all()
        fts_rows = (
            await session.execute(text(_FTS_SQL), {"q": query, "ids": collection_ids, "top_k": top_k})
        ).all()

    # Reciprocal Rank Fusion — no score-normalization weight to tune between
    # cosine similarity and ts_rank, which live on different scales.
    rrf_scores: dict[uuid.UUID, float] = {}
    per_signal: dict[uuid.UUID, dict[str, float]] = {}
    rows_by_id: dict[uuid.UUID, object] = {}
    for signal, rows in (("vector", vector_rows), ("fts", fts_rows)):
        for rank, row in enumerate(rows, start=1):
            rows_by_id[row.id] = row
            rrf_scores[row.id] = rrf_scores.get(row.id, 0.0) + 1.0 / (_RRF_K + rank)
            per_signal.setdefault(row.id, {})[signal] = float(row.score)

    ranked = sorted(rrf_scores.items(), key=lambda kv: kv[1], reverse=True)[:top_k]
    hits = []
    for chunk_id, fused_score in ranked:
        row = rows_by_id[chunk_id]
        hits.append(
            BasicHit(
                chunk_id=row.id,
                document_id=row.document_id,
                page_from=row.page_from,
                page_to=row.page_to,
                heading_path=list(row.heading_path or []),
                text=row.content,
                score=fused_score,
                scores=per_signal.get(chunk_id, {}),
            )
        )
    return hits
