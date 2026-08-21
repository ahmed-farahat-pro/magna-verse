# The database, schema by schema

Read from the running database on 20 Aug 2026, not from the migrations. Sizes and
row counts are what was actually there.

---

## The short answer

**Two schemas are yours: `app` and `rag`.** The other eleven belong to services in
the Supabase stack. You cannot drop them without removing the service that owns
them, and dropping one by hand breaks that service's next migration rather than
saving anything — every one of them is under 1.3 MB.

The saving worth having is not a schema, it is a **container**. `edge_runtime` was
26 MB of Deno for a feature nothing in this project calls; it is now
`enabled = false` in [`supabase/config.toml`](../supabase/config.toml) and goes
away on the next `bash harness/scripts/db-up.sh`.

---

## Where the UI gets the signed-in person

```
auth.users            ← GoTrue owns this. Never write to it.
   │ id (uuid)
   ▼
app.profiles          ← name, email, avatar, locale
   │ id ─────────────── same uuid as auth.users.id
   ▼
app.memberships       ← which workspaces, and the role in each
   │ (user_id, workspace_id, role)
   ▼
app.workspaces        ← id, name, slug, owner_id
```

| What the UI shows | Column |
|---|---|
| Display name | `app.profiles.display_name` |
| Email | `app.profiles.email` |
| Avatar image | `app.profiles.avatar_url` *(null today — the Console draws initials)* |
| Language / RTL | `app.profiles.locale` |
| Workspace name | `app.workspaces.name` |
| Owner / member | `app.memberships.role` |
| Which workspace is open | `app.user_state.active_workspace` |
| Every desktop preference | `app.user_settings (key, value jsonb)` |
| Per-workspace preference | `app.workspace_settings (key, value jsonb)` |

### The path it travels

Nothing in the browser queries PostgreSQL. The OS does it once at sign-in and the
Console reads the result:

```
packages/os/lib/auth.js  loadIdentity()
    GET /rest/v1/profiles?select=id,email,display_name        Accept-Profile: app
    GET /rest/v1/memberships?select=role,workspaces(id,name)  Accept-Profile: app
        │
        ▼  held in the session, keyed by an opaque cookie
   GET /desktop/auth/me
        │
        ▼
   MV_USER = { user: {id, email, name}, workspaces: [{id, name, role}], workspaceId }
```

In `apps/app-7-console.html`, read it through the accessors rather than touching
`MV_USER` directly — they carry the single-user-mode fallback:

```js
mvWho()        // display name, or the email if there is no name yet
mvEmail()      // email address
mvWorkspace()  // the active workspace's name
```

Both the Control Centre user tile (`ccRenderWho()`) and the Shut down button read
`MV_USER` and hide themselves when there is no session — in single-user mode there
is nobody to name and nothing to sign out of.

**Two reads on the membership, not the workspace.** `role` exists only on
`app.memberships`; selecting `app.workspaces` directly returns rows with no role at
all. That is what made the Console once render `Personal (undefined)`.

---

## `app` — ours. 6 tables, 200 kB, RLS on every one

| Table | Holds | Used today |
|---|---|---|
| `profiles` | name, email, avatar, locale | **yes** — the user tile |
| `workspaces` | id, name, slug, owner | **yes** — the workspace label |
| `memberships` | user × workspace × role | **yes** — and every RLS policy reads it |
| `user_settings` | `(user_id, key, value jsonb)` | **not yet** — the 25 `mv7.*` keys still live in localStorage |
| `workspace_settings` | `(workspace_id, key, value jsonb)` | **not yet** |
| `user_state` | `active_workspace` | **not yet** — the session holds it in memory |

The last three are built and empty on purpose. They are the destination for the
desktop state that currently dies with the browser profile; the plan is explicit
that **RLS goes on before the first row is inserted**, because retrofitting it onto
a populated table is where tenancy bugs come from — every test that would have
caught the gap passes against data written before the wall existed.

### One function, audited once

```sql
app.is_member(ws uuid) returns boolean  -- security definer
```

Every policy is `using (app.is_member(workspace_id))`. A policy on
`app.memberships` that reads `app.memberships` is infinite recursion, and Postgres
reports it at **query** time, not at migration time — so it passes `db reset` and
fails in front of a user.

---

## `rag` — your colleague's. 0 tables

Empty by agreement. `documents`, `chunks` (pgvector), `entities`, `edges` land here
in his own numbered migration range so your files and his never collide in a merge.
He reads `app.memberships` for his policies; that is the only cross-schema read.

**Keep it.** Deleting it now just means recreating it, and its existence is the
part of the seam that is already agreed.

---

## The nine you did not write

| Schema | Owner | Why it is there | Can you drop it? |
|---|---|---|---|
| `auth` (23 tables, 1.2 MB) | GoTrue | Passwords, sessions, refresh tokens, MFA, SSO, OAuth. **6 rows in `auth.users`.** The other 22 tables are unused *features*, not waste — GoTrue creates its full schema on every install and its migrations assume all of it. | No. Dropping a table breaks GoTrue's next migration. |
| `storage` (10 tables, 272 kB) | Storage API | Buckets and object metadata. Unused today; it is where file **bytes** go — blobs do not belong in rows. | Not without `[storage] enabled = false`, and the plan needs it. |
| `extensions` (2 views) | Supabase | Home for `pgcrypto`, `uuid-ossp`, `pg_stat_statements` — kept out of `public` so a dump of your data is not tangled with extension objects. | No. |
| `vault` (1 table) | Supabase Vault | Encrypted secrets at rest. Unused — and it should stay that way: **credentials never enter Postgres.** Mail passwords and GitHub tokens stay in the harness credential store on the machine; the database holds only a `secret_ref` naming them, so a stolen backup contains no live tokens. | No, but never write to it. |
| `supabase_migrations` (1 table) | CLI | The ledger of which of your migration files have been applied. **Delete this and the next `db reset` replays everything.** | No. |
| `supabase_functions` (2 tables) | pg_net / webhooks | Database webhooks. Unused. | No — but `edge_runtime` is now off, which is the container behind it. |
| `realtime` + `_realtime` (0 tables) | Realtime | Already `enabled = false`. The schemas remain because the migration that creates them runs regardless; they are empty. | Harmless. Leave them. |
| `graphql` + `graphql_public` (0 tables) | pg_graphql | A GraphQL view over your tables. Unused — the OS speaks PostgREST. | No; it is an extension's namespace. |
| `public` (0 tables) | Postgres | Not empty of everything: **`vector` is installed here**, so its types and operators live in it. Dropping it breaks pgvector. | No. |

### What actually costs you

Nine containers, ~665 MB resident:

| Container | Memory | Verdict |
|---|---|---|
| `studio` | 200 MB | Keep — it is how you read the schema |
| `storage` | 110 MB | Keep — the plan needs it |
| `pg_meta` | 105 MB | Required by Studio |
| `db` | 102 MB | Obviously |
| `kong` | 94 MB | The API gateway everything routes through |
| **`edge_runtime`** | **26 MB** | **Turned off** — nothing deploys a Deno function |
| `rest` | 13 MB | PostgREST — this is what `loadIdentity` calls |
| `auth` | 10 MB | GoTrue |
| `inbucket` | 7 MB | Keep — see below |

`inbucket` stays on deliberately. `auth.email.enable_confirmations` is `false`
today, but the moment it goes on, GoTrue needs somewhere to post the mail — and
without a catcher the signup succeeds while the confirmation link goes nowhere,
which looks exactly like a working signup until someone tries to sign in.

---

## Known gaps, stated rather than glossed

- **The 25 `mv7.*` localStorage keys are not per-user.** Theme, wallpaper, dock,
  window layout, widgets — and `mv7.vfs`, which is the entire file system as one
  JSON blob with no owner field. Two people signing into the same browser share
  all of it. `app.user_settings` and `app.user_state` exist for exactly this and
  are still empty.
- **Sessions are an in-memory `Map`.** Restarting dsh signs everyone out.
- **dsh's own `/api` is gated by loopback only.** The OS cannot wrap it; the
  harness has no middleware seam. Keep the port on loopback.
