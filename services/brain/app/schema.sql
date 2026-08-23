-- The Magna Brain — schema.
--
-- Everything lives in the `rag` schema, which already existed in this database
-- before any of this was planned: backend/app/postgrest.py declares
-- `Schema = Literal["app", "rag"]`. The seam was scaffolded; this fills it.
--
-- Why here and not in a second datastore: the vectors join to the documents,
-- the documents join to the owner, and the row-level security that protects one
-- protects the other. One database to back up, one to restore to a consistent
-- instant, one to prove is in the right country.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS rag;

-- ─────────────────────────────────────────────────────────────────────────────
-- Collections
--
-- A collection owns an embedding model FOR LIFE. This is the single most
-- important constraint in the schema and the reason `embed_model` and `dims`
-- are stored here rather than assumed globally.
--
-- Vectors from two different models are not "less comparable" — they are
-- meaningless to compare. bge-m3 produces 1024 numbers, text-embedding-3-large
-- produces 3072, and even at equal width the axes mean different things. Mixing
-- them inside one index returns confident nonsense and raises no error. So
-- changing a collection's model is a migration that re-embeds every row, never
-- an UPDATE.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rag.collection (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  -- 'private' never leaves the machine; 'public' may embed through a vendor.
  -- Stored per collection because that is the granularity a person reasons at.
  residency     text NOT NULL DEFAULT 'private'
                CHECK (residency IN ('private','public')),
  embed_model   text NOT NULL DEFAULT 'bge-m3',
  dims          int  NOT NULL DEFAULT 1024,
  -- Entity extraction is the slowest ingest stage. Off by default so a folder
  -- of scratch notes does not pay for a graph nobody will look at.
  extract_graph boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Documents
--
-- `content_hash` is what makes re-ingestion idempotent. A file saved twenty
-- times must produce one indexed document, not twenty — the worker compares the
-- hash and skips identical content rather than re-embedding it.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rag.document (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id uuid NOT NULL REFERENCES rag.collection(id) ON DELETE CASCADE,
  -- Where it came from: an absolute path, a mail message id, an app record.
  source        text NOT NULL,
  source_kind   text NOT NULL DEFAULT 'file',
  title         text,
  content_hash  text NOT NULL,
  bytes         bigint,
  lang          text,
  -- 'queued' | 'parsing' | 'embedding' | 'ready' | 'failed'. Surfaced in the
  -- UI: a document stuck at 'parsing' and a document that failed look identical
  -- from an empty search result, and need opposite responses.
  status        text NOT NULL DEFAULT 'queued',
  error         text,
  ingested_at   timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (collection_id, source)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Chunks
--
-- Two full-text columns, not one. Postgres stems with language-specific rules,
-- and an English stemmer treats the many surface forms of one Arabic root as
-- unrelated words — so the lexical half of hybrid retrieval silently collapses
-- on Arabic if everything is forced through `english`. Each chunk fills the
-- column matching its detected language; queries search the matching one.
--
-- Provenance is not optional: page and heading_path are what a citation points
-- at, and a retrieval API that can return an uncited passage eventually will.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rag.chunk (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id   uuid NOT NULL REFERENCES rag.document(id) ON DELETE CASCADE,
  collection_id uuid NOT NULL REFERENCES rag.collection(id) ON DELETE CASCADE,
  ord           int  NOT NULL,
  text          text NOT NULL,
  lang          text NOT NULL DEFAULT 'en',
  page          int,
  heading_path  text,
  embedding     vector(1024),
  fts_en        tsvector,
  fts_ar        tsvector,
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- Re-ingesting a document replaces its chunks by (document, ord) rather than
  -- appending a second copy.
  UNIQUE (document_id, ord)
);

-- HNSW rather than IVFFlat: IVFFlat is quicker to build and must be retrained
-- as the table grows; HNSW builds slower and stays good. This is indexed once
-- and queried forever.
CREATE INDEX IF NOT EXISTS chunk_embedding_hnsw
  ON rag.chunk USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS chunk_fts_en ON rag.chunk USING gin (fts_en);
CREATE INDEX IF NOT EXISTS chunk_fts_ar ON rag.chunk USING gin (fts_ar);
CREATE INDEX IF NOT EXISTS chunk_doc    ON rag.chunk (document_id);
CREATE INDEX IF NOT EXISTS chunk_coll   ON rag.chunk (collection_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Entities and relations — the graph layer
--
-- `confidence` on a relation is the point. An LLM-extracted link is a claim
-- with a probability, not a fact, and a graph that renders every edge
-- identically is asserting certainty it does not have. The UI draws weak edges
-- thinner; the query path can filter by threshold.
--
-- `aliases` exists because live ingestion meets the same entity under different
-- names at different times — "Eng. Manager", "Engineering Manager", and the
-- Arabic form are one node, and resolving that at write time is far cheaper
-- than a cleanup job that has to merge edges afterwards.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rag.entity (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id uuid NOT NULL REFERENCES rag.collection(id) ON DELETE CASCADE,
  kind          text NOT NULL,
  label         text NOT NULL,
  norm          text NOT NULL,           -- lowercased, for alias matching
  aliases       text[] NOT NULL DEFAULT '{}',
  note          text,
  embedding     vector(1024),            -- for similarity-based alias resolution
  mentions      int  NOT NULL DEFAULT 1,
  first_seen    timestamptz NOT NULL DEFAULT now(),
  last_seen     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (collection_id, kind, norm)
);
CREATE INDEX IF NOT EXISTS entity_coll ON rag.entity (collection_id);
CREATE INDEX IF NOT EXISTS entity_norm ON rag.entity (norm);

CREATE TABLE IF NOT EXISTS rag.relation (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id uuid NOT NULL REFERENCES rag.collection(id) ON DELETE CASCADE,
  src           uuid NOT NULL REFERENCES rag.entity(id) ON DELETE CASCADE,
  dst           uuid NOT NULL REFERENCES rag.entity(id) ON DELETE CASCADE,
  rel           text NOT NULL,
  confidence    real NOT NULL DEFAULT 0.5,
  -- Which chunk asserted this. Without it a relation is an orphan claim and
  -- "why does the graph say that" has no answer.
  chunk_id      uuid REFERENCES rag.chunk(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (src, dst, rel)
);
CREATE INDEX IF NOT EXISTS relation_src  ON rag.relation (src);
CREATE INDEX IF NOT EXISTS relation_dst  ON rag.relation (dst);
CREATE INDEX IF NOT EXISTS relation_coll ON rag.relation (collection_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- The action log
--
-- Deliberately NOT embedded. "What did I do on Tuesday" is a WHERE clause, and
-- embedding thousands of near-identical rows would both waste GPU and dilute
-- retrieval with noise that crowds out real documents. What IS embedded is one
-- summary per day, in rag.summary below — one vector instead of four thousand,
-- and it is the one that answers "what was I working on when this changed".
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rag.action (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  actor      text,
  app_id     text,
  verb       text,
  target     text,
  summary    text,
  session_id text
);
CREATE INDEX IF NOT EXISTS action_at  ON rag.action (at DESC);
CREATE INDEX IF NOT EXISTS action_app ON rag.action (app_id, at DESC);

CREATE TABLE IF NOT EXISTS rag.summary (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id uuid REFERENCES rag.collection(id) ON DELETE CASCADE,
  day           date NOT NULL,
  text          text NOT NULL,
  embedding     vector(1024),
  actions       int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (collection_id, day)
);
CREATE INDEX IF NOT EXISTS summary_embedding_hnsw
  ON rag.summary USING hnsw (embedding vector_cosine_ops);

-- ─────────────────────────────────────────────────────────────────────────────
-- The ingest queue
--
-- A table rather than an in-process list, for one reason that matters: the
-- service restarts. An in-memory queue loses everything that had not finished,
-- silently, and the user is left with documents that never appear and no
-- explanation. Rows here survive, and `attempts` stops a poisoned document
-- being retried forever.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rag.job (
  id            bigserial PRIMARY KEY,
  kind          text NOT NULL,           -- 'ingest' | 'summarise'
  collection_id uuid REFERENCES rag.collection(id) ON DELETE CASCADE,
  payload       jsonb NOT NULL,
  state         text NOT NULL DEFAULT 'queued',
                                         -- queued | running | done | failed
  attempts      int  NOT NULL DEFAULT 0,
  error         text,
  -- Debounce lives here: a document saved repeatedly moves this timestamp
  -- forward instead of enqueuing a second job, so it is embedded once when the
  -- editing stops rather than once per save.
  run_after     timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS job_pick ON rag.job (state, run_after);
-- One live job per source. The partial index is what makes the debounce
-- correct under concurrency rather than merely usually right.
CREATE UNIQUE INDEX IF NOT EXISTS job_one_per_source
  ON rag.job ((payload->>'source'))
  WHERE state IN ('queued','running') AND kind = 'ingest';

-- ─────────────────────────────────────────────────────────────────────────────
-- Document metadata.
--
-- Added because retrieval demonstrably cannot do this job. Two revisions of one
-- specification, near-identical in wording, score 0.690876 and 0.690775 — a gap
-- of 0.0001, with the word SUPERSEDED sitting in the heading. No amount of
-- chunking or fusion tuning separates those, and returning the superseded one
-- reads as authoritative. Some facts about a document are declarations, not
-- things to be inferred from its prose.
--
-- jsonb rather than columns: what needs filtering differs per deployment
-- (project, discipline, party, status, retention class) and a schema migration
-- per field would mean nobody adds one.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE rag.document ADD COLUMN IF NOT EXISTS meta jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS document_meta ON rag.document USING gin (meta);

-- ─────────────────────────────────────────────────────────────────────────────
-- Row-level security.
--
-- The `app` schema enforces tenancy through PostgREST and the caller's JWT.
-- This service cannot: it holds a direct DATABASE_URL and no caller identity,
-- because it was built loopback-only and single-workspace. That is fine until
-- there are two workspaces, and retrofitting isolation after the data is mixed
-- is far harder than carrying it from the start.
--
-- So the column and the policies go in now, before there is anything to
-- untangle. `workspace_id IS NULL` means "shared", which is every row that
-- exists today — so this is not a breaking change, it is a door that is now
-- there to be closed.
--
-- Everything hangs off the collection. A chunk belongs to a document belongs to
-- a collection, and putting the tenant on each table would be four places for
-- them to disagree.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE rag.collection ADD COLUMN IF NOT EXISTS workspace_id uuid;
CREATE INDEX IF NOT EXISTS collection_workspace ON rag.collection (workspace_id);

ALTER TABLE rag.collection ENABLE ROW LEVEL SECURITY;
ALTER TABLE rag.document   ENABLE ROW LEVEL SECURITY;
ALTER TABLE rag.chunk      ENABLE ROW LEVEL SECURITY;
ALTER TABLE rag.entity     ENABLE ROW LEVEL SECURITY;
ALTER TABLE rag.relation   ENABLE ROW LEVEL SECURITY;

-- A visible collection is one that is shared, or one belonging to the workspace
-- named in the session. `true` as the second argument to current_setting means
-- "return NULL rather than raising when unset" — an unset GUC is the ordinary
-- single-workspace case, not an error.
CREATE OR REPLACE FUNCTION rag.visible(ws uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  -- COALESCE because the comparison yields NULL when no workspace is set, and
  -- a policy returning NULL hides the row — the right outcome by accident.
  -- Saying FALSE out loud costs nothing and means the next person reading this
  -- does not have to know that rule to predict what happens.
  SELECT ws IS NULL
      OR COALESCE(ws::text = current_setting('magna.workspace_id', true), false)
$$;

DROP POLICY IF EXISTS collection_tenant ON rag.collection;
CREATE POLICY collection_tenant ON rag.collection
  USING (rag.visible(workspace_id)) WITH CHECK (rag.visible(workspace_id));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['document','chunk','entity','relation'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_tenant ON rag.%I', t, t);
    EXECUTE format($f$
      CREATE POLICY %I_tenant ON rag.%I USING (
        EXISTS (SELECT 1 FROM rag.collection c
                 WHERE c.id = %I.collection_id AND rag.visible(c.workspace_id))
      ) WITH CHECK (
        EXISTS (SELECT 1 FROM rag.collection c
                 WHERE c.id = %I.collection_id AND rag.visible(c.workspace_id))
      )$f$, t, t, t, t);
  END LOOP;
END $$;

-- The three that were missed on the first pass, and `action` is the one that
-- matters most: it is the log of everything a person did on the desktop, which
-- is more revealing than any single document they indexed. It carries no
-- collection, so it gets its own tenant column.
ALTER TABLE rag.action ADD COLUMN IF NOT EXISTS workspace_id uuid;
CREATE INDEX IF NOT EXISTS action_workspace ON rag.action (workspace_id);
ALTER TABLE rag.action  ENABLE ROW LEVEL SECURITY;
ALTER TABLE rag.summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE rag.job     ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS action_tenant ON rag.action;
CREATE POLICY action_tenant ON rag.action
  USING (rag.visible(workspace_id)) WITH CHECK (rag.visible(workspace_id));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['summary','job'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_tenant ON rag.%I', t, t);
    EXECUTE format($f$
      CREATE POLICY %I_tenant ON rag.%I USING (
        collection_id IS NULL OR EXISTS (
          SELECT 1 FROM rag.collection c
           WHERE c.id = %I.collection_id AND rag.visible(c.workspace_id))
      ) WITH CHECK (
        collection_id IS NULL OR EXISTS (
          SELECT 1 FROM rag.collection c
           WHERE c.id = %I.collection_id AND rag.visible(c.workspace_id))
      )$f$, t, t, t, t);
  END LOOP;
END $$;
