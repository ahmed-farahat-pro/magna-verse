"""
Vercel entrypoint for the MagnaVERSE backend.

Vercel's Python runtime looks for `app` in this module and serves it as ASGI.
Everything else lives in `backend/app` unchanged.

WHAT WORKS HERE and what does not, because the difference is invisible until
someone tries it:

  works        auth (Supabase GoTrue), folders, documents, app data, scope
               tokens — every route that is Python talking to PostgREST
  does NOT     the agent plane. /api/* proxies to dsh, a long-running Node
               process, and /api/events.mux is a WebSocket. Serverless
               functions hold neither. Chat, streaming, tool calls, approvals
               and terminals stay dark until dsh has a host that keeps a
               process alive.

── on failing usefully ──────────────────────────────────────────────────────
This module used to `raise` when a variable was missing. That is correct in
spirit and useless in practice: Vercel turns an import-time exception into a
bare 500 on every route, so a forgotten environment variable looks exactly like
a crashed application, and the only way to tell them apart is to go and read
the function logs.

So a missing variable now serves a small diagnostic app instead — same 503 on
every route, but it SAYS which variable is missing, in the browser, where the
person who can fix it is already looking.
"""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

REQUIRED = {
    "SUPABASE_URL": "Your project URL, e.g. https://<ref>.supabase.co",
    "SUPABASE_ANON_KEY": "The anon public key — the long eyJhbGci… JWT, NOT the "
                         "service_role one and NOT sb_secret_…",
    "MAGNA_SESSION_SECRET": "At least 32 characters. Generate once and never change "
                            "it: python3 -c 'import secrets; print(secrets.token_urlsafe(48))'",
}

missing = [k for k in REQUIRED if not (os.environ.get(k) or "").strip()]
short = ("MAGNA_SESSION_SECRET" not in missing
         and len(os.environ.get("MAGNA_SESSION_SECRET", "")) < 32)

# Sessions cannot live in memory here — each invocation may be a fresh
# instance. See backend/app/statelessauth.py.
os.environ.setdefault("MAGNA_SESSION_STORE", "cookie")

if missing or short:
    from fastapi import FastAPI
    from fastapi.responses import JSONResponse, HTMLResponse

    problems = [f"{k} is not set — {REQUIRED[k]}" for k in missing]
    if short:
        problems.append(
            "MAGNA_SESSION_SECRET is shorter than 32 characters. A short secret "
            "is a forgeable session; the app refuses to run with one."
        )

    app = FastAPI(title="MagnaVERSE — not configured")

    @app.get("/{path:path}")
    @app.post("/{path:path}")
    async def not_configured(path: str):
        """Every route, same answer: what to set and where."""
        if path.startswith(("healthz", "desktop/auth", "desktop/__os", "api/")):
            return JSONResponse(
                {"ok": False, "error": "not configured", "missing": problems},
                status_code=503,
            )
        rows = "".join(f"<li><code>{p}</code></li>" for p in problems)
        return HTMLResponse(
            "<title>MagnaVERSE — not configured</title>"
            "<style>body{font:16px/1.6 system-ui;max-width:44rem;margin:8vh auto;"
            "padding:0 1.5rem;color:#111}code{background:#f1f3f2;padding:.1em .4em;"
            "border-radius:4px;font-size:.9em}li{margin:.6rem 0}</style>"
            "<h1>Not configured</h1>"
            "<p>The backend deployed, but it cannot start until these are set in "
            "<b>Vercel → Settings → Environment Variables</b>, for the "
            "<b>Production</b> environment:</p>"
            f"<ul>{rows}</ul>"
            "<p>Then <b>redeploy</b> — Vercel does not apply new variables to an "
            "existing deployment.</p>",
            status_code=503,
        )
else:
    from app.main import app  # noqa: E402

__all__ = ["app"]
