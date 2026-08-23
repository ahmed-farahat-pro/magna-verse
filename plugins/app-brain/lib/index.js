import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { defineTool } from "@deepseek-ai/dsh-tools";

import { makeService } from "./service.js";

/**
 * Brain — retrieval and memory for the whole desktop.
 *
 * ── What this plugin is, and what it deliberately is not ────────────────────
 * It is a forwarder, a tap and a host for the UI. It holds NO retrieval logic:
 * no chunking, no embedding, no ranking, no graph traversal. All of that is in
 * `services/brain`, behind HTTP.
 *
 * That is not tidiness. It is what lets the service be rewritten, re-indexed,
 * or moved onto different hardware without the desktop noticing — and the
 * moment someone adds "just cache the top-k here", it stops being true.
 *
 * ── The tap ─────────────────────────────────────────────────────────────────
 * `os.watch()` fires on every registry and action change across every installed
 * app. One subscription is what makes "record everything" true: the Brain does
 * not integrate with Mail, Docs and Code one at a time.
 *
 * It also fires constantly, which is the trap. A busy desktop produces actions
 * continuously and forwarding each one is a request per event. Everything is
 * batched, and the batch is dropped rather than queued when the service is
 * down — an action log is worth having, and it is not worth stalling the
 * desktop for.
 *
 * @module @magna/app-brain
 */

export const name = "magna-app-brain";
export const inject = ["magnaOS", "tools", "storageDomain"];

const HERE = dirname(fileURLToPath(import.meta.url));

/* How long actions accumulate before one POST. Long enough that typing does not
   generate traffic, short enough that the Behaviour view feels current. */
const BATCH_MS = 4000;
const BATCH_MAX = 200;

export async function apply(ctx) {
  const os = ctx.magnaOS;
  const svc = makeService();

  /* ---- the tap ---------------------------------------------------------
     Buffered here, flushed on a timer. `seen` dedupes: os.watch fires on the
     whole snapshot, so the same action appears in consecutive notifications
     until it falls out of the window. */
  let buffer = [];
  const seen = new Set();
  let flushTimer = null;
  let lastDown = 0;

  function remember(action) {
    /* Actions carry no id of their own, so identity is what they are plus
       when. Without this the same action is stored on every notification for
       as long as it stays in the recent window. */
    const key = [action.at, action.appId, action.verb, action.target].join("|");
    if (seen.has(key)) return;
    seen.add(key);
    if (seen.size > 4000) seen.clear();
    buffer.push(action);
    if (buffer.length >= BATCH_MAX) flush();
  }

  async function flush() {
    if (!buffer.length) return;
    const batch = buffer;
    buffer = [];
    try {
      await svc.post("/actions", { actions: batch }, { timeoutMs: 8000 });
    } catch (e) {
      /* Dropped, not requeued, and logged at most once a minute. The action
         log is a nice-to-have; blocking the desktop or growing an unbounded
         retry buffer to protect it would be the wrong trade. */
      if (Date.now() - lastDown > 60000) {
        lastDown = Date.now();
        console.warn("[brain] action batch dropped — " + e.message.split("\n")[0]);
      }
    }
  }

  /* `_notify` calls every watcher with NO ARGUMENTS — the callback is a signal
     that something changed, not a delivery of what changed. Reading
     `os.recentActions` is how the OS's own activity journal does it, and
     assuming a snapshot argument is why this tap recorded nothing at all on the
     first attempt: the callback fired correctly every time and `snapshot` was
     always undefined. */
  const stopWatching = os.watch(() => {
    for (const a of os.recentActions || []) remember(a);
    if (!flushTimer) {
      flushTimer = setTimeout(() => { flushTimer = null; flush(); }, BATCH_MS);
    }
  });

  ctx.effect(() => () => {
    stopWatching();
    if (flushTimer) clearTimeout(flushTimer);
    flush();
  }, "brain: stop the action tap");

  /* ---- a daily summary ---------------------------------------------------
     The action log is not embedded — "what did I do Tuesday" is a WHERE clause,
     and embedding thousands of near-identical rows would dilute retrieval. One
     paragraph per day IS embedded, and it is the vector that answers "what was
     I working on when this changed". */
  const daily = setInterval(() => {
    svc.post("/summarise", {}).catch(() => {});
  }, 60 * 60 * 1000);
  ctx.effect(() => () => clearInterval(daily), "brain: stop the daily summary");

  /* ---- the agent's own way in ------------------------------------------
     Registered here rather than returned in `contributes`, because
     `contributes.tools` is a list of NAMES for the manifest — the real
     registration is this call, which is how every other app does it.

     It fails LOUDLY when the service is down. A tool that returns "no results"
     during an outage teaches the model to answer from memory instead, and
     nothing downstream can tell that retrieval never happened. */
  ctx.effect(() => ctx.tools.register(defineTool({
    name: "brain_search",
    description:
      "Search the user's own indexed documents, mail and notes. Returns passages with a " +
      "citation for each. Use this before answering any question about the user's work, " +
      "projects, contracts or history — you do not know these from training.",
    parameters: {
      q: { type: "string", required: true, description: "The question, in the user's own words." },
      k: { type: "number", description: "How many passages to return. Default 8." },
      collection: {
        type: "string",
        description:
          "Which corpus to search. Omit for everything the desktop has indexed. " +
          "Use \"company\" for the shared, authoritative documents — contracts, " +
          "specifications, approved procedures — when the answer must be one the " +
          "company stands behind rather than something found in a scratch file.",
      },
      where: {
        type: "json",
        description:
          "Optional metadata filter, e.g. {\"status\":\"current\"} or " +
          "{\"doc_type\":\"contract\"}. Use {\"status\":\"current\"} whenever the " +
          "answer must not come from a superseded revision — two revisions of one " +
          "document are near-identical in wording and retrieval cannot tell them apart.",
      },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: true,
        properties: { ok: { type: "boolean" }, error: { type: "string" }, hits: { type: "json" } },
      },
      render: (_a, v) => [{
        type: "text",
        text: v.ok
          ? ((v.answerable && v.answerable.weak
              ? "NOTE: no passage stands out from the rest, so these may not answer "
                + "the question. Say so rather than assembling an answer from them.\n\n"
              : "")
             + (v.hits || []).map((h, i) =>
              "[" + (i + 1) + "] " + (h.title || h.source) +
              (h.heading ? " › " + h.heading : "") +
              /* A superseded passage reads as authoritative unless it is
                 labelled where the model will actually see it. */
              (h.meta && h.meta.status && h.meta.status !== "current"
                ? "  [" + h.meta.status.toUpperCase() + "]" : "") +
              "\n" + h.text).join("\n\n")
             || "No passages matched.")
          : "Retrieval failed — do NOT answer from memory: " + v.error,
      }],
    },
    async execute(args) {
      try {
        const r = await svc.post("/query",
          { q: args.q, k: args.k || 8, graph: false, where: args.where || null,
            collection: args.collection || null },
          { timeoutMs: 60000 });
        return { ok: true, hits: r.hits, answerable: r.answerable || null, error: "" };
      } catch (e) {
        return { ok: false, hits: [], error: e.message };
      }
    },
    presentCall: (args) => ({
      card: "generic", title: "Brain · " + String(args.q).slice(0, 60),
      kind: "other", rawInput: args,
    }),
  })), "brain: register brain_search");

  /* ---- the command handler ----------------------------------------------
     Every case is a forward. There is deliberately no retrieval logic here —
     see the note at the top of this file. */
  async function invoke(command, args = {}) {
    switch (command) {
      case "ask":
        return svc.post("/query", {
          q: String(args.q || ""),
          collection: args.collection || null,
          k: args.k || null,
          hops: args.hops == null ? 1 : args.hops,
          graph: args.graph !== false,
          /* These three were dropped on the floor until an audit went looking.
             The service has supported all of them for a while and nothing in
             the desktop could reach them — `where` in particular, which is the
             only thing that reliably keeps a superseded revision out of an
             answer and was measured taking those cases from 66.7% to 100%.
             A feature the UI cannot call is a feature that does not exist. */
          where: args.where || null,
          rerank: args.rerank == null ? null : !!args.rerank,
          candidates: args.candidates || null,
        }, { timeoutMs: 60000 });

      case "ingest": {
        const source = String(args.source || "").trim();
        if (!source) throw new Error("brain: ingest needs a source path");
        // reindex re-embeds a file whose bytes have NOT changed. The content
        // hash guards the file, not the pipeline, so after a chunker or model
        // change an already-indexed document would otherwise keep its old
        // chunks forever.
        const reindex = !!args.reindex;
        const r = await svc.post("/ingest", {
          source, collection: args.collection || null, reindex,
          /* Applied over whatever the documents declare in their own front
             matter, so a bulk import that knows these are all superseded
             wins over a file that forgot to say so. */
          meta: args.meta || null,
        });
        os.observe({
          appId: "brain", verb: reindex ? "reindex" : "ingest", target: source,
          summary: (reindex ? "re-embedding " : "queued ")
            + (r.queued || 0) + " document(s) for indexing",
        });
        return r;
      }

      case "graph":
        return svc.get("/graph", {
          ...(args.collection ? { collection: args.collection } : {}),
          ...(args.node ? { node: args.node } : {}),
          hops: args.hops || 2,
          limit: args.limit || 400,
        });

      case "documents":
        return svc.get("/documents", args.collection ? { collection: args.collection } : {});

      case "forget": {
        const r = await svc.post("/forget", {
          documentId: args.documentId || null,
          source: args.source || null,
        });
        os.observe({
          appId: "brain", verb: "forget", target: args.source || args.documentId,
          summary: "removed from the index, with its chunks, vectors and relations",
        });
        return r;
      }

      case "company": {
        /* The folder behind the Company Knowledge switch. `sync` walks it now
           instead of waiting for the timer — idempotent, so it is safe to
           press repeatedly, which people will. */
        if (args.sync) {
          const r = await svc.post("/company/sync", {}, { timeoutMs: 60000 });
          os.observe({
            appId: "brain", verb: "sync", target: r.folder,
            summary: "queued " + (r.queued || 0) + " company document(s)",
          });
          return r;
        }
        return svc.get("/company");
      }

      case "health":
        /* The one command that must never throw: it is what the UI calls to
           find out whether everything else will work, and a UI that cannot
           even ask cannot explain why. */
        try { return { up: true, ...(await svc.get("/health")) }; }
        catch (e) { return { up: false, error: e.message, base: svc.base }; }

      case "collections": {
        /* Creating one was unreachable from the desktop: POST /collections
           exists on the service and nothing here called it, so a second
           collection could only be made with curl. That matters because
           holding a fixed corpus apart from live data is the whole reason the
           endpoint exists. */
        const name = String(args.name || "").trim();
        if (name) {
          const made = await svc.post("/collections", {
            name,
            residency: args.residency || "private",
            extract_graph: !!args.extract_graph,
          });
          os.observe({
            appId: "brain", verb: "create", target: name,
            summary: made.created ? "created collection " + name
                                  : "collection " + name + " already existed",
          });
          return made;
        }
        const h = await svc.get("/health");
        return { collections: h.collections || [] };
      }

      default:
        throw new Error("brain: unknown command " + command);
    }
  }

  os.registerApp({
    id: "brain",
    name: "Brain",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-brain",
    icon: "i-brain",
    tile: "g-brain",
    window: { w: 1180, h: 760, minW: 820, minH: 520, multi: false },
    placement: { dock: true, desktop: true, order: 16 },
    aliases: ["brain", "rag", "search", "memory", "knowledge", "graph", "index", "recall"],
    permissions: { grant: ["fs:read"], deny: ["net:egress"] },
    contributes: {
      commands: ["ask", "ingest", "graph", "documents", "forget", "health", "collections",
                 "company"],
      /* `health` is polled by every open Brain window and `graph` redraws with
         it. Journalling a poll fills the activity log with the fact that a
         window is open — this exact class of bug once filled 492 of 500
         entries with an app reading itself. */
      readOnly: ["ask", "graph", "documents", "health", "collections"],
      tools: ["brain_search"],
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  const up = await svc.up();
  console.log(
    "[app-brain] layer 3 registered - 7 commands, 1 tool, action tap live; " +
    (up ? "service up at " + svc.base : "service NOT reachable at " + svc.base +
          " (the app will say so rather than showing an empty brain)"),
  );
}
