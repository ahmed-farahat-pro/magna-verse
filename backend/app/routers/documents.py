"""``<mount>/__os/documents`` — the knowledge base, the CRUD half of the split.

The division of labour, written down where both sides can read it:

  THIS SIDE owns identity, placement and access. A document row is created here,
  filed into a folder here, listed and deleted here, and every one of those goes
  through PostgREST as the signed-in user so row-level security decides what is
  visible.

  THE KNOWLEDGE SERVICE owns meaning. Chunking, embedding, entity extraction and
  search live there. It never creates a document row and never invents a folder:
  it is handed a document that already exists and asked to process it.

``status`` is the handoff, and it is deliberately a column rather than a message.
A row is created ``queued``; the service moves it on. Anyone can read where a
document has got to by looking at the table, which is what makes a stuck queue
visible instead of being something you learn from a user.

    queued → processing → ready
                       ↘ pending_review → ready | failed
                       ↘ failed

── What this does NOT do ────────────────────────────────────────────────────
It does not upload bytes. A document row records ``source_name``, ``mime_type``,
``byte_size`` and ``sha256`` — a description of a file, not the file. Where the
bytes live is the ingestion endpoint's business, and keeping that out of here is
what lets the storage decision change without touching this layer.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ..deps import StateDep, WorkspaceDep
from ..postgrest import Caller, Postgrest

router = APIRouter(prefix="/__os/documents", tags=["documents"])

STATUS = ("queued", "processing", "pending_review", "ready", "failed")
REVIEW = ("approved", "pending", "rejected")
SHA256 = re.compile(r"^[a-f0-9]{64}$")

LIST_COLUMNS = (
    "id,collection_id,title,source_name,mime_type,byte_size,sha256,"
    "status,review_status,summary,error_code,created_at,updated_at"
)


class DocumentIn(BaseModel):
    collection_id: str = ""
    title: str = ""
    source_name: str = ""
    mime_type: str = "application/octet-stream"
    byte_size: int = 0
    sha256: str = ""


async def _folder_of(db: Postgrest, caller: Caller, collection_id: str) -> dict[str, Any] | None:
    """Confirm the folder exists and this caller can see it.

    Read BY ID, as the caller, so one read answers both "may they?" and "whose
    is it?" — the same trick the scope endpoint uses. Note the schema: folders
    live in ``app`` while documents live in ``rag``, and the two are separate
    profiles PostgREST has to be told about on every call.
    """
    ok, _, body = await db.try_query(
        "GET",
        f"collections?id=eq.{quote(collection_id)}&select=id,workspace_id,name",
        caller,
        schema="app",
    )
    return body[0] if ok and isinstance(body, list) and body else None


@router.get("")
async def list_documents(
    st: StateDep,
    caller: WorkspaceDep,
    collection_id: str | None = None,
    status: str | None = None,
):
    """Filtered by folder and status, because those are the two questions asked
    of a document list: what is in this folder, and what is still queued."""
    q = (
        f"documents?workspace_id=eq.{quote(caller.workspace_id or '')}"
        f"&select={LIST_COLUMNS}&order=created_at.desc&limit=200"
    )
    if collection_id:
        q += f"&collection_id=eq.{quote(collection_id)}"
    if status:
        q += f"&status=eq.{quote(status)}"
    ok, code, body = await st.db.try_query("GET", q, caller, schema="rag")  # type: ignore[union-attr]
    if not ok:
        return JSONResponse({"ok": False, "error": _msg(body, "read failed", code)}, status_code=code)
    return {"ok": True, "documents": body}


@router.get("/{doc_id}")
async def read_document(doc_id: str, st: StateDep, caller: WorkspaceDep):
    ok, _, body = await st.db.try_query(  # type: ignore[union-attr]
        "GET", f"documents?id=eq.{quote(doc_id)}&select=*", caller, schema="rag"
    )
    doc = body[0] if ok and isinstance(body, list) and body else None
    # "Not found" and "not yours" are the same answer on purpose: RLS already
    # returns nothing for another workspace's row, and distinguishing them would
    # make the id an existence oracle.
    if not doc:
        return JSONResponse({"ok": False, "error": "No such document."}, status_code=404)
    return {"ok": True, "document": doc}


@router.post("")
async def create_document(body: DocumentIn, st: StateDep, caller: WorkspaceDep):
    """Register a document and leave it ``queued``.

    Creating it is deliberately separate from processing it: the row exists, and
    is visible as queued, from the moment the upload is accepted — so a file
    that never gets processed is a visible stuck row rather than a silent
    nothing.
    """
    collection_id = body.collection_id.strip()
    if not collection_id:
        return JSONResponse({"ok": False, "error": "collection_id is required."}, status_code=400)
    if await _folder_of(st.db, caller, collection_id) is None:  # type: ignore[arg-type]
        return JSONResponse(
            {"ok": False, "error": "That folder does not exist, or you do not have access to it."},
            status_code=403,
        )

    sha = body.sha256.strip().lower()
    if not SHA256.match(sha):
        return JSONResponse(
            {
                "ok": False,
                "error": "sha256 must be the 64-character hex digest of the file. "
                "It is what makes re-uploading the same file recognisable instead of duplicated.",
            },
            status_code=400,
        )

    # Same digest, same folder, already here — return the existing row rather
    # than making a second one. Idempotent by content, which is what an
    # ingestion pipeline needs when a retry happens.
    ok, _, dupe = await st.db.try_query(  # type: ignore[union-attr]
        "GET",
        f"documents?workspace_id=eq.{quote(caller.workspace_id or '')}"
        f"&collection_id=eq.{quote(collection_id)}&sha256=eq.{sha}&select=id,title,status&limit=1",
        caller,
        schema="rag",
    )
    if ok and isinstance(dupe, list) and dupe:
        return {"ok": True, "document": dupe[0], "existing": True}

    ok, code, made = await st.db.try_query(  # type: ignore[union-attr]
        "POST",
        "documents",
        caller,
        schema="rag",
        json_body={
            "workspace_id": caller.workspace_id,  # from the session, never the body
            "created_by": caller.user_id,
            "collection_id": collection_id,
            "title": (body.title or body.source_name or "Untitled")[:500],
            "source_name": body.source_name[:500],
            "mime_type": (body.mime_type or "application/octet-stream")[:200],
            "byte_size": int(body.byte_size or 0),
            "sha256": sha,
            "status": "queued",
            "review_status": "pending",
            "summary": "",
            "error_code": "",
        },
    )
    if not ok:
        return JSONResponse({"ok": False, "error": _msg(made, "could not create the document", code)}, status_code=code)
    return {"ok": True, "document": made[0] if isinstance(made, list) else made}


@router.patch("/{doc_id}")
async def update_document(doc_id: str, payload: dict, st: StateDep, caller: WorkspaceDep):
    """The route the knowledge service calls as it works.

    Only the fields it owns are accepted: it may move a document through the
    pipeline and write a summary, and it may NOT move a document between folders
    or into another workspace. Placement is this side's business.
    """
    patch: dict[str, Any] = {}
    if isinstance(payload.get("title"), str):
        patch["title"] = payload["title"][:500]
    if isinstance(payload.get("summary"), str):
        patch["summary"] = payload["summary"]
    if isinstance(payload.get("error_code"), str):
        patch["error_code"] = payload["error_code"][:200]
    if isinstance(payload.get("status"), str):
        if payload["status"] not in STATUS:
            return JSONResponse(
                {"ok": False, "error": "status must be one of: " + ", ".join(STATUS)}, status_code=400
            )
        patch["status"] = payload["status"]
    if isinstance(payload.get("review_status"), str):
        if payload["review_status"] not in REVIEW:
            return JSONResponse(
                {"ok": False, "error": "review_status must be one of: " + ", ".join(REVIEW)}, status_code=400
            )
        patch["review_status"] = payload["review_status"]
    if not patch:
        return JSONResponse({"ok": False, "error": "nothing to update"}, status_code=400)
    patch["updated_at"] = datetime.now(timezone.utc).isoformat()

    ok, _, body = await st.db.try_query(  # type: ignore[union-attr]
        "PATCH",
        f"documents?id=eq.{quote(doc_id)}&workspace_id=eq.{quote(caller.workspace_id or '')}",
        caller,
        schema="rag",
        json_body=patch,
    )
    row = body[0] if ok and isinstance(body, list) and body else None
    if not row:
        return JSONResponse({"ok": False, "error": "No such document."}, status_code=404)
    return {"ok": True, "document": row}


@router.delete("/{doc_id}")
async def delete_document(doc_id: str, st: StateDep, caller: WorkspaceDep):
    """A real delete, and the chunks go with it by cascade.

    A knowledge base that keeps answering from a document you deleted is the
    worst kind of leak, so this is deliberately not a soft delete.
    """
    ok, code, body = await st.db.try_query(  # type: ignore[union-attr]
        "DELETE",
        f"documents?id=eq.{quote(doc_id)}&workspace_id=eq.{quote(caller.workspace_id or '')}",
        caller,
        schema="rag",
    )
    if not ok:
        return JSONResponse({"ok": False, "error": _msg(body, "could not delete", code)}, status_code=code)
    return {"ok": True, "deleted": doc_id}


def _msg(body: Any, fallback: str, status: int = 0) -> str:
    """Turn a refusal into something a person can act on.

    PostgREST answers a bad credential with its own words — "No suitable key or
    wrong key type", "JWT expired". Passed through, those tell a caller about
    the database's key handling and read like an internal fault rather than the
    credential problem they are. The scope-token route always translated them;
    the list and read routes did not, so the same expired session produced two
    completely different sentences depending on which one you hit first.
    """
    if status == 401:
        return "Your session has expired. Sign in again."
    if status == 403:
        return "You do not have access to that workspace."
    if isinstance(body, dict) and body.get("message"):
        return str(body["message"])
    return fallback
