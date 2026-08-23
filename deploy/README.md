# Deploying the three processes

Three things run, and they need three different kinds of host. That is not an
accident of how this was built — each one needs something the others do not.

| | What it is | Where it can live |
|---|---|---|
| **backend** | FastAPI, request/response only | Vercel (serverless is fine) |
| **dsh** | A server holding a WebSocket and PTYs | Railway, Fly, Render, a VM |
| **brain** | A server with two background loops | Railway, Fly, Render, a VM |

## The knowledge service (GraphRAG ingest + worker)

`ai/` — the new GraphRAG service. It is **two Railway services from one
image**, both private, in the same project as the desktop:

- **`magna-ai`** — the API. Root directory `ai/`, Dockerfile `ai/Dockerfile`
  (picked up via `ai/railway.toml`), healthcheck `/healthz`. Serves
  `/v1/ingest`, `/v1/query`, `/v1/graph`, `/v1/jobs/{id}`.
- **`magna-ai-worker`** — the background loop. Same image, start command
  `python scripts/worker.py` (see `ai/railway.worker.toml`). No public port.

The browser never reaches either. The backend mints a five-minute scope token
(`MAGNA_SCOPE_SECRET`) after checking the folder under RLS, and forwards over
Railway's private network — set **`MAGNA_AI_URL=http://magna-ai.railway.internal:8000`**
on the desktop service and the `/ai/*` routes come alive (Brain app: Upload,
Ask, Graph, Documents).

Variables both AI services need: `POSTGRES__*` (the same Supabase database —
the worker on the **session-mode** endpoint, never transaction pooling),
`SCOPE__SECRET` = the backend's `MAGNA_SCOPE_SECRET`, `OPENAI__API_KEY`
(embeddings), `OPENROUTER__API_KEY` (extraction/reports/OCR). Full list with
commentary: `ai/.env.example`.

One-time DB step: `create extension if not exists vector;` then
`cd ai && alembic upgrade head` — the corpus lands in its own `ai` schema of
the one database, referencing `app.collections` with composite tenant-safe
foreign keys. Nothing in `app.*` or `rag.*` changes.

## Why dsh cannot be serverless

It is `npx @deepseek-ai/dsh web` — a third-party server binary, not a handler.
The Console opens `new WebSocket(.../api/events.mux)` with no polling fallback,
and that is how every streamed token reaches the browser. Serverless functions
are killed when the response is sent; a WebSocket has no response. There is no
configuration that changes this.

## The one you probably want: everything in one container

```
deploy/allinone/Dockerfile
```

The arrangement that already works locally, moved into one image: the FastAPI
front door on `$PORT`, dsh on loopback, the OS plugin mounted at `/desktop`, all
22 plugins loaded. **One URL, and chat works.**

This is the answer to "run dsh and the OS on the same server as the frontend".
It cannot be Vercel — but it can be one host, which is what that request
actually needs.

Railway → New Project → Deploy from GitHub → this repo →
Settings → Build → **Dockerfile Path**: `deploy/allinone/Dockerfile`.

Set the same variables the Vercel deployment uses:

```
SUPABASE_URL, SUPABASE_ANON_KEY, MAGNA_SESSION_SECRET
```

`MAGNA_SESSION_STORE` can stay `memory` here — this one is a real process, so
the dict survives between requests, and cookie mode exists only because
serverless has no memory to survive in.

Then point your domain at it, and Vercel becomes a redirect or nothing at all.

## dsh alone

```
deploy/dsh/Dockerfile
```

Railway → New Project → Deploy from GitHub → this repo.
Settings → Build → **Dockerfile Path**: `deploy/dsh/Dockerfile`.

It needs no environment variables to start. Once it has a URL, set
`MAGNA_HARNESS_URL` on the Vercel project to it — and **redeploy Vercel**, which
does not apply new variables to an existing deployment.

Its port comes from `$PORT`, which the platform sets. Do not hardcode 3081 in a
container; the platform decides.

## brain

```
deploy/brain/Dockerfile
```

Same shape. It needs:

```
DATABASE_URL=postgresql://…            Supabase, POOLED port 6543, sslmode=require
OLLAMA_URL=http://<ollama host>:11434  see below — this is the hard part
BRAIN_COMPANY_DIR=/data/company        a mounted volume, or the folder is empty
                                       on every restart
```

Run `CREATE EXTENSION IF NOT EXISTS vector;` in Supabase first, or the schema
migration fails on start.

### The Ollama problem, stated plainly

The brain calls Ollama's own API — `/api/embed` for vectors, `/api/generate` for
entity extraction. It is not OpenAI-compatible, so a hosted embedding API is a
code change, not a URL change.

Three honest options:

1. **Ollama alongside it, embeddings only.** `bge-m3` is about 1.2 GB and runs
   acceptably on CPU. Set `extract_graph = false` on collections and leave
   `BRAIN_RERANK` off. Fits a small instance. Search works; the graph does not.
2. **A GPU host** for the extraction model as well (`qwen2.5-coder:14b`, ~9 GB).
   Everything works, and it costs what a GPU costs.
3. **Keep the brain on a machine you own.** The desktop reaches it over HTTP,
   so it does not have to be near anything else — and this is the only option
   that keeps "nothing leaves the machine" literally true.

Option 3 is the one that matches what this product claims. Choose 1 or 2
knowingly, not by default.

### If the host cannot hold a loop

```
BRAIN_BACKGROUND_WORKERS=false
BRAIN_WORKER_TOKEN=<a long random string>
```

then call `POST /worker/tick` on a schedule with
`Authorization: Bearer <token>`. It claims a few jobs, walks the Company
Knowledge folder, and returns. Ingest latency becomes the schedule interval
rather than seconds, which is a real cost and the reason it is not the default.

## Checking it

```bash
bash harness/scripts/check-deploy.sh https://your-app.vercel.app
curl -s https://<brain-host>/health | python3 -m json.tool
curl -s https://<dsh-host>/desktop/ -o /dev/null -w '%{http_code}\n'
```

## "Signup works, sign-in doesn't"

The single most likely cause, and it is not the password.

Supabase is two halves that fail independently. GoTrue owns the `auth` schema
and handles signup and the password check; it will keep saying yes long after
everything else is broken, because it never touches a table this project owns.
Everything the desktop needs *after* the password — your profile, your
workspaces — lives in the `app` schema and is read through PostgREST.

PostgREST serves only the schemas listed under **Exposed schemas**, and the
default list is `public, graphql_public, storage`. `app` is not on it. So on a
fresh project:

- signup succeeds — GoTrue writes `auth.users`, the trigger fires, the rows are
  really there;
- the password check succeeds;
- every read after it is refused, the workspace list comes back empty, and the
  desktop has no workspace to open.

It presents as "sign-in is broken". A WebSocket `403` on `/api/events.mux` in
the logs is the same fact reported a second time — the socket closes before
accept when there is no session, and that is what a 403 there means.

Ask the deployment which one it is — no account needed:

```
curl -s https://<your-app>/healthz/database
```

| `problem` | fix |
|---|---|
| *(absent, `ok: true`)* | schema is fine; the failure is elsewhere |
| `schema-not-exposed` | Supabase → Project Settings → API → **Exposed schemas** → add `app` and `rag` → Save. Takes effect immediately; no redeploy. |
| `not-migrated` | Run `backend/supabase/migrations/*.sql` in the SQL editor, in filename order. |
| `unreachable` | `SUPABASE_URL` is wrong, or egress is blocked. |

A second cause worth ruling out: **Confirm email**. If it is on
(Authentication → Providers → Email) a new account cannot sign in until the
link is clicked. The login route now says so explicitly rather than reporting a
bad password, and the real GoTrue reason is printed to the logs either way.
