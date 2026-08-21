/**
 * What is wrong with this graph, and which node it is wrong on.
 *
 * The old failure mode was: draw a graph, press Run, watch four nodes go green
 * and the fifth go red with "sys.write: no path". By then something had already
 * happened — a model call was paid for, a file was read — and the message named
 * a node TYPE, of which the canvas might hold three.
 *
 * So the same checks run before anything executes, and every problem carries
 * the node id. The editor uses that to select and centre the offending node;
 * the generator uses it to report what the model got wrong instead of quietly
 * placing a graph that cannot run.
 *
 * This is the ONLY implementation. The browser calls it through the `validate`
 * command rather than keeping a second copy, because a second copy is a second
 * thing to keep in step with the palette — and the palette changes whenever a
 * plugin is installed.
 *
 * @module @magna/app-workflow/validate
 */

import { topo } from "./run.js";

/** Severity. An `error` will fail or misbehave; a `warn` is probably a mistake. */
const ERROR = "error";
const WARN = "warn";

/** `{{main}}` and `{{main.a.b}}` — the input scope, never a node id. */
const INPUT_HEADS = new Set(["main", "item", "a", "b", "true", "false", "done", "trigger"]);

const REF_RE = /\{\{\s*([\w.$-]+)\s*\}\}/g;

/**
 * Check a graph against the live catalogue.
 *
 * @param workflow {{nodes:Array, edges:Array}} — the definition, not the picture.
 * @param cat       the palette, as `buildPalette` returns it.
 * @returns {{problems:Array, errors:number, warnings:number}}
 */
export function validateGraph(workflow, cat) {
  const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
  const edges = Array.isArray(workflow.edges) ? workflow.edges : [];
  const problems = [];

  const byId = new Map();
  for (const n of nodes) byId.set(n.id, n);

  /** What to call a node in a message. The user's word for it, then the type. */
  const nameOf = (n) => {
    const def = cat[n.type];
    return def ? def.name : n.type;
  };

  const add = (level, nodeId, message, extra) =>
    problems.push({ level, nodeId: nodeId || null, message, ...(extra || {}) });

  /* ---- per node -------------------------------------------------------- */

  const triggers = [];

  for (const n of nodes) {
    const def = cat[n.type];

    if (!def) {
      /* The most important message in this file. A workflow saved when Mail was
         installed and opened after it was removed must say so HERE, not by
         failing halfway through a run that has already sent something. */
      add(ERROR, n.id, '"' + n.type + '" is not installed, so this node cannot run.',
          { type: n.type, fix: "Install the plugin that provided it, or delete the node." });
      continue;
    }

    if (def.unavailable) {
      add(ERROR, n.id, nameOf(n) + ": " + def.unavailable, { type: n.type });
    }

    if (def.does === "start") triggers.push(n);

    const data = n.data || {};
    for (const f of def.params || []) {
      const v = data[f.k];
      const blank = v === undefined || v === null || String(v).trim() === "";

      if (f.req && blank) {
        /* Named by label, not by key: the inspector shows "Command", the schema
           calls it `command`, and a message about `command` sends people
           looking for a field that is not on screen under that name. */
        add(ERROR, n.id, nameOf(n) + ' needs "' + f.l + '".', { type: n.type, param: f.k });
        continue;
      }
      if (blank) continue;

      if (f.t === "json") {
        try {
          JSON.parse(typeof v === "string" ? v : JSON.stringify(v));
        } catch (e) {
          add(ERROR, n.id, nameOf(n) + ': "' + f.l + '" is not valid JSON — ' + e.message,
              { type: n.type, param: f.k });
        }
      }

      if (f.t === "sel" && Array.isArray(f.o) && f.o.length && f.o.indexOf(String(v)) < 0) {
        add(WARN, n.id, nameOf(n) + ': "' + String(v) + '" is not one of the choices for "' + f.l + '".',
            { type: n.type, param: f.k });
      }

      /* A `{{ref}}` pointing at nothing interpolates to an empty string, which
         is how an empty file gets written and reported as a success. */
      if (typeof v === "string" && v.indexOf("{{") >= 0) {
        REF_RE.lastIndex = 0;
        let m;
        while ((m = REF_RE.exec(v))) {
          const head = m[1].split(".")[0];
          if (INPUT_HEADS.has(head) || byId.has(head)) continue;
          add(WARN, n.id,
              nameOf(n) + ' refers to {{' + m[1] + '}} in "' + f.l + '", and there is no node with that id.',
              { type: n.type, param: f.k });
        }
      }
    }
  }

  /* ---- edges ------------------------------------------------------------ */

  /* Which input ports already have something arriving. A second connection into
     one input is not a merge — the executor resolves an input to ONE value, so
     the second edge silently replaces the first. `logic.merge` exists precisely
     because that is the operation people meant. */
  const landing = new Map();

  for (const e of edges) {
    const from = byId.get(e.from);
    const to = byId.get(e.to);
    if (!from || !to) {
      /* Anchored on whichever end exists, so the canvas has something to
         highlight rather than a message floating free of the picture. */
      add(ERROR, from ? e.from : (to ? e.to : null),
          "A connection points at a node that is no longer here.", { edgeId: e.id });
      continue;
    }
    const fd = cat[from.type];
    const td = cat[to.type];
    if (fd && !(fd.outs || []).some((p) => p.id === (e.fromPort || "main"))) {
      add(ERROR, e.from,
          nameOf(from) + ' has no output called "' + (e.fromPort || "main") + '" any more.',
          { edgeId: e.id });
    }
    if (td && !(td.ins || []).some((p) => p.id === (e.toPort || "main"))) {
      add(ERROR, e.to,
          nameOf(to) + ' has no input called "' + (e.toPort || "main") + '" any more.',
          { edgeId: e.id });
    }

    const slot = e.to + "|" + (e.toPort || "main");
    if (landing.has(slot)) {
      const other = byId.get(landing.get(slot));
      add(WARN, e.to,
          "Two things feed the same input on " + nameOf(to) + ", so only one of them arrives." +
          /* Not suggested to a Merge node, which is the thing being suggested.
             Advice that names the node you are already standing on reads as a
             bug in the checker, and people stop reading the rest of the list. */
          (to.type === "logic.merge" ? " Wire the second one to its other input." : " Use Merge if you want both."),
          { edgeId: e.id, other: other ? other.id : null });
    } else {
      landing.set(slot, e.from);
    }
  }

  /* ---- shape ------------------------------------------------------------ */

  if (nodes.length) {
    if (!triggers.length) {
      add(WARN, null, "Nothing starts this workflow. Add a trigger — Manual is fine.");
    } else if (triggers.length > 1) {
      /* Not an error: the executor runs every zero-indegree node, so two
         triggers is two starting points and does work. It is almost never what
         somebody meant, and the second one is the one to name. */
      for (const t of triggers.slice(1)) {
        add(WARN, t.id, nameOf(t) + " is a second starting point. Most workflows want one.");
      }
    }

    const fed = new Set(edges.map((e) => e.to));
    for (const n of nodes) {
      const def = cat[n.type];
      if (!def || def.does === "start") continue;
      if (!fed.has(n.id)) {
        add(WARN, n.id,
            nameOf(n) + " has nothing wired into it, so it runs with no input.");
        continue;
      }
      /* A node with two inputs and one of them empty is the commonest silent
         half-failure on this canvas: Merge with only `a` connected returns `a`
         and looks like it worked. Only checked on multi-input nodes, because a
         single unwired `main` is already covered above. */
      if ((def.ins || []).length > 1) {
        for (const p of def.ins) {
          if (!landing.has(n.id + "|" + p.id)) {
            add(WARN, n.id,
                nameOf(n) + ' has nothing connected to its "' + (p.label || p.id) + '" input.');
          }
        }
      }
    }

    /* Kahn's leftovers. The executor already refuses these; saying which nodes
       are in the loop is the part it cannot do once it is running. */
    const { cyclic } = topo(nodes, edges);
    for (const id of cyclic) {
      const n = byId.get(id);
      add(ERROR, id, (n ? nameOf(n) : id) + " is in a loop — it waits on something that waits on it.");
    }
  }

  /* Errors first: the list is read top-down and a warning above an error sends
     someone to fix the wrong thing. */
  problems.sort((a, b) => (a.level === b.level ? 0 : a.level === ERROR ? -1 : 1));

  return {
    problems,
    errors: problems.filter((p) => p.level === ERROR).length,
    warnings: problems.filter((p) => p.level === WARN).length,
  };
}
