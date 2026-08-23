"""FastAPI app: `POST /v1/ingest`, `GET /v1/jobs/{job_id}`, `POST /v1/query`,
`GET /v1/graph`, `GET /healthz`.
"""

from __future__ import annotations

import json
import uuid

from fastapi import Depends, FastAPI, Form, HTTPException, Query, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db import assert_embedding_dimensions_match, get_session
from app.llm import OpenRouterCompletion
from app.models import Job, ZERO_WORKSPACE
from app.schemas import (
    ChunkScoresOut,
    CommunityOut,
    EntityOut,
    ErrorResponse,
    GraphResponse,
    HealthzResponse,
    IngestResponse,
    JobResponse,
    QualityOut,
    QueryRequest,
    QueryResponse,
    RejectedPageOut,
    ResultOut,
    ScopeOut,
)
from app.scope import ScopeContext, require_read, require_write, resolve_scope
from app.services.graph.collections import root_collection_id
from app.services.ingestion.pipeline import run_ingest
from app.services.ingestion.upload import intake
from app.services.retrieval.basic import basic_search
from app.services.retrieval.context import document_titles_by_chunk_id
from app.services.retrieval.global_ import global_search
from app.services.retrieval.graph_view import build_graph_view
from app.services.retrieval.local import local_search

_UNAUTHORIZED = {"model": ErrorResponse, "description": "Missing, expired, or invalid bearer token."}
_FORBIDDEN = {"model": ErrorResponse, "description": "Token does not grant the required access to this scope."}

settings = get_settings()

app = FastAPI(title="MagnaVERSE AI service", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.service.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def _startup() -> None:
    await assert_embedding_dimensions_match()


@app.get("/healthz", response_model=HealthzResponse)
async def healthz() -> dict:
    return {"status": "ok"}


@app.post(
    "/v1/ingest",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=IngestResponse,
    responses={
        400: {"model": ErrorResponse, "description": "`metadata` form field was present but not valid JSON."},
        401: _UNAUTHORIZED,
        403: _FORBIDDEN,
    },
)
async def ingest(
    file: UploadFile,
    title: str | None = Form(default=None),
    metadata: str | None = Form(default=None, description="Optional JSON object string, e.g. '{\"author\": \"acme\"}'."),
    ctx: ScopeContext = Depends(require_write),
    session: AsyncSession = Depends(get_session),
) -> dict:
    if not ctx.roots:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "empty scope")
    # The destination folder is the token's own root — no route accepts a
    # `collection_id` argument, multipart or otherwise.
    collection_id = ctx.roots[0]

    parsed_metadata = None
    if metadata:
        try:
            parsed_metadata = json.loads(metadata)
        except json.JSONDecodeError as exc:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"metadata is not valid JSON: {exc}") from exc

    sniffed = await intake(file)
    result = await run_ingest(
        session,
        sniffed=sniffed,
        collection_id=collection_id,
        title=title or file.filename or "untitled",
        metadata=parsed_metadata,
        workspace_id=ctx.tid or ZERO_WORKSPACE,
    )
    await session.commit()

    return {
        "document_id": result.document_id,
        "job_id": result.job_id,
        "status": "ready" if result.deduped else "queued",
        "deduped": result.deduped,
        "chunks": result.chunks,
        "pages": result.pages,
        "ocr_pages": result.ocr_pages,
        "quality": QualityOut(
            rejected=[
                RejectedPageOut(page=r.page, reason=r.reason, score=r.score, script=r.script)
                for r in result.rejected
            ]
        ),
    }


@app.get(
    "/v1/jobs/{job_id}",
    response_model=JobResponse,
    responses={
        401: _UNAUTHORIZED,
        403: _FORBIDDEN,
        404: {"model": ErrorResponse, "description": "No job with this id in the caller's scope."},
    },
)
async def get_job(
    job_id: uuid.UUID,
    ctx: ScopeContext = Depends(require_write),
    session: AsyncSession = Depends(get_session),
) -> dict:
    job = await session.get(Job, job_id)
    if job is None or job.collection_id not in ctx.roots:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "job not found")
    return {
        "id": job.id,
        "stage": job.stage,
        "status": job.status,
        "attempts": job.attempts,
        "last_error": job.last_error,
    }


@app.post(
    "/v1/query",
    response_model=QueryResponse,
    responses={401: _UNAUTHORIZED, 403: _FORBIDDEN},
)
async def query(
    body: QueryRequest,
    ctx: ScopeContext = Depends(require_read),
    session: AsyncSession = Depends(get_session),
) -> dict:
    ids = await resolve_scope(ctx, session)
    if not ids:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "empty scope")

    scope_out = ScopeOut(
        collection_id=ctx.roots[0], include_children=ctx.include_children, resolved=len(ids)
    )

    if body.mode == "basic":
        hits = await basic_search(body.query, ids, top_k=body.top_k)
        titles = await document_titles_by_chunk_id(session, [h.chunk_id for h in hits])
        results = [
            ResultOut(
                chunk_id=h.chunk_id,
                document_id=h.document_id,
                title=titles.get(str(h.chunk_id), (str(h.document_id), h.document_id))[0],
                page=h.page_from,
                text=h.text,
                score=h.score,
                scores=ChunkScoresOut(vector=h.scores.get("vector"), fts=h.scores.get("fts")),
                heading_path=h.heading_path,
            )
            for h in hits
        ]
        answer = None
        if body.answer and hits:
            context = "\n\n".join(f"[{i + 1}] {h.text}" for i, h in enumerate(hits[:8]))
            answer = await OpenRouterCompletion().complete(
                f"Answer the question using only the context below. Cite sources by "
                f"their [n] number.\n\nContext:\n{context}\n\nQuestion: {body.query}"
            )
        return QueryResponse(mode="basic", scope=scope_out, results=results, answer=answer)

    if body.mode == "local":
        outcome = await local_search(session, body.query, ids)
        if outcome.result is None:
            return QueryResponse(mode="local", scope=scope_out)

        top_entities = sorted(outcome.entities, key=lambda e: e.degree, reverse=True)[: body.top_k]
        chunks_by_id = {c.id: c for c in outcome.chunks}
        seen: set[uuid.UUID] = set()
        results: list[ResultOut] = []
        for entity in top_entities:
            for chunk_id_str in outcome.text_unit_ids_by_entity.get(entity.id, []):
                chunk = chunks_by_id.get(uuid.UUID(chunk_id_str))
                if chunk is None or chunk.id in seen or len(results) >= body.top_k:
                    continue
                seen.add(chunk.id)
                results.append(
                    ResultOut(
                        chunk_id=chunk.id,
                        document_id=chunk.document_id,
                        title=str(chunk.document_id),
                        page=chunk.page_from,
                        text=chunk.content,
                        score=1.0,
                        heading_path=list(chunk.heading_path or []),
                        expanded_from=f"entity:{entity.id}",
                    )
                )
        return QueryResponse(
            mode="local",
            scope=scope_out,
            results=results,
            entities=[
                EntityOut(id=e.id, label=e.label, kind=e.kind, description=e.description)
                for e in top_entities
            ],
            communities=[
                CommunityOut(
                    community=r.community, level=r.level, title=r.title, summary=r.summary, rank=r.rank
                )
                for r in outcome.reports
            ],
            answer=str(outcome.result.response) if body.answer else None,
            context_tokens=outcome.result.prompt_tokens,
        )

    # global
    root_id = await root_collection_id(session, ids[0])
    outcome = await global_search(session, body.query, root_id)
    if outcome.result is None:
        return QueryResponse(mode="global", scope=scope_out)

    top_reports = sorted(outcome.reports, key=lambda r: (r.rank or 0), reverse=True)[: body.top_k]
    return QueryResponse(
        mode="global",
        scope=scope_out,
        communities=[
            CommunityOut(
                community=r.community, level=r.level, title=r.title, summary=r.summary, rank=r.rank
            )
            for r in top_reports
        ],
        answer=str(outcome.result.response) if body.answer else None,
        context_tokens=outcome.result.prompt_tokens,
    )


@app.get(
    "/v1/graph",
    response_model=GraphResponse,
    responses={401: _UNAUTHORIZED, 403: _FORBIDDEN},
)
async def graph(
    level: int | None = Query(None, ge=0, description="Restrict community nodes to this hierarchy level."),
    limit: int | None = Query(
        None, ge=1, le=2000, description="Cap the number of entity nodes returned, highest-degree first."
    ),
    ctx: ScopeContext = Depends(require_read),
    session: AsyncSession = Depends(get_session),
) -> dict:
    # Token-only scope, same as every other read — no collection_id query param exists.
    ids = await resolve_scope(ctx, session)
    if not ids:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "empty scope")

    nodes, edges = await build_graph_view(session, ids, level=level, limit=limit)
    return {
        "scope": ScopeOut(collection_id=ctx.roots[0], include_children=ctx.include_children, resolved=len(ids)),
        "nodes": nodes,
        "edges": edges,
    }

