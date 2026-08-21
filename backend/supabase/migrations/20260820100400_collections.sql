-- ---------------------------------------------------------------------------
-- Folders, and a faster way for a policy to ask "which workspaces are mine?".
--
-- Both exist for the knowledge service: it needs somewhere to file a document,
-- and it needs its row-level policies to be cheap on a table with millions of
-- chunks in it.
-- ---------------------------------------------------------------------------

-- ---- the helper -------------------------------------------------------------
-- `app.is_member(ws)` is correct and stays; the six policies built on it are
-- proven and are not being touched. But it cannot be used on a large table.
--
-- PostgreSQL refuses to inline a SQL function that is SECURITY DEFINER, and
-- refuses again if it carries a SET clause. `is_member` is both, so it is a
-- genuine call per row — and `explain` on app.workspace_settings shows the
-- policy alone never producing an index condition, only a filter applied after
-- the rows are already read.
--
-- Returning the array instead lets the caller write `= any (...)`, which the
-- planner evaluates once as an InitPlan and can then use as an Index Cond.
--
-- The call site must be `= any ((select app.my_workspaces())::uuid[])`. Without
-- the cast, Postgres reads `any (subquery)` as the SUBQUERY form and expects a
-- set of uuids rather than one array, failing with "operator does not exist:
-- uuid = uuid[]".
-- `array(...)` rather than a bare subquery so a user with no memberships gets
-- `{}` and not NULL: `x = any (null)` is null, which yields no rows for a
-- reason nobody can see in a query plan.
create or replace function app.my_workspaces()
returns uuid[]
language sql
security definer
stable
set search_path = app, pg_temp
as $$
  select coalesce(
    array(select workspace_id from app.memberships where user_id = auth.uid()),
    '{}'::uuid[]
  );
$$;

comment on function app.my_workspaces() is
  'Every workspace the caller belongs to, as an array so a policy can say '
  '= any ((select app.my_workspaces())::uuid[]) and get an index condition rather '
  'than a per-row function call.';

-- ---- collections ------------------------------------------------------------
-- The folder tree. Owned here rather than by the knowledge service because a
-- folder has to be nameable — and grantable, once teams exist — before anything
-- has been filed in it.
create table app.collections (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  parent_id    uuid,
  name         text not null check (length(trim(name)) between 1 and 200),
  created_by   uuid not null references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  -- The anchor a tenant-safe self-reference needs.
  unique (id, workspace_id),

  -- Composite on purpose. `references app.collections (id)` would let someone
  -- create a folder in their own workspace whose parent lives in another —
  -- row-level security permits it, because the row being WRITTEN passes the
  -- membership check; nothing looks at where the parent came from. Carrying
  -- workspace_id into the reference makes a cross-tenant tree unrepresentable.
  foreign key (parent_id, workspace_id)
    references app.collections (id, workspace_id) on delete cascade,

  -- `nulls not distinct` needs PG15; this instance is 17.6. Without it, NULL
  -- never equals NULL, so the constraint would silently permit unlimited
  -- folders all named "Reports" at the root of every tree.
  unique nulls not distinct (workspace_id, parent_id, name),

  constraint no_self_parent check (parent_id is null or parent_id <> id)
);

-- A longer cycle — A becomes a child of B which is already a child of A — is
-- not expressible as a CHECK. It is prevented in the collections endpoint, and
-- it matters because a cycle makes every recursive walk of the tree hang.

create index collections_by_workspace on app.collections (workspace_id, parent_id, name);
create index collections_by_creator   on app.collections (created_by);

alter table app.collections enable row level security;

create policy "members read collections"
  on app.collections for select
  using (workspace_id = any ((select app.my_workspaces())::uuid[]));

create policy "members write collections"
  on app.collections for all
  using      (workspace_id = any ((select app.my_workspaces())::uuid[]))
  with check (workspace_id = any ((select app.my_workspaces())::uuid[]));

-- No explicit grant needed: `alter default privileges in schema app` from
-- 20260820100300_rls.sql already covers tables created here for `authenticated`.
-- The id is a uuid rather than a serial deliberately — that same statement
-- covers object type `r` only, so a serial column would have no grant on its
-- sequence and would fail on the first insert with "permission denied for
-- sequence".
