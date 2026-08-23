"""Derives `doc_links` from shared entities — the "Related docs (N)" edge
list. Recomputed for a root's whole subtree whenever that root's community
set is rebuilt, since it's cheap (one self-join) compared to clustering/
reporting and needs to reflect the same graph snapshot.
"""

from __future__ import annotations

import uuid

from sqlalchemy import delete, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DocLink

_SHARED_ENTITY_COUNTS = """
SELECT em1.document_id AS src_id, em2.document_id AS dst_id, COUNT(DISTINCT em1.entity_id) AS weight
FROM entity_mentions em1
JOIN entity_mentions em2
  ON em1.entity_id = em2.entity_id AND em1.document_id < em2.document_id
WHERE em1.workspace_id = :workspace_id
  AND em1.collection_id = ANY(:ids) AND em2.collection_id = ANY(:ids)
GROUP BY em1.document_id, em2.document_id
"""


async def rebuild_doc_links(
    session: AsyncSession, workspace_id: uuid.UUID, subtree_collection_ids: list[uuid.UUID]
) -> None:
    rows = await session.execute(
        text(_SHARED_ENTITY_COUNTS),
        {"workspace_id": workspace_id, "ids": subtree_collection_ids},
    )
    pairs = rows.all()

    doc_ids = {row.src_id for row in pairs} | {row.dst_id for row in pairs}
    if doc_ids:
        await session.execute(
            delete(DocLink).where(
                DocLink.workspace_id == workspace_id,
                DocLink.kind == "shared_entity",
                DocLink.src_id.in_(doc_ids),
            )
        )
    for row in pairs:
        session.add(
            DocLink(
                workspace_id=workspace_id,
                src_id=row.src_id,
                dst_id=row.dst_id,
                kind="shared_entity",
                weight=float(row.weight),
            )
        )
    await session.flush()
