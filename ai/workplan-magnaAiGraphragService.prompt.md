# Plan: MagnaVERSE AI service — GraphRAG ingestion + query

A standalone Python FastAPI service at `MAGNA_VERSE/ai/`, backed by Postgres + pgvector, that implements **Microsoft GraphRAG's knowledge model faithfully — by calling GraphRAG's own extraction, clustering and report functions directly, not a re-derived approximation of them** — stored in SQL with a recursive `collections` tree so every read can be narrowed to one folder and its children.

Two services (`IngestionService`, `QueryService`), two endpoints (`POST /v1/ingest`, `POST /v1/query`), plus `GET /v1/graph` for the 3D canvas and `GET /healthz`. **Every endpoint's only input for scope is a signed scope token** — no endpoint accepts a `collection_id` in its body or query string.

## Confirmed decisions

1. **Standalone Postgres** from `ai/docker-compose.yml`, but the schema is deliberately **merge-able into the backend's existing `rag.*`** later — same table and column names wherever they already exist.
2. **Scope arrives only as a signed JWT.** HS256, secret in `.env`, and the decoded payload carries `collection_id`, `access` (`read` | `write` | `both`) and `include_children` (bool). No route takes a raw `collection_id` — a model calling the search tool must not be able to widen its own scope by passing a different argument.
3. **No multi-tenancy work now.** Inside the token's `collection_id`, scope is the recursive `parent_id` walk and nothing else.
4. **GraphRAG's own operation functions, called directly** — `extract_graph`, `cluster_graph`, `summarize_communities` for indexing; `indexer_adapters` + `LocalSearch`/`GlobalSearch` for query — scoped per collection subtree by controlling which rows we hand them. Its CLI, workflow registry, PipelineStorage and parquet layer are never touched; we only ever call the plain-DataFrame functions underneath them.
5. **Real pipeline, not stubs.** Design the endpoint schemas now; the services must actually run — post a file to ingest with a token, post a question to query with a token.
6. **Ingest is multipart**: PDF / MD / DOCX / TXT parsed with **pypdf** (and python-docx), then every extracted page passes a **text-quality gate** — structural checks plus a real Arabic/English lexicon check — and any page that fails it, along with every image input, is routed through a **vision model on OpenRouter as an OCR layer**.
7. **Notebooks: both** — mini GraphRAG from scratch first, then compare against the real `microsoft/graphrag` package outputs.
8. OpenAI API for embeddings, OpenRouter for all LLM work, everything configurable through pydantic-settings + `.env`.

## Research findings that shape the design

### GraphRAG's indexing dataflow (6 phases)

1. **Compose TextUnits** — chunk documents (default 1200 tokens). The provenance anchor for everything downstream.
2. **Document processing** — link documents ↔ text units.
3. **Graph extraction** — LLM extracts `entities(title, type, description)` and `relationships(source, target, description, strength)` per text unit, with a "gleanings" re-ask loop. Subgraphs are merged by `(title, type)` / `(source, target)`, collecting description **arrays**. Then **description summarization**: the LLM collapses each array into a single description. Claims/covariates are optional and off by default.
4. **Graph augmentation** — **hierarchical Leiden** (`graspologic-native>=1.2,<1.3`) over a `networkx` graph → strictly hierarchical `communities` with `level`, `parent`, `children`, `entity_ids`, `relationship_ids`, `text_unit_ids`.
5. **Community summarization** — LLM writes a **community report** per community: `title`, `summary`, `full_content`, `rank`, `rating_explanation`, `findings[{summary, explanation}]`, `full_content_json`.
6. **Text embedding** — embeds text-unit text, entity descriptions, and community report content into the vector store.

### GraphRAG's query modes

- **Basic** — plain vector RAG over text units. The baseline worth keeping for comparison.
- **Local** — embed query → nearest **entity descriptions** → those entities are access points; gather their text units, neighbouring entities, relationships, covariates and community reports → rank + filter into one token budget → answer.
- **Global** — map-reduce over **community reports** at a chosen hierarchy level. Map: rate points per report batch. Reduce: aggregate the top-rated points.
- **DRIFT** — local search seeded with community info plus generated follow-up questions. Deferred.

### Facts verified

- `postgres:18` in the current compose file has **no pgvector**. `pgvector/pgvector:pg18` exists (0.8.6) and is a drop-in replacement.
- pgvector HNSW caps at **2000 dimensions** → `text-embedding-3-large` (3072) is *silently* unindexable. `text-embedding-3-small` is **1536 natively** and stays well under the cap.
- Both v3 models are Matryoshka-trained and accept an explicit `dimensions` parameter, so 1536 is a *choice*, not a default to inherit. Pass it on every call and derive `vector(N)` in the DDL from the same setting — the failure mode otherwise is a column of `vector(1536)` receiving 512-dim rows, which asyncpg reports as a dimension mismatch at insert time, several stages after the decision that caused it.
- Filtered HNSW search **under-returns**; set `hnsw.ef_search=200` and `hnsw.iterative_scan='relaxed_order'` per search transaction.
- A generated `tsv` column must name its config: `to_tsvector('simple'::regconfig, content)` — `'simple'` because the corpus is mixed Arabic/English and stemming under the wrong language is worse than not stemming.
- **GraphRAG's own indexing operations are plain functions over pandas DataFrames, not tied to its CLI/workflow/PipelineStorage layer** — verified against the source. `graphrag.index.operations.extract_graph.extract_graph(text_units: DataFrame, model: LLMCompletion, prompt, entity_types, max_gleanings, ...) -> (entities_df, relationships_df)` needs only a DataFrame of text units and an LLM-completion callable; it already runs the gleanings loop and merges duplicate `(title,type)`/`(source,target)` rows into description **arrays** internally. `graphrag.index.operations.cluster_graph.cluster_graph(edges: DataFrame, max_cluster_size, use_lcc, seed) -> Communities` takes a plain edge-list DataFrame (`source`, `target`, optional `weight`) and calls `graspologic`'s `hierarchical_leiden` directly — a recent GraphRAG change removed networkx from this path entirely, so no graph object is built at all. `graphrag.query.indexer_adapters.read_indexer_entities/_relationships/_reports/_communities` are the same shape: plain-DataFrame adapters that feed straight into `LocalSearch`/`GlobalSearch` context builders — exactly what GraphRAG's own notebooks do after loading parquet into a DataFrame, except our DataFrame comes from a scoped Postgres query instead. None of this touches the parquet/PipelineStorage machinery, so **the plan calls these functions directly** rather than reimplementing extraction, clustering or report prompts by hand.
- **Read file-by-file, none of this actually imports azure/spaCy/NLTK/pyarrow.** `graphs/hierarchical_leiden.py` is `import graspologic_native as gn` and nothing else. `graphs/stable_lcc.py` and `graphs/connected_components.py` are pandas plus a hand-rolled union-find — no networkx anywhere in the clustering path, confirming the earlier claim rather than assuming it. `index/utils/derive_from_rows.py` and `callbacks/workflow_callbacks.py` are stdlib/pandas plus tiny internal typing modules. `query/structured_search/{local_search,global_search}/search.py` import only `graphrag_llm`, prompt-string constants and sibling query modules. **So the service never `pip install graphrag`** — azure-identity/azure-search-documents/azure-storage-blob/spacy/nltk/pyarrow are declared dependencies of the *whole distribution*, not of these specific files, and pip installs are all-or-nothing. Instead these files are **vendored**: GraphRAG is MIT-licensed, so the exact source (`extract_graph`, `cluster_graph`, `summarize_communities`, `indexer_adapters`, the query context builders, and the prompt-template modules they call) is copied into `ai/vendor/graphrag/` at a pinned commit, with the license header each file already carries kept intact. What's still installed from PyPI is `graphrag-llm` (the split-out sub-package providing `LLMCompletion`/`LLMEmbedding`/`Tokenizer`) and `graspologic-native` — both already narrow, single-purpose packages; `graphrag-llm`'s own dependency list is worth a one-time check before trusting it, same discipline as everything else here.
- The trade-off this buys: **zero re-derived extraction/clustering/report logic and prompts**, at the cost of a **frozen snapshot** — an upstream fix doesn't arrive via `pip install --upgrade`; it means re-diffing the vendored files against a newer commit by hand. `ai/vendor/graphrag/SOURCE.md` records the exact commit SHA vendored from, so that diff is a known operation rather than a guess.
- **pypdf extracts no text at all from a scanned PDF** — it returns empty strings rather than an error, so a scan ingests "successfully" with zero chunks. But an empty-page check only catches the easy half; the expensive failures return text that *looks* fine:
  - **`(cid:NNN)` runs** — the font has no `ToUnicode` map, so pypdf emits glyph ids. Non-empty, high character count, completely unreadable.
  - **Private Use Area codepoints** (U+E000–F8FF) from subsetted fonts, and U+FFFD replacement runs from a bad encoding guess.
  - **Arabic stored as presentation forms in visual order** (U+FB50–FDFF / U+FE70–FEFF). This is the one that matters here: pypdf returns shaped, *reversed* letters that pass every structural test and get silently indexed backwards. Nothing downstream ever complains — search simply never matches.
  - **Ligature/kerning extraction with no spaces** — `Q3revenuewasup8%`. Character count is healthy; average word length explodes.
- `MAGNA_VERSE/ai/utils/` (dropped in from another project, so its `src.*` imports won't resolve) already contains the structural half of the answer. `file_parsing.py:parse_native_pdf` scores each page on `n_chars >= 50`, `alpha_digit_ratio >= 0.5` and `2 <= avg_word_len <= 10`, with a `max_bad_pages` tolerance. `lang_detection.py:classify_language` / `is_arabic_char` decides script from codepoints alone — which is what you want on possibly-garbage text, since `langdetect` throws on it. `text_processing.py:clean_messy_text` and `clean_ocr_text` are the normalisers. Lift these; don't re-derive them.
- **`wordfreq` covers Arabic and English in one dependency** (`zipf_frequency(token, "ar"|"en") > 0` → the token is a real word). `pyspellchecker` is the obvious "spell check" reach but ships no Arabic dictionary, and an edit-distance corrector is far slower than a frequency lookup for a signal that only needs to be a ratio.
- **There is no "Gemini 3.7 Flash"** in Google's lineup (2.0 Flash, 2.5 Flash, and Gemini 3 exist; 3.7 is Claude's numbering). The vision model is therefore an env value (`OPENROUTER__VISION_MODEL`) with a placeholder default, not a hardcoded string — pick the exact OpenRouter slug when you set the key.

### Existing backend (already built — do not rebuild)

- `MAGNA_VERSE/backend/app/scope.py` mints/verifies **HS256** scope tokens: `{iss:"magna-os", aud:"magna-knowledge-service", sub, tid, scope:{collection_roots[], include_children, mode}, jti, iat, exp}` (300s TTL), secret `MAGNA_SCOPE_SECRET`, minted at `POST /desktop/__os/scope-token`.
- `app.collections(id, workspace_id, parent_id, name, ...)` — recursive folder tree, composite FK `(parent_id, workspace_id)`, `unique nulls not distinct (workspace_id, parent_id, name)`.
- `rag.documents`, `rag.chunks(ord, content, heading_path text[], page_from, page_to, token_count, embedding vector(1536), embedding_model, embedding_dims, tsv)`, `rag.entities(kind, label, canonical)`, `rag.entity_mentions(..., community_id)`, `rag.doc_links(src_id, dst_id, kind, weight)`, `rag.jobs(stage, attempts, ...)`.
- The backend has **no MinIO/S3 code yet** — bytes were planned for the Supabase storage layer.
- `docs/knowledge-contract.md` is the authoritative contract document for this service.
- dsh tool registration: `ctx.tools.register(defineTool({name, description, parameters, output:{schema, render}, execute}))`; **session-scoped** via `agent.ctx.tools.register`, which shadows global tools — that is where `knowledge_search` belongs later.

## Phase 0 — Infrastructure and schema

1. **Fix `ai/docker-compose.yml`**: `postgres:18` → `pgvector/pgvector:pg18`; keep the `POSTGRES_*` env contract. Schema now comes from Alembic (see below), not an initdb mount — the compose file only needs a one-line init script running `CREATE EXTENSION IF NOT EXISTS vector;`, the one statement that has to exist before any migration can reference the `vector` type. Keep minio and redis (redis unused for now — the queue is `FOR UPDATE SKIP LOCKED`). Add a shared network so the service container can reach `minio:9000` later.
2. **`ai/app/models.py`** — SQLAlchemy 2.0 declarative ORM models for every table below, the single source of truth for the schema. Vector columns use `pgvector.sqlalchemy.Vector(settings.embedding.dimensions)` — one Python value feeds both the model and the migration, replacing the templated `.sql` file a raw-SQL schema would have needed to keep the dimension in step. `entities`/`collections`' `unique nulls not distinct (...)` constraints use `UniqueConstraint(..., postgresql_nulls_not_distinct=True)` — **requires SQLAlchemy >=2.0.31**, pin accordingly and verify on install. `chunks.tsv` is `Column(TSVECTOR, Computed("to_tsvector('simple', content)", persisted=True))`. HNSW indexes are declared as `Index(..., postgresql_using="hnsw", postgresql_ops={"embedding": "vector_cosine_ops"})`.
3. **`ai/alembic/`** — async-engine Alembic setup (`env.py` using the `run_sync` pattern SQLAlchemy's own docs show for async migrations), with `versions/0001_initial.py` as the first migration. **Autogenerate does not reliably diff `Vector` columns, `Computed` columns, `NULLS NOT DISTINCT`, or HNSW index options** — the first migration is generated then hand-reviewed against `models.py`, not trusted blindly; ordinary columns (uuid, text, jsonb, timestamptz, `int[]`) autogenerate correctly and don't need the same scrutiny. `alembic upgrade head` is what actually creates the schema now — there is no initdb mount doing it.
4. **`ai/scripts/seed.py`** — a couple of root collections and one child, inserted through the same ORM models after migrating, so the tree can be exercised immediately.
5. **`ai/pyproject.toml`** (uv, hatchling, python >=3.11) — fastapi, uvicorn, `sqlalchemy>=2.0.31,<3` (the floor is specifically for `postgresql_nulls_not_distinct` support, not arbitrary), `alembic>=1.13`, asyncpg (SQLAlchemy's async driver, not used directly), pgvector, pydantic, pydantic-settings, pyjwt, httpx, openai, tiktoken, **`graphrag-llm`** (GraphRAG's split-out LLM protocol/tokenizer package — confirm its own dependency list is light before pinning it), `graspologic-native>=1.2,<1.3`, python-multipart, pypdf, pypdfium2, python-docx, filetype, **wordfreq**, json-repair, tenacity. `networkx` is dropped — the vendored `cluster_graph` doesn't need it. `graphrag` itself is **never `pip install`-ed** — see `ai/vendor/graphrag/` below. `ai/utils/` is rewritten into `ai/app/` rather than imported — it carries `src.*`, `opik`, `langchain`, `cv2` and `moviepy` imports this service has no use for.
5b. **`ai/vendor/graphrag/`** — the MIT-licensed source files this service actually runs, copied at a pinned commit rather than pip-installed: `index/operations/extract_graph/*`, `index/operations/cluster_graph.py`, `index/operations/summarize_communities/*`, `graphs/{hierarchical_leiden,stable_lcc,connected_components}.py`, `callbacks/workflow_callbacks.py`, `index/utils/derive_from_rows.py`, `query/indexer_adapters.py`, `query/context_builder/*`, `query/structured_search/{base,local_search,global_search}/*`, `data_model/*`, `prompts/query/*`. Verified file-by-file that none of these import azure/spaCy/NLTK/pyarrow — those are declared dependencies of the full `graphrag` distribution, not of these files, and pip has no "install only what's imported" mode. A `SOURCE.md` records the exact commit SHA, so pulling in an upstream fix later is a known diff, not a guess.
6. **`ai/app/config.py`** — `Settings(BaseSettings)`, `env_file=".env"`, nested via `env_nested_delimiter="__"`. Sections: `postgres`, `scope`, `embedding`, `minio`, `openai`, `openrouter`, `chunking`, `graph`, `search`, `service`. `get_settings()` cached with `lru_cache`. `embedding.model="text-embedding-3-small"` and `embedding.dimensions=1536` are the single source of truth for both the API call and the DDL; `embedding.dimensions` is validated `<= 2000` so an unindexable value is rejected at import, not discovered when search gets slow. `graph` holds exactly the parameters GraphRAG's own functions take directly — `max_gleanings`, `entity_types`, `max_cluster_size`, `use_lcc`, `seed`, `community_level` — so tuning the pipeline is an env change, not a code change.
7. **`ai/.env.example`** — every key with a safe default and a one-line comment, including `SCOPE__SECRET`, `SCOPE__ALGORITHM=HS256`, `SCOPE__AUDIENCE`, `SCOPE__LEEWAY_SECONDS`, `EMBEDDING__MODEL`, `EMBEDDING__DIMENSIONS`, `OPENROUTER__VISION_MODEL`.
8. **`ai/app/db.py`** — SQLAlchemy `create_async_engine` (asyncpg driver, pool max 10) + `async_sessionmaker`, and a `search_tx()` async context manager that opens a session and issues `SET LOCAL hnsw.ef_search` / `hnsw.iterative_scan` via `session.execute(text(...))` before the caller's query runs. On startup, compare the live `atttypmod` of every `vector` column (an `information_schema`/`pg_attribute` query) against `settings.embedding.dimensions` and refuse to boot on a mismatch — a config change after the volume exists is otherwise silent until the first insert. Query results that feed GraphRAG's vendored functions still come out as plain rows (`.mappings().all()`) and get wrapped in `pd.DataFrame(...)` exactly as before — the ORM changes how the schema is declared and migrated, not the DataFrame hand-off to `extract_graph`/`cluster_graph`/`indexer_adapters`.
9. **`ai/app/scope.py`** — the trust boundary, built first rather than stubbed. `ScopeContext = verify(bearer)` as a FastAPI dependency: decode HS256 against `SCOPE__SECRET`, check `exp`/`aud`, then expose `collection_id`, `access`, `include_children`. `require_read()` / `require_write()` wrap it. `resolve_scope(ctx)` runs the recursive CTE and returns the id list — **empty list is a hard 403, never an unfiltered query**.

### Schema — GraphRAG knowledge model, folder-scoped, `rag.*`-compatible

Every table carries `workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000'` so the merge into `rag.*` is a data migration rather than a schema rewrite. Nothing reads it yet.

**Embedding dimension is stated, not inherited.** `text-embedding-3-small` at **1536 dimensions**, passed explicitly as `dimensions=1536` on every OpenAI call and read from the same `settings.embedding.dimensions` value that parameterises every `Vector(...)` column in `models.py` — no separate templated `.sql` file to keep in step, since it's one Python import now. That said, the migration itself still bakes a concrete `vector(1536)` at the moment it's generated: changing the setting later is a new Alembic migration (`ALTER COLUMN ... TYPE vector(N)`), not a live config flip, for exactly the reason a hand-written `.sql` change would have been. Three columns carry one: `chunks.embedding`, `entities.description_embedding`, `community_reports.content_embedding` — all the same model and the same width, because one HNSW index spanning two models returns neighbours that mean nothing.

| Table | Purpose | Notes |
|---|---|---|
| `collections` | folder tree | `id, workspace_id, parent_id, name`; self-FK; `unique nulls not distinct (workspace_id, parent_id, name)`; matches `app.collections` |
| `documents` | one per ingested file | `+ source_name`, `+ ocr_pages` on top of `rag.documents`' columns; `unique (workspace_id, sha256)` |
| `chunks` | GraphRAG **TextUnit** | exactly `rag.chunks` + `n_tokens`, `entity_ids uuid[]`, `relationship_ids uuid[]` |
| `entities` | GraphRAG **Entity** | `kind`(=type), `label`, `canonical`, `description`, `description_embedding vector(1536)`, `frequency`, `degree`; `unique (workspace_id, kind, canonical)` — an entity is global, its *mentions* are scoped |
| `entity_mentions` | entity ↔ chunk ↔ document | `rag.entity_mentions` as-is: `+ collection_id, span_start, span_end, community_id` |
| `relationships` | GraphRAG **Relationship** (edge list) | `source_id, target_id, description, weight, combined_degree, chunk_ids uuid[], collection_ids uuid[]` — **new**, additive to `rag.*` |
| `communities` | Leiden output | `community int, parent int, children int[], level int, title, entity_ids[], relationship_ids[], chunk_ids[], size, root_collection_id, period` |
| `community_reports` | LLM reports | `community, level, title, summary, full_content, rank, rating_explanation, findings jsonb, full_content_json jsonb, content_embedding vector(1536), root_collection_id` |
| `doc_links` | shared-entity doc graph | `rag.doc_links` as-is; derived, powers "Related docs (3)" |
| `jobs` | queue | `rag.jobs` stages + `graph_extract`, `summarizing`, `clustering`, `reporting` |

**Scope resolution** — one recursive CTE, used by every read:

```sql
WITH RECURSIVE tree AS (
  SELECT id FROM collections WHERE id = ANY($1::uuid[])
  UNION ALL
  SELECT c.id FROM collections c JOIN tree t ON c.parent_id = t.id
)
```

`include_children=false` collapses it to the roots. Empty scope → **zero rows, never all rows**.

**The one genuinely new design point: how communities interact with folders.** Leiden partitions a whole graph; a subtree filter does not align with a partition. Resolution: entities are global rows, but `entity_mentions` and `relationships.collection_ids` carry scope, so the *graph* filters cleanly. Communities are computed per **root collection** (`communities.root_collection_id`) — ingesting into any descendant marks that root's community set stale and schedules a rebuild. Global search then only reads reports whose `root_collection_id` is the requested root.

## Phase 1 — Ingestion service *(depends on 0)*

`ai/app/services/ingestion/` — each stage a pure function, each committing independently, so a rate-limit failure at embedding never re-runs parsing.

10. `upload.py` — multipart intake: spool `UploadFile` to a temp path, sniff the real mime from magic bytes rather than trusting the declared one, enforce `MAX_UPLOAD_MB` and `MAX_PDF_PAGES` (the `is_valid_pdf` ≤200-page guard from `utils/file_validation.py`), compute sha256. No MinIO round-trip — the bytes arrive on the request.
11. `parse.py` — dispatch on the sniffed type: **pypdf** for PDF (page index → `page_from/to`), **python-docx** for `.docx`, plain read for `.md`/`.txt` (ATX heading levels → `heading_path`). Output is uniformly `[(page, heading_path, text)]`. Normalise through a port of `clean_messy_text` first — but keep the raw text too, because the gate below has to judge what pypdf actually produced, not what cleaning rescued.
12. `text_quality.py` — **the gate that decides pypdf vs OCR, per page.** Returns `PageQuality(valid, score, reason, script)` so a rejection is always explainable in the logs rather than a silent reroute. Three tiers, cheapest first:

    - **Structural** (lifted from `parse_native_pdf`): `n_chars >= OCR__MIN_CHARS_PER_PAGE`, `alpha_digit_ratio >= 0.5`, `2 <= avg_word_len <= 10`. Kills empty pages and no-space ligature extraction.
    - **Fingerprints**: reject on `(cid:\d+)` runs, Private Use Area codepoints, or a U+FFFD ratio above a threshold. These are cheap regexes and catch the "looks like text, is glyph ids" case that every ratio test passes.
    - **Lexicon** — the actual spelling check. Classify script per page by codepoint (`is_arabic_char` counts, not `langdetect`, which raises on garbage). Then `known_word_ratio = |{t : wordfreq.zipf_frequency(t, lang) > 0}| / |tokens|`, rejecting below `OCR__MIN_KNOWN_WORD_RATIO` (0.6). Arabic is NFKC-normalised and stripped of tashkeel with `أإآ→ا`, `ى→ي`, `ة→ه` **before** lookup — without that fold, perfectly good Arabic misses the frequency list and every page gets needlessly OCR'd.
    - **Visual-order check**, Arabic only: if the page held presentation forms, score the token list forward and reversed. Reversed scoring materially higher means pypdf gave back mirrored text → send it to OCR rather than index it backwards.

13. `ocr.py` — the fallback path, driven by the gate rather than by mime type. Images (`png/jpg/webp/tiff`) always come here; PDF pages come here individually when `text_quality` rejects them, so a mixed native/scanned PDF costs only the pages that need it. Pages are rendered with `pypdfium2` and sent to `OPENROUTER__VISION_MODEL` as base64 image parts, concurrency-capped, asking for markdown out; the reply is normalised through a port of `clean_ocr_text`. OCR output is re-run through the same gate — a vision model that returns an apology instead of a transcript should fail the page, not populate it.
14. `chunk.py` — tiktoken, `chunk_size=1200`, `overlap=100` (GraphRAG defaults, configurable), heading- and page-aware so every chunk keeps `heading_path` and `page_from/to`. GraphRAG has its own chunking operation too, but it produces plain token windows with no page or heading provenance — citations need `page_from/to` and `heading_path`, so this one piece stays ours; every other indexing and query operation below is GraphRAG's own, unmodified.
15. `embed.py` — OpenAI `text-embedding-3-small` with `dimensions=1536` passed **explicitly on every call** rather than relying on the model default, batched, `tenacity` backoff. Writes `embedding_model` and `embedding_dims` on every row, and asserts `len(vector) == settings.embedding.dimensions` before the insert so a provider-side default change fails loudly here instead of as a Postgres type error three frames down.
16. `POST /v1/ingest` — `multipart/form-data`, `Authorization: Bearer <scope token>`, **requires `access` in (`write`, `both`)** and rejects on mode *before* touching the folder, so a read token can never double as an upload token. Runs stages 10–15 synchronously, then enqueues the graph build. `wait=graph` runs Phase 2 inline for testing. Idempotent by `(collection_id, sha256)`.

**This is the first callable milestone**: post a PDF with a write token, get chunks in Postgres, and `POST /v1/query` with `mode:"basic"` answers over them.

## Phase 2 — Graph build *(depends on 1)*

17. `extract.py` — calls **GraphRAG's own** `graphrag.index.operations.extract_graph.extract_graph(text_units, model, prompt, entity_types, max_gleanings, ...)` directly against the chunks just written, scoped to the document's `collection_id`; the function already runs the gleanings loop and merges duplicate `(title,type)`/`(source,target)` rows into description **arrays** internally — nothing here reimplements that. `model` is `ai/app/llm.py`'s `OpenRouterCompletion`, a thin adapter satisfying `graphrag_llm.completion.LLMCompletion` by wrapping an OpenRouter chat-completions call; `prompt` is GraphRAG's own `extract_graph` prompt template, used verbatim so the extraction is faithful to the reference implementation rather than a re-derived approximation of it. The same file also defines `OpenAIEmbedding`, satisfying `graphrag_llm.embedding.LLMEmbedding`, reused by every embedding step below and by the query side.
18. `summarize.py` — collapses each entity/relationship's description array into one description via **GraphRAG's own** `summarize_descriptions` operation (same `OpenRouterCompletion` adapter), then embeds the collapsed descriptions with `embed.py`.
19. `cluster.py` — assembles a plain `edges` DataFrame (`source`, `target`, `weight`) from `relationships` filtered to the root collection's subtree, and calls **GraphRAG's own** `graphrag.index.operations.cluster_graph.cluster_graph(edges, max_cluster_size, use_lcc, seed)` directly — no networkx object is built; the function calls `graspologic`'s `hierarchical_leiden` on the edge list itself, handling the largest-connected-component step and the community-hierarchy synthesis exactly as the reference implementation does. Writes `communities` rows at every level; backfills `entity_mentions.community_id`.
20. `report.py` — **GraphRAG's own** `summarize_communities` operation, per community (bottom-up, child reports feed parent context), same `OpenRouterCompletion` adapter and GraphRAG's own report prompt and JSON schema, then embeds `full_content`.
21. `worker.py` — `SELECT ... FOR UPDATE SKIP LOCKED` drain loop over `jobs`, per-stage commit, attempt cap. Runs as a second process (`uv run magna-ai-worker`) or in-process behind a flag. The job row carries its own `collection_id`, because by the time it runs the uploader's 5-minute token is long expired and minting a replacement on their behalf would be forging one.
22. Derive `doc_links` from shared entities (`weight` = shared-entity count).

## Phase 3 — Query service *(depends on 2)*

`ai/app/services/retrieval/`

23. `basic.py` — pgvector cosine + Postgres full-text over scoped chunks, fused with **RRF** (no score-normalisation weight to tune). Returns chunks with per-signal scores. Deliberately ours — it's the simplest mode and doesn't need GraphRAG's context-builder machinery.
24. `local.py` — assembles our scoped Postgres rows into plain DataFrames and feeds them through **GraphRAG's own** `graphrag.query.indexer_adapters.read_indexer_entities/_relationships/_reports/_communities` (the same plain-DataFrame adapters GraphRAG's own notebooks use over its parquet output — nothing here requires parquet or PipelineStorage), then drives `graphrag.query.structured_search.local_search.LocalSearch` with its `LocalSearchMixedContext` builder and `ai/app/llm.py`'s `OpenRouterCompletion` / `OpenAIEmbedding` adapters. The entity-anchored ranking, token-budget trimming and citation assembly are GraphRAG's own, not re-derived; the only thing this file owns is the Postgres query that produces the scoped DataFrames.
25. `global_.py` — same adapter pattern, driving `graphrag.query.structured_search.global_search.GlobalSearch` over the `community_reports` DataFrame scoped to `root_collection_id` and `community_level`; the map/reduce, batching and point-rating logic is GraphRAG's own.
26. `context.py` — the one piece of retrieval logic that's genuinely ours: the shared Postgres → DataFrame adapters used by `local.py`/`global_.py`/`basic.py`, plus the citation/`heading_path`/`page` enrichment GraphRAG's generic context builders don't carry — they know about `TextUnit`/`Entity`, not about our `page_from` or `heading_path` columns.
27. `POST /v1/query` — body is `{query, mode, top_k, ...}` and **nothing else**; the folder comes from the token. Requires `access` in (`read`, `both`). `answer` is optional — the dsh tool will usually want `results` only and let the chat model do the writing.

## Phase 4 — Graph plane for the 3D canvas *(parallel with 3)*

28. `GET /v1/graph` — **token only**, no query parameters for scope; the graph returned is the token's `collection_id` plus its descendants when `include_children` is true. Optional presentation-only `level` and `limit`. → `{nodes:[{id, type:"document"|"entity"|"community", label, level, community, degree, size}], edges:[{source, target, type:"mentions"|"related"|"in_community", weight}]}` — shaped for `3d-force-graph` / `react-force-graph-3d` directly.
29. `ai/viz/index.html` — a single-file `3d-force-graph` page that takes a pasted token and calls `/v1/graph`, coloured by community, sized by degree. Throwaway, but it immediately proves the graph is real.

## Phase 5 — Notebooks *(can start any time after Phase 0)*

30. `ai/notebooks/01_graphrag_from_scratch.ipynb` — builds a mini GraphRAG on a ~10-page corpus, one cell per concept, every intermediate rendered as a DataFrame: load → chunk (see the overlap) → extract entities/relationships (see the raw LLM output and the merge) → summarize descriptions → networkx graph (draw it) → hierarchical Leiden (show levels 0/1/2) → community reports (read one) → embed → **basic vs local vs global** on the same question, side by side, with the assembled context printed so the difference is visible rather than asserted. A first cell mints a local scope token so the notebook drives the real endpoints, not a parallel code path.
31. `ai/notebooks/02_compare_with_real_graphrag.ipynb` — separate venv, `pip install graphrag`, `graphrag init` + `graphrag index` on the same corpus, load the parquet outputs (`entities`, `relationships`, `communities`, `community_reports`, `text_units`), and diff them against ours: entity counts, community levels, report structure. Documents exactly where we deviate and why.
32. `ai/notebooks/03_text_quality_tuning.ipynb` — the gate's thresholds are the one thing here that is guesswork. Run `text_quality` over the fixture corpus, plot `known_word_ratio` and `avg_word_len` for known-good against known-bad pages, and pick `OCR__MIN_KNOWN_WORD_RATIO` off the actual separation rather than off a number in this plan.

## Phase 6 — Deferred (explicitly out of scope now)

- **Token minting** — this service only ever *verifies*. The backend already mints at `POST /desktop/__os/scope-token`; a `scripts/mint_token.py` dev helper covers testing until the two are wired together.
- dsh session-scoped `knowledge_search` tool plus the folder picker in `app-assistant`.
- The backend MinIO upload path (the backend currently has no S3 code); this service takes bytes on the request instead.
- DRIFT search, reranking, claims/covariates, incremental community update.

## API contract

### The scope token — the only scope input anywhere

HS256, signed with `SCOPE__SECRET` from `.env`, sent as `Authorization: Bearer <token>`:

```json
{
  "collection_id": "uuid",
  "access": "read" | "write" | "both",
  "include_children": true,
  "sub": "user_9f2a",
  "aud": "magna-knowledge-service",
  "iat": 1755680000,
  "exp": 1755680300
}
```

`access` is checked **before** the collection is looked up, so a read token bounces off ingest on the mode alone. `include_children=false` collapses the recursive walk to the single id.

> The backend's existing minter emits `scope:{collection_roots:[…], include_children, mode:"read"|"read_write"}` — nested, plural, and `mode` rather than `access`. `scope.py` normalises both shapes into one `ScopeContext` so neither side has to change first.

```http
POST /v1/ingest
Authorization: Bearer <scope token, access: write|both>
Content-Type: multipart/form-data

file=@Q3-Financial-Report.pdf          # pdf | md | txt | docx | png/jpg/webp
title=Q3 Financial Report              # optional, defaults to the filename
wait=chunks                            # chunks (default) | graph
metadata={"source":"finance-drive"}    # optional JSON
→ 202 { "document_id", "job_id", "status": "queued"|"ready",
        "deduped": false, "chunks": 42,
        "pages": 12, "ocr_pages": 3,
        "quality": { "rejected": [{ "page": 4, "reason": "low_known_word_ratio",
                                    "score": 0.21, "script": "ar" }] } }
```

```http
POST /v1/query
Authorization: Bearer <scope token, access: read|both>

{ "query": "what was Q3 revenue?",
  "mode": "basic" | "local" | "global",      // default "local"
  "top_k": 20,
  "community_level": 2,
  "answer": false }                          // true → service also composes the answer
→ 200 { "mode", "scope": { "collection_id", "include_children", "resolved": 4 },
        "results": [{ "chunk_id", "document_id", "title", "page", "text",
                      "score", "scores": {"vector":…, "fts":…, "graph":…},
                      "heading_path": [], "expanded_from": "entity:uuid" }],
        "entities": [{ "id","label","kind","description","score" }],
        "communities": [{ "community","level","title","summary","rank" }],
        "answer": null,
        "context_tokens": 3820 }
```

```http
GET /v1/graph          Authorization: Bearer <scope token>   # no scope params
GET /v1/jobs/{job_id}  Authorization: Bearer <scope token>
GET /healthz                                                 # unauthenticated
```

## Contract invariants

1. **Scope comes from the token or it does not come at all.** No `collection_id` in any body, query string or form field. A missing, expired, wrong-audience or badly-signed token is a 401 before any database work.
2. `access` is checked before the collection lookup — the mode test must never be reachable only *after* a folder test.
3. An empty resolved scope → **403**, never an unfiltered query. Default-deny is a one-line difference that decides whether a bug is a nuisance or a breach.
4. Ingest is idempotent by content hash — re-uploading the same bytes re-parents, never re-embeds.
5. Never `SELECT embedding` in a response (`vector` is EXTERNAL storage, so it is a TOAST fetch per row for data the client cannot use).
6. One embedding model per table — `embedding_model`/`embedding_dims` are provenance, not a runtime switch.
7. The token never reaches the browser or the model — it lives in the plugin's server-side, session-scoped tool closure. A token the model can read is a token the model can leak.

## Relevant files

- `MAGNA_VERSE/ai/docker-compose.yml` — swap `postgres:18` for `pgvector/pgvector:pg18`, add a shared network; schema no longer comes from an initdb mount
- `MAGNA_VERSE/ai/app/models.py` — the table list above as SQLAlchemy models; the `collection_id` + `parent_id` recursion is the whole scoping mechanism
- `MAGNA_VERSE/ai/alembic/versions/0001_initial.py` — the hand-reviewed first migration; the one file where autogenerate's output can't be trusted without a manual read
- `MAGNA_VERSE/ai/app/config.py` — pydantic-settings; the only place a key, secret or model name appears
- `MAGNA_VERSE/ai/app/scope.py` — decode, `access` gate, recursive expansion. The default-deny path must be unit-tested, not assumed — this file is the entire trust boundary
- `MAGNA_VERSE/ai/app/llm.py` — `OpenRouterCompletion` / `OpenAIEmbedding`, the adapters satisfying `graphrag_llm`'s `LLMCompletion`/`LLMEmbedding` protocols. Every GraphRAG-internal model call, indexing or query, passes through these two classes
- `MAGNA_VERSE/ai/app/services/ingestion/text_quality.py` — the pypdf-vs-OCR decision. Every threshold in one module, every rejection carrying a `reason`
- `MAGNA_VERSE/ai/app/services/ingestion/ocr.py` — the per-page fallback the gate routes into
- `MAGNA_VERSE/ai/utils/` — reference only, not imported: `file_parsing.py:parse_native_pdf` (structural scoring), `lang_detection.py` (codepoint script classification), `text_processing.py` (`clean_messy_text`, `clean_ocr_text`), `file_validation.py` (page cap)
- `MAGNA_VERSE/ai/app/services/ingestion/cluster.py` — the one place `root_collection_id` decides what a community means
- `MAGNA_VERSE/ai/app/services/retrieval/local.py` — the GraphRAG local-search context builder
- `MAGNA_VERSE/backend/app/scope.py` — the minter whose claim shape `scope.py` normalises
- `MAGNA_VERSE/backend/supabase/migrations/20260820100500_rag.sql` — the DDL our schema must stay column-compatible with
- `MAGNA_VERSE/docs/knowledge-contract.md` — the authoritative contract; keep it in sync

## Verification

1. `docker compose up -d`, then `alembic upgrade head`; `psql -c "\dx"` shows `vector` and `\dt` shows all ten tables. `\d chunks` shows `embedding | vector(1536)` — the dimension is visible in the schema, not inferred.
2. **Dimension agreement** — set `EMBEDDING__DIMENSIONS=512` against a 1536-wide database and the service must refuse to start, naming the mismatched column. Then embed one chunk and assert `embedding_dims = 1536` on the row and `vector_dims(embedding) = 1536` in SQL.
3. **Token tests** — no header → 401; token signed with a different secret → 401; expired token → 401; `access:"read"` against `/v1/ingest` → 403 *and no row written*; `access:"write"` against `/v1/query` → 403.
4. **Scope test** — create `A` with child `A1`, ingest one document into each; a token for `A` with `include_children:false` returns only A's chunks, `true` returns both, and a token for an unrelated collection returns **zero** rows rather than everything.
5. Post the same PDF twice → `deduped:true`, no new chunks, no new embedding spend.
6. **Quality gate** — build the fixture set first, then assert per page: a native PDF → `ocr_pages: 0`; a scanned PDF → `ocr_pages == pages`, non-empty chunks; a mixed PDF → only the scanned pages OCR'd; a `.png` → chunks at all; a **CID-broken PDF** (non-empty text, no `ToUnicode`) → rejected with `reason:"cid_glyphs"` rather than indexed; an **Arabic visual-order PDF** → rejected with `reason:"reversed_text"` rather than indexed backwards. Then the inverse, which is the test that actually matters for cost: **clean Arabic prose with tashkeel must pass**, `ocr_pages: 0` — if the diacritic fold is wrong, every good Arabic page silently becomes a vision call.
7. `text_quality` unit tests over string literals, no PDFs: known-good English, known-good Arabic, `(cid:12)(cid:45)` runs, PUA characters, `Q3revenuewasup8%`, and a reversed Arabic sentence.
8. `POST /v1/query` `mode:"basic"` returns hits with correct `page` and `heading_path`.
9. After the graph build: `entities`, `relationships`, `communities` (multiple `level`s) and `community_reports` are all non-empty; `mode:"local"` cites an entity in `expanded_from`, and `mode:"global"` answers a "what are the main themes" question that `basic` demonstrably fails.
10. `EXPLAIN ANALYZE` on the query SQL shows the recursive CTE as an index scan and the HNSW index actually used — not a sequential scan with a post-filter.
11. Kill the worker mid-`graph_extract`; restart must resume at `graph_extract`, not at parsing.
12. `ai/viz/index.html` renders the graph in 3D with communities visibly clustered.
13. Notebook 02's parquet entity/community counts are within a sane band of ours on the same corpus; any large divergence is explained in a markdown cell.
14. **Import smoke test** — `python -c "import app.services.ingestion.extract, app.services.retrieval.local; import sys; assert not ({'spacy','nltk','azure.identity','pyarrow'} & sys.modules.keys())"` (or equivalent) must pass — belt-and-suspenders confirmation that the vendored files really do stay light, on top of never `pip install graphrag` in the first place.
15. `ai/vendor/graphrag/SOURCE.md` names an exact commit SHA, and every vendored file still carries GraphRAG's original MIT license header unmodified.

## Decisions

- **GraphRAG's own operation functions are vendored and called directly, not reimplemented, and never `pip install graphrag`** — `extract_graph`, `cluster_graph`, `summarize_communities` for indexing; `indexer_adapters` + `LocalSearch`/`GlobalSearch` for query. Each of these is a plain function over pandas DataFrames and an LLM-completion callable, verified file-by-file to import nothing beyond pandas, `graspologic_native`, `graphrag_llm`, and each other — none of them require the CLI, workflow registry, PipelineStorage, parquet layer, or the azure-*/spaCy/NLTK dependencies those other parts of the distribution declare. Folder/subfolder scoping is achieved by controlling *which rows* go into the DataFrame we hand these functions — one call per root-collection subtree — rather than by fighting GraphRAG's own corpus-wide, one-project-one-index model.
- **Vendoring over `pip install`** because the two costs don't separate otherwise: `pip install graphrag` installs its full declared dependency list (`pandas`, `numpy`, `pyarrow`, `spacy`, `nltk`, `azure-*`) regardless of which submodule is imported — pip has no partial-install mode. Copying the MIT-licensed files we actually run, at a pinned commit, gets the exact reference algorithm and prompts with none of that on disk, at the cost of a frozen snapshot: an upstream fix arrives by re-diffing against a newer commit, not `pip install --upgrade`.
- **The token is the only scope input**, so the search tool physically cannot see a folder it was not handed — rather than trusting an argument the model supplies.
- `scope.py` is built in Phase 0 rather than stubbed: a permissive stub that is "switched on later" is exactly the kind of thing that ships.
- **pypdf over Docling.** Native-text PDFs, DOCX and Markdown cover the corpus, and the OCR gap is filled by a vision model instead of a 1GB local model download.
- **OCR is chosen by a quality gate, not by mime type or an empty-page check.** The failure that costs you is the page that extracts *something* — CID glyph ids, reversed Arabic — because it indexes cleanly and then never matches a query. A page-count heuristic cannot see it; a lexicon ratio can.
- **`wordfreq` rather than `pyspellchecker`**: one dependency covers Arabic and English, and a frequency lookup gives a graded ratio where an edit-distance corrector gives a slow binary.
- `utils/` is **ported, not imported** — its `opik`, `langchain`, `cv2` and `moviepy` imports belong to a different project. The heuristics are the asset; the file is not.
- Entities are **global rows**; scope lives on mentions and relationships. An entity appearing in two folders is one node with two scoped mention sets.
- Communities are computed **per root collection**, because a Leiden partition of a whole graph does not survive an arbitrary subtree filter.
- `workspace_id` columns exist with a single default value and are read by nothing — the cheap half of the `rag.*` merge, taken now.
- `text-embedding-3-small` at **1536 dimensions, stated explicitly in three places that must agree**: `EMBEDDING__DIMENSIONS` in config, the `dimensions=` argument on every OpenAI call, and `vector(1536)` in the DDL. 1536 is under pgvector's 2000-dim HNSW cap, so no `halfvec` and no unindexable column.
- Redis and MinIO stay in compose but are unused by this service; the queue is `FOR UPDATE SKIP LOCKED` and documents arrive as multipart bytes.
- **SQLAlchemy + Alembic over raw `.sql` files**, because raw-SQL-via-initdb has no migration story at all — once the data volume exists, nothing in `docker-entrypoint-initdb.d` runs again, so a schema change would otherwise mean hand-running SQL against a live database or wiping the volume. The trade is real, not free: Alembic's autogenerate does not reliably diff `Vector` columns, `Computed` columns, `NULLS NOT DISTINCT`, or HNSW index options, so the first migration is reviewed by hand rather than trusted. GraphRAG's vendored functions still only ever see plain DataFrames built from query rows — the ORM changes how the schema is declared and migrated, nothing about the data hand-off to `extract_graph`/`cluster_graph`/`indexer_adapters`.

## Further considerations

1. **The vision model slug.** "Gemini 3.7 Flash" does not exist — Google ships 2.0 Flash, 2.5 Flash and Gemini 3; 3.7 is Claude's version numbering. I'd default `OPENROUTER__VISION_MODEL` to `google/gemini-2.5-flash` and let you override it in `.env` in one line. Option A: default to 2.5 Flash. Option B: leave it unset and fail loudly at startup so the choice is deliberate. Option C: pin whichever slug you confirm on OpenRouter's model list.
2. **The gate's failure directions are not symmetric.** A false negative (good page → OCR) costs a vision call. A false positive (garbage page → indexed) is permanent and invisible — it pollutes the graph, and nobody finds out because search just quietly returns nothing. I'd tune the threshold to be slightly OCR-happy and log every rejection with its `reason` and `score`, so the tuning is evidence rather than instinct. Notebook 03 exists for exactly this. Option A: bias toward OCR. Option B: bias toward cheap, accept some pollution. Option C: index the page *and* flag it `quality_suspect` for later re-processing.
3. **Arabic diacritics are the likeliest source of a false negative.** Tashkeel-heavy text (Qur'anic quotation, poetry, vocalised textbooks) misses a frequency list unless the fold is right, so a whole clean document becomes a full-document OCR bill. Worth a fixture of its own before trusting the threshold.
4. **OCR cost is per page and invisible.** A 200-page scan is 200 vision calls, and nothing in the response makes that obvious until the bill arrives. I'd cap `OCR_MAX_PAGES` per document and return `ocr_pages` plus the rejection reasons in the response so the number is on screen. Option A: cap + report. Option B: report only. Option C: require an explicit `allow_ocr=true` form field.
5. **Community rebuild cost.** Every ingest into any descendant invalidates a root's communities, and a full re-cluster plus re-report is the most expensive thing in the system. I'd debounce (rebuild at most every N minutes or M documents) rather than rebuild per document. Option A: debounce. Option B: explicit `POST /v1/graph:rebuild`. Option C: incremental Leiden (GraphRAG's `period`/`size` columns exist for exactly this).
6. **Token lifetime vs upload duration.** A 5-minute token is generous for a search and tight for a 60-page OCR ingest that runs synchronously. I'd verify the token once at request entry and let the job carry its own `collection_id` afterwards — which is already how the worker is specified — rather than re-checking a token mid-pipeline and failing at 90%.
7. **Egress.** The Console shows "Egress today: 0 bytes" while this pipeline sends document text to OpenAI and OpenRouter, and now page *images* too. I'd meter bytes-out per collection in `jobs` from the start, so the widget can eventually tell the truth rather than being quietly wrong.
8. **GraphRAG's operation-level functions aren't a documented public API in the way its CLI/config is.** `extract_graph`, `cluster_graph` and `summarize_communities` live under `graphrag.index.operations.*` — stable enough to build on, but a minor version bump could change a signature without it showing up as a breaking change in the CLI-facing changelog. Vendoring already isolates us from silent behaviour drift on every `pip install`; the discipline that remains is treating a version bump as a reason to re-read the source and re-diff against `SOURCE.md`'s pinned commit, not just copy over the newer files, and letting notebook 02's side-by-side comparison double as the regression check.
9. **Alembic's async pattern is more boilerplate than the sync one.** `env.py` needs the `asyncio.run(run_async_migrations())` wrapper SQLAlchemy's own docs show, and CI needs to actually run `alembic upgrade head` against a throwaway database rather than just import the models — an ORM model that never gets migrated is a false sense of safety, not a proof of one.
