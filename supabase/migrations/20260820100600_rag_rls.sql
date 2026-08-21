-- ---------------------------------------------------------------------------
-- Grants and row-level security for the knowledge schema.
--
-- Schema `rag` starts with no ACL at all — not even usage — so it is currently
-- default-deny by accident. This migration makes that deliberate: usage for
-- `authenticated` and nobody else, one policy per table per command, and a
-- separate role for the background worker so nothing ever needs to bypass RLS.
--
-- Two roles are absent on purpose:
--
--   `anon`         — nothing here is public.
--   `service_role` — it is rolbypassrls, so a grant would be a second way to
--                    read every tenant's rows. It has no usage on schema `app`
--                    either; keeping it out of `rag` keeps that consistent.
-- ---------------------------------------------------------------------------

grant usage on schema rag to authenticated;
grant select, insert, update, delete on all tables in schema rag to authenticated;

-- The existing `alter default privileges` covers schema `app` only, and covers
-- object type `r` (tables). Both statements are needed here: without the
-- sequence one, any future identity or serial column in `rag` would fail on
-- first insert with "permission denied for sequence".
alter default privileges in schema rag
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema rag
  grant usage, select on sequences to authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security.
--
-- Every policy is the same shape:
--
--     workspace_id = any ((select app.my_workspaces())::uuid[])
--
-- and the `(select ...)` wrapper is load-bearing. It makes the helper an
-- uncorrelated InitPlan evaluated once for the whole query; written bare it is
-- a correlated call evaluated once per row, which on a chunks table is the
-- difference between an index condition and a sequential scan.
--
-- One permissive policy per table per command, too. Permissive policies OR
-- together and each is planned separately — that is how app.workspace_settings
-- ended up with a four-level nested subplan for a single select.
-- ---------------------------------------------------------------------------
alter table rag.documents       enable row level security;
alter table rag.document_tags   enable row level security;
alter table rag.chunks          enable row level security;
alter table rag.entities        enable row level security;
alter table rag.entity_mentions enable row level security;
alter table rag.doc_links       enable row level security;
alter table rag.jobs            enable row level security;

create policy "members use documents" on rag.documents
  for all to authenticated
  using      (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));

create policy "members use document tags" on rag.document_tags
  for all to authenticated
  using      (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));

create policy "members use chunks" on rag.chunks
  for all to authenticated
  using      (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));

create policy "members use entities" on rag.entities
  for all to authenticated
  using      (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));

create policy "members use entity mentions" on rag.entity_mentions
  for all to authenticated
  using      (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));

create policy "members use doc links" on rag.doc_links
  for all to authenticated
  using      (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));

create policy "members use jobs" on rag.jobs
  for all to authenticated
  using      (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));

-- ---------------------------------------------------------------------------
-- The background worker.
--
-- Parsing and embedding happen minutes to hours after the upload, by which time
-- the uploader's access token is long expired — and minting a replacement on
-- their behalf would be forging one. The tempting shortcut is to let the worker
-- connect as `postgres`, which bypasses RLS entirely and quietly removes the
-- only wall in this schema.
--
-- Instead: its own role, no bypass, and a policy keyed on a setting the worker
-- puts there itself from the job row it just claimed. The identity in play is a
-- JOB scoped to one workspace, not a user who is not present.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'rag_worker') then
    create role rag_worker nologin;
  end if;
end
$$;

grant usage on schema rag to rag_worker;
grant usage on schema app to rag_worker;
grant select, insert, update, delete on all tables in schema rag to rag_worker;
grant select on app.collections, app.workspaces to rag_worker;
alter default privileges in schema rag
  grant select, insert, update, delete on tables to rag_worker;

-- `authenticator` must be able to become it, the same way it becomes
-- `authenticated`.
grant rag_worker to authenticator;

create policy "worker acts inside one named workspace" on rag.documents
  for all to rag_worker
  using      (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid)
  with check (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid);

create policy "worker acts inside one named workspace" on rag.document_tags
  for all to rag_worker
  using      (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid)
  with check (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid);

create policy "worker acts inside one named workspace" on rag.chunks
  for all to rag_worker
  using      (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid)
  with check (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid);

create policy "worker acts inside one named workspace" on rag.entities
  for all to rag_worker
  using      (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid)
  with check (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid);

create policy "worker acts inside one named workspace" on rag.entity_mentions
  for all to rag_worker
  using      (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid)
  with check (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid);

create policy "worker acts inside one named workspace" on rag.doc_links
  for all to rag_worker
  using      (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid)
  with check (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid);

-- Jobs are the exception: the worker has to SEE the queue before it knows which
-- workspace it is about to act in, so reading is unfiltered for this role and
-- writing is not. Claiming a job is the moment the scope gets set.
create policy "worker reads the queue" on rag.jobs
  for select to rag_worker
  using (true);

create policy "worker updates jobs it claimed" on rag.jobs
  for update to rag_worker
  using      (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid)
  with check (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid);
