import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

/**
 * Ledger — layer-3 app plugin.
 * The session log rendered as an audit trail - who did what, when, and why.
 *
 * The meter tab is here rather than in Task Manager for the same reason the
 * trail is: this app already answers "what happened", and "what did it cost in
 * tokens" is the same question with a different projection over the same log.
 * The Console's Task Manager used to answer it with string literals — four
 * agents, two currencies, no measurement anywhere behind them.
 *
 * @module @magna/app-ledger
 */
export const name = "magna-app-ledger";
export const inject = ["magnaOS"];

const HERE = dirname(fileURLToPath(import.meta.url));

/** A browser table is not a dump; the same cap `os.sys` applies to its rows. */
const MAX_SESSIONS = 200;

export function apply(ctx) {
  const os = ctx.magnaOS;

  /* The session store, injected HERE rather than in the module's `inject`
     export. Cordis holds a plugin inactive until every declared injection
     resolves, so naming `sessions` up there would mean the whole audit trail
     refuses to open on a profile that composes the harness without it. The
     trail is the app; the meter is one tab, and one absent seam should cost
     the tab. Held as a live handle rather than a boot-time snapshot — the
     callback re-fires if the service is replaced. */
  let sessions = null;
  ctx.inject(["sessions"], (scope) => { sessions = scope.sessions; });

  /**
   * A name a person can recognise, taken from the log rather than invented.
   *
   * `session/title` is a plugin-merged event type and the harness re-titles a
   * session as the work turns, so the LAST one wins. Failing that, the first
   * thing the human actually typed. Synthetic user messages — injected
   * AGENTS.md, cron notices, skill content — carry `source.kind !== "user"`
   * and are skipped: labelling a session with a file the harness pasted into
   * it names the wrong thing, and this table's whole job is not naming the
   * wrong thing.
   */
  function labelOf(session) {
    const events = session.events || [];
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e.type === "session/title" && e.data && e.data.title) {
        return String(e.data.title).slice(0, 90);
      }
    }
    for (const e of events) {
      if (e.type !== "user/message") continue;
      if (!e.data || !e.data.source || e.data.source.kind !== "user") continue;
      const text = (e.data.content || [])
        .filter((c) => c && c.type === "text")
        .map((c) => c.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (text) return text.slice(0, 90);
    }
    return "";
  }

  async function invoke(command, args) {
    if (command === "apps") return { apps: os.apps() };
    if (command === "activity") {
      return { actions: (os.brain && os.brain.journal ? os.brain.journal : []).slice(-300) };
    }

    /* ---- sessions worth metering -------------------------------------
       Enumerated through the store, and the Session OBJECT is what gets
       read — `seq`, `events` and `header` are members of it, and an id
       string would have none of them. Plain fields come back out: a Session
       is a live object with a private log and a surface manager, and handing
       one to a browser over the command bus would serialise to noise. */
    if (command === "sessions") {
      /* `seam:false` rather than a throw. A profile that composes no session
         store should open the Ledger and say the meter is unavailable — the
         same distinction the skills registry forces, where an empty list
         means "none configured" and not "failed". */
      if (!sessions) return { seam: false, sessions: [] };
      const out = [];
      for (const s of (sessions.list ? sessions.list() : [])) {
        /* Worth showing = it has logged something. A session that exists but
           has never taken a turn has nothing to account for, and a row of
           zeroes sitting beside real rows reads as a measurement of nothing
           rather than as an absence of measurement. */
        if (!(s.seq > 0)) continue;
        out.push({
          id: String(s.id),
          label: labelOf(s),
          createdAt: (s.header && s.header.createdAt) || null,
          events: s.seq,
          /* A subagent child is a real session with real usage, but it is not
             one the user started. Marked rather than hidden: its tokens are
             spent either way, and folding them into the parent silently would
             be its own small invention. */
          child: !!(s.header && (s.header.parentSession || s.header.origin === "subagent")),
        });
        if (out.length >= MAX_SESSIONS) break;
      }
      out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return { seam: true, sessions: out };
    }

    /* ---- what one session has actually cost ---------------------------
       Note the return shape, and note what is not in it. `os.sys.tokens`
       resolves the Session for the meter (measure() takes the session, not
       its id) and hands back five counts. There is no money in it, and none
       is added here: converting tokens to a currency needs a price list the
       harness does not hold, and inventing one is exactly the thing this
       work exists to delete. If real configured pricing ever lands, it lands
       as a field on this shape — not as a multiplication in the browser. */
    if (command === "tokens") {
      const id = String((args && args.sessionId) || "").trim();
      if (!id) throw new Error("ledger: tokens needs a sessionId");
      return os.sys.tokens(id);
    }

    throw new Error('ledger: unknown command "' + command + '"');
  }

  os.registerApp({
    id: "ledger",
    name: "Ledger",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-ledger",
    icon: "i-ledger",
    tile: "g-ledger",
    window: { w: 880, h: 600, minW: 460, minH: 340, multi: false },
    placement: { dock: true, desktop: true, order: 60 },
    aliases: ["ledger","audit","trail","history","tokens","usage"],
    permissions: { grant: [], deny: [] },
    contributes: { tools: [], commands: ["apps", "activity", "sessions", "tokens"],
      /* Commands that only read. Polling these must not enter the journal —
         and the meter tab polls two of them, one of them per session. */
      readOnly: ["apps", "activity", "sessions", "tokens"] },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  console.log("[app-ledger] layer 3 registered - 4 commands");
}
