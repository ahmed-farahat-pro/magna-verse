-- ---------------------------------------------------------------------------
-- Repair an existing project so the accounts already in it can sign in.
--
-- Run this in the Supabase SQL editor AFTER the migrations in ./migrations/
-- have been applied and `app` has been added to Exposed schemas.
--
-- WHY A REPAIR SCRIPT EXISTS AT ALL
--
-- Two settings changes do not reach backwards, and both leave an account that
-- looks fine in the dashboard and cannot sign in:
--
--   1. Turning OFF "Confirm email" does not confirm the accounts that were
--      created while it was ON. GoTrue checks a column, `email_confirmed_at`,
--      and a toggle does not backfill it. The account stays refused forever,
--      reporting a bad password.
--
--   2. The `on_auth_user_created` trigger only fires for signups that happen
--      AFTER the migration that creates it. Anyone who signed up before it
--      existed has a row in `auth.users` and no profile, no workspace and no
--      membership — so the password check passes and there is nothing to open.
--
-- Every statement below is idempotent. Running it twice changes nothing the
-- second time.
-- ---------------------------------------------------------------------------


-- ── 0 · what is actually wrong ──────────────────────────────────────────────
-- Run this FIRST, on its own, and read it before changing anything.
select
  (select count(*) from auth.users)                                    as users,
  (select count(*) from auth.users where email_confirmed_at is null)   as unconfirmed,
  (select count(*) from app.profiles)                                  as profiles,
  (select count(*) from app.workspaces)                                as workspaces,
  (select count(*) from app.memberships)                               as memberships;

-- users > 0 and unconfirmed > 0    → section 1 is why sign-in fails
-- users > profiles                 → section 2; the trigger was not there yet
-- memberships = 0 with users > 0   → section 2; nothing to open after sign-in
-- all counts healthy               → the schema is not EXPOSED. That is a
--                                    dashboard setting, not SQL: Project
--                                    Settings → API → Exposed schemas → add
--                                    `app` and `rag`. Check with
--                                    GET /healthz/database on the deployment.


-- ── 1 · confirm the accounts that predate the setting change ────────────────
-- Only run this if you have DECIDED that email confirmation is off. It marks
-- every address as verified without anyone having proved they own it, which is
-- exactly what confirmation exists to prevent — acceptable on a closed
-- deployment where you know who signed up, and not otherwise.
update auth.users
   set email_confirmed_at = now()
 where email_confirmed_at is null;


-- ── 2 · give every user the rows the trigger would have made ────────────────
-- Mirrors app.handle_new_user() exactly. Kept in step with it by hand: if that
-- function changes, change this too.

insert into app.profiles (id, email, display_name)
select u.id,
       u.email,
       coalesce(
         nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
         initcap(replace(split_part(u.email, '@', 1), '.', ' '))
       )
  from auth.users u
  left join app.profiles p on p.id = u.id
 where p.id is null;

-- A workspace and an owner membership for anyone holding neither.
-- Keyed on membership rather than on workspace: owning a workspace you are not
-- a member of still shows an empty desktop, because load_identity() reads the
-- MEMBERSHIP — the role only exists there.
with missing as (
  select u.id
    from auth.users u
    left join app.memberships m on m.user_id = u.id
   where m.user_id is null
), made as (
  insert into app.workspaces (name, owner_id)
  select 'Personal', id from missing
  returning id as workspace_id, owner_id
)
insert into app.memberships (user_id, workspace_id, role)
select owner_id, workspace_id, 'owner' from made;


-- ── 3 · confirm it worked ───────────────────────────────────────────────────
-- Every row must show a workspace and a role. A NULL in either column is an
-- account that will sign in and find nothing.
select u.email,
       u.email_confirmed_at is not null as confirmed,
       w.name                           as workspace,
       m.role
  from auth.users u
  left join app.memberships m on m.user_id = u.id
  left join app.workspaces  w on w.id = m.workspace_id
 order by u.created_at;
