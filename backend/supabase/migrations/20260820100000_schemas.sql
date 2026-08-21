-- ---------------------------------------------------------------------------
-- Schemas, extensions, and the one helper every security policy goes through.
--
-- Two schemas, two owners:
--   app  — identity, settings, content, connectors.        (Track A)
--   rag  — documents, chunks, entities, edges.             (Track B)
--
-- `auth` belongs to Supabase's GoTrue service. We never write to it, never
-- copy a password out of it, and never reimplement what it does.
-- ---------------------------------------------------------------------------

create extension if not exists pgcrypto;   -- gen_random_uuid()
create extension if not exists vector;     -- Track B's embeddings

create schema if not exists app;
create schema if not exists rag;
