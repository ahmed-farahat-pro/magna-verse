# MagnaVERSE backend

FastAPI. Owns **identity, the knowledge base, folders, app data, tasks, scope
tokens** and the desktop's own files. Managed with [uv](https://docs.astral.sh/uv/).

```bash
cd backend
uv sync
uv run magna-backend          # http://127.0.0.1:3080/desktop/
```

Tests:

```bash
cd backend && uv run pytest -q
```

---

## What is here, and what is not

```
the browser ──► FastAPI (this package) ── identity · folders · documents
                    │                      app data · tasks · scope tokens
                    │                      the Console and every app's UI
                    └──► dsh /api ───────  chat · tools · approvals · terminals
```

Everything that touches **Postgres** is Python and lives here. The **agent
plane** is not, and cannot be: `dsh` is the DeepSeek Harness, a third-party Node
program, and the desktop's chat, model picker, tool calls, approvals, terminal
and token ledger are its `/api` surface. A Python process cannot reach `ctx.fs`,
`ctx.shell`, `ctx.agents` or `ctx.terminals` — those are in-process JavaScript
objects inside that harness. Reimplementing them would mean writing an agent
runtime, not porting a backend.

So `app/proxy.py` forwards `/api/*` and the `/api/events.mux` WebSocket to it.
Requests reaching this process are checked for a session first, which is more
than the harness had before — but it does not make the harness port safe to
publish. **Keep dsh on loopback.**

## The rules this package keeps

**No service-role key.** `SUPABASE_SERVICE_ROLE_KEY` is never read here. Every
database call carries the *caller's own JWT* through PostgREST, so the row-level
policies decide what comes back. Not loading the key is what makes that
guarantee checkable rather than merely intended.

**The workspace comes from the session, never from a body.** A caller able to
name its own `workspace_id` is a caller able to file a document into someone
else's. RLS would refuse the write, but refusing late is worse than not offering
the field — so no route reads a workspace from the request.

**Deny by default.** `app/shell.py:needs_session` is a list of what is *public*.
A route added next month is guarded automatically; with the polarity the other
way it would be exposed automatically, and nothing would say so.

**Two profile headers, not one.** `Accept-Profile` selects the schema to read
from and `Content-Profile` the schema to write to. Omit the second and an insert
lands in `public`, where the table does not exist, and PostgREST reports "Could
not find table" for a table that plainly does. `app/postgrest.py` makes it a
required argument rather than an optional header.

**`app` and `rag` are different schemas.** Folders, app documents and tasks are
`app`; knowledge-base documents are `rag`. Every call names which.

## Layout

| File | What it owns |
|---|---|
| `app/main.py` | the app, the session guard, the desktop's static routes |
| `app/config.py` | settings, from the environment then the repo's `.env` |
| `app/postgrest.py` | the one path to the database, as the caller |
| `app/sessions.py` | GoTrue, the opaque session cookie, token refresh |
| `app/scope.py` | capability tokens — sign, verify, expand, may-write |
| `app/deps.py` | `require_caller` vs `require_workspace` vs bearer |
| `app/shell.py` | static serving and the public-route list |
| `app/proxy.py` | the agent plane, forwarded to the harness |
| `app/routers/auth.py` | `<mount>/auth/*` |
| `app/routers/collections.py` | `<mount>/__os/collections`, `__os/scope-token` |
| `app/routers/documents.py` | `<mount>/__os/documents` — the knowledge base |
| `app/routers/data.py` | `<mount>/__os/data/*` — what the apps store |
| `app/routers/osinfo.py` | `__os/apps`, `__os/market`, `__os/state`, `__os/capabilities` |
| `supabase/migrations/` | the schema itself — unchanged, still SQL |

## Configuration

Read from the environment, then from the repo's `.env` for anything missing. The
fallback is why `uv run magna-backend` works from a clean shell.

| Variable | Default | Meaning |
|---|---|---|
| `SUPABASE_URL` | — | unset ⇒ single-user mode, and the desktop says so |
| `SUPABASE_ANON_KEY` | — | as above |
| `MAGNA_SCOPE_SECRET` | — | 48+ random bytes; under 32 and scope tokens stay off |
| `MAGNA_MOUNT` | `/desktop` | where the desktop is served |
| `MAGNA_PORT` | `3080` | |
| `MAGNA_HARNESS_URL` | `http://127.0.0.1:3081` | where dsh is listening |
| `MAGNA_SECURE_COOKIE` | off | set in production; off would break plain-http local dev |

Single-user mode is a **mode**, not a fallback that happens to work: a developer
with no Postgres gets a working desktop, a deployment with Postgres gets a
locked one, and `auth/me` answers `200 {"unconfigured": true}` so the two are
distinguishable. If both were 401 the desktop could not tell "there is no login
here" from "you are signed out" — and those lead to opposite behaviour.

## For the knowledge service

Two things cross the boundary, and neither has changed shape from the Node
implementation — a service already verifying these tokens needs no change.

**The scope token.** `POST <mount>/__os/scope-token` with a session cookie *or*
an `Authorization: Bearer <user JWT>` header:

```json
{ "collection_ids": ["…"], "mode": "read", "include_children": true }
```

HS256 over `MAGNA_SCOPE_SECRET`, `aud: magna-knowledge-service`, five minutes.
It carries `collection_roots` (enforced) and `collection_names` (display only,
positionally aligned). Minted **only** after reading those folders as the caller
under RLS — so it is a capability, not a claim. Asking for one folder you cannot
see refuses the whole request rather than quietly narrowing it.

**The document row.** `POST <mount>/__os/documents` registers a document
`queued` and returns it; the service PATCHes `status`, `summary`, `error_code`
and `review_status` as it works. It cannot move a document between folders or
workspaces — placement is this side's business. `sha256` is required and makes
re-registering the same file in the same folder return the existing row instead
of a duplicate.
