"""
Hybrid retrieval: dense + sparse, fused, then expanded over the graph.

The pairing is the point. Dense vectors are excellent at paraphrase and across
languages and hopeless at identifiers — ask for `PO 4500219871` and an embedding
returns documents about purchase orders in general, because a rare number barely
moves a 1024-dimensional vector. BM25 finds it instantly, because it is a rare
token. A corpus of contracts is full of exactly those.

Both halves live in Postgres, so this is one round trip to one database.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from . import db
from .config import settings
from .embed import detect_lang, embed_one


@dataclass
class Hit:
    chunk_id: str
    document_id: str
    text: str
    lang: str
    page: int | None
    heading_path: str | None
    source: str
    title: str | None
    #: The document's declared metadata. Carried onto the hit because a
    #: superseded passage reads as authoritative unless it is labelled where
    #: the reader — or the model — actually sees it.
    meta: dict | None = None
    dense_rank: int | None = None
    sparse_rank: int | None = None
    #: Cosine similarity to the question, 0..1, from the dense half.
    #:
    #: Carried separately from `score` because they answer different questions
    #: and only one of them is about relevance. The fused score is
    #: 1/(60+rank) summed over the halves, so a top-1 dense-only hit scores
    #: exactly 0.016393 whether it is a perfect match or the best of a bad lot
    #: — measured, on a question about concrete against a corpus with no
    #: concrete in it. Ordering is all RRF can give; "is this good enough to
    #: answer from" needs an actual distance, and this is it.
    similarity: float | None = None
    score: float = 0.0
    rerank: float = -1.0
    why: list[str] = field(default_factory=list)


def _fts_config(lang: str) -> str:
    """
    Which Postgres text-search configuration to query.

    Arabic morphology is the reason this exists: one root produces many surface
    forms, and the English stemmer treats them as unrelated words. Forcing
    everything through `english` does not degrade Arabic search — it removes it.
    """
    return "arabic" if lang == "ar" else "english"


async def search(
    q: str,
    *,
    collection_id: str | None = None,
    k: int | None = None,
    candidates: int | None = None,
    rerank_on: bool | None = None,
    where: dict | None = None,
) -> list[Hit]:
    k = k or settings.top_k
    cand = candidates or settings.candidates
    lang = detect_lang(q)

    # Applied inside BOTH halves rather than to the fused list. Filtering after
    # fusion silently shrinks the result set — each half would still spend its
    # candidate budget on documents that are about to be discarded, so a narrow
    # filter would quietly return far fewer than k. Filtering first means each
    # half returns `cand` candidates that are actually eligible.
    import json as _json
    wjson = _json.dumps(where or {})

    qvec = db.vec(await embed_one(q))

    # ---- dense half -------------------------------------------------------
    # `<=>` is pgvector's cosine distance, so ORDER BY ascending is
    # most-similar-first and the HNSW index is used.
    dense = db.q(
        """
        SELECT c.id::text AS chunk_id, c.document_id::text AS document_id, c.text,
               c.lang, c.page, c.heading_path, d.source, d.title, d.meta,
               (c.embedding <=> %(v)s::vector) AS dist
          FROM rag.chunk c
          JOIN rag.document d ON d.id = c.document_id
         WHERE c.embedding IS NOT NULL
           AND (%(coll)s::uuid IS NULL OR c.collection_id = %(coll)s::uuid)
           AND d.meta @> %(where)s::jsonb
         ORDER BY c.embedding <=> %(v)s::vector
         LIMIT %(n)s
        """,
        {"v": qvec, "coll": collection_id, "n": cand, "where": wjson},
    )

    # ---- sparse half ------------------------------------------------------
    # Both language columns are searched, not just the query's own: a question
    # asked in English about an Arabic document must still match it lexically on
    # shared tokens — part numbers, clause references, proper nouns.
    cfg = _fts_config(lang)
    sparse = db.q(
        f"""
        WITH qq AS (SELECT websearch_to_tsquery('{cfg}', %(q)s) AS t,
                           websearch_to_tsquery('simple',  %(q)s) AS s)
        SELECT c.id::text AS chunk_id, c.document_id::text AS document_id, c.text,
               c.lang, c.page, c.heading_path, d.source, d.title, d.meta,
               GREATEST(
                 ts_rank_cd(COALESCE(c.fts_en, ''::tsvector), qq.t),
                 ts_rank_cd(COALESCE(c.fts_ar, ''::tsvector), qq.t),
                 ts_rank_cd(COALESCE(c.fts_en, ''::tsvector), qq.s),
                 ts_rank_cd(COALESCE(c.fts_ar, ''::tsvector), qq.s)
               ) AS rank
          FROM rag.chunk c
          JOIN rag.document d ON d.id = c.document_id
          CROSS JOIN qq
         WHERE (%(coll)s::uuid IS NULL OR c.collection_id = %(coll)s::uuid)
           AND d.meta @> %(where)s::jsonb
           AND (c.fts_en @@ qq.t OR c.fts_ar @@ qq.t
                OR c.fts_en @@ qq.s OR c.fts_ar @@ qq.s)
         ORDER BY rank DESC
         LIMIT %(n)s
        """,
        {"q": q, "coll": collection_id, "n": cand, "where": wjson},
    )

    # ---- fusion -----------------------------------------------------------
    # Reciprocal Rank Fusion. Score-based blending would need the two scales
    # normalised against each other and re-tuned whenever either changes;
    # cosine distance and ts_rank_cd are not comparable quantities. RRF uses
    # only rank position, so there is nothing to tune and nothing to drift.
    K = 60.0
    merged: dict[str, Hit] = {}

    for i, r in enumerate(dense):
        h = merged.setdefault(r["chunk_id"], _hit(r))
        h.dense_rank = i + 1
        # pgvector's `<=>` is cosine DISTANCE; 0 is identical. Kept as a
        # similarity because every consumer wants "higher is better".
        h.similarity = round(1.0 - float(r["dist"]), 6)
        h.score += 1.0 / (K + i + 1)
        h.why.append(f"meaning #{i + 1}")

    for i, r in enumerate(sparse):
        h = merged.setdefault(r["chunk_id"], _hit(r))
        h.sparse_rank = i + 1
        h.score += 1.0 / (K + i + 1)
        h.why.append(f"keyword #{i + 1}")

    out = sorted(merged.values(), key=lambda h: h.score, reverse=True)

    # Rerank BEFORE the top-k cut, not after: cutting first would throw away the
    # passage the reranker exists to promote, which is precisely the case that
    # motivated it.
    if rerank_on if rerank_on is not None else settings.rerank_enabled:
        from .rerank import rerank as _rr
        out = await _rr(q, out, limit=settings.rerank_limit)

    return out[:k]


def _hit(r: dict) -> Hit:
    return Hit(
        chunk_id=r["chunk_id"], document_id=r["document_id"], text=r["text"],
        lang=r["lang"], page=r.get("page"), heading_path=r.get("heading_path"),
        source=r["source"], title=r.get("title"), meta=r.get("meta") or {},
    )


def expand(chunk_ids: list[str], hops: int = 1, limit: int = 60) -> dict:
    """
    The graph half: entities asserted by the retrieved chunks, plus their
    neighbours out to `hops`.

    Bounded deliberately. Unbounded traversal on a connected graph returns the
    whole graph, which is not an answer — two hops covers "who approved the
    thing that superseded this" and stops there.
    """
    if not chunk_ids:
        return {"nodes": [], "edges": []}

    seed = db.q(
        """
        SELECT DISTINCT e.id::text
          FROM rag.relation r
          JOIN rag.entity e ON e.id IN (r.src, r.dst)
         WHERE r.chunk_id = ANY(%(ids)s::uuid[])
        """,
        {"ids": chunk_ids},
    )
    ids = [r["id"] for r in seed]
    if not ids:
        return {"nodes": [], "edges": []}

    for _ in range(max(0, hops - 1)):
        more = db.q(
            """
            SELECT DISTINCT CASE WHEN src = ANY(%(ids)s::uuid[]) THEN dst ELSE src END::text AS id
              FROM rag.relation
             WHERE src = ANY(%(ids)s::uuid[]) OR dst = ANY(%(ids)s::uuid[])
             LIMIT %(lim)s
            """,
            {"ids": ids, "lim": limit},
        )
        ids = list({*ids, *[r["id"] for r in more]})
        if len(ids) >= limit:
            break

    nodes = db.q(
        """SELECT id::text, kind, label, note, mentions
             FROM rag.entity WHERE id = ANY(%(ids)s::uuid[])""",
        {"ids": ids},
    )
    edges = db.q(
        """SELECT src::text AS "from", dst::text AS "to", rel, confidence AS conf,
                  chunk_id::text AS chunk_id
             FROM rag.relation
            WHERE src = ANY(%(ids)s::uuid[]) AND dst = ANY(%(ids)s::uuid[])""",
        {"ids": ids},
    )
    return {"nodes": nodes, "edges": edges}
