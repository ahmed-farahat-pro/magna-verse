import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

/**
 * "What can I do?" — the way in for someone who does not yet know the desktop.
 *
 * Nineteen apps is past the point where a dock teaches you anything. Somebody
 * who wants to "get the action items out of yesterday's meeting" has to already
 * know that Tasks exists, that it takes meeting notes, and that it is not the
 * same thing as Notes. That is knowledge the product should supply, not demand.
 *
 * ── The model suggests; it does not decide ──────────────────────────────────
 * This asks a model which app fits, and then throws away anything it says that
 * does not name a REAL app. The catalogue below is the only source of truth,
 * and the client matches every suggestion against it by id before drawing a
 * card. A model that invents "MagnaCalendar" produces nothing rather than a
 * button that fails when pressed — which is the whole difference between a
 * helpful suggestion and a lie with a nice icon.
 *
 * That is also why the catalogue is assembled here and not in the browser: the
 * prompt has to contain what is genuinely installed on THIS deployment, and the
 * marketplace state has to be read the same way the Marketplace reads it, or
 * the helper offers to install something already running.
 *
 * @module @magna/app-helper
 */

export const name = "magna-app-helper";
export const inject = ["magnaOS"];

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * A handful of things people actually arrive wanting to do.
 *
 * Deliberately written as goals in a person's words, not as feature names —
 * "write a document" rather than "Docs". They are the fallback when no model is
 * reachable, and they are also the examples shown before anyone types, because
 * a blank box with a cursor teaches nothing about what a system can do.
 */
const STARTERS = [
  { say: "Write a document",                      app: "docs" },
  { say: "Build a slide deck",                    app: "slides" },
  { say: "Work out numbers in a spreadsheet",     app: "sheets" },
  { say: "Open a code project and change it",     app: "code" },
  { say: "Clone a repo from GitHub or GitLab",    app: "code" },
  { say: "Jot something down quickly",            app: "notes" },
  { say: "Get action items out of meeting notes", app: "tasks" },
  { say: "See what my agents are doing",          app: "agents" },
  { say: "Read and triage my mail",               app: "mail" },
  { say: "Run a shell command",                   app: "terminal" },
  { say: "Try an HTTP API",                       app: "api" },
  { say: "Connect GitHub, GitLab or Jira",        app: "conn" },
  { say: "See what the agent did and why",        app: "trajectory" },
  { say: "Check what a session cost",             app: "ledger" },
  { say: "See my data and what I may read or write", app: "db" },
];

export function apply(ctx) {
  const os = ctx.magnaOS;

  async function invoke(command, args) {
    switch (command) {
      /**
       * Everything the helper is allowed to suggest.
       *
       * `installed` comes from the live registry, `available` from the same
       * catalogue the Marketplace reads — so an app the user removed is offered
       * as an install rather than as an open, and an app that is running is
       * never offered as an install.
       */
      case "catalogue": {
        const installed = os.apps().map((a) => ({
          id: a.id,
          name: a.name,
          category: (a.contributes && a.contributes.category) || "",
          /* The manifest's own words. A tagline written by the app's author
             beats anything this file could guess about it. */
          tagline: a.tagline || "",
          commands: ((a.contributes || {}).commands || []).slice(0, 12),
        }));
        const running = new Set(installed.map((a) => a.id));

        let available = [];
        try {
          const items = await os.market.list();
          available = items
            .filter((i) => !running.has(i.appId))
            .map((i) => ({
              id: i.appId, name: i.name, category: i.category,
              tagline: i.tagline || i.description || "",
              state: i.state, pkg: i.pkg, dir: i.dir, glyph: i.glyph,
            }));
        } catch { /* no marketplace: suggest only what is running */ }

        return { installed, available, starters: STARTERS };
      }

      /**
       * Turn a model's answer into something safe to draw.
       *
       * The browser sends whatever the model produced; this resolves the named
       * ids against the real catalogue and drops the rest. Doing the matching
       * here rather than in the client means one place decides what "a real
       * app" means, and the client cannot be talked into rendering a button for
       * something that does not exist.
       */
      case "resolve": {
        const wanted = Array.isArray(args.ids) ? args.ids.map(String) : [];
        const installed = os.apps();
        const byId = new Map(installed.map((a) => [a.id, a]));

        let cat = [];
        try { cat = await os.market.list(); } catch { cat = []; }
        const avail = new Map(cat.map((i) => [i.appId, i]));

        const out = [];
        for (const id of wanted) {
          const app = byId.get(id);
          if (app) {
            out.push({ id, name: app.name, tagline: app.tagline || "", action: "open" });
            continue;
          }
          const item = avail.get(id);
          if (item) {
            out.push({
              id, name: item.name, tagline: item.tagline || item.description || "",
              action: item.state === "needs-restart" ? "restart" : "install",
              /* The Marketplace installs by DIRECTORY, not by package name —
                 the package is linked from the workspace, never fetched. Send
                 the same target it sends, or the install fails on a name npm
                 cannot resolve. */
              target: item.dir, pkg: item.pkg,
            });
          }
          /* Named something that is neither installed nor installable: dropped
             silently. A suggestion nobody can act on is not a suggestion. */
        }
        return { suggestions: out };
      }

      default:
        throw new Error('helper: unknown command "' + command + '"');
    }
  }

  os.registerApp({
    id: "helper",
    name: "What can I do?",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-helper",
    icon: "i-help",
    tile: "g-help",   /* both added to the Console sprite alongside this app */
    window: { w: 640, h: 560, minW: 380, minH: 340, multi: false },
    /* Pinned and first: this is the app that explains the others. */
    placement: { dock: true, desktop: true, order: 1 },
    aliases: ["help", "what", "start", "guide", "how", "find"],
    permissions: { grant: [], deny: ["fs:write", "net:egress"] },
    contributes: {
      tools: [],
      commands: ["catalogue", "resolve"],
      /* Both only read. The helper is opened constantly and must not fill the
         journal with entries about somebody looking for a button. */
      readOnly: ["catalogue", "resolve"],
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  console.log("[app-helper] layer 3 registered - suggestions matched against the real catalogue");
}
