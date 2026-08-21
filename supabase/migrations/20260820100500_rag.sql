-- ---------------------------------------------------------------------------
-- The knowledge schema: documents, their chunks, the entities they mention,
-- and the queue that gets them there.
--
-- Written here, but consumed by a separate Python service. PostgREST is NOT
-- given this schema (supabase/config.toml `schemas` lists public, graphql_public
-- and app only) — that service is the single door, deliberately. If someone
-- adds "rag" to that list later they widen the surface without meaning to.
--
-- Two rules run through every table below:
--
--   1. workspace_id is on EVERY table, even where a foreign key would already
--      imply it. A policy that has to join to discover the tenant runs that
--      join once per row.
--   2. Every foreign key is composite and carries workspace_id, so a row in
--      one tenant cannot reference a row in another. See app.collections for
--      why a plain reference is not enough.
-- ---------------------------------------------------------------------------

-- ---- documents --------------------------------------------------------------
create table rag.documents (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references app.workspaces (id) on delete cascade,
  collection_id uuid,
  title         text not null,
  source_name   text,
  mime_type     text,
  byte_size     bigint,

  -- Content hash, per tenant. Two workspaces uploading the same PDF must get
  -- two rows: dedupe is a cost saving inside one tenant, never a reason to
  -- share a row across a boundary the rest of this file exists to defend.
  sha256        text not null,

  status        text not null default 'queued'
                  check (status in ('queued','processing','pending_review','ready','failed')),
  review_status text not null default 'approved'
                  check (review_status in ('approved','pending','rejected')),
  summary       text,
  error_code    text,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  unique (id, workspace_id),
  unique (workspace_id, sha256),
  foreign key (collection_id, workspace_id)
    references app.collections (id, workspace_id) on delete set null
);

-- `review_status` defaults to 'approved' on purpose. The upload screen promises
-- company uploads are reviewed before becoming searchable, but nothing yet knows
-- who a reviewer is — and a state machine no one can advance is worse than no
-- gate at all. The column exists so turning the gate on later is a default
-- change, not a migration.

create table rag.document_tags (
  workspace_id uuid not null,
  document_id  uuid not null,
  tag          text not null check (length(trim(tag)) between 1 and 64),

  primary key (document_id, tag),
  foreign key (document_id, workspace_id)
    references rag.documents (id, workspace_id) on delete cascade
);

-- ---- chunks -----------------------------------------------------------------
create table rag.chunks (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null,
  document_id   uuid not null,
  collection_id uuid,

  -- Position in the document, so neighbours can be fetched to widen a hit into
  -- a coherent passage rather than a fragment.
  ord           int not null,
  content       text not null,

  -- Provenance. This is the whole difference between a citation that reads
  -- "page 4, § Revenue" and one that reads "somewhere in this file".
  heading_path  text[] not null default '{}',
  page_from     int,
  page_to       int,
  token_count   int,

  -- One model per table. `embedding_model` is provenance, not a switch: a
  -- single HNSW index built over vectors from two different models returns
  -- neighbours that mean nothing, and an index cannot be made model-aware.
  -- Changing model is a re-embed, and the check is what makes that explicit
  -- rather than a silently mixed corpus.
  --
  -- 1536 because pgvector caps an HNSW index at 2000 dimensions for `vector`.
  -- text-embedding-3-large at its native 3072 is silently unindexable — the
  -- symptom is search getting slow, not an error. If 3072 is wanted, the column
  -- type becomes halfvec(3072), whose cap is 4000.
  embedding      vector(1536),
  embedding_model text,
  embedding_dims  int check (embedding_dims is null or embedding_dims = 1536),

  -- The lexical half of hybrid search. The regconfig MUST be named: bare
  -- to_tsvector(text) reads default_text_search_config and is therefore only
  -- STABLE, and a generated column requires IMMUTABLE — Postgres rejects it.
  --
  -- 'simple' rather than 'english' because the corpus is mixed Arabic and
  -- English, and stemming under the wrong language is worse than not stemming.
  tsv tsvector generated always as (to_tsvector('simple'::regconfig, content)) stored,

  created_at    timestamptz not null default now(),

  unique (id, workspace_id),
  foreign key (document_id, workspace_id)
    references rag.documents (id, workspace_id) on delete cascade,
  foreign key (collection_id, workspace_id)
    references app.collections (id, workspace_id) on delete set null
);

-- ---- entities and the graph -------------------------------------------------
create table rag.entities (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  kind         text not null,
  label        text not null,
  canonical    text not null,
  created_at   timestamptz not null default now(),

  unique (id, workspace_id),
  unique (workspace_id, kind, canonical)
);

create table rag.entity_mentions (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  entity_id    uuid not null,
  document_id  uuid not null,
  chunk_id     uuid not null,
  span_start   int,
  span_end     int,

  -- Null for now, and deliberately present. Communities are what turn an
  -- entity-mention graph into the Microsoft-style GraphRAG shape; having the
  -- column from the first migration makes that an additive change rather than
  -- a rewrite of the largest table in the schema.
  community_id uuid,

  foreign key (entity_id,   workspace_id) references rag.entities  (id, workspace_id) on delete cascade,
  foreign key (document_id, workspace_id) references rag.documents (id, workspace_id) on delete cascade,
  foreign key (chunk_id,    workspace_id) references rag.chunks    (id, workspace_id) on delete cascade
);

create table rag.doc_links (
  workspace_id uuid not null,
  src_id       uuid not null,
  dst_id       uuid not null,
  kind         text not null default 'related'
                 check (kind in ('related','manual')),
  weight       int not null default 1,
  created_at   timestamptz not null default now(),

  primary key (src_id, dst_id, kind),
  constraint no_self_link check (src_id <> dst_id),
  foreign key (src_id, workspace_id) references rag.documents (id, workspace_id) on delete cascade,
  foreign key (dst_id, workspace_id) references rag.documents (id, workspace_id) on delete cascade
);

-- ---- the queue --------------------------------------------------------------
-- A table, not Redis. One worker draining it with `for update skip locked` is
-- the whole design; a broker here would be infrastructure to run, monitor and
-- restart in exchange for nothing this workload needs.
create table rag.jobs (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  document_id  uuid,

  stage        text not null default 'queued'
                 check (stage in ('queued','parsing','chunking','embedding',
                                  'enriching','linking','ready','failed')),
  attempts     int not null default 0,
  max_attempts int not null default 3,
  error_code   text,
  error_detail text,

  -- Who asked for it. The worker runs long after their token expired, so this
  -- is provenance, not a credential — see the rag_worker role in the RLS
  -- migration for how the worker is actually scoped.
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  finished_at  timestamptz,

  foreign key (document_id, workspace_id)
    references rag.documents (id, workspace_id) on delete cascade
);
