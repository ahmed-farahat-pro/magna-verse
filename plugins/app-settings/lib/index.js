import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

/**
 * Settings — the deployment's real configuration.
 *
 * ── What this replaces ──────────────────────────────────────────────────────
 * The Console's built-in Settings had nine panes — General, Appearance, Spaces,
 * Models, Sovereignty, Roles, Pipelines, Memory, About. Every value on them was
 * either a string literal in the page or a `localStorage` key that nothing else
 * read. Not one of them touched `~/.dsh/settings.yaml`, which is where this
 * deployment's configuration actually lives and where every value that matters
 * is set. The screen was a picture of a settings app.
 *
 * ── Why this was thought to be impossible ───────────────────────────────────
 * `docs/harness-worklist.html` records "Settings that write settings" as
 * BLOCKED — "the seam does not resolve". That came from our own boot line
 * printing `seams absent (1): settings` at every start.
 *
 * The seam was always there. `dsh-settings-file` is the only one of the
 * thirteen with an `async *[Service.init]` — it reads a file and builds a
 * watcher before publishing — so a probe taken one macrotask after apply()
 * finds every other seam and misses that one. The line was early, not wrong
 * about the world; it was wrong about the moment. The harness's own RPC had
 * been reading and writing the same seam through `ctx.get("settings")` the
 * entire time. The boot line now waits and corrects itself.
 *
 * ── The rule this app follows ───────────────────────────────────────────────
 * Show what is true, and offer to change only what the OS has decided a desktop
 * may change (`SETTABLE` in web-os/os/lib/sys.js). Everything else is rendered
 * read-only rather than hidden — a person should be able to SEE that
 * `agent-presets.default` is `cordis` even on a build where they may not change
 * it, because that value explains behaviour they are living with.
 *
 * @module @magna/app-settings
 */

export const name = "magna-app-settings";
export const inject = ["magnaOS"];

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * Plain-language notes for the namespaces worth explaining.
 *
 * Deliberately not a rename: the key shown is the real namespace, because that
 * is what appears in `settings.yaml` and in every error message the harness
 * produces. A friendly label that hides the real name makes the file and the
 * screen two different vocabularies for one thing.
 */
const NOTES = {
  permission:
    "How much a new session may do before it stops and asks you. This is the " +
    "single most consequential setting on this screen.",
  "agent-presets":
    "Which agent composition new sessions use. `cordis` is the preset-authoring " +
    "one and does not mount on this profile — if it is the default here, every " +
    "session that does not override it fails to start.",
  "agent-default-model": "The model a new session begins on.",
  "llm-pi-ai": "Model providers you have added. The Add-a-model sheet writes here.",
  "llm-deepseek": "The built-in DeepSeek route.",
  "ui-theme": "Light or dark, as the harness sees it. The desktop's own themes are separate.",
  "web-search-deepseek": "Web search, and the credential it uses.",
  shell: "How shell commands are run for agents.",
  locale: "Language and formatting.",
  "ui-conversation": "Conversation display options.",
  "ui-onboarding": "Which welcome notices have been shown.",
  "agent-loop": "Agent turn behaviour.",
};

export function apply(ctx) {
  const os = ctx.magnaOS;

  async function invoke(command, args, caller) {
    switch (command) {
      /**
       * Every namespace, plus the permission presets this deployment offers.
       *
       * One call rather than two: the permission pane needs both the current
       * value (a setting) and the menu of choices (a seam), and fetching them
       * separately means a window where the screen can show a current value
       * that is not in the list it is offering.
       */
      case "read": {
        const namespaces = os.sys.settings({ redactSecrets: true }).map((ns) => ({
          ...ns,
          note: NOTES[ns.ns] || "",
        }));
        let permissions = null;
        try {
          permissions = os.sys.permissionPresets();
        } catch (e) {
          /* Composed everywhere we have seen, but this app must not go blank if
             a profile drops it — the other twelve namespaces are still useful. */
          permissions = { current: null, presets: [], error: e.message };
        }
        return { namespaces, permissions, writablePath: null };
      }

      /**
       * Change one value.
       *
       * `expectedRevision` is required, not optional. Two desktops open on one
       * deployment is the ordinary case, and without it the second write wins
       * silently over a value the first person is still reading.
       */
      case "write": {
        const { ns, path, value, revision } = args;
        if (!ns || !Array.isArray(path) || !path.length) {
          throw new Error("settings: a namespace and a path are both required.");
        }
        const ops = [value === undefined || value === null
          ? { op: "unset", path }
          : { op: "set", path, value }];
        const r = await os.sys.settingsWrite(ns, ops, revision);
        os.observe({
          appId: "settings", verb: "write", target: ns + "." + path.join("."),
          /* The VALUE is deliberately absent from the summary. This namespace
             set includes credential references, and a journal is a thing people
             paste into bug reports. */
          summary: "changed " + ns + "." + path.join("."),
          actor: "human",
        });
        return r;
      }

      default:
        throw new Error('settings: unknown command "' + command + '"');
    }
  }

  os.registerApp({
    id: "settings",
    name: "Settings",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-settings",
    icon: "i-gear",
    tile: "g-set",
    window: { w: 860, h: 620, minW: 460, minH: 380, multi: false },
    placement: { dock: true, desktop: true, order: 90 },
    aliases: ["settings", "preferences", "config", "permissions", "prefs"],
    permissions: { grant: [], deny: ["fs:write", "net:egress"] },
    contributes: {
      tools: [],
      commands: ["read", "write"],
      /* `read` is polled when the window opens and after every write. A
         settings screen that fills the journal with the act of looking at
         settings is the Brain-app mistake with a different name. */
      readOnly: ["read"],
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  console.log("[app-settings] layer 3 registered - real settings.yaml, permission presets from the seam");
}
