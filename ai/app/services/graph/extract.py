"""Entity/relationship extraction and description summarization — both calls
straight into GraphRAG's own operations
(`graphrag.index.operations.extract_graph`, `.summarize_descriptions`), using
GraphRAG's own prompt templates verbatim. The gleaning loop, the
`(title,type)`/`(source,target)` merge into description arrays, and the
description-array-to-single-description collapse are all GraphRAG's, not
re-derived here.
"""

from __future__ import annotations

import pandas as pd
from graphrag.callbacks.noop_workflow_callbacks import NoopWorkflowCallbacks
from graphrag.config.enums import AsyncType
from graphrag.index.operations.extract_graph.extract_graph import extract_graph
from graphrag.index.operations.summarize_descriptions.summarize_descriptions import (
    summarize_descriptions,
)
from graphrag.prompts.index.extract_graph import GRAPH_EXTRACTION_PROMPT
from graphrag.prompts.index.summarize_descriptions import SUMMARIZE_PROMPT

from app.config import get_settings
from app.services.graph.llm_adapter import get_graph_completion_model


async def extract_and_summarize(chunks_df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """`chunks_df` needs `id` (str) and `text` (str) columns only.

    Returns `(entities, relationships)`:
    - entities: `title, type, text_unit_ids, frequency, description` (one row per distinct title+type)
    - relationships: `source, target, text_unit_ids, weight, description`
    """
    settings = get_settings().graph
    model = get_graph_completion_model()

    raw_entities, raw_relationships = await extract_graph(
        text_units=chunks_df,
        callbacks=NoopWorkflowCallbacks(),
        text_column="text",
        id_column="id",
        model=model,
        prompt=GRAPH_EXTRACTION_PROMPT,
        entity_types=settings.entity_types,
        max_gleanings=settings.max_gleanings,
        num_threads=4,
        async_type=AsyncType.AsyncIO,
    )

    if raw_entities.empty:
        return raw_entities, raw_relationships

    entity_summaries, relationship_summaries = await summarize_descriptions(
        entities_df=raw_entities,
        relationships_df=raw_relationships,
        callbacks=NoopWorkflowCallbacks(),
        model=model,
        max_summary_length=500,
        max_input_tokens=4000,
        prompt=SUMMARIZE_PROMPT,
        num_threads=4,
    )

    relationships = raw_relationships
    if not raw_relationships.empty:
        relationships = raw_relationships.drop(columns=["description"]).merge(
            relationship_summaries, on=["source", "target"], how="left"
        )
    entities = raw_entities.drop(columns=["description"]).merge(
        entity_summaries, on="title", how="left"
    )
    return entities, relationships
