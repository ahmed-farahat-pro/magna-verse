"""Pydantic response models — the OpenAPI contract for every route in `main.py`.

Kept separate from `app/models.py` (SQLAlchemy) so response shape can diverge
from storage shape without touching the ORM.
"""

from __future__ import annotations

import uuid
from typing import Literal

from pydantic import BaseModel, Field


class ErrorResponse(BaseModel):
    detail: str = Field(..., description="Human-readable error message.")


class HealthzResponse(BaseModel):
    status: Literal["ok"]


class RejectedPageOut(BaseModel):
    page: int = Field(..., description="1-based page number within the source document.")
    reason: str = Field(
        ..., description="Why the quality gate rejected this page, e.g. 'low_confidence', 'unsupported_script'."
    )
    score: float = Field(..., description="Quality score in [0, 1]; below the configured threshold triggers rejection.")
    script: str = Field(..., description="Detected script/language tag, e.g. 'ar', 'en', 'mixed'.")


class QualityOut(BaseModel):
    rejected: list[RejectedPageOut] = Field(
        default_factory=list,
        description="Pages dropped by the OCR/text-quality gate; their content was not chunked or embedded.",
    )


class IngestResponse(BaseModel):
    document_id: uuid.UUID
    job_id: uuid.UUID | None = Field(
        None, description="Queued graph-extraction job id, or null when the upload deduped against an existing document."
    )
    status: Literal["ready", "queued"] = Field(
        ...,
        description=(
            "'ready' when the file's sha256 already existed (re-parented, nothing new queued); "
            "'queued' when chunks were written and a graph-extract job was enqueued."
        ),
    )
    deduped: bool = Field(..., description="True if this file's sha256 already existed in the workspace.")
    chunks: int = Field(..., description="Number of new chunks written and embedded (0 when deduped).")
    pages: int = Field(..., description="Total page count of the source document.")
    ocr_pages: int = Field(..., description="Number of pages that required OCR instead of native text extraction.")
    quality: QualityOut


class JobResponse(BaseModel):
    id: uuid.UUID
    stage: str = Field(..., description="Pipeline stage, e.g. 'graph_extract'.")
    status: str = Field(..., description="Queue status: 'queued', 'running', 'done', or 'failed'.")
    attempts: int = Field(..., description="Number of times this job has been picked up by a worker.")
    last_error: str | None = Field(None, description="Error message from the most recent failed attempt, if any.")


class QueryRequest(BaseModel):
    query: str = Field(..., min_length=1, description="The natural-language question.")
    mode: Literal["basic", "local", "global"] = Field(
        "local",
        description=(
            "'basic': pgvector + full-text over chunks, RRF-fused. "
            "'local': GraphRAG entity-anchored local search. "
            "'global': GraphRAG map-reduce over community reports."
        ),
    )
    top_k: int = Field(20, ge=1, le=100, description="Max chunks/entities considered (basic/local modes).")
    community_level: int | None = Field(
        None, description="Community hierarchy level for local/global modes; defaults to GRAPH__COMMUNITY_LEVEL."
    )
    answer: bool = Field(
        False, description="If true, the service also composes a natural-language answer; otherwise only `results`."
    )


class ScopeOut(BaseModel):
    collection_id: uuid.UUID
    include_children: bool
    resolved: int = Field(..., description="Number of collection ids the token's scope resolved to.")


class ChunkScoresOut(BaseModel):
    vector: float | None = None
    fts: float | None = None


class ResultOut(BaseModel):
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    title: str
    page: int | None = None
    text: str
    score: float
    scores: ChunkScoresOut = Field(default_factory=ChunkScoresOut)
    heading_path: list[str] = Field(default_factory=list)
    expanded_from: str | None = Field(
        None, description="'entity:<id>' when this chunk was pulled in via local search's entity anchoring."
    )


class EntityOut(BaseModel):
    id: uuid.UUID
    label: str
    kind: str
    description: str | None = None
    score: float | None = None


class CommunityOut(BaseModel):
    community: int
    level: int
    title: str | None = None
    summary: str | None = None
    rank: float | None = None


class QueryResponse(BaseModel):
    mode: Literal["basic", "local", "global"]
    scope: ScopeOut
    results: list[ResultOut] = Field(default_factory=list)
    entities: list[EntityOut] = Field(default_factory=list)
    communities: list[CommunityOut] = Field(default_factory=list)
    answer: str | None = None
    context_tokens: int | None = None


class GraphNodeOut(BaseModel):
    id: str = Field(..., description="Namespaced id, e.g. 'entity:<uuid>', unique across all node types.")
    type: Literal["document", "entity", "community"]
    label: str
    level: int | None = Field(None, description="Community hierarchy level; only set on 'community' nodes.")
    community: int | None = Field(None, description="GraphRAG community number; only set on 'community' nodes.")
    degree: int | None = Field(None, description="Entity graph degree; only set on 'entity' nodes.")
    size: int | None = Field(None, description="Document page count, or community member count.")


class GraphEdgeOut(BaseModel):
    source: str
    target: str
    type: Literal["mentions", "related", "in_community"]
    weight: float


class GraphResponse(BaseModel):
    scope: ScopeOut
    nodes: list[GraphNodeOut] = Field(default_factory=list)
    edges: list[GraphEdgeOut] = Field(default_factory=list)

