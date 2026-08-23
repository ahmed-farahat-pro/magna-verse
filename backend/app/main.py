"""The MagnaVERSE backend.

Owns identity, the knowledge base, folders, app data, tasks, scope tokens, and
the desktop's own files. The agent plane is forwarded to the DeepSeek Harness —
see :mod:`app.proxy` for why that boundary is where it is.

Mounted at ``/desktop`` so the Console, which is served unedited, finds
everything exactly where it looked before.
"""

from __future__ import annotations

import contextlib
from typing import Annotated, AsyncIterator

import httpx
from fastapi import Cookie, Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, PlainTextResponse, RedirectResponse, Response
from starlette.middleware.base import BaseHTTPMiddleware

from .config import get_settings
from .deps import MaybeCallerDep, StateDep, build_state, state_of
from .postgrest import PostgrestError, close_client
from .proxy import belongs_to_harness, forward_to_harness
from .proxy import router as proxy_router
from .routers import auth, collections, data, documents, market, osinfo
from .sessions import COOKIE, forwarded_caller
from .shell import needs_session, serve_from


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    app.state.magna = build_state(settings)
    # A client with no timeout, deliberately, and only for the harness: an agent
    # turn legitimately runs for minutes, and a timeout here would cut a reply
    # off mid-sentence and report it as a network fault.
    app.state.harness_client = httpx.AsyncClient(timeout=None)

    print(f"[magna-api] identity {'enabled' if settings.auth_enabled else 'OFF (single-user mode)'}")
    print(f"[magna-api] scope tokens {'enabled' if settings.scope_enabled else 'OFF (set MAGNA_SCOPE_SECRET)'}")
    print(f"[magna-api] agent plane → {settings.harness_url}")
    print(f"[magna-api] desktop at http://{settings.host}:{settings.port}{settings.mount}/")
    try:
        yield
    finally:
        await app.state.harness_client.aclose()
        await close_client()


app = FastAPI(
    title="MagnaVERSE backend",
    version="0.1.0",
    summary="Identity, the knowledge base, folders, app data and scope tokens.",
    lifespan=lifespan,
    # The desktop is not a public API and the harness is on loopback; the docs
    # are useful and cost nothing, so they stay.
    docs_url="/docs",
    openapi_url="/openapi.json",
)


class SessionGuard(BaseHTTPMiddleware):
    """Deny-by-default for everything under the mount.

    Placed as middleware rather than a dependency on each route so that a route
    added without one is still guarded. That polarity is the whole point: the
    failure mode of forgetting a dependency is an open endpoint, and the failure
    mode of forgetting to add a path to :func:`needs_session` is a 401 somebody
    notices immediately.

    Serving the shell is not serving the system. A signed-out visitor gets a page
    with a form and nothing behind it.
    """

    async def dispatch(self, request: Request, call_next):
        st = request.app.state.magna
        mount = st.settings.mount
        path = request.url.path

        # The agent plane, guarded too.
        #
        # This is not where it started. `/api` was forwarded unguarded, which
        # left `settings.describe` and — much worse — `credentials.set`
        # answering with no credential at all: anyone who could reach this port
        # could write an API key into the harness. Under dsh alone that surface
        # was loopback-only and stated as a known reduction; putting a front
        # door in front of it and then not closing it is a different thing, and
        # the docstring in proxy.py claimed a check that was not being made.
        #
        # Safe to close because the client already expects it: a signed-out boot
        # logs "MVDsh.init deferred" and rebuilds the picker on MVDsh.refresh()
        # after sign-in. A sign-in screen has no business listing models anyway.
        if st.identity is not None and path.startswith("/api"):
            if st.identity.get(request.cookies.get(COOKIE)) is None:
                peer = request.client.host if request.client else None
                if forwarded_caller(peer, request.headers) is None:
                    return JSONResponse({"ok": False, "error": "not signed in"}, status_code=401)

        if st.identity is not None and path.startswith(mount):
            rel = path[len(mount) :].lstrip("/")
            if needs_session(rel) and st.identity.get(request.cookies.get(COOKIE)) is None:
                # A cookie OR an identity relayed from the harness over
                # loopback. Checking the cookie alone would refuse every
                # callback a plugin host half makes for app data — the exact
                # mirror of the bug on the Node side of this seam.
                peer = request.client.host if request.client else None
                if forwarded_caller(peer, request.headers) is None:
                    return JSONResponse({"ok": False, "error": "not signed in"}, status_code=401)

        # The knowledge plane, mounted at the root like /api, so the guard has
        # to name it too. Every /ai data route also carries WorkspaceDep — this
        # is the belt to that braces, here for the same reason as the mount:
        # a route added tomorrow without the dependency must not be open.
        # /ai/health is the one public exception: it answers "is the knowledge
        # service configured" with no data, and the Brain app shows that
        # status to a signed-out desktop as well.
        if st.identity is not None and path.startswith("/ai") and path != "/ai/health":
            if st.identity.get(request.cookies.get(COOKIE)) is None:
                peer = request.client.host if request.client else None
                if forwarded_caller(peer, request.headers) is None:
                    return JSONResponse({"ok": False, "error": "not signed in"}, status_code=401)
        return await call_next(request)


app.add_middleware(SessionGuard)


@app.exception_handler(PostgrestError)
async def _postgrest_error(request: Request, exc: PostgrestError) -> JSONResponse:
    """A database refusal is the caller's answer, not a 500.

    Letting these become unhandled would turn "your session expired" into an
    internal server error, which sends someone looking for a bug in the backend
    when the fix is to sign in again.
    """
    return JSONResponse({"ok": False, "error": exc.message}, status_code=exc.status)


@app.exception_handler(RequestValidationError)
async def _validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    first = exc.errors()[0] if exc.errors() else {}
    field = ".".join(str(p) for p in first.get("loc", ())[1:]) or "the request"
    return JSONResponse(
        {"ok": False, "error": f"{field}: {first.get('msg', 'is not valid')}"}, status_code=400
    )


settings = get_settings()
MOUNT = settings.mount

# The agent plane sits at /api, NOT under the mount — the Console calls it at
# the server root, exactly as the harness serves it.
app.include_router(proxy_router)

# The knowledge plane, likewise at the root: the browser (Brain app) fetches
# /ai/* on the same origin, and the router mints-and-forwards privately.
from .routers import ai as ai_router  # noqa: E402  (placed for readability)

app.include_router(ai_router.router)

# ORDER MATTERS, and it is the only thing making the .magna upload reachable.
#
# The `__os/{rest:path}` catch-all registered below FULLY MATCHES
# `__os/market/upload` and forwards it to dsh, and Starlette takes the first
# full match. So market.router must be included HERE, before it. The
# alternative — carving `market/upload` out of belongs_to_harness() — would be
# a second source of truth about which paths the harness owns, and the two
# would drift. test_market_upload.py asserts the resolution rather than
# trusting this comment.
for r in (auth.router, collections.router, documents.router, data.router,
          market.router, osinfo.router):
    app.include_router(r, prefix=MOUNT)


@app.api_route(
    f"{MOUNT}/__os/{{rest:path}}",
    methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    include_in_schema=False,
)
async def os_bus(rest: str, request: Request, caller: MaybeCallerDep) -> Response:
    """The `__os/*` paths the harness still owns.

    Declared after the Python routers so FastAPI matches those first: an exact
    path always beats a catch-all, so `__os/documents` and `__os/collections`
    are answered here in Python and only `__os/invoke`, `__os/apps`,
    `__os/state`, `__os/market` and `__os/capabilities` fall through to the
    harness. Anything else is a 404 rather than a silent forward — a typo'd
    route that quietly proxies is a route nobody can debug.
    """
    rel = f"__os/{rest}"
    if not belongs_to_harness(rel):
        return JSONResponse({"ok": False, "error": f"no such route: {rel}"}, status_code=404)
    return await forward_to_harness(request, rel, caller)


@app.api_route(f"{MOUNT}/hook/{{rest:path}}", methods=["GET", "POST", "PUT"], include_in_schema=False)
async def app_ingress(rest: str, request: Request) -> Response:
    """`<mount>/hook/<appId>/…` — an inbound call into an app that declared ingress.

    Deliberately NOT behind the session guard: a webhook that only accepted
    signed-in callers could only ever be called by the desktop itself, which is
    not a webhook. The authority is the app's own secret, checked by the app —
    so no caller is forwarded here, because there is no caller to forward.
    """
    return await forward_to_harness(request, f"hook/{rest}", None)


@app.get("/healthz", include_in_schema=False)
async def healthz(st: StateDep):
    """Liveness plus the two facts worth knowing about a running instance."""
    return {
        "ok": True,
        "identity": st.identity is not None,
        "scopeTokens": st.scope.enabled,
        "harness": st.settings.harness_url,
    }


@app.get("/healthz/database", include_in_schema=False)
async def healthz_database(st: StateDep):
    """Whether sign-in can work — separate from /healthz, and deliberately so.

    The platform polls /healthz every few seconds to decide whether to keep the
    container; putting a Supabase round-trip in that path makes an unrelated
    outage look like a dead app and takes the deployment down with it. This is
    the same question asked on demand, by a person who is debugging.
    """
    if st.identity is None:
        return {"ok": False, "problem": "no-identity",
                "detail": "SUPABASE_URL / SUPABASE_ANON_KEY are not set."}
    return await st.identity.preflight()


# ---- the desktop's own files ----------------------------------------------
# Declared last so the API routes above win. Ordering matters: a catch-all
# registered first would swallow /desktop/__os/apps and serve a 404 page.


@app.get(MOUNT, include_in_schema=False)
@app.get(f"{MOUNT}/", include_in_schema=False)
@app.get(f"{MOUNT}/console", include_in_schema=False)
async def desktop_root() -> RedirectResponse:
    return RedirectResponse(f"{MOUNT}/console/", status_code=302)


@app.get(f"{MOUNT}/console/", include_in_schema=False)
async def console_index(st: StateDep) -> Response:
    return serve_from(st.settings.repo_root / "web-os" / "apps", "app-7-console.html")


@app.get(f"{MOUNT}/console/{{path:path}}", include_in_schema=False)
async def console_files(path: str, st: StateDep) -> Response:
    if path in ("", "index.html"):
        path = "app-7-console.html"
    return serve_from(st.settings.repo_root / "web-os" / "apps", path)


@app.get(f"{MOUNT}/vendor/{{path:path}}", include_in_schema=False)
async def vendor_files(path: str, st: StateDep) -> Response:
    return serve_from(st.settings.repo_root / "web-os" / "vendor", path)


@app.get(f"{MOUNT}/plugins/{{app_id}}/{{path:path}}", include_in_schema=False)
async def plugin_files(app_id: str, path: str, st: StateDep) -> Response:
    """Each installed app serves its browser half from its own package directory.

    Nothing is copied or bundled; the path is derived from the app id, so
    uninstalling the plugin takes the route away with it. ``app_id`` is checked
    against the registry rather than joined straight onto a path — a caller
    supplying ``../../`` would otherwise be describing a directory traversal.
    """
    root = osinfo.client_root_for(st, app_id)
    if root is None or not path:
        return PlainTextResponse("not found", status_code=404)
    return serve_from(root, path)


@app.get(f"{MOUNT}/{{path:path}}", include_in_schema=False)
async def shell_files(
    path: str,
    st: StateDep,
    mv_session: Annotated[str | None, Cookie(alias=COOKIE)] = None,
) -> Response:
    """The shell's own scripts, from the OS package's public directory."""
    return serve_from(st.settings.repo_root / "web-os" / "os" / "public", path or "index.html")
