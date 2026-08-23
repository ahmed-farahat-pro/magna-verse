"""Builds the `{nodes, edges}` payload for `GET /v1/graph` — token-scoped, shaped
for `3d-force-graph`. Reuses the same scoped Postgres->object loaders `local.py`/
`global_.py` already use (`app/services/retrieval/context.py`); this file only
owns the node/edge assembly, not a new query path.
"""

from __future__ import annotations

import uuid
from collections import Counter

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Document, EntityMention
from app.schemas import GraphEdgeOut, GraphNodeOut
from app.services.graph.collections import root_collection_id
from app.services.retrieval.context import (
    load_scoped_communities_reports,
    load_scoped_entities_relationships,
)


async def build_graph_view(
    session: AsyncSession,
    collection_ids: list[uuid.UUID],
    level: int | None = None,
    limit: int | None = None,
) -> tuple[list[GraphNodeOut], list[GraphEdgeOut]]:
    if not collection_ids:
        return [], []

    documents = (
        (await session.execute(select(Document).where(Document.collection_id.in_(collection_ids))))
        .scalars()
        .all()
    )
    entities, relationships = await load_scoped_entities_relationships(session, collection_ids)

    # Communities are computed per root collection, not per token scope — walk
    # up from the first resolved id, same as `POST /v1/query` mode "global".
    root_id = await root_collection_id(session, collection_ids[0])
    communities, _reports = await load_scoped_communities_reports(session, root_id)
    if level is not None:
        communities = [c for c in communities if c.level == level]

    if limit is not None and len(entities) > limit:
        entities = sorted(entities, key=lambda e: e.degree, reverse=True)[:limit]
    entity_ids = {e.id for e in entities}

    nodes: list[GraphNodeOut] = [
        GraphNodeOut(id=f"document:{doc.id}", type="document", label=doc.title, size=doc.page_count)
        for doc in documents
    ]
    nodes += [
        GraphNodeOut(
            id=f"entity:{entity.id}",
            type="entity",
            label=entity.label or entity.canonical,
            degree=entity.degree,
        )
        for entity in entities
    ]
    nodes += [
        GraphNodeOut(
            id=f"community:{community.id}",
            type="community",
            label=community.title or f"Community {community.community}",
            level=community.level,
            community=community.community,
            size=community.size,
        )
        for community in communities
    ]

    edges: list[GraphEdgeOut] = []

    if entity_ids and documents:
        doc_ids = [d.id for d in documents]
        rows = await session.execute(
            select(EntityMention.entity_id, EntityMention.document_id).where(
                EntityMention.collection_id.in_(collection_ids),
                EntityMention.entity_id.in_(entity_ids),
                EntityMention.document_id.in_(doc_ids),
            )
        )
        mention_counts: Counter[tuple[uuid.UUID, uuid.UUID]] = Counter()
        for entity_id, document_id in rows.all():
            mention_counts[(entity_id, document_id)] += 1
        edges += [
            GraphEdgeOut(
                source=f"entity:{entity_id}",
                target=f"document:{document_id}",
                type="mentions",
                weight=float(count),
            )
            for (entity_id, document_id), count in mention_counts.items()
        ]

    edges += [
        GraphEdgeOut(
            source=f"entity:{rel.source_id}", target=f"entity:{rel.target_id}", type="related", weight=rel.weight
        )
        for rel in relationships
        if rel.source_id in entity_ids and rel.target_id in entity_ids
    ]

    for community in communities:
        for raw_eid in community.entity_ids:
            eid = raw_eid if isinstance(raw_eid, uuid.UUID) else uuid.UUID(str(raw_eid))
            if eid in entity_ids:
                edges.append(
                    GraphEdgeOut(
                        source=f"entity:{eid}", target=f"community:{community.id}", type="in_community", weight=1.0
                    )
                )

    return nodes, edges
