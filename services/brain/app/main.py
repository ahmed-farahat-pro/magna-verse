"""
The brain service.

Loopback only, exactly like dsh. The desktop plugin is the only caller; this is
not a second port anyone opens, and nothing here authenticates because nothing
here is reachable from outside the machine.

Every route is thin. The interesting code is in retrieve.py, worker.py and
extract.py — this file is the contract, and the contract is what the plugin
depends on.
"""

from __future__ import annotations

import asyncio
import hmac
import json
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import company, db, embed, live, parse, retrieve, worker
from .config import settings

_worker_task: asyncio.Task | None = None
_scan_task: asyncio.Task | None = None


async def _company_scanner() -> None:
    """
    Walk the Company Knowledge folder on a timer.

    A watcher would be tighter, but a poll is what survives the cases that
    actually happen here — a network share, a synced folder, a file copied in
    while the service was stopped. None of those emit an inotify event you can
    rely on.
    """
    while True:
        try:
            company.scan()
        except Exception as e:  # noqa: BLE001
            print(f"[brain] company scan failed: {e}", flush=True)
        await asyncio.sleep(max(10, settings.company_scan_seconds))


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.open_pool()
    db.migrate()
    _ensure_default_collection()
    company.ensure_collection()
    company.folder()          # created with its README on first start
    global _worker_task
    # Only when a process stays up. See settings.background_workers.
    if settings.background_workers:
        _worker_task = asyncio.create_task(worker.run_forever())
        global _scan_task
        _scan_task = asyncio.create_task(_company_scanner())
    else:
        print("[brain] background workers off — drive the queue with "
              "POST /worker/tick", flush=True)
    try:
        yield
    finally:
        if _worker_task:
            _worker_task.cancel()
        if _scan_task:
            _scan_task.cancel()
        db.close_pool()


app = FastAPI(title="Magna Brain", version="0.1.0", lifespan=lifespan)


def _ensure_default_collection() -> None:
    db.x(
        """INSERT INTO rag.collection (name, residency, embed_model, dims)
           VALUES ('workspace', 'private', %(m)s, %(d)s)
           ON CONFLICT (name) DO NOTHING""",
        {"m": settings.embed_model, "d": settings.embed_dims},
    )


def _collection(name_or_id: str | None) -> dict:
    if not name_or_id:
        row = db.q1("SELECT * FROM rag.collection WHERE name='workspace'")
    elif "-" in name_or_id and len(name_or_id) >= 32:
        row = db.q1("SELECT * FROM rag.collection WHERE id=%(i)s::uuid", {"i": name_or_id})
    else:
        row = db.q1("SELECT * FROM rag.collection WHERE name=%(n)s", {"n": name_or_id})
    if not row:
        raise HTTPException(404, f"no such collection: {name_or_id}")
    return row


# ── health ──────────────────────────────────────────────────────────────────
@app.get("/health")
async def health():
    """
    What is actually working. Reported in enough detail to act on: "not ready"
    and "ready but the embedding model is missing" need opposite responses, and
    a single boolean cannot say which.
    """
    e = await embed.available()
    counts = db.q1(
        """SELECT (SELECT count(*) FROM rag.document) AS documents,
                  (SELECT count(*) FROM rag.chunk)    AS chunks,
                  (SELECT count(*) FROM rag.entity)   AS entities,
                  (SELECT count(*) FROM rag.relation) AS relations,
                  (SELECT count(*) FROM rag.action)   AS actions"""
    )
    return {
        "ok": bool(e["ok"]),
        "embedding": e,
        "parsers": parse.engines(),
        "counts": counts,
        "queue": worker.queue_depth(),
        # Whether saving a file indexes it. Reported because it is the one
        # behaviour here that acts without being asked, and "why is my file not
        # in the index" and "why is it indexing my files" are both answered by
        # this line.
        "autoIngest": {
            "on": settings.auto_ingest,
            "debounceSeconds": settings.debounce_seconds,
        },
        "collections": db.q("SELECT id::text, name, residency, embed_model, dims, extract_graph "
                            "FROM rag.collection ORDER BY name"),
    }


# ── collections ─────────────────────────────────────────────────────────────
class CollectionIn(BaseModel):
    name: str
    residency: str = "private"
    #: Off by default here, unlike the schema default. A caller creating a
    #: collection explicitly is usually building a corpus to search, and entity
    #: extraction is the slowest ingest stage by a wide margin — opting in is
    #: cheaper than discovering the cost after indexing a thousand files.
    extract_graph: bool = False


@app.post("/collections")
async def create_collection(body: CollectionIn):
    """
    Create a named collection.

    Until now `workspace` was created implicitly at startup and there was no way
    to make a second one, which made it impossible to hold a fixed evaluation
    corpus apart from live data. Those must not share an index: a golden set
    scored against a collection that grows while you work is measuring the
    corpus, not the retrieval.

    The embedding model is taken from settings and then belongs to this
    collection permanently. It is not a parameter because a caller who picked
    the wrong one would get a collection whose vectors are silently
    incomparable with everything else, and no error anywhere.
    """
    if not body.name.strip():
        raise HTTPException(400, "a collection needs a name")
    if body.residency not in ("private", "public"):
        raise HTTPException(400, "residency must be 'private' or 'public'")
    existing = db.q1("SELECT id::text, name FROM rag.collection WHERE name=%(n)s",
                     {"n": body.name})
    if existing:
        return {**existing, "created": False}
    row = db.q1(
        """INSERT INTO rag.collection (name, residency, embed_model, dims, extract_graph)
           VALUES (%(n)s, %(r)s, %(m)s, %(d)s, %(g)s)
           RETURNING id::text, name, residency, embed_model, dims, extract_graph""",
        {"n": body.name, "r": body.residency, "m": settings.embed_model,
         "d": settings.embed_dims, "g": body.extract_graph},
    )
    return {**row, "created": True}


# ── the queue, driven from outside ──────────────────────────────────────────
@app.post("/worker/tick")
async def worker_tick(request: Request, jobs: int = 5, scan: bool = True):
    """
    Do a slice of the background work and return.

    The serverless counterpart to the loops in `lifespan`. A scheduler calls
    this; it claims up to `jobs` jobs, walks the Company Knowledge folder if
    asked, and stops well before the platform's own timeout — a job killed
    mid-flight leaves its row in `running` and nothing claims it again.

    Authorised by a shared secret rather than left open: this route embeds
    documents and writes to the index, so an unauthenticated caller could both
    run up a model bill and change what the system answers.
    """
    want = settings.worker_token
    if not want:
        raise HTTPException(503, "BRAIN_WORKER_TOKEN is not set; /worker/tick is disabled")
    got = (request.headers.get("authorization") or "").removeprefix("Bearer ").strip()
    # compare_digest, not ==: a plain comparison returns as soon as two bytes
    # differ, and how long it took says how much of a guess was right.
    if not hmac.compare_digest(got, want):
        raise HTTPException(401, "bad worker token")

    # Stop with room to spare. Vercel kills at maxDuration and gives no warning.
    deadline = time.time() + max(5.0, settings.worker_tick_budget)
    scanned = company.scan() if scan else None
    done = await worker.drain(max_jobs=jobs, deadline=deadline)
    return {
        "ran": len(done), "jobs": done,
        "scanned": scanned, "queue": worker.queue_depth(),
        "stoppedEarly": time.time() >= deadline,
    }


# ── company knowledge ───────────────────────────────────────────────────────
@app.get("/company")
async def company_status():
    """The folder, what is in it, and what is actually indexed from it."""
    return company.status()


@app.post("/company/sync")
async def company_sync():
    """
    Walk it now rather than waiting for the timer.

    Idempotent — a document whose bytes have not changed is skipped without
    embedding — so this is safe to press repeatedly, which people will.
    """
    return {**company.scan(), **company.status()}


# ── ingest ──────────────────────────────────────────────────────────────────
class IngestIn(BaseModel):
    source: str
    collection: str | None = None
    kind: str = "file"
    #: Applied to every document ingested by this call, and merged OVER any the
    #: documents declare in their own front matter.
    meta: dict | None = None
    #: Re-embed even when the bytes are unchanged. For pipeline changes — a
    #: fixed chunker, a new embedding model — where the file is identical but
    #: what we derive from it is not.
    reindex: bool = False


@app.post("/ingest")
async def ingest(body: IngestIn):
    coll = _collection(body.collection)
    p = Path(body.source)
    if not p.exists():
        raise HTTPException(400, f"{body.source} does not exist")
    if p.is_dir():
        # A folder enqueues its files individually so one unreadable document
        # cannot fail the rest, and progress is visible per file.
        queued = []
        for f in sorted(p.rglob("*")):
            if f.is_file() and not any(part.startswith(".") for part in f.parts):
                queued.append(worker.enqueue_ingest(coll["id"], str(f), kind=body.kind,
                                                    reindex=body.reindex, meta=body.meta))
        return {"queued": len(queued), "collection": coll["name"]}
    return {"queued": 1, "collection": coll["name"],
            **worker.enqueue_ingest(coll["id"], str(p), kind=body.kind,
                                    reindex=body.reindex, meta=body.meta)}


# ── query ───────────────────────────────────────────────────────────────────
class QueryIn(BaseModel):
    q: str
    collection: str | None = None
    k: int | None = None
    hops: int = Field(default=1, ge=0, le=3)
    graph: bool = True
    rerank: bool | None = None
    #: How many each half of the hybrid search returns BEFORE fusion. Exposed
    #: because it is the main lever on the recall/latency trade, and because an
    #: evaluation that cannot vary it cannot show what it buys.
    candidates: int | None = Field(default=None, ge=1, le=500)
    #: Restrict to documents whose metadata contains these keys and values —
    #: `{"status": "current"}`, `{"project": "C2"}`. jsonb containment, so a
    #: document with extra keys still matches.
    where: dict | None = None


@app.post("/query")
async def query(body: QueryIn):
    """
    Hybrid retrieval, then bounded graph expansion.

    The return shape carries provenance on every hit — chunk id, document,
    source, page, heading — because a retrieval API that CAN return an uncited
    passage eventually will, and then an answer built on it cannot be checked.
    """
    coll = _collection(body.collection)
    hits = await retrieve.search(body.q, collection_id=coll["id"], k=body.k,
                                 candidates=body.candidates, rerank_on=body.rerank,
                                 where=body.where)
    out = {
        "query": body.q,
        "collection": coll["name"],
        "hits": [
            {
                "chunkId": h.chunk_id, "documentId": h.document_id,
                "text": h.text, "lang": h.lang,
                "source": h.source, "title": h.title, "meta": h.meta,
                "page": h.page, "heading": h.heading_path,
                "score": round(h.score, 6),
                # The fused score orders results; it does NOT say how good they
                # are. `similarity` is the actual cosine match and is what a
                # caller should threshold on to decide whether to answer at all.
                "similarity": h.similarity,
                "rerank": h.rerank if h.rerank >= 0 else None,
                "denseRank": h.dense_rank, "sparseRank": h.sparse_rank,
                "graphRank": h.graph_rank,
                # The trace the Reasoning tab replays: which half found this,
                # and at what position, before fusion reordered them.
                "why": h.why,
            }
            for h in hits
        ],
    }
    # Advisory, always present, never suppressing a result.
    out["answerable"] = retrieve.answerability(hits)

    if body.graph and hits:
        out["graph"] = retrieve.expand([h.chunk_id for h in hits], hops=body.hops)
    return out


# ── graph ───────────────────────────────────────────────────────────────────
@app.get("/graph")
async def graph(collection: str | None = None, node: str | None = None,
                hops: int = 2, limit: int = 400):
    coll = _collection(collection)
    if node:
        return retrieve.expand([], hops=hops) if False else _neighbourhood(coll["id"], node, hops, limit)
    nodes = db.q(
        """SELECT id::text, kind, label, note, mentions
             FROM rag.entity WHERE collection_id=%(c)s::uuid
            ORDER BY mentions DESC LIMIT %(n)s""",
        {"c": coll["id"], "n": limit},
    )
    ids = [n["id"] for n in nodes]
    edges = db.q(
        """SELECT src::text AS "from", dst::text AS "to", rel, confidence AS conf
             FROM rag.relation
            WHERE collection_id=%(c)s::uuid
              AND src = ANY(%(i)s::uuid[]) AND dst = ANY(%(i)s::uuid[])""",
        {"c": coll["id"], "i": ids},
    ) if ids else []

    # The same provenance `expand()` attaches. Added here too because the Graph
    # window loads THIS route, not /query — so without it, clicking a node in
    # the full graph showed no source files at all, while clicking the same node
    # inside an answer showed them. One of those was right and the split was
    # invisible from the code.
    if ids:
        prov = db.q(
            """SELECT e.id::text AS entity_id, d.id::text AS document_id,
                      d.title, d.source, d.meta,
                      count(DISTINCT r.chunk_id) AS asserts
                 FROM rag.relation r
                 JOIN rag.entity   e ON e.id IN (r.src, r.dst)
                 JOIN rag.chunk    c ON c.id = r.chunk_id
                 JOIN rag.document d ON d.id = c.document_id
                WHERE e.id = ANY(%(i)s::uuid[])
                GROUP BY e.id, d.id
                ORDER BY count(DISTINCT r.chunk_id) DESC""",
            {"i": ids},
        )
        by_entity: dict[str, list[dict]] = {}
        for r in prov:
            by_entity.setdefault(r["entity_id"], []).append({
                "documentId": r["document_id"], "title": r["title"],
                "source": r["source"], "meta": r["meta"] or {},
                "asserts": r["asserts"],
            })
        for n in nodes:
            n["docs"] = by_entity.get(n["id"], [])

    return {"nodes": nodes, "edges": edges, "collection": coll["name"]}


def _neighbourhood(coll: str, node: str, hops: int, limit: int) -> dict:
    ids = [node]
    for _ in range(max(1, hops)):
        more = db.q(
            """SELECT DISTINCT CASE WHEN src = ANY(%(i)s::uuid[]) THEN dst ELSE src END::text AS id
                 FROM rag.relation
                WHERE collection_id=%(c)s::uuid
                  AND (src = ANY(%(i)s::uuid[]) OR dst = ANY(%(i)s::uuid[]))
                LIMIT %(n)s""",
            {"i": ids, "c": coll, "n": limit},
        )
        ids = list({*ids, *[r["id"] for r in more]})
        if len(ids) >= limit:
            break
    nodes = db.q("""SELECT id::text, kind, label, note, mentions FROM rag.entity
                     WHERE id = ANY(%(i)s::uuid[])""", {"i": ids})
    edges = db.q("""SELECT src::text AS "from", dst::text AS "to", rel, confidence AS conf
                      FROM rag.relation
                     WHERE src = ANY(%(i)s::uuid[]) AND dst = ANY(%(i)s::uuid[])""",
                 {"i": ids})
    return {"nodes": nodes, "edges": edges, "root": node}


# ── documents ───────────────────────────────────────────────────────────────
@app.get("/documents")
async def documents(collection: str | None = None, limit: int = 200):
    coll = _collection(collection)
    return {"documents": db.q(
        """SELECT d.id::text, d.source, d.title, d.status, d.error, d.lang, d.bytes,
                  d.meta, d.ingested_at, count(c.id) AS chunks
             FROM rag.document d LEFT JOIN rag.chunk c ON c.document_id = d.id
            WHERE d.collection_id = %(c)s::uuid
            GROUP BY d.id ORDER BY d.updated_at DESC LIMIT %(n)s""",
        {"c": coll["id"], "n": limit},
    )}


class ForgetIn(BaseModel):
    documentId: str | None = None
    source: str | None = None


@app.post("/forget")
async def forget(body: ForgetIn):
    """
    Delete, properly.

    Chunks, vectors, and the relations those chunks asserted all go — the
    cascade on rag.chunk handles the relations, and the document row takes the
    chunks with it. A delete that leaves the embedding behind is a data breach
    with extra steps, so this is one statement, not a soft flag.
    """
    if not body.documentId and not body.source:
        raise HTTPException(400, "documentId or source is required")
    row = db.q1(
        "SELECT id::text FROM rag.document WHERE id = %(i)s::uuid OR source = %(s)s",
        {"i": body.documentId or "00000000-0000-0000-0000-000000000000",
         "s": body.source or ""},
    )
    if not row:
        raise HTTPException(404, "no such document")
    db.x("DELETE FROM rag.document WHERE id = %(i)s::uuid", {"i": row["id"]})
    # Entities left with no relations are orphans of the deleted document.
    orphans = db.x(
        """DELETE FROM rag.entity e
            WHERE NOT EXISTS (SELECT 1 FROM rag.relation r WHERE r.src=e.id OR r.dst=e.id)"""
    )
    worker.publish({"type": "forget", "documentId": row["id"]})
    return {"deleted": row["id"], "orphanEntitiesRemoved": orphans}


# ── the action tap ──────────────────────────────────────────────────────────
class ActionsIn(BaseModel):
    actions: list[dict]


@app.post("/actions")
async def actions(body: ActionsIn):
    """
    Batched from the plugin's os.watch subscription.

    Stored structured and NOT embedded: "what did I do on Tuesday" is a WHERE
    clause, and embedding thousands of near-identical rows would waste GPU and
    crowd real documents out of retrieval. One summary per day is embedded
    instead — see worker._summarise.

    This is also where the index becomes live. An action that WROTE a file
    queues that file, which is the producer the debounce was built for and
    never had: `enqueue_ingest` pushes `run_after` forward on every repeat, so
    a file saved twenty times is embedded once, when the editing stops.
    live.should_index decides what counts, and refuses far more than it
    accepts.
    """
    if not body.actions:
        return {"stored": 0, "queued": 0}
    batch = body.actions[:500]
    with db.conn() as c, c.cursor() as k:
        for a in batch:
            k.execute(
                """INSERT INTO rag.action (actor, app_id, verb, target, summary, session_id)
                   VALUES (%(a)s, %(p)s, %(v)s, %(t)s, %(s)s, %(x)s)""",
                {"a": a.get("actor"), "p": a.get("appId") or a.get("app_id"),
                 "v": a.get("verb"), "t": str(a.get("target"))[:400] if a.get("target") else None,
                 "s": a.get("summary"), "x": a.get("sessionId")},
            )
        c.commit()

    queued: list[str] = []
    if settings.auto_ingest:
        coll = _collection(None)
        for path in live.candidates(batch):
            # Existence is checked here and not only in the worker so a deleted
            # or moved file never becomes a failed document. An action is a
            # report of something that happened, not a promise the file is
            # still there.
            if Path(path).is_file():
                worker.enqueue_ingest(coll["id"], path, kind="action")
                queued.append(path)

    return {"stored": len(batch), "queued": len(queued), "sources": queued}


@app.post("/summarise")
async def summarise(day: str | None = None):
    db.x("""INSERT INTO rag.job (kind, payload) VALUES ('summarise', %(p)s::jsonb)""",
         {"p": json.dumps({"day": day})})
    return {"queued": True, "day": day}


# ── the change feed ─────────────────────────────────────────────────────────
@app.get("/events")
async def events():
    """
    Server-Sent Events. This is what makes the graph grow while you work rather
    than after a refresh — the worker publishes as each upsert commits, and the
    Brain window animates the new nodes in.
    """
    async def stream():
        q = worker.subscribe()
        try:
            yield "event: hello\ndata: {}\n\n"
            while True:
                try:
                    ev = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield f"data: {json.dumps(ev)}\n\n"
                except asyncio.TimeoutError:
                    # A comment frame. Without a keepalive, proxies and the
                    # browser quietly close an idle stream and the UI stops
                    # updating with no error anywhere.
                    yield ": keepalive\n\n"
        finally:
            worker.unsubscribe(q)

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache",
                                      "X-Accel-Buffering": "no"})


def main() -> None:
    import uvicorn
    uvicorn.run("app.main:app", host=settings.host, port=settings.port, log_level="info")


if __name__ == "__main__":
    main()
