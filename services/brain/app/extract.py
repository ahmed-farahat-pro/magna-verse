"""
Entity and relation extraction — the graph layer.

One LLM pass per chunk, producing typed entities and typed relations. This is
the slowest stage of ingestion and the one with the most ways to go wrong, so
three things are enforced rather than hoped for:

  a closed ontology   the model may only use the types below. Left open, an
                      extractor invents a new relation name per document and
                      nothing ever connects to anything.
  a confidence        every relation carries one. An extracted link is a claim
                      with a probability; a graph that renders them all alike is
                      asserting certainty it does not have.
  alias resolution    the same entity arrives under different names at
                      different times — "Eng. Manager", "Engineering Manager",
                      and the Arabic form are one node. Resolved at write time,
                      because merging edges afterwards is far harder.
"""

from __future__ import annotations

import json
import re

import httpx

from . import db
from .config import settings
from .embed import embed_one

#: The closed ontology. Deliberately short — these are the shapes a working
#: document set actually contains, and every one earns its place by being
#: something a person asks about by name.
KINDS = ["person", "org", "project", "document", "decision", "standard", "system", "event"]

RELATIONS = [
    "approved by", "supersedes", "references", "governed by", "supplied by",
    "part of", "caused by", "affects", "defined in", "owned by", "reports to",
    "must satisfy", "issued by", "scheduled in",
]

_PROMPT = """You extract a knowledge graph from one passage of a business document.

Return ONLY valid JSON, no prose, in exactly this shape:
{{"entities":[{{"kind":"...","label":"...","note":"..."}}],
  "relations":[{{"src":"...","dst":"...","rel":"...","confidence":0.0}}]}}

Rules:
- "kind" MUST be one of: {kinds}
- "rel" MUST be one of: {rels}
- "src" and "dst" MUST exactly match a "label" you listed in entities.
- "confidence" is 0.0-1.0: how certain the passage states this, not how likely it seems.
- Extract only what THIS passage supports. Do not infer from world knowledge.
- Labels: use the fullest form in the passage. Keep Arabic labels in Arabic.
- If the passage contains no entities, return empty arrays.

PASSAGE:
{text}"""


async def extract(text: str, *, model: str | None = None) -> dict:
    """Run one chunk through the model. Returns {entities, relations}."""
    m = model or settings.extract_model
    prompt = _PROMPT.format(kinds=", ".join(KINDS), rels=", ".join(RELATIONS), text=text[:6000])
    try:
        async with httpx.AsyncClient(timeout=180.0) as http:
            r = await http.post(
                f"{settings.ollama_url}/api/generate",
                json={"model": m, "prompt": prompt, "stream": False,
                      "format": "json", "options": {"temperature": 0}},
            )
            r.raise_for_status()
            raw = r.json().get("response", "")
    except Exception:
        return {"entities": [], "relations": []}

    return _clean(raw)


def _clean(raw: str) -> dict:
    """
    Parse and filter. A model asked for JSON usually returns JSON; `usually` is
    why this tolerates a fenced block and drops anything off-ontology instead of
    raising — one malformed extraction must not fail a whole document.
    """
    txt = raw.strip()
    if txt.startswith("```"):
        txt = re.sub(r"^```[a-z]*\s*|\s*```$", "", txt)
    try:
        data = json.loads(txt)
    except Exception:
        m = re.search(r"\{.*\}", txt, re.S)
        if not m:
            return {"entities": [], "relations": []}
        try:
            data = json.loads(m.group())
        except Exception:
            return {"entities": [], "relations": []}

    ents, seen = [], set()
    for e in data.get("entities") or []:
        kind, label = str(e.get("kind", "")).lower().strip(), str(e.get("label", "")).strip()
        # The entity-filtering pass. Without it an LLM cheerfully returns
        # "the", "it" and every noun phrase in the passage, and the graph fills
        # with nodes nobody would ever search for.
        if kind not in KINDS or not (2 < len(label) <= 120):
            continue
        key = (kind, label.lower())
        if key in seen:
            continue
        seen.add(key)
        ents.append({"kind": kind, "label": label, "note": str(e.get("note", ""))[:400]})

    labels = {e["label"] for e in ents}
    rels = []
    for r in data.get("relations") or []:
        src, dst, rel = (str(r.get(k, "")).strip() for k in ("src", "dst", "rel"))
        if src not in labels or dst not in labels or src == dst:
            continue
        if rel.lower() not in RELATIONS:
            continue
        try:
            conf = float(r.get("confidence", 0.5))
        except Exception:
            conf = 0.5
        rels.append({"src": src, "dst": dst, "rel": rel.lower(),
                     "confidence": max(0.0, min(1.0, conf))})
    return {"entities": ents, "relations": rels}


def _norm(label: str) -> str:
    return re.sub(r"\s+", " ", label).strip().lower()



#: Document references that identify a thing regardless of the language around
#: it — PO 4500219871, GC-8, SP-114, SBC 201, VO-2026-114, RFI-2026-207.
#:
#: This exists because embedding distance provably cannot resolve a
#: cross-lingual alias here. Measured on this corpus, the WORST same-entity
#: pair sits at 0.4010 cosine ("Al-Yamama Steel Industries" against its Arabic
#: name) and the BEST different-entity pair at 0.4305 ("Site Engineer" against
#: "Safety Manager"). A threshold loose enough to merge the first is a hair
#: from fusing two people's responsibilities in a safety procedure, which is
#: exactly the silent, unfixable damage the tight 0.12 default guards against.
#:
#: A shared rare identifier is different in kind: it is evidence rather than
#: resemblance. "أمر الشراء PO 4500219871" and "purchase order PO 4500219871"
#: name one purchase order and there is nothing to weigh up.
_REF = re.compile(
    r"\b(?:[A-Z]{2,5}-\d{4}-\d{1,}"                   # VO-2026-114, RFI-2026-207
    r"|[A-Z]{2,5}[-\s]?\d{1,}(?:[-/]\d+)*"            # PO 4500219871, GC-8, SBC 201
    r"|\d{6,})\b"                                      # a bare long number
)

_ARABIC = re.compile(r"[\u0600-\u06FF]")


def refs(label: str) -> set[str]:
    """Normalised document references inside a label."""
    return {m.group(0).replace(" ", "").upper() for m in _REF.finditer(label or "")}


def cross_script(a: str, b: str) -> bool:
    """
    True when exactly one of the two labels is written in Arabic.

    The identifier match is only trusted ACROSS scripts, and the reason is a
    near-miss worth keeping: "Specification SP-114 revision C" and
    "Specification SP-114 revision B" share SP-114, and merging them would
    collapse a current specification into a superseded one — erasing the exact
    distinction the whole metadata layer exists to preserve.
    
    Two labels in the same script that share an identifier are usually a
    revision, a part or an amendment of one another: related, not identical.
    Two labels in DIFFERENT scripts that share a rare identifier are almost
    always one thing named twice, which is the problem actually being solved.
    """
    return bool(_ARABIC.search(a or "")) != bool(_ARABIC.search(b or ""))


async def upsert_graph(collection_id: str, chunk_id: str, found: dict) -> dict:
    """
    Write entities and relations, resolving aliases as it goes.

    Two-stage matching: exact normalised label first (cheap, catches most), then
    embedding similarity against existing entities of the same kind (catches
    "Eng. Manager" vs "Engineering Manager", and the Arabic form of a name).
    """
    ids: dict[str, str] = {}
    added_e = added_r = merged = 0

    for e in found["entities"]:
        norm = _norm(e["label"])
        row = db.q1(
            """SELECT id::text FROM rag.entity
                WHERE collection_id = %(c)s::uuid AND kind = %(k)s
                  AND (norm = %(n)s OR %(n)s = ANY(aliases))""",
            {"c": collection_id, "k": e["kind"], "n": norm},
        )
        if row:
            ids[e["label"]] = row["id"]
            db.x("""UPDATE rag.entity SET mentions = mentions + 1, last_seen = now()
                     WHERE id = %(i)s::uuid""", {"i": row["id"]})
            continue

        # Same kind, and a shared document reference. Precise enough to run
        # before the fuzzy matcher and to be trusted when it fires.
        mine = refs(e["label"])
        if mine:
            for cand in db.q(
                """SELECT id::text, label FROM rag.entity
                     WHERE collection_id = %(c)s::uuid AND kind = %(k)s""",
                {"c": collection_id, "k": e["kind"]},
            ):
                if mine & refs(cand["label"]) and cross_script(e["label"], cand["label"]):
                    ids[e["label"]] = cand["id"]
                    db.x("""UPDATE rag.entity
                               SET mentions = mentions + 1, last_seen = now(),
                                   aliases = (SELECT array_agg(DISTINCT a)
                                                FROM unnest(aliases || %(n)s::text) a)
                             WHERE id = %(i)s::uuid""",
                         {"i": cand["id"], "n": norm})
                    merged += 1
                    break
            if e["label"] in ids:
                continue

        vec = await embed_one(e["label"] + " — " + (e["note"] or ""))
        near = db.q1(
            """SELECT id::text, label, (embedding <=> %(v)s::vector) AS d
                 FROM rag.entity
                WHERE collection_id = %(c)s::uuid AND kind = %(k)s
                  AND embedding IS NOT NULL
                ORDER BY embedding <=> %(v)s::vector LIMIT 1""",
            {"v": db.vec(vec), "c": collection_id, "k": e["kind"]},
        )
        # 0.12 cosine distance is tight on purpose. Merging two entities that
        # are merely related is worse than leaving a duplicate: a duplicate is
        # visible and fixable, a wrong merge silently fuses two people's facts.
        if near and near["d"] is not None and near["d"] < 0.12:
            ids[e["label"]] = near["id"]
            db.x("""UPDATE rag.entity
                       SET aliases = array_append(aliases, %(n)s),
                           mentions = mentions + 1, last_seen = now()
                     WHERE id = %(i)s::uuid AND NOT (%(n)s = ANY(aliases))""",
                 {"n": norm, "i": near["id"]})
            merged += 1
            continue

        row = db.q1(
            """INSERT INTO rag.entity (collection_id, kind, label, norm, note, embedding)
               VALUES (%(c)s::uuid, %(k)s, %(l)s, %(n)s, %(t)s, %(v)s::vector)
               ON CONFLICT (collection_id, kind, norm) DO UPDATE
                 SET mentions = rag.entity.mentions + 1, last_seen = now()
               RETURNING id::text""",
            {"c": collection_id, "k": e["kind"], "l": e["label"], "n": norm,
             "t": e["note"], "v": db.vec(vec)},
        )
        ids[e["label"]] = row["id"]
        added_e += 1

    for r in found["relations"]:
        s, d = ids.get(r["src"]), ids.get(r["dst"])
        if not s or not d:
            continue
        n = db.x(
            """INSERT INTO rag.relation (collection_id, src, dst, rel, confidence, chunk_id)
               VALUES (%(c)s::uuid, %(s)s::uuid, %(d)s::uuid, %(r)s, %(f)s, %(k)s::uuid)
               ON CONFLICT (src, dst, rel) DO UPDATE
                 SET confidence = GREATEST(rag.relation.confidence, EXCLUDED.confidence)""",
            {"c": collection_id, "s": s, "d": d, "r": r["rel"],
             "f": r["confidence"], "k": chunk_id},
        )
        added_r += n

    return {"entities": added_e, "relations": added_r, "merged": merged}
