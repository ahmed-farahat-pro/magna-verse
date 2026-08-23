"""
The ingest worker.

Everything slow happens here, off the request path entirely. Parsing a PDF and
embedding its chunks takes seconds to tens of seconds; if that ran inside the
upload request the upload would hang, and if it ran inside the desktop's action
tap the whole desktop would stutter on every save.

So: enqueue returns immediately, this drains the queue behind it, and the change
feed tells the UI when something lands.
"""

from __future__ import annotations

import asyncio
import json
import time
from datetime import date
from pathlib import Path

from . import db, extract, parse
from .chunk import chunk as split
from .config import settings
from .embed import detect_lang, embed

#: Subscribers to the change feed — the SSE endpoint parks a queue here and the
#: worker pushes deltas as they commit. This is what animates new nodes into the
#: graph while you work, instead of after a refresh.
_subs: set[asyncio.Queue] = set()


def subscribe() -> asyncio.Queue:
    q: asyncio.Queue = asyncio.Queue(maxsize=64)
    _subs.add(q)
    return q


def unsubscribe(q: asyncio.Queue) -> None:
    _subs.discard(q)


def publish(event: dict) -> None:
    for q in list(_subs):
        try:
            q.put_nowait(event)
        except asyncio.QueueFull:
            # A browser tab that stopped reading must not block ingestion. Drop
            # its backlog rather than stalling the worker on a dead listener.
            _subs.discard(q)


def enqueue_ingest(collection_id: str, source: str, *, kind: str = "file",
                   reindex: bool = False, meta: dict | None = None) -> dict:
    """
    Queue one document, debounced.

    A file saved twenty times must be embedded once, when the editing stops —
    not twenty times. The partial unique index on rag.job makes that correct
    under concurrency: a second enqueue for the same source pushes `run_after`
    forward instead of creating a second job.
    """
    row = db.q1(
        """
        INSERT INTO rag.job (kind, collection_id, payload, run_after)
        VALUES ('ingest', %(c)s::uuid, %(p)s::jsonb,
                now() + (%(d)s || ' seconds')::interval)
        ON CONFLICT ((payload->>'source')) WHERE state IN ('queued','running') AND kind='ingest'
        DO UPDATE SET run_after = now() + (%(d)s || ' seconds')::interval,
                      updated_at = now()
        RETURNING id, state, run_after
        """,
        {"c": collection_id,
         "p": json.dumps({"source": source, "kind": kind, "reindex": reindex,
                          "meta": meta or {}}),
         "d": settings.debounce_seconds},
    )
    return {"job": row["id"], "state": row["state"], "runs_at": row["run_after"].isoformat()}


def queue_depth() -> dict:
    r = db.q1(
        """SELECT count(*) FILTER (WHERE state='queued')  AS queued,
                  count(*) FILTER (WHERE state='running') AS running,
                  count(*) FILTER (WHERE state='failed')  AS failed
             FROM rag.job"""
    )
    return {"queued": r["queued"], "running": r["running"], "failed": r["failed"]}


def _claim() -> dict | None:
    """
    Take one job.

    `FOR UPDATE SKIP LOCKED` so two workers never take the same row — the shape
    that lets this scale to more than one process without a distributed lock.
    """
    return db.q1(
        """
        UPDATE rag.job SET state='running', attempts = attempts + 1, updated_at = now()
         WHERE id = (SELECT id FROM rag.job
                      WHERE state='queued' AND run_after <= now()
                      ORDER BY run_after
                      FOR UPDATE SKIP LOCKED LIMIT 1)
        RETURNING id, kind, collection_id::text, payload, attempts
        """
    )


async def _ingest(job: dict) -> dict:
    src = job["payload"]["source"]
    coll = job["collection_id"]
    path = Path(src)
    if not path.exists() or not path.is_file():
        raise FileNotFoundError(f"{src} is not a file")

    digest = parse.file_hash(path)

    # Idempotency. Re-ingesting unchanged content is pure cost — the embeddings
    # would be identical and the old rows would have to be deleted to make room
    # for them.
    #
    # `reindex` is the escape hatch, and it exists because the hash covers the
    # FILE and not the pipeline. When the chunker was fixed, every document
    # already indexed kept its bad chunks forever: the bytes had not changed, so
    # nothing re-ran, and the only way back was to delete and re-add each one.
    # A pipeline change is exactly when re-embedding is worth paying for.
    prior = db.q1(
        """SELECT id::text, content_hash, status FROM rag.document
            WHERE collection_id = %(c)s::uuid AND source = %(s)s""",
        {"c": coll, "s": src},
    )
    if (prior and prior["content_hash"] == digest and prior["status"] == "ready"
            and not job["payload"].get("reindex")):
        return {"document": prior["id"], "skipped": "unchanged"}

    got = parse.parse(path)
    if not got.text.strip():
        raise RuntimeError(got.note or f"nothing could be read from {path.name}")

    doc = db.q1(
        """
        INSERT INTO rag.document (collection_id, source, source_kind, title,
                                  content_hash, bytes, lang, status, ingested_at, meta)
        VALUES (%(c)s::uuid, %(s)s, %(k)s, %(t)s, %(h)s, %(b)s, %(l)s, 'embedding',
                now(), %(m)s::jsonb)
        ON CONFLICT (collection_id, source) DO UPDATE
          SET content_hash = EXCLUDED.content_hash, title = EXCLUDED.title,
              bytes = EXCLUDED.bytes, lang = EXCLUDED.lang, meta = EXCLUDED.meta,
              status = 'embedding', error = NULL, updated_at = now()
        RETURNING id::text
        """,
        {"c": coll, "s": src, "k": job["payload"].get("kind", "file"),
         "t": path.name, "h": digest, "b": path.stat().st_size,
         "l": detect_lang(got.text[:4000]),
         # The document's own front matter, overridden by anything the caller
         # passed to /ingest. The caller is the more specific instruction: a
         # bulk import that knows these are all superseded should win over a
         # file that forgot to say so.
         "m": json.dumps({**(got.meta or {}), **(job["payload"].get("meta") or {})})},
    )
    doc_id = doc["id"]

    # Replace, never append. Without this a re-ingest leaves the old chunks
    # beside the new ones and retrieval returns both versions of every passage.
    db.x("DELETE FROM rag.chunk WHERE document_id = %(d)s::uuid", {"d": doc_id})

    pieces = split(got.text)
    if not pieces:
        raise RuntimeError("parsed, but produced no chunks")

    # What gets INDEXED is the breadcrumb plus the passage; what gets STORED
    # and cited is the passage alone.
    #
    # Found by evaluation. "RFI-2026-207" appears only in the document title,
    # and heading_path was never indexed — not in either tsvector, not in the
    # embedding. The identifier was findable purely by accident, because the
    # title happened to become a contentless chunk of its own. Dropping those
    # junk chunks took lexical retrieval from 100% to 57% and exposed the real
    # gap: every document title and clause heading was invisible to search.
    #
    # Prepending the breadcrumb also gives a short clause the context it needs
    # to embed sensibly — "Rejected. The spacing shall remain at 450 mm" means
    # much more under "RFI Response RFI-2026-207 › 7.2 Response".
    def indexed(p) -> str:
        return f"{p.heading_path}\n{p.text}" if p.heading_path else p.text

    vectors = await embed([indexed(p) for p in pieces])

    with db.conn() as c, c.cursor() as k:
        for p, v in zip(pieces, vectors):
            lang = detect_lang(p.text)
            k.execute(
                """
                INSERT INTO rag.chunk (document_id, collection_id, ord, text, lang,
                                       page, heading_path, embedding, fts_en, fts_ar)
                VALUES (%(d)s::uuid, %(c)s::uuid, %(o)s, %(t)s, %(l)s, %(p)s, %(h)s,
                        %(v)s::vector,
                        -- %(idx)s, not %(t)s: the breadcrumb has to be lexically
                        -- searchable too, or a document reference that appears
                        -- only in the title cannot be found at all.
                        to_tsvector('english', %(idx)s),
                        to_tsvector('arabic',  %(idx)s))
                ON CONFLICT (document_id, ord) DO UPDATE
                  SET text = EXCLUDED.text, embedding = EXCLUDED.embedding,
                      fts_en = EXCLUDED.fts_en, fts_ar = EXCLUDED.fts_ar,
                      -- These three were missing, and the omission was the same
                      -- shape of bug as the heading regex: a re-ingest that
                      -- reached this branch would refresh the text and keep the
                      -- OLD breadcrumb, so a chunk would cite a section it no
                      -- longer belongs to. Everything derived from the text has
                      -- to move with it.
                      heading_path = EXCLUDED.heading_path,
                      lang = EXCLUDED.lang, page = EXCLUDED.page
                """,
                {"d": doc_id, "c": coll, "o": p.ord, "t": p.text, "l": lang,
                 "p": p.page, "h": p.heading_path, "v": db.vec(v),
                 "idx": indexed(p)},
            )
        c.commit()

    publish({"type": "document", "documentId": doc_id, "source": src,
             "title": path.name, "chunks": len(pieces)})

    # ---- the graph layer, if this collection wants it ---------------------
    graph_stats = {"entities": 0, "relations": 0, "merged": 0}
    wants = db.q1("SELECT extract_graph FROM rag.collection WHERE id = %(c)s::uuid", {"c": coll})
    if wants and wants["extract_graph"]:
        rows = db.q(
            """SELECT id::text, text FROM rag.chunk
                WHERE document_id = %(d)s::uuid ORDER BY ord LIMIT 40""",
            {"d": doc_id},
        )
        for r in rows:
            found = await extract.extract(r["text"])
            if not found["entities"]:
                continue
            got_stats = await extract.upsert_graph(coll, r["id"], found)
            for key in graph_stats:
                graph_stats[key] += got_stats[key]
            if got_stats["entities"] or got_stats["relations"]:
                publish({"type": "graph", "documentId": doc_id, **got_stats})

    db.x("UPDATE rag.document SET status='ready', updated_at=now() WHERE id=%(d)s::uuid",
         {"d": doc_id})
    publish({"type": "ready", "documentId": doc_id, "source": src})
    return {"document": doc_id, "chunks": len(pieces), "engine": got.engine, **graph_stats}


async def _summarise(job: dict) -> dict:
    """
    One paragraph per day, embedded.

    The action log is not embedded — "what did I do Tuesday" is a WHERE clause,
    and embedding thousands of near-identical rows would waste GPU and dilute
    retrieval with noise. This is the one vector per day that answers "what was
    I working on when this changed".
    """
    day = job["payload"].get("day") or date.today().isoformat()
    rows = db.q(
        """SELECT app_id, verb, target, summary FROM rag.action
            WHERE at::date = %(d)s::date ORDER BY at LIMIT 500""",
        {"d": day},
    )
    if not rows:
        return {"skipped": "no actions"}

    by_app: dict[str, list[str]] = {}
    for r in rows:
        by_app.setdefault(r["app_id"] or "desktop", []).append(
            r["summary"] or f"{r['verb']} {r['target']}"
        )
    text = f"On {day}: " + "; ".join(
        f"in {app}, {len(v)} action(s) — " + "; ".join(v[:6])
        for app, v in sorted(by_app.items(), key=lambda kv: -len(kv[1]))
    )
    vec = (await embed([text]))[0]
    db.x(
        """INSERT INTO rag.summary (collection_id, day, text, embedding, actions)
           VALUES (NULL, %(d)s::date, %(t)s, %(v)s::vector, %(n)s)
           ON CONFLICT (collection_id, day) DO UPDATE
             SET text = EXCLUDED.text, embedding = EXCLUDED.embedding,
                 actions = EXCLUDED.actions""",
        {"d": day, "t": text, "v": db.vec(vec), "n": len(rows)},
    )
    return {"day": day, "actions": len(rows)}


async def run_one() -> dict | None:
    """
    Claim one job and finish it. Returns None when the queue is empty.

    Split out of `run_forever` so the same work can be driven two ways: by the
    loop below when a process stays up, and by a scheduled request when it does
    not. Serverless functions are killed when the response is sent, so an
    infinite loop there runs for exactly as long as the first request and then
    stops — silently, with the queue still full.

    One job per call rather than a batch: a caller with a time limit can decide
    for itself how many to run, and a batch that exceeds the limit loses the
    work at the end of it rather than the start.
    """
    try:
        job = _claim()
    except Exception:
        return None
    if not job:
        return None

    started = time.time()
    try:
        out = await (_ingest(job) if job["kind"] == "ingest" else _summarise(job))
        db.x("UPDATE rag.job SET state='done', updated_at=now() WHERE id=%(i)s",
             {"i": job["id"]})
        ms = int((time.time() - started) * 1000)
        publish({"type": "job", "state": "done", "kind": job["kind"], "ms": ms, **out})
        return {"id": job["id"], "kind": job["kind"], "state": "done", "ms": ms, **out}
    except Exception as e:  # noqa: BLE001
        msg = f"{type(e).__name__}: {e}"[:800]
        final = job["attempts"] >= 3
        db.x(
            """UPDATE rag.job
                  SET state = %(s)s, error = %(e)s,
                      run_after = now() + interval '30 seconds', updated_at = now()
                WHERE id = %(i)s""",
            {"s": "failed" if final else "queued", "e": msg, "i": job["id"]},
        )
        src = (job.get("payload") or {}).get("source")
        if src:
            db.x("""UPDATE rag.document SET status='failed', error=%(e)s
                     WHERE source=%(s)s""", {"e": msg, "s": src})
        publish({"type": "job", "state": "failed", "error": msg, "final": final})
        return {"id": job["id"], "kind": job["kind"], "state": "failed", "error": msg}


async def drain(max_jobs: int = 5, deadline: float | None = None) -> list[dict]:
    """
    Work the queue until it is empty, the count is reached, or time runs out.

    `deadline` matters more than `max_jobs` on a platform that kills the
    function mid-flight: a job cut off halfway leaves its row in `running` and
    nothing claims it again until the stale-job sweep. Stopping early on
    purpose is how that is avoided.
    """
    done: list[dict] = []
    for _ in range(max(1, max_jobs)):
        if deadline is not None and time.time() >= deadline:
            break
        r = await run_one()
        if r is None:
            break
        done.append(r)
    return done


async def run_forever(poll: float = 1.5) -> None:
    while True:
        try:
            job = _claim()
        except Exception:
            await asyncio.sleep(poll * 3)
            continue

        if not job:
            await asyncio.sleep(poll)
            continue

        started = time.time()
        try:
            out = await (_ingest(job) if job["kind"] == "ingest" else _summarise(job))
            db.x("UPDATE rag.job SET state='done', updated_at=now() WHERE id=%(i)s",
                 {"i": job["id"]})
            publish({"type": "job", "state": "done", "kind": job["kind"],
                     "ms": int((time.time() - started) * 1000), **out})
        except Exception as e:  # noqa: BLE001
            msg = f"{type(e).__name__}: {e}"[:800]
            # Three attempts, then stop. A document that cannot be parsed will
            # never parse, and retrying it forever starves everything behind it.
            final = job["attempts"] >= 3
            db.x(
                """UPDATE rag.job
                      SET state = %(s)s, error = %(e)s,
                          run_after = now() + interval '30 seconds', updated_at = now()
                    WHERE id = %(i)s""",
                {"s": "failed" if final else "queued", "e": msg, "i": job["id"]},
            )
            src = (job.get("payload") or {}).get("source")
            if src:
                db.x("""UPDATE rag.document SET status='failed', error=%(e)s
                         WHERE source=%(s)s""", {"e": msg, "s": src})
            publish({"type": "job", "state": "failed", "error": msg, "final": final})
