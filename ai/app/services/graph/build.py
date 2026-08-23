"""The per-document graph-build orchestrator — Phase 2's entry point, run by
`app/worker.py` for every `graph_extract` job. Loads the chunks a `POST
/v1/ingest` call just wrote, runs GraphRAG's own extraction + summarization
over them, and merges the result into the *global* `entities`/`relationships`
tables (entities are global rows; scope lives on `entity_mentions` and
`relationships.collection_ids` — see the plan's schema notes).
"""

from __future__ import annotations

import uuid

import pandas as pd
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Chunk, Document, Entity, EntityMention, Job, Relationship
from app.services.graph.collections import root_collection_id
from app.services.graph.extract import extract_and_summarize
from app.services.ingestion.embed import embed_texts


async def build_graph_for_document(session: AsyncSession, job: Job) -> None:
    """Runs entity/relationship extraction for one document's chunks and
    queues the next stage (`clustering`) for the document's root collection.
    Idempotent-ish: re-running merges into the same global entities by
    `(workspace_id, kind, canonical)`, it doesn't insert duplicates of them.
    """
    document = await session.get(Document, job.document_id)
    assert document is not None, f"job {job.id} references a missing document {job.document_id}"

    chunks = (
        (await session.execute(select(Chunk).where(Chunk.document_id == document.id)))
        .scalars()
        .all()
    )
    if not chunks:
        document.status = "ready"
        await _enqueue_clustering(session, job.workspace_id, document.collection_id)
        return

    chunks_df = pd.DataFrame(
        {"id": [str(c.id) for c in chunks], "text": [c.content for c in chunks]}
    )
    entities_df, relationships_df = await extract_and_summarize(chunks_df)

    if not entities_df.empty:
        vectors, model, dims = await embed_texts(entities_df["description"].fillna("").tolist())
        entities_df = entities_df.assign(
            description_embedding=vectors, embedding_model=model, embedding_dims=dims
        )

    title_to_id = await _merge_entities(session, job.workspace_id, entities_df)

    if not relationships_df.empty:
        await _merge_relationships(
            session, job.workspace_id, document.collection_id, relationships_df, title_to_id
        )
        await _write_entity_mentions(
            session, job.workspace_id, document.collection_id, document.id, entities_df, title_to_id
        )

    document.status = "ready"
    await session.flush()
    await _enqueue_clustering(session, job.workspace_id, document.collection_id)


async def _merge_entities(
    session: AsyncSession, workspace_id: uuid.UUID, entities_df: pd.DataFrame
) -> dict[str, uuid.UUID]:
    """Upserts by `(workspace_id, kind, canonical)`. Returns `title -> entity.id`."""
    if entities_df.empty:
        return {}

    kinds = [str(k).lower() for k in entities_df["type"]]
    titles = list(entities_df["title"])
    existing = (
        (
            await session.execute(
                select(Entity).where(
                    Entity.workspace_id == workspace_id, Entity.canonical.in_(titles)
                )
            )
        )
        .scalars()
        .all()
    )
    existing_by_key = {(e.kind, e.canonical): e for e in existing}

    title_to_id: dict[str, uuid.UUID] = {}
    for row, kind in zip(entities_df.itertuples(index=False), kinds, strict=True):
        key = (kind, row.title)
        entity = existing_by_key.get(key)
        if entity is None:
            entity = Entity(
                workspace_id=workspace_id,
                kind=kind,
                label=row.title,
                canonical=row.title,
                description=row.description,
                description_embedding=row.description_embedding,
                frequency=int(row.frequency),
            )
            session.add(entity)
            existing_by_key[key] = entity
        else:
            entity.description = row.description
            entity.description_embedding = row.description_embedding
            entity.frequency += int(row.frequency)
        await session.flush()
        title_to_id[row.title] = entity.id
    return title_to_id


async def _merge_relationships(
    session: AsyncSession,
    workspace_id: uuid.UUID,
    collection_id: uuid.UUID,
    relationships_df: pd.DataFrame,
    title_to_id: dict[str, uuid.UUID],
) -> None:
    """Upserts by `(workspace_id, source_id, target_id)` so weight accumulates
    across documents instead of leaving `cluster_graph`'s own dedupe (`keep=
    "last"`) to silently drop every earlier edge's weight."""
    pairs = [
        (title_to_id[r.source], title_to_id[r.target])
        for r in relationships_df.itertuples(index=False)
        if r.source in title_to_id and r.target in title_to_id
    ]
    existing = []
    if pairs:
        existing = (
            (
                await session.execute(
                    select(Relationship).where(
                        Relationship.workspace_id == workspace_id,
                        Relationship.source_id.in_([p[0] for p in pairs]),
                    )
                )
            )
            .scalars()
            .all()
        )
    existing_by_pair = {(r.source_id, r.target_id): r for r in existing}

    for row in relationships_df.itertuples(index=False):
        if row.source not in title_to_id or row.target not in title_to_id:
            continue
        source_id = title_to_id[row.source]
        target_id = title_to_id[row.target]
        chunk_ids = [uuid.UUID(cid) for cid in row.text_unit_ids]
        rel = existing_by_pair.get((source_id, target_id))
        if rel is None:
            rel = Relationship(
                workspace_id=workspace_id,
                source_id=source_id,
                target_id=target_id,
                description=row.description,
                weight=float(row.weight),
                chunk_ids=chunk_ids,
                collection_ids=[collection_id],
            )
            session.add(rel)
            existing_by_pair[(source_id, target_id)] = rel
        else:
            rel.description = row.description
            rel.weight += float(row.weight)
            rel.chunk_ids = list({*rel.chunk_ids, *chunk_ids})
            if collection_id not in rel.collection_ids:
                rel.collection_ids = [*rel.collection_ids, collection_id]
    await session.flush()


async def _write_entity_mentions(
    session: AsyncSession,
    workspace_id: uuid.UUID,
    collection_id: uuid.UUID,
    document_id: uuid.UUID,
    entities_df: pd.DataFrame,
    title_to_id: dict[str, uuid.UUID],
) -> None:
    for row in entities_df.itertuples(index=False):
        entity_id = title_to_id.get(row.title)
        if entity_id is None:
            continue
        for chunk_id in row.text_unit_ids:
            session.add(
                EntityMention(
                    workspace_id=workspace_id,
                    entity_id=entity_id,
                    chunk_id=uuid.UUID(chunk_id),
                    document_id=document_id,
                    collection_id=collection_id,
                )
            )
    await session.flush()


async def _enqueue_clustering(
    session: AsyncSession, workspace_id: uuid.UUID, collection_id: uuid.UUID
) -> None:
    """Debounced: skip if a `clustering` job for this root is already queued."""
    root_id = await root_collection_id(session, collection_id)
    already_queued = await session.scalar(
        select(Job.id).where(
            Job.workspace_id == workspace_id,
            Job.collection_id == root_id,
            Job.stage == "clustering",
            Job.status == "queued",
        )
    )
    if already_queued is None:
        session.add(
            Job(
                workspace_id=workspace_id,
                collection_id=root_id,
                stage="clustering",
                status="queued",
            )
        )
    await session.flush()
