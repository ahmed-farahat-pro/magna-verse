"""Dispatch on sniffed type → uniform `[(page, heading_path, text)]`.

pypdf for PDF (page index preserved for citations), python-docx for `.docx`,
plain read for `.md`/`.txt` (ATX heading levels become `heading_path`).
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass

import pypdf
from docx import Document as DocxDocument

from app.services.ingestion.text_clean import normalize_extracted_text

_ATX_HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$")


@dataclass(frozen=True, slots=True)
class ParsedPage:
    page: int  # 1-indexed; None-page inputs (docx/md/txt) use 1
    heading_path: list[str]
    raw_text: str  # exactly what the parser returned — the gate judges this
    clean_text: str  # normalize_extracted_text(raw_text)


def parse_pdf(raw: bytes) -> list[ParsedPage]:
    reader = pypdf.PdfReader(io.BytesIO(raw))
    pages: list[ParsedPage] = []
    for i, page in enumerate(reader.pages, start=1):
        raw_text = page.extract_text() or ""
        pages.append(
            ParsedPage(
                page=i,
                heading_path=[],
                raw_text=raw_text,
                clean_text=normalize_extracted_text(raw_text),
            )
        )
    return pages


def parse_docx(raw: bytes) -> list[ParsedPage]:
    doc = DocxDocument(io.BytesIO(raw))
    heading_stack: list[str] = []
    blocks: list[tuple[list[str], str]] = []
    buffer: list[str] = []

    def flush() -> None:
        if buffer:
            blocks.append((list(heading_stack), "\n".join(buffer)))
            buffer.clear()

    for para in doc.paragraphs:
        style = (para.style.name or "").lower() if para.style else ""
        text = para.text.strip()
        if not text:
            continue
        if style.startswith("heading"):
            flush()
            try:
                level = int(style.replace("heading", "").strip() or "1")
            except ValueError:
                level = 1
            heading_stack = heading_stack[: max(level - 1, 0)]
            heading_stack.append(text)
        else:
            buffer.append(text)
    flush()

    if not blocks:
        return []

    raw_text = "\n\n".join(f"{'/'.join(h)}\n{t}" if h else t for h, t in blocks)
    combined = "\n\n".join(t for _, t in blocks)
    return [
        ParsedPage(
            page=1,
            heading_path=blocks[0][0],
            raw_text=raw_text,
            clean_text=normalize_extracted_text(combined),
        )
    ]


def parse_markdown_or_text(raw: bytes) -> list[ParsedPage]:
    text = raw.decode("utf-8", errors="replace")
    heading_stack: list[str] = []
    blocks: list[tuple[list[str], list[str]]] = []
    current_lines: list[str] = []

    def flush() -> None:
        if current_lines:
            blocks.append((list(heading_stack), list(current_lines)))
            current_lines.clear()

    for line in text.splitlines():
        m = _ATX_HEADING_RE.match(line)
        if m:
            flush()
            level = len(m.group(1))
            heading_stack = heading_stack[: max(level - 1, 0)]
            heading_stack.append(m.group(2).strip())
        else:
            current_lines.append(line)
    flush()

    if not blocks:
        return [
            ParsedPage(
                page=1,
                heading_path=[],
                raw_text=text,
                clean_text=normalize_extracted_text(text),
            )
        ]

    raw_text = "\n".join("\n".join(lines) for _, lines in blocks)
    return [
        ParsedPage(
            page=1,
            heading_path=blocks[0][0],
            raw_text=raw_text,
            clean_text=normalize_extracted_text(raw_text),
        )
    ]


def parse(raw: bytes, kind: str) -> list[ParsedPage]:
    if kind == "pdf":
        return parse_pdf(raw)
    if kind == "docx":
        return parse_docx(raw)
    if kind in ("md", "txt"):
        return parse_markdown_or_text(raw)
    raise ValueError(f"parse() called on a non-text kind: {kind!r} (images go through ocr.py)")
