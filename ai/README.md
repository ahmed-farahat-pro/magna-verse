# MagnaVERSE AI service

Standalone FastAPI + Postgres/pgvector service implementing GraphRAG
(extraction → clustering → community reports → basic/local/global query),
folder-scoped by a signed JWT. See `workplan-magnaAiGraphragService.prompt.md`
for the full design.

Two processes share one codebase and one Docker image:

- **API** (`app.main:app`, served by uvicorn) — `POST /v1/ingest`,
  `GET /v1/jobs/{id}`, `POST /v1/query`, `GET /v1/graph`, `GET /healthz`.
- **Worker** (`app/worker.py`) — drains the `jobs` table
  (`FOR UPDATE SKIP LOCKED`) and runs the graph-build stages
  (`graph_extract` → `clustering` → `reporting`) enqueued by an ingest. The
  API never builds the graph inline; nothing gets embedded into
  entities/communities/reports until a worker is actually running.

## Requirements

- Python 3.11–3.13 and [`uv`](https://docs.astral.sh/uv/)
- Docker (for local Postgres via `docker-compose.yml`, and for building the
  production image)

## Local setup

```bash
cd MAGNA_VERSE/ai
cp .env.example .env          # then fill in OPENAI__API_KEY, OPENROUTER__API_KEY, SCOPE__SECRET, etc.
docker compose up -d postgres  # pgvector/pgvector:pg18; minio/redis are also defined but unused today
uv sync
PYTHONPATH=. uv run alembic upgrade head
PYTHONPATH=. uv run python scripts/seed.py           # a couple of sample collections
PYTHONPATH=. uv run python scripts/mint_token.py <collection_id> --access both   # dev-only token minter
```

`app` is a flat, non-packaged module (`[tool.uv] package = false`), so every
entry point needs `PYTHONPATH=.` (run from `ai/`) unless the tool already
does its own `sys.path` bootstrap (alembic's `env.py`, `conftest.py`, and
everything in `scripts/` do this already).

## Running the API (uvicorn)

```bash
PYTHONPATH=. uv run uvicorn app.main:app --host 0.0.0.0 --port 8090
```

Swagger/OpenAPI UI is at `http://localhost:8090/docs`. Every route except
`GET /healthz` requires `Authorization: Bearer <scope token>` — mint one with
`scripts/mint_token.py`.

## Running the graph worker

```bash
PYTHONPATH=. uv run python scripts/worker.py
```

This must run as its own long-lived process alongside uvicorn — an ingest
without a worker running will sit in `status="queued"` forever. It loops
`drain_once()` until no jobs remain, then polls again; kill and restart are
safe (jobs are re-claimed with `SKIP LOCKED`), except a job killed
mid-`running` currently has to be reset by hand (`UPDATE jobs SET
status='queued' WHERE id=...`) — there's no lease/heartbeat timeout yet.

## Tests

```bash
uv run pytest tests/ -v
```

## Docker

`Dockerfile` builds one image shared by both processes — `libgomp1` is
installed for GraphRAG's native numerical dependencies (`graspologic-native`),
then `uv sync --locked --no-dev --no-install-project` installs the locked
Python dependencies, then `app/`, `scripts/`, `alembic/` and `alembic.ini`
are copied in. The default `CMD` runs uvicorn on Railway's `$PORT` (falls
back to 8000 locally):

```bash
docker build -t magna-ai .

# API — uses the image's default CMD
docker run --rm --env-file .env -p 8000:8000 magna-ai

# Worker — same image, override the start command
docker run --rm --env-file .env magna-ai python scripts/worker.py
```

Migrations are **not** run automatically by the image on startup — run
`alembic upgrade head` against the target database once, separately (e.g. a
one-off `docker run` with the CMD overridden to
`python -m alembic upgrade head`, or manually before the first deploy).

### Deploying (Railway)

`railway.toml` points Railway at this `Dockerfile` and checks
`healthcheckPath = "/healthz"`. Run **two Railway services from the same
repo/image**: the API service keeps the default CMD, the worker service
overrides its start command to `python scripts/worker.py`. Both need the
same `.env` values set as Railway service variables (`PORT` is supplied by
Railway itself, not by `.env`).

## Viz (throwaway 3D graph viewer)

`viz/index.html` is a single static file (`3d-force-graph` from a CDN, no
build step) that calls `GET /v1/graph` with a pasted scope token and renders
the token's collection subtree in 3D. Serve it over real HTTP so CORS
behaves like production, not `file://`:

```bash
cd viz && python3 -m http.server 8091
# open http://localhost:8091, paste API base URL + a scope token, click "Load graph"
```
