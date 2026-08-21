# The knowledge service contract

Everything the Python service needs from MagnaVERSE, and the rules it must follow.
Written against the local stack; nothing here assumes Supabase Cloud.

**PostgreSQL 17.6 · pgvector 0.8.2 · GoTrue · PostgREST**

---

## The short version

**Two credentials, two walls, and your service makes no access decision in either.**

1. A **scope token** (§3b) — short-lived, minted by MagnaVERSE only after it has confirmed against
   the database that the caller can reach the folders named in it. It says *which folders, and
   whether writing is allowed*. This is the only credential `/v1` ever sees.
2. The **database connection** (§1–3) — you state who is asking, and row-level security decides
   what exists for that person at all.

The token narrows; RLS decides. A token naming a folder the database would refuse still returns
nothing — which is what makes a bug in your filter code a nuisance rather than a breach. Keep both.

---

## 1 · Connect as `authenticator`. Never anything else.

```
postgresql://authenticator:<password>@127.0.0.1:55322/postgres
```

`postgres` and `service_role` both have `rolbypassrls = true` — a connection as either silently sees
every tenant's rows, with row-level security switched off and no error anywhere. This is the single
most consequential line in this document.

Assert it at startup and refuse to boot:

```sql
select rolbypassrls from pg_roles where rolname = current_user;  -- must be false
```

`authenticator` is also `NOINHERIT` and has no privileges of its own — verified, a bare
`select from app.workspaces` as `authenticator` fails with *permission denied for schema app*. That
is the safety net. It only works because you connected as the right role.

---

## 2 · Verify the JWT yourself. The database verifies nothing.

`request.jwt.claims` is just a string your application sets. Postgres does not check a signature and
has no idea whether the claims are true. **Your verification step is the entire trust boundary.**

Check, before touching the database: signature, `exp`, `iss`, `aud`, and that `sub` parses as a uuid.

Local GoTrue parameters are in `supabase/config.toml` and `.env`. `jwt_expiry` is 3600, so tokens
you are handed are valid for at most an hour — MagnaVERSE refreshes them before forwarding, but
still reject an expired one rather than trusting the sender.

---

## 3 · The per-request recipe, exactly

```python
claims = verify(bearer)                       # step 2. Reject before opening a transaction.

async with pool.acquire() as con:
    async with con.transaction():             # REQUIRED. See the warnings below.
        # Clear the legacy singular GUCs FIRST. This is not defensive tidying —
        # auth.uid() reads them in preference to request.jwt.claims, so a value
        # left behind by a previous borrower of this connection wins.
        await con.execute("select set_config('request.jwt.claim.sub',  '', true)")
        await con.execute("select set_config('request.jwt.claim.role', '', true)")
        await con.execute("select set_config('request.jwt.claims', $1, true)", json.dumps(claims))
        await con.execute("set local role authenticated")

        rows = await con.fetch(SQL, workspace_id, ...)

    await con.execute("DISCARD ALL")          # session GUCs survive COMMIT. Proven.
```

### Why each line is there

**The legacy-GUC clear.** `auth.uid()` on this instance is:

```sql
coalesce(
  nullif(current_setting('request.jwt.claim.sub', true), ''),      -- ← checked FIRST
  (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
)::uuid
```

Reproduced on the live database:

```
set request.jwt.claim.sub = '0000…';                       -- left by a previous request
begin;
  select set_config('request.jwt.claims','{"sub":"1111…"}', true);
  select auth.uid();  →  0000…        ← WRONG USER. Silent. RLS working perfectly.
commit;
```

With the clear-first lines it returns `1111…`, correctly. **A cross-tenant read and write, with no
error, caused by three characters of difference.**

**The explicit transaction.** `SET LOCAL` is transaction-scoped. Without a transaction:

| | What happens |
|---|---|
| `set local role authenticated` | `WARNING: SET LOCAL can only be used in transaction blocks` — most drivers swallow it |
| `set_config(..., is_local => true)` | **No warning at all.** Returns the value, gone by the next statement |

Both leave you querying as `authenticator`, which has no schema access — so you get *permission
denied*, not a leak. But get one of them right and the other wrong and the failure mode changes.

**`DISCARD ALL`.** Verified: a session-level GUC set before a transaction is still there after
`COMMIT`. Without this, connection *n+1* inherits connection *n*'s identity.

### The rest

- **Never hold a transaction across an OpenAI, OpenRouter or Docling call.** Those take seconds to
  minutes; a held transaction pins a connection and holds back the xmin horizon.
- **Pool ≤ 10.** `max_connections` is 100, shared with GoTrue, PostgREST, Storage, Studio, pg_meta.
- **If a pooler appears: transaction mode only.** Session mode makes `SET` outlive the request,
  which is the bug above by another route. With asyncpg behind a pooler, `statement_cache_size=0`.

### The test that proves it

Run request A as user A on a pooled connection, return it, run request B as user B, assert
`auth.uid()` is B. Then deliberately `set request.jwt.claim.sub` session-wide first and assert it is
**still** B. The second half is the one that catches the poisoning bug.

---

## 3b · The scope token — you ask us for it

**This is the one call you make into MagnaVERSE.** You hold the user's login token; you send it
with a folder id; you get back a scope token or a refusal.

```http
POST http://127.0.0.1:3080/desktop/__os/scope-token
Authorization: Bearer <the user's login JWT>
Content-Type: application/json

{ "collection_id": "<folder uuid>", "mode": "read" }      // or read_write
```

```json
{ "ok": true,
  "token": "eyJhbGciOiJIUzI1NiIs…",
  "expires_in": 300,
  "scope": { "tenant_id": "…", "collection_roots": ["…"],
              "include_children": true, "mode": "read" },
  "reaches": [ "…18 ids…" ] }        // echoed, NOT in the token
```

| Refusal | Status | Meaning |
|---|---|---|
| that user cannot reach the folder | `403` | with `missing: [ids]` |
| login token expired or forged | `401` | |
| no `Authorization` header | `401` | |
| roots span two workspaces | `400` | ask once per workspace |

**No `workspace_id` in the request.** The folder row carries the tenant, and row-level security
means it only comes back if the caller is a member — so one read answers *may they?* and *whose is
it?* together. That is also why this works for you at all: a service has no session and no notion
of an "active workspace".

Minted after the OS checks, against the database and as the caller, that the roots asked for are
reachable. Signed HS256 with `MAGNA_SCOPE_SECRET` — **not** the
login token's key, and with a distinct `aud`, so a login token can never be replayed here.

```json
{
  "iss": "magna-os",
  "aud": "magna-knowledge-service",
  "sub": "<user uuid>",
  "tid": "<workspace uuid — the tenant>",
  "scope": {
    "collection_roots": ["<folder uuid>"],
    "include_children": true,
    "mode": "read"            // or "read_write"
  },
  "jti": "<uuid>", "iat": …, "exp": …   // 5 minutes
}
```

**Roots, not a flat list.** A folder tree eighteen deep still produces a 517-character token, because
you expand the subtree yourself at query time from the `collections` table you already read. Walking
down from an already-authorised root is a tree traversal, not a second access decision.

Two consequences to hold in mind:

- A subfolder created **after** the token was minted is inside its scope. Correct for cascading
  grants; wrong the day someone needs *grant the parent, block one child*, at which point the token
  gains an explicit exclude list.
- `include_children: false` exists for exactly that case and is already honoured.

### What you must check, in this order

```python
claims = verify(bearer)                    # signature, exp, aud == magna-knowledge-service
assert claims["tid"] == workspace_being_queried
if writing:
    assert claims["scope"]["mode"] == "read_write"      # BEFORE the folder check
reach = expand(collections, claims["scope"]["collection_roots"],
               claims["scope"]["include_children"])
```

**Mode before folder.** A read token that reaches an upload endpoint must be refused on the mode
alone — otherwise every search token quietly doubles as an upload token.

### The search body carries no folders

```
POST /v1/search
Authorization: Bearer <scope token>
{ "query": "...", "top_k": 20 }        ← no collection_ids, ever
```

If a folder list were accepted in the body, a model calling the search tool could widen its own
scope by passing a different one. The scope comes from the token or it does not come at all.

### This does not replace row-level security

The token narrows a search; RLS decides what exists for that person at all. A token naming a folder
the database would refuse still returns nothing. That is what makes a bug in your filter code a
nuisance rather than a breach — so keep both, and keep the `where workspace_id = :ws` too.

---

## 4 · The schema

Migrations `20260820100400` – `20260820100700`. Two rules run through every table:

- **`workspace_id` on every table**, even where a foreign key would imply it. A policy that joins to
  find the tenant runs that join per row.
- **Every foreign key is composite**, carrying `workspace_id`. A plain `references documents(id)`
  would let a row in one tenant point at a row in another: RLS checks the row being *written*, not
  where its parent came from.

| Table | Notes |
|---|---|
| `app.collections` | The folder tree. **We** mint the ids — take them, don't invent them. `unique nulls not distinct (workspace_id, parent_id, name)`. |
| `rag.documents` | `unique (workspace_id, sha256)`. Two tenants uploading the same PDF get **two rows** — dedupe is a saving inside a tenant, never across one. |
| `rag.document_tags` | |
| `rag.chunks` | `embedding vector(1536)`, `heading_path text[]`, `page_from`/`page_to`, `ord`, and a generated `tsv`. |
| `rag.entities` | `unique (workspace_id, kind, canonical)`. |
| `rag.entity_mentions` | Carries a nullable `community_id` so GraphRAG communities are additive later. |
| `rag.doc_links` | `weight` = shared-entity count. |
| `rag.jobs` | The queue. Drain with `for update skip locked`. |

### Three schema decisions that will bite if ignored

**1536 dimensions, one model per table.** pgvector caps an HNSW index at 2000 dimensions for
`vector`, so `text-embedding-3-large` at its native 3072 is silently unindexable — the symptom is
search getting slow, not an error. If you want 3072, change the column to `halfvec(3072)` (cap 4000,
half the storage). `embedding_model` is *provenance*, not a runtime switch: one HNSW index over two
models returns neighbours that mean nothing, and there is a `check (embedding_dims = 1536)` to make
that explicit.

**The `tsv` column names its config.** Bare `to_tsvector(text)` reads `default_text_search_config`
and is therefore only STABLE, and a generated column requires IMMUTABLE — Postgres rejects it.
It is `to_tsvector('simple'::regconfig, content)`. `'simple'` not `'english'` because the corpus is
mixed Arabic and English, and stemming under the wrong language is worse than not stemming.

**`vector` lives in schema `public`**, not `extensions`. Any `security definer` function you write
in `rag` needs `set search_path = rag, app, public, pg_temp` — copying the `app, pg_temp` pattern
from our migrations fails to resolve `<=>` at *runtime*, not at creation.

---

## 5 · Filtered vector search under-returns. Handle it.

HNSW accepts no qualifiers. So a tenant-filtered search is always: the index yields `ef_search`
(default **40**) globally-nearest rows → the filter deletes other tenants' → **fewer than `LIMIT`
come back**. Not an error. It looks exactly like *"nothing relevant found"*.

Per search transaction:

```sql
set local hnsw.ef_search = 200;
set local hnsw.iterative_scan = 'relaxed_order';
```

`iterative_scan` is the supported answer: it keeps widening until `LIMIT` rows survive the filter.
Use `strict_order` only if exact distance ordering is contractual.

There is also a plain `chunks_ws` btree on `(workspace_id)`, which looks redundant next to the
composite indexes and is not — for a small workspace the planner will bitmap-scan that tenant's
chunks and sort exactly, which is both faster and 100% recall.

**Never `select embedding`** in a search response: `vector` is EXTERNAL storage, so it is a TOAST
fetch per row for data the client cannot use.

---

## 6 · Always pass `where workspace_id = :ws` as well

RLS is the wall, not the filter. Write the tenant predicate explicitly for speed and let RLS be the
backstop that makes a missing one harmless rather than catastrophic.

Measured on this database:

```
policy alone                    →  Filter: app.is_member(...)         cost 227.90, nested 3 deep
policy + explicit workspace_id  →  Index Cond: workspace_id = ANY(...)  cost   8.43, InitPlan once
```

The `rag` policies use `app.my_workspaces()`, which returns `uuid[]` so the planner evaluates it
once as an InitPlan. If you ever write your own policy, the call site must be:

```sql
workspace_id = any ((select app.my_workspaces())::uuid[])
```

The cast is required — without it Postgres reads `any (subquery)` as the subquery form and fails
with *operator does not exist: uuid = uuid[]*.

---

## 7 · The background worker

By the time a queued embedding job runs, the uploader's token is long expired, and minting a
replacement on their behalf would be forging one. Do **not** solve this by connecting as `postgres`.

There is a `rag_worker` role: no bypassrls, granted only on `rag.*`, and `authenticator` may become
it. Its policies are keyed on a setting the worker puts there from the job row it just claimed:

```sql
using (workspace_id = nullif(current_setting('rag.job_workspace', true), '')::uuid)
```

```python
async with con.transaction():
    await con.execute("set local role rag_worker")
    job = await con.fetchrow("select * from rag.jobs where stage='queued' "
                             "order by created_at for update skip locked limit 1")
    await con.execute("select set_config('rag.job_workspace', $1, true)", str(job["workspace_id"]))
    ...                                   # every write is now confined to that workspace
```

`rag.jobs` is the one exception: the worker can *read* the whole queue, because it has to see a job
before it knows which workspace it is about to act in. Writing is scoped.

---

## 8 · What MagnaVERSE gives you, and what it does not

**One endpoint, and only one:** `POST /desktop/__os/scope-token` (§3b). Everything else you reach
directly — `rag.*` and `app.*` under RLS — and you verify tokens yourself. A `whoami` call would be
a second source of truth for identity.

**Search is yours.** `/v1/search`, `/v1/documents:upload`, the graph plane, the job queue: all of
it lives in your service and none of it exists on our side. We hand over a token and stop.

`app.collections` is in schema `app`, which PostgREST already serves — you get folder CRUD free at
`/rest/v1/collections` with `Accept-Profile: app`.

What we do run, for our own Console:

| Route | Purpose |
|---|---|
| `GET/POST/PATCH/DELETE /desktop/__os/collections` | Folder tree for the desktop UI |
| `ALL /desktop/__os/knowledge/*` | Reverse proxy to you, attaching a fresh JWT |

The proxy is structural, not a convenience: the browser never holds the JWT — it is kept
server-side behind an opaque `HttpOnly` cookie. If the Console called you directly it would have no
credential, and the only way to "fix" that is to hand the token to JavaScript.

---

## 9 · Things that are true today and will change

- **Teams and per-folder grants do not exist.** Membership in a workspace is the whole rule. When
  they arrive, one function changes — `app.is_member(workspace_id)` becomes
  `app.can_read_collection(collection_id)`. No table changes and nothing on your side. That is why
  `collection_id` is already on `documents` and `chunks`.
- **`review_status` defaults to `approved`.** The column and the state machine exist; nothing yet
  knows who a reviewer is, and a gate nobody can advance is worse than no gate.
- **Egress.** Your pipeline sends document text to OpenAI and OpenRouter. The Console currently
  displays *"Egress today: 0 bytes"*. Once ingestion runs that is false, and this project's rule is
  that a screen shows what the system can observe. It needs metering or relabelling — flagging it
  here so it is a decision rather than an oversight.
