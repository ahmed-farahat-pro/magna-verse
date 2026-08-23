"""
Company Knowledge — one folder, one collection, kept in step.

The desktop already had a "Company Knowledge" switch in Chat. It pointed at
nothing: everything indexed, which is a different thing entirely. Your own
scratch notes, a cloned repository and the signed subcontract are not equally
authoritative, and a switch that cannot tell them apart is not a switch.

So it names a real place. Drop a file in the folder and it becomes company
knowledge; take it out and it stops being. That is a rule a person can hold in
their head, which matters more here than any amount of tagging: the people who
will maintain this corpus are not going to run a command.

Two things keep it current, and they cover different cases:

  the action tap   files saved THROUGH the desktop, indexed within seconds
  the scan         files dropped in from Finder, a share, or a USB stick,
                   which the desktop never sees happen

Both funnel into the same queue, and ingestion is idempotent on content hash,
so a scan that finds nothing new costs one stat() per file and no embedding.
"""

from __future__ import annotations

import os
from pathlib import Path

from . import db, worker
from .config import settings
from .live import INDEXABLE, SKIP_PARTS

README = """# Company Knowledge

Anything in this folder is searchable from the desktop, and is what the
**Company Knowledge** switch in Chat actually means.

Put here what the company as a whole relies on — contracts, specifications,
approved procedures, standards, issued drawings and correspondence. Keep drafts
and personal notes out: everything here is treated as authoritative, and the
point of the folder is that being in it means something.

Subfolders are fine and are walked. Files are indexed within about a minute of
appearing.

## Marking a document superseded

Retrieval cannot tell two revisions of one specification apart — measured, they
sit 0.0001 apart in similarity, and the word SUPERSEDED in the title does not
move that. Say so in the file instead, at the very top:

    ---
    status: superseded
    superseded_by: SP-114 revision C
    ---

Then a search scoped to current documents will not return it. `status: current`
is assumed when nothing is declared.

Other fields are free-form and become filters: `doc_type`, `project`, `party`,
`discipline`.
"""


def folder() -> Path:
    """Where the corpus lives. Created, with its README, if absent."""
    p = Path(os.path.expanduser(settings.company_dir))
    try:
        p.mkdir(parents=True, exist_ok=True)
        readme = p / "README.md"
        if not readme.exists():
            readme.write_text(README)
    except OSError:
        # A path that cannot be created is reported by status(), not raised
        # here — the service must still start and serve everything else.
        pass
    return p


def ensure_collection() -> dict | None:
    """
    The `company` collection, created once.

    Graph extraction is ON here and off for collections created through the
    API. This is the corpus where "who approved the thing that superseded this"
    is a real question, and the one small enough and stable enough that paying a
    model call per chunk is worth it.
    """
    db.x(
        """INSERT INTO rag.collection (name, residency, embed_model, dims, extract_graph)
           VALUES ('company', 'private', %(m)s, %(d)s, true)
           ON CONFLICT (name) DO NOTHING""",
        {"m": settings.embed_model, "d": settings.embed_dims},
    )
    return db.q1("SELECT * FROM rag.collection WHERE name='company'")


def _wanted(p: Path, root: Path) -> bool:
    if not p.is_file():
        return False
    rel = p.relative_to(root).parts
    if any(part in SKIP_PARTS for part in rel):
        return False
    if any(part.startswith(".") for part in rel):
        return False
    # The README is instructions for a person, not company knowledge. Indexing
    # it means every search competes with a document explaining the search.
    if p.name == "README.md" and p.parent == root:
        return False
    return p.suffix.lower() in INDEXABLE


def scan() -> dict:
    """
    Walk the folder and queue anything indexable.

    Cheap to call often: `enqueue_ingest` debounces and the worker skips a
    document whose content hash is unchanged, so a scan over an unchanged
    corpus does no embedding at all.
    """
    root = folder()
    coll = ensure_collection()
    if not coll or not root.exists():
        return {"queued": 0, "seen": 0, "folder": str(root), "ok": False}

    seen = queued = 0
    for p in sorted(root.rglob("*")):
        if not _wanted(p, root):
            continue
        seen += 1
        worker.enqueue_ingest(coll["id"], str(p), kind="company")
        queued += 1
    return {"queued": queued, "seen": seen, "folder": str(root), "ok": True}


def status() -> dict:
    """What the folder holds and what is actually indexed from it."""
    root = folder()
    coll = db.q1("SELECT id::text, name FROM rag.collection WHERE name='company'")
    counts = db.q1(
        """SELECT count(*) FILTER (WHERE status='ready')  AS ready,
                  count(*) FILTER (WHERE status='failed') AS failed,
                  count(*) AS total
             FROM rag.document WHERE collection_id = %(c)s::uuid""",
        {"c": coll["id"]},
    ) if coll else {"ready": 0, "failed": 0, "total": 0}

    on_disk = 0
    unreadable: list[str] = []
    if root.exists():
        for p in sorted(root.rglob("*")):
            if not p.is_file() or any(x.startswith(".") for x in p.relative_to(root).parts):
                continue
            if p.name == "README.md" and p.parent == root:
                continue
            if p.suffix.lower() in INDEXABLE:
                on_disk += 1
            elif not any(x in SKIP_PARTS for x in p.relative_to(root).parts):
                unreadable.append(p.name)

    return {
        "folder": str(root),
        "exists": root.exists(),
        "collection": "company",
        "filesOnDisk": on_disk,
        "indexed": counts["ready"],
        "failed": counts["failed"],
        # Named rather than counted. "3 files could not be read" sends someone
        # hunting; naming them ends the hunt.
        "unsupported": unreadable[:20],
        "chunks": (db.q1("SELECT count(*) n FROM rag.chunk WHERE collection_id=%(c)s::uuid",
                         {"c": coll["id"]})["n"] if coll else 0),
    }
