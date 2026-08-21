import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

/**
 * Task Manager — what is actually running, and what it has actually cost.
 *
 * What this replaces: the Console's `MOUNT.tasks` "Agents" tab, four invented
 * rows with invented runtimes and an invented "AI spend SAR 12.40" stat card.
 * Every figure on that screen was a string literal in the page. This one has
 * no literals in it at all: the rows come from `ctx.agents` and the numbers
 * from `ctx.sessionProjections`, so an empty table means nothing is running
 * rather than meaning the mock was not wired up.
 *
 * That attribution used to read `ctx.tokenMeter`, and it was wrong — which is
 * worth leaving a note about, because a comment naming the wrong source is how
 * an audit concludes a seam is in use when nothing calls it. `tokenMeter.
 * measure()` returns a context-occupancy surface (`{surfaceTokens,
 * surfaceDeltaTokens, totalTokens, nodes}`), not the per-bucket counts this
 * screen shows. Those live on the projection, under `values.tokenUsage`, and
 * `os.sys.tokens()` reads them there. `ctx.tokenMeter` is injected by the OS
 * and called zero times.
 *
 * It ships as a plugin rather than as an edit to the Console for two reasons.
 * The Console is already the largest file in the repo and this would grow it
 * again; and a truthful task manager should be removable — `dsh plugin remove`
 * takes the window, the dock entry and the command handler with it, which is
 * not something a `MOUNT.*` function can offer.
 *
 * ── No money column ────────────────────────────────────────────────────────
 * The meter counts tokens. Turning tokens into a currency needs a price list
 * per model per date, which the harness does not hold — so a cost column here
 * would be exactly the invented number this app exists to delete. Tokens are
 * what is measured, so tokens are what is shown.
 *
 * @module @magna/app-agents
 */
export const name = "magna-app-agents";

/* `magnaOS` and nothing else. The agent registry and the token meter are both
   reached through `os.sys`, which is layer 2's job: an app that injected
   `ctx.agents` itself would be reaching around the OS it lives on. */
export const inject = ["magnaOS"];

const HERE = dirname(fileURLToPath(import.meta.url));

export function apply(ctx) {
  const os = ctx.magnaOS;

  async function invoke(command) {
    if (command !== "list") throw new Error('agents: unknown command "' + command + '"');

    /* `os.sys.agents()` returns plain fields, never Agent objects. Two reasons,
       and the second one is the one that bites: an Agent has methods and would
       serialise to noise over the command bus, and several seams authorize by
       Agent object IDENTITY rather than by id string — so anything that held
       one across a poll would be holding a stale handle. Nothing here caches. */
    const live = os.sys.agents();

    return {
      /* Measured at, not rendered at. The browser polls, so the row it is
         looking at is always a little old; saying when is cheaper than
         pretending otherwise. */
      at: Date.now(),
      agents: live.map((a) => {
        let tokens = null;
        let unmeasured = null;
        /* Per agent, because one session the meter cannot resolve must not
           blank the whole table. `tokens` stays null rather than falling back
           to zero: zero is a claim that the session spent nothing, and this
           app's whole value is that it never claims anything it did not
           measure. The UI shows an em dash and the reason. */
        try { tokens = os.sys.tokens(a.id); }
        catch (e) { unmeasured = e.message; }
        return { id: a.id, status: a.status, root: a.root, tokens, unmeasured };
      }),
    };
  }
  /* Note what `invoke` does NOT do when nothing is running: it does not throw.
     An empty list is the ordinary answer here — most of the time no agent is
     mid-turn — and it is different in kind from the agents seam being absent
     from the profile, which does throw, out of `need()` in sys.js, with a
     message naming the missing seam. Failure and silence read differently on
     screen because they are different things. */

  os.registerApp({
    id: "agents",
    name: "Task Manager",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-agents",
    icon: "i-task",
    tile: "g-task",
    window: { w: 760, h: 460, minW: 460, minH: 260, multi: false },
    /* Beside Trajectory, which answers the neighbouring question: that one is
       what an agent did, this one is what it is doing. */
    placement: { dock: true, desktop: true, order: 26 },
    aliases: ["agents", "tasks", "task manager", "running", "processes", "activity monitor", "what is running"],
    permissions: { grant: ["sessions:read"], deny: ["sessions:write", "net:egress"] },
    contributes: { tools: [], commands: ["list"],
      /* `list` only reads, and the window polls it every two seconds. Left off
         this list every poll would enter the journal, and the audit trail would
         fill with this app watching rather than with anyone doing anything. */
      readOnly: ["list"] },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  console.log("[app-agents] layer 3 registered - live agents, measured tokens");
}
