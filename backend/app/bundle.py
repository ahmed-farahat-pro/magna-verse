"""The ``.magna`` container: reading it, refusing it, and unpacking it safely.

A ``.magna`` is a plain-text header line, a JSON manifest, and a ZIP payload::

    MAGNA/1 <byte-length-of-json>\\n
    {"format":1,"appId":"notes","package":"@acme/app-notes", ...}
    <zip bytes>

── Why a header at all, when the manifest is already inside the zip ─────────
So the browser can read it before the file leaves the laptop. The Marketplace
promises "Scopes are shown BEFORE the confirm. You agree to what you read", and
with no review gate the code has already executed by the time a server could
answer — so upload-then-report is not a smaller version of that promise, it is
the opposite of it. Reading this header costs ``file.slice(0,4096).text()`` and
one ``JSON.parse``; reading a zip in the browser costs a zip library.

**The header is convenience and never authority.** Every field is re-derived
from ``package.json`` inside the payload and a disagreement is a rejection. It
is written by whoever built the file, which makes it exactly as trustworthy as
a request body — the same reason ``caller`` comes from the cookie and never the
body, and ``appId`` from the registration and never the argument.

── Why the payload is a zip ─────────────────────────────────────────────────
``zipfile`` is in the standard library and this is the process that has Python
in it. The alternative was tar.gz so the Node side could read it with ``zlib``,
but the Node side does not read it: unpacking happens here, and mounting
happens there.

Nothing in this module imports FastAPI or Pydantic. It is the part that must be
testable — and auditable — without standing up an application.
"""

from __future__ import annotations

import io
import json
import re
import shutil
import stat
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable

# ── limits ───────────────────────────────────────────────────────────────────
# Every one of these is a refusal, not a truncation. A bundle that installs
# with some of its files missing is worse than one that never installs.

#: The whole upload. Starlette has no global body cap, so without this a single
#: POST fills the container disk and the symptom is the deployment dying rather
#: than a request failing.
MAX_UPLOAD = 16 * 1024 * 1024
#: The header line plus its JSON. Generous — a manifest is a few hundred bytes.
MAX_HEADER = 64 * 1024
MAX_MEMBERS = 2000
MAX_UNCOMPRESSED = 64 * 1024 * 1024
#: Compressed-to-uncompressed. Real source trees land around 3:1; 1000:1 is a
#: file of zeroes pretending to be a program.
MAX_RATIO = 1000
MAX_PATH_DEPTH = 12
MAX_NAME_LEN = 255

APP_ID = re.compile(r"^[a-z][a-z0-9-]{1,63}$")
#: npm's own rule, minus the scoped/unscoped length quibbles nobody hits.
PKG_NAME = re.compile(r"^(@[a-z0-9][a-z0-9-]*/)?[a-z0-9][a-z0-9._-]*$")
HEADER_LINE = re.compile(rb"^MAGNA/(\d+) (\d+)\n")

#: Files that must never travel in a bundle, each for its own reason.
#:
#: The lockfiles are the sharp one. ``harness/scripts/link-harness.sh`` records
#: what happened: a lockfile inside a linked package makes pnpm re-resolve the
#: whole profile and silently drop ``link:`` entries it cannot verify, which is
#: how ``@magna/app-docs`` vanished from the profile after an unrelated install.
#: An uploaded bundle carrying one would uninstall other people's apps.
FORBIDDEN_NAMES = frozenset({
    "package-lock.json", "pnpm-lock.yaml", "yarn.lock", ".env", ".npmrc",
})
FORBIDDEN_DIRS = ("node_modules/", ".git/", ".hg/", ".svn/", "__MACOSX/")

REQUIRED_FILES = ("package.json", "lib/index.js")


class MagnaBundleError(Exception):
    """A refusal, already phrased for whoever uploaded the file.

    Carries the status the route should return so the caller does not have to
    map exception types onto HTTP codes at every call site — 400 for "this file
    is wrong", 409 for "this file is fine and it conflicts with what is here".
    """

    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


@dataclass(frozen=True)
class Bundle:
    """A validated bundle, not yet written anywhere."""

    declared: dict[str, Any]      #: the header, for comparison only
    package: dict[str, Any]       #: package.json, the authority
    app_id: str
    pkg_name: str
    version: str
    members: list[zipfile.ZipInfo]
    zf: zipfile.ZipFile


# ── the reserved lists ───────────────────────────────────────────────────────

#: The app ids the Console hardcodes, carried HERE as the source of truth for
#: the server.
#:
#: This used to be read only from tools/magna/reserved.json, and a missing file
#: was a hard 500 — which is what happened in the container, where the file was
#: not shipped: every install and every "Run" in the IDE died on it. That is the
#: wrong dependency. The collision check is a real safety net (an app claiming a
#: built-in id installs, runs, and never appears), but it must not itself be the
#: thing that blocks installing. So the list lives in the code, and the file is
#: an optional augmentation kept in step by tools/magna/gen-reserved.mjs.
#:
#: These 25 ids are the Console's own and change only when the Console does, so
#: a hardcoded copy is as current as the deploy it ships in.
_BUILTIN_APP_IDS = frozenset({
    "agents", "api", "approvals", "autos", "brain", "browser", "chat", "code",
    "conn", "db", "docs", "files", "gantt", "ledger", "mail", "market", "memory",
    "models", "settings", "sheets", "slides", "tasks", "terminal", "trash",
    "workflow",
})


def reserved_names(repo_root: Path) -> dict[str, frozenset[str]]:
    """App ids the Console already defines, plus any tiles/icons the file lists.

    The built-in app ids are always known (:data:`_BUILTIN_APP_IDS`). If
    ``tools/magna/reserved.json`` is present it is merged in — so a regenerated
    file that adds ids still wins — but its absence is not an error: the server
    falls back to what it carries rather than refusing to install anything.

    Only ``appIds`` is used server-side; ``tiles`` and ``icons`` are for the
    build CLI, and are returned empty when the file is missing.
    """
    app_ids = set(_BUILTIN_APP_IDS)
    tiles: set[str] = set()
    icons: set[str] = set()
    path = repo_root / "tools" / "magna" / "reserved.json"
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        app_ids |= set(raw.get("appIds") or ())
        tiles |= set(raw.get("tiles") or ())
        icons |= set(raw.get("icons") or ())
    except (OSError, ValueError):
        # No file, or unreadable: keep the built-in ids. The collision check
        # still works; only the (server-unused) tile/icon lists are empty.
        pass
    return {
        "appIds": frozenset(app_ids),
        "tiles": frozenset(tiles),
        "icons": frozenset(icons),
    }


# ── the header ───────────────────────────────────────────────────────────────

def read_header(raw: bytes) -> tuple[dict[str, Any], int]:
    """Parse the header line and its JSON. Returns the manifest and the offset
    at which the zip payload begins.
    """
    m = HEADER_LINE.match(raw[:64])
    if not m:
        raise MagnaBundleError(
            "This is not a .magna file — it does not start with a MAGNA/1 header. "
            "Build it with: npm run app:pack <directory>"
        )
    fmt = int(m.group(1))
    if fmt != 1:
        raise MagnaBundleError(
            f"This bundle declares format {fmt}; this deployment reads format 1."
        )
    length = int(m.group(2))
    if length > MAX_HEADER:
        raise MagnaBundleError("The bundle header is implausibly large.")
    start = m.end()
    blob = raw[start:start + length]
    if len(blob) < length:
        raise MagnaBundleError("The bundle is truncated — its header is incomplete.")
    try:
        declared = json.loads(blob)
    except ValueError as exc:
        raise MagnaBundleError(f"The bundle header is not valid JSON: {exc}") from exc
    if not isinstance(declared, dict):
        raise MagnaBundleError("The bundle header must be a JSON object.")
    return declared, start + length


# ── the archive ──────────────────────────────────────────────────────────────

def _mode_of(info: zipfile.ZipInfo) -> int:
    return (info.external_attr >> 16) & 0o170000


def inspect_archive(zf: zipfile.ZipFile) -> list[zipfile.ZipInfo]:
    """Every check that can be made from the central directory, before a single
    byte is written.

    Two things worth knowing about ``zipfile`` that shape this function:

    - It *sanitises* rather than refuses. ``_extract_member`` strips the drive,
      the leading slash and every ``..`` component, so ``../../etc/passwd``
      extracts successfully as ``etc/passwd``. That is safe and wrong: a
      malicious bundle installing with a mangled layout is worse than one that
      is turned away, because nobody is told anything happened.
    - It never creates a symlink; a symlink entry becomes a regular file
      holding the target string. So symlinks are not a traversal vector here —
      they are a correctness one, and the honest message is that the bundle
      relies on something the format does not carry.
    """
    infos = zf.infolist()
    if not infos:
        raise MagnaBundleError("The bundle is empty.")
    if len(infos) > MAX_MEMBERS:
        raise MagnaBundleError(
            f"The bundle holds {len(infos)} files; the limit is {MAX_MEMBERS}."
        )

    total_raw = sum(i.file_size for i in infos)
    total_zip = sum(i.compress_size for i in infos)
    if total_raw > MAX_UNCOMPRESSED:
        raise MagnaBundleError(
            f"The bundle unpacks to {total_raw // (1024 * 1024)} MB; "
            f"the limit is {MAX_UNCOMPRESSED // (1024 * 1024)} MB."
        )
    if total_zip and total_raw / total_zip > MAX_RATIO:
        raise MagnaBundleError(
            "The bundle's compression ratio is implausible for source code. "
            "This is the shape of a decompression bomb, so it is refused."
        )

    seen: set[str] = set()
    members: list[zipfile.ZipInfo] = []
    for info in infos:
        name = info.filename

        if info.flag_bits & 0x1:
            raise MagnaBundleError("The bundle is encrypted; this format does not carry a key.")

        # Reject, do not strip. See the docstring.
        if "\x00" in name or "\\" in name:
            raise MagnaBundleError(f"Refusing a bundle entry with an illegal name: {name!r}")
        if name.startswith("/") or (len(name) > 1 and name[1] == ":"):
            raise MagnaBundleError(f"Refusing an absolute path inside the bundle: {name!r}")
        parts = [p for p in name.split("/") if p]
        if any(p == ".." for p in parts):
            raise MagnaBundleError(
                f"Refusing a bundle entry that climbs out of its own directory: {name!r}"
            )
        if len(parts) > MAX_PATH_DEPTH:
            raise MagnaBundleError(f"Refusing a path nested more than {MAX_PATH_DEPTH} deep: {name!r}")
        if any(len(p) > MAX_NAME_LEN for p in parts):
            raise MagnaBundleError(f"Refusing an over-long filename in the bundle: {name!r}")

        # A zip may legally hold two entries with one name; the second wins on
        # extraction. That is the classic validate-one-extract-the-other gap.
        key = name.rstrip("/")
        if key in seen:
            raise MagnaBundleError(f"The bundle names {key!r} twice. Rebuild it.")
        seen.add(key)

        if name.endswith("/"):
            continue

        mode = _mode_of(info)
        if mode and not (stat.S_ISREG(mode) or stat.S_ISDIR(mode)):
            kind = "a symlink" if stat.S_ISLNK(mode) else "a device or socket"
            raise MagnaBundleError(
                f"{name} is {kind}. A bundle carries regular files only — "
                "whatever it points at would not exist on the machine that installs it."
            )

        base = parts[-1]
        if base in FORBIDDEN_NAMES:
            extra = ""
            if base in ("package-lock.json", "pnpm-lock.yaml", "yarn.lock"):
                extra = (
                    " A lockfile inside a linked package makes pnpm re-resolve the whole "
                    "profile and drop link: entries it cannot verify — installing this "
                    "would uninstall other people's apps."
                )
            raise MagnaBundleError(f"The bundle contains {base}, which must not be packaged.{extra}")
        if any(name.startswith(d) or f"/{d}" in name for d in FORBIDDEN_DIRS):
            raise MagnaBundleError(
                f"The bundle contains {name}. node_modules and VCS directories are never "
                "packaged: they are machine-local and mean nothing where this installs."
            )

        members.append(info)

    names = {i.filename for i in members}
    for required in REQUIRED_FILES:
        if required not in names:
            raise MagnaBundleError(
                f"The bundle has no {required}. Its files must sit at the root of the "
                "archive, not inside a wrapping folder."
            )
    return members


def read_member_json(zf: zipfile.ZipFile, name: str) -> dict[str, Any]:
    try:
        with zf.open(name) as fh:
            data = json.loads(fh.read(1 * 1024 * 1024).decode("utf-8"))
    except (KeyError, ValueError, UnicodeDecodeError) as exc:
        raise MagnaBundleError(f"{name} in the bundle is not valid JSON: {exc}") from exc
    if not isinstance(data, dict):
        raise MagnaBundleError(f"{name} in the bundle must be a JSON object.")
    return data


# ── the manifest ─────────────────────────────────────────────────────────────

def validate_package(pkg: dict[str, Any], reserved: dict[str, frozenset[str]]) -> tuple[str, str, str]:
    """Check ``package.json``. Returns ``(app_id, pkg_name, version)``."""
    name = pkg.get("name")
    if not isinstance(name, str) or not PKG_NAME.match(name):
        raise MagnaBundleError(f"package.json has no usable \"name\" field (got {name!r}).")

    if pkg.get("type") != "module":
        raise MagnaBundleError(
            'package.json must set "type": "module". The OS loads the host half with a '
            "dynamic import(), and in a CommonJS package `export const name` is a syntax error."
        )

    # A package that declares dsh.bundle is promoted to a profile LAYER by the
    # loader, so it would mount at boot as well as being mounted from the
    # catalogue — two registerApp calls for one id, and the second throws.
    dsh = pkg.get("dsh")
    if isinstance(dsh, dict) and dsh.get("bundle"):
        raise MagnaBundleError(
            'package.json declares "dsh.bundle". That makes the harness load this as a '
            "profile layer as well as an app, which double-registers it and throws. "
            "Apps are mounted from the catalogue; remove the field."
        )

    magna = pkg.get("magna")
    if not isinstance(magna, dict):
        raise MagnaBundleError(
            'package.json has no "magna" block. Without it the Marketplace cannot see '
            "the app at all — the catalogue skips any package that does not declare magna.appId."
        )
    app_id = magna.get("appId")
    if not isinstance(app_id, str) or not APP_ID.match(app_id):
        raise MagnaBundleError(
            f"magna.appId must be lower-case letters, digits and hyphens (got {app_id!r}). "
            "It becomes a URL segment and a CSS attribute value."
        )
    if app_id in reserved["appIds"]:
        raise MagnaBundleError(
            f'The app id "{app_id}" is one the desktop already defines. An app that claims it '
            "would install, run, and never appear — the Console keeps its own entry and drops "
            "the plugin's without saying so. Choose another id.",
            status=409,
        )

    version = pkg.get("version")
    if not isinstance(version, str) or not version:
        version = "0.0.0"
    return app_id, name, version


# ── extraction ───────────────────────────────────────────────────────────────

def safe_extract(zf: zipfile.ZipFile, members: Iterable[zipfile.ZipInfo], dest: Path) -> None:
    """Unpack into ``dest``, checking containment per member.

    Same idiom as ``shell.py``'s ``serve_from``: resolve both sides and test
    parentage, rather than doing string surgery on the name. Containment is the
    property actually wanted, and a filter that looks strict is one encoding
    away from letting something through.

    The byte cap is re-enforced *during* the copy. ``info.file_size`` comes from
    the central directory, which the person who built the file controls — the
    check in :func:`inspect_archive` is a cheap early refusal, not a guarantee.
    """
    dest = dest.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    written = 0

    for info in members:
        target = (dest / info.filename).resolve()
        if target != dest and dest not in target.parents:
            raise MagnaBundleError(f"Refusing to write outside the app directory: {info.filename!r}")
        target.parent.mkdir(parents=True, exist_ok=True)

        with zf.open(info) as src, open(target, "wb") as out:
            while True:
                chunk = src.read(64 * 1024)
                if not chunk:
                    break
                written += len(chunk)
                if written > MAX_UNCOMPRESSED:
                    raise MagnaBundleError(
                        "The bundle unpacks to more than it declared. Refused mid-write."
                    )
                out.write(chunk)
        # Never carry the archive's mode bits across. CPython does not, and a
        # bundle that could ship an executable bit is a bundle that can ship a
        # setuid intention.


def open_bundle(raw: bytes, repo_root: Path) -> Bundle:
    """Header, archive and manifest, checked together. Writes nothing."""
    if len(raw) > MAX_UPLOAD:
        raise MagnaBundleError(
            f"The bundle is {len(raw) // (1024 * 1024)} MB; the limit is "
            f"{MAX_UPLOAD // (1024 * 1024)} MB."
        )
    declared, offset = read_header(raw)
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw[offset:]))
    except zipfile.BadZipFile as exc:
        raise MagnaBundleError(f"The bundle's payload is not a readable archive: {exc}") from exc

    members = inspect_archive(zf)
    pkg = read_member_json(zf, "package.json")
    reserved = reserved_names(repo_root)
    app_id, pkg_name, version = validate_package(pkg, reserved)

    # The header is checked against the payload, never trusted over it. A
    # mismatch means the file was tampered with or built by something broken;
    # either way the confirm sheet the user agreed to described other software.
    for field, actual in (("appId", app_id), ("package", pkg_name), ("version", version)):
        claimed = declared.get(field)
        if claimed is not None and claimed != actual:
            raise MagnaBundleError(
                f"The bundle's header says {field}={claimed!r} and its package.json says "
                f"{actual!r}. Refusing: you would be agreeing to one app and installing another."
            )

    client_entry = "client/app.js"
    names = {i.filename for i in members}
    if client_entry not in names and not any(n.startswith("client/") for n in names):
        raise MagnaBundleError(
            "The bundle has no client/ directory. An app needs a browser half — "
            "client/app.js exporting mount(host, root, win)."
        )

    return Bundle(
        declared=declared, package=pkg, app_id=app_id,
        pkg_name=pkg_name, version=version, members=members, zf=zf,
    )


def install_dir(repo_root: Path, app_id: str) -> Path:
    """Where an uploaded app lives.

    Inside ``plugins/`` because that is the one directory the catalogue scans
    and the one base ``validateTarget`` will accept — put it anywhere else and
    the app runs while the Marketplace cannot see it and Remove cannot name it.
    Prefixed ``user-`` so uploads stay out of the git-tracked ``app-*`` namespace.
    """
    return repo_root / "plugins" / f"user-{app_id}"


def staging_dir(repo_root: Path, token: str) -> Path:
    """Somewhere to unpack that is NOT under ``plugins/``.

    Both catalogues readdir ``plugins/`` and neither filters partial writes, so
    a half-extracted directory there is briefly a visible, broken app.
    """
    return repo_root / ".magna-staging" / token


def swap_into_place(staged: Path, dest: Path) -> bool:
    """Move ``staged`` onto ``dest``. Returns True if it replaced something.

    Two renames rather than one: ``os.replace`` onto a non-empty directory
    raises ENOTEMPTY, so the old version is moved aside first and deleted only
    once the new one has landed.
    """
    import os

    dest.parent.mkdir(parents=True, exist_ok=True)
    trash = dest.with_name(dest.name + ".replacing")
    shutil.rmtree(trash, ignore_errors=True)

    upgraded = dest.exists()
    if upgraded:
        os.replace(dest, trash)
    try:
        os.replace(staged, dest)
    except OSError:
        if upgraded:
            os.replace(trash, dest)
        raise
    shutil.rmtree(trash, ignore_errors=True)
    return upgraded
