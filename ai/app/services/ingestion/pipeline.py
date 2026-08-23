"""Orchestrates ingestion stages 10-16 end to end. Each stage is a pure
function; this module is the only place they're wired together, and it is
what `POST /v1/ingest` calls.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Chunk, Document, Job, ZERO_WORKSPACE
from app.services.ingestion.chunk import ChunkInput, chunk_pages
from app.services.ingestion.embed import embed_texts
from app.services.ingestion.ocr import ocr_image, ocr_pdf_pages
from app.services.ingestion.parse import parse
from app.services.ingestion.text_quality import assess_page
from app.services.ingestion.upload import SniffedUpload

_IMAGE_KINDS = {"png", "jpg", "webp", "tiff"}


@dataclass(frozen=True, slots=True)
class RejectedPage:
    page: int
    reason: str
    score: float
    script: str


@dataclass(slots=True)
class IngestResult:
    document_id: uuid.UUID
    job_id: uuid.UUID | None
    deduped: bool
    chunks: int
    pages: int
    ocr_pages: int
    rejected: list[RejectedPage] = field(default_factory=list)


async def _resolve_pages(
    sniffed: SniffedUpload,
) -> tuple[list[ChunkInput], int, int, list[RejectedPage]]:
    """Returns (chunk_inputs, page_count, ocr_page_count, rejected)."""
    settings = get_settings()
    rejected: list[RejectedPage] = []
    ocr_pages = 0

    if sniffed.kind in _IMAGE_KINDS:
        result = await ocr_image(sniffed.raw)
        if not result.quality.valid:
            rejected.append(
                RejectedPage(
                    page=1,
                    reason=result.quality.reason or "ocr_failed",
                    score=result.quality.score,
                    script=result.quality.script,
                )
            )
            return [], 1, 1, rejected
        return (
            [ChunkInput(page=1, heading_path=[], text=result.text)],
            1,
            1,
            rejected,
        )

    parsed_pages = parse(sniffed.raw, sniffed.kind)
    chunk_inputs: list[ChunkInput] = []
    ocr_targets: list[int] = []  # 0-based page indices needing OCR (pdf only)

    assessments = [assess_page(p.clean_text) for p in parsed_pages]

    for idx, (page, quality) in enumerate(zip(parsed_pages, assessments)):
        if quality.valid:
            chunk_inputs.append(
                ChunkInput(page=page.page, heading_path=page.heading_path, text=page.clean_text)
            )
            continue

        if sniffed.kind == "pdf":
            ocr_targets.append(idx)
        else:
            rejected.append(
                RejectedPage(
                    page=page.page,
                    reason=quality.reason or "low_quality",
                    score=quality.score,
                    script=quality.script,
                )
            )

    if ocr_targets:
        if len(ocr_targets) > settings.upload.max_ocr_pages:
            ocr_targets = ocr_targets[: settings.upload.max_ocr_pages]
        ocr_results = await ocr_pdf_pages(sniffed.raw, ocr_targets)
        ocr_pages = len(ocr_results)
        for res in ocr_results:
            if res.quality.valid:
                chunk_inputs.append(ChunkInput(page=res.page, heading_path=[], text=res.text))
            else:
                rejected.append(
                    RejectedPage(
                        page=res.page,
                        reason=res.quality.reason or "ocr_failed",
                        score=res.quality.score,
                        script=res.quality.script,
                    )
                )

    chunk_inputs.sort(key=lambda c: c.page)
    return chunk_inputs, len(parsed_pages), ocr_pages, rejected


async def run_ingest(
    session: AsyncSession,
    *,
    sniffed: SniffedUpload,
    collection_id: uuid.UUID,
    title: str,
    metadata: dict | None = None,
    workspace_id: uuid.UUID = ZERO_WORKSPACE,
) -> IngestResult:
    existing = await session.scalar(
        select(Document).where(
            Document.workspace_id == workspace_id, Document.sha256 == sniffed.sha256
        )
    )
    if existing is not None:
        existing.collection_id = collection_id  # re-parent, never re-embed
        await session.flush()
        n_chunks = await session.scalar(
            select(Chunk.id).where(Chunk.document_id == existing.id).limit(1)
        )
        return IngestResult(
            document_id=existing.id,
            job_id=None,
            deduped=True,
            chunks=0 if n_chunks is None else await _count_chunks(session, existing.id),
            pages=existing.page_count,
            ocr_pages=existing.ocr_pages,
        )

    chunk_inputs, page_count, ocr_page_count, rejected = await _resolve_pages(sniffed)

    document = Document(
        workspace_id=workspace_id,
        collection_id=collection_id,
        title=title,
        source_name=title,
        mime_type=sniffed.kind,
        sha256=sniffed.sha256,
        page_count=page_count,
        ocr_pages=ocr_page_count,
        status="processing",
        metadata_json=metadata,
    )
    session.add(document)
    await session.flush()

    n_written = 0
    if chunk_inputs:
        chunks = chunk_pages(chunk_inputs)
        if chunks:
            vectors, model, dims = await embed_texts([c.content for c in chunks])
            for c, vec in zip(chunks, vectors):
                session.add(
                    Chunk(
                        workspace_id=workspace_id,
                        document_id=document.id,
                        collection_id=collection_id,
                        ord=c.ord,
                        content=c.content,
                        heading_path=c.heading_path,
                        page_from=c.page_from,
                        page_to=c.page_to,
                        token_count=c.n_tokens,
                        n_tokens=c.n_tokens,
                        embedding=vec,
                        embedding_model=model,
                        embedding_dims=dims,
                    )
                )
            n_written = len(chunks)
    await session.flush()

    job = Job(
        workspace_id=workspace_id,
        collection_id=collection_id,
        document_id=document.id,
        stage="graph_extract",
        status="queued",
    )
    session.add(job)
    await session.flush()

    return IngestResult(
        document_id=document.id,
        job_id=job.id,
        deduped=False,
        chunks=n_written,
        pages=page_count,
        ocr_pages=ocr_page_count,
        rejected=rejected,
    )


async def _count_chunks(session: AsyncSession, document_id: uuid.UUID) -> int:
    from sqlalchemy import func

    return (
        await session.scalar(
            select(func.count(Chunk.id)).where(Chunk.document_id == document_id)
        )
    ) or 0
