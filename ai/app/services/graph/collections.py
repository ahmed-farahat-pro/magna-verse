"""Two recursive collection-tree walks used only by the graph build — distinct
from `app/scope.py`'s `resolve_scope`, which resolves a *token's* roots. These
resolve a *job's* `collection_id` (no token in scope by the time a worker
picks up a job) down to a subtree, or up to the root that owns a community set.
"""

from __future__ import annotations

import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

# The folder tree is `app.collections` — owned by the backend, not mirrored
# here. Unqualified `collections` would resolve to a table that does not exist
# in this deployment and the walk would return nothing.
_SUBTREE_CTE = """
WITH RECURSIVE tree AS (
    SELECT id FROM app.collections WHERE id = :root
    UNION ALL
    SELECT c.id FROM app.collections c JOIN tree t ON c.parent_id = t.id
)
SELECT id FROM tree
"""

_ROOT_CTE = """
WITH RECURSIVE up AS (
    SELECT id, parent_id FROM app.collections WHERE id = :cid
    UNION ALL
    SELECT c.id, c.parent_id FROM app.collections c JOIN up ON c.id = up.parent_id
)
SELECT id FROM up WHERE parent_id IS NULL
"""


async def subtree_ids(session: AsyncSession, root_id: uuid.UUID) -> list[uuid.UUID]:
    """`root_id` and every descendant — this is what "communities are computed
    per root collection" means: everything a document under that root could
    ever be scoped to."""
    rows = await session.execute(text(_SUBTREE_CTE), {"root": root_id})
    return [row[0] for row in rows.all()]


async def root_collection_id(session: AsyncSession, collection_id: uuid.UUID) -> uuid.UUID:
    """Walk `parent_id` up to the top — a collection with no parent returns itself."""
    rows = await session.execute(text(_ROOT_CTE), {"cid": collection_id})
    row = rows.first()
    assert row is not None, f"collection {collection_id} not found while resolving its root"
    return row[0]
