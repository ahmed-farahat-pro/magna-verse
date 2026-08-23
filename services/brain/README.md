# Magna Brain

Retrieval and memory for the MagnaVERSE desktop. A FastAPI service that owns
ingestion, embedding, hybrid search and the entity graph, with a Cordis plugin
(`plugins/app-brain`) forwarding to it.

## Running it

`npm start` at the repository root brings it up with the desktop and the front
door. On its own:

```bash
npm run brain
```

It reports what it can actually *do* on startup — the embedding model, the
parsers, whether the live index is on — rather than only that it answered, since
a brain with no embedding model returns 200 and indexes nothing. That restart
also preserves the parse extra if it is installed; a plain `uv sync` prunes it,
and the only symptom would be PDFs quietly ceasing to index.

Directly, if you want the reload flag or a different port:

```bash
cd services/brain
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 3090
```

It migrates its own schema on start — `app/schema.sql` is idempotent, so a fresh
database and an existing one end up identical.

**Prerequisites**

| | |
|---|---|
| Postgres with pgvector | already running; the `rag` schema is created on start |
| `DATABASE_URL` | read from the repository-root `.env`, the same one the front door uses |
| An embedding model | `ollama pull bge-m3` — nothing indexes without it |

Check what is actually working:

```bash
curl -s localhost:3090/health | python3 -m json.tool
```

`/health` reports each capability separately on purpose. "Not ready" and "ready
but the embedding model is missing" need opposite responses, and one boolean
cannot say which.

## Document parsers are optional, and their absence is visible

Out of the box only plain text, Markdown and source files index. PDFs and Office
documents need:

```bash
uv sync --extra parse        # docling + markitdown, a large install
```

Without them `/health` says so in words and an unreadable file is marked
`failed` with a reason — never indexed as an empty document, because an empty
document is indistinguishable from one with nothing relevant in it.

## What it does with a document

```
file → parse → chunk (heading-aware) → embed (bge-m3, 1024d)
                                     → extract entities + relations
                                     → upsert into the rag schema
```

All of it behind a queue. Embedding takes seconds; on the request path it would
hang the upload, and inside the desktop's action tap it would stutter the
desktop on every save.

A file saved repeatedly is embedded **once**, when the editing stops — the
debounce is a partial unique index on `rag.job`, so it is correct under
concurrency rather than merely usually right.

Unchanged bytes are skipped entirely, which is right until the thing that
changes is the **pipeline** rather than the document. The content hash guards
the file, not the chunker, so a fixed chunker or a new embedding model leaves
every indexed document sitting on its old output with nothing to trigger a
re-run. `{"reindex": true}` on `/ingest` — or the **Reindex** button on a row in
the Documents tab — re-embeds regardless. That is the switch to reach for after
changing anything upstream of the vectors.

## Retrieval

Dense (pgvector, HNSW, cosine) and sparse (Postgres `tsvector`, BM25-ish) run in
parallel and are fused with Reciprocal Rank Fusion.

Both halves are needed, and the failure without each is specific:

- Ask for `PO 4500219871` and dense search returns documents about purchase
  orders in general — a rare identifier barely moves a 1024-dimensional vector.
  Lexical finds it instantly. *Measured: that query returns "meaning #1 +
  keyword #1" and scores twice the dense-only hits.*
- Ask a paraphrase and lexical finds nothing. Dense finds it.

RRF fuses on **rank position only**, because cosine distance and `ts_rank_cd`
are not comparable quantities — score blending would need re-tuning whenever
either changed.

### Reranking — off by default, and the evaluation says leave it off

`BRAIN_RERANK=true` or `{"rerank": true}` per query.

The reasoning is sound: retrieval scores question and passage separately, which
cannot distinguish "mentions the topic" from "answers the question". The
implementation does not deliver it. Scored across the 35-case golden set:

| | pass | recall | MRR | cost |
|---|---|---|---|---|
| without | 91.4 | 89.6 | **95.3** | ~0.2 s/query |
| with | 91.4 | 91.7 | 93.8 | **~7.8 s/query** |

No case that failed was fixed, and MRR fell — the judge reorders some correctly
ranked results downward. This table replaces an earlier one built from a single
anecdote, which showed a clear win because it was the one query the reranker
happened to help.

The gap is the implementation, not the idea. `rerank.py` is an LLM judge because
no cross-encoder is available through Ollama; a purpose-trained one
(`bge-reranker-v2-m3`) would be an order of magnitude faster and better. That is
now an evidenced change rather than a preference.

## Chunking, and the bug that argues for it

Splitting is heading-aware: Markdown headings plus the numbered-clause style
contracts actually use — `8.4 Liquidated damages`, `ARTICLE 12`, `المادة 5`.

A heading pattern that keys only on "starts with a number" is wrong, and wrong
silently. A wrapped prose line — `14 March 2026, and countersigned by the
Project Director.` — matched, and did two invisible kinds of damage: it cut an
approval clause so the approver's name and the date landed in different chunks,
and it then became the breadcrumb for every section below it, filing an Arabic
delivery clause under a date fragment. Retrieval still returned results; they
were just cited to the wrong clause and missing half the answer.

The rule that separates the two is not length. It is that a heading is a label
and prose is a sentence, so a candidate ending in terminal punctuation is not a
heading. A colon still is one, since `8.4 Damages:` is real.

This is the argument for `reindex` in one paragraph: the fix changed no file, so
nothing would have re-run without it.

## Arabic and English in one index

- `bge-m3` is multilingual, so an English question retrieves an Arabic document.
  *Measured: "عقد التوريد" sits at 0.767 cosine to "supply contract" and 0.359
  to an unrelated sentence.*
- Chunks carry **two** `tsvector` columns, `fts_ar` and `fts_en`. Postgres stems
  per language, and an English stemmer treats the many surface forms of one
  Arabic root as unrelated words — forcing everything through `english` does not
  degrade Arabic lexical search, it removes it.

## The graph

Entities and typed relations are extracted per chunk by a local model against a
**closed ontology** (`app/extract.py`). Left open, an extractor invents a new
relation name per document and nothing connects to anything.

Every relation carries a `confidence`. An extracted link is a claim with a
probability, and the UI draws weak edges thinner — a graph that renders every
edge alike is asserting certainty it does not have.

Aliases are resolved at write time, exact match first then embedding similarity
at a deliberately tight threshold (0.12 cosine). Merging two entities that are
merely related is worse than leaving a duplicate: a duplicate is visible and
fixable, a wrong merge silently fuses two people's facts.

## The action log

Every action on the desktop is captured through one `os.watch` subscription in
the plugin, batched, and stored **structured and unembedded**. "What did I do on
Tuesday" is a `WHERE` clause; embedding thousands of near-identical rows would
waste GPU and crowd real documents out of retrieval.

One paragraph per day *is* embedded — one vector instead of four thousand, and
it is the one that answers "what was I working on when this changed".

## Company Knowledge

One folder, one collection, kept in step.

```
~/MagnaVERSE/Company Knowledge/          BRAIN_COMPANY_DIR to move it
```

Anything in it is searchable from the desktop and is what the **Company
Knowledge** switch in Chat actually means. Before this, that switch searched
everything indexed — which is a different thing: a scratch note and a signed
subcontract are not equally authoritative, and a switch that cannot tell them
apart is not a switch.

A folder rather than a tag, because the rule has to survive contact with
people. Drop a file in and it is company knowledge; take it out and it is not.
Nobody has to run anything.

Two paths keep it current, covering different cases: the action tap catches
files saved **through** the desktop within seconds, and a scan every 60s catches
the ones dropped in from Finder, a share or a USB stick, which the desktop never
sees happen. Both funnel into the same queue, and ingestion is idempotent on
content hash — a scan over an unchanged corpus does no embedding at all.

`GET /company` reports the folder, what is in it and what is actually indexed —
including files it cannot read, named rather than counted. `POST /company/sync`
walks it now. The **Company** tab in the Brain window shows the same thing with
a Sync button.

## Indexing as you work

An action that **wrote** a file queues that file. This is what makes the index
live rather than something you remember to run, and it is the producer the
debounce was built for — for a while the tap recorded actions, the queue
debounced correctly, and nothing connected the two, so the only thing that ever
reached the queue was a hand-typed `/ingest`.

`app/live.py` decides what counts, and refuses far more than it accepts. Three
gates, all of which a file must pass:

| gate | refuses |
|---|---|
| the verb | `open`, `read`, `view`, `search` — looking at a file changes nothing, and re-embedding everything you *look at* burns GPU continuously while the index still appears to work |
| the path | `node_modules`, `.git`, `dist`, `.venv`, hidden files — a repository saves far more build output than prose |
| the extension | anything the parsers cannot read, and images: a desktop produces screenshots constantly and OCR'ing each one buys very little retrievable text |

An unknown verb fails closed. Refusals carry a reason, because "why did it not
pick up my file" is the question people actually ask about a live index and a
bare `false` cannot answer it.

Twenty saves of one file produce **one** job — *measured*, not assumed. Turn the
whole behaviour off with `BRAIN_AUTO_INGEST=false`; `/health` reports which way
it is set, since this is the one path that indexes something nobody asked it to.

## Deleting

`POST /forget` removes the document, its chunks, its vectors, the relations
those chunks asserted, and any entity left with no relations — one cascade, not
a soft flag. A delete that leaves the embedding behind is a data breach with
extra steps.

## Endpoints

| | |
|---|---|
| `GET /health` | capabilities, counts, queue depth, collections |
| `POST /ingest` | `{source, reindex}` — a file or a folder; folders enqueue per file |
| `POST /query` | `{q, k, hops, graph, rerank}` — hits with provenance |
| `GET /graph` | the entity graph, or a neighbourhood around one node |
| `GET /documents` | what is indexed, what failed, and why |
| `POST /forget` | `{documentId}` or `{source}` |
| `POST /actions` | batched from the plugin's tap |
| `GET /events` | SSE change feed |

`/events` is real and the browser does not use it: the plugin's `clientRoot`
serves static files and the OS command bus is request/response with no streaming
proxy. The Brain window polls `/health` and redraws only when the counts it
displays have changed. The endpoint stays for a future in-process consumer.

## Evaluation

`eval/` holds a fixed twelve-document bilingual corpus, a 35-case golden set and
a runner. See [eval/README.md](eval/README.md) — including the findings it
produced within an hour of existing, three of which were bugs that reading the
code had not surfaced.

```bash
uv run python eval/run.py --k 3 --baseline eval/baseline-k3.json
```

## Known gaps

- **The system cannot say "I don't know".** Worst real hit 0.389, best
  non-answer 0.456 — measured. They overlap, so no threshold separates a
  question the corpus answers from one it does not. For a contract tool that is
  the gap that matters most.
- **Superseded revisions are indistinguishable to retrieval.** Two revisions of
  one specification score 0.690876 and 0.690775. This needs document metadata
  and a filter; no chunking or fusion change will fix it.
- **No generation-side scores.** The golden set measures retrieval only.
  Faithfulness and answer relevance need an LLM judge and have not been run.
- **The reranker is an LLM judge, not a cross-encoder.** A purpose-trained
  reranker would be faster and better; it is not available through Ollama and
  hosting one would add a heavy dependency tree.
- **No RLS on the `rag` schema yet.** It inherits the database's, but the
  per-tenant policies the `app` schema has are not mirrored here.
