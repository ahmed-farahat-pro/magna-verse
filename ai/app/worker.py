"""`SELECT ... FOR UPDATE SKIP LOCKED` drain loop over `jobs` — a second
process (`scripts/worker.py`), not a background task inside the FastAPI app,
so a crash mid-graph-build never takes the ingest API down with it. The job
row carries its own `collection_id`; by the time a worker picks it up the
uploader's short-lived scope token is long expired, and minting a
replacement on their behalf would be forging one.
"""

from __future__ import annotations

import asyncio
import logging

from sqlalchemy import select

from app.db import async_session
from app.models import Job
from app.services.graph.build import build_graph_for_document
from app.services.graph.cluster import rebuild_communities
from app.services.graph.report import rebuild_community_reports

logger = logging.getLogger(__name__)


async def _claim_job() -> Job | None:
    async with async_session() as session:
        result = await session.execute(
            select(Job)
            .where(Job.status == "queued")
            .order_by(Job.created_at)
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        job = result.scalar_one_or_none()
        if job is not None:
            job.status = "running"
            job.attempts += 1
        await session.commit()
        return job


async def _run_stage(job: Job) -> None:
    async with async_session() as session:
        if job.stage == "graph_extract":
            fresh = await session.get(Job, job.id)
            assert fresh is not None
            await build_graph_for_document(session, fresh)
        elif job.stage == "clustering":
            await rebuild_communities(session, job.workspace_id, job.collection_id)
        elif job.stage == "reporting":
            await rebuild_community_reports(session, job.workspace_id, job.collection_id)
        else:
            raise ValueError(f"unknown job stage {job.stage!r}")

        done = await session.get(Job, job.id)
        assert done is not None
        done.status = "done"
        await session.commit()


async def _mark_failed(job_id, error: str) -> None:
    async with async_session() as session:
        job = await session.get(Job, job_id)
        if job is None:
            return
        job.last_error = error[:2000]
        job.status = "failed" if job.attempts >= job.max_attempts else "queued"
        await session.commit()


async def drain_once() -> bool:
    """Claims and runs one job. Returns False when the queue was empty."""
    job = await _claim_job()
    if job is None:
        return False
    try:
        await _run_stage(job)
    except Exception as exc:  # noqa: BLE001 - a failed stage requeues, it never crashes the loop
        logger.exception("job %s (stage=%s) failed", job.id, job.stage)
        await _mark_failed(job.id, str(exc))
    return True


async def run_forever(poll_interval: float = 2.0) -> None:
    logger.info("worker started, polling every %.1fs when idle", poll_interval)
    while True:
        worked = await drain_once()
        if not worked:
            await asyncio.sleep(poll_interval)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run_forever())
