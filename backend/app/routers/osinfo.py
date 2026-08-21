"""``<mount>/__os/apps``, ``__os/market``, ``__os/state``, ``__os/capabilities``.

The desktop asks these four questions at boot: what is installed, what could be,
what has happened recently, and what the runtime underneath can actually do.

── Where the answers come from ──────────────────────────────────────────────
The app catalogue is read from ``plugins/*/package.json`` on disk. That is the
same source the Node marketplace read, and it is deliberately the *only* one: a
catalogue hardcoded in the UI is a catalogue that goes wrong the moment somebody
ships a plugin the UI has never heard of.

``__os/capabilities`` is the one honest exception. Which harness seams are
reachable is a fact about a Node process, so this asks the harness rather than
claiming to know — and says so plainly when the harness is not running, instead
of reporting an empty list that reads like "nothing works".
"""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ..deps import CallerDep, StateDep, state_of

router = APIRouter(prefix="/__os", tags=["desktop"])

#: Recent actions, for the journal the desktop draws. In memory and bounded, for
#: the same reason the session store is: one process today, a table when there
#: is more than one. Bounded because an unbounded journal in a long-lived
#: process is a memory leak with a nice name.
_JOURNAL: list[dict[str, Any]] = []
_JOURNAL_MAX = 400
_SEQ = 0


class Action(BaseModel):
    appId: str = "os"
    verb: str = "run"
    target: str | None = None
    summary: str = ""
    entities: list[str] = []
    sessionId: str | None = None
    actor: str = "human"


def catalogue(repo_root: Path) -> list[dict[str, Any]]:
    """Scan ``plugins/*`` for installable app packages.

    An app is identified by the OS's own marker (``magna.appId``), not by
    ``dsh.bundle``: apps are mounted by the OS rather than by the harness
    loader, so they deliberately carry no bundle declaration — filtering on one
    made every app invisible to its own marketplace.
    """
    out: list[dict[str, Any]] = []
    plugins = repo_root / "plugins"
    if not plugins.is_dir():
        return out
    for d in sorted(plugins.iterdir()):
        pkg_file = d / "package.json"
        if not pkg_file.is_file():
            continue
        try:
            pkg = json.loads(pkg_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        magna = pkg.get("magna")
        if not magna or not magna.get("appId"):
            continue
        if pkg.get("name") == "@magna/os":
            continue  # the OS is not an app
        app_id = magna.get("appId") or d.name.removeprefix("app-")
        out.append(
            {
                "pkg": pkg.get("name"),
                "dir": str(d),
                "appId": app_id,
                "id": app_id,
                "name": magna.get("title") or pkg.get("name"),
                "publisher": magna.get("publisher") or "Magna",
                "version": pkg.get("version") or "0.0.0",
                "description": pkg.get("description") or "",
                "permissions": magna.get("permissions") or {"grant": [], "deny": []},
                # Shelf metadata lives in the package, not the client.
                "category": magna.get("category") or "Other",
                "tagline": magna.get("tagline") or pkg.get("description") or "",
                "glyph": magna.get("glyph") or "▢",
                "clientRoot": str(d / "client") if (d / "client").is_dir() else None,
            }
        )
    return sorted(out, key=lambda a: a["name"].lower())


def client_root_for(st, app_id: str) -> Path | None:
    """Where an app's browser half lives, or None if it ships none.

    Resolved through the catalogue rather than by joining ``app_id`` onto a
    path, so a caller sending ``../../`` gets a 404 rather than a traversal.
    """
    for item in catalogue(st.settings.repo_root):
        if item["appId"] == app_id and item["clientRoot"]:
            return Path(item["clientRoot"])
    return None


def record(action: dict[str, Any]) -> dict[str, Any]:
    """The single write path for an action.

    Everything funnels here so there is one place that decides shape, bounds and
    ordering. ``actor`` is flattened to human/agent/system deliberately: the
    brain reasons about the KIND of actor, and without it it cannot tell work
    the user chose from work it suggested — which ends up reinforcing its own
    guesses.
    """
    global _SEQ
    _SEQ += 1
    at = int(time.time() * 1000)
    rec = {
        "id": f"a{at:x}-{_SEQ:x}",
        "at": at,
        "actor": action.get("actor") if action.get("actor") in ("agent", "system") else "human",
        "appId": action.get("appId") or "os",
        "verb": action.get("verb") or "run",
        "target": action.get("target"),
        "summary": action.get("summary") or "",
        "entities": (action.get("entities") or [])[:12],
        "sessionId": action.get("sessionId"),
        "workspaceId": action.get("workspaceId"),
    }
    _JOURNAL.append(rec)
    del _JOURNAL[:-_JOURNAL_MAX]
    return rec


#: Where a local inference server may live. A base URL arriving from the browser
#: is a URL this process will fetch, so it is checked against this rather than
#: pattern-matched: "starts with http://127.0.0.1" also matches
#: "http://127.0.0.1.evil.com". Host equality does not.
LOCAL_HOSTS = frozenset({"127.0.0.1", "localhost", "::1", "0.0.0.0", "host.docker.internal"})


@router.get("/local-models")
async def local_models(st: StateDep, caller: CallerDep, request: Request, base: str = ""):
    """What Ollama has pulled on this machine, asked of Ollama.

    Server-side because the desktop and Ollama sit on different ports, so a
    browser call is cross-origin and succeeds only where the user's
    ``OLLAMA_ORIGINS`` happens to allow it. This process has no such problem.

    Deliberately distinct from what the harness reports: the harness lists what
    it is *configured* to offer, which is not the same as what is pulled and
    ready. A model you have and a model you could have need different buttons.
    """
    from urllib.parse import urlparse

    root = (base or "http://127.0.0.1:11434").rstrip("/").removesuffix("/v1")
    parsed = urlparse(root)
    if parsed.scheme not in ("http", "https") or (parsed.hostname or "") not in LOCAL_HOSTS:
        return JSONResponse(
            {"ok": False, "error": "A local model server has to be on this machine."}, status_code=400
        )
    try:
        client: httpx.AsyncClient = request.app.state.harness_client
        r = await client.get(f"{root}/api/tags", timeout=4.0)
        if not r.is_success:
            return JSONResponse({"ok": False, "error": f"Ollama answered {r.status_code}"}, status_code=502)
        models = r.json().get("models", [])
    except httpx.HTTPError:
        return JSONResponse(
            {
                "ok": False,
                "error": "No local model server is answering at "
                f"{root}. Start Ollama, or point this at wherever yours runs.",
            },
            status_code=502,
        )
    return {
        "ok": True,
        "base": root,
        "models": [
            {"id": m.get("name"), "name": m.get("name"), "size": m.get("size", 0)}
            for m in models
            if m.get("name")
        ],
    }


@router.post("/observe")
async def observe(action: Action, st: StateDep, caller: CallerDep):
    """Record one action in the journal.

    This is the human-side half of the brain: the agent side arrives on the
    harness's own session events, but nothing a PERSON does in the desktop
    reaches the model unless it comes through here.
    """
    return {"ok": True, "action": record({**action.model_dump(), "workspaceId": caller.workspace_id})}


