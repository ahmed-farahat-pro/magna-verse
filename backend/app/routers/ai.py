"""``/ai/*`` — mint-and-forward to the GraphRAG knowledge service.

The browser never talks to the AI service directly: it is not public, it is on
Railway's private network, and it understands neither the session cookie nor
Supabase. This router is the whole bridge, and it does exactly two things per
request:

1. Decide the wall, here, under RLS — read ``app.collections`` as the caller
   through PostgREST, exactly the way the ``scope-token`` endpoint does, so a
   folder they cannot see simply does not come back.
2. Mint a five-minute capability token naming those roots and forward the
   request with it, server to server.

The capability token is the ONLY thing that crosses. It expires in five
minutes, carries no identity beyond a subject id, and the service verifies its
signature with the same ``MAGNA_SCOPE_SECRET``. If the AI service is not
configured these routes return 503 — the desktop works without it, and the
Brain app says so rather than hanging.
"""

from __future__ import annotations

import urllib.parse as _up
from typing import Any

import httpx
from fastapi import APIRouter, Depends, File, Form, Header, UploadFile
from fastapi.responses import JSONResponse, Response

from ..deps import StateDep, WorkspaceDep
from ..postgrest import Caller, Postgrest

router = APIRouter(tags=["ai"])

_client: httpx.AsyncClient | None = None


def _http() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(timeout=httpx.Timeout(180.0, connect=10.0))
    return _client


def _ai_base(st) -> str | None:
    base = (st.settings.ai_url or "").rstrip("/")
    return base or None


async def _visible(
    db: Postgrest, caller: Caller, workspace_id: str
) -> list[dict[str, Any]]:
    """The caller's folder tree, read as the caller — RLS is the judge."""
    ws = _up.quote(workspace_id or "", safe="")
    ok, _, body = await db.try_query(
        "GET",
        f"collections?workspace_id=eq.{ws}&select=id,parent_id,workspace_id,name",
        caller,
    )
    return body if ok and isinstance(body, list) else []


def _mint(st, caller, roots: list[str], rows: list[dict[str, Any]], mode: str) -> str | None:
    names = {r["id"]: r.get("name", "") for r in rows}
    minted = st.scope.mint(
        user_id=caller.user_id,
        workspace_id=caller.workspace_id,
        roots=roots,
        mode=mode,
        include_children=True,
        names=names,
    )
    return minted["token"] if isinstance(minted, dict) else None


def _unavailable() -> JSONResponse:
    return JSONResponse(
        {
            "ok": False,
            "error": "The knowledge service is not configured on this deployment. "
            "Set MAGNA_AI_URL and restart.",
        },
        status_code=503,
    )


def _not_configured_tokens() -> JSONResponse:
    return JSONResponse(
        {
            "ok": False,
            "error": "Scope tokens are not configured. Set MAGNA_SCOPE_SECRET and restart.",
        },
        status_code=503,
    )


@router.post("/ai/ingest")
async def ingest(
    file: UploadFile = File(...),
    collection_id: str = Form(""),
    title: str = Form(""),
    metadata: str = Form(""),
    st=StateDep,
    caller=WorkspaceDep,
    content_length: str | None = Header(default=None, alias="content-length"),
):
    base = _ai_base(st)
    if base is None:
        return _unavailable()
    if not st.scope.enabled or st.db is None:
        return _not_configured_tokens()
    if not collection_id:
        return JSONResponse({"ok": False, "error": "Pick a folder to file this under."}, status_code=400)

    # The wall: read the requested folder BY ID, as the caller. One read
    # answers "may they?" and "whose is it?" — a folder they cannot see does
    # not come back, and an id that is not theirs lands in `missing`.
    cid = _up.quote(collection_id, safe="")
    ok, status, found = await st.db.try_query(
        "GET", f"collections?id=eq.{cid}&select=id,parent_id,workspace_id,name", caller
    )
    if not ok:
        return JSONResponse({"ok": False, "error": "could not read the folder"}, status_code=status)
    rows = found if isinstance(found, list) else []
    if not rows:
        return JSONResponse(
            {"ok": False, "error": "You do not have access to that folder."}, status_code=403
        )
    if rows[0].get("workspace_id") != caller.workspace_id:
        return JSONResponse({"ok": False, "error": "That folder is in another workspace."}, status_code=403)

    token = _mint(st, caller, [collection_id], rows, "read_write")
    if not token:
        return _not_configured_tokens()

    raw = await file.read()
    data = {"title": title or file.filename or "untitled"}
    if metadata:
        data["metadata"] = metadata
    files = {"file": (file.filename or "upload", raw, file.content_type or "application/octet-stream")}
    try:
        r = await _http().post(
            f"{base}/v1/ingest", data=data, files=files,
            headers={"authorization": f"Bearer {token}"},
        )
    except httpx.HTTPError as e:
        return JSONResponse({"ok": False, "error": f"knowledge service: {e}"}, status_code=502)
    return Response(content=r.content, status_code=r.status_code, media_type=r.headers.get("content-type"))


async def _read_token_for(st, caller, collection_ids: list[str]) -> tuple[str | None, JSONResponse | None]:
    """Mint a read token over the caller's folders — named ones, or every folder they can see."""
    if st.db is None:
        return None, JSONResponse({"ok": False, "error": "no database configured"}, status_code=503)
    rows = await _visible(st.db, caller, caller.workspace_id or "")
    if not rows:
        return None, JSONResponse(
            {"ok": False, "error": "This workspace has no folders to search yet."}, status_code=403
        )
    if collection_ids:
        known = {r["id"] for r in rows}
        missing = [c for c in collection_ids if c not in known]
        if missing:
            return None, JSONResponse(
                {"ok": False, "error": "You do not have access to that folder."}, status_code=403
            )
        roots = list(collection_ids)
    else:
        roots = [r["id"] for r in rows]
    token = _mint(st, caller, roots, rows, "read")
    if not token:
        return None, _not_configured_tokens()
    return token, None


@router.post("/ai/query")
async def query(body: dict, st=StateDep, caller=WorkspaceDep):
    base = _ai_base(st)
    if base is None:
        return _unavailable()
    if not st.scope.enabled:
        return _not_configured_tokens()

    wanted = body.pop("collection_ids", None) or []
    token, err = await _read_token_for(st, caller, [str(w) for w in wanted])
    if err:
        return err

    try:
        r = await _http().post(
            f"{base}/v1/query", json=body,
            headers={"authorization": f"Bearer {token}"},
        )
    except httpx.HTTPError as e:
        return JSONResponse({"ok": False, "error": f"knowledge service: {e}"}, status_code=502)
    return Response(content=r.content, status_code=r.status_code, media_type=r.headers.get("content-type"))


@router.get("/ai/graph")
async def graph(level: int | None = None, limit: int | None = None, st=StateDep, caller=WorkspaceDep):
    base = _ai_base(st)
    if base is None:
        return _unavailable()
    if not st.scope.enabled:
        return _not_configured_tokens()

    token, err = await _read_token_for(st, caller, [])
    if err:
        return err

    params: dict[str, Any] = {}
    if level is not None:
        params["level"] = level
    if limit is not None:
        params["limit"] = limit
    try:
        r = await _http().get(
            f"{base}/v1/graph", params=params,
            headers={"authorization": f"Bearer {token}"},
        )
    except httpx.HTTPError as e:
        return JSONResponse({"ok": False, "error": f"knowledge service: {e}"}, status_code=502)
    return Response(content=r.content, status_code=r.status_code, media_type=r.headers.get("content-type"))


@router.get("/ai/jobs/{job_id}")
async def job(job_id: str, st=StateDep, caller=WorkspaceDep):
    base = _ai_base(st)
    if base is None:
        return _unavailable()
    if not st.scope.enabled or st.db is None:
        return _not_configured_tokens()

    # The service checks a write-mode token for job reads, so the mint here is
    # read_write over everything the caller can see — job ids are unguessable
    # uuids and the service re-checks the collection belongs to the roots.
    rows = await _visible(st.db, caller, caller.workspace_id or "")
    if not rows:
        return JSONResponse({"ok": False, "error": "no folders in this workspace"}, status_code=403)
    token = _mint(st, caller, [r["id"] for r in rows], rows, "read_write")
    if not token:
        return _not_configured_tokens()

    try:
        r = await _http().get(
            f"{base}/v1/jobs/{_up.quote(job_id, safe='')}",
            headers={"authorization": f"Bearer {token}"},
        )
    except httpx.HTTPError as e:
        return JSONResponse({"ok": False, "error": f"knowledge service: {e}"}, status_code=502)
    return Response(content=r.content, status_code=r.status_code, media_type=r.headers.get("content-type"))


@router.get("/ai/health")
async def health(st=StateDep):
    """Ping the knowledge service — used by the Brain app's Health surface."""
    base = _ai_base(st)
    if base is None:
        return _unavailable()
    try:
        r = await _http().get(f"{base}/healthz", timeout=5.0)
        return Response(content=r.content, status_code=r.status_code, media_type=r.headers.get("content-type"))
    except httpx.HTTPError as e:
        return JSONResponse({"ok": False, "error": f"knowledge service unreachable: {e}"}, status_code=502)
