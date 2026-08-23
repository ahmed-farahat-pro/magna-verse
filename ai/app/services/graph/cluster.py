"""Community detection, run per **root** collection — a Leiden partition of a
whole graph does not survive an arbitrary subtree filter, so every ingest
into any descendant schedules a full rebuild of its root's community set
(see the plan's "how communities interact with folders" note). Delete-and-
reinsert on every rebuild; simpler than an incremental diff and Leiden's own
output isn't stable enough across runs to diff meaningfully anyway.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import datetime, timezone

import pandas as pd
from sqlalchemy import cast, delete, select
from sqlalchemy.dialects.postgresql import ARRAY as PGArray
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Community, Entity, EntityMention, Job, Relationship
from app.services.graph.collections import subtree_ids
from app.services.graph.doc_links import rebuild_doc_links


async def rebuild_communities(session: AsyncSession, workspace_id: uuid.UUID, root_id: uuid.UUID) -> None:
    settings = get_settings().graph
    ids = await subtree_ids(session, root_id)

    ids_array = cast(ids, PGArray(PGUUID(as_uuid=True)))
    relationships = (
        (
            await session.execute(
                select(Relationship).where(
                    Relationship.workspace_id == workspace_id,
                    Relationship.collection_ids.op("&&")(ids_array),
                )
            )
        )
        .scalars()
        .all()
    )

    await session.execute(delete(Community).where(Community.root_collection_id == root_id))

    if not relationships:
        await rebuild_doc_links(session, workspace_id, ids)
        await _enqueue_reporting(session, workspace_id, root_id)
        return

    entity_ids = {r.source_id for r in relationships} | {r.target_id for r in relationships}
    entities = (
        (await session.execute(select(Entity).where(Entity.id.in_(entity_ids)))).scalars().all()
    )
    canonical_by_id = {e.id: e.canonical for e in entities}
    id_by_canonical = {e.canonical: e.id for e in entities}

    edges_df = pd.DataFrame(
        {
            "source": [canonical_by_id[r.source_id] for r in relationships],
            "target": [canonical_by_id[r.target_id] for r in relationships],
            "weight": [r.weight for r in relationships],
        }
    )

    from graphrag.index.operations.cluster_graph import cluster_graph

    clusters = cluster_graph(
        edges_df, max_cluster_size=settings.max_cluster_size, use_lcc=settings.use_lcc, seed=settings.seed
    )

    # node -> community per level, for assigning each relationship to its (level, community)
    node_community_by_level: dict[int, dict[str, int]] = defaultdict(dict)
    rows: list[Community] = []
    for level, community, parent, nodes in clusters:
        node_ids = [id_by_canonical[n] for n in nodes if n in id_by_canonical]
        for n in nodes:
            node_community_by_level[level][n] = community
        rows.append(
            Community(
                workspace_id=workspace_id,
                community=community,
                parent=None if parent == -1 else parent,
                level=level,
                title=f"Community {community}",
                entity_ids=node_ids,
                root_collection_id=root_id,
                period=datetime.now(timezone.utc),
            )
        )

    rel_ids_by_key: dict[tuple[int, int], list[uuid.UUID]] = defaultdict(list)
    chunk_ids_by_key: dict[tuple[int, int], set[uuid.UUID]] = defaultdict(set)
    for level, node_community in node_community_by_level.items():
        for rel in relationships:
            src = canonical_by_id[rel.source_id]
            dst = canonical_by_id[rel.target_id]
            src_c = node_community.get(src)
            dst_c = node_community.get(dst)
            if src_c is not None and src_c == dst_c:
                rel_ids_by_key[(level, src_c)].append(rel.id)
                chunk_ids_by_key[(level, src_c)].update(rel.chunk_ids)

    children_by_key: dict[tuple[int, int], list[int]] = defaultdict(list)
    by_level = defaultdict(dict)
    for row in rows:
        by_level[row.level][row.community] = row
    for row in rows:
        if row.parent is not None and (row.level - 1) in by_level and row.parent in by_level[row.level - 1]:
            children_by_key[(row.level - 1, row.parent)].append(row.community)

    for row in rows:
        key = (row.level, row.community)
        row.relationship_ids = rel_ids_by_key.get(key, [])
        row.chunk_ids = list(chunk_ids_by_key.get(key, set()))
        row.children = children_by_key.get(key, [])
        row.size = len(row.entity_ids)
        session.add(row)
    await session.flush()

    # degree = number of distinct relationship endpoints, scoped to this subtree's graph
    degree: dict[uuid.UUID, int] = defaultdict(int)
    for r in relationships:
        degree[r.source_id] += 1
        degree[r.target_id] += 1
    for entity in entities:
        entity.degree = degree.get(entity.id, 0)

    await _backfill_entity_mentions(
        session, workspace_id, ids, settings.community_level, by_level, id_by_canonical, entities
    )

    await rebuild_doc_links(session, workspace_id, ids)
    await _enqueue_reporting(session, workspace_id, root_id)


async def _backfill_entity_mentions(
    session: AsyncSession,
    workspace_id: uuid.UUID,
    subtree_collection_ids: list[uuid.UUID],
    community_level: int,
    by_level: dict[int, dict[int, Community]],
    id_by_canonical: dict[str, uuid.UUID],
    entities: list[Entity],
) -> None:
    level_rows = by_level.get(community_level) or next(iter(by_level.values()), {})
    entity_to_community: dict[uuid.UUID, uuid.UUID] = {}
    for community_row in level_rows.values():
        for entity_id in community_row.entity_ids:
            entity_to_community[entity_id] = community_row.id

    mentions = (
        (
            await session.execute(
                select(EntityMention).where(
                    EntityMention.workspace_id == workspace_id,
                    EntityMention.collection_id.in_(subtree_collection_ids),
                    EntityMention.entity_id.in_(list(entity_to_community.keys())),
                )
            )
        )
        .scalars()
        .all()
    )
    for mention in mentions:
        mention.community_id = entity_to_community.get(mention.entity_id)
    await session.flush()


async def _enqueue_reporting(session: AsyncSession, workspace_id: uuid.UUID, root_id: uuid.UUID) -> None:
    already_queued = await session.scalar(
        select(Job.id).where(
            Job.workspace_id == workspace_id,
            Job.collection_id == root_id,
            Job.stage == "reporting",
            Job.status == "queued",
        )
    )
    if already_queued is None:
        session.add(
            Job(workspace_id=workspace_id, collection_id=root_id, stage="reporting", status="queued")
        )
    await session.flush()
