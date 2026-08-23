"""Community reports — GraphRAG's own local-context builder and report
extractor, called through the same plain-DataFrame function GraphRAG's CLI
itself composes (`graphrag.index.workflows.create_community_reports.
create_community_reports`), just fed DataFrames built from a Postgres query
scoped to one root collection instead of a parquet table.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

import json_repair
import pandas as pd
from graphrag.callbacks.noop_workflow_callbacks import NoopWorkflowCallbacks
from graphrag.config.defaults import graphrag_config_defaults
from graphrag.config.enums import AsyncType
from graphrag.index.workflows.create_community_reports import create_community_reports
from graphrag.prompts.index.community_report import COMMUNITY_REPORT_PROMPT
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Community, CommunityReport, Entity, Relationship
from app.services.graph.llm_adapter import get_graph_completion_model
from app.services.ingestion.embed import embed_texts


async def rebuild_community_reports(session: AsyncSession, workspace_id: uuid.UUID, root_id: uuid.UUID) -> None:
    communities = (
        (await session.execute(select(Community).where(Community.root_collection_id == root_id)))
        .scalars()
        .all()
    )
    await session.execute(delete(CommunityReport).where(CommunityReport.root_collection_id == root_id))
    if not communities:
        return

    entity_ids = {eid for c in communities for eid in c.entity_ids}
    relationship_ids = {rid for c in communities for rid in c.relationship_ids}
    entities = (
        (await session.execute(select(Entity).where(Entity.id.in_(entity_ids)))).scalars().all()
    )
    relationships = (
        (
            await session.execute(
                select(Relationship).where(Relationship.id.in_(relationship_ids))
            )
        )
        .scalars()
        .all()
    ) if relationship_ids else []

    entities_df, relationships_df, communities_df = _build_frames(communities, entities, relationships)

    model = get_graph_completion_model()
    defaults = graphrag_config_defaults.community_reports
    reports_df = await create_community_reports(
        relationships=relationships_df,
        entities=entities_df,
        communities=communities_df,
        claims_input=None,
        callbacks=NoopWorkflowCallbacks(),
        model=model,
        tokenizer=model.tokenizer,
        prompt=COMMUNITY_REPORT_PROMPT,
        max_input_length=defaults.max_input_length,
        max_report_length=defaults.max_length,
        num_threads=4,
        async_type=AsyncType.AsyncIO,
    )
    if reports_df.empty:
        return

    vectors, embed_model, dims = await embed_texts(reports_df["full_content"].fillna("").tolist())

    for (_, row), vector in zip(reports_df.iterrows(), vectors, strict=True):
        full_content_json = row["full_content_json"]
        if isinstance(full_content_json, str):
            full_content_json = json_repair.loads(full_content_json)
        session.add(
            CommunityReport(
                workspace_id=workspace_id,
                community=int(row["community"]),
                level=int(row["level"]),
                title=row["title"],
                summary=row["summary"],
                full_content=row["full_content"],
                rank=row["rank"],
                rating_explanation=row["rating_explanation"],
                findings=list(row["findings"]) if row["findings"] is not None else None,
                full_content_json=full_content_json,
                content_embedding=vector,
                root_collection_id=root_id,
            )
        )
    await session.flush()


def _build_frames(
    communities: list[Community], entities: list[Entity], relationships: list[Relationship]
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    entities_df = pd.DataFrame(
        {
            "id": [str(e.id) for e in entities],
            "human_readable_id": list(range(len(entities))),
            "title": [e.canonical for e in entities],
            "type": [e.kind for e in entities],
            "description": [e.description or "" for e in entities],
            "degree": [e.degree for e in entities],
        }
    )
    canonical_by_id = {e.id: e.canonical for e in entities}
    relationships_df = pd.DataFrame(
        {
            "id": [str(r.id) for r in relationships],
            "human_readable_id": list(range(len(relationships))),
            "source": [canonical_by_id.get(r.source_id, "") for r in relationships],
            "target": [canonical_by_id.get(r.target_id, "") for r in relationships],
            "description": [r.description or "" for r in relationships],
            "weight": [r.weight for r in relationships],
            "combined_degree": [r.combined_degree for r in relationships],
        }
    )
    communities_df = pd.DataFrame(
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
            "period": [
                (c.period or datetime.now(timezone.utc)).date().isoformat() for c in communities
            ],
            "size": [c.size for c in communities],
        }
    )
    return entities_df, relationships_df, communities_df
