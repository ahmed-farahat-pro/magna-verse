"""
Retrieval evaluation.

Scores the retriever against `golden.yaml` on whether it finds the document that
actually answers each question. Deliberately no LLM anywhere: the metrics here
are a pure function of the index and the query, so the same corpus and the same
settings give the same numbers every time. A harness that wobbles by a few
points between runs cannot tell a real regression from its own noise, and the
whole reason this exists is to make small changes legible.

That is also why it scores RETRIEVAL and not answers. Whether a model phrases
something well is a different question with a different failure mode; whether
the right passage was in front of it is the part this service controls.

    uv run python eval/run.py                     # score, human-readable
    uv run python eval/run.py --k 8 --rerank      # with the reranker on
    uv run python eval/run.py --json out.json     # machine-readable
    uv run python eval/run.py --baseline out.json # compare against a baseline

Reading the output: the per-kind table matters more than the headline. A single
average hides exactly the failure this is built to catch — a system that scores
well overall while cross-lingual retrieval sits at zero looks healthy and is
broken for half its users.
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
from pathlib import Path

import httpx
import yaml

HERE = Path(__file__).resolve().parent
SERVICE = "http://127.0.0.1:3090"

#: Ordered so the table reads from "should be easy" to "should be hard".
KIND_ORDER = ["lexical", "paraphrase", "arabic", "crosslingual",
              "distractor", "filtered", "multihop", "negative"]


# ── scoring ─────────────────────────────────────────────────────────────────
def rank_of(docs: list[str], wanted: set[str]) -> int | None:
    """1-based rank of the first wanted document, or None if absent."""
    for i, d in enumerate(docs):
        if d in wanted:
            return i + 1
    return None


def answer_intact(case: dict, hits: list[dict], k: int) -> bool | None:
    """
    Does ONE retrieved passage carry the whole answer?

    Added because the first version of this harness could not see the bug it
    was pointed at. Scoring documents only, a corpus indexed with the broken
    heading regex scored *identically* to a correct one — the right document
    was still returned, so every number matched to four decimal places.

    But the bug severed an approval clause, putting the approver's name in one
    chunk and the date in another. Both chunks belong to the right document, so
    document recall is perfect and the reader still cannot answer the question
    from what they were handed.

    `answer_in_one_chunk` lists the facts that have to survive together. It is
    checked per chunk, never across the concatenation of them — spanning two
    passages is exactly the failure being tested for.
    """
    need = case.get("answer_in_one_chunk")
    if not need:
        return None

    # Whitespace-normalised on both sides, and that is not a convenience.
    # Written without it, the Arabic retention case failed because the source
    # wrapped as "كضمان\nحسن التنفيذ" and the assertion used a space. The
    # retrieval was correct and the harness was wrong — precisely the way a
    # test suite quietly erodes trust in itself. Where a line happens to wrap
    # is not a property anyone is asserting.
    def flat(t: str) -> str:
        return " ".join((t or "").split())

    want = [flat(f) for f in need]
    return any(all(f in flat(h.get("text", "")) for f in want) for h in hits[:k])


def score_case(case: dict, hits: list[dict], k: int) -> dict:
    docs = [Path(h["source"]).name for h in hits][:k]
    expect = set(case.get("expect") or [])
    forbid = set(case.get("must_not") or [])

    seen_forbidden = [d for d in docs if d in forbid]
    out = {
        "id": case["id"],
        "kind": case["kind"],
        "q": case["q"],
        "returned": docs,
        "forbidden_returned": seen_forbidden,
        "top_score": round(hits[0]["score"], 6) if hits else 0.0,
        # The fused score cannot separate anything — every top-1 dense-only
        # hit is exactly 1/(60+1). Similarity is the real relevance signal.
        "top_similarity": hits[0].get("similarity") if hits else None,
    }

    if not expect:
        # A negative. Hybrid search always returns its k nearest neighbours —
        # there is no empty result — so "did it return nothing" is not a
        # question that can be asked. What CAN be asked is whether the best
        # match for a question the corpus cannot answer scores lower than a
        # real one. If negatives and positives overlap, no threshold separates
        # them and the system cannot ever say "I don't know".
        out.update(hit=None, recall=None, mrr=None, ok=not seen_forbidden)
        return out

    r = rank_of(docs, expect)
    found = len(expect & set(docs))
    out.update(
        hit=r is not None,
        rank=r,
        recall=round(found / len(expect), 4),
        mrr=round(1.0 / r, 4) if r else 0.0,
        expected=sorted(expect),
    )
    # A forbidden document ABOVE the right one is the real failure. Below it,
    # it is noise; above it, the reader sees a superseded revision first and
    # has no reason to doubt it.
    out["forbidden_outranks"] = bool(
        seen_forbidden and r and docs.index(seen_forbidden[0]) + 1 < r
    )
    intact = answer_intact(case, hits, k)
    out["answer_intact"] = intact
    out["ok"] = bool(r) and not out["forbidden_outranks"] and intact is not False
    return out


def halves(hits: list[dict], case: dict, k: int) -> dict:
    """
    Which half of the hybrid search reached each correct document.

    Written first to report only the FIRST expected document, which was wrong
    in a way that hid the entire point. Asked for `PO 4500219871`, the first
    hit was found by both halves, so it reported "both" — while the SECOND
    correct document, an Arabic memo, sat at dense rank 18 and sparse rank 2.
    Lexical search was the only reason it appeared at all, and the metric said
    nothing about it.

    So: credit every expected document that was retrieved, and record what
    would have been lost had one half been switched off. `rescued_by_sparse`
    is the number that justifies keeping the lexical half — if it is ever zero
    across the whole set, the second query is costing latency for nothing.
    """
    expect = set(case.get("expect") or [])
    out = {"both": 0, "dense": 0, "sparse": 0,
           "rescued_by_sparse": 0, "rescued_by_dense": 0}
    if not expect:
        return out
    for h in hits[:k]:
        if Path(h["source"]).name not in expect:
            continue
        d, sp = h.get("denseRank"), h.get("sparseRank")
        if d and sp:
            out["both"] += 1
            # Present in both lists, but one of them ranked it far enough down
            # that it would have missed the cut alone.
            if d > k >= sp:
                out["rescued_by_sparse"] += 1
            elif sp > k >= d:
                out["rescued_by_dense"] += 1
        elif d:
            out["dense"] += 1
        elif sp:
            out["sparse"] += 1
            out["rescued_by_sparse"] += 1
    return out


# ── running ─────────────────────────────────────────────────────────────────
def run(cases: list[dict], *, collection: str, k: int, rerank: bool,
        candidates: int | None) -> list[dict]:
    rows = []
    with httpx.Client(timeout=180.0) as c:
        for i, case in enumerate(cases, 1):
            body = {"q": case["q"], "k": k, "graph": False,
                    "collection": collection, "rerank": rerank}
            if case.get("where"):
                body["where"] = case["where"]
            if candidates:
                body["candidates"] = candidates
            try:
                r = c.post(f"{SERVICE}/query", json=body)
                r.raise_for_status()
                hits = r.json().get("hits", [])
            except Exception as e:  # noqa: BLE001
                print(f"  ! {case['id']}: {e}", file=sys.stderr)
                hits = []
            row = score_case(case, hits, k)
            row["found_by"] = halves(hits, case, k)
            rows.append(row)
            print(f"\r  {i}/{len(cases)} {case['id']:<32}", end="", file=sys.stderr)
    print("\r" + " " * 60 + "\r", end="", file=sys.stderr)
    return rows


def summarise(rows: list[dict]) -> dict:
    scored = [r for r in rows if r["hit"] is not None]
    negs = [r for r in rows if r["hit"] is None]

    by_kind = {}
    for kind in KIND_ORDER:
        group = [r for r in rows if r["kind"] == kind]
        if not group:
            continue
        g = [r for r in group if r["hit"] is not None]
        by_kind[kind] = {
            "n": len(group),
            "hit_rate": round(sum(bool(r["hit"]) for r in g) / len(g), 4) if g else None,
            "recall": round(statistics.fmean(r["recall"] for r in g), 4) if g else None,
            "mrr": round(statistics.fmean(r["mrr"] for r in g), 4) if g else None,
            "ok": round(sum(bool(r["ok"]) for r in group) / len(group), 4),
        }

    # Similarity, not the fused score. See Hit.similarity for why the fused
    # score is useless here.
    pos = [r["top_similarity"] for r in scored if r["hit"] and r["top_similarity"] is not None]
    neg = [r["top_similarity"] for r in negs if r["top_similarity"] is not None]
    return {
        "n": len(rows),
        "hit_rate": round(sum(bool(r["hit"]) for r in scored) / len(scored), 4) if scored else 0,
        "recall": round(statistics.fmean(r["recall"] for r in scored), 4) if scored else 0,
        "mrr": round(statistics.fmean(r["mrr"] for r in scored), 4) if scored else 0,
        "ok": round(sum(bool(r["ok"]) for r in rows) / len(rows), 4),
        "by_kind": by_kind,
        # The separation between a real hit and a question the corpus cannot
        # answer. If these overlap there is no threshold at which the system
        # could honestly say "nothing here answers that".
        "separation": {
            "median_positive": round(statistics.median(pos), 6) if pos else None,
            "median_negative": round(statistics.median(neg), 6) if neg else None,
            "worst_positive": round(min(pos), 6) if pos else None,
            "best_negative": round(max(neg), 6) if neg else None,
        },
        "answer_intact": {
            "checked": sum(1 for r in rows if r.get("answer_intact") is not None),
            "intact": sum(1 for r in rows if r.get("answer_intact") is True),
        },
        "found_by": {
            key: sum(r["found_by"].get(key, 0) for r in rows)
            for key in ("both", "dense", "sparse",
                        "rescued_by_sparse", "rescued_by_dense")
        },
    }


# ── output ──────────────────────────────────────────────────────────────────
def pct(v) -> str:
    return "  —  " if v is None else f"{v * 100:5.1f}"


def report(rows: list[dict], s: dict, baseline: dict | None) -> None:
    print()
    print(f"  {'kind':<14}{'n':>3}  {'hit@k':>6} {'recall':>7} {'mrr':>6}  {'pass':>6}")
    print(f"  {'─' * 52}")
    for kind, m in s["by_kind"].items():
        print(f"  {kind:<14}{m['n']:>3}  {pct(m['hit_rate']):>6} "
              f"{pct(m['recall']):>7} {pct(m['mrr']):>6}  {pct(m['ok']):>6}")
    print(f"  {'─' * 52}")
    print(f"  {'ALL':<14}{s['n']:>3}  {pct(s['hit_rate']):>6} "
          f"{pct(s['recall']):>7} {pct(s['mrr']):>6}  {pct(s['ok']):>6}")

    fb, sep = s["found_by"], s["separation"]
    print(f"\n  correct documents reached")
    print(f"    by both halves {fb['both']}   dense only {fb['dense']}   "
          f"sparse only {fb['sparse']}")
    print(f"    would have been MISSED without sparse: {fb['rescued_by_sparse']}"
          f"   without dense: {fb['rescued_by_dense']}")

    ai = s["answer_intact"]
    if ai["checked"]:
        print(f"\n  whole answer in one passage   {ai['intact']}/{ai['checked']}"
              + ("" if ai["intact"] == ai["checked"]
                 else "   ← a split answer reads as complete and is not"))

    print(f"\n  similarity of the top hit")
    print(f"    real answers    median {sep['median_positive']}   "
          f"worst {sep['worst_positive']}")
    print(f"    non-answers     median {sep['median_negative']}   "
          f"best  {sep['best_negative']}")
    if sep["worst_positive"] is not None and sep["best_negative"] is not None:
        gap = sep["worst_positive"] - sep["best_negative"]
        if gap > 0:
            print(f"    a threshold between them exists — gap {gap:.4f}")
        else:
            print(f"    OVERLAP by {abs(gap):.4f} — the system cannot tell a real "
                  "answer from a question it has no answer for")

    bad = [r for r in rows if not r["ok"]]
    if bad:
        print(f"\n  {len(bad)} failing:")
        for r in bad:
            why = ("returned a superseded document above the right one"
                   if r.get("forbidden_outranks") else
                   "forbidden document returned" if r["forbidden_returned"] else
                   "the answer is SPLIT across passages — no single chunk carries it"
                   if r.get("answer_intact") is False else
                   "not found in top-k")
            print(f"    · {r['id']:<30} {why}")
            print(f"      q: {r['q'][:70]}")
            if r.get("expected"):
                print(f"      want: {', '.join(r['expected'])}")
            print(f"      got : {', '.join(r['returned'][:4]) or '(nothing)'}")

    if baseline:
        print("\n  against baseline:")
        b = baseline["summary"]
        for key in ("hit_rate", "recall", "mrr", "ok"):
            d = s[key] - b[key]
            mark = "=" if abs(d) < 1e-9 else ("+" if d > 0 else "−")
            print(f"    {key:<10} {b[key] * 100:5.1f} → {s[key] * 100:5.1f}   "
                  f"{mark}{abs(d) * 100:.1f}")
        was = {r["id"] for r in baseline["cases"] if r["ok"]}
        now = {r["id"] for r in rows if r["ok"]}
        for lost in sorted(was - now):
            print(f"    REGRESSED  {lost}")
        for won in sorted(now - was):
            print(f"    fixed      {won}")
    print()


def main() -> int:
    ap = argparse.ArgumentParser(description="Score retrieval against the golden set.")
    ap.add_argument("--collection", default="eval")
    ap.add_argument("--k", type=int, default=5)
    ap.add_argument("--candidates", type=int, default=None,
                    help="override how many each half returns before fusion")
    ap.add_argument("--rerank", action="store_true")
    ap.add_argument("--kind", help="run only one kind of case")
    ap.add_argument("--json", dest="out", help="write results here")
    ap.add_argument("--baseline", help="compare against a previous --json run")
    ap.add_argument("--fail-under", type=float, default=None,
                    help="exit non-zero if the pass rate falls below this (0-1)")
    a = ap.parse_args()

    cases = yaml.safe_load((HERE / "golden.yaml").read_text())["cases"]
    if a.kind:
        cases = [c for c in cases if c["kind"] == a.kind]
    if not cases:
        print("no cases matched", file=sys.stderr)
        return 2

    print(f"  {len(cases)} cases · collection={a.collection} · k={a.k}"
          f"{' · rerank' if a.rerank else ''}"
          f"{f' · candidates={a.candidates}' if a.candidates else ''}",
          file=sys.stderr)

    rows = run(cases, collection=a.collection, k=a.k, rerank=a.rerank,
               candidates=a.candidates)
    s = summarise(rows)

    baseline = json.loads(Path(a.baseline).read_text()) if a.baseline else None
    report(rows, s, baseline)

    if a.out:
        Path(a.out).write_text(json.dumps(
            {"config": {"k": a.k, "rerank": a.rerank, "candidates": a.candidates,
                        "collection": a.collection},
             "summary": s, "cases": rows}, indent=2, ensure_ascii=False))
        print(f"  wrote {a.out}\n")

    if a.fail_under is not None and s["ok"] < a.fail_under:
        print(f"  FAIL pass rate {s['ok']:.3f} < {a.fail_under}\n", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
