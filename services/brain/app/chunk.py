"""
Turning a document into chunks.

Structure first, size second. A fixed-size split cuts a clause in half and both
halves become useless — the first ends mid-sentence and the second begins with
no subject. Splitting on headings and paragraphs keeps meaning intact, and only
when a section is genuinely too large does size get a say.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from .config import settings

#: Markdown headings, and the numbered-clause style contracts actually use:
#: "8.4 Liquidated damages", "ARTICLE 12", "المادة 5".
_HEADING = re.compile(
    r"^(?:#{1,6}\s+.+"
    r"|\d+(?:\.\d+)*\s+\S.{0,90}"
    r"|(?:ARTICLE|SECTION|CLAUSE|APPENDIX|SCHEDULE)\s+[\dIVXA-Z].{0,80}"
    r"|المادة\s+\S.{0,80}"
    r"|البند\s+\S.{0,80})\s*$",
    re.MULTILINE | re.IGNORECASE,
)


@dataclass
class Chunk:
    ord: int
    text: str
    heading_path: str | None
    page: int | None


def _sections(text: str) -> list[tuple[str | None, str]]:
    """Split into (heading, body). Text before the first heading keeps None."""
    marks = [(m.start(), m.group().strip()) for m in _HEADING.finditer(text)]
    if not marks:
        return [(None, text)]
    out: list[tuple[str | None, str]] = []
    if marks[0][0] > 0:
        head = text[: marks[0][0]].strip()
        if head:
            out.append((None, head))
    for i, (pos, title) in enumerate(marks):
        end = marks[i + 1][0] if i + 1 < len(marks) else len(text)
        body = text[pos:end].strip()
        if body:
            out.append((title, body))
    return out


def _split_long(body: str, limit: int, overlap: int) -> list[str]:
    """
    Break an over-long section on paragraph boundaries, then sentences, then —
    only if a single sentence is itself enormous — on characters.

    The overlap is insurance: a sentence straddling a cut survives in at least
    one of the two pieces, so a fact is never lost exactly at a boundary.
    """
    if len(body) <= limit:
        return [body]

    parts = [p for p in re.split(r"\n\s*\n", body) if p.strip()]
    if len(parts) == 1:
        # No paragraphs. Sentence-ish, and Arabic uses a different full stop.
        parts = [p for p in re.split(r"(?<=[.!?۔؟])\s+", body) if p.strip()]

    out: list[str] = []
    cur = ""
    for p in parts:
        if len(p) > limit:
            if cur:
                out.append(cur.strip())
                cur = ""
            for i in range(0, len(p), limit - overlap):
                out.append(p[i : i + limit].strip())
            continue
        if len(cur) + len(p) + 2 > limit:
            out.append(cur.strip())
            tail = cur[-overlap:] if overlap and len(cur) > overlap else ""
            cur = (tail + "\n\n" + p) if tail else p
        else:
            cur = (cur + "\n\n" + p) if cur else p
    if cur.strip():
        out.append(cur.strip())
    return [c for c in out if c.strip()]


def chunk(text: str, *, limit: int | None = None, overlap: int | None = None) -> list[Chunk]:
    lim = limit or settings.chunk_chars
    ov = overlap if overlap is not None else settings.chunk_overlap

    out: list[Chunk] = []
    trail: list[str] = []          # heading breadcrumb, for provenance
    for heading, body in _sections(text):
        if heading:
            depth = heading.count("#") or 1
            trail = trail[: depth - 1] + [heading.lstrip("# ").strip()]
        path = " › ".join(trail) if trail else None
        for piece in _split_long(body, lim, ov):
            out.append(Chunk(ord=len(out), text=piece, heading_path=path, page=None))
    return out
