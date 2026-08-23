"""Global search — GraphRAG's own `GlobalSearch` map-reduce engine over
community reports, scoped to one root collection and community level. The
map/reduce batching and point-rating logic is GraphRAG's own; this file only
builds the scoped DataFrames it reads from.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field

from graphrag.prompts.query.global_search_knowledge_system_prompt import GENERAL_KNOWLEDGE_INSTRUCTION
from graphrag.prompts.query.global_search_map_system_prompt import MAP_SYSTEM_PROMPT
from graphrag.prompts.query.global_search_reduce_system_prompt import REDUCE_SYSTEM_PROMPT
from graphrag.query.indexer_adapters import read_indexer_communities, read_indexer_entities, read_indexer_reports
from graphrag.query.structured_search.base import SearchResult
from graphrag.query.structured_search.global_search.community_context import GlobalCommunityContext
from graphrag.query.structured_search.global_search.search import GlobalSearch
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import CommunityReport
from app.services.graph.llm_adapter import get_graph_completion_model
from app.services.retrieval.context import (
    communities_to_frame,
    entities_relationships_to_frames,
    load_scoped_communities_reports,
    load_scoped_entities_relationships,
    reports_to_frame,
)


@dataclass(slots=True)
class GlobalSearchOutcome:
    result: SearchResult | None
    reports: list[CommunityReport] = field(default_factory=list)


async def global_search(
    session: AsyncSession,
    query: str,
    root_collection_id: uuid.UUID,
    response_type: str = "multiple paragraphs",
) -> GlobalSearchOutcome:
    settings = get_settings()
    community_level = settings.graph.community_level

    communities, reports = await load_scoped_communities_reports(session, root_collection_id)
    if not communities or not reports:
        return GlobalSearchOutcome(result=None)

    entities, _relationships = await load_scoped_entities_relationships(
        session, [root_collection_id]
    )
    entities_df, _ = entities_relationships_to_frames(entities, [])
    communities_df = communities_to_frame(communities)
    reports_df = reports_to_frame(reports)

    indexer_communities = read_indexer_communities(communities_df, reports_df)
    indexer_reports = read_indexer_reports(reports_df, communities_df, community_level)
    indexer_entities = (
        read_indexer_entities(entities_df, communities_df, community_level)
        if not entities_df.empty
        else []
    )

    completion_model = get_graph_completion_model()
    tokenizer = completion_model.tokenizer

    context_builder = GlobalCommunityContext(
        community_reports=indexer_reports,
        communities=indexer_communities,
        entities=indexer_entities,
        tokenizer=tokenizer,
    )

    engine = GlobalSearch(
        model=completion_model,
        map_system_prompt=MAP_SYSTEM_PROMPT,
        reduce_system_prompt=REDUCE_SYSTEM_PROMPT,
        general_knowledge_inclusion_prompt=GENERAL_KNOWLEDGE_INSTRUCTION,
        context_builder=context_builder,
        tokenizer=tokenizer,
        max_data_tokens=8000,
        map_max_length=1000,
        reduce_max_length=2000,
        allow_general_knowledge=False,
        json_mode=False,
        context_builder_params={
            "use_community_summary": False,
            "shuffle_data": True,
            "include_community_rank": True,
            "min_community_rank": 0,
            "community_rank_name": "rank",
            # Community occurrence weighting needs a fuller entity/text-unit
            # graph than a folder-scoped query builds — with it on, an empty
            # or degenerate weight column divides by a zero max and crashes.
            "include_community_weight": False,
            "max_context_tokens": 8000,
            "context_name": "Reports",
        },
        response_type=response_type,
    )
    result = await engine.search(query)
    return GlobalSearchOutcome(result=result, reports=reports)
