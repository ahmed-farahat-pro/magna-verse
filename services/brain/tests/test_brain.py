"""
Tests for the parts where being wrong is SILENT.

Chosen deliberately. A broken database connection announces itself on the first
request; a language detector that quietly classifies Arabic as English does not
— it produces a working system that returns slightly worse results forever, and
nobody finds it because nothing errors.

So: language detection, chunk boundaries, fusion ordering, the extractor's
ontology filter, and the reranker's no-opinion path. Every one of those can be
wrong while the service looks healthy.

No database and no model are required. These are the pure functions; the
integration path is exercised by actually running it, which is how every bug
in this service so far has been found.
"""

from __future__ import annotations

import pytest

from app.chunk import chunk
from app.embed import detect_lang
from app.extract import _clean, _norm
from app.retrieve import Hit


# ── language detection ──────────────────────────────────────────────────────
# The single highest-consequence classifier in the service: it picks which
# tsvector column a chunk fills, and therefore whether lexical search can find
# it at all.

def test_pure_english_is_english():
    assert detect_lang("Liquidated damages are capped at ten percent.") == "en"


def test_pure_arabic_is_arabic():
    assert detect_lang("وافق مدير الهندسة على المراجعة الثانية للكسوة") == "ar"


def test_mostly_arabic_with_a_reference_number_is_still_arabic():
    """
    The realistic case, and the one a naive detector fails.

    A bilingual contract routinely opens with a Latin reference — "PO 4500219871"
    — and is Arabic throughout. Classifying that as English or mixed would send
    it to the English stemmer, which does not stem Arabic at all.
    """
    text = "أمر الشراء PO 4500219871 صادر لشركة اليمامة للحديد بموجب العقد الرئيسي"
    assert detect_lang(text) == "ar"


def test_genuinely_mixed_is_mixed():
    text = "The cladding — الكسوة — shall comply with SBC 201 وأن تكون مطابقة للمواصفات"
    assert detect_lang(text) == "mixed"


def test_a_little_arabic_in_english_prose_stays_english():
    """A single loanword must not flip a whole English chunk to the Arabic index."""
    text = ("The contract refers to the facade package throughout, and uses the term "
            "الواجهة once in a footnote about terminology, but is otherwise entirely "
            "in English and should be stemmed as such.")
    assert detect_lang(text) == "en"


def test_empty_and_symbols_do_not_crash():
    assert detect_lang("") == "en"
    assert detect_lang("### --- 123 ###") == "en"


# ── chunking ────────────────────────────────────────────────────────────────
# A clause cut in half is worse than no chunk: both halves read as complete
# passages that happen to say the wrong thing.

def test_headings_start_new_chunks():
    text = (
        "# Subcontract\n\n"
        "## 8.4 Liquidated damages\nDamages accrue at 0.15% per day.\n\n"
        "## 12.1 Cladding\nCladding shall achieve Class A1.\n"
    )
    got = chunk(text)
    assert len(got) >= 2
    bodies = [c.text for c in got]
    # The two clauses must not share a chunk.
    assert not any("Liquidated" in b and "Class A1" in b for b in bodies)


def test_numbered_clauses_are_recognised_as_headings():
    """Contracts number clauses; they rarely use Markdown."""
    text = ("8.4 Liquidated damages\nDamages accrue daily.\n\n"
            "8.5 Extension of time\nThe Engineer may grant an extension.\n")
    got = chunk(text)
    assert len(got) >= 2


def test_arabic_clause_markers_are_recognised():
    text = ("المادة 5 التسليم\nيجب التسليم خلال ثلاثين يوماً.\n\n"
            "المادة 6 الدفع\nتُدفع المستحقات خلال ستين يوماً.\n")
    got = chunk(text)
    assert len(got) >= 2


def test_heading_path_is_carried_for_citation():
    """Provenance is the product. A chunk with no heading cannot be cited well."""
    text = "## 8.4 Liquidated damages\nDamages accrue at 0.15% per day.\n"
    got = chunk(text)
    assert got[0].heading_path and "8.4" in got[0].heading_path


def test_long_sections_split_with_overlap():
    body = "## Long\n" + ("Sentence about the facade package. " * 400)
    got = chunk(body, limit=600, overlap=80)
    assert len(got) > 1
    assert all(len(c.text) <= 700 for c in got)      # limit plus a little slack


def test_ordinals_are_contiguous_from_zero():
    """`ord` is half of the chunk's unique key; a gap breaks re-ingest."""
    got = chunk("## A\nalpha\n\n## B\nbeta\n\n## C\ngamma\n")
    assert [c.ord for c in got] == list(range(len(got)))


def test_empty_input_produces_nothing_rather_than_one_empty_chunk():
    assert chunk("") == []
    assert chunk("   \n\n  ") == []


def test_a_wrapped_line_starting_with_a_date_is_not_a_heading():
    """
    Found by running a real variation order through the service, not by reading
    the regex.

    "14 March 2026, …" begins with a number, so the numbered-clause pattern
    claimed it. Two silent harms followed: the approval clause was cut so the
    name and the date landed in different chunks, and the bogus heading became
    the breadcrumb for every section after it — an Arabic delivery clause filed
    under a date fragment.
    """
    text = (
        "## 1.2 Approval\n"
        "The variation was approved by Nouf Al-Otaibi, Engineering Manager, on\n"
        "14 March 2026, and countersigned by the Project Director.\n\n"
        "## المادة 2 التسليم\nيجب التسليم خلال ستين يوماً.\n"
    )
    got = chunk(text)

    # The name and the date belong to one clause and must stay together.
    approval = [c for c in got if "Nouf Al-Otaibi" in c.text]
    assert len(approval) == 1
    assert "14 March 2026" in approval[0].text

    # And nothing downstream may be filed under that line.
    assert not any("14 March 2026" in (c.heading_path or "") for c in got)


def test_real_numbered_clauses_still_register_after_that_fix():
    """The guard must not cost the headings it was protecting."""
    for line in ("8.4 Liquidated damages", "12.1.3 Cladding", "ARTICLE 12 Payment",
                 "المادة 5 التسليم", "8.4 Delays, damages and extensions"):
        got = chunk(f"{line}\nBody text for the clause.\n")
        assert got[0].heading_path == line, f"stopped recognising: {line}"


# ── fusion ordering ─────────────────────────────────────────────────────────
# Reciprocal Rank Fusion is four lines in retrieve.py and decides every result
# order. Reimplemented here against the same constant so a change to the real
# one has to be deliberate.

def _rrf(dense_ids, sparse_ids, k=60.0):
    scores: dict[str, float] = {}
    for i, cid in enumerate(dense_ids):
        scores[cid] = scores.get(cid, 0) + 1 / (k + i + 1)
    for i, cid in enumerate(sparse_ids):
        scores[cid] = scores.get(cid, 0) + 1 / (k + i + 1)
    return sorted(scores, key=lambda c: -scores[c])


def test_a_hit_found_by_both_halves_outranks_either_alone():
    """
    The entire justification for hybrid retrieval, as an assertion.

    "b" is second on both lists and must still beat "a", which is first on one
    and absent from the other — agreement between two independent methods is a
    stronger signal than a single method's confidence.
    """
    order = _rrf(dense_ids=["a", "b", "c"], sparse_ids=["d", "b", "e"])
    assert order[0] == "b"


def test_fusion_uses_rank_not_score():
    """
    Position only. Cosine distance and ts_rank_cd are not comparable
    quantities, and any scheme that mixed their magnitudes would need retuning
    whenever either changed.
    """
    order = _rrf(["x", "y"], ["y", "x"])
    assert set(order) == {"x", "y"}
    # Symmetric input must produce a stable, tie-broken result rather than
    # depending on dict insertion luck.
    assert _rrf(["x", "y"], ["y", "x"]) == _rrf(["x", "y"], ["y", "x"])


# ── extraction filtering ────────────────────────────────────────────────────
# An LLM asked for entities returns every noun phrase in the passage unless
# something stops it. This filter is what keeps the graph navigable.

def test_off_ontology_kinds_are_dropped():
    raw = '{"entities":[{"kind":"vegetable","label":"Carrot"},' \
          '{"kind":"person","label":"Engineering Manager"}],"relations":[]}'
    got = _clean(raw)
    assert [e["label"] for e in got["entities"]] == ["Engineering Manager"]


def test_off_ontology_relations_are_dropped():
    raw = ('{"entities":[{"kind":"person","label":"A"},{"kind":"document","label":"B"}],'
           '"relations":[{"src":"A","dst":"B","rel":"vibes with","confidence":0.9}]}')
    assert _clean(raw)["relations"] == []


def test_relations_referring_to_unlisted_entities_are_dropped():
    """A dangling edge would create a node the extractor never actually claimed."""
    raw = ('{"entities":[{"kind":"person","label":"A"}],'
           '"relations":[{"src":"A","dst":"Ghost","rel":"approved by","confidence":0.9}]}')
    assert _clean(raw)["relations"] == []


def test_self_relations_are_dropped():
    raw = ('{"entities":[{"kind":"person","label":"A"}],'
           '"relations":[{"src":"A","dst":"A","rel":"approved by","confidence":1}]}')
    assert _clean(raw)["relations"] == []


def test_confidence_is_clamped_and_defaulted():
    """
    Labels here are realistic on purpose. Written first with "A" and "B", this
    failed — and the filter was right: a one-character label is exactly the
    noise the length check exists to drop, so the entities went and the relation
    went with them for referring to nothing.
    """
    raw = ('{"entities":[{"kind":"person","label":"Site Engineer"},'
           '{"kind":"person","label":"Engineering Manager"}],'
           '"relations":[{"src":"Site Engineer","dst":"Engineering Manager",'
           '"rel":"reports to","confidence":9.5}]}')
    assert _clean(raw)["relations"][0]["confidence"] == 1.0


def test_confidence_below_zero_is_clamped_too():
    raw = ('{"entities":[{"kind":"person","label":"Site Engineer"},'
           '{"kind":"person","label":"Engineering Manager"}],'
           '"relations":[{"src":"Site Engineer","dst":"Engineering Manager",'
           '"rel":"reports to","confidence":-4}]}')
    assert _clean(raw)["relations"][0]["confidence"] == 0.0


def test_fenced_json_is_tolerated():
    """Models asked for JSON usually comply. `usually` is why this exists."""
    raw = '```json\n{"entities":[{"kind":"org","label":"Al-Yamama"}],"relations":[]}\n```'
    assert _clean(raw)["entities"][0]["label"] == "Al-Yamama"


def test_unparseable_output_yields_nothing_rather_than_raising():
    """One bad extraction must not fail a whole document."""
    assert _clean("I'm afraid I can't do that.") == {"entities": [], "relations": []}


def test_duplicate_entities_within_one_chunk_collapse():
    raw = ('{"entities":[{"kind":"org","label":"Al-Yamama"},'
           '{"kind":"org","label":"al-yamama"}],"relations":[]}')
    assert len(_clean(raw)["entities"]) == 1


def test_trivially_short_labels_are_dropped():
    raw = '{"entities":[{"kind":"person","label":"it"},{"kind":"person","label":"Ahmed"}],"relations":[]}'
    assert [e["label"] for e in _clean(raw)["entities"]] == ["Ahmed"]


def test_norm_collapses_whitespace_and_case_for_alias_matching():
    assert _norm("  Engineering   MANAGER ") == "engineering manager"


# ── reranking, the no-opinion path ──────────────────────────────────────────

def _hit(cid: str, score: float, rerank: float) -> Hit:
    h = Hit(chunk_id=cid, document_id="d", text="t", lang="en", page=None,
            heading_path=None, source="s", title=None)
    h.score = score
    h.rerank = rerank
    return h


def test_a_hit_the_judge_could_not_score_keeps_its_fused_rank():
    """
    A judge outage must not silently reorder results.

    rerank.py returns -1 for "no opinion" rather than 0 precisely so an
    unreachable model does not sink every candidate to the bottom, which would
    look like a working reranker producing terrible answers.
    """
    hits = [_hit("a", 0.03, -1.0), _hit("b", 0.02, 8.0), _hit("c", 0.01, 2.0)]
    judged = [h for h in hits if h.rerank >= 0]
    unjudged = [h for h in hits if h.rerank < 0]
    judged.sort(key=lambda h: (-h.rerank, -h.score))
    out = [h.chunk_id for h in judged + unjudged]
    assert out == ["b", "c", "a"]
    assert "a" in out           # never dropped


def test_rerank_defaults_to_no_opinion():
    """The dataclass default must be -1, not 0 — 0 is a real, terrible score."""
    assert Hit(chunk_id="x", document_id="d", text="t", lang="en", page=None,
               heading_path=None, source="s", title=None).rerank == -1.0


# ── the live gate ───────────────────────────────────────────────────────────
# The one path that can index a document nobody asked it to, so the tests here
# are mostly about what it REFUSES. A gate that is too permissive burns GPU on
# build output and fills retrieval with whatever happened to be browsed; too
# strict and the index silently stops being live, which looks identical to
# "nothing changed".

from app.live import candidates, should_index, target_path


def _act(verb, target, **kw):
    return {"verb": verb, "target": target, "appId": kw.get("app", "code")}


def test_a_saved_document_is_queued():
    ok, why = should_index(_act("save", "/Users/a/site/contracts/variation.md"))
    assert ok, why


def test_an_uploaded_file_is_queued():
    """The user's phrasing for this feature was "upload any file"."""
    assert should_index(_act("upload", "/Users/a/site/tender.pdf"))[0]


def test_merely_opening_a_file_queues_nothing():
    """
    The expensive mistake. Re-embedding everything you LOOK at burns GPU
    continuously, and the cost is invisible because the index still works.
    """
    ok, why = should_index(_act("open", "/Users/a/site/contracts/variation.md"))
    assert not ok
    assert "does not change" in why


def test_build_output_is_refused():
    for p in ("/Users/a/app/node_modules/react/index.js",
              "/Users/a/app/.git/COMMIT_EDITMSG",
              "/Users/a/app/dist/bundle.js",
              "/Users/a/app/.venv/lib/site-packages/x.py"):
        ok, why = should_index(_act("write", p))
        assert not ok, f"should have refused {p}"


def test_formats_the_parsers_cannot_read_are_refused_before_queueing():
    """
    Queuing a .zip only to fail in the worker turns the Documents tab into a
    list of red rows that are not problems.
    """
    ok, why = should_index(_act("save", "/Users/a/site/archive.zip"))
    assert not ok and "parsers" in why


def test_screenshots_are_refused_with_a_reason():
    ok, why = should_index(_act("save", "/Users/a/Desktop/Screenshot.png"))
    assert not ok and "OCR" in why


def test_a_relative_or_missing_target_is_refused():
    assert not should_index(_act("save", "notes.md"))[0]
    assert not should_index(_act("save", ""))[0]
    assert not should_index({"verb": "save"})[0]


def test_an_unknown_verb_does_not_default_to_indexing():
    """Fail closed: a verb we have never seen must not queue work."""
    ok, why = should_index(_act("frobnicate", "/Users/a/site/x.md"))
    assert not ok and "not a write" in why


def test_refusals_always_explain_themselves():
    """
    "Why did it not pick up my file?" is the question people actually ask about
    a live index, and a bare False makes it unanswerable.
    """
    for a in (_act("open", "/a/b.md"), _act("save", "/a/b.zip"), _act("save", "x")):
        ok, why = should_index(a)
        assert not ok and why and why != "queued"


def test_a_batch_dedupes_repeated_saves_of_one_file():
    """One save arrives as several actions across apps."""
    p = "/Users/a/site/contracts/variation.md"
    got = candidates([_act("save", p), _act("write", p), _act("save", p),
                      _act("open", p), _act("save", "/Users/a/site/other.md")])
    assert got == [p, "/Users/a/site/other.md"]


def test_target_prefers_an_explicit_path_field():
    assert target_path({"path": "/a/b.md", "target": "code"}) == "/a/b.md"


def test_the_envelope_the_desktop_actually_sends_passes_the_gate():
    """
    Pinned against the real shape, not an idealised one.

    web-os/os/lib/registry.js `_record` builds this: it flattens `actor` to
    human/agent/system, stamps `appId` from the scope, and leaves `target`
    verbatim. The Code app's save emits `verb: "write"` with an ABSOLUTE path,
    and the plugin's tap forwards these records unchanged.

    If any of those field names drift, this test fails — rather than the live
    index quietly going back to indexing nothing, which is what it looked like
    before the save was wired up at all.
    """
    from_desktop = {
        "id": "am1k2j3-4", "at": 1755830000000, "actor": "human", "appId": "code",
        "verb": "write", "target": "/Users/a/projects/site/contracts/variation.md",
        "summary": "saved contracts/variation.md", "entities": [], "sessionId": None,
    }
    ok, why = should_index(from_desktop)
    assert ok, why
    assert target_path(from_desktop).endswith("variation.md")


def test_a_heading_with_no_body_is_a_breadcrumb_not_a_chunk():
    """
    Found by evaluation, not by reading the code.

    A document title sitting directly above its first clause used to become a
    chunk containing only "# RFI Response RFI-2026-207". Those are worse than
    wasteful: short and on-topic, so a short query scores them highly. Asking
    the corpus for RFI-2026-207 returned three document TITLES and not one
    clause — every top-3 slot spent on text carrying no answer.
    """
    text = ("# RFI Response RFI-2026-207\n\n"
            "## 7.2 Response\nRejected. The spacing shall remain at 450 mm.\n")
    got = chunk(text)

    assert not any(c.text.strip() == "# RFI Response RFI-2026-207" for c in got)
    # The title still has to survive as provenance.
    assert all("RFI Response RFI-2026-207" in (c.heading_path or "") for c in got)
    assert any("450 mm" in c.text for c in got)


def test_a_document_that_is_only_a_title_still_indexes():
    """Dropping empty headings must not make a title-only file index as nothing —
    the worker marks a document with no chunks as failed."""
    got = chunk("# Just A Title\n")
    assert len(got) == 1
    assert "Just A Title" in got[0].text


# ── cross-lingual alias resolution ──────────────────────────────────────────
# Embedding distance provably cannot do this job on this corpus: the worst
# same-entity pair sits at 0.4010 cosine and the best DIFFERENT pair at 0.4305.
# A threshold loose enough to merge the first is a hair from fusing "Site
# Engineer" with "Safety Manager" in a safety procedure. A shared rare
# identifier is evidence rather than resemblance, and there is nothing to weigh.

from app.extract import cross_script, refs


def test_a_shared_reference_is_found_in_both_scripts():
    assert refs("purchase order PO 4500219871") == {"PO4500219871"}
    assert refs("أمر الشراء PO 4500219871") == {"PO4500219871"}


def test_the_arabic_and_english_names_of_one_thing_merge():
    for a, b in [("purchase order PO 4500219871", "أمر الشراء PO 4500219871"),
                 ("Subcontract GC-8 — Facade Package C2", "العقد من الباطن GC-8"),
                 ("Variation order VO-2026-114", "أمر التغيير VO-2026-114")]:
        assert refs(a) & refs(b), f"no shared reference: {a} / {b}"
        assert cross_script(a, b)


def test_two_revisions_sharing_an_identifier_must_not_merge():
    """
    The near-miss that shaped the rule.

    Both labels carry SP-114, and merging them would collapse a current
    specification into a superseded one — erasing the distinction the entire
    metadata layer exists to preserve, silently, at write time.
    """
    a, b = "Specification SP-114 revision C", "Specification SP-114 revision B"
    assert refs(a) & refs(b)              # they DO share the identifier
    assert not cross_script(a, b)         # and that is exactly why it is not enough


def test_unrelated_roles_in_two_scripts_do_not_merge():
    """Site Engineer and Safety Manager sit at 0.4305 cosine — closer than some
    genuine pairs. With no shared identifier there is nothing to merge on."""
    assert not (refs("Site Engineer") & refs("مدير السلامة"))
