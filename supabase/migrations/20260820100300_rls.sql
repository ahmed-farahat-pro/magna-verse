-- ---------------------------------------------------------------------------
-- Row Level Security.
--
-- This is the wall. Application code that says `where workspace_id = ?` is a
-- filter one forgotten line removes; RLS is enforced by the database whether or
-- not the application remembers.
--
-- It goes on in the SAME migration range that created the tables, before a
-- single row exists. Retrofitting RLS onto a populated table is where tenancy
-- bugs are born: every test written to catch the gap passes against data that
-- was inserted before the wall went up.
-- ---------------------------------------------------------------------------

alter table app.profiles           enable row level security;
alter table app.workspaces         enable row level security;
alter table app.memberships        enable row level security;
alter table app.user_settings      enable row level security;
alter table app.workspace_settings enable row level security;
alter table app.user_state         enable row level security;

-- ---- profiles -------------------------------------------------------------
-- You can always read and edit yourself. You can also read the profile of
-- anyone who shares a workspace with you, so member lists can show names
-- rather than uuids.
create policy "read own profile" on app.profiles
  for select using (id = auth.uid());

create policy "read co-members" on app.profiles
  for select using (
    exists (
      select 1
      from app.memberships mine
      join app.memberships theirs using (workspace_id)
      where mine.user_id = auth.uid()
        and theirs.user_id = app.profiles.id
    )
  );

create policy "update own profile" on app.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- ---- workspaces -----------------------------------------------------------
create policy "read my workspaces" on app.workspaces
  for select using (app.is_member(id));

-- Anyone signed in may create a workspace, but only as its own owner:
-- `owner_id = auth.uid()` stops a caller inventing a workspace owned by
-- somebody else.
create policy "create own workspace" on app.workspaces
  for insert with check (owner_id = auth.uid());

create policy "owner updates workspace" on app.workspaces
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "owner deletes workspace" on app.workspaces
  for delete using (owner_id = auth.uid());

-- ---- memberships ----------------------------------------------------------
-- Note these go through app.is_member() rather than querying memberships
-- inline. That indirection is what prevents infinite recursion.
create policy "read memberships of my workspaces" on app.memberships
  for select using (app.is_member(workspace_id));

create policy "owner manages members" on app.memberships
  for all
  using (exists (
    select 1 from app.workspaces w
    where w.id = app.memberships.workspace_id and w.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from app.workspaces w
    where w.id = app.memberships.workspace_id and w.owner_id = auth.uid()
  ));

-- ---- settings -------------------------------------------------------------
-- Per-person settings key on auth.uid() directly; there is no workspace in it.
create policy "own settings" on app.user_settings
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own state" on app.user_state
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Workspace settings are readable by every member; only owners and admins change them.
create policy "members read workspace settings" on app.workspace_settings
  for select using (app.is_member(workspace_id));

create policy "admins write workspace settings" on app.workspace_settings
  for all
  using (exists (
    select 1 from app.memberships m
    where m.workspace_id = app.workspace_settings.workspace_id
      and m.user_id = auth.uid()
      and m.role in ('owner','admin')
  ))
  with check (exists (
    select 1 from app.memberships m
    where m.workspace_id = app.workspace_settings.workspace_id
      and m.user_id = auth.uid()
      and m.role in ('owner','admin')
  ));

-- ---------------------------------------------------------------------------
-- The `anon` and `authenticated` roles reach these tables through PostgREST.
-- Grants say "this role may attempt the operation"; the policies above decide
-- which ROWS it actually sees. Both are needed — a grant without a policy
-- returns nothing, and a policy without a grant is never consulted.
-- ---------------------------------------------------------------------------
grant usage on schema app to anon, authenticated;
grant select, insert, update, delete on all tables in schema app to authenticated;
grant select on app.profiles, app.workspaces, app.memberships to anon;
alter default privileges in schema app
  grant select, insert, update, delete on tables to authenticated;
