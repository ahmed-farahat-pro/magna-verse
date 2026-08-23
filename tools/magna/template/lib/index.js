/**
 * __APP_TITLE__ — the host half.
 *
 * This runs in Node, inside the harness, and it is a Cordis plugin: three
 * exports, and `apply` is called once when the app is mounted.
 *
 * The only thing it may reach is `ctx.magnaOS`. That is the layering, and it is
 * deliberate — an app plugin that could reach ctx.tools or ctx.webServer would
 * not be an app, it would be a second OS. Everything you need arrives through
 * `os`: os.sys for files, shell and http; os.data for per-workspace documents;
 * os.invoke to call another app; os.observe to put something in the journal.
 *
 * NOTE ON IMPORTS: node: builtins and relative paths only. An uploaded app has
 * no node_modules, so a bare import throws at mount and the message you get is
 * two layers away from the cause. `magna check` refuses them for that reason.
 */

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

export const name = "example-app-__APP_ID__";

/** The one service an app injects. Adding others is not a supported shape. */
export const inject = ["magnaOS"];

export function apply(ctx) {
  const os = ctx.magnaOS;

  /* In-memory for the scaffold. Real apps put data in os.data (per workspace,
     row-level security, survives a restart) or in a storage domain. */
  const items = [];

  /**
   * One handler for both callers.
   *
   * A button in the browser half and a tool call from the agent arrive here the
   * same way, with the same three arguments. That is the whole point of the
   * command bus: there is no second path for the model, so an app cannot be
   * half-built for one of them.
   *
   * @param command  one of `contributes.commands`
   * @param args     whatever the caller sent
   * @param caller   {userId, email, workspaceId, jwt, guest} — derived from the
   *                 session, never from the request body. The only honest way
   *                 to be workspace-aware.
   */
  async function invoke(command, args, caller) {
    switch (command) {
      case "list":
        return { items, workspace: (caller && caller.workspaceId) || null };

      case "add": {
        const text = String((args && args.text) || "").trim();
        if (!text) throw new Error("Nothing to add — send { text }.");
        const item = { id: String(Date.now()), text, at: new Date().toISOString() };
        items.unshift(item);
        return { ok: true, item };
      }

      default:
        /* Throw rather than return an error shape. The message is what the
           person reads, so write it for them. */
        throw new Error('__APP_ID__: unknown command "' + command + '"');
    }
  }

  os.registerApp({
    id: "__APP_ID__",
    name: "__APP_TITLE__",
    publisher: "Example",
    version: "0.1.0",
    pkg: "@example/app-__APP_ID__",

    /* icon and tile MUST be names the Console actually defines. The registry
       defaults are "i-app" and "g-default", and neither exists — omit them and
       your app renders with a blank icon on an unstyled tile, with nothing
       anywhere saying why. `magna check` verifies these against the real lists. */
    icon: "i-doc",
    tile: "g-docs2",

    window: { w: 720, h: 560, minW: 380, minH: 320, multi: false },
    placement: { dock: false, desktop: true, order: 500 },
    aliases: ["__APP_ID__"],
    permissions: { grant: [], deny: ["fs:write", "net:egress"] },

    contributes: {
      tools: [],
      commands: ["list", "add"],
      /* Commands that only read. Everything else is journalled, and a polling
         read that is not declared here fills the journal with the fact that you
         poll — the Brain app once produced 492 of 500 entries that way. */
      readOnly: ["list"],
    },

    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);
}
