"""Serving the desktop itself: the Console, its vendored assets, and each app's
browser half.

Two details here are load-bearing rather than cosmetic, both inherited from the
Node original because the Console depends on them byte-for-byte:

  1. ``<mount>`` REDIRECTS to ``<mount>/console/`` rather than serving. A page
     served at a path with no trailing slash resolves its relative URLs against
     the parent, so every ``app-docs.html`` would become ``/app-docs.html``.

  2. The Console is served at ``<mount>/console/`` exactly. The file references
     its siblings relatively (``app-docs.html``) and Monaco as
     ``../vendor/monaco/``. At that depth both resolve; one level up or down and
     both break. So the 1 MB file is served unedited.

── The guard ────────────────────────────────────────────────────────────────
:func:`needs_session` is written as a deny-by-default list of what is PUBLIC
rather than a list of what is protected. A route added next month is guarded
automatically; with the polarity the other way it would be EXPOSED
automatically, and nothing would say so.
"""

from __future__ import annotations

import mimetypes
from pathlib import Path

from fastapi.responses import FileResponse, PlainTextResponse, Response

#: The shell's own static files. Not a list of what is safe to leak — these
#: carry no data at all — but of what the sign-in page needs in order to BE a
#: sign-in page.
#:
#: mv-dsh.js is on it because leaving it off broke the desktop in a way that
#: looked like an application bug: the Console pulls it in with a plain
#: <script src>, a 401 leaves window.MVDsh undefined, and since signing in does
#: not reload the page, the model picker never appeared until someone pressed
#: refresh. Guarding a static script guards nothing — every call it makes is
#: guarded on its own.
SHELL_FILES = frozenset({"mv-dsh.js", "app.js"})

#: Reached with an Authorization header instead of a cookie, by services that
#: have no session. Not unguarded — the handler requires a bearer token and
#: proves it against the database — but the cookie guard must not refuse them
#: before they get there.
BEARER_ROUTES = frozenset({"__os/scope-token"})


def needs_session(rel: str) -> bool:
    if rel in ("", "console"):
        return False  # redirects to the shell
    if rel.startswith("console/"):
        return False  # the shell: it holds the form
    if rel.startswith(("vendor/", "assets/")):
        return False
    if rel in SHELL_FILES:
        return False
    # Identity guards ITSELF, route by route. `login` and `signup` must be
    # reachable signed out or there is no way to sign in at all; `me`,
    # `workspace` and `logout` each check the session in their own handler and
    # return a 401 that means "you are signed out" rather than one that means
    # "this route is closed". Guarding the whole prefix here made the login
    # endpoint answer "not signed in" to somebody trying to sign in.
    if rel.startswith("auth/"):
        return False
    if rel.startswith("hook/"):
        return False  # app ingress: the app authenticates it
    if rel in BEARER_ROUTES:
        return False  # guarded by the bearer token instead
    return True


def serve_from(root: Path, rel: str) -> Response:
    """Serve one file from a root, refusing anything that escapes it.

    ``resolve()`` on both sides and a prefix check, rather than string surgery
    on ``..``: containment is the property actually wanted, and a path filter
    that looks strict is one encoding away from letting something through.
    """
    root = root.resolve()
    try:
        target = (root / rel).resolve()
    except OSError:
        return PlainTextResponse("bad request", status_code=400)
    if target != root and root not in target.parents:
        return PlainTextResponse("forbidden", status_code=403)
    if not target.is_file():
        return PlainTextResponse("not found", status_code=404)
    media, _ = mimetypes.guess_type(target.name)
    return FileResponse(
        target,
        media_type=media or "application/octet-stream",
        # The Console is edited constantly during development and cached
        # aggressively by browsers otherwise; a stale desktop reads as a bug in
        # whatever was just changed.
        headers={"cache-control": "no-store"},
    )
