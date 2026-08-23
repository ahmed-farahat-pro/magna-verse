"""``<mount>/__os/market/upload`` — install an app from a ``.magna`` file.

── Why this route is in Python and not in the harness ───────────────────────
``__os/market/`` is already a proxied prefix, so a route added on the Node side
would need no backend change at all. It is here anyway, because the harness has
no way to read a zip: Node ships no unpacker, the OS plugin's dependency story
is peer-dependencies-plus-symlinks, and the two ways out — hand-rolling a
central-directory parser, or shelling out to the Python already in this
container — are both worse than putting the work where the standard library
already has ``zipfile``.

So it splits at the seam the proxy already describes. **Bytes become a
directory here. A directory becomes a running app there.** The second half is
the existing Install path, called over loopback, unchanged.

── Route ordering is load-bearing ───────────────────────────────────────────
``main.py`` registers an ``__os/{rest:path}`` catch-all that FULLY MATCHES
``market/upload`` and forwards it to dsh. Starlette takes the first full match,
so this router only runs because it is included *before* that catch-all. That
is invisible in the source and would break silently on a reorder, which is why
``test_market_upload.py`` asserts the resolution rather than trusting it.

── What this route does not do ──────────────────────────────────────────────
It does not review anything. There is no approval gate in this version, and the
app it installs runs inside the harness process with the access the harness has.
``permissions.grant``/``deny`` in a manifest are a declaration its author makes
to a reader; nothing enforces them. The Marketplace confirm sheet says so in
those words, and it is said here too so the next person reading this route does
not have to infer it from the absence of a check.
"""

from __future__ import annotations

import json
import shutil
import uuid
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from ..bundle import (
    MAX_UPLOAD,
    MagnaBundleError,
    install_dir,
    open_bundle,
    safe_extract,
    staging_dir,
    swap_into_place,
)
from ..deps import MaybeCallerDep, StateDep
from ..proxy import call_harness
from .osinfo import catalogue

router = APIRouter(prefix="/__os/market", tags=["market"])


def _refuse(message: str, status: int) -> JSONResponse:
    return JSONResponse({"ok": False, "error": message}, status_code=status)


async def _read_body(request: Request) -> bytes:
    """The bundle bytes, from either shape of request.

    Two shapes are accepted deliberately. ``multipart/form-data`` is what a
    browser's ``FormData`` sends. A raw ``application/zip`` body needs no
    multipart parser at all, which is what makes this route reachable with
    ``curl --data-binary`` from a machine that has not run ``uv sync`` — and
    that is the path the documentation tells people to try first when the UI is
    not behaving.

    The cap is enforced twice: once on the declared length, so an oversized
    request is refused before its body is read, and once while reading, because
    a declared length is a claim.
    """
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_UPLOAD:
        raise MagnaBundleError(
            f"The upload is larger than {MAX_UPLOAD // (1024 * 1024)} MB.", status=413
        )

    ctype = (request.headers.get("content-type") or "").lower()
    if ctype.startswith("multipart/form-data"):
        form = await request.form()
        try:
            for value in form.values():
                read = getattr(value, "read", None)
                if read is None:
                    continue
                data = await read()
                if len(data) > MAX_UPLOAD:
                    raise MagnaBundleError(
                        f"The upload is larger than {MAX_UPLOAD // (1024 * 1024)} MB.",
                        status=413,
                    )
                return data
        finally:
            await form.close()
        raise MagnaBundleError("The form carried no file.")

    chunks: list[bytes] = []
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > MAX_UPLOAD:
            raise MagnaBundleError(
                f"The upload is larger than {MAX_UPLOAD // (1024 * 1024)} MB.", status=413
            )
        chunks.append(chunk)
    if not chunks:
        raise MagnaBundleError("The request carried no body.")
    return b"".join(chunks)


def _existing_package_name(dest: Path) -> str | None:
    try:
        return json.loads((dest / "package.json").read_text(encoding="utf-8")).get("name")
    except (OSError, ValueError, AttributeError):
        return None


@router.post("/upload")
async def upload(request: Request, st: StateDep, caller: MaybeCallerDep):
    # Guarded with SessionGuard's polarity, not require_caller's.
    #
    # `require_caller` raises 401 whenever there is no caller, and "no caller"
    # is the NORMAL state in single-user mode — no Supabase, no cookie, a
    # developer on a laptop. Using it here would make the feature unusable in
    # precisely the setup it exists to be demonstrated in. So refuse only when
    # identity is configured and absent, which is what main.py's middleware
    # already does for every other route under the mount.
    if st.identity is not None and caller is None:
        return _refuse("not signed in", 401)
    if caller is not None and getattr(caller, "guest", False):
        return _refuse(
            "Guest mode: installing an app runs its code on this server, which needs an account.",
            403,
        )

    repo_root: Path = st.settings.repo_root
    staged: Path | None = None

    try:
        raw = await _read_body(request)
        bundle = open_bundle(raw, repo_root)
        dest = install_dir(repo_root, bundle.app_id)

        # Two collisions, both 409 rather than 400: the file is fine, and it is
        # the deployment that makes it unacceptable.
        clash = next(
            (i for i in catalogue(repo_root) if i["appId"] == bundle.app_id), None
        )
        if clash and Path(clash["dir"]).resolve() != dest.resolve():
            raise MagnaBundleError(
                f'Another app installed here already claims the id "{bundle.app_id}" '
                f'({clash["pkg"]}). The id is how the desktop, the agent and the asset route '
                "all find an app; two of them cannot share one.",
                status=409,
            )

        # The package name is the profile dependency key and the key the live
        # fiber map uses. Letting it change under a stable app id would orphan
        # the running copy from the thing that means to replace it.
        old_name = _existing_package_name(dest) if dest.exists() else None
        if old_name and old_name != bundle.pkg_name:
            raise MagnaBundleError(
                f'"{bundle.app_id}" is already installed as package {old_name}, and this bundle '
                f"calls itself {bundle.pkg_name}. Renaming the package under one app id orphans "
                "the running copy — remove the old one first.",
                status=409,
            )

        staged = staging_dir(repo_root, uuid.uuid4().hex)
        safe_extract(bundle.zf, bundle.members, staged)
        upgraded = swap_into_place(staged, dest)
        staged = None  # the rename consumed it

    except MagnaBundleError as exc:
        return _refuse(str(exc), exc.status)
    finally:
        if staged is not None:
            shutil.rmtree(staged, ignore_errors=True)

    # Bytes are on disk. Now ask the harness to link and mount it — the same
    # call the Install button makes, with the same target shape (a directory).
    try:
        result = await call_harness(
            request, "__os/market/install", caller,
            {"target": str(dest), "reload": upgraded},
        )
    except Exception as exc:  # noqa: BLE001 — the harness being down is expected
        # Deliberately not a failure. The app is unpacked, and the catalogue
        # will list it as `available` with an Install button, which is an
        # existing and correct state. Reporting an error for work that
        # succeeded would send someone to debug the upload.
        return {
            "ok": True, "installed": False, "upgraded": upgraded,
            "appId": bundle.app_id, "pkg": bundle.pkg_name, "version": bundle.version,
            "dir": str(dest),
            "message": "Unpacked, but the agent runtime did not answer, so it is not running "
                       "yet. Install it from the Marketplace once it is back.",
            "detail": str(exc),
        }

    installed = bool(result.get("ok"))

    # Do NOT fall through to a cheerful default when the harness said no.
    #
    # The first version of this did, and reported "Installed and running" beside
    # `installed: false` — the same shape of lie this whole feature exists to
    # remove from the install path. If the mount failed, the message is the
    # reason it failed, and the app is on disk waiting to be installed by hand.
    if installed:
        message = result.get("message") or (
            "Updated and reloaded." if upgraded else "Installed and running."
        )
    else:
        why = result.get("message") or result.get("error") or "the agent runtime refused it"
        message = (
            f"Unpacked to {dest.name}, but it is not running: {why}. "
            "It is in the Marketplace as available — install it from there."
        )

    return {
        "ok": True,
        "installed": installed,
        "upgraded": upgraded,
        "appId": bundle.app_id,
        "pkg": bundle.pkg_name,
        "version": bundle.version,
        "dir": str(dest),
        "live": bool(result.get("live")),
        "message": message,
        "harness": result,
    }
