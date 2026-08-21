-- App data, in the database, per workspace.
--
-- Every app so far kept its data in a storage domain — a JSON file under
-- ~/.dsh/storages. That was right for a single-machine prototype and is wrong
-- now: magna_docs.json has no user in it, no workspace, and no policy. Two
-- people on one deployment share one file; the same person on a second machine
-- has none of their work. The multi-tenant schema was built and no app used it.
--
-- ── Why one table rather than five ─────────────────────────────────────────
-- Docs, Notes, Slides, Sheets, API collections and Workflows differ only in
-- what their body means. They share every access question — who owns it, which
-- workspace, who may read it — and access is what a table is for. One table
-- means one RLS policy to get right instead of six chances to get one wrong.
--
-- `body` is jsonb rather than text so an app can store structure (a deck is
-- slides, a sheet is cells) without a migration per app, and so the agent can
-- query into it. `app_id` is the discriminator, and it is NOT a foreign key to
-- an app registry: apps are plugins that come and go, and a document should
-- outlive the app that made it.
--
-- Tasks get their own table below, because tasks are queried BY their fields —
-- what is due, what is open, what came from Jira — and burying those in jsonb
-- would mean either sequential scans or an index per question.

create table if not exists app.documents (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references app.workspaces(id) on delete cascade,
  app_id        text not null,
  kind          text not null default 'document',
  title         text not null default 'Untitled',
  body          jsonb not null default '{}'::jsonb,
  -- Free-form, app-owned. Kept out of `body` so a UI can list documents without
  -- reading a megabyte of slides to find out what to call them.
  meta          jsonb not null default '{}'::jsonb,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- Soft delete. A person who deletes a deck at 23:00 asks for it back at 09:00,
  -- and a Trash that cannot restore is a Trash that lies.
  deleted_at    timestamptz
);

comment on table app.documents is
  'Per-workspace app data: docs, notes, decks, sheets, saved requests, workflows.';
comment on column app.documents.app_id is
  'Which app owns this row. Not a foreign key: a document outlives the plugin that made it.';

-- The list query every app runs: "my workspace, my app, not deleted, newest".
create index if not exists documents_ws_app_idx
  on app.documents (workspace_id, app_id, updated_at desc)
  where deleted_at is null;

-- Search across titles and bodies. `simple` rather than `english`: these are
-- mixed Arabic and English, and an English stemmer on Arabic text is worse than
-- no stemmer at all.
create index if not exists documents_search_idx
  on app.documents
  using gin (to_tsvector('simple'::regconfig,
             coalesce(title,'') || ' ' || coalesce(body::text,'')));

-- ── Tasks ──────────────────────────────────────────────────────────────────
-- Separate because these columns are the questions: what is open, what is due
-- this week, what came from Jira and is now stale.
create table if not exists app.tasks (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references app.workspaces(id) on delete cascade,
  title         text not null,
  detail        text not null default '',
  status        text not null default 'open'
                check (status in ('open','doing','blocked','done','dropped')),
  priority      smallint not null default 3 check (priority between 1 and 5),
  due_at        timestamptz,

  -- Where this came from. 'meeting' means it was extracted from notes the user
  -- typed; 'jira' means it was imported. Provenance is not decoration here —
  -- a task the agent inferred from a meeting must be visibly different from one
  -- a human wrote, because one of them can be wrong.
  source        text not null default 'user'
                check (source in ('user','meeting','jira','agent')),
  -- The meeting or note it was extracted from, when there is one.
  source_ref    uuid references app.documents(id) on delete set null,

  -- Jira's own identity, so a re-import updates rather than duplicates.
  external_id   text,
  external_url  text,
  external_sync timestamptz,

  assignee      uuid references auth.users(id) on delete set null,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

comment on column app.tasks.source is
  'user | meeting | jira | agent — a task inferred from a meeting must be distinguishable from one a person wrote.';

-- One row per external task per workspace. This is what makes re-importing
-- from Jira idempotent instead of doubling the list every sync.
create unique index if not exists tasks_external_uidx
  on app.tasks (workspace_id, external_id)
  where external_id is not null and deleted_at is null;

create index if not exists tasks_ws_status_idx
  on app.tasks (workspace_id, status, due_at)
  where deleted_at is null;

-- ── Row-level security ─────────────────────────────────────────────────────
-- Same shape as app.collections: membership decides, and the cast is required —
-- `= any (subquery)` raises "operator does not exist: uuid = uuid[]" without it.
alter table app.documents enable row level security;
alter table app.tasks     enable row level security;

drop policy if exists documents_read   on app.documents;
drop policy if exists documents_write  on app.documents;
drop policy if exists documents_update on app.documents;
drop policy if exists documents_delete on app.documents;

create policy documents_read on app.documents for select
  using (workspace_id = any ((select app.my_workspaces())::uuid[]));
create policy documents_write on app.documents for insert
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));
create policy documents_update on app.documents for update
  using (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));
create policy documents_delete on app.documents for delete
  using (workspace_id = any ((select app.my_workspaces())::uuid[]));

drop policy if exists tasks_read   on app.tasks;
drop policy if exists tasks_write  on app.tasks;
drop policy if exists tasks_update on app.tasks;
drop policy if exists tasks_delete on app.tasks;

create policy tasks_read on app.tasks for select
  using (workspace_id = any ((select app.my_workspaces())::uuid[]));
create policy tasks_write on app.tasks for insert
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));
create policy tasks_update on app.tasks for update
  using (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));
create policy tasks_delete on app.tasks for delete
  using (workspace_id = any ((select app.my_workspaces())::uuid[]));

-- `updated_at` maintained by the database, not by six different callers who
-- each have to remember. A client that forgets is a row that lies about when it
-- last changed, and the list query sorts on exactly that column.
create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists documents_touch on app.documents;
create trigger documents_touch before update on app.documents
  for each row execute function app.touch_updated_at();

drop trigger if exists tasks_touch on app.tasks;
create trigger tasks_touch before update on app.tasks
  for each row execute function app.touch_updated_at();

grant usage on schema app to authenticated;
grant select, insert, update, delete on app.documents to authenticated;
grant select, insert, update, delete on app.tasks     to authenticated;
