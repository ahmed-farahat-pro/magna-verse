"""
Vercel entrypoint for the MagnaVERSE backend.

Vercel's Python runtime looks for `app` in this module and serves it as ASGI.
Everything else lives in `backend/app` unchanged — this file exists to make the
import work and to fail loudly when the deployment is misconfigured, rather
than serving a backend that comes up without a login.

WHAT WORKS HERE and what does not, stated plainly because the difference is
invisible until someone tries it:

  works        auth (Supabase GoTrue), folders, documents, app data, scope
               tokens — every route that is Python talking to Postgres
  does NOT     the agent plane. /api/* proxies to dsh, a long-running Node
               process, and /api/events.mux is a WebSocket. Serverless
               functions cannot hold either. Chat, streaming, tool calls,
               approvals and terminals stay dark until dsh is hosted somewhere
               that keeps a process alive.

The desktop is deliberately not crippled to hide that: the Console already
degrades to "service down" when the harness is unreachable, which is the honest
signal.
"""

import os
import sys
from pathlib import Path

# backend/ is a sibling of api/, and Vercel does not add it to the path.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

_REQUIRED = ("SUPABASE_URL", "SUPABASE_ANON_KEY", "MAGNA_SESSION_SECRET")
_missing = [k for k in _REQUIRED if not os.environ.get(k)]
if _missing:
    # Raised at import, which Vercel surfaces as a build/function error with
    # this text. A backend that starts without these serves a sign-in form
    # that can never succeed, and the reason is nowhere.
    raise RuntimeError(
        "Missing environment variables: " + ", ".join(_missing) +
        ". Set them in the Vercel project settings. MAGNA_SESSION_SECRET must "
        "be at least 32 characters and must NOT change between deployments — "
        "changing it signs everybody out."
    )

# Sessions cannot live in memory here; see backend/app/statelessauth.py.
os.environ.setdefault("MAGNA_SESSION_STORE", "cookie")

from app.main import app  # noqa: E402

__all__ = ["app"]
