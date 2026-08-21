"""``<mount>/__os/data/*`` — what the desktop's apps store, per workspace.

This is the surface Docs, Slides, Sheets, Notes and Tasks keep their work on. It
replaces the storage-domain approach for anything a PERSON owns: a file like
``~/.dsh/storages/magna_docs.json`` has no user in it, no workspace and no
policy, so two people on one deployment share one file and the same person on a
second machine has none of their work.

What stays machine-local: which project the Code app had open, a cache, a
scratch index. Those belong to the machine and should not follow a user around.
The test is simple — if losing it when you switch laptops is a bug, it belongs
here; if losing it is correct, it does not.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ..deps import StateDep, WorkspaceDep

router = APIRouter(prefix="/__os/data", tags=["app-data"])

#: A body larger than this is a mistake, not a document.
MAX_BODY = 4 * 1024 * 1024

#: Asked of the database rather than assumed. A permissions screen that guesses
#: is worse than none, so the list is fixed here rather than taken from an
#: argument: a caller-supplied name would be a path fragment going straight into
#: a URL, and this module has no business growing a query builder.
TABLES = (
    "profiles", "workspaces", "memberships",
    "user_settings", "workspace_settings", "user_state",
    "collections", "documents", "tasks",
)


class DocumentIn(BaseModel):
    app_id: str
    kind: str = "document"
    title: str = "Untitled"
    body: Any = None
    meta: dict[str, Any] | None = None


class TaskIn(BaseModel):
    title: str = ""
    detail: str = ""
    status: str = "open"
    priority: int = 3
    due_at: str | None = None
    source: str = "user"
    source_ref: str | None = None
    external_id: str | None = None
    external_url: str | None = None


@router.get("/documents")
async def list_documents(
    st: StateDep, caller: WorkspaceDep, app_id: str, kind: str | None = None, limit: int = 200
):
    """List an app's documents, newest first.

    Deliberately does NOT return ``body``. A list of fifty decks would be
    megabytes of slides to render fifty titles, and the browser only wants
    enough to draw a sidebar.
    """
    q = (
        f"documents?workspace_id=eq.{quote(caller.workspace_id or '')}"
        f"&app_id=eq.{quote(app_id)}&deleted_at=is.null"
        "&select=id,title,kind,meta,created_at,updated_at"
        f"&order=updated_at.desc&limit={min(max(limit, 1), 500)}"
    )
    if kind:
        q += f"&kind=eq.{quote(kind)}"
    return {"documents": await st.db.query("GET", q, caller)}  # type: ignore[union-attr]


@router.get("/documents/{doc_id}")
async def read_document(doc_id: str, st: StateDep, caller: WorkspaceDep):
    rows = await st.db.query(  # type: ignore[union-attr]
        "GET", f"documents?id=eq.{quote(doc_id)}&deleted_at=is.null&select=*", caller
    )
    doc = rows[0] if isinstance(rows, list) and rows else None
    # "Not found" and "not yours" are deliberately the same answer: RLS already
    # returns nothing for another workspace's row, and distinguishing them here
    # would turn the id into an existence oracle.
    if not doc:
        return JSONResponse(
            {"ok": False, "error": "That document does not exist, or is not yours."}, status_code=404
        )
    return {"ok": True, "document": doc}


@router.post("/documents")
async def create_document(body: DocumentIn, st: StateDep, caller: WorkspaceDep):
    payload = body.body if body.body is not None else {}
    if len(json.dumps(payload)) > MAX_BODY:
        return JSONResponse({"ok": False, "error": "That document is too large to store."}, status_code=413)
    made = await st.db.query(  # type: ignore[union-attr]
        "POST",
        "documents",
        caller,
        json_body={
            # workspace_id and created_by come from the SESSION. A caller able
            # to set either could file a document into someone else's workspace
            # — RLS would refuse the write, but refusing late is worse than not
            # offering the field.
            "workspace_id": caller.workspace_id,
            "created_by": caller.user_id,
            "app_id": body.app_id,
            "kind": body.kind or "document",
            "title": (body.title or "Untitled")[:300],
            "body": payload,
            "meta": body.meta or {},
        },
    )
    return {"ok": True, "document": made[0] if isinstance(made, list) else made}


@router.patch("/documents/{doc_id}")
async def update_document(doc_id: str, payload: dict, st: StateDep, caller: WorkspaceDep):
    patch: dict[str, Any] = {}
    if isinstance(payload.get("title"), str):
        patch["title"] = payload["title"][:300]
    if "body" in payload:
        if len(json.dumps(payload["body"])) > MAX_BODY:
            return JSONResponse({"ok": False, "error": "That document is too large to store."}, status_code=413)
        patch["body"] = payload["body"]
    if "meta" in payload:
        patch["meta"] = payload["meta"]
    if isinstance(payload.get("kind"), str):
        patch["kind"] = payload["kind"]
    if not patch:
        return {"ok": True, "document": None}
    # No updated_at here: a database trigger owns it. Six callers each
    # remembering to set it is six chances for a row to lie about when it
    # changed — and the list query sorts on exactly that column.
    back = await st.db.query(  # type: ignore[union-attr]
        "PATCH",
        f"documents?id=eq.{quote(doc_id)}&workspace_id=eq.{quote(caller.workspace_id or '')}",
        caller,
        json_body=patch,
    )
    return {"ok": True, "document": back[0] if isinstance(back, list) and back else None}


@router.delete("/documents/{doc_id}")
async def remove_document(doc_id: str, st: StateDep, caller: WorkspaceDep):
    """Soft delete, so Trash can actually restore."""
    await st.db.query(  # type: ignore[union-attr]
        "PATCH",
        f"documents?id=eq.{quote(doc_id)}&workspace_id=eq.{quote(caller.workspace_id or '')}",
        caller,
        json_body={"deleted_at": datetime.now(timezone.utc).isoformat()},
    )
    return {"ok": True, "deleted": doc_id}


@router.post("/documents/{doc_id}/restore")
async def restore_document(doc_id: str, st: StateDep, caller: WorkspaceDep):
    await st.db.query(  # type: ignore[union-attr]
        "PATCH",
        f"documents?id=eq.{quote(doc_id)}&workspace_id=eq.{quote(caller.workspace_id or '')}",
        caller,
        json_body={"deleted_at": None},
    )
    return {"ok": True, "restored": doc_id}


@router.get("/search")
async def search(st: StateDep, caller: WorkspaceDep, app_id: str, q: str, limit: int = 40):
    """Full-text search across an app's documents.

    ``websearch_to_tsquery`` (``wfts``) rather than ``plainto_tsquery``: it
    understands quoted phrases and ``-exclusions``, which is what people type
    without being told they can.
    """
    term = (q or "").strip()
    if not term:
        return {"hits": []}
    e = quote(term, safe="")
    hits = await st.db.query(  # type: ignore[union-attr]
        "GET",
        f"documents?workspace_id=eq.{quote(caller.workspace_id or '')}"
        f"&app_id=eq.{quote(app_id)}&deleted_at=is.null"
        f"&or=(title.wfts(simple).{e},body.wfts(simple).{e})"
        f"&select=id,title,kind,updated_at&limit={min(max(limit, 1), 100)}",
        caller,
    )
    return {"hits": hits}


# ---- tasks -----------------------------------------------------------------
# Their own table because these fields are the questions asked of them.


@router.get("/tasks")
async def list_tasks(
    st: StateDep,
    caller: WorkspaceDep,
    status: str | None = None,
    source: str | None = None,
    open_only: bool = False,
):
    q = (
        f"tasks?workspace_id=eq.{quote(caller.workspace_id or '')}&deleted_at=is.null"
        "&select=*&order=status.asc,due_at.asc.nullslast,priority.asc&limit=500"
    )
    if status:
        q += f"&status=eq.{quote(status)}"
    if source:
        q += f"&source=eq.{quote(source)}"
    if open_only:
        q += "&status=in.(open,doing,blocked)"
    return {"tasks": await st.db.query("GET", q, caller)}  # type: ignore[union-attr]


@router.post("/tasks")
async def add_task(body: TaskIn, st: StateDep, caller: WorkspaceDep):
    if not body.title.strip():
        return JSONResponse({"ok": False, "error": "A task needs a title."}, status_code=400)
    row: dict[str, Any] = {
        "workspace_id": caller.workspace_id,
        "created_by": caller.user_id,
        "title": body.title[:500],
        "detail": body.detail or "",
        "status": body.status or "open",
        "priority": body.priority if isinstance(body.priority, int) else 3,
        "due_at": body.due_at,
        "source": body.source or "user",
        "source_ref": body.source_ref,
        "external_id": body.external_id,
        "external_url": body.external_url,
    }
    if body.external_id:
        row["external_sync"] = datetime.now(timezone.utc).isoformat()
    made = await st.db.query("POST", "tasks", caller, json_body=row)  # type: ignore[union-attr]
    return {"ok": True, "task": made[0] if isinstance(made, list) else made}


@router.patch("/tasks/{task_id}")
async def update_task(task_id: str, payload: dict, st: StateDep, caller: WorkspaceDep):
    patch = {k: payload[k] for k in ("title", "detail", "status", "due_at", "external_url") if k in payload}
    if isinstance(payload.get("priority"), int):
        patch["priority"] = payload["priority"]
    if not patch:
        return {"ok": True, "task": None}
    back = await st.db.query(  # type: ignore[union-attr]
        "PATCH",
        f"tasks?id=eq.{quote(task_id)}&workspace_id=eq.{quote(caller.workspace_id or '')}",
        caller,
        json_body=patch,
    )
    return {"ok": True, "task": back[0] if isinstance(back, list) and back else None}


@router.post("/tasks/import")
async def upsert_external(payload: dict, st: StateDep, caller: WorkspaceDep):
    """Import or refresh a batch of external tasks (Jira).

    ``on_conflict`` against the partial unique index makes a re-import an UPDATE
    rather than a duplicate — the difference between syncing and doubling the
    list every time somebody presses the button.
    """
    items = payload.get("tasks") or []
    now = datetime.now(timezone.utc).isoformat()
    rows = [
        {
            "workspace_id": caller.workspace_id,
            "created_by": caller.user_id,
            "title": str(t.get("title") or "Untitled")[:500],
            "detail": str(t.get("detail") or ""),
            "status": t.get("status") or "open",
            "priority": t["priority"] if isinstance(t.get("priority"), int) else 3,
            "due_at": t.get("due_at"),
            "source": t.get("source") or "jira",
            "external_id": t["external_id"],
            "external_url": t.get("external_url"),
            "external_sync": now,
        }
        for t in items
        if t.get("external_id")
    ]
    if not rows:
        return {"upserted": 0}
    back = await st.db.query(  # type: ignore[union-attr]
        "POST",
        "tasks?on_conflict=workspace_id,external_id",
        caller,
        json_body=rows,
        prefer="resolution=merge-duplicates,return=representation",
    )
    return {"upserted": len(back) if isinstance(back, list) else 0}


# ---- what this account may actually do -------------------------------------


@router.get("/grants")
async def grants(st: StateDep, caller: WorkspaceDep):
    """Counts for the ACTIVE workspace, through three named tables."""
    workspaces = await st.db.query("GET", "workspaces?select=id,name&limit=50", caller)  # type: ignore[union-attr]
    counts: dict[str, int | None] = {}
    for table in ("documents", "tasks", "collections"):
        ok, _, rows = await st.db.count(  # type: ignore[union-attr]
            f"{table}?workspace_id=eq.{quote(caller.workspace_id or '')}&select=id", caller
        )
        counts[table] = rows if ok else None
    return {"workspaces": workspaces, "activeWorkspace": caller.workspace_id, "counts": counts}


@router.get("/access")
async def access(st: StateDep, caller: WorkspaceDep):
    """The same question one level lower: which tables answer at all, and how much.

    :func:`grants` counts the active workspace through three named tables. This
    asks every table in the schema — including the six no accessor here wraps —
    with no workspace filter at all, so what comes back is whatever row-level
    security itself decided this caller may see. The Database app shows the two
    side by side, and the gap between them is the wall made visible: 42
    documents in this workspace, 57 in total, and no query this process can
    write returns the fifty-eighth.

    A refusal stays a refusal. Turning a 403 into 0 renders as "allowed, and
    empty", the one mistake a permissions screen must not make — so the status
    comes back untouched.

    Note what this CANNOT tell you, and what the app must therefore say out
    loud: row-level security does not refuse a select, it filters one. A table
    reading 0 is either a table you may read that is empty, or one where every
    row belongs to somebody else — and from out here those are the same answer,
    deliberately.
    """
    tables = []
    for name in TABLES:
        ok, code, rows = await st.db.count(f"{name}?select=*", caller)  # type: ignore[union-attr]
        tables.append({"name": name, "ok": ok, "status": code, "rows": rows})

    # The membership row itself — the only honest way to answer "may I write"
    # without writing something. Filtered to the caller even though the policy
    # would return every member of every workspace they belong to: this is a
    # permissions screen about one account, and co-members are a different
    # question.
    memberships: list[dict[str, Any]] = []
    if caller.user_id:
        ok, _, body = await st.db.try_query(  # type: ignore[union-attr]
            "GET",
            f"memberships?user_id=eq.{quote(caller.user_id)}&select=workspace_id,role,created_at",
            caller,
        )
        memberships = body if ok and isinstance(body, list) else []

    # Soft-deleted documents in the active workspace. `grants` counts every row
    # including these; the list excludes them. Without this number the two
    # disagree by exactly the size of the Trash and the app has no way to say
    # why.
    ok, _, trashed = await st.db.count(  # type: ignore[union-attr]
        f"documents?workspace_id=eq.{quote(caller.workspace_id or '')}&deleted_at=not.is.null&select=id",
        caller,
    )
    return {"tables": tables, "memberships": memberships, "trashedDocuments": trashed if ok else None}
