"""Thin OpenAI/OpenRouter clients. Every model call in this service — OpenAI
embeddings, OpenRouter vision OCR, and (Phase 2) GraphRAG's own LLM-completion
calls — passes through the two classes here.
"""

from __future__ import annotations

import base64

from openai import AsyncOpenAI
from tenacity import retry, stop_after_attempt, wait_exponential

from app.config import get_settings

_settings = get_settings()

_openai_client = AsyncOpenAI(
    api_key=_settings.openai.api_key or "unset-openai-api-key",
    **({"base_url": _settings.openai.base_url} if _settings.openai.base_url else {}),
)

_openrouter_client = AsyncOpenAI(
    api_key=_settings.openrouter.api_key or "unset-openrouter-api-key",
    base_url=_settings.openrouter.base_url,
)


class OpenAIEmbedding:
    """`text-embedding-3-small` at an explicit `dimensions=` on every call —
    Matryoshka models accept it as a parameter, not a default to inherit."""

    def __init__(
        self,
        model: str | None = None,
        dimensions: int | None = None,
        batch_size: int | None = None,
    ) -> None:
        self.model = model or _settings.embedding.model
        self.dimensions = dimensions or _settings.embedding.dimensions
        self.batch_size = batch_size or _settings.embedding.batch_size

    @retry(wait=wait_exponential(multiplier=1, min=1, max=20), stop=stop_after_attempt(5))
    async def _embed_batch(self, texts: list[str]) -> list[list[float]]:
        resp = await _openai_client.embeddings.create(
            model=self.model, input=texts, dimensions=self.dimensions
        )
        vectors = [item.embedding for item in resp.data]
        for v in vectors:
            assert len(v) == self.dimensions, (
                f"embedding provider returned {len(v)} dims, expected {self.dimensions} "
                "— a provider-side default change must fail here, not as a Postgres type error"
            )
        return vectors

    async def embed_many(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        vectors: list[list[float]] = []
        for i in range(0, len(texts), self.batch_size):
            vectors.extend(await self._embed_batch(texts[i : i + self.batch_size]))
        return vectors

    async def embed_one(self, text: str) -> list[float]:
        return (await self.embed_many([text]))[0]


class OpenRouterCompletion:
    """Chat-completions over OpenRouter. Used for OCR (vision) now; the same
    class satisfies `graphrag_llm`'s completion protocol in Phase 2."""

    def __init__(self, model: str | None = None) -> None:
        self.model = model or _settings.openrouter.completion_model

    @retry(wait=wait_exponential(multiplier=1, min=1, max=20), stop=stop_after_attempt(5))
    async def complete(self, prompt: str, *, system: str | None = None) -> str:
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})
        resp = await _openrouter_client.chat.completions.create(
            model=self.model, messages=messages
        )
        return resp.choices[0].message.content or ""

    @retry(wait=wait_exponential(multiplier=1, min=1, max=20), stop=stop_after_attempt(5))
    async def complete_with_image(
        self, prompt: str, image_png_bytes: bytes, *, model: str | None = None
    ) -> str:
        b64 = base64.b64encode(image_png_bytes).decode("ascii")
        resp = await _openrouter_client.chat.completions.create(
            model=model or _settings.openrouter.vision_model,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {
                            "type": "image_url",
                            "image_url": {"url": f"data:image/png;base64,{b64}"},
                        },
                    ],
                }
            ],
        )
        return resp.choices[0].message.content or ""
