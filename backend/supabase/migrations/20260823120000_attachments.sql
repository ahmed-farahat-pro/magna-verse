-- ---------------------------------------------------------------------------
-- Files, uploads and attachments — a per-workspace home for BINARY data.
--
-- Everything the product saved so far was text or JSON in app.documents /
-- app.tasks. Actual files — an image pasted into the Assistant, a PDF dropped
-- on Company Knowledge, an exported .magna — had nowhere durable to go: they
-- landed on the harness's own disk, which is per-machine and, on a serverless
-- or container host, erased on every redeploy. Supabase Storage was provisioned
-- and completely unused.
--
-- This gives files the same tenancy the rest of the schema has:
--   * a PRIVATE bucket holds the bytes,
--   * app.attachments indexes them per workspace so a UI can list without
--     downloading, and
--   * row-level security keys BOTH on workspace membership, so a file is exactly
--     as reachable as the documents beside it and no more.
--
-- The path convention is load-bearing: every object is stored under
-- "<workspace_id>/<app_id>/<name>", and the storage policies read that first
-- segment. An object written anywhere else is invisible to every reader, which
-- is the safe default.
-- ---------------------------------------------------------------------------

-- ── the bucket ──────────────────────────────────────────────────────────────
-- Private (public=false): a file is reached through a signed URL minted for a
-- member, never a guessable public path. 25 MB cap matches the app's own body
-- limit; raise it per deployment if real documents need more.
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400)
on conflict (id) do nothing;

-- ── the index ───────────────────────────────────────────────────────────────
-- Metadata only. The bytes live in the bucket; this is what lets the Files app,
-- the Assistant and the agent list "what is attached in this workspace" with a
-- cheap query instead of walking storage.
create table if not exists app.attachments (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references app.workspaces(id) on delete cascade,
  -- Which app owns it. Not a foreign key, same reasoning as app.documents:
  -- a file outlives the plugin that made it.
  app_id        text not null default 'files',
  name          text not null,
  mime_type     text,
  byte_size     bigint,
  -- The object key in the bucket, "<workspace_id>/<app_id>/<uuid>-<name>".
  -- Unique per workspace so a re-upload replaces rather than duplicates.
  storage_path  text not null,
  -- Optional link back to the document/task/message this is attached TO, so a
  -- deck's images or a task's file travel with it. Nullable: a loose upload in
  -- the Files app belongs to no document.
  document_id   uuid references app.documents(id) on delete cascade,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  -- Soft delete, same as documents: a Trash that cannot restore is a Trash that
  -- lies, and an orphaned object can be swept later.
  deleted_at    timestamptz,

  unique (workspace_id, storage_path)
);

comment on table app.attachments is
  'Per-workspace file metadata; the bytes live in the private ''attachments'' Storage bucket.';

create index if not exists attachments_ws_app_idx
  on app.attachments (workspace_id, app_id, created_at desc)
  where deleted_at is null;
create index if not exists attachments_document_idx
  on app.attachments (document_id)
  where document_id is not null and deleted_at is null;

-- ── RLS on the index — same shape as app.documents ──────────────────────────
alter table app.attachments enable row level security;

drop policy if exists attachments_read   on app.attachments;
drop policy if exists attachments_write  on app.attachments;
drop policy if exists attachments_update on app.attachments;
drop policy if exists attachments_delete on app.attachments;

create policy attachments_read on app.attachments for select
  using (workspace_id = any ((select app.my_workspaces())::uuid[]));
create policy attachments_write on app.attachments for insert
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));
create policy attachments_update on app.attachments for update
  using (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));
create policy attachments_delete on app.attachments for delete
  using (workspace_id = any ((select app.my_workspaces())::uuid[]));

grant select, insert, update, delete on app.attachments to authenticated;

-- ── RLS on the bytes — keyed on the first path segment being a member's ws ──
-- storage.foldername(name) splits the object key on '/', so [1] is the
-- workspace id the object was stored under. A member of that workspace may
-- touch the object; nobody else can, and an object stored outside the
-- "<workspace_id>/..." convention matches no policy and is unreachable.
drop policy if exists "ws members read attachments"   on storage.objects;
drop policy if exists "ws members write attachments"  on storage.objects;
drop policy if exists "ws members update attachments" on storage.objects;
drop policy if exists "ws members delete attachments" on storage.objects;

create policy "ws members read attachments" on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments'
     and (storage.foldername(name))[1] = any ((select app.my_workspaces())::text[]));

create policy "ws members write attachments" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments'
     and (storage.foldername(name))[1] = any ((select app.my_workspaces())::text[]));

create policy "ws members update attachments" on storage.objects
  for update to authenticated
  using (bucket_id = 'attachments'
     and (storage.foldername(name))[1] = any ((select app.my_workspaces())::text[]));

create policy "ws members delete attachments" on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments'
     and (storage.foldername(name))[1] = any ((select app.my_workspaces())::text[]));
