import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

/**
 * Notifications — what is actually waiting on you.
 *
 * ── The one design decision everything else follows from ────────────────────
 * A notification here is a POINTER to a decision that lives somewhere else. It
 * is never a copy of one, and this app never becomes a second place where
 * decisions are made.
 *
 * That sounds like a detail and it is the whole architecture. The panel this
 * replaces had three cards reading "Deploy api-gateway v2.4 → production" with
 * Approve and Reject buttons, and they were a hardcoded array — pressing
 * Approve set `done = "yes"` on a literal and showed a toast. Nothing was
 * deployed because there was nothing to deploy.
 *
 * The fix is not to build an approval system here. It is to notice that the
 * Code app already owns pending writes, the Workflow app already owns steps
 * awaiting a decision, and both already have the commands to resolve them. So
 * this app reads those, shows them, and routes the button press straight back
 * to `code.decide` or `workflow.decide`. The decision stays where the context
 * is, and there is exactly one implementation of it.
 *
 * ── Why polling, and why that is not a cop-out ──────────────────────────────
 * Two of these sources are genuinely push — the harness streams `session/event`
 * — and the browser half already listens to that socket for live errors. But
 * "a task is overdue", "a document failed to ingest" and "three apps are
 * installed but not mounted" are STATES, not events. There is no moment at
 * which a task becomes overdue that anything emits; it just is, from some point
 * onward. Polling is the correct shape for a state, and inventing an event for
 * it would mean inventing the moment too.
 *
 * ── Every source fails on its own ───────────────────────────────────────────
 * Each is wrapped so one unreachable app cannot empty the panel. A source that
 * is not configured says so by name — "no mailbox connected" is a fact worth
 * showing, and it is very different from "no unread mail", which is the answer
 * a swallowed error would produce.
 *
 * @module @magna/app-notify
 */

export const name = "magna-app-notify";
export const inject = ["magnaOS"];

const HERE = dirname(fileURLToPath(import.meta.url));

/** Newest first, and never unbounded — this runs for as long as the desktop does. */
const KEEP = 120;

export function apply(ctx) {
  const os = ctx.magnaOS;

  /** Which apps are mounted right now. A source belonging to an app that is not
      installed is not an error; it is simply not a source on this deployment. */
  const has = (id) => os.apps().some((a) => a.id === id);

  /**
   * Ask another app, and report a refusal instead of throwing.
   *
   * The caller is passed through unchanged so every read happens as the signed-in
   * user, under the same row-level security their own clicks would hit. A
   * notification panel that could see more than the person it belongs to would
   * be a leak with a bell on it.
   */
  async function ask(appId, command, args, caller) {
    if (!has(appId)) return { skipped: true };
    try {
      return { ok: true, value: await os.invoke(appId, command, args || {}, caller) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  /* ---- the sources ------------------------------------------------------
     Each returns { waiting: [], notes: [], status } — `waiting` is something a
     person has to act on, `notes` is something they may want to know, and
     `status` is how this source is doing, which the panel shows so an empty
     list is never ambiguous. */

  /**
   * Files the agent wants to write, and commands it wants to run.
   *
   * The genuine article: `code.pending` is populated by the Code app's
   * `approval/request` answerer, which holds the promise the harness is
   * blocking on. Approving here resolves that exact promise.
   */
  async function fromCode(caller) {
    const r = await ask("code", "pending", {}, caller);
    if (r.skipped) return null;
    if (!r.ok) return { key: "code", label: "Code", status: "error", detail: r.error, waiting: [], notes: [] };
    const list = (r.value && r.value.pending) || r.value || [];
    return {
      key: "code", label: "Code", status: "ok", waiting: (Array.isArray(list) ? list : []).map((a) => ({
        id: "code:" + a.id,
        kind: "decision",
        title: a.command ? "Run a command" : "Write " + (a.path ? String(a.path).split("/").pop() : "a file"),
        body: a.command || a.reason || a.path || "",
        /* The app that owns the decision, and the command that resolves it.
           The client sends this back verbatim rather than knowing anything
           about Code — which is what keeps this app a router. */
        act: { appId: "code", command: "decide", yes: { id: a.id, allow: true }, no: { id: a.id, allow: false } },
        yes: "Allow", no: "Refuse",
        at: a.at || Date.now(),
      })), notes: [],
    };
  }

  /**
   * Workflow runs: steps waiting for a decision, and runs that failed.
   *
   * A failed run is a NOTE, not a decision — there is nothing to approve, and
   * putting it under "waiting on you" would train people to ignore that
   * heading.
   */
  async function fromWorkflow(caller) {
    const r = await ask("workflow", "runs", { limit: 40 }, caller);
    if (r.skipped) return null;
    if (!r.ok) return { key: "workflow", label: "Workflow", status: "error", detail: r.error, waiting: [], notes: [] };
    const runs = (r.value && r.value.runs) || [];
    const waiting = [], notes = [];
    for (const run of runs) {
      if (run.pending && run.pending.nodeId) {
        waiting.push({
          id: "wf:" + run.id + ":" + run.pending.nodeId,
          kind: "decision",
          title: "A workflow step needs your approval",
          body: (run.name || run.workflowId || "A run") + " — " + (run.pending.label || run.pending.nodeId),
          act: {
            appId: "workflow", command: "decide",
            yes: { runId: run.id, nodeId: run.pending.nodeId, allow: true },
            no: { runId: run.id, nodeId: run.pending.nodeId, allow: false },
          },
          yes: "Approve", no: "Reject",
          at: run.startedAt || Date.now(),
        });
      } else if (run.status === "failed" || run.status === "error") {
        notes.push({
          id: "wf:" + run.id, kind: "fail", title: "A workflow run failed",
          body: (run.name || run.workflowId || "A run") + (run.error ? " — " + run.error : ""),
          open: "workflow", at: run.endedAt || run.startedAt || Date.now(),
        });
      }
    }
    return { key: "workflow", label: "Workflow", status: "ok", waiting, notes };
  }

  /**
   * Tasks that are overdue or due today.
   *
   * A state, not an event: nothing emits the moment a due date passes. Read
   * straight from the database as the caller, so the count matches what the
   * Tasks app would show them and not what it would show anybody else.
   */
  async function fromTasks(caller) {
    if (!os.data) return null;
    try {
      const { tasks } = await os.data.tasks(caller, { open: true });
      const now = Date.now();
      const endOfDay = new Date(); endOfDay.setHours(23, 59, 59, 999);
      const late = [], soon = [];
      for (const t of tasks || []) {
        if (!t.due_at) continue;
        const due = Date.parse(t.due_at);
        if (Number.isNaN(due)) continue;
        if (due < now) late.push(t);
        else if (due <= endOfDay.getTime()) soon.push(t);
      }
      const notes = [];
      if (late.length) notes.push({
        id: "task:late", kind: "late",
        title: late.length + (late.length === 1 ? " task is overdue" : " tasks are overdue"),
        body: late.slice(0, 3).map((t) => t.title).join(" · ") + (late.length > 3 ? " …" : ""),
        open: "tasks", at: now,
      });
      if (soon.length) notes.push({
        id: "task:today", kind: "due",
        title: soon.length + (soon.length === 1 ? " task is due today" : " tasks are due today"),
        body: soon.slice(0, 3).map((t) => t.title).join(" · ") + (soon.length > 3 ? " …" : ""),
        open: "tasks", at: now,
      });
      return { key: "tasks", label: "Tasks", status: "ok", waiting: [], notes };
    } catch (e) {
      return { key: "tasks", label: "Tasks", status: "error", detail: e.message, waiting: [], notes: [] };
    }
  }

  /**
   * Documents the knowledge pipeline could not process, and ones awaiting review.
   *
   * These are the ones worth surfacing precisely because nobody is looking at
   * that table: a stuck ingestion is invisible until someone asks why a search
   * found nothing.
   */
  async function fromDocuments(caller) {
    if (!caller || !caller.jwt) return null;
    const base = (process.env.MAGNA_API_URL || "http://127.0.0.1:3080").replace(/\/+$/, "");
    const headers = {
      "x-magna-jwt": caller.jwt,
      "x-magna-user": caller.userId || "",
      "x-magna-workspace": caller.workspaceId || "",
    };
    async function count(status) {
      const r = await fetch(base + "/desktop/__os/documents?status=" + status, { headers });
      const b = await r.json();
      if (!b.ok) throw new Error(b.error || "could not read documents");
      return b.documents || [];
    }
    try {
      const [failed, review] = await Promise.all([count("failed"), count("pending_review")]);
      const notes = [];
      if (failed.length) notes.push({
        id: "doc:failed", kind: "fail",
        title: failed.length + (failed.length === 1 ? " document failed to process" : " documents failed to process"),
        body: failed.slice(0, 3).map((d) => d.title || d.source_name).join(" · "),
        open: "db", at: Date.now(),
      });
      if (review.length) notes.push({
        id: "doc:review", kind: "review",
        title: review.length + (review.length === 1 ? " document is waiting for review" : " documents are waiting for review"),
        body: review.slice(0, 3).map((d) => d.title || d.source_name).join(" · "),
        open: "db", at: Date.now(),
      });
      return { key: "documents", label: "Knowledge base", status: "ok", waiting: [], notes };
    } catch (e) {
      return { key: "documents", label: "Knowledge base", status: "error", detail: e.message, waiting: [], notes: [] };
    }
  }

  /** Unread mail — only when a mailbox is actually connected. */
  async function fromMail(caller) {
    const r = await ask("mail", "state", {}, caller);
    if (r.skipped) return null;
    if (!r.ok) return { key: "mail", label: "Mail", status: "error", detail: r.error, waiting: [], notes: [] };
    const st = r.value || {};
    if (!st.connected) {
      /* Not an error and not silence. "No mailbox connected" and "no unread
         mail" are different facts that look identical if this returns nothing. */
      return { key: "mail", label: "Mail", status: "off", detail: "No mailbox connected", waiting: [], notes: [] };
    }
    const unread = Number(st.unread || 0);
    return {
      key: "mail", label: "Mail", status: "ok", waiting: [],
      notes: unread ? [{
        id: "mail:unread", kind: "mail",
        title: unread + (unread === 1 ? " unread message" : " unread messages"),
        body: st.address || st.mailbox || "",
        open: "mail", at: Date.now(),
      }] : [],
    };
  }

  /** Apps installed into the profile but not mounted in this process. */
  async function fromMarket() {
    try {
      const items = await os.market.list();
      const stale = items.filter((i) => i.state === "needs-restart");
      return {
        key: "market", label: "Marketplace", status: "ok", waiting: [],
        notes: stale.length ? [{
          id: "market:restart", kind: "info",
          title: stale.length + (stale.length === 1 ? " app is installed but not running" : " apps are installed but not running"),
          body: stale.map((i) => i.name).join(" · ") + " — a restart will load " +
                (stale.length === 1 ? "it" : "them"),
          open: "market", at: Date.now(),
        }] : [],
      };
    } catch (e) {
      return { key: "market", label: "Marketplace", status: "error", detail: e.message, waiting: [], notes: [] };
    }
  }

  /** Agents running right now. Informational, and the reason the dot moves. */
  async function fromAgents(caller) {
    const r = await ask("agents", "list", {}, caller);
    if (r.skipped) return null;
    if (!r.ok) return { key: "agents", label: "Agents", status: "error", detail: r.error, waiting: [], notes: [] };
    const live = ((r.value && r.value.agents) || []).filter((a) => a.status === "running" || a.running);
    return {
      key: "agents", label: "Agents", status: "ok", waiting: [],
      notes: live.length ? [{
        id: "agents:live", kind: "agent",
        title: live.length + (live.length === 1 ? " agent is working" : " agents are working"),
        body: live.slice(0, 3).map((a) => a.title || a.preset || a.id).join(" · "),
        open: "agents", at: Date.now(),
      }] : [],
    };
  }

  async function invoke(command, args, caller) {
    switch (command) {
      /**
       * Everything, from every source, in one call.
       *
       * One round trip rather than seven: the panel polls, and seven parallel
       * requests every few seconds from every open desktop is a load pattern
       * that only looks fine on one machine.
       */
      case "feed": {
        const results = await Promise.all([
          fromCode(caller), fromWorkflow(caller), fromTasks(caller),
          fromDocuments(caller), fromMail(caller), fromMarket(), fromAgents(caller),
        ]);
        const live = results.filter(Boolean);
        const waiting = live.flatMap((s) => s.waiting.map((w) => ({ ...w, source: s.label })));
        const notes = live.flatMap((s) => s.notes.map((n) => ({ ...n, source: s.label })));
        notes.sort((a, b) => b.at - a.at);
        return {
          waiting,
          notes: notes.slice(0, KEEP),
          /* What each source had to say about itself. The panel shows this
             rather than an undifferentiated empty state, so "nothing is waiting"
             can be told apart from "four sources are unreachable". */
          sources: live.map((s) => ({ key: s.key, label: s.label, status: s.status, detail: s.detail || "" })),
          at: Date.now(),
        };
      }

      /**
       * Resolve a decision by calling the app that owns it.
       *
       * The appId and command come from the notification this app produced, not
       * from anything the browser composed — a client that could name its own
       * target would be a client that can invoke any command on any app through
       * this route.
       */
      case "act": {
        const appId = String(args.appId || "");
        const cmd = String(args.command || "");
        const ALLOWED = { code: ["decide"], workflow: ["decide"] };
        if (!ALLOWED[appId] || ALLOWED[appId].indexOf(cmd) < 0) {
          throw new Error("notify: " + appId + "." + cmd + " is not a decision this app routes");
        }
        const out = await os.invoke(appId, cmd, args.args || {}, caller);
        os.observe({
          appId: "notify", verb: "run", target: appId + "." + cmd,
          summary: (args.args && args.args.allow ? "approved" : "rejected") + " a " + appId + " decision from Notifications",
          actor: "human",
        });
        return { ok: true, result: out === undefined ? null : out };
      }

      default:
        throw new Error('notify: unknown command "' + command + '"');
    }
  }

  os.registerApp({
    id: "notify",
    name: "Notifications",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-notify",
    icon: "i-bell",
    tile: "g-notify",
    window: { w: 460, h: 640, minW: 360, minH: 380, multi: false },
    placement: { dock: true, desktop: true, order: 3 },
    aliases: ["notifications", "alerts", "inbox", "waiting", "bell"],
    permissions: { grant: [], deny: ["fs:write", "net:egress"] },
    contributes: {
      tools: [],
      commands: ["feed", "act"],
      /* `feed` is polled every few seconds by every open panel. Journalling it
         would fill the journal with the act of looking at the journal — the
         same mistake the Brain app made once, filling 492 of 500 entries by
         polling its own data. */
      readOnly: ["feed"],
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  console.log("[app-notify] layer 3 registered - 7 real sources, decisions routed to the apps that own them");
}
