# Deployment State — saved session (2026-08-24)

Where we are: MagnaVERSE on Railway, new own Supabase (`zbygskmsbhjqbgnbjcfh`),
GraphRAG AI service landed on web-os. Resume from here after restart.

## Topology (target / current)

| Service | Image | Status |
|---|---|---|
| desktop (allinone: backend+dsh+plugins) | `deploy/allinone/Dockerfile` | ✅ running — needs var swap + redeploy (Layer 1) |
| magna-ai (API) | `ai/Dockerfile`, root `ai/` | ✅ created — verify health (Layer 2) |
| magna-ai-worker | same image, cmd `python scripts/worker.py` | ⚠️ healthcheck failure — fix = clear Healthcheck Path (Option A) or dummy http.server wrapper (Option B) |

One shared DB: Supabase `zbygskmsbhjqbgnbjcfh` — schemas `auth.* app.* rag.* ai.*`.

## Config values (non-secret)

- Supabase URL: `https://zbygskmsbhjqbgnbjcfh.supabase.co`
- Pooler host: `aws-0-ap-southeast-1.pooler.supabase.com` (direct `db.<ref>` is IPv6-only — never use on Railway)
- magna-ai port: 6543 (transaction) · worker port: 5432 (session — SKIP LOCKED needs it)
- DB user on pooler: `postgres.zbygskmsbhjqbgnbjcfh`
- Anon JWT: in Railway desktop vars (also `sb_publishable_*` unused by backend)
- Secrets live ONLY in Railway env vars: `MAGNA_SCOPE_SECRET` == `SCOPE__SECRET` (byte-identical), DB password, OpenAI + OpenRouter keys. NOT in this repo — rotate anything pasted in chat.

## Phase checklist

### Phase 1 — Supabase (done?)
```
□ 10 migrations backend/supabase/migrations/*.sql in filename order (SQL editor)
□ ai/supabase-ai-schema.sql (creates ai.* corpus + stamps alembic 60bce82baec0)
□ verify: select table_schema,count(*) from information_schema.tables
          where table_schema in ('app','rag','ai') group by 1;   → app~12, rag~8, ai=10
□ Exposed schemas += app   (Settings → API/Data API; Cmd+K search "exposed")
□ Auth → Email → Confirm email OFF
```

### Phase 2 — magna-ai (created; re-verify)
```
□ Root Directory: ai · private only · /healthz green
□ copy its private host (e.g. magna-ai.railway.internal)
```

### Phase 3 — worker (IN PROGRESS — blocked on healthcheck fix)
```
□ Clear Healthcheck Path (serves no HTTP) → redeploy
   or Start Command:
   sh -c "python -m http.server 8080 --bind 0.0.0.0 >/dev/null 2>&1 & exec python scripts/worker.py"
   + Healthcheck Path "/" + internal target port 8080
□ success log: "worker started, polling every 2.0s when idle"
□ POSTGRES__PORT=5432 (NOT 6543)
```

### Phase 4 — desktop wiring (NOT DONE)
```
□ SUPABASE_URL=https://zbygskmsbhjqbgnbjcfh.supabase.co
□ SUPABASE_ANON_KEY=<new anon JWT>
□ MAGNA_AI_URL=http://<magna-ai-private-host>:8000
□ keep: MAGNA_SCOPE_SECRET/SESSION_SECRET/SESSION_STORE/HARNESS_URL
□ REDEPLOY (vars don't apply to running deploys)
```

### Phase 5 — verify (NOT DONE)
```
□ curl https://<desktop>/healthz/database → ok:true
□ curl https://<desktop>/ai/health → {"status":"ok"}
□ sign up fresh account → lands on desktop
□ worker logs polling
□ Brain app upload → worker graph_extract→clustering→reporting→done (needs Layer 6!)
```

## Layer 6 — REMAINING CODE WORK (next opencode session)

**Brain app rewire** — plugins/app-brain still points at the OLD Ollama brain
(deploy/brain, singular rag schema, retired). Needed for the loop to work:
- `plugins/app-brain/lib/service.js` → call backend `/ai/*`:
  POST /ai/ingest (multipart + collection_id), POST /ai/query {mode:basic|local|global},
  GET /ai/graph, GET /ai/jobs/{id}, GET /ai/health
- `plugins/app-brain/client/app.js` → Upload surface (folder picker from
  GET <mount>/__os/collections → drop file → 202 doc/job ids → poll job),
  job stage badges, Ask mode picker, Documents list
- Backend routes exist already: backend/app/routers/ai.py (mint-and-forward,
  scope token, RLS-checked folder read). SessionGuard covers /ai/* (only /ai/health public).
- After Brain runs on new service ~1 week → M2: delete deploy/brain + services/brain.

Note: AI panels in docs/sheets/notes/mail + voice app are INDEPENDENT of this
(they use MVDsh agent sessions — already live on the desktop).

## Repo state on magna-team/web-os

- `ab1502b` verify+harden (entity_mentions composite FK; SessionGuard /ai/*)
- `4546f23` ai/supabase-ai-schema.sql (one-paste corpus; validated on pgvector/pg18:
  27 tables, 11 FKs, composite app.collections FKs resolve)
- Plan doc: docs/ai-service-integration-plan.html (M1-M3)
- (this file = resume point)

## Quick troubleshooting map

| Symptom | Fix |
|---|---|
| /ai/health 503 | MAGNA_AI_URL typo / no redeploy |
| /ai/health 502 | magna-ai down → its logs, POSTGRES__* |
| everything 401 | SCOPE__SECRET != MAGNA_SCOPE_SECRET byte-for-byte |
| worker crashloop conn refused | pooler host, not db.<ref> (IPv6) |
| worker SKIP LOCKED errors | port must be 5432 |
| signup ok, sign-in empty | Exposed schemas missing app |
| "confirm email" wall | Auth → Email → Confirm OFF |
| desktop healthcheck dim mismatch | EMBEDDING__DIMENSIONS=1536 |
