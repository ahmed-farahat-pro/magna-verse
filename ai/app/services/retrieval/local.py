"""Local search — GraphRAG's own `LocalSearch` engine, driven by
Postgres-scoped DataFrames instead of parquet output. The entity-anchored
ranking, token-budget trimming and citation assembly below `LocalSearch` are
GraphRAG's own; only the DataFrame hand-off and the query-time vector store
(`memory_vector_store.py`) are ours.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field

from graphrag.query.context_builder.entity_extraction import EntityVectorStoreKey
from graphrag.query.indexer_adapters import (
    read_indexer_entities,
    read_indexer_relationships,
    read_indexer_reports,
    read_indexer_text_units,
)
from graphrag.query.structured_search.base import SearchResult
from graphrag.query.structured_search.local_search.mixed_context import LocalSearchMixedContext
from graphrag.query.structured_search.local_search.search import LocalSearch
from graphrag_vectors.vector_store import VectorStoreDocument
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Chunk, CommunityReport, Entity
from app.services.graph.collections import root_collection_id
from app.services.graph.llm_adapter import get_graph_completion_model, get_graph_embedding_model
from app.services.retrieval.context import (
    chunks_to_text_units_df,
    communities_to_frame,
    entities_relationships_to_frames,
    load_entity_text_unit_ids,
    load_scoped_chunks,
    load_scoped_communities_reports,
    load_scoped_entities_relationships,
    reports_to_frame,
)
from app.services.retrieval.memory_vector_store import InMemoryVectorStore


@dataclass(slots=True)
class LocalSearchOutcome:
    result: SearchResult | None
    entities: list[Entity] = field(default_factory=list)
    chunks: list[Chunk] = field(default_factory=list)
    reports: list[CommunityReport] = field(default_factory=list)
    text_unit_ids_by_entity: dict[uuid.UUID, list[str]] = field(default_factory=dict)


async def local_search(
    session: AsyncSession,
    query: str,
    collection_ids: list[uuid.UUID],
    response_type: str = "multiple paragraphs",
) -> LocalSearchOutcome:
    if not collection_ids:
        return LocalSearchOutcome(result=None)

    settings = get_settings()
    community_level = settings.graph.community_level

    chunks = await load_scoped_chunks(session, collection_ids)
    entities, relationships = await load_scoped_entities_relationships(session, collection_ids)
    text_unit_ids_by_entity = await load_entity_text_unit_ids(
        session, collection_ids, [e.id for e in entities]
    )
    # Communities/reports are computed per root; a query's scope may be any
    # subtree, but its root is always the community set that covers it.
    root_id = await root_collection_id(session, collection_ids[0])
    communities, reports = await load_scoped_communities_reports(session, root_id)

    text_units_df = chunks_to_text_units_df(chunks)
    entities_df, relationships_df = entities_relationships_to_frames(
        entities, relationships, text_unit_ids_by_entity
    )
    communities_df = communities_to_frame(communities)
    reports_df = reports_to_frame(reports)

    indexer_text_units = read_indexer_text_units(text_units_df) if not text_units_df.empty else []
    indexer_entities = (
        read_indexer_entities(entities_df, communities_df, community_level)
        if not entities_df.empty
        else []
    )
    indexer_relationships = (
        read_indexer_relationships(relationships_df) if not relationships_df.empty else []
    )
    indexer_reports = (
        read_indexer_reports(reports_df, communities_df, community_level)
        if not reports_df.empty and not communities_df.empty
        else []
    )

    vector_documents = [
        VectorStoreDocument(id=e.id, vector=e.description_embedding, data={"title": e.title})
        for e in indexer_entities
        if e.description_embedding
    ]
    vector_store = InMemoryVectorStore(vector_documents)

    completion_model = get_graph_completion_model()
    context_builder = LocalSearchMixedContext(
        community_reports=indexer_reports,
        text_units=indexer_text_units,
        entities=indexer_entities,
        relationships=indexer_relationships,
        covariates={},
        entity_text_embeddings=vector_store,
        embedding_vectorstore_key=EntityVectorStoreKey.ID,
        text_embedder=get_graph_embedding_model(),
        tokenizer=completion_model.tokenizer,
    )

    engine = LocalSearch(
        model=completion_model,
        context_builder=context_builder,
        tokenizer=completion_model.tokenizer,
        response_type=response_type,
        context_builder_params={
            "text_unit_prop": 0.5,
            "community_prop": 0.25,
            "top_k_mapped_entities": 10,
            "top_k_relationships": 10,
            "include_entity_rank": True,
            "include_relationship_weight": True,
            "include_community_rank": False,
            "return_candidate_context": False,
            "embedding_vectorstore_key": EntityVectorStoreKey.ID,
            "max_context_tokens": 8000,
        },
    )
    result = await engine.search(query)
    return LocalSearchOutcome(
        result=result,
        entities=entities,
        chunks=chunks,
        reports=reports,
        text_unit_ids_by_entity=text_unit_ids_by_entity,
    )
