"""
Deciding when an action means "a document changed".

This is the half of the live index that was missing. The tap recorded actions
faithfully and the queue debounced correctly, but nothing connected them: the
partial unique index on `rag.job` exists precisely so a file saved twenty times
is embedded once when the editing stops, and until now only a hand-typed
/ingest ever reached it.

The judgement here is deliberately conservative, because this is the one path
that can index a document nobody asked it to. Three separate gates, and a file
has to pass all of them:

  the verb      must mean the content arrived or changed. Opening, reading or
                listing a file changes nothing and must not queue work.
  the path      must not be machinery. A repository saves far more build output
                than prose, and node_modules is not what anyone means by "index
                what I am working on".
  the extension must be one we can actually read. Queuing a .zip only to fail
                in the worker turns the Documents tab into a list of red rows
                that are not problems.

Everything here is a pure function of an action dict so it can be tested
without a database, a desktop, or a running model.
"""

from __future__ import annotations

from pathlib import Path

from .parse import CODE, HEAVY, OFFICE, PLAIN

#: Verbs that mean the bytes on disk are new or different.
#:
#: `upload` and `attach` are here because the user's phrasing for this feature
#: was "upload any file" — an attachment is a document arriving, and it is the
#: case where indexing is most obviously wanted.
WRITE_VERBS = {
    "write", "save", "saved", "create", "created", "update", "updated",
    "upload", "uploaded", "attach", "attached", "import", "imported",
    "clone", "cloned", "edit", "edited", "rename", "renamed",
}

#: Verbs that look adjacent but must NOT queue anything. Listed rather than
#: implied, because the failure they prevent is expensive and invisible: an
#: index that re-embeds every file you merely LOOK at burns GPU continuously
#: and fills retrieval with whatever you happened to browse.
READ_VERBS = {"open", "opened", "read", "view", "viewed", "list", "search",
              "query", "ask", "close", "focus", "install", "run"}

#: Path segments that are machinery rather than content.
SKIP_PARTS = {
    "node_modules", ".git", ".venv", "venv", "__pycache__", ".next", ".cache",
    "dist", "build", "target", ".pytest_cache", ".mypy_cache", "site-packages",
    ".ruff_cache", "coverage", ".DS_Store", ".idea", ".vscode",
}

#: What the parsers can actually read. Images are excluded even though Docling
#: handles them: a screenshot is captured constantly by a desktop and OCR'ing
#: every one of them is a large cost for very little retrievable text.
INDEXABLE = (PLAIN | CODE | OFFICE | {".pdf"})


def _norm(value) -> str:
    return str(value or "").strip()


def target_path(action: dict) -> str | None:
    """
    The file an action refers to, if it refers to one at all.

    Targets arrive as free text — an app id, a URL, a label, sometimes a path.
    Only an absolute path is usable: a relative one has no meaning here, since
    this service has no idea what directory the desktop considered current.
    """
    for key in ("path", "file", "target"):
        raw = _norm(action.get(key))
        if raw.startswith("/") and len(raw) > 1:
            return raw
    return None


def should_index(action: dict) -> tuple[bool, str]:
    """
    Whether this action should queue an ingest, and why not when it should not.

    The reason is returned rather than logged because it is the answer to the
    question people actually ask about a live index — "why did it not pick up
    my file?" — and a silent `False` makes that unanswerable.
    """
    verb = _norm(action.get("verb")).lower()
    if not verb:
        return False, "no verb"
    if verb in READ_VERBS:
        return False, f"{verb} does not change the file"
    if verb not in WRITE_VERBS:
        return False, f"{verb} is not a write"

    path = target_path(action)
    if not path:
        return False, "target is not an absolute path"

    p = Path(path)
    if any(part in SKIP_PARTS for part in p.parts):
        return False, "path is build or tooling output"
    if any(part.startswith(".") for part in p.parts[1:]):
        return False, "hidden file or directory"

    ext = p.suffix.lower()
    if not ext:
        return False, "no extension, cannot tell what it is"
    if ext in HEAVY and ext != ".pdf":
        return False, f"{ext} is an image; OCR on every saved image is not worth it"
    if ext not in INDEXABLE:
        return False, f"{ext} is not a format the parsers read"

    return True, "queued"


def candidates(actions: list[dict]) -> list[str]:
    """
    The distinct paths a batch of actions says to index.

    Deduped here as well as debounced in the queue. One save typically arrives
    as several actions across apps, and while the unique index would collapse
    them anyway, doing it in memory avoids the round trips.
    """
    out: list[str] = []
    seen: set[str] = set()
    for a in actions:
        ok, _ = should_index(a)
        if not ok:
            continue
        path = target_path(a)
        if path and path not in seen:
            seen.add(path)
            out.append(path)
    return out
