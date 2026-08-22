# Evaluation

A fixed corpus, a golden set, and a runner that scores retrieval against it.

```bash
npm run brain                                   # the service must be up
uv run python eval/run.py --k 3                 # score
uv run python eval/run.py --k 3 --baseline eval/baseline-k3.json
```

## Why it exists

Before this, every retrieval claim about the service was a single observation.
A change to chunking, fusion or reranking could not be told apart from noise
because no number moved. It earned its keep within an hour of existing — see
the findings below, three of which are bugs it caught that reading the code had
not.

## The corpus is fixture data, and it is in the repo on purpose

`corpus/` holds twelve documents: a subcontract in English and its Arabic
counterpart, two revisions of one specification, a bilingual variation order,
Arabic and English HSE material, an RFI, a site instruction, a progress report,
and one deliberately unrelated IT policy.

They live here rather than in `/tmp` because the previous corpus did not, and a
golden set pinned to paths that vanish on reboot is worthless. They are indexed
into the **`eval` collection**, never `workspace`: a score measured against a
collection that grows while you work is measuring the corpus, not the retrieval.

Three properties are built in deliberately:

- **A superseded near-duplicate.** SP-114 revision B is textually almost
  identical to revision C and states different values. Returning it reads as
  authoritative and is wrong.
- **Facts that must not be separated.** The approver's name and the approval
  date are one answer in two sentences.
- **Questions with no answer.** Nothing in the corpus concerns concrete or
  lifts. A confident hit there is a false positive.

## What the numbers mean

`kind` groups the cases by the failure mode each exists to catch. **Read the
per-kind table, not the headline** — a single average is exactly what hides a
system scoring well overall while cross-lingual retrieval sits at zero.

`answer_in_one_chunk` scores at the passage level, and it is there because
document-level scoring is blind to a real class of bug: a corpus indexed with a
broken heading regex scored *identically* to a correct one on every document
metric while splitting an approval clause in half. Right document, useless
answer.

## Measured findings

All at `k=3` on the twelve-document corpus. Small, so treat magnitudes as
indicative and directions as real.

| | |
|---|---|
| **`heading_path` was never indexed** | Not in either tsvector, not in the embedding. `RFI-2026-207` appears only in a document title, so it was findable purely by accident — a contentless title chunk. Indexing the breadcrumb with the passage: lexical **57% → 100%**, MRR **93.8 → 95.3**, correct documents reached by both halves **9 → 13**. |
| **The fused score carries no relevance signal** | Every top-1 dense-only hit scores exactly `1/(60+1)` whether it is perfect or the best of a bad lot — measured on a concrete question against a corpus with no concrete. `similarity` (real cosine) is now returned alongside it. |
| **Nothing separates a real answer from no answer** | Worst real hit **0.389**, best non-answer **0.456**. They overlap. There is no threshold at which the system could honestly say "nothing here answers that". |
| **The reranker does not earn its cost** | Pass rate **91.4 → 91.4**, recall +2.1, MRR **95.3 → 93.8**. Cost **4m33s for 35 queries**, ~7.8s each. The README's supporting example was one anecdote; across 35 cases the LLM judge does not help and sometimes reorders correctly-ranked results downward. This is the evidence for replacing it with a cross-encoder. |
| **Superseded revisions cannot be separated by retrieval** | Revision B scores **0.690876**, revision C **0.690775** — a gap of 0.0001 on near-identical text. No chunking or fusion change fixes that. It needs document metadata and a filter. |
| **The sparse half earns its keep** | 1–2 correct documents per run would be missed without it, 0–1 without dense. Small numbers, but never zero. |

## Adding a case

Pin it to a document that genuinely answers it, and give it the `kind` that says
why it exists. If the answer is several facts that must arrive together, add
`answer_in_one_chunk`. If a specific document is the *wrong* answer, add
`must_not` — that is what catches a superseded revision outranking a current one.

Assertions are compared on normalised whitespace. Written without that, the
Arabic retention case failed because the source wrapped as `كضمان\nحسن التنفيذ`
while the assertion used a space: correct retrieval, wrong harness. Where a line
happens to wrap is not a property anyone is asserting.
