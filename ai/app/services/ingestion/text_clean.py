"""Text normalizers, ported (not imported) from `ai/utils/text_processing.py` —
that module pulls in `opik`/`langchain` for tracing/loading this service has
no use for, but the regex logic itself is the asset.
"""

from __future__ import annotations

import re

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_PAGE_NUMBER_LINE_RE = re.compile(r"^\s*\d+\s*$", re.MULTILINE)
_MULTI_SPACE_RE = re.compile(r"[ \t]{2,}")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")
_SPECIAL_TOKEN_PAIR_RE = re.compile(r"<\|[^|]+\|>[^<]*<\|/[^|]+\|>")
_SPECIAL_TOKEN_RE = re.compile(r"<\|/?[^|]+\|>")
_TRIPLE_NEWLINE_RE = re.compile(r"\n\s*\n\s*\n")


def clean_html_tags(text: str) -> str:
    if not text:
        return ""
    return _HTML_TAG_RE.sub("", text)


def normalize_extracted_text(text: str) -> str:
    """Whitespace/page-number cleanup applied to freshly-extracted (pypdf/docx)
    text. Deliberately does NOT strip punctuation — the quality gate downstream
    needs to judge what pypdf actually produced."""
    if not text:
        return ""
    text = _PAGE_NUMBER_LINE_RE.sub("", text)
    text = _MULTI_SPACE_RE.sub(" ", text)
    text = _MULTI_NEWLINE_RE.sub("\n\n", text)
    lines = [line.strip() for line in text.split("\n") if line.strip()]
    return "\n".join(lines).strip()


def clean_ocr_text(text: str) -> str:
    """Strips vision-model scaffolding tokens (`<|ref|>...</|ref|>`-style) that
    some OCR models emit around bounding boxes/references."""
    if not text:
        return ""
    text = _SPECIAL_TOKEN_PAIR_RE.sub("", text)
    text = _SPECIAL_TOKEN_RE.sub("", text)
    text = _TRIPLE_NEWLINE_RE.sub("\n\n", text)
    return text.strip()
