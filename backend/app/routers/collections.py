"""``<mount>/__os/collections`` — the folder tree, and the scope tokens over it.

Reached through PostgREST as the signed-in user, so the row-level policies
decide what comes back. Nothing here consults a permissions table: reading a
folder BY ID as the caller answers "may they?" and "whose is it?" in one call,
because a folder they cannot see simply does not come back.
"""

from __future__ import annotations

from typing import Annotated, Any
from urllib.parse import quote

from fastapi import APIRouter, Header
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ..deps import EitherCredentialDep, StateDep, WorkspaceDep
from ..postgrest import Caller, Postgrest

router = APIRouter(tags=["collections"])


class FolderIn(BaseModel):
    name: str = ""
    parent_id: str | None = None


class FolderPatch(BaseModel):
    name: str | None = None
    parent_id: str | None = None
    # Distinguishes "move to the root" (null) from "do not move" (absent), which
    # a plain Optional cannot. Set by the validator below.
    model_config = {"extra": "allow"}


class ScopeRequest(BaseModel):
    collection_ids: list[str] = []
    collection_id: str | None = None
    mode: str = "read"
    include_children: bool = True


async def _tree(db: Postgrest, caller: Caller, workspace_id: str) -> list[dict[str, Any]]:
    ok, _, body = await db.try_query(
        "GET",
        f"collections?workspace_id=eq.{quote(workspace_id)}&select=id,parent_id",
        caller,
    )
    return body if ok and isinstance(body, list) else []


async def _would_cycle(db: Postgrest, caller: Caller, folder_id: str, parent: str | None) -> bool:
    """Would making ``folder_id`` a child of ``parent`` create a cycle?

    A CHECK constraint can stop a folder being its own parent and nothing more:
    A→B→A needs to walk the chain. It is worth the round trips because a cycle
    makes every recursive walk of the tree hang rather than fail, and the person
    who finds it will not connect it to a move they made a week earlier.
    """
    at = parent
    for _ in range(64):
        if not at:
            return False
        if at == folder_id:
            return True
        ok, _, body = await db.try_query(
            "GET", f"collections?id=eq.{quote(at)}&select=parent_id", caller
        )
        if not ok or not isinstance(body, list) or not body:
            return False
        at = body[0].get("parent_id")
    return False


@router.get("/__os/collections")
async def list_folders(st: StateDep, caller: WorkspaceDep):
    ok, status, body = await st.db.try_query(  # type: ignore[union-attr]
        "GET",
        f"collections?workspace_id=eq.{quote(caller.workspace_id or '')}"
        "&select=id,parent_id,name,created_at&order=name.asc",
        caller,
    )
    if not ok:
        return JSONResponse({"ok": False, "error": _msg(body, "read failed", status)}, status_code=status)
    return {"ok": True, "collections": body}


@router.post("/__os/collections")
async def create_folder(
    body: FolderIn,
    st: StateDep,
    caller: WorkspaceDep,
    x_magna_scope: Annotated[str | None, Header()] = None,
):
    name = body.name.strip()
    if not name:
        return JSONResponse({"ok": False, "error": "A folder needs a name."}, status_code=400)

    # If a scope token is presented, it must permit writing HERE.
    #
    # The session alone already proves membership, so this is not the only thing
    # standing between a caller and the folder — it is the same check the
    # knowledge service makes before accepting an upload, performed the same
    # way, so "can I add files to this folder" has one answer rather than two
    # that can disagree. A read-only token is refused on the mode alone;
    # otherwise every search token would double as an upload token.
    if x_magna_scope:
        if not st.scope.enabled:
            return JSONResponse({"ok": False, "error": "Scope tokens are not configured."}, status_code=503)
        v = st.scope.verify(x_magna_scope)
        if not v.ok:
            return JSONResponse({"ok": False, "error": f"Scope token {v.error}."}, status_code=401)
        if (v.claims or {}).get("tid") != caller.workspace_id:
            return JSONResponse({"ok": False, "error": "That token is for a different workspace."}, status_code=403)
        # A folder at the root has no parent to be "inside", so a token naming
        # specific folders cannot authorise creating one beside them.
        if not body.parent_id:
            return JSONResponse(
                {"ok": False, "error": "This token covers folders, not the workspace root."}, status_code=403
            )
        tree = await _tree(st.db, caller, caller.workspace_id or "")  # type: ignore[arg-type]
        w = st.scope.may_write(v.claims, body.parent_id, tree)
        if not w.ok:
            return JSONResponse({"ok": False, "error": w.error}, status_code=403)

    ok, status, made = await st.db.try_query(  # type: ignore[union-attr]
        "POST",
        "collections",
        caller,
        json_body={
            # workspace_id and created_by come from the session. A caller that
            # could set either could file a folder into someone else's tree —
            # and although RLS would refuse the write, refusing late is worse
            # than not offering the field at all.
            "workspace_id": caller.workspace_id,
            "parent_id": body.parent_id or None,
            "name": name,
            "created_by": caller.user_id,
        },
    )
    if not ok:
        # 409 is the unique violation on (workspace_id, parent_id, name) — a
        # duplicate name in one folder, which is a user mistake, not a fault.
        if status == 409:
            return JSONResponse(
                {"ok": False, "error": f'There is already a folder called "{name}" here.'}, status_code=409
            )
        return JSONResponse({"ok": False, "error": _msg(made, "could not create the folder", status)}, status_code=status)
    return {"ok": True, "collection": made[0] if isinstance(made, list) else made}


@router.patch("/__os/collections/{folder_id}")
async def update_folder(folder_id: str, payload: dict, st: StateDep, caller: WorkspaceDep):
    patch: dict[str, Any] = {}
    if isinstance(payload.get("name"), str):
        patch["name"] = payload["name"].strip()
    if "parent_id" in payload:
        parent = payload["parent_id"] or None
        if parent and await _would_cycle(st.db, caller, folder_id, parent):  # type: ignore[arg-type]
            return JSONResponse(
                {"ok": False, "error": "That would put the folder inside itself."}, status_code=400
            )
        patch["parent_id"] = parent
    if not patch:
        return JSONResponse({"ok": False, "error": "nothing to update"}, status_code=400)

    ok, status, body = await st.db.try_query(  # type: ignore[union-attr]
        "PATCH",
        f"collections?id=eq.{quote(folder_id)}&workspace_id=eq.{quote(caller.workspace_id or '')}",
        caller,
        json_body=patch,
    )
    if not ok:
        return JSONResponse({"ok": False, "error": _msg(body, "could not update", status)}, status_code=status)
    return {"ok": True, "collection": body[0] if isinstance(body, list) and body else None}


@router.delete("/__os/collections/{folder_id}")
async def delete_folder(folder_id: str, st: StateDep, caller: WorkspaceDep):
    ok, status, body = await st.db.try_query(  # type: ignore[union-attr]
        "DELETE",
        f"collections?id=eq.{quote(folder_id)}&workspace_id=eq.{quote(caller.workspace_id or '')}",
        caller,
    )
    if not ok:
        return JSONResponse({"ok": False, "error": _msg(body, "could not delete", status)}, status_code=status)
    return {"ok": True}


@router.post("/__os/scope-token")
async def mint_scope(body: ScopeRequest, st: StateDep, caller: EitherCredentialDep):
    """Mint a scope token for one or more folders.

    The check is not a lookup in a permissions table — it is a read of
    ``app.collections`` as the caller, through PostgREST, under row-level
    security. A folder they cannot see does not come back, so asking for it
    lands in ``missing`` and the whole request is refused.
    """
    if not st.scope.enabled:
        return JSONResponse(
            {
                "ok": False,
                "error": "Scope tokens are not configured. "
                "Set MAGNA_SCOPE_SECRET (48+ random bytes) and restart.",
            },
            status_code=503,
        )
    if st.db is None:
        return JSONResponse({"ok": False, "error": "no database configured"}, status_code=503)

    wanted = body.collection_ids or ([body.collection_id] if body.collection_id else [])
    wanted = [w for w in wanted if w]
    if not wanted:
        return JSONResponse({"ok": False, "error": "Name at least one folder."}, status_code=400)

    mode = "read_write" if body.mode == "read_write" else "read"

    # Read the requested folders BY ID, as the caller.
    #
    # Doing it this way rather than listing an "active workspace" is what lets a
    # service call this endpoint at all: a microservice holds a bearer token and
    # no session, so it has no notion of which workspace is open. The folder row
    # itself carries the tenant, and row-level security means the row only comes
    # back if the caller is a member — so one read answers "may they?" and
    # "whose is it?" together.
    ids = ",".join(quote(i, safe="") for i in wanted)
    ok, status, found = await st.db.try_query(
        "GET", f"collections?id=in.({ids})&select=id,parent_id,workspace_id,name", caller
    )
    if not ok:
        # A rejected token comes back as PostgREST's own words — "No suitable
        # key or wrong key type", "JWT expired". Passing those through tells a
        # caller about the database's key handling and reads like an internal
        # fault rather than a credential problem, which is what it is.
        if status == 401:
            return JSONResponse(
                {"ok": False, "error": "That login token is not valid or has expired."}, status_code=401
            )
        return JSONResponse({"ok": False, "error": _msg(found, "could not read folders", status)}, status_code=status)

    rows = found if isinstance(found, list) else []
    missing = st.scope.check_roots(rows, wanted)
    if missing:
        return JSONResponse(
            {
                "ok": False,
                "error": "You do not have access to that folder."
                if len(missing) == 1
                else f"You do not have access to {len(missing)} of those folders.",
                "missing": missing,
            },
            status_code=403,
        )

    # One token, one tenant. Roots spanning two workspaces would produce a token
    # whose `tid` is a guess, and a service filtering on that `tid` would
    # silently drop half the folders it was told it could reach.
    tenants = sorted({r["workspace_id"] for r in rows})
    if len(tenants) > 1:
        return JSONResponse(
            {"ok": False, "error": "Those folders are in different workspaces. Ask once per workspace."},
            status_code=400,
        )
    tid = tenants[0]

    minted = st.scope.mint(
        user_id=caller.user_id,
        workspace_id=tid,
        roots=wanted,
        mode=mode,
        include_children=body.include_children,
        # Names come from the rows we just read as the caller — no extra query,
        # and no name the caller could not already see.
        names={r["id"]: r["name"] for r in rows},
    )

    # `reaches` is echoed, not carried: the token stays flat while the tree
    # grows, and a caller can still see what one root covers right now.
    reaches = wanted
    if body.include_children:
        reaches = st.scope.expand(await _tree(st.db, caller, tid), wanted, True)

    return {
        "ok": True,
        "token": minted["token"],
        "expires_in": minted["expires_in"],
        "scope": {
            "tenant_id": tid,
            "collection_roots": wanted,
            "include_children": body.include_children,
            "mode": mode,
        },
        "reaches": reaches,
    }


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
