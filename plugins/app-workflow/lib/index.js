import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { openStore, parseWorkflow } from "./store.js";
import { buildPalette, DOES } from "./palette.js";
import { createLibrary } from "./library.js";
import { validateGraph } from "./validate.js";
import { listTemplates, buildTemplate } from "./templates.js";
import { buildPrompt, parseReply, assemble, coverage } from "./generate.js";
import { Run } from "./run.js";
import { parseCron, newToken, startScheduler, webhookAllowed } from "./triggers.js";
import { timingSafeEqual, createHash } from "node:crypto";

/**
 * Workflow — a layer-3 app plugin.
 *
 * The Console's Workflow app drew a real graph and ran a fake. Its `runGraph`
 * was an animation: `dur` was a displayed latency nobody measured, and the item
 * counts came from a `base` constant multiplied by a per-node `ratio`. The only
 * honest thing in it was the approval gate on writes, which is kept and made
 * load-bearing.
 *
 * Execution lives on the host rather than in the browser because a workflow has
 * to be able to run when no browser is open — a schedule that only fires while
 * a tab is focused is not a schedule.
 *
 * @module @magna/app-workflow
 */

export const name = "magna-app-workflow";

/**
 * `magnaOS` for registration, `tools` for the palette and tool dispatch,
 * `storageDomain` for durable definitions.
 *
 * All three are hard requirements. Without the tool registry there is no
 * palette, and a palette that guessed would be exactly the dummy data this
 * replaces. Without durable storage a scheduled workflow would not survive the
 * restart between being written and being due.
 *
 * Cordis enforces this list — reading `ctx.storageDomain` without declaring it
 * throws "cannot get property without inject", which is how the first version
 * of this plugin silently fell back to memory. Declaring a service that is NOT
 * mounted is the opposite failure (the plugin waits forever and never
 * activates, the way `workflowEngine` would), so each was checked against the
 * web profile's composition first: `storage-domain` is inserted at the root
 * plane with `backend: json` and is not disabled.
 *
 * `llm` and `codeRuntime` are deliberately NOT injected. Both are optional
 * capabilities — a composition without them should still get a working
 * workflow app with everything else — so they are resolved defensively at call
 * time and their nodes report honestly when they are absent.
 */
export const inject = ["magnaOS", "tools", "storageDomain"];

const HERE = dirname(fileURLToPath(import.meta.url));

/** How long an unanswered approval waits before the run gives up. */
const APPROVAL_TIMEOUT_MS = 10 * 60 * 1000;

/* U+2028 and U+2029 are legal inside a JSON string but are LINE TERMINATORS in
   JavaScript source, so a value carrying one breaks any program it is spliced
   into. They are built from their code points rather than written literally
   because a raw U+2028 in a regex literal is itself a syntax error — this file
   would not parse. */
const LINE_SEP = String.fromCharCode(0x2028);
const PARA_SEP = String.fromCharCode(0x2029);

let seq = 0;
const nextId = (p) => p + Date.now().toString(36) + "-" + (++seq).toString(36);

export async function apply(ctx) {
  const os = ctx.magnaOS;
  const store = await openStore(ctx);

  /**
   * The library, in Postgres, per workspace.
   *
   * `store` is no longer where a workflow lives — it is where THIS MACHINE
   * keeps a copy of one. A workflow took an afternoon to draw and should be on
   * every machine its author signs in from, which by the test in
   * `os/lib/data.js` puts it in `app.documents` under app_id "workflow".
   *
   * Null when the deployment has no database, and unused when nobody is signed
   * in. Both cases fall back to the storage domain and say so in the UI rather
   * than throwing — a developer with no Postgres must still get a working app.
   */
  const library = createLibrary(os);

  ctx.effect(() => () => { store.close().catch(() => {}); }, "app-workflow: close storage domain");

  /* Live runs, by run id. A run is in memory while it executes and in the
     store once it finishes; the browser reads both through `runStatus`. */
  const live = new Map();

  /* ---- optional services ------------------------------------------------
     Resolved through ctx.get rather than inject, so their absence degrades one
     node type instead of preventing the whole app from activating. */
  function optional(key) {
    try { return ctx.get ? ctx.get(key) : null; } catch { return null; }
  }

  /* ---- where a workflow lives -------------------------------------------
     Two stores, and the split is not arbitrary. Postgres holds the LIBRARY:
     the definitions a person owns, which follow them between machines. The
     storage domain holds two things that are properly machine-local — the run
     history, which is a log of what happened on this box, and a mirror of every
     definition, which is the only reason a schedule can fire.

     That mirror is the load-bearing detail. Every method on `library` needs
     `caller.jwt`, and a 06:00 cron tick has no caller and no session. So the
     graph is copied locally whenever a person saves, approves or runs it, and
     the scheduler and the webhook read the copy. */

  /** The library, if there is a database AND somebody signed in to reach it. */
  const pg = (caller) => (library && library.usable(caller) ? library : null);

  /** What the UI should say about where things are being kept. */
  function storeInfo(caller) {
    const on = !!pg(caller);
    return {
      kind: on ? "postgres" : "local",
      durable: on ? true : store.durable,
      workspaceId: on ? caller.workspaceId : null,
      where: on
        ? "Your workspace, in Postgres. This machine keeps a copy as well, so a schedule can " +
          "still fire when nobody is signed in."
        : os.data
          ? "This machine only — no one is signed in, so there is no workspace to file these under."
          : store.durable
            ? "This machine only — this deployment has no database."
            : "In memory only. Durable storage could not be opened, so these will be lost on restart.",
    };
  }

  /**
   * Copy a definition into the local store.
   *
   * Failure is logged and swallowed on purpose: losing the mirror costs the
   * ability to run this workflow unattended on THIS machine, which is worth a
   * line in the log and is not worth failing a save that already succeeded in
   * the place the definition actually lives.
   */
  async function mirror(wf) {
    try { await store.put(wf); }
    catch (e) { console.error("[app-workflow] could not mirror " + wf.id + " locally: " + e.message); }
  }

  /** One workflow, from wherever this caller's workflows are kept. */
  async function readWf(id, caller) {
    const L = pg(caller);
    if (L) return parseWorkflow(await L.read(caller, id));
    const w = store.get(id);
    if (!w) throw new Error('workflow: no workflow "' + id + '"');
    return w;
  }

  /** The same, for the one caller that has to tell "missing" from "error". */
  async function readWfOrNull(id, caller) {
    try { return await readWf(id, caller); } catch { return null; }
  }

  /** Write a definition to the library if there is one, and always to the mirror. */
  async function writeWf(wf, caller, { creating }) {
    const L = pg(caller);
    if (L) {
      const saved = creating ? await L.create(caller, wf) : await L.update(caller, wf.id, wf);
      wf.id = saved.id;
      wf.created = saved.created;
      wf.modified = saved.modified;
    }
    await mirror(wf);
    return wf;
  }

  /* ---- palette ---------------------------------------------------------- */

  function palette() {
    let schemas = [];
    try {
      schemas = ctx.tools.schemas();
    } catch (e) {
      console.error("[app-workflow] could not read the tool registry:", e.message);
    }
    return buildPalette(schemas, os.apps());
  }

  /** Providers and models that actually exist, for the AI node's selectors. */
  async function modelChoices() {
    const llm = optional("llm");
    if (!llm) return [];
    const out = [];
    try {
      for (const p of llm.listProviders()) {
        /* `LlmProviderInfo` is {id, name} where `id` is the ROUTE KEY and
           `name` is the human label. Passing the label to listModels() meant
           every provider with a display name — Ollama ("Ollama (local)"),
           DeepSeek — threw, was swallowed by the catch, and silently vanished
           from the picker. Only the two providers whose label happens to equal
           their id survived, which is why the list looked plausible.

           The id is also what `llm.stream({provider})` routes on, so the
           choice string has to carry the id, not the label. */
        const route = p.id || p.provider || p.name;
        let models = [];
        try { models = await llm.listModels(route); }
        catch (e) { console.error("[app-workflow] " + route + ": " + e.message); models = []; }
        for (const m of models.slice(0, 60)) {
          out.push(route + " / " + (m.id || m.name));
        }
      }
    } catch (e) {
      console.error("[app-workflow] could not list models:", e.message);
    }
    return out;
  }

  /* Listing models asks every configured provider, over the network for the
     hosted ones. `validate` runs on a debounce while somebody is typing into
     the inspector, and asking Ollama for its catalogue on every keystroke is
     not a thing to do — so the answer is memoised for a minute. Long enough to
     stop the storm, short enough that adding an API key shows up while you are
     still looking at the screen. */
  let choicesAt = 0;
  let choicesMemo = null;
  async function modelChoicesCached() {
    if (choicesMemo && Date.now() - choicesAt < 60000) return choicesMemo;
    choicesMemo = await modelChoices();
    choicesAt = Date.now();
    return choicesMemo;
  }

  /**
   * Mark the two nodes whose existence depends on an optional service.
   *
   * Replaced, not mutated. `buildPalette` hands back its own copies now, but
   * writing `unavailable` in place is the shape of the bug that once put a
   * permanent "no model provider" note on `ai.prompt` — the note outlived the
   * call, and configuring a provider did not clear it. This stays non-mutating
   * whatever the palette does.
   */
  function markAvailability(cat, hasModel, hasCode) {
    if (cat["ai.prompt"]) {
      cat["ai.prompt"] = { ...cat["ai.prompt"],
        unavailable: hasModel ? null : "No model provider is configured, so this node cannot run yet." };
    }
    if (cat["code.transform"]) {
      cat["code.transform"] = { ...cat["code.transform"],
        unavailable: hasCode ? null : "The code runtime is not mounted in this composition." };
    }
    return cat;
  }

  /**
   * The palette with availability resolved.
   *
   * This is THE catalogue: what the sidebar lists, what the validator checks
   * against, and what the generator is allowed to aim at. One function, so
   * those three can never disagree about whether a node type exists — which
   * they would the moment each built its own view of the world.
   */
  async function liveCatalogue() {
    return markAvailability(
      palette(),
      (await modelChoicesCached()).length > 0,
      !!optional("codeRuntime"),
    );
  }

  /**
   * Resolve a `pick` field into real options.
   *
   * The field says which command to call and which properties are the value and
   * the label; this calls it. Options therefore reflect what exists at the
   * moment the palette is read — pick a document in a workflow, delete it, and
   * reopening the workflow shows the id with no label rather than a stale name
   * that suggests it is still there.
   */
  async function resolvePick(appId, field) {
    const from = field.from || {};
    try {
      const res = await os.invoke(appId, from.command, {}, { actor: "system" });
      const list = from.list ? res[from.list] : res;
      if (!Array.isArray(list)) return { ...field, t: "sel", o: [], hint: field.hint || "" };
      const opts = list.map((row) => ({
        v: String(row[from.value || "id"] ?? ""),
        l: String(row[from.label || "name"] ?? row[from.value || "id"] ?? ""),
      })).filter((o) => o.v);
      return {
        ...field, t: "pick", o: opts,
        /* `empty` turns the blank option into a real choice — "+ New document"
           rather than "Choose…". A picker whose only entries are things that
           already exist forces the user out to another node just to make one. */
        empty: from.empty || null,
        hint: opts.length
          ? field.hint || ""
          : (from.empty ? field.hint || "" : "Nothing to choose yet — create one first."),
      };
    } catch (e) {
      return { ...field, t: "sel", o: [], hint: "Could not list options: " + e.message };
    }
  }

  async function paletteWire() {
    const cat = await liveCatalogue();
    const choices = await modelChoicesCached();
    const out = {};
    for (const key of Object.keys(cat)) {
      const n = cat[key];
      let params = n.params || [];
      if (key === "ai.prompt") {
        /* The model list is generated too. An empty list means no provider is
           configured, and the node says so rather than offering a picker that
           cannot resolve to anything. */
        params = choices.length
          ? [{ k: "model", l: "Model", t: "sel", o: choices, d: choices[0] }, ...params]
          : params;
      }
      if (n.appId && params.some((f) => f.t === "pick")) {
        params = await Promise.all(params.map((f) => (f.t === "pick" ? resolvePick(n.appId, f) : f)));
      }
      out[key] = {
        g: n.g,
        /* What it DOES, which is how the sidebar groups. `g` survives as the
           second line on every entry, so "which plugin gave me this" is still
           answerable — it is just no longer the first question the UI asks. */
        does: n.does,
        name: n.name, icon: n.icon, tile: n.tile,
        ins: n.ins, outs: n.outs,
        access: n.access, egress: !!n.egress, why: n.why || "",
        certain: n.certain !== false,
        desc: n.desc || "",
        declaredParams: !!n.declaredParams,
        appId: n.appId || null, command: n.command || null,
        unavailable: n.unavailable || null,
        params,
      };
    }
    return out;
  }

  /* ---- dispatchers ------------------------------------------------------ */

  /** Run a registered tool through the harness registry. */
  async function callTool(name, args) {
    const ac = new AbortController();
    const res = await ctx.tools.execute({
      callId: randomUUID(),
      name,
      arguments: args || {},
      signal: ac.signal,
    });
    /* The registry reports a failed tool as a field, not a rejection. Turning
       that back into a throw is what lets one `catch` in the executor handle
       every failure mode the same way. */
    if (res && res.error) throw new Error(String(res.error.message || res.error));
    return res && res.value !== undefined ? res.value : res;
  }

  /** Run an app command through the same bus a click goes through. */
  function callCommand(appId, command, args) {
    return os.invoke(appId, command, args || {}, { actor: "system" });
  }

  /** One model turn, accumulated from the stream. */
  async function callModel(prompt, opts) {
    const llm = optional("llm");
    if (!llm) throw new Error("No LLM runtime is mounted in this composition.");
    const choice = String((opts && opts.model) || "");
    const slash = choice.indexOf(" / ");
    if (slash < 0) throw new Error("Pick a model for this node first.");
    const provider = choice.slice(0, slash);
    const model = choice.slice(slash + 3);
    let text = "";
    for await (const chunk of llm.stream({
      provider, model,
      messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
      system: opts && opts.format === "json"
        ? "Reply with valid JSON only. No prose, no code fences."
        : undefined,
    })) {
      /* The chunk type is `text-delta`, not `text`. Guessing it produced a run
         that completed cleanly in 587 ms and returned an empty string — a
         success with nothing in it, which is worse than an error because
         nothing reports it.

         `reasoning-delta` is deliberately NOT accumulated: it is the model's
         scratchpad, not its answer, and folding it into the output would put
         thinking text into whatever the next node does with the value. */
      if (chunk && chunk.type === "text-delta" && chunk.text) text += chunk.text;
    }
    /* An empty completion is a failure, not a success with nothing in it.
       Without this the node went green in 410 ms having produced "", and every
       downstream node quietly received an empty string — the kind of result
       that is far harder to notice than an error. */
    if (!text.trim()) {
      throw new Error(
        "The model returned nothing. Check that " + provider + " has a working API key " +
        "(Settings → Models), or pick a locally-hosted model.",
      );
    }
    return text;
  }

  /** User JavaScript, in the harness's code runtime. */
  async function callCode(program, input) {
    const rt = optional("codeRuntime");
    if (!rt) throw new Error("The code runtime is not mounted in this composition.");
    /* `input` is injected as a literal rather than as a binding, because a
       binding is a function and the documented contract for this node is a
       plain `input` value. U+2028/2029 are escaped: both are valid inside a
       JSON string and both terminate a line in JavaScript source. */
    const lit = JSON.stringify(input === undefined ? null : input)
      .split(LINE_SEP).join("\\u2028").split(PARA_SEP).join("\\u2029");
    const res = await rt.run({
      program: "const input = " + lit + ";\n" + program,
      bindings: [],
    });
    if (res && res.error) throw new Error(res.error.message || res.error.kind || "The transform failed.");
    return res ? res.value : null;
  }

  /* ---- the approval gate ------------------------------------------------ */

  /**
   * Decide whether one node may run.
   *
   * For a manual run there is a person present, so this raises a pending
   * approval and waits for them. For a scheduled or webhook run there is
   * nobody, so it consults the capability grant that a person approved when the
   * trigger was saved — and denies if the node is not in it. It never blocks an
   * unattended run waiting for an answer that cannot come.
   */
  function makeGate(runState, workflow) {
    return async (req) => {
      if (req.trigger !== "manual") {
        const grant = workflow.grant;
        if (!grant) {
          return { allow: false, reason: "This workflow has no approved capability grant, so it cannot run unattended." };
        }
        const ok = (grant.capabilities || []).some((c) => c.nodeId === req.nodeId && c.type === req.type);
        if (!ok) {
          return {
            allow: false,
            reason: '"' + req.name + '" is not in the capability grant you approved for this trigger. ' +
                    "Open the workflow and approve it again to include this step.",
          };
        }
        return { allow: true, reason: "covered by the grant approved on " + new Date(grant.at).toISOString().slice(0, 10) };
      }

      /* Attended: ask, and wait. */
      return new Promise((res) => {
        const pending = {
          nodeId: req.nodeId, type: req.type, name: req.name,
          access: req.access, egress: req.egress, why: req.why,
          params: redact(req.params),
          asked: Date.now(),
        };
        const timer = setTimeout(() => {
          runState.pending = null;
          res({ allow: false, reason: "Nobody answered within 10 minutes, so the run stopped." });
        }, APPROVAL_TIMEOUT_MS);
        pending.resolve = (allow, reason) => {
          clearTimeout(timer);
          runState.pending = null;
          res({ allow, reason });
        };
        runState.pending = pending;
      });
    };
  }

  /* ---- running ---------------------------------------------------------- */

  async function startRun(workflow, trigger, payload) {
    const runId = nextId("run");
    const cat = palette();
    const state = {
      id: runId, workflowId: workflow.id, name: workflow.name,
      status: "running", startedAt: Date.now(), endedAt: null,
      trigger, steps: [], events: [], pending: null, error: null,
    };
    live.set(runId, state);

    const run = new Run({
      id: runId,
      workflow, palette: cat, trigger,
      gate: makeGate(state, workflow),
      exec: { tool: callTool, command: callCommand },
      model: callModel,
      code: callCode,
      /* The OS's shell/fs/web surface. Reached through magnaOS rather than
         injected here, so this plugin never holds a live shell of its own and
         every call it makes is stamped with this app's id. */
      sys: os.sys,
      onEvent: (ev) => {
        state.events.push(ev);
        if (state.events.length > 400) state.events.shift();
        if (ev.type === "node") {
          const s = state.steps.find((x) => x.nodeId === ev.nodeId);
          if (s) Object.assign(s, { status: ev.status, summary: ev.summary, error: ev.error });
          else state.steps.push({ nodeId: ev.nodeId, status: ev.status, summary: ev.summary, error: ev.error, startedAt: ev.at, endedAt: null });
        }
      },
    });
    run.triggerPayload = payload === undefined ? null : payload;
    state.cancel = () => run.cancel();

    os.observe({
      appId: "workflow", verb: "run", target: workflow.id,
      summary: 'ran workflow "' + workflow.name + '" (' + trigger + ")",
      entities: ["workflow:" + workflow.id],
      actor: trigger === "manual" ? "human" : "system",
    });

    /* Not awaited: the browser gets the run id immediately and polls. An
       awaited run would hold the HTTP request open for the whole workflow,
       which for a scheduled job could be minutes. */
    run.start().then(
      (out) => finishRun(state, out.status, out.error, out.steps),
      (e) => finishRun(state, "failed", e.message, run.steps),
    );

    return { runId };
  }

  async function finishRun(state, status, error, steps) {
    state.status = status;
    state.error = error || null;
    state.endedAt = Date.now();
    if (steps) state.steps = steps;
    try {
      await store.putRun({
        id: state.id, workflowId: state.workflowId,
        startedAt: state.startedAt, endedAt: state.endedAt,
        status, trigger: state.trigger,
        steps: state.steps.map((s) => ({
          nodeId: s.nodeId, type: s.type || "", status: s.status,
          startedAt: s.startedAt || state.startedAt, endedAt: s.endedAt || state.endedAt,
          summary: s.summary || "", error: s.error || null,
        })),
        error: error || null,
      });
    } catch (e) {
      console.error("[app-workflow] could not record the run:", e.message);
    }
    /* Kept in memory briefly so a poll after completion still sees the final
       state, then dropped — the store is the durable record. */
    setTimeout(() => live.delete(state.id), 60000);
  }

  /* ---- commands --------------------------------------------------------- */

  async function invoke(command, args, caller) {
    switch (command) {
      case "palette":
        return {
          nodes: await paletteWire(),
          /* The intent groups, in the order the sidebar shows them. Sent from
             here rather than hard-coded in the browser so one file owns both
             the classification and the headings it produces. */
          groups: DOES,
          durable: store.durable,
          store: storeInfo(caller),
        };

      case "list": {
        const L = pg(caller);
        if (L) return { workflows: await L.list(caller), store: storeInfo(caller) };
        return {
          workflows: store.list().map((w) => ({
            id: w.id, name: w.name,
            nodes: w.nodes.length, edges: w.edges.length,
            trigger: w.trigger ? w.trigger.kind : null,
            triggerOn: !!(w.trigger && w.trigger.enabled),
            granted: !!w.grant,
            quarantined: !!w.quarantined,
            modified: w.modified,
          })),
          store: storeInfo(caller),
        };
      }

      case "read":
        return readWf(args.id, caller);

      case "save": {
        const now = Date.now();
        const prev = args.id ? await readWfOrNull(args.id, caller) : null;
        const wf = parseWorkflow({
          /* A local id only when there is no library. With one, the row's own
             uuid becomes the id after the insert — so the mirror and the
             library agree on what to call this workflow. */
          id: args.id && prev ? args.id : nextId("wf"),
          name: (args.name || "Untitled workflow").slice(0, 120),
          nodes: args.nodes || [],
          edges: args.edges || [],
          /* Triggers and grants are set through their own commands, never as a
             side effect of saving the canvas — letting a plain save carry a
             grant would be a way to widen permissions without being asked. */
          trigger: prev ? prev.trigger : null,
          grant: prev ? prev.grant : null,
          quarantined: prev ? prev.quarantined : false,
          created: prev ? prev.created : now,
          modified: now,
        });
        /* Editing the graph invalidates any grant whose fingerprint no longer
           matches. This is the rule that stops "approve a harmless workflow,
           then add a bash node" from working. */
        if (wf.grant && wf.grant.fingerprint !== fingerprint(wf, palette())) {
          wf.grant = null;
          if (wf.trigger) wf.trigger.enabled = false;
        }
        await writeWf(wf, caller, { creating: !prev });
        os.observe({
          appId: "workflow", verb: prev ? "write" : "create", target: wf.id,
          summary: (prev ? "saved" : "created") + ' workflow "' + wf.name + '"',
          entities: ["workflow:" + wf.id],
        });
        return {
          id: wf.id, name: wf.name, modified: wf.modified,
          grantCleared: !!(prev && prev.grant && !wf.grant),
          store: storeInfo(caller),
        };
      }

      case "remove": {
        const w = await readWf(args.id, caller);
        const L = pg(caller);
        if (L) await L.remove(caller, args.id);
        /* The mirror goes either way. A workflow removed from the library must
           stop being something this machine will run at 06:00. */
        await store.delete(args.id);
        os.observe({
          appId: "workflow", verb: "delete", target: args.id,
          summary: 'deleted workflow "' + w.name + '"',
        });
        return { deleted: args.id };
      }

      case "rename": {
        const w = await readWf(args.id, caller);
        w.name = String(args.name || w.name).slice(0, 120);
        w.modified = Date.now();
        const L = pg(caller);
        if (L) await L.rename(caller, args.id, w.name);
        await mirror(w);
        return { id: w.id, name: w.name };
      }

      /* What a run of this workflow would be allowed to do — the list a person
         sees before approving a trigger, and the same list the inspector shows
         so nothing is a surprise at approval time. */
      case "capabilities": {
        const w = args.id
          ? await readWf(args.id, caller)
          : { nodes: args.nodes || [], edges: args.edges || [] };
        return { capabilities: capabilitiesOf(w, palette()) };
      }

      /**
       * Everything wrong with a graph, each problem naming its node.
       *
       * Takes a definition rather than an id so the editor can check what is on
       * the canvas right now, unsaved. Read-only and debounced by the browser —
       * see `contributes.readOnly`, or every keystroke would enter the journal.
       */
      case "validate": {
        const cat = await liveCatalogue();
        const w = args.id
          ? await readWf(args.id, caller)
          : { nodes: args.nodes || [], edges: args.edges || [] };
        return validateGraph(w, cat);
      }

      /** The starting shapes, each marked with whether this machine can build it. */
      case "templates":
        return { templates: listTemplates(await liveCatalogue()) };

      /** One template, as a definition. Returned for editing — never saved here. */
      case "template":
        return buildTemplate(args.id, await liveCatalogue());

      /**
       * What the generator can and cannot aim at.
       *
       * Its own command because the answer belongs on screen NEXT TO the box
       * people type into, not in a release note. See `coverage()`.
       */
      case "generator": {
        const cat = await liveCatalogue();
        const choices = await modelChoicesCached();
        return { coverage: coverage(cat), models: choices, model: choices[0] || null };
      }

      /**
       * Describe a workflow; get a graph.
       *
       * Deliberately NOT read-only: this leaves the machine and costs money, so
       * it belongs in the journal in a way that polling `palette` does not.
       *
       * It returns a definition and stops. Nothing here saves, and nothing here
       * runs — see the module comment in lib/generate.js for why that line is
       * where it is.
       */
      case "generate": {
        const request = String(args.request || "").trim();
        if (!request) throw new Error("Describe what you want the workflow to do first.");

        const cat = await liveCatalogue();
        const choices = await modelChoicesCached();
        const choice = String(args.model || "") || choices[0];
        if (!choice) {
          throw new Error(
            "No model provider is configured, so a workflow cannot be generated. " +
            "Add one in Settings → Models, or build the graph from a template.",
          );
        }

        const { text, catalogue } = buildPrompt(request, cat);
        const built = assemble(parseReply(await callModel(text, { model: choice, format: "json" })), cat);

        os.observe({
          appId: "workflow", verb: "run", target: "generate",
          summary: 'generated a workflow from "' + request.slice(0, 60) + '"',
          actor: "human",
        });

        return {
          ...built,
          model: choice,
          /* What a run of this would be allowed to do, shown in the review
             banner. A generated graph is reviewed BEFORE it is trusted, and
             that review is worth nothing without this list. */
          capabilities: capabilitiesOf(built, cat),
          catalogue: {
            total: Object.keys(cat).length,
            targetable: catalogue.targetableCount,
            sent: catalogue.sent,
            ranked: catalogue.ranked,
          },
        };
      }

      case "run": {
        /* Read from the library, not the mirror: the definition a person is
           about to run should be the current one, not whatever this machine
           last saw. Mirroring it here is also what keeps the scheduler's copy
           fresh without a sync process. */
        const w = await readWf(args.id, caller);
        if (w.quarantined) {
          throw new Error("This workflow was imported and has not been reviewed yet, so it cannot run.");
        }
        await mirror(w);
        return startRun(w, "manual", args.payload);
      }

      case "runStatus": {
        const s = live.get(args.runId);
        if (s) {
          return {
            id: s.id, status: s.status, startedAt: s.startedAt, endedAt: s.endedAt,
            trigger: s.trigger, error: s.error,
            steps: s.steps,
            pending: s.pending
              ? { nodeId: s.pending.nodeId, name: s.pending.name, access: s.pending.access,
                  egress: s.pending.egress, why: s.pending.why, params: s.pending.params, asked: s.pending.asked }
              : null,
          };
        }
        const rec = store.getRun(args.runId);
        if (!rec) throw new Error("workflow: no run " + args.runId);
        return { ...rec, pending: null };
      }

      case "decide": {
        const s = live.get(args.runId);
        if (!s || !s.pending) throw new Error("workflow: nothing is waiting for approval on that run");
        if (s.pending.nodeId !== args.nodeId) throw new Error("workflow: that is not the step being asked about");
        s.pending.resolve(!!args.allow, args.allow ? "approved" : "You did not approve this step.");
        os.observe({
          appId: "workflow", verb: "run", target: args.nodeId,
          summary: (args.allow ? "approved" : "rejected") + " a workflow step",
          actor: "human",
        });
        return { ok: true };
      }

      case "cancel": {
        const s = live.get(args.runId);
        if (!s) throw new Error("workflow: no live run " + args.runId);
        if (s.pending) s.pending.resolve(false, "The run was cancelled.");
        if (s.cancel) s.cancel();
        return { ok: true };
      }

      case "runs":
        return { runs: store.runsFor(args && args.id, args && args.limit) };

      /* ---- triggers and grants ------------------------------------------ */

      case "setTrigger": {
        const w = await readWf(args.id, caller);
        const kind = args.kind === "schedule" || args.kind === "webhook" ? args.kind : "manual";
        if (kind === "schedule") {
          /* Validated now, at the moment someone can fix it — not at 06:00 when
             a bad expression would just silently never fire. */
          parseCron(args.cron);
        }
        w.trigger = {
          kind,
          enabled: false,                 /* enabling requires a grant; see `grant` */
          cron: kind === "schedule" ? String(args.cron || "") : undefined,
          tz: kind === "schedule" ? String(args.tz || "UTC") : undefined,
          token: kind === "webhook" ? (w.trigger && w.trigger.token) || newToken() : undefined,
          loopbackOnly: kind === "webhook" ? args.loopbackOnly !== false : true,
        };
        /* Changing the trigger drops any existing grant. A grant is an answer to
           "may this run unattended, this way" — change the way, ask again. */
        w.grant = null;
        w.modified = Date.now();
        await writeWf(w, caller, { creating: false });
        return { trigger: w.trigger, capabilities: capabilitiesOf(w, palette()) };
      }

      /**
       * Approve the capability envelope for this workflow's trigger.
       *
       * This is the moment that makes unattended execution defensible: a person
       * is present, sees every node that can write, execute or leave the
       * machine, and says yes to that exact list. The grant is pinned to a
       * fingerprint of the graph, so it stops meaning anything the moment the
       * graph changes.
       */
      case "grant": {
        const w = await readWf(args.id, caller);
        if (!w.trigger) throw new Error("workflow: set a trigger before granting capabilities");
        const cat = palette();
        const caps = capabilitiesOf(w, cat);
        const unknown = caps.filter((c) => c.access === "unknown");
        if (unknown.length) {
          throw new Error(
            "This workflow uses " + unknown.length + " node(s) that are not installed, so what it would do " +
            "cannot be established. Install them or remove them before granting.",
          );
        }
        w.grant = {
          fingerprint: fingerprint(w, cat),
          capabilities: caps,
          at: Date.now(),
          by: "human",
        };
        w.trigger.enabled = true;
        w.modified = Date.now();
        /* Both stores, and the mirror is the point: this is the moment a person
           said "run this without me", and the machine that has to honour it at
           06:00 will have no session to read the library with. */
        await writeWf(w, caller, { creating: false });
        os.observe({
          appId: "workflow", verb: "write", target: w.id,
          summary: 'approved ' + caps.length + ' capability(ies) for "' + w.name + '" (' + w.trigger.kind + ")",
          entities: ["workflow:" + w.id], actor: "human",
        });
        return { granted: true, capabilities: caps, trigger: w.trigger };
      }

      case "revoke": {
        const w = await readWf(args.id, caller);
        w.grant = null;
        if (w.trigger) w.trigger.enabled = false;
        w.modified = Date.now();
        await writeWf(w, caller, { creating: false });
        os.observe({
          appId: "workflow", verb: "write", target: w.id,
          summary: 'revoked the capability grant for "' + w.name + '"', actor: "human",
        });
        return { revoked: true };
      }

      /**
       * The webhook endpoint, reached through the OS at
       * `/desktop/hook/workflow/<workflowId>?token=…`.
       *
       * Returns `{status, body}` — the OS uses those verbatim, so this command
       * owns its own status codes. It is the only command that answers a caller
       * from outside the same-origin fence, so every check that matters is
       * here: the trigger must exist and be enabled, the token must match, the
       * origin must be permitted, and there must be a grant.
       */
      case "__ingress": {
        const id = String(args.path || "").split("/")[0];
        const w = id ? store.get(id) : null;
        /* Same 404 for "no such workflow" and "no webhook enabled": a caller
           without the token learns nothing about which ids exist. */
        if (!w || !w.trigger) return { status: 404, body: { ok: false, error: "not found" } };

        const check = webhookAllowed(w.trigger, args.remote);
        if (!check.ok) return { status: check.code, body: { ok: false, error: check.reason } };

        const supplied = (args.query && args.query.token) ||
          (args.headers && (args.headers["x-webhook-token"] || args.headers["X-Webhook-Token"])) || "";
        if (!w.trigger.token || !timingSafeEqualStr(String(supplied), w.trigger.token)) {
          return { status: 404, body: { ok: false, error: "not found" } };
        }
        if (w.quarantined) {
          return { status: 403, body: { ok: false, error: "This workflow was imported and has not been reviewed." } };
        }
        if (!w.grant) {
          return {
            status: 403,
            body: { ok: false, error: "No capability grant has been approved for this workflow, so it cannot run unattended." },
          };
        }
        const r = await startRun(w, "webhook", args.body);
        return { status: 202, body: { ok: true, runId: r.runId } };
      }

      default:
        throw new Error('workflow: unknown command "' + command + '"');
    }
  }

  const dispose = os.registerApp({
    id: "workflow",
    name: "Workflow",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-workflow",
    icon: "i-flow",
    tile: "g-auto",
    window: { w: 1080, h: 680, minW: 620, minH: 420, multi: false },
    placement: { dock: true, desktop: true, order: 40 },
    aliases: ["workflow", "workflows", "flow", "automation", "pipeline"],
    /* The app itself only reads and writes its own definitions. What a RUNNING
       workflow may do is decided per node by the palette's access
       classification and the approval gate — not by a blanket grant here. */
    permissions: { grant: ["workflow:read", "workflow:write"], deny: [] },
    contributes: {
      tools: [],
      commands: ["palette", "list", "read", "save", "remove", "rename",
                 "capabilities", "validate", "templates", "template",
                 "generator", "generate",
                 "run", "runStatus", "decide", "cancel", "runs",
                 "setTrigger", "grant", "revoke"],
      /* Opts this app into /desktop/hook/workflow/* so a webhook can reach it
         from outside the desktop. The secret is checked in `__ingress`. */
      ingress: true,
      /* Polling `runStatus` must not enter the activity journal. The Brain app
         once filled 492 of 500 entries by reading itself.

         `validate` is the sharpest case on this list: the editor calls it on a
         debounce while somebody is typing into a parameter, so leaving it off
         would put a journal entry behind every pause in a sentence. `generate`
         is deliberately absent — it leaves the machine and costs money, and
         that is exactly what the journal is for. */
      readOnly: ["palette", "list", "read", "runs", "runStatus", "capabilities",
                 "validate", "templates", "template", "generator"],
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  /* The scheduler. One tick a minute, aligned to the minute boundary, over
     every workflow with an enabled schedule AND a grant — the grant check is
     in the scheduler as well as in the gate, so a workflow whose grant was
     revoked stops being considered rather than starting and then failing. */
  ctx.effect(() => startScheduler({
    list: () => store.list(),
    fire: (wf, trigger, payload) => startRun(wf, trigger, payload),
    log: (m) => console.log("[app-workflow] " + m),
  }), "app-workflow: scheduler");

  void dispose;

  /* Coverage at boot, because it is the number that decides whether the
     generator is useful HERE — it is a property of what is installed, so it
     differs per deployment and cannot be written down once.

     `optional("llm")` rather than the model list: listing models is a network
     call per provider and this is the boot path. The two disagree only when an
     LLM runtime is mounted with nothing configured behind it, and in that case
     `generate` refuses outright with a message that says so. The live figure,
     resolved properly, is on screen in the Describe panel. */
  const cat = markAvailability(palette(), !!optional("llm"), !!optional("codeRuntime"));
  const cov = coverage(cat);
  console.log(
    "[app-workflow] layer 3 registered - 20 commands, " + Object.keys(cat).length + " node types, " +
    cov.targetable + " of them (" + cov.percent + "%) reachable by the generator" +
    (library ? ", library in Postgres" : ", library on this machine only") +
    (store.durable ? "" : " (IN-MEMORY: definitions will not survive a restart)"),
  );
}

/* ---- capability accounting ---------------------------------------------- */

/**
 * Every node in a workflow that can write, execute or leave the machine.
 *
 * This is what a person reads before approving a trigger, so it is deliberately
 * one row per node rather than a deduplicated summary: three `sys.bash` nodes
 * are three separate things that will run, and collapsing them into "runs
 * shell commands" would hide two of them.
 */
export function capabilitiesOf(workflow, cat) {
  const out = [];
  for (const n of workflow.nodes || []) {
    const def = cat[n.type];
    if (!def) {
      out.push({ nodeId: n.id, type: n.type, access: "unknown", egress: false,
                 summary: "Not installed — this workflow cannot run until it is." });
      continue;
    }
    if (def.access === "write" || def.access === "exec" || def.egress) {
      out.push({
        nodeId: n.id, type: n.type, access: def.access, egress: !!def.egress,
        summary: def.name + " — " + (def.why || ""),
      });
    }
  }
  return out;
}

/**
 * A stable fingerprint of a workflow's executable shape.
 *
 * Moving a node does not change it; adding a node, changing a node's type, or
 * changing a parameter that decides what a node touches does. That is the line
 * a capability grant is pinned to: rearranging the canvas keeps the grant,
 * changing what runs revokes it.
 */
export function fingerprint(workflow, cat) {
  const parts = (workflow.nodes || [])
    .map((n) => {
      const def = cat[n.type];
      const gated = def && (def.access === "write" || def.access === "exec" || def.egress);
      /* Parameters are only part of the identity for nodes that can do
         something consequential. A prompt edit on an AI node should not force
         re-approval; a path change on a file-write node must. */
      return n.id + ":" + n.type + (gated ? ":" + stableJson(n.data || {}) : "");
    })
    .sort();
  const edges = (workflow.edges || [])
    .map((e) => e.from + ">" + (e.fromPort || "main") + ">" + e.to + ">" + (e.toPort || "main"))
    .sort();
  return hash(parts.join("|") + "#" + edges.join("|"));
}

function stableJson(o) {
  if (o == null || typeof o !== "object") return JSON.stringify(o);
  if (Array.isArray(o)) return "[" + o.map(stableJson).join(",") + "]";
  return "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + stableJson(o[k])).join(",") + "}";
}

/** FNV-1a. Not a security hash — this detects edits, it does not resist them. */
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h.toString(16);
}

/**
 * Compare two secrets without leaking their contents through timing.
 *
 * `timingSafeEqual` throws on a length mismatch, which would itself be a
 * signal, so both sides are hashed to a fixed width first.
 */
function timingSafeEqualStr(a, b) {
  const ha = createHash("sha256").update(String(a)).digest();
  const hb = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

/** Trim what the approval bar shows, so a long script does not bury the ask. */
function redact(params) {
  const out = {};
  for (const k of Object.keys(params || {})) {
    const v = params[k];
    const s = typeof v === "string" ? v : JSON.stringify(v);
    if (s == null) continue;
    out[k] = s.length > 400 ? s.slice(0, 400) + "…" : s;
  }
  return out;
}
