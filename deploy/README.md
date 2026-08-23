# Deploying the three processes

Three things run, and they need three different kinds of host. That is not an
accident of how this was built — each one needs something the others do not.

| | What it is | Where it can live |
|---|---|---|
| **backend** | FastAPI, request/response only | Vercel (serverless is fine) |
| **dsh** | A server holding a WebSocket and PTYs | Railway, Fly, Render, a VM |
| **brain** | A server with two background loops | Railway, Fly, Render, a VM |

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
