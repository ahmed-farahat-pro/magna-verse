"""
Embeddings, and the language detection that decides which index a chunk goes in.

Everything here runs against Ollama on this machine. That is not a performance
choice — it is the whole basis of the residency claim. A private collection's
text is read by a model in the same room as the disk it came from.
"""

from __future__ import annotations

import re

import httpx

from .config import settings

#: Arabic block, plus the supplement and extended ranges that show up in real
#: documents (presentation forms in older PDFs especially).
_ARABIC = re.compile(r"[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]")
_LATIN = re.compile(r"[A-Za-z]")


def detect_lang(text: str) -> str:
    """
    'ar' | 'en' | 'mixed'.

    Counted rather than guessed from the first character, because a bilingual
    contract routinely opens with an English reference number and is Arabic
    throughout. The threshold is deliberately low: a chunk that is 20% Arabic
    still needs the Arabic stemmer, and indexing it as English silently loses
    every Arabic term in it.
    """
    ar = len(_ARABIC.findall(text))
    en = len(_LATIN.findall(text))
    if ar == 0:
        return "en"
    if en == 0:
        return "ar"
    share = ar / (ar + en)
    if share > 0.75:
        return "ar"
    if share < 0.08:
        return "en"
    return "mixed"


async def embed(texts: list[str], *, model: str | None = None) -> list[list[float]]:
    """
    Embed a batch.

    Batched in one request because the per-call overhead dominates for short
    chunks — embedding 40 chunks one at a time is several times slower than
    embedding them together, and ingestion is where that difference is felt.
    """
    if not texts:
        return []
    m = model or settings.embed_model
    async with httpx.AsyncClient(timeout=180.0) as http:
        r = await http.post(f"{settings.ollama_url}/api/embed", json={"model": m, "input": texts})
        r.raise_for_status()
        data = r.json()
    out = data.get("embeddings") or []
    if len(out) != len(texts):
        raise RuntimeError(
            f"embedding model {m} returned {len(out)} vectors for {len(texts)} inputs"
        )
    got = len(out[0]) if out else 0
    if got != settings.embed_dims:
        # Caught here rather than at INSERT, where Postgres reports a column
        # type mismatch that names the column and not the model.
        raise RuntimeError(
            f"embedding model {m} produced {got}-dimensional vectors but this "
            f"collection expects {settings.embed_dims}. A collection is pinned to "
            f"one model for life — changing it means re-embedding every row."
        )
    return out


async def embed_one(text: str, *, model: str | None = None) -> list[float]:
    return (await embed([text], model=model))[0]


async def available() -> dict:
    """Whether the embedding model is actually pulled, for /health."""
    try:
        async with httpx.AsyncClient(timeout=8.0) as http:
            r = await http.get(f"{settings.ollama_url}/api/tags")
            r.raise_for_status()
            names = [m["name"] for m in r.json().get("models", [])]
    except Exception as e:  # noqa: BLE001 — reported, not raised
        return {"ok": False, "reason": f"ollama not reachable: {e}"}
    want = settings.embed_model
    hit = any(n == want or n.split(":")[0] == want.split(":")[0] for n in names)
    return {
        "ok": hit,
        "model": want,
        "dims": settings.embed_dims,
        "reason": None if hit else f"{want} is not pulled — run: ollama pull {want}",
        "installed": names,
    }
