"""tiktoken windows, heading- and page-aware. GraphRAG has its own chunking
operation too, but it produces plain token windows with no page or heading
provenance — citations need `page_from/to` and `heading_path`, so this piece
stays ours.
"""

from __future__ import annotations

from dataclasses import dataclass

import tiktoken

from app.config import get_settings

_ENCODING = tiktoken.get_encoding("cl100k_base")


@dataclass(frozen=True, slots=True)
class ChunkInput:
    page: int
    heading_path: list[str]
    text: str


@dataclass(frozen=True, slots=True)
class Chunk:
    ord: int
    content: str
    heading_path: list[str]
    page_from: int
    page_to: int
    n_tokens: int


def chunk_pages(pages: list[ChunkInput]) -> list[Chunk]:
    settings = get_settings()
    size = settings.chunking.chunk_size
    overlap = settings.chunking.overlap

    # Concatenate pages with page-boundary markers so a window can span pages
    # while every token still knows which page it came from.
    tokens: list[int] = []
    token_page: list[int] = []
    token_heading: list[list[str]] = []
    for p in pages:
        if not p.text.strip():
            continue
        page_tokens = _ENCODING.encode(p.text)
        tokens.extend(page_tokens)
        token_page.extend([p.page] * len(page_tokens))
        token_heading.extend([p.heading_path] * len(page_tokens))

    if not tokens:
        return []

    chunks: list[Chunk] = []
    start = 0
    ord_ = 0
    step = max(size - overlap, 1)
    while start < len(tokens):
        end = min(start + size, len(tokens))
        window = tokens[start:end]
        content = _ENCODING.decode(window)
        page_from = token_page[start]
        page_to = token_page[end - 1]
        heading_path = token_heading[start]
        chunks.append(
            Chunk(
                ord=ord_,
                content=content,
                heading_path=heading_path,
                page_from=page_from,
                page_to=page_to,
                n_tokens=len(window),
            )
        )
        ord_ += 1
        if end == len(tokens):
            break
        start += step
    return chunks
