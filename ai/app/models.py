"""SQLAlchemy 2.0 declarative models — the single source of truth for the schema.

Every table carries `workspace_id` with a fixed default so a later merge into
the backend's `rag.*` schema is a data migration, not a schema rewrite.
Nothing reads `workspace_id` yet.

Vector columns are `Vector(settings.embedding.dimensions)` — one Python value
feeds both this file and the Alembic migration generated from it. Changing
the setting later still requires a new migration (`ALTER COLUMN ... TYPE
vector(N)`); this only removes the *second* place the number could go stale.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    ARRAY,
    Computed,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.config import get_settings

_settings = get_settings()
EMBEDDING_DIM = _settings.embedding.dimensions
ZERO_WORKSPACE = uuid.UUID("00000000-0000-0000-0000-000000000000")


class Base(DeclarativeBase):
    pass


def _uuid_pk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def _workspace_col() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), nullable=False, default=ZERO_WORKSPACE)


def _collection_fk() -> ForeignKeyConstraint:
    """The tenancy-safe reference to the backend's folder tree.

    The folders live in `app.collections` (owned by the backend, guarded by
    RLS). Carrying `workspace_id` into the reference — the same composite
    pattern `app.collections` uses for its own self-reference — makes a chunk
    pointing at another tenant's folder unrepresentable, rather than merely
    filtered.
    """
    return ForeignKeyConstraint(
        ("collection_id", "workspace_id"),
        ("app.collections.id", "app.collections.workspace_id"),
        ondelete="CASCADE",
    )


class Document(Base):
    """One row per ingested file."""

    __tablename__ = "documents"
    __table_args__ = (
        UniqueConstraint("workspace_id", "sha256", name="uq_documents_workspace_sha256"),
        _collection_fk(),
    )

    id: Mapped[uuid.UUID] = _uuid_pk()
    workspace_id: Mapped[uuid.UUID] = _workspace_col()
    collection_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    source_name: Mapped[str] = mapped_column(Text, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(127), nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    page_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ocr_pages: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="ready")
    metadata_json: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Chunk(Base):
    """GraphRAG TextUnit, with page/heading provenance GraphRAG's own chunker drops."""

    __tablename__ = "chunks"

    id: Mapped[uuid.UUID] = _uuid_pk()
    workspace_id: Mapped[uuid.UUID] = _workspace_col()
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False
    )
    collection_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    ord: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    heading_path: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    page_from: Mapped[int | None] = mapped_column(Integer, nullable=True)
    page_to: Mapped[int | None] = mapped_column(Integer, nullable=True)
    token_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    n_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    entity_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(UUID(as_uuid=True)), nullable=False, default=list
    )
    relationship_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(UUID(as_uuid=True)), nullable=False, default=list
    )
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIM), nullable=True)
    embedding_model: Mapped[str | None] = mapped_column(String(127), nullable=True)
    embedding_dims: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tsv = mapped_column(
        TSVECTOR,
        Computed("to_tsvector('simple'::regconfig, content)", persisted=True),
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        _collection_fk(),
        Index(
            "ix_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
        Index("ix_chunks_tsv", "tsv", postgresql_using="gin"),
        Index("ix_chunks_collection_id", "collection_id"),
    )


class Entity(Base):
    """GraphRAG Entity — global row; scope lives on `entity_mentions`."""

    __tablename__ = "entities"
    __table_args__ = (
        UniqueConstraint(
            "workspace_id",
            "kind",
            "canonical",
            name="uq_entities_workspace_kind_canonical",
            postgresql_nulls_not_distinct=True,
        ),
        Index(
            "ix_entities_description_embedding_hnsw",
            "description_embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"description_embedding": "vector_cosine_ops"},
        ),
    )

    id: Mapped[uuid.UUID] = _uuid_pk()
    workspace_id: Mapped[uuid.UUID] = _workspace_col()
    kind: Mapped[str] = mapped_column(String(63), nullable=False)
    label: Mapped[str] = mapped_column(Text, nullable=False)
    canonical: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_embedding: Mapped[list[float] | None] = mapped_column(
        Vector(EMBEDDING_DIM), nullable=True
    )
    frequency: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    degree: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class EntityMention(Base):
    """Entity ↔ chunk ↔ document ↔ folder. This is where scope actually lives."""

    __tablename__ = "entity_mentions"
    __table_args__ = (
        _collection_fk(),
        Index("ix_entity_mentions_collection_id", "collection_id"),
    )

    id: Mapped[uuid.UUID] = _uuid_pk()
    workspace_id: Mapped[uuid.UUID] = _workspace_col()
    entity_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("entities.id", ondelete="CASCADE"), nullable=False
    )
    chunk_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("chunks.id", ondelete="CASCADE"), nullable=False
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False
    )
    collection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), nullable=False
    )
    community_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    span_start: Mapped[int | None] = mapped_column(Integer, nullable=True)
    span_end: Mapped[int | None] = mapped_column(Integer, nullable=True)


class Relationship(Base):
    """GraphRAG Relationship (edge list). Additive to `rag.*`."""

    __tablename__ = "relationships"
    __table_args__ = (Index("ix_relationships_source_target", "source_id", "target_id"),)

    id: Mapped[uuid.UUID] = _uuid_pk()
    workspace_id: Mapped[uuid.UUID] = _workspace_col()
    source_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("entities.id", ondelete="CASCADE"), nullable=False
    )
    target_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("entities.id", ondelete="CASCADE"), nullable=False
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    weight: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    combined_degree: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    chunk_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(UUID(as_uuid=True)), nullable=False, default=list
    )
    collection_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(UUID(as_uuid=True)), nullable=False, default=list
    )


class Community(Base):
    """Leiden output. Computed per root collection — see plan's schema notes."""

    __tablename__ = "communities"
    __table_args__ = (Index("ix_communities_root_collection_id", "root_collection_id"),)

    id: Mapped[uuid.UUID] = _uuid_pk()
    workspace_id: Mapped[uuid.UUID] = _workspace_col()
    community: Mapped[int] = mapped_column(Integer, nullable=False)
    parent: Mapped[int | None] = mapped_column(Integer, nullable=True)
    children: Mapped[list[int]] = mapped_column(ARRAY(Integer), nullable=False, default=list)
    level: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str | None] = mapped_column(Text, nullable=True)
    entity_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(UUID(as_uuid=True)), nullable=False, default=list
    )
    relationship_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(UUID(as_uuid=True)), nullable=False, default=list
    )
    chunk_ids: Mapped[list[uuid.UUID]] = mapped_column(
        ARRAY(UUID(as_uuid=True)), nullable=False, default=list
    )
    size: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    root_collection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), nullable=False
    )
    period: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CommunityReport(Base):
    """LLM community report."""

    __tablename__ = "community_reports"
    __table_args__ = (
        Index(
            "ix_community_reports_content_embedding_hnsw",
            "content_embedding",
            postgresql_using="hnsw",
            postgresql_with={"m": 16, "ef_construction": 64},
            postgresql_ops={"content_embedding": "vector_cosine_ops"},
        ),
        Index("ix_community_reports_root_collection_id", "root_collection_id"),
    )

    id: Mapped[uuid.UUID] = _uuid_pk()
    workspace_id: Mapped[uuid.UUID] = _workspace_col()
    community: Mapped[int] = mapped_column(Integer, nullable=False)
    level: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str | None] = mapped_column(Text, nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    full_content: Mapped[str | None] = mapped_column(Text, nullable=True)
    rank: Mapped[float | None] = mapped_column(Float, nullable=True)
    rating_explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    findings: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    full_content_json: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    content_embedding: Mapped[list[float] | None] = mapped_column(
        Vector(EMBEDDING_DIM), nullable=True
    )
    root_collection_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), nullable=False
    )


class DocLink(Base):
    """Shared-entity doc graph — powers 'Related docs (N)'."""

    __tablename__ = "doc_links"
    __table_args__ = (Index("ix_doc_links_src_id", "src_id"),)

    id: Mapped[uuid.UUID] = _uuid_pk()
    workspace_id: Mapped[uuid.UUID] = _workspace_col()
    src_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False
    )
    dst_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(31), nullable=False, default="shared_entity")
    weight: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)


class Job(Base):
    """`FOR UPDATE SKIP LOCKED` queue."""

    __tablename__ = "jobs"
    __table_args__ = (Index("ix_jobs_stage_created_at", "stage", "created_at"),)

    id: Mapped[uuid.UUID] = _uuid_pk()
    workspace_id: Mapped[uuid.UUID] = _workspace_col()
    collection_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    document_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    stage: Mapped[str] = mapped_column(String(31), nullable=False, default="parse")
    status: Mapped[str] = mapped_column(String(31), nullable=False, default="queued")
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=5)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    payload: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
