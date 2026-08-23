/**
 * Magna IDE — the host half.
 *
 * The IDE is unusual among these plugins in that almost all of its work is in
 * the browser: it talks to the agent through MVDsh, builds a .magna in the page,
 * and installs it through the same `/desktop/__os/market/upload` route a person
 * uses by hand. So this half is deliberately thin — it registers the app and
 * answers one trivial command that the verification checklist can probe.
 *
 * It does NOT wrap the upload endpoint or the agent. Those already exist and are
 * reached directly from the client, because routing a multi-megabyte bundle or a
 * streamed turn back through the command bus (whose body cap is 1 MB) would be
 * inventing a second, worse path to something that already works.
 */

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

export const name = "magna-app-magna-ide";
export const inject = ["magnaOS"];

export function apply(ctx) {
  const os = ctx.magnaOS;

  async function invoke(command, args, caller) {
    switch (command) {
      case "ping":
        /* Exists so the verification checklist has a command to call, and so
           the app is reachable from the agent as well as from its own UI. */
        return { ok: true, workspace: (caller && caller.workspaceId) || null };

      default:
        throw new Error('magna-ide: unknown command "' + command + '"');
    }
  }

  os.registerApp({
    id: "magna-ide",
    name: "Magna IDE",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-magna-ide",
    icon: "i-spark",
    tile: "g-flow",
    window: { w: 1180, h: 760, minW: 720, minH: 520, multi: false },
    placement: { dock: false, desktop: true, order: 40 },
    aliases: ["ide", "build app", "create app", "magna app", "new app"],
    permissions: { grant: [], deny: ["fs:write", "net:egress"] },
    contributes: {
      tools: [],
      commands: ["ping"],
      readOnly: ["ping"],
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  console.log("[app-magna-ide] layer 3 registered — describe an app, watch it run, export a .magna");
}
