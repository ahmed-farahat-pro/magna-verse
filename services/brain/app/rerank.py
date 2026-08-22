"""
Reranking — the largest single precision gain in the pipeline.

Why it exists, concretely. Retrieval scores a question and a passage
SEPARATELY: each becomes a vector, and their distance is the score. That is fast
and it is blind to the one thing that matters most — whether this passage
actually answers THIS question. A reranker reads both together and scores the
pair.

The visible symptom without it, measured on this repository's own test corpus:
asked "who approved the cladding revision", the Arabic memo that literally
states "وافق مدير الهندسة على المراجعة B" — the Engineering Manager approved
revision B — ranked THIRD, below two English passages that merely mention
cladding. Nothing was broken; similarity simply cannot tell "mentions the topic"
from "answers the question".

── Why an LLM judge and not a cross-encoder ────────────────────────────────
A dedicated cross-encoder (bge-reranker-v2-m3) is the better tool: faster,
cheaper, purpose-trained. It is not available through Ollama, and pulling in
sentence-transformers to host one would add a heavy Python dependency tree to a
service whose whole appeal is that it runs on what is already here.

So this scores with a local generative model instead, and is explicit about the
trade: slower per query, no extra dependency, and quality that depends on the
judge. It is off by default for exactly that reason — turn it on when the
latency is worth the precision, which for a question worth asking it usually is.
"""

from __future__ import annotations

import asyncio
import json
import re

import httpx

from .config import settings

_PROMPT = """Rate how well this passage ANSWERS the question. Not whether it is
on the same topic — whether a person reading it would learn the answer.

Reply with ONLY a JSON object: {{"score": <0-10>}}

0  = unrelated
3  = same topic, does not answer
7  = contains part of the answer
10 = directly and completely answers

QUESTION: {q}

PASSAGE:
{p}"""


async def _score_one(http: httpx.AsyncClient, q: str, passage: str, model: str) -> float:
    try:
        r = await http.post(
            f"{settings.ollama_url}/api/generate",
            json={
                "model": model,
                "prompt": _PROMPT.format(q=q, p=passage[:2400]),
                "stream": False,
                "format": "json",
                "options": {"temperature": 0, "num_predict": 24},
            },
        )
        r.raise_for_status()
        raw = r.json().get("response", "")
    except Exception:
        # A judge that fails must not remove a candidate from the results. -1
        # means "no opinion", and the caller keeps the fused order for it.
        return -1.0

    try:
        return float(json.loads(raw).get("score", -1))
    except Exception:
        m = re.search(r"\d+(?:\.\d+)?", raw or "")
        return float(m.group()) if m else -1.0


async def rerank(q: str, hits: list, *, model: str | None = None, limit: int = 20) -> list:
    """
    Score the fused candidates and reorder.

    Only the top `limit` are judged — reranking is the expensive stage, and a
    candidate that placed 40th on both halves of a hybrid search is not going to
    be the answer. Everything below the cut keeps its fused position, appended
    after the reranked head.

    Judged concurrently: these are independent calls and running them in series
    turns a two-second stage into twenty.
    """
    if not hits:
        return hits
    head, tail = hits[:limit], hits[limit:]
    m = model or settings.rerank_model

    async with httpx.AsyncClient(timeout=90.0) as http:
        scores = await asyncio.gather(
            *[_score_one(http, q, h.text, m) for h in head],
            return_exceptions=False,
        )

    for h, s in zip(head, scores):
        h.rerank = s
        if s >= 0:
            # Kept separate from the fused score rather than blended: the
            # ordering is the reranker's, and `score` stays the fusion value so
            # the Reasoning view can still show what retrieval alone thought.
            h.why.append(f"judged {s:.0f}/10")

    # A hit the judge had no opinion on keeps its fused rank rather than sinking
    # to the bottom — an outage must not silently reorder results.
    judged = [h for h in head if getattr(h, "rerank", -1) >= 0]
    unjudged = [h for h in head if getattr(h, "rerank", -1) < 0]
    judged.sort(key=lambda h: (-h.rerank, -h.score))
    return judged + unjudged + tail
