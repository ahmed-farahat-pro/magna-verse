import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

/**
 * Marketplace — the app that installs other apps.
 *
 * It owns no catalogue of its own: `os.market` does, because installing is a
 * privileged operation that shells out to the harness's plugin command, and
 * that must stay on layer 2 where it can be gated. This app is a view over it.
 *
 * @module @magna/app-market
 */
export const name = "magna-app-market";
export const inject = ["magnaOS"];

const HERE = dirname(fileURLToPath(import.meta.url));

export function apply(ctx) {
  const os = ctx.magnaOS;

  /**
   * Read one seam and answer in a shape that keeps its three outcomes apart.
   *
   * "Absent", "empty" and "failed" are three different facts and the tabs draw
   * a different thing for each, so flattening them into a bare list — which is
   * what these two commands used to return — throws away the only information
   * a reader of an empty grid actually needs. `os.sys` raises one specific
   * phrase for a service the profile does not compose; anything else is a real
   * failure and keeps its own message rather than being laundered into silence.
   *
   * @param key   what to call the list in the reply, so the browser reads one name
   * @param read  the os.sys call, deferred so its throw lands in here
   */
  async function seam(key, read) {
    try {
      return { available: true, [key]: await read(), error: null };
    } catch (e) {
      const uncomposed = String(e.message).includes("does not compose");
      return { available: !uncomposed, [key]: [], error: uncomposed ? null : e.message };
    }
  }

  async function invoke(command, args) {
    switch (command) {
      case "list":
        return { items: await os.market.list() };
      case "install":
        return os.market.mutate("add", args.target);
      case "remove":
        return os.market.mutate("remove", args.target);
      /* Empty is the expected answer here, not the sad one: the registry is
         composed and discovery runs, but the provider that reads skills off
         disk is not in this profile. The command reports that faithfully and
         lets the tab do the explaining. */
      case "skills":
        return seam("skills", () => os.sys.skills());
      /* The delegation transports, not the running children. Task Manager owns
         "who is running"; this is "what could a delegation be started on". */
      case "subagents":
        return seam("providers", () => os.sys.subagents());
      case "models":
        return os.harness.models();
      case "automations":
        return os.harness.schedule();
      default:
        throw new Error('market: unknown command "' + command + '"');
    }
  }

  os.registerApp({
    id: "market",
    name: "Marketplace",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-market",
    icon: "i-market",
    tile: "g-market",
    window: { w: 760, h: 560, minW: 420, minH: 320, multi: false },
    placement: { dock: true, desktop: true, order: 40 },
    aliases: ["market", "marketplace", "apps", "install", "store"],
    permissions: { grant: ["plugins:install", "plugins:remove"], deny: ["net:egress"] },
    contributes: { tools: [], commands: ["list", "install", "remove", "skills", "subagents", "models", "automations"],
      /* Commands that only read. Polling these must not enter the journal. */
      readOnly: ["list", "skills", "subagents", "models", "automations"] },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  console.log("[app-market] layer 3 registered - install and removal are real");
}
