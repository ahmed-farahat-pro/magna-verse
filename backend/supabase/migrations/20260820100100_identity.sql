-- ---------------------------------------------------------------------------
-- Identity: who someone is, which workspaces exist, and who belongs to them.
-- ---------------------------------------------------------------------------

-- A mirror of auth.users carrying only what the product needs.
-- The password is NOT here and never will be: auth.users.encrypted_password is
-- GoTrue's bcrypt hash. We do not read it, copy it, or write our own.
create table app.profiles (
  id           uuid primary key references auth.users on delete cascade,
  email        text not null,
  display_name text,
  avatar_url   text,
  locale       text not null default 'en',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table app.workspaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  slug       text unique,
  owner_id   uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

create table app.memberships (
  user_id      uuid not null references auth.users on delete cascade,
  workspace_id uuid not null references app.workspaces on delete cascade,
  role         text not null default 'member'
                 check (role in ('owner','admin','member','viewer')),
  created_at   timestamptz not null default now(),
  primary key (user_id, workspace_id)
);

create index memberships_by_user on app.memberships (user_id);
create index workspaces_by_owner on app.workspaces (owner_id);

-- ---------------------------------------------------------------------------
-- Every new user gets a profile AND a workspace AND an owner membership, in
-- one transaction with the signup itself.
--
-- A user with no workspace is a broken state: they would land on a desktop
-- with nowhere to put a document. Doing this in application code means it can
-- be skipped by a code path nobody remembered; doing it in the trigger means
-- it cannot.
-- ---------------------------------------------------------------------------
create or replace function app.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  ws_id uuid;
  nice  text;
begin
  nice := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    initcap(replace(split_part(new.email, '@', 1), '.', ' '))
  );

  insert into app.profiles (id, email, display_name)
  values (new.id, new.email, nice);

  insert into app.workspaces (name, owner_id)
  values ('Personal', new.id)
  returning id into ws_id;

  insert into app.memberships (user_id, workspace_id, role)
  values (new.id, ws_id, 'owner');

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

-- ---------------------------------------------------------------------------
-- app.is_member — the single predicate every workspace policy calls.
--
-- Defined HERE, after app.memberships exists: a SQL-language function body is
-- parsed and validated at creation time, so declaring it in an earlier
-- migration fails with "relation app.memberships does not exist". The full
-- replay caught that; a straight `db push` onto an already-built database
-- would not have.
--
-- SECURITY DEFINER on purpose. A policy on app.memberships that queried
-- app.memberships to decide access would recurse infinitely, and Postgres
-- reports that at QUERY time rather than at migration time — so it would ship
-- and fail in front of a user. Running this one lookup as the definer steps
-- outside RLS and breaks the cycle.
--
-- One function means one place to audit the whole tenancy rule.
-- ---------------------------------------------------------------------------
create or replace function app.is_member(ws uuid)
returns boolean
language sql
security definer
stable
set search_path = app, pg_temp
as $$
  select exists (
    select 1 from app.memberships
    where workspace_id = ws
      and user_id = auth.uid()
  );
$$;

comment on function app.is_member(uuid) is
  'True when the caller belongs to the workspace. SECURITY DEFINER to avoid RLS recursion on memberships.';
