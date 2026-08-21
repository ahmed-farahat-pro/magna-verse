/**
 * Describe a workflow in words; get a graph you can edit.
 *
 * The problem this solves is not "drawing is tedious". It is that a palette of
 * 136 node types has no entry point: you cannot search for a node until you
 * know what it is called, and you cannot know what it is called until you have
 * built one. A sentence is the one thing a person always has.
 *
 * ── The rule that makes this honest ─────────────────────────────────────────
 * The model does not choose what exists. It is given a catalogue derived from
 * the live palette — which is itself derived from the tools that are installed
 * right now — and everything it returns is checked back against that same
 * catalogue before a single node reaches the canvas. A type that is not
 * installed is DROPPED and reported. A parameter the node does not declare is
 * DROPPED and reported. A required parameter left empty becomes a validation
 * problem naming the node, not a default invented here.
 *
 * The output of this file is therefore never worse than a graph a person could
 * have drawn by hand. It can be wrong — it can wire the right nodes in a silly
 * order — but it cannot be fictional, which is the failure mode that would have
 * made the whole feature untrustworthy.
 *
 * ── It never runs ───────────────────────────────────────────────────────────
 * `generate` returns a definition. It does not save it and it does not start
 * it. The graph lands on the canvas as an unsaved draft, and every path from
 * there to execution goes through the same approval gate as a hand-drawn one:
 * attended runs ask per node, unattended runs need a capability grant a person
 * approved against a fingerprint of the exact graph. A generated `sys.bash`
 * node is no more dangerous than a typed one, because neither can run
 * unwatched without somebody reading it first.
 *
 * @module @magna/app-workflow/generate
 */

import { targetable } from "./palette.js";
import { validateGraph } from "./validate.js";

/**
 * How many catalogue entries one request may carry.
 *
 * Not a token budget — a precision one. A model handed two hundred near-identical
 * app commands picks by name similarity and picks badly. Below the cap the whole
 * targetable catalogue goes; above it, entries are ranked against the request and
 * the shortfall is REPORTED rather than hidden, because "it did not know that node
 * existed" and "it decided not to use that node" are different failures.
 */
const CATALOGUE_CAP = 90;

/** Node families that are the connective tissue of every graph, always sent. */
const ALWAYS = /^(trig|logic|code|ai|sys)\./;

/* ---- coverage ------------------------------------------------------------ */

/**
 * What fraction of the catalogue the generator can actually aim at.
 *
 * Reported to the user verbatim, in the generate panel, next to the box they
 * type into. A generator that quietly covers a third of the palette while
 * looking like it covers all of it is the thing that teaches people not to
 * trust the button.
 */
export function coverage(cat) {
  const types = Object.keys(cat);
  const can = [];
  const cannot = [];
  for (const type of types) {
    const t = targetable(type, cat[type]);
    if (t.ok) can.push(type);
    else cannot.push({ type, name: cat[type].name, why: t.why });
  }
  /* Grouped by reason, because "31 commands from 6 apps do not describe their
     arguments" is an actionable sentence and a list of 31 type names is not. */
  const reasons = new Map();
  for (const c of cannot) reasons.set(c.why, (reasons.get(c.why) || 0) + 1);

  return {
    total: types.length,
    targetable: can.length,
    percent: types.length ? Math.round((can.length / types.length) * 100) : 0,
    excluded: [...reasons.entries()].map(([why, count]) => ({ why, count }))
      .sort((a, b) => b.count - a.count),
    cap: CATALOGUE_CAP,
  };
}

/* ---- the catalogue the model sees ---------------------------------------- */

/** One parameter, in the compact notation the prompt explains once. */
function paramSig(f) {
  const req = f.req ? "*" : "";
  if (f.t === "sel" && Array.isArray(f.o) && f.o.length) {
    /* Enums are worth their characters: they stop the model inventing
       "overwrite_if_newer" for a field with three legal values. Truncated,
       because the model picker has sixty entries and they are not choices
       the model should be making from memory. */
    const opts = f.o.slice(0, 6).map(String);
    return f.k + req + "[" + opts.join("|") + (f.o.length > 6 ? "|…" : "") + "]";
  }
  if (f.t === "num") return f.k + req + "#";
  if (f.t === "check") return f.k + req + "?";
  if (f.t === "pick") return f.k + req + "[id, leave empty for a new one]";
  return f.k + req;
}

/** One node type, on one line. */
function entryLine(type, def) {
  const bits = [type, def.name, def.does];
  const what = String(def.desc || def.why || "").replace(/\s+/g, " ").trim();
  bits.push(what.length > 130 ? what.slice(0, 130) + "…" : what);
  const params = (def.params || []).map(paramSig).join(", ");
  bits.push(params || "no parameters");
  const outs = (def.outs || []).map((p) => p.id);
  const ins = (def.ins || []).map((p) => p.id);
  /* Ports are only mentioned when they are not the ordinary single `main` pair.
     Naming them on all 136 entries would triple the catalogue to restate a
     default. */
  if (outs.join() !== "main" || ins.join() !== "main") {
    bits.push("ports in=" + (ins.join("/") || "none") + " out=" + (outs.join("/") || "none"));
  }
  return bits.join(" | ");
}

/** Word overlap with the request. Crude on purpose — it only has to rank. */
function relevance(text, words) {
  const hay = text.toLowerCase();
  let score = 0;
  for (const w of words) if (hay.indexOf(w) >= 0) score++;
  return score;
}

/**
 * Choose which node types this request gets to see.
 *
 * @returns {{lines:Array<string>, sent:number, targetableCount:number, ranked:boolean}}
 */
export function catalogueFor(cat, request) {
  const eligible = Object.keys(cat).filter((type) => targetable(type, cat[type]).ok);

  const always = eligible.filter((t) => ALWAYS.test(t)).sort();
  const rest = eligible.filter((t) => !ALWAYS.test(t)).sort();

  let chosen = always.concat(rest);
  let ranked = false;

  if (chosen.length > CATALOGUE_CAP) {
    ranked = true;
    const words = String(request || "").toLowerCase()
      .split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    const scored = rest.map((type) => {
      const d = cat[type];
      return {
        type,
        score: relevance([type, d.name, d.desc, d.g, d.why].join(" "), words),
      };
    });
    /* Stable within a score band: alphabetical. An arbitrary tie-break would
       make the same request produce a different catalogue on every press, and
       "it worked yesterday" is not a bug anyone can chase. */
    scored.sort((a, b) => (b.score - a.score) || a.type.localeCompare(b.type));
    chosen = always.concat(scored.slice(0, Math.max(0, CATALOGUE_CAP - always.length)).map((s) => s.type));
  }

  return {
    lines: chosen.map((type) => entryLine(type, cat[type])),
    sent: chosen.length,
    targetableCount: eligible.length,
    ranked,
  };
}

/* ---- the prompt ---------------------------------------------------------- */

export function buildPrompt(request, cat) {
  const c = catalogueFor(cat, request);
  const text =
    "You lay out automation graphs for a desktop app. A person described what they want; " +
    "produce the graph.\n\n" +

    "CATALOGUE — the only node types that exist. Format:\n" +
    "  type | name | what it does | description | parameters | ports (only when unusual)\n" +
    "  A parameter marked * is required. [a|b] lists the legal values. # is a number, ? is a boolean.\n\n" +
    c.lines.join("\n") + "\n\n" +

    "RULES\n" +
    "1. Use ONLY type strings copied exactly from the catalogue. Never invent one. If the request " +
    "needs something that is not there, leave that step out and say so in notes.\n" +
    "2. Exactly one node whose column says `start`, and it comes first.\n" +
    "3. Fill in every required parameter you can. Where the person did not say — a path, a URL, " +
    "a directory — leave it empty rather than inventing a plausible one. Empty is a question the " +
    "editor will ask them; invented is a wrong answer they will not notice.\n" +
    "4. {{main}} inside a parameter means the value from the node wired into this one. " +
    "{{main.body}} walks into it. Use it to pass values along — it is how the graph flows.\n" +
    "5. Prefer the fewest nodes that do the job. A graph a person can read beats a thorough one.\n" +
    "6. Node ids are short lowercase slugs you choose, unique within the graph.\n\n" +

    "Reply with JSON only — no prose, no code fences:\n" +
    '{"name":"short name for the workflow",\n' +
    ' "nodes":[{"id":"slug","type":"exact.type.from.catalogue","params":{"key":"value"}}],\n' +
    ' "edges":[{"from":"slug","fromPort":"main","to":"slug","toPort":"main"}],\n' +
    ' "notes":"anything you could not build, and why — one or two sentences, or empty"}\n\n' +

    "THE REQUEST\n" + String(request || "").slice(0, 4000);

  return { text, catalogue: c };
}

/* ---- reading the reply --------------------------------------------------- */

/**
 * Pull the JSON object out of whatever the model said.
 *
 * Models fence their JSON even when told not to, and some prepend a sentence.
 * Both are recoverable and neither is worth failing a request over — but a
 * reply with no object in it at all IS a failure, and says so.
 */
export function parseReply(text) {
  const raw = String(text || "").trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1].trim() : raw;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("The model did not return a graph. It said: " + raw.slice(0, 200));
  }
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch (e) {
    throw new Error("The model's reply was not valid JSON (" + e.message + ").");
  }
}

/* ---- checking it against what exists ------------------------------------- */

const slug = (s) => String(s || "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");

/** Coerce one value onto the field the palette declares. `null` means reject. */
function coerce(f, v) {
  if (v === undefined || v === null) return null;
  switch (f.t) {
    case "check":
      return v === true || v === "true" || v === 1 || v === "1";
    case "num": {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    }
    case "sel": {
      const s = String(v);
      return (f.o || []).some((o) => String(o) === s) ? s : null;
    }
    case "pick": {
      /* The model cannot know a document id, and a wrong one points at
         somebody's real document. Only an id that is genuinely on the list
         survives; anything else falls back to the field's empty meaning, which
         for a picker with `empty` is "make a new one". */
      const s = String(v);
      return (f.o || []).some((o) => String(o.v) === s) ? s : null;
    }
    case "json":
      if (typeof v === "string") {
        try { JSON.parse(v); return v; } catch { return null; }
      }
      return JSON.stringify(v);
    default:
      return typeof v === "object" ? JSON.stringify(v) : String(v);
  }
}

/** Longest-path layering, so a generated graph arrives readable. */
function layout(nodes, edges) {
  const depth = new Map(nodes.map((n) => [n.id, 0]));
  const lim = nodes.length;
  for (let i = 0; i <= lim; i++) {
    let moved = false;
    for (const e of edges) {
      if (!depth.has(e.from) || !depth.has(e.to)) continue;
      if (depth.get(e.to) < depth.get(e.from) + 1 && depth.get(e.from) + 1 <= lim) {
        depth.set(e.to, depth.get(e.from) + 1);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const rows = new Map();
  for (const n of nodes) {
    const d = depth.get(n.id) || 0;
    const row = rows.get(d) || 0;
    rows.set(d, row + 1);
    n.x = 80 + d * 300;
    n.y = 120 + row * 150;
  }
}

/**
 * Turn whatever the model returned into a definition this app can hold.
 *
 * Everything here is subtractive. Nothing is invented: a node with an unknown
 * type is removed, a parameter the node does not declare is removed, an edge
 * with a missing end is removed — and each removal is a line in `notes`, which
 * the review banner shows. The user sees what the model asked for and what
 * survived contact with the real catalogue.
 *
 * @returns {{name, nodes, edges, notes, problems, errors, warnings}}
 */
export function assemble(reply, cat) {
  const notes = [];
  const nodes = [];
  const idMap = new Map();
  const used = new Set();

  for (const rn of Array.isArray(reply.nodes) ? reply.nodes : []) {
    const type = String(rn && rn.type || "").trim();
    const def = cat[type];
    if (!def) {
      notes.push('Dropped "' + (rn && rn.id || type || "a node") +
                 '" — nothing installed provides a node type called "' + type + '".');
      continue;
    }

    let id = slug(rn.id) || ("n" + (nodes.length + 1));
    while (used.has(id)) id = id + "-" + (nodes.length + 1);
    used.add(id);
    if (rn.id) idMap.set(String(rn.id), id);

    /* Declared defaults first, then whatever the model supplied that the node
       actually accepts. A field the model ignored keeps the palette's default
       rather than becoming undefined. */
    const data = {};
    for (const f of def.params || []) if (f.d !== undefined && f.d !== "") data[f.k] = f.d;

    const supplied = (rn.params && typeof rn.params === "object") ? rn.params
      : (rn.data && typeof rn.data === "object") ? rn.data : {};
    for (const key of Object.keys(supplied)) {
      const f = (def.params || []).find((x) => x.k === key);
      if (!f) {
        notes.push(def.name + ' has no parameter called "' + key + '" — it was left out.');
        continue;
      }
      const v = coerce(f, supplied[key]);
      if (v === null) {
        notes.push(def.name + ': "' + String(supplied[key]).slice(0, 40) +
                   '" is not a legal value for "' + f.l + '" — the default was kept.');
        continue;
      }
      data[f.k] = v;
    }

    nodes.push({ id, type, x: 0, y: 0, data });
  }

  /* ---- edges, one at a time, refusing anything that does not fit --------- */

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = [];
  const reach = new Map(nodes.map((n) => [n.id, new Set()]));

  const canReach = (from, to) => {
    const seen = new Set();
    const stack = [from];
    while (stack.length) {
      const cur = stack.pop();
      if (cur === to) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const nxt of reach.get(cur) || []) stack.push(nxt);
    }
    return false;
  };

  let n = 0;
  for (const re of Array.isArray(reply.edges) ? reply.edges : []) {
    const from = byId.get(idMap.get(String(re && re.from)) || slug(re && re.from));
    const to = byId.get(idMap.get(String(re && re.to)) || slug(re && re.to));
    if (!from || !to || from === to) {
      notes.push("Dropped a connection between " + (re && re.from) + " and " + (re && re.to) +
                 " — one of those nodes is not in the graph.");
      continue;
    }
    const fd = cat[from.type];
    const td = cat[to.type];
    let fromPort = String(re.fromPort || re.out || "main");
    let toPort = String(re.toPort || re.in || "main");
    if (!(fd.outs || []).some((p) => p.id === fromPort)) {
      const fallback = (fd.outs || [])[0];
      if (!fallback) { notes.push(fd.name + " has no outputs, so a connection from it was dropped."); continue; }
      notes.push(fd.name + ' has no output called "' + fromPort + '" — used "' + fallback.id + '" instead.');
      fromPort = fallback.id;
    }
    if (!(td.ins || []).some((p) => p.id === toPort)) {
      const fallback = (td.ins || [])[0];
      if (!fallback) { notes.push(td.name + " takes no input, so a connection into it was dropped."); continue; }
      notes.push(td.name + ' has no input called "' + toPort + '" — used "' + fallback.id + '" instead.');
      toPort = fallback.id;
    }
    if (edges.some((e) => e.from === from.id && e.fromPort === fromPort && e.to === to.id && e.toPort === toPort)) {
      continue;
    }
    /* A loop would make the graph unrunnable — the executor refuses cycles —
       so the edge that closes one is dropped here rather than shipped as an
       error the user has to diagnose. Checked BEFORE the duplicate-input rule
       below, because a back-edge is usually both, and "it would have made a
       loop" is the diagnosis that explains what the model was thinking. */
    if (canReach(to.id, from.id)) {
      notes.push("Dropped the connection from " + fd.name + " back to " + td.name +
                 " — it would have made a loop.");
      continue;
    }
    /* One value arrives at one input. A second edge into the same port does not
       combine — it replaces, silently — so it is dropped here rather than
       shipped as a graph that quietly discards a branch. */
    if (edges.some((e) => e.to === to.id && e.toPort === toPort)) {
      notes.push("Dropped a second connection into " + td.name + ' "' + toPort +
                 '" — an input takes one value. Wire the other through Merge if both are wanted.');
      continue;
    }
    reach.get(from.id).add(to.id);
    edges.push({ id: "e-gen-" + (++n), from: from.id, fromPort, to: to.id, toPort });
  }

  layout(nodes, edges);

  if (typeof reply.notes === "string" && reply.notes.trim()) {
    notes.unshift(reply.notes.trim().slice(0, 500));
  }

  /* The same validator the editor uses. Reported, never auto-corrected: a
     missing path is a question for the person, and filling it in from here
     would be inventing exactly what rule 3 of the prompt forbids. */
  const v = validateGraph({ nodes, edges }, cat);

  return {
    name: String(reply.name || "Generated workflow").slice(0, 120),
    nodes,
    edges,
    notes,
    problems: v.problems,
    errors: v.errors,
    warnings: v.warnings,
  };
}
