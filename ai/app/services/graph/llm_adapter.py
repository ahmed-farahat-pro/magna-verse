"""The one `LLMCompletion` instance every GraphRAG operation in this package
calls through — `graphrag_llm`'s own `create_completion` factory, pointed at
OpenRouter via litellm's `openrouter/<slug>` model routing. GraphRAG's own
extraction/summarization/report prompts and gleaning loop run unmodified
against this adapter; only the transport (OpenRouter, not Azure/OpenAI direct)
is ours.
"""

from __future__ import annotations

from functools import lru_cache

from graphrag_llm.completion import create_completion
from graphrag_llm.completion.completion import LLMCompletion
from graphrag_llm.config import ModelConfig
from graphrag_llm.embedding import create_embedding
from graphrag_llm.embedding.embedding import LLMEmbedding

from app.config import get_settings


@lru_cache
def get_graph_completion_model() -> LLMCompletion:
    settings = get_settings()
    model_config = ModelConfig(
        model_provider="openrouter",
        model=settings.openrouter.completion_model,
        api_key=settings.openrouter.api_key,
    )
    return create_completion(model_config)


@lru_cache
def get_graph_embedding_model() -> LLMEmbedding:
    """Query-time single-text embedding for GraphRAG's own local-search entity
    lookup (`text_embedder.embedding(input=[...]).first_embedding`, called
    synchronously from `LocalSearchMixedContext.build_context`). Bulk
    description/report embedding during ingestion still goes through
    `app/llm.py:OpenAIEmbedding` — this is only for the one-off query vector.
    """
    settings = get_settings()
    model_config = ModelConfig(
        model_provider="openai",
        model=settings.embedding.model,
        api_key=settings.openai.api_key,
        call_args={"dimensions": settings.embedding.dimensions},
    )
    return create_embedding(model_config)
