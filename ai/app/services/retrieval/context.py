"""Shared Postgres -> GraphRAG-object adapters for all three query modes.
Scope always arrives as a resolved list of collection ids (`app/scope.py`'s
`resolve_scope`) or a single root collection id — never a token, never
unfiltered. Builds the same plain DataFrames Phase 2's graph build hands to
GraphRAG's indexing operations, now handed to GraphRAG's query-side
`read_indexer_*` adapters instead.
"""

from __future__ import annotations

import uuid

import pandas as pd
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Chunk, Community, CommunityReport, Document, Entity, EntityMention, Relationship


async def load_scoped_chunks(session: AsyncSession, collection_ids: list[uuid.UUID]) -> list[Chunk]:
    if not collection_ids:
        return []
    rows = await session.execute(select(Chunk).where(Chunk.collection_id.in_(collection_ids)))
    return list(rows.scalars().all())


def chunks_to_text_units_df(chunks: list[Chunk]) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "id": [str(c.id) for c in chunks],
            "text": [c.content for c in chunks],
            "n_tokens": [c.n_tokens for c in chunks],
            "document_id": [str(c.document_id) for c in chunks],
        }
    )


async def load_scoped_entities_relationships(
    session: AsyncSession, collection_ids: list[uuid.UUID]
) -> tuple[list[Entity], list[Relationship]]:
    """Entities/relationships mentioned within scope — entities are global
    rows, but `entity_mentions`/`relationships.collection_ids` carry scope."""
    if not collection_ids:
        return [], []
    entity_ids = (
        (
            await session.execute(
                select(EntityMention.entity_id)
                .where(EntityMention.collection_id.in_(collection_ids))
                .distinct()
            )
        )
        .scalars()
        .all()
    )
    if not entity_ids:
        return [], []
    entities = (
        (await session.execute(select(Entity).where(Entity.id.in_(entity_ids)))).scalars().all()
    )
    relationships = (
        (
            await session.execute(
                select(Relationship).where(
                    Relationship.source_id.in_(entity_ids),
                    Relationship.target_id.in_(entity_ids),
                )
            )
        )
        .scalars()
        .all()
    )
    return entities, relationships


async def load_entity_text_unit_ids(
    session: AsyncSession, collection_ids: list[uuid.UUID], entity_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[str]]:
    if not entity_ids or not collection_ids:
        return {}
    rows = await session.execute(
        select(EntityMention.entity_id, EntityMention.chunk_id).where(
            EntityMention.collection_id.in_(collection_ids),
            EntityMention.entity_id.in_(entity_ids),
        )
    )
    by_entity: dict[uuid.UUID, list[str]] = {}
    for entity_id, chunk_id in rows.all():
        by_entity.setdefault(entity_id, []).append(str(chunk_id))
    return by_entity


def entities_relationships_to_frames(
    entities: list[Entity],
    relationships: list[Relationship],
    text_unit_ids_by_entity: dict[uuid.UUID, list[str]] | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    text_unit_ids_by_entity = text_unit_ids_by_entity or {}
    canonical_by_id = {e.id: e.canonical for e in entities}
    entities_df = pd.DataFrame(
        {
            "id": [str(e.id) for e in entities],
            "human_readable_id": list(range(len(entities))),
            "title": [e.canonical for e in entities],
            "type": [e.kind for e in entities],
            "description": [e.description or "" for e in entities],
            "degree": [e.degree for e in entities],
            "description_embedding": [e.description_embedding for e in entities],
            "text_unit_ids": [text_unit_ids_by_entity.get(e.id, []) for e in entities],
        }
    )
    relationships_df = pd.DataFrame(
        {
            "id": [str(r.id) for r in relationships],
            "human_readable_id": list(range(len(relationships))),
            "source": [canonical_by_id.get(r.source_id, "") for r in relationships],
            "target": [canonical_by_id.get(r.target_id, "") for r in relationships],
            "description": [r.description or "" for r in relationships],
            "weight": [r.weight for r in relationships],
            "combined_degree": [r.combined_degree for r in relationships],
            "text_unit_ids": [[str(cid) for cid in r.chunk_ids] for r in relationships],
        }
    )
    return entities_df, relationships_df


async def load_scoped_communities_reports(
    session: AsyncSession, root_collection_id: uuid.UUID
) -> tuple[list[Community], list[CommunityReport]]:
    communities = (
        (
            await session.execute(
                select(Community).where(Community.root_collection_id == root_collection_id)
            )
        )
        .scalars()
        .all()
    )
    reports = (
        (
            await session.execute(
                select(CommunityReport).where(
                    CommunityReport.root_collection_id == root_collection_id
                )
            )
        )
        .scalars()
        .all()
    )
    return communities, reports


def communities_to_frame(communities: list[Community]) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "id": [str(c.id) for c in communities],
            "human_readable_id": [c.community for c in communities],
            "community": [c.community for c in communities],
            "level": [c.level for c in communities],
            "parent": [-1 if c.parent is None else c.parent for c in communities],
            "children": [c.children for c in communities],
            "title": [c.title for c in communities],
            "entity_ids": [[str(eid) for eid in c.entity_ids] for c in communities],
            "relationship_ids": [[str(rid) for rid in c.relationship_ids] for c in communities],
            "text_unit_ids": [[str(cid) for cid in c.chunk_ids] for c in communities],
        }
    )


def reports_to_frame(reports: list[CommunityReport]) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "id": [str(r.id) for r in reports],
            "community": [r.community for r in reports],
            "level": [r.level for r in reports],
            "title": [r.title or "" for r in reports],
            "summary": [r.summary or "" for r in reports],
            "full_content": [r.full_content or "" for r in reports],
            "rank": [r.rank for r in reports],
        }
    )


async def document_titles_by_chunk_id(
    session: AsyncSession, chunk_ids: list[uuid.UUID]
) -> dict[str, tuple[str, uuid.UUID]]:
    """`chunk_id -> (document_title, document_id)` — the citation enrichment
    GraphRAG's generic context builders don't carry, since they know about
    `TextUnit`/`Entity`, not about our `documents.title`."""
    if not chunk_ids:
        return {}
    rows = await session.execute(
        select(Chunk.id, Chunk.document_id, Document.title)
        .join(Document, Document.id == Chunk.document_id)
        .where(Chunk.id.in_(chunk_ids))
    )
    return {str(cid): (title, doc_id) for cid, doc_id, title in rows.all()}
