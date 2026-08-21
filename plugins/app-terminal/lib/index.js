import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";

/**
 * Terminal — a layer-3 app plugin, and now actually a terminal.
 *
 * ── What this replaces ──────────────────────────────────────────────────────
 * Forty-five lines with two commands, `apps` and `activity`, neither of which
 * a shell has ever had. The browser half asked an AGENT to please run the
 * command with its bash tool and then scraped the tool result out of the
 * session log. That is a chat window with a `$` in front of the input: no
 * process persists between commands, so `cd` did nothing, `export` did
 * nothing, and anything that asked a question hung until the turn timed out.
 *
 * Meanwhile the repo's own cordis.patch.yml composes `ctx.terminals` AND the
 * `dsh-terminal-bash` backend that spawns for it, and this package called it
 * zero times. The capability was switched on and never wired.
 *
 * ── What a PTY buys, precisely ──────────────────────────────────────────────
 * `os.sys.shell()` runs one command line in a fresh process. `cd /tmp` there
 * changes the directory of a process that has already exited by the time the
 * answer arrives, so every command starts from the same place forever. A PTY
 * is one live bash holding one live process group: `cd` sticks, `export`
 * sticks, `source` sticks, a program that prompts gets to receive the answer.
 * That is the whole difference, and it is why both seams exist.
 *
 * ── Confinement ─────────────────────────────────────────────────────────────
 * Two facts that must agree, and the second one is the one that is easy to
 * miss. `cwd` on the spawn says where the shell OPENS. The sandbox's
 * workspaceRoot — what decides where it may WRITE — is resolved by the backend
 * from `owner.session`, so it comes from the agent session that owns the PTY
 * and not from anything this file passes. The browser therefore creates its
 * session with the same folder as its cwd (exactly as app-code does), and this
 * app validates that folder here as well: reachable from a browser means
 * checked at this boundary too, not only inside the sandbox.
 *
 * @module @magna/app-terminal
 */
export const name = "magna-app-terminal";
export const inject = ["magnaOS"];

const HERE = dirname(fileURLToPath(import.meta.url));

/** The default place to open a shell, resolved so both halves agree on it. */
async function defaultCwd() {
  try { return await realpath(homedir()); } catch { return homedir(); }
}

export function apply(ctx) {
  const os = ctx.magnaOS;

  /**
   * The folder a terminal may run in, validated as a real directory.
   *
   * Symlinks are resolved because the browser hands this same string to
   * `session.create`, whose cwd becomes the sandbox root: if the two sides
   * disagree by one symlink the shell opens in the right place and is refused
   * every write, which reads like a broken sandbox and is really two spellings
   * of one directory.
   */
  async function folderOf(args) {
    const raw = String((args && args.cwd) || "").trim() || (await defaultCwd());
    let real;
    /* The raw ENOENT from realpath names a syscall, and this string is going
       into a terminal window where the answer to "why" has to be the folder. */
    try { real = await realpath(raw); }
    catch { throw new Error("terminal: there is no folder at " + raw); }
    if (!(await stat(real)).isDirectory()) throw new Error("terminal: " + real + " is not a folder");
    return real;
  }

  /** Both halves address one PTY by (agent session, terminal id). */
  function pair(args) {
    const sessionId = String((args && args.sessionId) || "").trim();
    const id = String((args && args.id) || "").trim();
    if (!sessionId) throw new Error("terminal: no agent session — the window must create one first");
    if (!id) throw new Error("terminal: no terminal id");
    return { sessionId, id };
  }

  async function invoke(command, args) {
    switch (command) {
      /* Where to open, asked before anything is created. The browser needs it
         BEFORE `open`, because the session it creates has to carry the same
         folder as its cwd, and a browser cannot know this machine's home. */
      case "home":
        return { cwd: await defaultCwd() };

      case "open": {
        const sessionId = String((args && args.sessionId) || "").trim();
        if (!sessionId) throw new Error("terminal: open needs the sessionId of a live agent session");
        const cwd = await folderOf(args);
        const t = await os.sys.terminalOpen(sessionId, { cwd });
        scope.observe({
          actor: "user", verb: "open", target: cwd,
          summary: "opened a shell in " + cwd, sessionId,
        });
        return { ...t, cwd };
      }

      /* Keystrokes, or a command line. `submit:false` writes the text without
         Enter, which is how an answer to a running program's prompt gets in. */
      case "send": {
        const { sessionId, id } = pair(args);
        const text = String(args.text ?? "");
        if (text.length > 8000) throw new Error("terminal: that line is too long to be one command");
        const submit = args.submit !== false;
        const r = os.sys.terminalSend(sessionId, id, text, { submit });
        /* Only submitted lines are journalled. Logging every keystroke of an
           answer to a password prompt would put it in the Ledger, and the
           Ledger is meant to be readable by people other than the typist. */
        if (submit && text.trim()) {
          scope.observe({
            actor: "user", verb: "run", target: text.slice(0, 120),
            summary: "ran: " + text.slice(0, 120), sessionId,
          });
        }
        return r;
      }

      /* The poll. Read-only and declared as such below, or a terminal running
         one command would write four journal entries a second. */
      case "read": {
        const { sessionId, id } = pair(args);
        return os.sys.terminalRead(sessionId, id, Number(args.offset) || 0);
      }

      case "close": {
        const { sessionId, id } = pair(args);
        return os.sys.terminalClose(sessionId, id, "the Terminal window closed it");
      }

      default:
        throw new Error('terminal: unknown command "' + command + '"');
    }
  }

  const dispose = os.registerApp({
    id: "terminal",
    name: "Terminal",
    publisher: "Magna",
    version: "0.2.0",
    pkg: "@magna/app-terminal",
    icon: "i-term",
    tile: "g-code",
    window: { w: 880, h: 600, minW: 460, minH: 340, multi: true },
    placement: { dock: true, desktop: true, order: 50 },
    aliases: ["terminal", "shell", "console", "bash", "pty"],
    permissions: { grant: ["shell:execute"], deny: ["shell:unattended"] },
    contributes: {
      tools: [],
      commands: ["home", "open", "send", "read", "close"],
      /* Commands that only read. Polling these must not enter the journal. */
      readOnly: ["home", "read"],
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  /* The scoped handle stamps `appId` itself, so this app cannot log activity in
     another app's name even if it tried. */
  const scope = dispose.scope;

  console.log("[app-terminal] layer 3 registered - a real PTY through ctx.terminals");
}
