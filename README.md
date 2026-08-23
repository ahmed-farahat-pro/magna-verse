# MagnaVERSE

A sovereign AI desktop that runs on your own hardware. Documents, spreadsheets, mail,
workflows and an API client — every one of them a plugin the agent can drive, on top of
the [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).

The unusual part is the direction. Most AI desktops put a chat window beside your apps.
This puts the harness *underneath* them, so the agent sees every app, every action and
every document through one bus — and so anything the agent can do, you can do, and both
leave the same trace.

```mermaid
graph TB
    subgraph L3["Layer 3 — apps, each removable"]
        direction LR
        A1[Docs] ~~~ A2[Sheets] ~~~ A3[Mail] ~~~ A4[Workflow] ~~~ A5[API Studio] ~~~ A6[Connections]
    end
    subgraph L2["Layer 2 — @magna/os"]
        OS["app registry · command bus · action journal<br/>serves the desktop at /desktop"]
    end
    subgraph L1["Layer 1 — DeepSeek Harness (npm dependency)"]
        H["tools · sessions · models · storage · credentials"]
    end
    L3 -->|"registerApp() · observe()"| L2
    L2 -->|"ctx.tools · ctx.webServer · ctx.storageDomain"| L1
    H -.->|"agent calls the same commands a click does"| OS
```

**An app plugin reaches the OS and nothing else.** It cannot touch `ctx.tools` or
`ctx.webServer` directly. That boundary is what makes apps replaceable and their
activity attributable — the OS stamps which app did what, so a marketplace plugin
cannot log an action in another app's name.

---

## Repository layout

| Path | What it is |
|---|---|
| **`backend/`** | **The backend — FastAPI, Python, managed with `uv`.** Identity, the knowledge base, folders, app data, tasks and scope tokens, plus the `supabase/` migrations that define the `app` and `rag` schemas. |
| **`web-os/`** | The desktop: layer 2 (`os/`), the Console it serves (`apps/`), and the vendored editor (`vendor/`). |
| **`plugins/`** | Layer 3. One directory per app. |
| **`harness/`** | How the DeepSeek Harness is composed and driven — the start script and the module linker. dsh itself is an npm dependency, not vendored here. |
| **`web-os/os/`** | **Layer 2.** The MagnaVERSE OS — one Cordis plugin. Owns the app registry, the command bus and the action journal. Identity and the data routes moved to `backend/`; what is left is what only a Node process inside the harness can do. |
| **`plugins/app-*/`** | **Layer 3.** Nineteen app plugins. Each has a `lib/` host half and a `client/` browser half. Install and remove them at runtime. |
| **`apps/`** | The Console — the desktop UI itself (`app-7-console.html`), plus standalone app mockups. Served by the OS at `/desktop/console/`. |
| **`docs/`** | Every design deliverable, brief and research note. Start at [`docs/system-status.html`](docs/system-status.html). |
| **`scripts/`** | `link-harness.sh` — links the harness's own modules into each package (see [Why the link script exists](#why-the-link-script-exists)). `db-up.sh` — brings PostgreSQL and the auth service up and writes `.env`. |
| **`backend/supabase/migrations/`** | The `app` and `rag` schemas, as numbered SQL files applied in order. Never a schema edited by hand — the next environment must be reproducible from the repo alone. |
| **`vendor/` `assets/`** | Self-hosted third-party code (Monaco, MIT) and static assets. Nothing loads from a CDN. |
| `index.html` | The deliverables gallery. |

**The harness itself is not in this repo.** `@deepseek-ai/dsh` is an npm dependency,
installed globally and run as `dsh web`. This repository is the two layers above it.

### Two processes, and why

```
the browser ──► FastAPI  :3080  ── identity · folders · documents · app data
                   │                tasks · scope tokens · the Console itself
                   └──► dsh  :3081  chat · tools · approvals · terminals
```

Everything that touches **Postgres** is Python. The **agent plane** is not, and
cannot be: `dsh` is the DeepSeek Harness, a third-party Node program, and the
desktop's chat, model picker, tool calls, approvals, terminal and token ledger
are its `/api` surface. A Python process cannot reach `ctx.fs`, `ctx.shell`,
`ctx.agents` or `ctx.terminals` — those are in-process JavaScript objects inside
that harness. Reimplementing them would mean writing an agent runtime, not
porting a backend.

So FastAPI is the front door and `backend/app/proxy.py` forwards `/api/*`, the
`/api/events.mux` WebSocket, and the five `__os/*` paths backed by the live
plugin registry. Identity travels to the harness as `X-Magna-*` headers, which
it accepts **only from a loopback peer**. Keep dsh on loopback; do not publish
:3081.

---

## Running it

You need Node 20+ and [Ollama](https://ollama.com) if you want a local model.

```bash
# 0. The backend (FastAPI). uv installs Python and the dependencies itself.
curl -LsSf https://astral.sh/uv/install.sh | sh
cd backend && uv sync && cd ..

# 1. Install the harness
npm install -g @deepseek-ai/dsh

# 2. Register the OS as a profile layer (once)
dsh plugin --profile web add ./web-os/os

# 3. Link the harness's own modules into each package (see below — this is required)
bash harness/scripts/link-harness.sh

# 4. Install the apps you want
for p in docs sheets mail workflow api connections brain market \
         approvals ledger models terminal trajectory; do
  dsh plugin --profile web add ./plugins/app-$p
done

# 5. Run both — dsh on :3081, FastAPI on :3080
npm start        # http://127.0.0.1:3080/desktop/
npm test         # the backend's own suite

# or, individually
npm start
```

Then open **http://127.0.0.1:3080/desktop/**. To pick up a code change:

```bash
npm restart
```

| | |
|---|---|
| `npm start` | Start it, or say so if it is already up |
| `npm restart` | Stop, wait for the port, start again |
| `npm stop` | Stop it |
| `npm run status` | Is it up, on what PID, answering what |
| `npm run logs` | Follow the log |
| `npm run capabilities` | Ask the live harness what it offers |

**Do not run `npx @deepseek-ai/dsh web` directly.** It cannot tell *already
running* from *crashed* — both come out as a forty-line Cordis stack ending in
`EADDRINUSE 127.0.0.1:3080`, which reads like a broken app when it usually
means the app is fine and already serving.

The obvious restart is worse than useless:

```bash
kill $(pgrep -f "dsh web" | head -1) && npx @deepseek-ai/dsh web   # ← don't
```

`npx` leaves **two** processes — the `npm exec` wrapper and the server it
spawned. Both match that pattern, `head -1` usually picks the wrapper, and npm
forwards the signal to its child only sometimes. So the kill looks successful,
the shell moves straight to the `&&`, and the new process dies on a port that
was never released. [`harness/scripts/dsh.sh`](harness/scripts/dsh.sh) targets the *port* —
the resource actually in contention — and waits for it to be released before
starting.

### Signing in

The login lives **in the OS plugin**, not in a process in front of the harness.
Run the database once and the OS picks it up on the next start — it reads `.env`
from the repository itself, so the command above does not change:

```bash
bash harness/scripts/db-up.sh
```

The Console's own boot screen is the sign-in surface. There is no separate login
page and no guest door.

```mermaid
graph TB
    subgraph DSH["one process — dsh web, loopback only"]
        direction TB
        OS["@magna/os<br/>· /desktop/auth/* — signup, login, session<br/>· /desktop/__os/* — the command bus, guarded<br/>· /desktop/console/ — the shell, public"]
        API["dsh /api<br/>gated by loopback only"]
    end
    B[browser] -->|"session cookie"| OS
    OS -->|"password — never stored here"| A[auth service]
    A --> P[(PostgreSQL · app + rag schemas)]
    OS -->|"identity from the cookie,<br/>never from the request"| APPS[13 app plugins]
```

**Serving the shell is not serving the system.** A signed-out visitor gets the
Console's HTML and its assets, because that is where the form lives. Everything
that can *do* something — `/desktop/__os/*` and `/desktop/plugins/*` — answers 401
until the cookie is real. `needsSession()` in `web-os/os/lib/http.js` is written
as a list of what is **public**, so a route added next month is guarded by default
rather than exposed by default.

With no `.env` present the OS says `single-user mode` at startup and the desktop
opens with no login at all — the way it ran before there was one. That is a
declared mode, not a fallback that happens to work.

**What this does not cover:** dsh's own `/api` is a sibling route on the same
server, and the harness has no middleware seam to wrap it in — so `/api` stays
gated by loopback exactly as the harness ships it. Anyone who reaches the port
still has full harness privilege. Keep dsh on loopback; do not publish the port.

### Why the link script exists

`dsh plugin add ./web-os/os` installs a local directory with pnpm's `link:` protocol.
The package therefore stays where it is in this repo, and Node resolves its imports by
walking up from *here* — it never reaches the profile's module farm at
`$DSH_HOME/profiles/node_modules`.

`harness/scripts/link-harness.sh` bridges that gap by symlinking the harness's own copies in.
Linking rather than installing a second copy is deliberate: **two copies of Cordis would
mean two `Service` base classes**, and a service registered against one would be
invisible to code holding the other.

Re-run it after adding a package or reinstalling dsh.

---

## How a request flows

The same path for a human click and for the agent. That is the point.

```mermaid
sequenceDiagram
    participant U as You (or the agent)
    participant C as Console (browser)
    participant OS as @magna/os
    participant App as app-docs
    participant H as Harness

    U->>C: click "New document"
    C->>OS: POST /desktop/__os/invoke {appId, command, args}
    OS->>OS: is this command read-only?
    OS->>App: invoke("create", args)
    App-->>OS: {id, title}
    OS->>OS: journal the action (who, what, which entities)
    OS-->>C: result
    Note over H,OS: The agent calling docs_create<br/>lands on the same App handler,<br/>through the same journal.
```

Read-only commands (`list`, `read`, `search`) are deliberately **not** journalled. An
earlier build learned this the hard way: the Brain app filled 492 of 500 journal entries
by polling its own data — it was writing to the journal by reading it.

---

## Installing and removing a plugin at runtime

No restart. The OS owns its apps' fibers, so disposing one takes its window, its assets
and its agent tools with it.

```mermaid
stateDiagram-v2
    [*] --> Available: package on disk
    Available --> Running: Install
    Running --> Available: Remove
    Available --> Available: open the app →<br/>"Docs is not installed"

    note right of Running
      dsh plugin add <dir>
      then ctx.plugin(mod) mounts it live
    end note
    note right of Available
      dsh plugin remove <pkg-name>
      then the fiber is disposed:
      window, routes and tools all go
    end note
```

**Two forms, one target.** `add` wants the *directory* (that is what it links to);
`remove` wants the *package name* and fails outright on a path. The OS resolves both,
because the browser only ever knows directories.

---

## Writing an app plugin

An app is a manifest, a command handler, a browser half, and some tools.
`plugins/app-docs/` is the smallest complete example. The host half:

```js
export const name = "magna-app-notes";
export const inject = ["magnaOS", "tools"];   // magnaOS is the only layer-2 dependency

export function apply(ctx) {
  const os = ctx.magnaOS;

  async function invoke(command, args) {      // one handler, every entry point
    switch (command) {
      case "list":   return { notes: [...] };
      case "create": return { id: "…" };
      default: throw new Error('notes: unknown command "' + command + '"');
    }
  }

  const dispose = os.registerApp({
    id: "notes", name: "Notes", pkg: "@magna/app-notes",
    permissions: { grant: ["notes:read"], deny: ["net:egress"] },
    contributes: {
      tools: ["notes_search"],
      commands: ["list", "create"],
      readOnly: ["list"],                     // polling these must not fill the journal
    },
    clientRoot: resolve(HERE, "..", "client"),
  }, invoke);

  const scope = dispose.scope;                // stamps appId itself — unforgeable
}
```

Three rules learned by breaking them:

1. **Never assign `root.className`** in the browser half. That element is the Console's
   own window body, and its class is what positions it below the title bar. Style by the
   `data-mv-app` attribute the OS stamps there.
2. **Scope your CSS.** The Console owns short prefixes like `.br-*` and `.sh-*`. An
   unscoped collision silently restyles the desktop.
3. **Use custom properties that exist.** The Console defines `--glass-*` and `--tx-*`,
   not `--surface`. An undefined custom property invalidates the whole declaration — one
   wrong name once erased every border across nine plugins at a stroke.

Full guide: [`docs/building-apps.md`](docs/building-apps.md) — what an app is, the
manifest field by field, the command bus, the sandbox reality, and how to package
one as a `.magna` anybody can install.

---

## The database, and what multi-tenancy means here

### What multi-tenancy means in *this* app

The phrase usually means "many customers on one server". In a desktop it means
something more specific and more demanding, because a desktop is not a page — it
is a place with your things in it. Four separations have to hold at once, and
they are genuinely different problems:

| Separation | The question it answers | Where it is enforced |
|---|---|---|
| **Person** | Who are you? | `auth.users` → `app.profiles`, one session cookie |
| **Workspace** | Which of *your* worlds is open — Al-Rajhi or Aramco? | `app.memberships`, RLS on every table |
| **Data** | Whose document is this? | `workspace_id` on every row, checked by Postgres |
| **Desktop** | Whose wallpaper, dock, files and window layout? | `app.user_settings`, `app.workspace_settings` |

The fourth is the one that is easy to forget and the one people notice first. If
Sara signs in on Ahmed's browser and sees Ahmed's dock, his open windows and his
files on the desktop, no amount of correct row-level security will make the
product feel multi-tenant. **Today that is exactly what happens** — see
[Known gaps](#known-gaps) below.

One person may belong to several workspaces, and a workspace may hold several
people. That is why `memberships` is its own table rather than a column: a
`workspaces.owner_id` alone cannot express "Sara is an editor in two of Ahmed's
workspaces and an owner of her own".

```mermaid
erDiagram
    users        ||--|| profiles     : "same uuid"
    profiles     ||--o{ memberships  : "belongs to"
    workspaces   ||--o{ memberships  : "has members"
    profiles     ||--o{ user_settings : "prefers"
    profiles     ||--|| user_state    : "last opened"
    workspaces   ||--o{ workspace_settings : "configures"
    workspaces   ||--o{ rag_documents : "owns"

    users { uuid id PK "GoTrue owns this — never write to it" }
    profiles {
        uuid id PK "= auth.users.id"
        text email
        text display_name
        text avatar_url
        text locale
    }
    workspaces {
        uuid id PK
        text name
        text slug
        uuid owner_id FK
    }
    memberships {
        uuid user_id FK
        uuid workspace_id FK
        text role "owner · editor · viewer"
    }
    user_settings      { uuid user_id FK  text key  jsonb value }
    workspace_settings { uuid workspace_id FK  text key  jsonb value }
    user_state         { uuid user_id PK  uuid active_workspace FK }
    rag_documents      { uuid workspace_id FK "your colleague's schema" }
```

### Two schemas are ours

**`app`** — identity, workspaces, settings. Yours.
**`rag`** — documents, chunks, entities, edges. Your colleague's, in his own
numbered migration range so the two never collide in a merge.

Everything else in the database (`auth`, `storage`, `vault`, `realtime`,
`graphql`, …) belongs to a Supabase service. Full inventory, with what can and
cannot be removed: [`docs/schema-map.md`](docs/schema-map.md).

### The tables

Read out of the running database, not from the migration files — so this is what
is actually there. Source of truth remains
[`backend/supabase/migrations/`](backend/supabase/migrations/); never edit a schema by hand in
the dashboard, because the next environment has to be reproducible from the repo
alone.

#### `app.profiles` — one row per person

Created by trigger the moment `auth.users` gets a row. **`auth` is GoTrue's; we
never write to it and never read `encrypted_password`.**

| Column | Type | | Notes |
|---|---|---|---|
| `id` | `uuid` | **PK** | `→ auth.users(id) on delete cascade`. Same uuid, deliberately — no second identity to keep in sync |
| `email` | `text` | not null | Copied at signup so a profile read needs no join into `auth` |
| `display_name` | `text` | null | Falls back to a title-cased email local part |
| `avatar_url` | `text` | null | Null today; the Console draws initials |
| `locale` | `text` | `'en'` | Drives RTL for the Arabic UI |
| `created_at` / `updated_at` | `timestamptz` | `now()` | |

#### `app.workspaces` — one row per world

| Column | Type | | Notes |
|---|---|---|---|
| `id` | `uuid` | **PK** | `gen_random_uuid()` |
| `name` | `text` | not null | "Personal", "Al-Rajhi", "Aramco" |
| `slug` | `text` | **unique**, null | For a future URL |
| `owner_id` | `uuid` | not null | `→ auth.users(id) on delete cascade` |
| `created_at` | `timestamptz` | `now()` | |

`index workspaces_by_owner (owner_id)`

#### `app.memberships` — the join that makes tenancy real

| Column | Type | | Notes |
|---|---|---|---|
| `user_id` | `uuid` | **PK₁** | `→ auth.users(id) on delete cascade` |
| `workspace_id` | `uuid` | **PK₂** | `→ app.workspaces(id) on delete cascade` |
| `role` | `text` | `'member'` | `check in ('owner','admin','member','viewer')` |
| `created_at` | `timestamptz` | `now()` | |

`index memberships_by_user (user_id)`

This is a table rather than a `workspaces.owner_id` column because the
relationship is many-to-many in both directions: one person in several
workspaces, one workspace with several people. A single owner column cannot
express "Sara is an editor in two of Ahmed's workspaces and owner of her own".

**The role lives here and nowhere else.** Selecting `app.workspaces` directly
returns rows with no role at all — which is how the Console once rendered
`Personal (undefined)`.

#### `app.user_settings` — the desktop that follows you

| Column | Type | | Notes |
|---|---|---|---|
| `user_id` | `uuid` | **PK₁** | `→ auth.users(id) on delete cascade` |
| `key` | `text` | **PK₂** | e.g. `mv7.theme`, `mv7.dock`, `mv7.wallpaper` |
| `value` | `jsonb` | not null | |
| `updated_at` | `timestamptz` | `now()` | |

Key/value rather than 25 columns, because these are *preferences* — the set
changes whenever the Console gains a control, and a migration per checkbox is a
tax nobody pays for long. `jsonb` keeps them queryable anyway.

#### `app.workspace_settings` — same shape, per workspace

`(workspace_id, key)` **PK**, `value jsonb`, `updated_at`. Settings that belong
to the world rather than the person: connectors, retention, branding.

#### `app.user_state` — what was open

| Column | Type | | Notes |
|---|---|---|---|
| `user_id` | `uuid` | **PK** | `→ auth.users(id) on delete cascade` |
| `active_workspace` | `uuid` | null | `→ app.workspaces(id) on delete set null` |
| `updated_at` | `timestamptz` | `now()` | |

`set null`, not `cascade` — losing a workspace should drop you to a chooser, not
delete the record of who you are.

---

### The signup trigger

A person with no workspace is a broken state: the first login lands on a desktop
with nowhere to put anything. So the profile, the workspace and the owner
membership are created **in the same transaction as the user**, by
`app.handle_new_user()` on `auth.users insert`:

```sql
insert into app.profiles (id, email, display_name) values (new.id, new.email, nice);
insert into app.workspaces (name, owner_id) values ('Personal', new.id) returning id into ws_id;
insert into app.memberships (user_id, workspace_id, role) values (new.id, ws_id, 'owner');
```

It is `security definer` because the row is being written *before* the new user
has a session, so `auth.uid()` is not yet them and the RLS policies below would
refuse every one of these inserts.

---

### Row Level Security is the wall

Application-level `where workspace_id = ?` is a filter that one forgotten clause
removes. RLS is a wall the database enforces whoever is asking:

```sql
create policy "members read their workspace"
  on rag.documents for select
  using (app.is_member(workspace_id));
```

Two rules make it hold:

1. **Every policy goes through one `security definer` helper** — `app.is_member`,
   defined in full below. A policy on `app.memberships` that reads
   `app.memberships` is infinite recursion, and Postgres reports it at *query*
   time rather than at migration time, so it survives `db reset` and fails in
   front of a user.

2. **Queries run with the signed-in user's JWT, never the service-role key.**
   The service key bypasses RLS entirely. If it ever reaches a plugin,
   multi-tenancy silently becomes app-level only and nothing will tell you.

Proven with two real accounts: Ahmed sees 1 of 2 workspaces; Sara asking for
Ahmed's workspace by id gets `[]`; Sara writing a row as Ahmed is refused **403**.
Note that a superuser bypasses RLS (`rolbypassrls`), so connecting as `postgres`
in a database client is *not* a test of the wall.

---

### The policies, in full

RLS is enabled on all six tables. `app.is_member(ws uuid)` is `security definer`
and is the only place membership is tested:

```sql
create function app.is_member(ws uuid) returns boolean
  language sql security definer stable as $$
  select exists (select 1 from app.memberships
                  where workspace_id = ws and user_id = auth.uid());
$$;
```

Everything routes through it because a policy on `app.memberships` that reads
`app.memberships` is infinite recursion — and Postgres reports that at **query**
time, not migration time, so it passes `db reset` and fails in front of a user.

| Table | Policy | For | Rule |
|---|---|---|---|
| `profiles` | read own profile | `SELECT` | `id = auth.uid()` |
| | read co-members | `SELECT` | shares a workspace with you |
| | update own profile | `UPDATE` | `id = auth.uid()` |
| `workspaces` | read my workspaces | `SELECT` | `app.is_member(id)` |
| | create own workspace | `INSERT` | `owner_id = auth.uid()` |
| | owner updates workspace | `UPDATE` | `owner_id = auth.uid()` |
| | owner deletes workspace | `DELETE` | `owner_id = auth.uid()` |
| `memberships` | read memberships of my workspaces | `SELECT` | `app.is_member(workspace_id)` |
| | owner manages members | `ALL` | you own that workspace |
| `user_settings` | own settings | `ALL` | `user_id = auth.uid()` |
| `user_state` | own state | `ALL` | `user_id = auth.uid()` |
| `workspace_settings` | members read workspace settings | `SELECT` | `app.is_member(workspace_id)` |
| | admins write workspace settings | `ALL` | your role is `owner` or `admin` |

Note **read co-members**: you can see the profile of someone you share a
workspace with, and nobody else's. Without it a member list shows uuids; with a
looser rule it becomes a directory of every user on the server.

---

### `rag` — your colleague's, and still empty

Zero tables by agreement. `documents`, `chunks` (pgvector), `entities`, `edges`
land here in his own numbered migration range so the two sets never collide in a
merge. He reads `app.memberships` for his policies; that is the only cross-schema
read, and every table he adds carries `workspace_id uuid not null` and the same
`using (app.is_member(workspace_id))`.

---

### Where identity travels

```
browser ──cookie──▶ @magna/os ──JWT──▶ PostgREST ──▶ Postgres (RLS)
                        │
                        └─ os.invoke(appId, command, args, caller)
                                                          └─ {userId, workspaceId}
```

`caller` is derived from the session cookie and **never** from the request body —
a workspace id taken from a body is a workspace id a caller can forge. The OS
already learned this once: `scopeFor` stamps `appId` from the registration rather
than from whoever is calling, for exactly this reason.

### Known gaps

Stated rather than glossed, because a plan that hides its holes is not a plan:

- **The desktop is not per-user yet.** 25 `mv7.*` localStorage keys hold theme,
  wallpaper, dock, window layout and widgets — and `mv7.vfs`, the whole file
  system as one JSON blob with no owner field. Two people on one browser share
  all of it. `app.user_settings`, `app.workspace_settings` and `app.user_state`
  exist for this and are still empty.
- **Sessions are an in-memory `Map`.** Restarting dsh signs everyone out.
- **Storage domains are one per installation**, not one per workspace —
  `magna_docs`, `magna_mail`, `magna_api`, `magna_workflow`. Two workspaces
  currently share one file.
- **dsh's own `/api` is gated by loopback only.** The OS cannot wrap it; the
  harness has no middleware seam. Keep the port on loopback.

## What is real, and what is not

This project has a rule: **a screen shows what the system can actually observe, and
where it cannot observe something it says so** rather than rounding to the comfortable
answer.

- **Real:** Workflow executes against the live tool registry with an approval gate on
  every write; Mail speaks IMAP and Microsoft Graph; API Studio sends real requests;
  Connections verifies GitHub, GitLab and Atlassian against the live services.
- **Not real yet:** fourteen Console screens are still built-in mockups — Agents,
  Automations, Chat, Database, Memory and others.

[`docs/system-status.html`](docs/system-status.html) is the honest inventory, generated
from the running build, with the evidence beside each claim and the remaining work in
priority order.

---

## Licence

MIT. Third-party code is MIT-only and self-hosted — Monaco is vendored under `vendor/`
rather than loaded from a CDN, because the Sovereignty widget claims nothing leaves the
machine and a CDN script tag would make that false.
