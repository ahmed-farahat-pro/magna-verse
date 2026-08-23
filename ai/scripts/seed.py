"""Folders are no longer seeded here — they live in `app.collections`, created
through the backend (under RLS, attributed to a real user). This script now
just lists the roots this database can see, so a dev can copy an id into a
minted token without opening a SQL client.

Run after `alembic upgrade head`.
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import text  # noqa: E402

from app.db import async_session  # noqa: E402


async def main() -> None:
    async with async_session() as session:
        rows = await session.execute(
            text(
                "select id, name, workspace_id from app.collections "
                "where parent_id is null order by created_at limit 20"
            )
        )
        found = False
        for id_, name, ws in rows.all():
            found = True
            print(f"  {id_}  {name}  (workspace {ws})")
        if not found:
            print("No root collections in app.collections yet — create one via the backend.")


if __name__ == "__main__":
    asyncio.run(main())
