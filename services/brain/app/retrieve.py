"""
Hybrid retrieval: dense + sparse + graph, fused on rank position.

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
    graph_rank: int | None = None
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

    # ---- the graph half ---------------------------------------------------
    # A third ranked list, fused by the same RRF, seeded from what the first two
    # already agree on. Deliberately AFTER the first fusion and not before: the
    # graph is an amplifier of a good result, not a way of finding one, and
    # seeding it from unranked candidates would drag the whole neighbourhood of
    # every weak match into the answer.
    if settings.graph_boost and out:
        seeds = [h.chunk_id for h in out[:settings.graph_seeds]]
        for i, r in enumerate(graph_neighbours(seeds, collection_id, wjson,
                                               settings.graph_limit)):
            # ONLY chunks the other two halves missed.
            #
            # Written first as a setdefault, which also boosted chunks dense or
            # sparse had already ranked — and measured, that cost 11 MRR points
            # across the golden set while adding no recall at all. It was
            # re-ranking good results on "shares an entity", which is far
            # weaker evidence than the direct match that found them.
            #
            # The graph's job is reach, not judgement: bring in the passage the
            # other two could not see, and leave their ordering alone.
            if r["chunk_id"] in merged:
                continue
            h = _hit(r)
            h.score = settings.graph_weight / (K + i + 1)
            h.graph_rank = i + 1
            h.why.append(f"graph #{i + 1} · {r['shared']} shared")
            merged[r["chunk_id"]] = h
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


def answerability(hits: list[Hit]) -> dict:
    """
    How much the corpus looks like it actually answers the question.

    The most serious gap this service had: asked about concrete against a corpus
    containing none, it returned a contract clause and nothing anywhere said
    the result was weak. For a compliance tool that is worse than silence.

    Measured across the golden set, the signal is NOT how similar the best match
    is — answerable and unanswerable questions overlap badly on that (worst real
    answer 0.389, best non-answer 0.456). It is the MARGIN: the spread between
    the best and worst passage in the list. When the corpus holds an answer, one
    passage separates from the pack. When it does not, everything is uniformly
    mediocre, because every hit is just the nearest neighbour of nothing in
    particular.

    Deliberately advisory and never a gate. The measured trade at the default
    threshold is 6 of 9 unanswerable questions flagged, at a cost of 2 false
    warnings in 37 real answers — good enough to show a caveat, nowhere near
    good enough to refuse to answer. Suppressing 2 correct answers to catch 6
    bad ones is not a trade anyone asked for.

    Fitted on 46 cases over twelve documents. Re-fit it on real documents before
    trusting the number; the shape should hold, the constant will not.
    """
    sims = [h.similarity for h in hits if h.similarity is not None]
    if len(sims) < 2:
        return {"confidence": None, "weak": False,
                "why": "not enough hits to judge"}

    margin = sims[0] - sims[-1]
    mean3 = sum(sims[:3]) / len(sims[:3])
    score = round(0.9 * margin + 0.1 * mean3, 4)
    weak = score < settings.answerable_min
    return {
        "confidence": score,
        "weak": weak,
        "margin": round(margin, 4),
        "topSimilarity": round(sims[0], 4),
        "why": ("nothing here stands out from the rest — the corpus may not "
                "answer this" if weak else "one passage separates clearly from "
                "the others"),
    }


def graph_neighbours(chunk_ids: list[str], collection_id: str | None,
                     where_json: str, limit: int) -> list[dict]:
    """
    Chunks that share an entity with the ones retrieval already found.

    This is the hop the graph was built for and never took. `expand()` walks
    chunks → entities and returns them for DISPLAY; the hits themselves were
    never touched, so a graph that cost a model call per chunk to build did
    nothing for retrieval. The module docstring claimed otherwise.

    The step it was missing is the last one: entities → the OTHER chunks that
    assert relations about them. That is what answers "which variation order
    relates to the cladding change that caused the delay" — no single passage
    contains both halves, and neither vector nor keyword search can bridge them
    because the two documents share almost no wording.

    Ranked by how many entities a chunk shares with the seed, because one
    shared entity is a coincidence and three is a subject. The metadata filter
    is applied here too — a superseded document must not re-enter through the
    graph after being filtered out of both other halves.
    """
    if not chunk_ids:
        return []
    return db.q(
        """
        WITH seed AS (
          SELECT DISTINCT e.id
            FROM rag.relation r
            JOIN rag.entity e ON e.id IN (r.src, r.dst)
           WHERE r.chunk_id = ANY(%(ids)s::uuid[])
        ),
        neigh AS (
          SELECT r.chunk_id, count(DISTINCT e.id) AS shared
            FROM rag.relation r
            JOIN rag.entity e ON e.id IN (r.src, r.dst)
           WHERE e.id IN (SELECT id FROM seed)
             AND r.chunk_id IS NOT NULL
             AND NOT (r.chunk_id = ANY(%(ids)s::uuid[]))
           GROUP BY r.chunk_id
        )
        SELECT c.id::text AS chunk_id, c.document_id::text AS document_id, c.text,
               c.lang, c.page, c.heading_path, d.source, d.title, d.meta,
               n.shared
          FROM neigh n
          JOIN rag.chunk c    ON c.id = n.chunk_id
          JOIN rag.document d ON d.id = c.document_id
         WHERE (%(coll)s::uuid IS NULL OR c.collection_id = %(coll)s::uuid)
           AND d.meta @> %(where)s::jsonb
         ORDER BY n.shared DESC, c.ord
         LIMIT %(lim)s
        """,
        {"ids": chunk_ids, "coll": collection_id, "where": where_json, "lim": limit},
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

    # Which documents each entity actually came out of.
    #
    # Without this the graph is a picture of names with no way back to the
    # paper. "Al-Yamama Steel appears here" is interesting; "Al-Yamama Steel
    # appears here, asserted by clause 12.1 of the subcontract" is checkable,
    # and a graph you cannot check is decoration.
    #
    # Resolved through rag.relation.chunk_id — the chunk that asserted the
    # relation — which is exactly why that column exists.
    provenance = db.q(
        """
        SELECT e.id::text AS entity_id,
               d.id::text AS document_id, d.title, d.source, d.meta,
               count(DISTINCT r.chunk_id) AS asserts
          FROM rag.relation r
          JOIN rag.entity   e ON e.id IN (r.src, r.dst)
          JOIN rag.chunk    c ON c.id = r.chunk_id
          JOIN rag.document d ON d.id = c.document_id
         WHERE e.id = ANY(%(ids)s::uuid[])
         GROUP BY e.id, d.id
         ORDER BY count(DISTINCT r.chunk_id) DESC
        """,
        {"ids": ids},
    )
    by_entity: dict[str, list[dict]] = {}
    for r in provenance:
        by_entity.setdefault(r["entity_id"], []).append({
            "documentId": r["document_id"], "title": r["title"],
            "source": r["source"], "meta": r["meta"] or {},
            "asserts": r["asserts"],
        })
    for n in nodes:
        n["docs"] = by_entity.get(n["id"], [])

    return {"nodes": nodes, "edges": edges}
