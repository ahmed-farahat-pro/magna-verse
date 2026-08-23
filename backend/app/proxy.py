"""The agent plane, forwarded to the DeepSeek Harness.

── Why this file exists, stated plainly ─────────────────────────────────────
Everything in this backend that touches Postgres, identity, folders, documents
or app data is Python. The AGENT plane is not, and cannot be, because it is not
our code: `dsh` is the DeepSeek Harness, a Node program, and the desktop's chat,
model picker, tool calls, approvals, terminal and token ledger are all its
`/api` surface. A Python process cannot reach `ctx.fs`, `ctx.shell`,
`ctx.agents`, `ctx.terminals` or `ctx.sessionProjections` — those are in-process
JavaScript objects inside the harness. Reimplementing them would mean writing an
agent runtime, not porting a backend.

So the boundary is drawn where it actually is:

    the browser ──► FastAPI (this process)  ── identity, folders, documents,
                        │                      app data, tasks, scope tokens,
                        │                      the desktop's own files
                        └──► dsh /api ───────  sessions, streaming, tools,
                                               approvals, terminals

One consequence is worth keeping in view: the harness's `/api` is gated only by
loopback, exactly as it ships. Fronting it here means a request arriving at this
process is checked for a session first, which is *more* than it had before — but
it does not make the harness port safe to publish. Keep dsh on loopback.

The WebSocket matters as much as the HTTP: `/api/events.mux` is how every token
of a streamed reply reaches the browser. Proxying the requests and forgetting
the socket produces a desktop that looks like it works until you send a message.
"""

from __future__ import annotations

import asyncio
from typing import Iterable

import httpx
import websockets
from fastapi import APIRouter, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, Response, StreamingResponse

from .sessions import COOKIE

router = APIRouter(tags=["agent-plane"])

#: Hop-by-hop headers, which belong to one connection and must not be forwarded
#: onto another. Passing `connection` or `transfer-encoding` through produces a
#: response the client cannot frame, and the symptom is a truncated stream
#: rather than an error.
HOP_BY_HOP = frozenset(
    {
        "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
        "te", "trailers", "transfer-encoding", "upgrade", "host", "content-length",
    }
)


def _clean(headers: Iterable[tuple[str, str]]) -> dict[str, str]:
    return {k: v for k, v in headers if k.lower() not in HOP_BY_HOP}


def _to_harness(headers: Iterable[tuple[str, str]], harness_url: str) -> dict[str, str]:
    """Forward headers, rewriting the three the harness's trust fence reads.

    dsh returns a hard 403 to a cross-origin caller. The browser is on THIS
    origin (:3080) and the harness is on another (:3081), so every ``/api`` call
    is cross-origin from the harness's point of view unless ``Origin``,
    ``Referer`` and ``Host`` are rewritten to name the harness itself.

    This is a known trap rather than a discovery. An earlier version of this
    project put a reverse proxy in front of dsh, hit exactly this, and the fix
    was to move the desktop *inside* dsh so the fence was satisfied by
    construction. Splitting the backend out to Python brings the proxy back, so
    the rewrite comes back with it — and the symptom, if it is ever dropped
    again, is a blanket 403 on /api that looks like an authentication bug and is
    not one. The observable tell is ``llm.models -> HTTP 403`` in the browser
    console while the same call succeeds against :3081 directly.

    Rewriting Origin is only safe because the harness is on loopback and this
    process has already checked the session. It is not a general-purpose proxy
    behaviour and should not become one.
    """
    origin = harness_url.rstrip("/")
    out = _clean(headers)
    for name in [k for k in out if k.lower() in ("origin", "referer")]:
        del out[name]
    out["origin"] = origin
    out["referer"] = origin + "/"
    return out


#: The paths under the mount that still belong to the harness, because what
#: answers them is a Node object graph rather than a database:
#:
#:   __os/invoke        dispatches into twenty plugin host halves
#:   __os/apps          the live registry — window sizes, icons, commands
#:   __os/state         the registry's own journal
#:   __os/market        installing runs `dsh plugin add`
#:   __os/capabilities  which harness seams resolved
#:   __os/modalities    which models read images -- `llm.models` strips
#:                      `inputModalities` on the wire, so the only place that
#:                      can answer is the process holding the composed seam
#:   hook/              inbound webhooks into an app that declared ingress
#:
#: Everything else under the mount is answered here, in Python. The list is
#: explicit rather than a pattern so that adding a Python route never
#: accidentally forwards it, and adding a harness route is a visible decision.
HARNESS_PATHS = (
    "__os/invoke", "__os/apps", "__os/state", "__os/market",
    "__os/capabilities", "__os/modalities",
)
HARNESS_PREFIXES = ("__os/market/", "hook/")


def belongs_to_harness(rel: str) -> bool:
    return rel in HARNESS_PATHS or rel.startswith(HARNESS_PREFIXES)


def identity_headers(caller) -> dict[str, str]:
    """Hand the caller's identity to the harness.

    Identity is Python's job now. The harness used to derive it from its own
    session cookie; it no longer has one, because the browser's cookie belongs
    to this process. So the caller is forwarded explicitly, and the Node side
    accepts it *only* from loopback — see web-os/os/lib/auth.js.

    The JWT travels because the plugins forward it to PostgREST, where the
    database verifies it against its own key on every request. That is what
    makes this safe: a forged header buys nothing, because the credential is
    checked by the thing that owns the data rather than by whoever passed it on.
    """
    if caller is None:
        return {}
    return {
        # A guest has no user, no workspace and no JWT, which is indistinguishable
        # from a malformed identity unless it is NAMED. Without this header the
        # harness refuses the request outright and a guest gets the desktop shell
        # with a dead agent — the failure this door was opened to avoid.
        "x-magna-guest": "1" if getattr(caller, "guest", False) else "",
        "x-magna-user": caller.user_id or "",
        "x-magna-email": caller.email or "",
        "x-magna-workspace": caller.workspace_id or "",
        "x-magna-jwt": caller.jwt or "",
    }


@router.api_route(
    "/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]
)
async def agent_plane(path: str, request: Request):
    """Forward one request to the harness, streaming the response back.

    Streaming rather than buffering because `/api/respond` is a long-lived
    server-sent stream: reading it to completion before replying would hold the
    entire agent turn in memory and deliver it in one lump at the end, which is
    the difference between a reply that types itself out and one that appears
    after ninety seconds of nothing.
    """
    base = request.app.state.magna.settings.harness_url.rstrip("/")
    url = f"{base}/api/{path}"
    client: httpx.AsyncClient = request.app.state.harness_client

    req = client.build_request(
        request.method,
        url,
        params=request.query_params,
        headers=_to_harness(request.headers.items(), base),
        content=request.stream(),
    )
    try:
        upstream = await client.send(req, stream=True)
    except httpx.ConnectError:
        return JSONResponse(
            {
                "ok": False,
                "error": "The agent runtime is not reachable. Start it with "
                "`bash harness/scripts/dsh.sh start` — it serves chat, tools and terminals.",
            },
            status_code=503,
        )
    except httpx.HTTPError as e:
        return JSONResponse({"ok": False, "error": f"agent runtime: {e}"}, status_code=502)

    if request.method == "HEAD":
        await upstream.aclose()
        return Response(status_code=upstream.status_code, headers=_clean(upstream.headers.items()))

    async def body():
        try:
            async for chunk in upstream.aiter_raw():
                yield chunk
        finally:
            await upstream.aclose()

    return StreamingResponse(
        body(),
        status_code=upstream.status_code,
        headers=_clean(upstream.headers.items()),
        media_type=upstream.headers.get("content-type"),
    )


async def call_harness(request: Request, rel: str, caller, payload: dict) -> dict:
    """Call one harness route from THIS process, server to server.

    Used by the .magna upload, which is two operations the user thinks of as
    one: unpack the bytes (here, because Python has zipfile) and mount the app
    (there, because that is where the fibers live). Doing the second hop from
    the browser would leave an unpacked directory with no install whenever a tab
    closed, and would give one user action two places to fail.

    Goes through ``_to_harness`` for the same reason every other hop does: dsh
    refuses a cross-origin caller with a bare 403, and a 403 here would read as
    an authentication problem rather than a header one.
    """
    st = request.app.state.magna
    base = st.settings.harness_url.rstrip("/")
    url = f"{base}{st.settings.mount}/{rel}"
    client: httpx.AsyncClient = request.app.state.harness_client

    headers = _to_harness(request.headers.items(), base)
    headers.update(identity_headers(caller))
    headers["content-type"] = "application/json"
    # The request's own body length belongs to the upload we just consumed.
    headers.pop("content-length", None)

    r = await client.post(url, json=payload, headers=headers, timeout=180.0)
    try:
        body = r.json()
    except ValueError:
        body = {"ok": False, "error": (r.text or "")[:400]}
    if not isinstance(body, dict):
        body = {"ok": False, "error": "the agent runtime answered with something unexpected"}
    body.setdefault("ok", r.is_success)
    return body


async def forward_to_harness(request: Request, rel: str, caller) -> Response:
    """Forward one `<mount>/…` request that the harness still owns.

    Reached from the catch-all in main.py rather than registered as its own
    route, because the set of harness-owned paths is data (``HARNESS_PATHS``)
    and turning data into a dozen decorators is how the two lists drift apart.
    """
    st = request.app.state.magna
    base = st.settings.harness_url.rstrip("/")
    url = f"{base}{st.settings.mount}/{rel}"
    client: httpx.AsyncClient = request.app.state.harness_client

    headers = _to_harness(request.headers.items(), base)
    headers.update(identity_headers(caller))

    try:
        upstream = await client.request(
            request.method,
            url,
            params=request.query_params,
            headers=headers,
            content=await request.body(),
        )
    except httpx.ConnectError:
        return JSONResponse(
            {
                "ok": False,
                "error": "The agent runtime is not running, so apps cannot be reached. "
                "Start it with `bash harness/scripts/dsh.sh start`.",
            },
            status_code=503,
        )
    except httpx.HTTPError as e:
        return JSONResponse({"ok": False, "error": f"agent runtime: {e}"}, status_code=502)

    return Response(
        content=upstream.content,
        status_code=upstream.status_code,
        headers=_clean(upstream.headers.items()),
        media_type=upstream.headers.get("content-type"),
    )


@router.websocket("/api/events.mux")
async def events_mux(ws: WebSocket):
    """Bridge the event multiplexer.

    Both directions run concurrently and either closing ends the pair — a
    one-directional pump leaves a half-open socket that the browser reports as a
    working connection which never delivers anything.
    """
    st = ws.app.state.magna
    base = st.settings.harness_url.rstrip("/")
    upstream_url = base.replace("http://", "ws://").replace("https://", "wss://") + "/api/events.mux"

    # The HTTP guard is BaseHTTPMiddleware, which never sees a websocket scope —
    # so without this check the socket is the one unguarded way into the agent
    # plane, and it is the way that carries every streamed token. Closed before
    # accept, so a signed-out client gets a refusal rather than a socket that
    # opens and then delivers nothing.
    if st.identity is not None and st.identity.get(ws.cookies.get(COOKIE)) is None:
        await ws.close(code=1008, reason="not signed in")
        return

    await ws.accept()
    try:
        # Same fence, same rewrite as the HTTP path: the harness refuses a
        # cross-origin upgrade, and from :3081 the browser's :3080 origin IS
        # cross-origin. Forwarding it unchanged fails the handshake, and the
        # symptom is a chat window that connects and never receives a token.
        async with websockets.connect(
            upstream_url,
            origin=base,  # type: ignore[arg-type]
            additional_headers={"cookie": ws.headers.get("cookie", "")},
            open_timeout=5,
            max_size=None,
        ) as upstream:

            async def to_upstream() -> None:
                while True:
                    msg = await ws.receive_text()
                    await upstream.send(msg)

            async def to_browser() -> None:
                async for msg in upstream:
                    if isinstance(msg, bytes):
                        await ws.send_bytes(msg)
                    else:
                        await ws.send_text(msg)

            done, pending = await asyncio.wait(
                [asyncio.create_task(to_upstream()), asyncio.create_task(to_browser())],
                return_when=asyncio.FIRST_COMPLETED,
            )
            for task in pending:
                task.cancel()
    except WebSocketDisconnect:
        pass
    except (OSError, websockets.WebSocketException):
        # The harness is down. Closing with a code the browser can see beats
        # leaving the socket hanging: mv-dsh.js retries on close and would
        # otherwise wait forever on a connection that will never open.
        await ws.close(code=1011, reason="agent runtime unreachable")
    finally:
        try:
            await ws.close()
        except RuntimeError:
            pass  # already closed
