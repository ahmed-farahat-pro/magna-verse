-- ai/supabase-ai-schema.sql — the GraphRAG corpus, as one paste for the
-- Supabase SQL editor.
--
-- Equivalent to `cd ai && alembic upgrade head`, for when running alembic
-- from a machine is more friction than a paste. Schema-qualified by hand
-- (alembic relies on search_path; the SQL editor does not set it).
--
-- Idempotent-ish: guarded drops at the bottom of each block are NOT included
-- — run this once on a fresh project. To rebuild, drop schema ai cascade.
--
-- Order matters: entities/jobs/communities/community_reports/documents first
-- (no intra-schema FKs), then relationships/chunks/doc_links/entity_mentions.
-- The composite FKs to app.collections REQUIRE the app.* migrations to have
-- run first (backend/supabase/migrations/*.sql, in filename order).

create extension if not exists vector;
create schema if not exists ai;

-- ---- entities ---------------------------------------------------------------
create table ai.entities (
  id           uuid primary key,
  workspace_id uuid not null,
  kind         varchar(63) not null,
  label        text not null,
  canonical    text not null,
  description  text,
  description_embedding vector(1536),
  frequency    integer not null,
  degree       integer not null,
  created_at   timestamptz not null default now(),
  unique nulls not distinct (workspace_id, kind, canonical)
);
create index ix_entities_description_embedding_hnsw
  on ai.entities using hnsw (description_embedding vector_cosine_ops)
  with (m = 16, ef_construction = 64);

-- ---- jobs -------------------------------------------------------------------
create table ai.jobs (
  id            uuid primary key,
  workspace_id  uuid not null,
  collection_id uuid not null,
  document_id   uuid,
  stage         varchar(31) not null,
  status        varchar(31) not null,
  attempts      integer not null,
  max_attempts  integer not null,
  last_error    text,
  payload       jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index ix_jobs_stage_created_at on ai.jobs (stage, created_at);

-- ---- communities ------------------------------------------------------------
create table ai.communities (
  id                  uuid primary key,
  workspace_id        uuid not null,
  community           integer not null,
  parent              integer,
  children            integer[] not null,
  level               integer not null,
  title               text,
  entity_ids          uuid[] not null,
  relationship_ids    uuid[] not null,
  chunk_ids           uuid[] not null,
  size                integer not null,
  root_collection_id  uuid not null,
  period              timestamptz
);
create index ix_communities_root_collection_id on ai.communities (root_collection_id);

-- ---- community_reports --------------------------------------------------------
create table ai.community_reports (
  id                 uuid primary key,
  workspace_id       uuid not null,
  community          integer not null,
  level              integer not null,
  title              text,
  summary            text,
  full_content       text,
  rank               double precision,
  rating_explanation text,
  findings           jsonb,
  full_content_json  jsonb,
  content_embedding  vector(1536),
  root_collection_id uuid not null
);
create index ix_community_reports_content_embedding_hnsw
  on ai.community_reports using hnsw (content_embedding vector_cosine_ops)
  with (m = 16, ef_construction = 64);
create index ix_community_reports_root_collection_id
  on ai.community_reports (root_collection_id);

-- ---- documents ----------------------------------------------------------------
create table ai.documents (
  id            uuid primary key,
  workspace_id  uuid not null,
  collection_id uuid not null,
  title         text not null,
  source_name   text not null,
  mime_type     varchar(127) not null,
  sha256        varchar(64) not null,
  page_count    integer not null,
  ocr_pages     integer not null,
  status        varchar(32) not null,
  metadata_json jsonb,
  created_at    timestamptz not null default now(),
  unique (workspace_id, sha256),
  -- tenant-safe: a document can only be filed in a folder of its own workspace
  foreign key (collection_id, workspace_id)
    references app.collections (id, workspace_id) on delete cascade
);

-- ---- relationships --------------------------------------------------------------
create table ai.relationships (
  id               uuid primary key,
  workspace_id     uuid not null,
  source_id        uuid not null references ai.entities (id) on delete cascade,
  target_id        uuid not null references ai.entities (id) on delete cascade,
  description      text,
  weight           double precision not null,
  combined_degree  integer not null,
  chunk_ids        uuid[] not null,
  collection_ids   uuid[] not null
);
create index ix_relationships_source_target on ai.relationships (source_id, target_id);

-- ---- chunks -----------------------------------------------------------------------
create table ai.chunks (
  id              uuid primary key,
  workspace_id    uuid not null,
  document_id     uuid not null references ai.documents (id) on delete cascade,
  collection_id   uuid not null,
  ord             integer not null,
  content         text not null,
  heading_path    text[] not null,
  page_from       integer,
  page_to         integer,
  token_count     integer not null,
  n_tokens        integer not null,
  entity_ids      uuid[] not null,
  relationship_ids uuid[] not null,
  embedding       vector(1536),
  embedding_model varchar(127),
  embedding_dims  integer,
  tsv             tsvector generated always as (to_tsvector('simple'::regconfig, content)) stored,
  created_at      timestamptz not null default now(),
  foreign key (collection_id, workspace_id)
    references app.collections (id, workspace_id) on delete cascade
);
create index ix_chunks_collection_id on ai.chunks (collection_id);
create index ix_chunks_embedding_hnsw
  on ai.chunks using hnsw (embedding vector_cosine_ops)
  with (m = 16, ef_construction = 64);
create index ix_chunks_tsv on ai.chunks using gin (tsv);

-- ---- doc_links ----------------------------------------------------------------------
create table ai.doc_links (
  id           uuid primary key,
  workspace_id uuid not null,
  src_id       uuid not null references ai.documents (id) on delete cascade,
  dst_id       uuid not null references ai.documents (id) on delete cascade,
  kind         varchar(31) not null,
  weight       double precision not null
);
create index ix_doc_links_src_id on ai.doc_links (src_id);

-- ---- entity_mentions ------------------------------------------------------------------
create table ai.entity_mentions (
  id            uuid primary key,
  workspace_id  uuid not null,
  entity_id     uuid not null references ai.entities (id) on delete cascade,
  chunk_id      uuid not null references ai.chunks (id) on delete cascade,
  document_id   uuid not null references ai.documents (id) on delete cascade,
  collection_id uuid not null,
  community_id  uuid,
  span_start    integer,
  span_end      integer,
  foreign key (collection_id, workspace_id)
    references app.collections (id, workspace_id) on delete cascade
);
create index ix_entity_mentions_collection_id on ai.entity_mentions (collection_id);

-- ---- alembic bookkeeping ---------------------------------------------------------------
-- Marks revision 60bce82baec0 as applied, so a later `alembic upgrade head`
-- from a machine (new revisions, env.py pins version_table_schema='ai') sees
-- this schema as current instead of trying to recreate it.
create table if not exists ai.alembic_version (
  version_num varchar(32) not null primary key
);
insert into ai.alembic_version (version_num) values ('60bce82baec0');
