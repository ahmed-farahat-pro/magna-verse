"""OpenAI `text-embedding-3-small` at an explicit `dimensions=`, batched, with
`tenacity` backoff already inside `OpenAIEmbedding` (see `app/llm.py`).
"""

from __future__ import annotations

from app.config import get_settings
from app.llm import OpenAIEmbedding


async def embed_texts(texts: list[str]) -> tuple[list[list[float]], str, int]:
    """Returns (vectors, model, dims) — every row gets the model/dims stamped
    as provenance, not a runtime switch."""
    settings = get_settings()
    embedder = OpenAIEmbedding()
    vectors = await embedder.embed_many(texts)
    return vectors, settings.embedding.model, settings.embedding.dimensions
