import { fileURLToPath } from "node:url";
import { dirname, resolve, join, relative, sep, basename } from "node:path";
import { realpath, stat, mkdir, readFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { z } from "zod";
import { makeDevices } from "./devices.js";

/**
 * Code — a layer-3 app plugin.
 *
 * What this replaces: the Console's `MOUNT.code`, a 1,250-line Monaco IDE whose
 * "projects" were four string literals in the page and whose assistant,
 * `CX_INTENTS`, was ten keyword matchers computing canned replies. It looked
 * like a coding agent and could not read a single file on disk.
 *
 * ── This app is a window, not an agent ──────────────────────────────────────
 * The harness already ships four coding agents as presets — `standard`, `code`,
 * `minimal`, `cordis` — all of them `trust=system`. So there is nothing to
 * build here except a UI onto one that is already running. We use `standard`,
 * and we name it explicitly, because the inherited default is `cordis`: the
 * preset-AUTHORING agent, which is not what anyone opening a project wants.
 *
 * ── Confinement is the harness's job, and then ours as well ─────────────────
 * `session.create({ cwd })` sets SessionHeader.cwd, which becomes the sandbox's
 * workspaceRoot, which is what bash / read / write / edit / glob / grep resolve
 * against. So "the agent cannot leave this folder" is a harness guarantee
 * rather than string filtering on our side.
 *
 * We ALSO check every path at this boundary, in `within()` below. Not because
 * the sandbox is doubted, but because these commands are reachable from the
 * browser independently of any agent session — a path check that exists only
 * inside the sandbox does not cover the app's own read and write commands.
 * Two walls, and the one here resolves symlinks so a link pointing out of the
 * project is refused rather than followed.
 *
 * ── Why writes stop and ask ────────────────────────────────────────────────
 * `tool-fs`'s write and edit already ship a `card: 'diff'` with whole-file
 * before/after, and the agent loop emits the tool/call frame BEFORE asking for
 * approval. But in the shipped web composition nothing returns `{kind:'ask'}` —
 * the sandbox allows writes under the session's own cwd outright, so an agent
 * editing inside the project applied its changes with no prompt at all. The
 * `tools/pre-execute` listener at the bottom of this file is that missing
 * piece, and it is the difference between "show me the diff first" being a
 * feature and being a screenshot.
 *
 * ── git, and the one thing this app refuses to do for you ───────────────────
 * `gitStatus`, `gitHead`, `gitStage`, `gitUnstage` and `gitCommit` all run git
 * through `os.sys.spawn` with an argv array. Never `os.sys.shell`: that seam
 * ends in `bash -c <string>`, and every argument here is built from something
 * the user picked — a path they ticked, a message they typed — so quoting would
 * be the only thing between a filename and a command.
 *
 * There is no `git commit -a` in this file and there is no code path that
 * stages anything as a side effect of doing something else. A commit button
 * that stages for you has deleted the only step where you choose what goes in,
 * and this app exists to keep that kind of step. The agent gets no git tool
 * either — if it wants to commit it must propose a shell command, which lands
 * in the same approval gate as everything else it asks for.
 *
 * ── searching ───────────────────────────────────────────────────────────────
 * `find` and `grep` walk the project rather than shelling out to `git grep`,
 * because a folder that is not a repository has to work too, and one
 * implementation that always works beats two that disagree about untracked
 * files. Both are capped and both REPORT their caps: a search that quietly
 * stopped early is a search that lies about what is not there.
 *
 * @module @magna/app-code
 */

export const name = "magna-app-code";
export const inject = ["magnaOS", "tools", "storageDomain"];

const HERE = dirname(fileURLToPath(import.meta.url));

/* Tools that change a file. Matched by name because that is what the
   pre-execute hook is given; `str_replace_editor` is included even though no
   shipped preset composes it, so swapping presets later does not silently open
   a hole. */
const WRITING_TOOLS = new Set(["write", "edit", "str_replace_editor", "notebook_edit"]);

/* Tools that run a command. Gated for the same reason writes are, and arguably
   more: a shell command can do everything a write can and then some, and unlike
   a diff you cannot always tell what it will do by reading it. Shown to the
   user as the exact command line, never summarised. */
const SHELL_TOOLS = new Set(["bash", "shell", "run_command", "execute_command"]);

/* Skipped when walking a tree. Descending into node_modules turns "show me
   this project" into tens of thousands of entries and a visibly hung window. */
const SKIP_DIRS = new Set([
  "node_modules", ".git", ".hg", ".svn", "dist", "build", ".next", ".turbo",
  "__pycache__", ".venv", "venv", ".pytest_cache", "target", ".gradle",
  ".idea", ".vscode", "coverage", ".DS_Store",
]);

/* Read as text up to here. Above it the editor is not the right tool and the
   browser would be asked to hold the whole thing as a string. */
const MAX_TEXT_BYTES = 1024 * 1024;

/* What a vision model will actually accept. Not "any image": a .bmp or a .tiff
   is an image to a person and an unsupported media type to every provider we
   can reach, and finding that out from a 400 several seconds after sending is
   worse than being told here. SVG is deliberately absent — it is markup, it can
   carry script, and a model reads it better as text anyway. */
const IMAGE_TYPES = new Map([
  ["png", "image/png"], ["jpg", "image/jpeg"], ["jpeg", "image/jpeg"],
  ["gif", "image/gif"], ["webp", "image/webp"],
]);

/* Cap on one attached image, before base64. Providers differ and the session's
   own `imageLimits` projection is the authority for a given turn — this is the
   floor below which we do not even bother asking. base64 inflates by 4/3, so
   5 MB on disk is ~6.7 MB on the wire. */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/* Characters of file content one `bundle` call may return. Roughly 15k tokens
   at four characters each — enough to hand over a feature's worth of code, and
   short of filling a small model's whole window with attachments so that the
   conversation itself has nowhere to go. The client can ask for less; it cannot
   ask for more than BUNDLE_CEILING. */
const BUNDLE_DEFAULT = 60000;
const BUNDLE_CEILING = 400000;

/* A new project's folder name. Deliberately narrow: this becomes a real
   directory, so "..", "/" and a leading dot are all refused rather than
   escaped. Anything rejected here is a name the user can simply retype. */
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/;

/* Where a clone may come from. Widening this is one line — but it should be a
   decision, not a default: an allow-list is what stops a pasted URL from
   pointing the clone at an internal host to see what answers. */
const CLONE_HOSTS = new Set(["github.com", "gitlab.com"]);

/**
 * Validate a clone URL, or refuse with a reason a person can act on.
 *
 * Everything here was established by running it against git 2.55.0 rather than
 * reasoned about, and two of the checks exist because the attack WORKED:
 *
 *   git clone "--upload-pack=touch /tmp/PWNED" repo
 *
 * git read the URL as an OPTION and shifted the directory into the repository
 * slot — and on a local transport `--upload-pack` executes. An argv array does
 * not prevent this, because the element is still a well-formed argument that
 * simply begins with a dash. `--` in the argv closes it; refusing a leading
 * dash here as well means the request fails loudly instead of quietly becoming
 * a different command.
 *
 * Credentials in the URL are refused because git writes the remote URL verbatim
 * into the clone's `.git/config` — a token pasted into the address bar would
 * end up on disk in the checked-out repo.
 */
export function validateCloneUrl(raw, hosts = CLONE_HOSTS) {
  const s = String(raw == null ? "" : raw).trim();
  if (s.length < 12 || s.length > 2048) throw new Error("That does not look like a repository URL.");
  /* Control characters and whitespace: a newline inside an argv element is
     legal and invisible, and it is how a "URL" smuggles a second thing. */
  if (/[\u0000-\u0020\u007F]/.test(s)) throw new Error("That URL contains invisible characters.");
  if (s[0] === "-") throw new Error("A repository URL cannot start with a dash.");
  if (s.includes("\\")) throw new Error("A repository URL cannot contain a backslash.");

  let u;
  try { u = new URL(s); } catch { throw new Error("That is not a complete URL — it should start with https://"); }

  if (u.protocol !== "https:") {
    throw new Error("Only https:// is supported here. SSH and git:// are not, and file:// never will be.");
  }
  if (u.username || u.password) {
    throw new Error("Leave the token out of the URL — git would write it into the repo's own config. " +
                    "Put it in the token field instead.");
  }
  if (u.port && u.port !== "443") throw new Error("Only the standard https port is allowed.");
  if (u.search || u.hash) throw new Error("Drop the ? or # from the end of the URL.");

  const host = u.hostname.toLowerCase();
  if (!hosts.has(host)) {
    throw new Error('Cloning from "' + host + '" is not enabled — currently ' +
                    [...hosts].join(" and ") + ".");
  }

  let decoded;
  try { decoded = decodeURIComponent(u.pathname); }
  catch { throw new Error("That URL's path is not valid."); }
  const seg = decoded.split("/").slice(1).filter((x, i, a) => !(i === a.length - 1 && x === ""));
  if (seg.length !== 2) throw new Error("The URL should look like https://" + host + "/owner/repo");
  for (const p of seg) {
    if (p === "." || p === ".." || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(p)) {
      throw new Error('"' + p + '" is not a valid owner or repository name.');
    }
  }
  return {
    url: u.origin + "/" + seg.join("/"),
    name: seg[1].replace(/\.git$/i, ""),
  };
}

const Project = z.object({
  root: z.string(),
  name: z.string().default(""),
  opened: z.number(),
});

/* One line of a project's review trail: a decision somebody made about this
   code. `who` is an email when the deployment has accounts and "" when it does
   not — an empty string is honest, a fabricated "you" is not. */
const LogEntry = z.object({
  at: z.number(),
  kind: z.string(),
  summary: z.string().default(""),
  detail: z.string().default(""),
  who: z.string().default(""),
});

const Log = z.object({
  key: z.string(),
  name: z.string().default(""),
  entries: z.array(LogEntry).default([]),
});

/* Version stays 1 while `logs` is added. The JSON backend rejects a medium
   whose stamped version differs from the spec's, and it fills a table the file
   has never seen with an empty map — so adding a table is free, and bumping the
   number would throw away every remembered project on this machine at open().
   Verified against dsh-storage-json: `state.tables.set(table, new Map())` when
   the key is absent, `version-mismatch` when the number moves. */
const SPEC = {
  name: "magna_code",
  version: 1,
  tables: {
    projects: { valueSchema: Project },
    logs: { valueSchema: Log },
  },
};

/* Files never worth reading as text in a content search. The size cap below
   catches most of the rest; this just avoids opening a 40 MB video to discover
   it has no null byte in the first block. */
const BINARY_EXT = /\.(png|jpe?g|gif|webp|avif|ico|icns|bmp|tiff?|pdf|zip|gz|tgz|bz2|xz|7z|rar|jar|war|class|so|dylib|dll|exe|bin|wasm|mp[34]|m4a|mov|avi|mkv|webm|wav|flac|ogg|ttf|otf|woff2?|eot|psd|sketch|db|sqlite3?|pack|idx)$/i;

/* The word after the opening fence, so a model reading a bundle knows it is
   looking at Python rather than guessing from the braces. Unknown extensions
   get an empty tag, which is a valid fence — better than labelling a `.conf`
   file as something it is not. */
const LANG_BY_EXT = new Map(Object.entries({
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx",
  ts: "typescript", tsx: "tsx", py: "python", rb: "ruby", go: "go", rs: "rust",
  java: "java", kt: "kotlin", swift: "swift", c: "c", h: "c", cpp: "cpp",
  cc: "cpp", hpp: "cpp", cs: "csharp", php: "php", sh: "bash", bash: "bash",
  zsh: "bash", fish: "bash", sql: "sql", html: "html", htm: "html",
  css: "css", scss: "scss", less: "less", json: "json", yml: "yaml",
  yaml: "yaml", toml: "toml", xml: "xml", md: "markdown", markdown: "markdown",
  vue: "vue", svelte: "svelte", lua: "lua", r: "r", dart: "dart", ex: "elixir",
  exs: "elixir", erl: "erlang", clj: "clojure", scala: "scala", pl: "perl",
}));

function langOf(path) {
  const dot = path.lastIndexOf(".");
  if (dot < 0) return "";
  return LANG_BY_EXT.get(path.slice(dot + 1).toLowerCase()) || "";
}

/* Where git's own hooks would be. A checkout's `.git/hooks` is code that came
   with the repository, and this app's whole contract is that nothing runs
   until somebody has seen it — so a commit made here runs no hooks, and the
   window says so beside the button rather than leaving you to find out. */
const NO_HOOKS = "/nonexistent/magna-no-hooks";

/* Passed to every git invocation. `env` on the spawn seam extends the parent
   minus anything that looks like a credential, so PATH survives and a token
   cannot arrive by ambient inheritance.

   GIT_OPTIONAL_LOCKS=0 is the one that matters for a window that polls: without
   it `git status` takes the index lock to refresh it, and a status running every
   few seconds will eventually collide with the user's own terminal. */
const GIT_ENV = {
  GIT_TERMINAL_PROMPT: "0",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_ASKPASS: "/nonexistent/magna-no-askpass",
  SSH_ASKPASS_REQUIRE: "never",
  GIT_OPTIONAL_LOCKS: "0",
  GIT_PAGER: "cat",
};

export async function apply(ctx) {
  const os = ctx.magnaOS;
  const devices = makeDevices(os);

  let domain = null;
  try { domain = await ctx.storageDomain.open(SPEC); }
  catch (e) { console.error("[app-code] durable storage unavailable: " + e.message); }
  const table = domain ? domain.table("projects") : null;
  const logTable = domain ? domain.table("logs") : null;
  const mem = new Map();
  const memLogs = new Map();

  ctx.effect(() => () => { if (domain) domain.close().catch(() => {}); }, "app-code: close storage domain");

  const projects = {
    values: () => (table ? [...table.entries()].map(([, p]) => p) : [...mem.values()]),
    set: (k, v) => (table ? table.put(k, v) : mem.set(k, v)),
    delete: async (k) => { if (table) await table.delete(k); else mem.delete(k); },
  };

  const localLogs = {
    get: (k) => (logTable ? logTable.get(k) : memLogs.get(k)),
    set: (k, v) => (logTable ? logTable.put(k, v) : memLogs.set(k, v)),
  };

  /* Sessions this app opened, and the project each one is confined to.
     The pre-execute listener consults this: a write from some OTHER session —
     the Chat window, a workflow — must not be intercepted by the Code app's
     approval gate, or every app on the desktop starts prompting through a
     window that may not even be open. */
  const codeSessions = new Map();       /* sessionId -> root */

  /* Questions waiting on a person, and the tool arguments behind them.
     `proposals` is keyed by callId and bridges two events: pre-execute has the
     arguments, approval/request has the question. Neither has both. */
  const asks = new Map();               /* ask id -> {…, settle(outcome)} */
  const proposals = new Map();          /* callId -> {toolName, path, newText} */
  let askSeq = 0;

  /**
   * Resolve `p` inside `root`, or refuse.
   *
   * Symlinks are resolved first, because a prefix check on the literal path
   * happily accepts `project/link-to-etc/passwd`. The parent is resolved when
   * the target itself does not exist yet — otherwise creating a new file would
   * always fail this check.
   */
  async function within(root, p) {
    const realRoot = await realpath(root);
    const candidate = resolve(realRoot, p || ".");
    let real;
    try {
      real = await realpath(candidate);
    } catch {
      /* Not there yet: check where it WOULD land. */
      const parent = dirname(candidate);
      try { real = join(await realpath(parent), basename(candidate)); }
      catch { real = candidate; }
    }
    const rel = relative(realRoot, real);
    if (rel === "") return real;
    if (rel.startsWith("..") || rel.startsWith(sep) || resolve(realRoot, rel) !== real) {
      throw new Error("code: " + p + " is outside the open project");
    }
    return real;
  }

    /** Does this path exist and is it a directory? Never throws. */
  async function isDir(p) {
    try { return (await stat(p)).isDirectory(); } catch { return false; }
  }

  /**
   * List a directory, surviving a child the process cannot read.
   *
   * The fs seam resolves every child as it lists, and if ONE of them is
   * unreadable it rethrows and the whole listing fails — with a message naming
   * the child, not the folder that was asked for. A single stale symlink in
   * your home directory would therefore make the folder picker look broken.
   *
   * So: try the seam, and on a listing failure fall back to a plain readdir,
   * which reports names without resolving each child. The fallback loses the
   * seam's resolved paths, which is why it is a fallback and not the default.
   */
  async function listDir(dir) {
    try {
      return await os.sys.list(dir);
    } catch (e) {
      const code = e && (e.code || e.name);
      const soft = /FS_PERMISSION_DENIED|FS_IO_ERROR|EACCES|EPERM|ELOOP/.test(String(code) + " " + e.message);
      if (!soft) throw e;
      const { readdir } = await import("node:fs/promises");
      const names = await readdir(dir);
      const out = [];
      for (const name of names.sort()) {
        out.push({ name, dir: await isDir(join(dir, name)), type: "file", path: join(dir, name) });
      }
      return out;
    }
  }

  /**
   * Where to start browsing. Probed rather than assumed — this machine has no
   * ~/Developer or ~/Projects, and offering a folder that is not there is worse
   * than offering fewer.
   */
  async function roots() {
    const home = homedir();
    const want = [
      { name: "Home", path: home },
      { name: "Desktop", path: join(home, "Desktop") },
      { name: "Documents", path: join(home, "Documents") },
      { name: "Downloads", path: join(home, "Downloads") },
      { name: "Developer", path: join(home, "Developer") },
      { name: "Projects", path: join(home, "Projects") },
    ];
    const out = [];
    for (const r of want) if (await isDir(r.path)) out.push(r);
    return out;
  }

  /**
   * Environment for a command run in a project.
   *
   * Package managers keep their caches in the HOME directory, and the sandbox's
   * writable roots are `[the project, /tmp, $TMPDIR]` — HOME is not among them.
   * So `npm install` inside a project fails with:
   *
   *     EPERM: operation not permitted, open '~/.npm/_cacache/tmp/…'
   *
   * and npm helpfully explains that the cache "contains root-owned files" and
   * suggests `sudo chown -R`. That advice is wrong here and following it changes
   * nothing: the files are already owned correctly. The write was refused by the
   * sandbox, and npm has no way to tell those apart.
   *
   * Pointing the caches at $TMPDIR — which IS a writable root — fixes every
   * package manager at once without widening the sandbox. The cost is a cache
   * the OS may clear between reboots, which is the right trade against granting
   * a build script write access to the whole home directory.
   */
  function toolEnv() {
    const tmp = tmpdir();
    return {
      npm_config_cache: join(tmp, "magna-npm-cache"),
      YARN_CACHE_FOLDER: join(tmp, "magna-yarn-cache"),
      PNPM_STORE_DIR: join(tmp, "magna-pnpm-store"),
      /* npm writes its logs under the cache, so this follows automatically —
         but npx also wants somewhere for its own scratch. */
      npm_config_update_notifier: "false",
      /* A build that stops to ask a question in a window with no keyboard
         attached is a build that hangs until the timeout. */
      CI: "1",
    };
  }

  /* ---- git ---------------------------------------------------------------
     `os.sys.spawn` and never `os.sys.shell`, because every argument below is
     built from something the user chose — a path they ticked, a message they
     typed — and `shell()` ends in `bash -c <string>`, where quoting is the only
     thing standing between a filename and a command. `spawn` takes the argv
     straight through and is documented as never shell-interpreted.

     The trade is stated in the seam's own comment and applies here: spawn is
     NOT sandboxed. So this file owns the whole argv, and every path in it has
     been through `within()` first. That is why `pathspecs()` below exists and
     why nothing here interpolates a string into a flag. */
  async function git(cwd, args, opts = {}) {
    const argv = [
      "git",
      "--no-pager",
      "--no-optional-locks",
      "-c", "core.hooksPath=" + NO_HOOKS,
      "-c", "core.fsmonitor=false",
      "-c", "advice.detachedHead=false",
      ...args,
    ];
    const r = await os.sys.spawn(argv, { cwd, env: GIT_ENV, timeoutMs: opts.timeoutMs || 20000 });
    if (r.timedOut) throw new Error("code: git " + args[0] + " took too long and was stopped");
    if (r.exitCode !== 0 && !opts.tolerate) throw new Error(gitSaid(r));
    return r;
  }

  /**
   * What git said, trimmed to the useful part.
   *
   * Passed through nearly verbatim on purpose. git's failures are written for
   * a person — "Author identity unknown", "paths are ignored by one of your
   * .gitignore files" — and every attempt to improve on them here would be a
   * paraphrase of a message that already says exactly what to do.
   */
  function gitSaid(r) {
    const text = String((r && r.stderr) || (r && r.stdout) || "").trim();
    return text ? text.split("\n").slice(0, 6).join("\n")
                : "git exited with code " + (r ? r.exitCode : "?");
  }

  /* root -> {top, prefix} | null. Cached briefly: `gitStatus` is polled, and
     asking rev-parse the same question every four seconds is a fork per poll
     for an answer that only changes when the project changes. */
  const repos = new Map();

  async function repoOf(root) {
    const hit = repos.get(root);
    if (hit && Date.now() - hit.at < 15000) return hit.repo;
    let repo = null;
    try {
      const r = await os.sys.spawn(["git", "rev-parse", "--show-toplevel", "--show-prefix"],
                                   { cwd: root, env: GIT_ENV, timeoutMs: 10000 });
      if (r.exitCode === 0) {
        /* Two lines, in that order. The second is empty when the project IS the
           repository root, and carries a trailing slash when it is not. */
        const lines = String(r.stdout || "").split("\n");
        const top = (lines[0] || "").trim();
        if (top) repo = { top, prefix: (lines[1] || "").trim() };
      }
    } catch { repo = null; }        /* no git on PATH is "not a repo", not a crash */
    repos.set(root, { at: Date.now(), repo });
    return repo;
  }

  async function requireRepo(root) {
    const repo = await repoOf(root);
    if (!repo) throw new Error("code: this project is not a git repository, so there is nothing to stage.");
    return repo;
  }

  /**
   * A path git reported, expressed relative to the OPEN PROJECT.
   *
   * git reports paths relative to the repository root, and the project may be a
   * subdirectory of it. Anything outside the project is not this window's
   * business — it is counted and shown as a number, never listed, because a
   * window that offers to stage a file you cannot see is a window that commits
   * things you did not look at.
   */
  function underPrefix(prefix, gitPath) {
    if (!prefix) return gitPath;
    if (gitPath === prefix) return ".";           /* the project folder itself, untracked */
    if (gitPath.startsWith(prefix)) return gitPath.slice(prefix.length);
    return null;
  }

  function readHeader(out, h) {
    const s0 = String(h || "").trim();
    if (/^HEAD \(no branch\)$/.test(s0)) { out.detached = true; out.branch = "detached HEAD"; return; }
    let s = s0;
    if (s.startsWith("No commits yet on ")) { out.noCommits = true; s = s.slice(18); }
    const track = s.match(/\s\[([^\]]+)\]$/);
    if (track) {
      s = s.slice(0, track.index);
      const a = track[1].match(/ahead (\d+)/);
      const b = track[1].match(/behind (\d+)/);
      if (a) out.ahead = Number(a[1]);
      if (b) out.behind = Number(b[1]);
      out.gone = /gone/.test(track[1]);
    }
    const dots = s.indexOf("...");
    if (dots >= 0) { out.upstream = s.slice(dots + 3).trim(); s = s.slice(0, dots); }
    out.branch = s.trim();
  }

  /**
   * The repository's state, as porcelain v1 with NUL separators.
   *
   * `-z` rather than the readable form, and not for speed: the plain output
   * quotes and escapes any path with a space or a newline in it, so parsing it
   * means un-escaping it, and getting that wrong stages the wrong file. With
   * -z the paths are literal. A rename puts the NEW path in the record and the
   * OLD one in the record after it — verified against git 2.55.0, because the
   * documentation says "the original path" without saying where.
   */
  async function statusOf(root) {
    const repo = await repoOf(root);
    if (!repo) return { repo: false, files: [], changed: 0, staged: 0 };
    const r = await git(root, ["status", "-b", "--porcelain=v1", "-z"]);
    const recs = String(r.stdout || "").split("\0");
    const out = {
      repo: true, top: repo.top, prefix: repo.prefix,
      branch: "", upstream: null, ahead: 0, behind: 0, gone: false,
      detached: false, noCommits: false,
      files: [], outside: 0, outsideStaged: 0,
    };
    for (let i = 0; i < recs.length; i++) {
      const rec = recs[i];
      if (!rec) continue;
      if (rec.startsWith("## ")) { readHeader(out, rec.slice(3)); continue; }
      if (rec.length < 4) continue;
      const x = rec[0], y = rec[1];
      const gitPath = rec.slice(3);
      let from = null;
      if (x === "R" || x === "C" || y === "R" || y === "C") from = recs[++i] || null;
      const path = underPrefix(repo.prefix, gitPath);
      if (path == null) {
        out.outside++;
        /* Staged somewhere else in this repository. It will go into the same
           commit — that is what a commit IS — so the number is surfaced rather
           than quietly dropped. */
        if (x !== " " && x !== "?") out.outsideStaged++;
        continue;
      }
      out.files.push({
        path, x, y,
        from: from == null ? null : underPrefix(repo.prefix, from),
        staged: x !== " " && x !== "?",
        unstaged: y !== " " && y !== "?",
        untracked: x === "?" && y === "?",
        /* git collapses an untracked folder to one entry with a trailing
           slash. It can be staged; it cannot be diffed. */
        dir: path.endsWith("/") || path === ".",
      });
    }
    out.files.sort((a, b) => a.path.localeCompare(b.path));
    out.changed = out.files.length;
    out.staged = out.files.filter((f) => f.staged).length;
    return out;
  }

  /**
   * Turn a list of project-relative paths into pathspecs git will read
   * literally.
   *
   * `:(literal)` is doing real work. Pathspec magic is honoured even after
   * `--`, so a file genuinely called `*.js` — or anything starting with a colon
   * — would otherwise be read as a pattern and stage a set of files nobody
   * ticked. Verified: `git add -- ':(literal)sub'` stages the folder including
   * a file named `weird*name.txt`, and stages nothing else.
   */
  async function pathspecs(root, repo, list) {
    const paths = Array.isArray(list) ? list : [list];
    if (paths.length > 500) throw new Error("code: that is too many files for one step");
    const out = [];
    for (const p of paths) {
      const raw = String(p == null ? "" : p).trim();
      if (!raw) continue;
      const asDir = raw.endsWith("/");
      const abs = await within(root, asDir ? raw.slice(0, -1) : raw);
      const rel = relative(repo.top, abs).split(sep).join("/");
      if (rel.startsWith("..")) throw new Error("code: " + raw + " is not inside this repository");
      /* rel is empty when the project IS the repository root and the whole
         folder was ticked. A bare "." cannot be mistaken for magic — magic
         needs a leading colon — so it needs no prefix. */
      out.push(rel ? ":(literal)" + rel : ".");
    }
    if (!out.length) throw new Error("code: no files were given");
    return out;
  }

  /* ---- the project's file list -------------------------------------------
     One walk feeding three features: go-to-file, name search, and the content
     search under it. Cached, because a palette that re-walks the tree on every
     keystroke restats thousands of files per second — and invalidated by hand
     whenever this app writes, runs or approves something, so the list is never
     stale in the one direction that matters. */
  const fileCache = new Map();          /* root -> {at, files, capped} */
  const FILE_TTL = 20000;
  const MAX_FILES = 20000;

  function forgetFiles(root) {
    fileCache.delete(root);
    repos.delete(root);
  }

  async function filesOf(root) {
    const hit = fileCache.get(root);
    if (hit && Date.now() - hit.at < FILE_TTL) return hit;
    const files = [];
    const queue = ["."];
    let head = 0;                       /* an index, not shift(): shift() on a
                                           long array is a copy per directory */
    let capped = false;
    while (head < queue.length && !capped) {
      const dir = queue[head++];
      let listing;
      try { listing = await listDir(dir === "." ? root : join(root, dir)); }
      catch { continue; }               /* one unreadable folder is not a failed search */
      for (const e of listing) {
        if (SKIP_DIRS.has(e.name) || e.name.startsWith(".DS_")) continue;
        if (e.type === "other") continue;
        const rel = dir === "." ? e.name : dir + "/" + e.name;
        if (e.dir) { queue.push(rel); continue; }
        if (files.length >= MAX_FILES) { capped = true; break; }
        files.push(rel);
      }
    }
    files.sort();
    const rec = { at: Date.now(), files, capped };
    fileCache.set(root, rec);
    return rec;
  }

  /**
   * Score one path against a typed query, or -1 for no match.
   *
   * A subsequence match, which is what people expect from a go-to-file box:
   * "aci" should find `app-code/client/index.js`. Consecutive characters and
   * characters that start a word score higher, so the file whose NAME you typed
   * beats the one that merely contains those letters spread across its path.
   */
  function fuzzyScore(hay, q) {
    let at = -1, i = 0, score = 0, run = 0, first = -1;
    for (let k = 0; k < q.length; k++) {
      at = hay.indexOf(q[k], i);
      if (at < 0) return -1;
      if (first < 0) first = at;
      run = at === i && k > 0 ? run + 1 : 0;
      score += 6 + run * 4;
      if (at === 0 || "/._- ".indexOf(hay[at - 1]) >= 0) score += 5;
      i = at + 1;
    }
    /* Prefer an early match and a short path, gently — a tiebreak, not a rule. */
    return score - Math.min(first, 20) - Math.floor(hay.length / 12);
  }

  /* ---- the review trail ---------------------------------------------------
     Which store this lands in is decided by the PROJECT, not by configuration,
     and the rule is the one the data layer states: if losing it when you switch
     laptops is a bug, it goes in Postgres.
       - a repository with a remote has an identity that exists off this
         machine, so its trail is workspace data and belongs in app.documents,
         keyed by the remote rather than by a path no other laptop has;
       - a folder that exists only here does not, so its trail stays in the
         storage domain, where losing it with the machine is correct.
     A deployment with no database falls back to the domain for both, and the
     window says which one it is using rather than implying the trail is
     synced when it is not. */
  const remotes = new Map();            /* root -> normalised origin URL | null */

  async function originOf(root) {
    if (remotes.has(root)) return remotes.get(root);
    let url = null;
    try {
      const r = await git(root, ["config", "--get", "remote.origin.url"], { tolerate: true, timeoutMs: 8000 });
      if (r.exitCode === 0) {
        const raw = String(r.stdout || "").trim();
        /* Normalised so the same repository cloned over https and over ssh is
           one project, and so a token pasted into a remote URL never becomes a
           database key. */
        url = raw
          ? raw.replace(/^\w+:\/\/[^@/]*@/, "").replace(/^git@([^:]+):/, "$1/")
               .replace(/\.git$/i, "").replace(/\/+$/, "").toLowerCase()
          : null;
      }
    } catch { url = null; }
    remotes.set(root, url);
    return url;
  }

  const logDocIds = new Map();          /* remote key -> app.documents id */

  async function storeFor(root, caller) {
    const remote = await originOf(root);
    const usable = !!(os.data && caller && caller.jwt && caller.workspaceId);
    if (remote && usable) return { where: "postgres", key: remote };
    return {
      where: "local",
      key: root,
      why: remote
        ? "this deployment has no database, so the trail stays on this machine"
        : "this project has no git remote, so it exists only on this machine",
    };
  }

  async function logDocFor(caller, key, name) {
    const cached = logDocIds.get(key);
    if (cached) return cached;
    const listed = await os.data.list(caller, "code", { kind: "code-log" });
    for (const d of listed.documents || []) {
      if (d.meta && d.meta.key === key) { logDocIds.set(key, d.id); return d.id; }
    }
    const made = await os.data.create(caller, "code", {
      title: name || key, kind: "code-log", body: { entries: [] }, meta: { key },
    });
    logDocIds.set(key, made.id);
    return made.id;
  }

  /**
   * Append one decision to the project's trail.
   *
   * Never throws. This describes an action that has already happened, and a
   * failure to write the description must not turn a successful commit into an
   * error the user cannot act on.
   *
   * Read-modify-write, with the race acknowledged rather than solved: two Code
   * windows appending in the same instant can lose one line. The alternative is
   * a row per entry and a join, which is a real cost for a list nobody sorts.
   */
  async function record(root, caller, entry) {
    try {
      const store = await storeFor(root, caller);
      const line = {
        at: Date.now(),
        kind: String(entry.kind || "note"),
        summary: String(entry.summary || "").slice(0, 400),
        detail: String(entry.detail || "").slice(0, 800),
        who: (caller && caller.email) || "",
      };
      if (store.where === "postgres") {
        const id = await logDocFor(caller, store.key, basename(root));
        const full = await os.data.read(caller, id);
        const entries = [...((full.body && full.body.entries) || []), line].slice(-300);
        await os.data.update(caller, id, { body: { entries } });
        return;
      }
      const held = localLogs.get(store.key) || { key: store.key, name: basename(root), entries: [] };
      held.entries = [...held.entries, line].slice(-300);
      await localLogs.set(store.key, held);
    } catch (e) {
      console.error("[app-code] could not record " + entry.kind + ": " + e.message);
    }
  }

  /* In-flight clones. A Map rather than storage: a clone that was running when
     the harness restarted did not survive the restart either. */
  const jobs = new Map();
  let cloneSeq = 0;

  /**
   * Run one clone.
   *
   * Every flag here was verified against git 2.55.0, and most of them exist
   * because the unhardened version was made to misbehave on this machine:
   *
   *   `--`                       `git clone "--upload-pack=touch /tmp/PWNED" d`
   *                              parsed the URL as an OPTION and executed it on
   *                              a local transport. `--` ends option parsing.
   *   protocol.allow=never       file:// and bare local paths default to policy
   *   +https.allow=always        "user", meaning ALLOWED from a command line.
   *                              Only ext:// is denied by default. This inverts
   *                              that: nothing, then https back on.
   *   credential.helper=         FIRST, to reset inherited helpers. Without it
   *                              the user's own osxkeychain/store helper
   *                              captured the token into ~/.git-credentials.
   *   -c before the subcommand   `clone --config k=v` PERSISTS into the new
   *                              repo's .git/config. Git-level `-c` does not.
   *   --template= + hooksPath    `--template=<dir>` installs hooks that run
   *                              DURING clone. Empty template, no hooks dir.
   *   --no-recurse-submodules    explicit: `--recurse-submodules` would follow
   *                              URLs out of an attacker's .gitmodules.
   *   core.symlinks=false        blunts the CVE-2024-32002 class.
   *   GIT_TERMINAL_PROMPT=0      without it a private repo with no token waits
   *                              forever on a password prompt nobody can see.
   *
   * The token never touches argv. It is read by a credential helper out of the
   * child's environment, which also means it is never written into the clone's
   * config — verified: the resulting `.git/config` has a bare URL and no
   * credential section.
   */
  async function runClone(job, url, dest, token) {
    const helper =
      '!f(){ test "$1" = get && printf "username=%s\\npassword=%s\\n" ' +
      '"${GIT_CLONE_USER:-x-access-token}" "$GIT_CLONE_TOKEN"; }; f';

    const argv = [
      "git",
      "-c", "protocol.allow=never",
      "-c", "protocol.https.allow=always",
      "-c", "credential.helper=",
      ...(token ? ["-c", "credential.helper=" + helper] : []),
      "-c", "core.hooksPath=/nonexistent/magna-no-hooks",
      "-c", "init.templateDir=",
      "-c", "core.symlinks=false",
      "-c", "core.fsmonitor=false",
      "-c", "transfer.fsckObjects=true",
      "-c", "advice.detachedHead=false",
      "clone",
      "--no-recurse-submodules",
      "--template=",
      "--progress",
      "--",                       /* end of options — the load-bearing token */
      url,
      dest,
    ];

    const env = {
      ...(token ? { GIT_CLONE_TOKEN: token, GIT_CLONE_USER: "x-access-token" } : {}),
      GIT_ALLOW_PROTOCOL: "https",
      GIT_TERMINAL_PROMPT: "0",
      GIT_CONFIG_NOSYSTEM: "1",
      /* Large media would otherwise download before the window opens. */
      GIT_LFS_SKIP_SMUDGE: "1",
      SSH_ASKPASS_REQUIRE: "never",
    };

    job.message = "Cloning " + url + " …";
    try {
      const r = await os.sys.spawn(argv, { cwd: dirname(dest), env, timeoutMs: 900000 });
      if (r.timedOut) throw new Error("the clone took too long and was stopped");
      if (r.exitCode !== 0) {
        /* git's own words, minus the noise. It says "Authentication failed" or
           "Repository not found", and those are the two things worth reading. */
        const why = (r.stderr || "").split("\n").filter((l) => /^(fatal|error):/i.test(l.trim()))
          .map((l) => l.replace(/^(fatal|error):\s*/i, "")).join("; ");
        throw new Error(why || "git exited with code " + r.exitCode);
      }
      const p = { root: dest, name: job.name, opened: Date.now() };
      await projects.set(dest, p);
      job.root = dest;
      job.message = "Cloned.";
      scope.observe({ actor: "user", verb: "create", target: dest,
                      summary: 'cloned ' + url + ' into ' + dest });
    } catch (e) {
      /* Never echo the token back, whatever git said. */
      job.error = token ? String(e.message).split(token).join("<token>") : e.message;
    } finally {
      job.done = true;
    }
  }

/** The project root for a command, validated as a real directory. */
  async function rootOf(args) {
    const root = String((args && args.root) || "").trim();
    if (!root) throw new Error("code: no project is open");
    const real = await realpath(root);
    const s = await stat(real);
    if (!s.isDirectory()) throw new Error("code: " + root + " is not a folder");
    return real;
  }

  /**
   * @param caller  who is asking, and in which workspace — supplied by the OS
   *                from the session cookie, never from the request body. Null
   *                on a deployment with no accounts, which is a working
   *                deployment and not an error: everything below falls back to
   *                machine-local storage when it is absent.
   */
  async function invoke(command, args, caller) {
    switch (command) {
      /* Remembered projects, most recent first. */
      case "recent":
        return {
          projects: projects.values()
            .sort((a, b) => b.opened - a.opened)
            .slice(0, 12),
        };

      case "open": {
        const real = await rootOf(args);
        const p = { root: real, name: basename(real), opened: Date.now() };
        await projects.set(real, p);
        return p;
      }

      case "forget": {
        await projects.delete(String(args.root || ""));
        return { forgotten: args.root };
      }

      /* One directory level. Lazy rather than a whole-tree walk: a deep repo
         has more files than any sidebar can show, and the user only ever looks
         at the branch they opened. */
      case "tree": {
        const root = await rootOf(args);
        const dir = await within(root, args.path || ".");
        const listing = await listDir(dir);
        const entries = listing
          .filter((e) => !SKIP_DIRS.has(e.name) && !e.name.startsWith(".DS_"))
          /* "other" is a broken symlink, a fifo, a socket. Offering to open one
             gives an error instead of a file, so it is not offered. */
          .filter((e) => e.type !== "other")
          .map((e) => ({
            name: e.name,
            dir: e.dir,
            path: (args.path && args.path !== "." ? args.path + "/" : "") + e.name,
          }))
          .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
        return { path: args.path || ".", entries };
      }

      /* Browse the machine's own filesystem, so a folder can be picked without
         typing an absolute path.

         This is not the project tree: it is unconfined by design, because its
         whole job is to reach a folder that is not a project yet. It returns
         directories only and never file contents, so it exposes the shape of
         the disk and nothing in it — and it sits behind the same login as the
         rest of the desktop. */
      case "browse": {
        const here = String(args.path || "").trim() || homedir();
        let real;
        try { real = await realpath(here); }
        catch { throw new Error("code: " + here + " does not exist"); }
        const s = await stat(real);
        if (!s.isDirectory()) throw new Error("code: " + here + " is not a folder");

        const dirs = (await listDir(real))
          .filter((e) => e.dir && !e.name.startsWith(".") && !SKIP_DIRS.has(e.name))
          .map((e) => ({ name: e.name, path: e.path || join(real, e.name) }));

        const up = dirname(real);
        return {
          path: real,
          /* At "/" dirname returns "/" again, which would render an Up button
             that does nothing. */
          parent: up === real ? null : up,
          dirs,
          roots: await roots(),
          /* Offering to open a folder that is not a project is fine, but saying
             which ones ARE repositories saves opening the wrong one. */
          isRepo: await isDir(join(real, ".git")),
        };
      }

      /* An empty folder, then straight to the agent. This is the "describe what
         you want and let it build" path, and it needs somewhere to build. */
      case "create": {
        const parent = String(args.parent || "").trim() || homedir();
        const name = String(args.name || "").trim();
        if (!name) throw new Error("code: a project needs a name");
        if (!SAFE_NAME.test(name)) {
          throw new Error('code: "' + name + '" cannot be a folder name — ' +
                          "use letters, numbers, spaces, dots, dashes or underscores");
        }
        const parentReal = await realpath(parent);
        const dir = join(parentReal, name);
        if (await isDir(dir)) throw new Error('code: "' + name + '" already exists in ' + parentReal);
        await mkdir(dir, { recursive: false });
        const p = { root: dir, name, opened: Date.now() };
        await projects.set(dir, p);
        return p;
      }

      case "read": {
        const root = await rootOf(args);
        const file = await within(root, args.path);
        const s = await stat(file);
        if (s.isDirectory()) throw new Error("code: " + args.path + " is a folder");
        if (s.size > MAX_TEXT_BYTES) {
          throw new Error("code: " + args.path + " is " + Math.round(s.size / 1024) +
                          " KB, too large to open here");
        }
        const r = await os.sys.read(file);
        const content = typeof r === "string" ? r : (r.content ?? "");
        /* The fs seam clips what it returns at 256 KB, which is BELOW the size
           this command is willing to open. A file between the two came back
           short, and saving it would have written the short version over the
           long one — a silent truncation of the user's own file, performed by
           the editor. Byte length rather than string length: a multi-byte
           character makes those two different numbers.
           The flag is what the browser uses to open it read-only. */
        const truncated = Buffer.byteLength(content, "utf8") < s.size;
        return { path: args.path, content, bytes: s.size, truncated };
      }

      /**
       * One image out of the project, base64, ready for a content block.
       *
       * Why this is not `read`: the fs seam offers `readText` and nothing else,
       * so a PNG through that path comes back as replacement characters — a
       * lossy decode that looks like a successful read. Bytes are read here
       * with node's own `readFile`, inside the plugin's Node process, which is
       * also why no harness file had to change for this.
       *
       * `within()` still applies, so this cannot be pointed outside the project
       * any more than `read` can.
       */
      case "readImage": {
        const root = await rootOf(args);
        const file = await within(root, args.path);
        const ext = String(args.path).toLowerCase().split(".").pop();
        const mediaType = IMAGE_TYPES.get(ext);
        if (!mediaType) {
          throw new Error("code: " + args.path + " is not an image a model can read — " +
                          "PNG, JPEG, GIF or WebP");
        }
        const s = await stat(file);
        if (s.isDirectory()) throw new Error("code: " + args.path + " is a folder");
        if (s.size > MAX_IMAGE_BYTES) {
          throw new Error("code: " + args.path + " is " + Math.round(s.size / 1024 / 1024) +
                          " MB — too large to attach (limit " +
                          Math.round(MAX_IMAGE_BYTES / 1024 / 1024) + " MB)");
        }
        const buf = await readFile(file);
        return {
          path: args.path,
          mediaType,
          data: buf.toString("base64"),
          bytes: s.size,
          /* What it costs on the wire, which is not what it costs on disk.
             The composer's meter shows this rather than the file size. */
          wireBytes: Math.ceil(s.size / 3) * 4,
        };
      }

      /**
       * Turn a pile of picked paths into one block of context, and say what it
       * left out.
       *
       * A folder is not a file. Attaching one and quietly sending the first
       * sixty thousand characters of it — which is what "just concatenate
       * everything" amounts to — produces an agent confidently reasoning about
       * a project it has seen a tenth of, with no way for either of us to know
       * which tenth. So a folder always contributes its FULL listing (cheap,
       * and it is the part that tells a model what exists), and file contents
       * are packed into the remaining budget in path order until it runs out.
       *
       * The return value reports `included`, `listed` and `skipped` separately.
       * The client renders those counts. A bundle that silently truncated would
       * be the same bug as the editor's short-read save, one layer up.
       */
      case "bundle": {
        const root = await rootOf(args);
        const want = (Array.isArray(args.paths) ? args.paths : []).map(String).filter(Boolean);
        if (!want.length) throw new Error("code: nothing to bundle");
        const budget = Math.min(Number(args.budget) || BUNDLE_DEFAULT, BUNDLE_CEILING);

        /* Expand folders to their files; keep files as themselves. */
        const units = [];            /* {kind:"file"|"dir", rel, files?} */
        let walkCapped = false;

        for (const rel of want) {
          const abs = await within(root, rel);
          let s;
          try { s = await stat(abs); }
          catch { throw new Error("code: " + rel + " is no longer there"); }

          if (!s.isDirectory()) {
            units.push({ kind: "file", rel });
            continue;
          }
          const { files, capped } = await filesOf(root);
          if (capped) walkCapped = true;
          const prefix = rel === "." ? "" : rel.replace(/\/+$/, "") + "/";
          units.push({ kind: "dir", rel, files: files.filter((f) => (prefix ? f.startsWith(prefix) : true)) });
        }

        const parts = [];
        const included = [];         /* contents made it */
        const listed = [];           /* named, contents did not fit */
        const skipped = [];          /* {path, why} — binary, unreadable, huge */
        let spent = 0;

        /* Folder listings first, and unbudgeted: a name costs a few characters
           and is the difference between "there is a router" and silence. */
        for (const u of units) {
          if (u.kind !== "dir") continue;
          const tree = u.files.length
            ? u.files.map((f) => "  " + f).join("\n")
            : "  (empty)";
          const head = "Folder " + u.rel + " contains " + u.files.length +
                       " file" + (u.files.length === 1 ? "" : "s") + ":\n" + tree;
          parts.push(head);
          spent += head.length;
        }

        /* Then contents, in the order the units were picked, files inside a
           folder in path order. Predictable beats clever: you can look at the
           tray, read top to bottom, and know what the model got. */
        /* Dedupe HERE rather than while expanding units, because the overlap is
           only visible once folders are flattened — and it is order-sensitive.
           Attaching `src/main.py` and then `src` deduped correctly; attaching
           them the other way round sent the file twice and charged the budget
           twice for it, because the folder's expansion had not happened yet
           when the file unit was checked. One set over the flattened queue
           cannot have that asymmetry. */
        const queue = [];
        const queued = new Set();
        for (const u of units) {
          for (const f of (u.kind === "file" ? [u.rel] : u.files)) {
            if (queued.has(f)) continue;
            queued.add(f);
            queue.push(f);
          }
        }

        for (const rel of queue) {
          if (BINARY_EXT.test(rel)) { skipped.push({ path: rel, why: "binary" }); continue; }
          const abs = join(root, rel);
          let s;
          try { s = await stat(abs); } catch { skipped.push({ path: rel, why: "unreadable" }); continue; }
          if (s.size > MAX_TEXT_BYTES) {
            skipped.push({ path: rel, why: Math.round(s.size / 1024) + " KB" });
            continue;
          }
          if (spent >= budget) { listed.push(rel); continue; }

          let text;
          try {
            const r = await os.sys.read(abs);
            text = typeof r === "string" ? r : (r.content ?? "");
          } catch { skipped.push({ path: rel, why: "unreadable" }); continue; }
          if (text.indexOf("\u0000") >= 0) { skipped.push({ path: rel, why: "binary" }); continue; }

          /* A file is included whole or not at all. Half a file in a fenced
             block reads to a model as a complete file that happens to end
             mid-function, and it will write the rest back that way. */
          const block = "```" + langOf(rel) + " path=" + rel + "\n" + text + "\n```";
          if (spent + block.length > budget) { listed.push(rel); continue; }
          parts.push("File " + rel + ":\n" + block);
          included.push(rel);
          spent += block.length;
        }

        return {
          text: parts.join("\n\n"),
          chars: spent,
          budget,
          included, listed, skipped,
          /* True when the project walk itself hit MAX_FILES, so even the
             listing is partial — a different and worse condition than a
             listing that is complete but whose contents did not all fit. */
          walkCapped,
        };
      }

      /**
       * What the selected model can actually do — asked before we rely on it.
       *
       * `llm.models` strips `inputModalities` on the wire, so the browser has
       * no way to tell a vision model from a text-only one. `resolveModelInfo`
       * has it in process, and the OS wrapper is the only place that can reach
       * it. `image:null` means unknown, which is NOT the same as false and must
       * not be rendered as a refusal.
       */
      case "modelInfo":
        return os.sys.modalities(Array.isArray(args.models) ? args.models : []);

      /**
       * What is actually on this machine, and where writes may land.
       *
       * This exists because of a specific failure. Asked to build a Flutter app
       * for iOS and Android, the agent emitted:
       *
       *     emulator -avd YOUR_AVD_NAME &
       *     cd ~/Desktop/magna_starter && flutter run -d all
       *
       * Every part of that was a guess, and every guess was wrong. The real
       * AVDs are named `mafesh_api26`, `mafesh_api34` and `mafesh_pixel`;
       * Flutter is not installed at all; and `~/Desktop/magna_starter` is
       * outside the open project, so the sandbox refuses to create it —
       * "Operation not permitted".
       *
       * It guessed because nothing told it otherwise. The device rail knows
       * every one of these facts and shows them to the PERSON; the agent was
       * given `tools: []`. Discovering the environment by running commands and
       * reading the errors is a slow, expensive way to learn what one cheap
       * call can state.
       */
      case "env": {
        const root = await rootOf(args);
        /* One shell, not a dozen spawns: this runs on every session start and
           twelve process launches to answer twelve yes/no questions is a
           visible pause on the first message. */
        const names = ["flutter", "dart", "node", "npm", "pnpm", "yarn", "python3",
                       "xcodebuild", "swift", "pod", "gradle", "java", "go", "cargo"];
        const probe = await os.sys.shell(
          names.map((n) => 'command -v ' + n + ' >/dev/null 2>&1 && echo "' + n + '"').join("; "),
          { cwd: root, timeoutMs: 20000 },
        );
        const found = new Set((probe.stdout || "").split("\n").map((s) => s.trim()).filter(Boolean));

        let devs = [];
        try { devs = await devices.local.list(); } catch { devs = []; }

        return {
          root,
          /* Named exactly as the sandbox sees it. An agent that knows the fence
             stops proposing paths outside it. */
          writableRoot: root,
          toolchains: {
            present: names.filter((n) => found.has(n)),
            absent: names.filter((n) => !found.has(n)),
          },
          devices: devs.map((d) => ({
            name: d.name, platform: d.platform, state: d.state,
            /* The exact token a command needs. `avd:` is our prefix; the
               emulator wants the bare name, and that distinction is precisely
               where YOUR_AVD_NAME came from. */
            avdName: d.platform === "android" ? d.name : undefined,
            udid: d.platform === "ios" ? d.id : undefined,
          })),
        };
      }

      /* ---- devices ---------------------------------------------------------
         One interface, two sources — see lib/devices.js. `source` travels on
         every call rather than being stored as server state, so two windows
         can watch different sources at once and neither can change the other's
         out from under it. */

      case "deviceSources": {
        const [l, r] = await Promise.all([devices.local.available(), devices.remote.available()]);
        return {
          sources: [
            { kind: "local", name: "On this Mac", ready: !!(l.ios || l.android), ...l },
            { kind: "remote", name: "Remote device farm", ready: false, ...r },
          ],
        };
      }

      case "deviceList":
        return { devices: await devices.pick(args.source).list() };

      case "deviceBoot":
        return devices.pick(args.source).boot(String(args.id || ""));

      case "deviceBootStatus":
        return devices.pick(args.source).bootStatus(String(args.id || ""));

      case "deviceShutdown":
        return devices.pick(args.source).shutdown(String(args.id || ""));

      case "deviceFrame":
        return devices.pick(args.source).frame(String(args.id || ""), args.width);

      case "deviceTap":
        return devices.pick(args.source).tap(String(args.id || ""), args.x, args.y);

      case "deviceText":
        return devices.pick(args.source).text(String(args.id || ""), args.text);

      case "deviceKey":
        return devices.pick(args.source).key(String(args.id || ""), String(args.name || ""));

      /* ---- a persistent shell ----------------------------------------------
         Not `run` above. `run` is one command in a fresh process, so `cd ios`
         changes the working directory of something that has already exited and
         every command starts from the same place forever. A PTY is one live
         bash: cd sticks, export sticks, and a build that asks a question gets
         to receive the answer. Simulator work is full of both. */

      case "termOpen": {
        const root = await rootOf(args);
        const sid = String(args.sessionId || "");
        if (!sid) throw new Error("code: a terminal needs the window's agent session");
        return os.sys.terminalOpen(sid, { cwd: root, name: args.name || "code" });
      }

      case "termSend":
        return os.sys.terminalSend(String(args.sessionId || ""), String(args.id || ""),
                                   String(args.data == null ? "" : args.data),
                                   { waitMs: Math.min(Number(args.waitMs) || 1200, 15000) });

      case "termRead":
        return os.sys.terminalRead(String(args.sessionId || ""), String(args.id || ""),
                                   Number(args.offset) || 0);

      case "termClose":
        return os.sys.terminalClose(String(args.sessionId || ""), String(args.id || ""));

      case "write": {
        const root = await rootOf(args);
        const file = await within(root, args.path);
        /* "overwrite" rather than the default "fail": this is the editor's own
           save button, and the file being there is the normal case.

           `workspaceRoot` is the project the user opened. Without it the fs
           sandbox fences this write against the directory dsh was started in,
           and every project outside that directory is refused — which is what
           "file access denied under workspace-write mode" was. `within()` above
           has already confirmed the path is inside the project, so the two
           checks agree instead of contradicting each other. */
        const r = await os.sys.write(file, String(args.content ?? ""), "overwrite",
                                     { workspaceRoot: root });
        forgetFiles(root);

        /* The desktop journal learns that this file changed. Two different
           channels with two different lifetimes, and the distinction is the
           reason this is not a contradiction of the note below:

             observe()  the bounded recent-activity window. "Saved
                        contract.md" is a true and useful thing to see there,
                        and it is the ONLY way anything downstream can know a
                        file changed. The Brain's tap reads exactly this and
                        queues the file for indexing — without it the index is
                        live only in its documentation, because a save is the
                        single most common way a document arrives.
             record()   the repository trail, kept for as long as the project
                        is. That one is where burying it in keystrokes would
                        actually cost something, which is why `via` still gates
                        it below.

           Absolute, because a relative path means nothing to a reader that has
           no idea what directory was current. */
        scope.observe({
          actor: args.via ? "agent" : "user", verb: "write", target: file,
          summary: "saved " + args.path,
          sessionId: args.sessionId ?? null,
        });

        /* `via` names the thing that produced this content when it was not the
           person typing. Save is the overwhelmingly common case and recording
           every Cmd-S would bury the trail in keystrokes, so only a write that
           came from a proposal — an inline edit, a repaired tool call — is
           written down. */
        if (args.via) {
          await record(root, caller, {
            kind: "apply", summary: "applied " + String(args.via) + " to " + args.path,
            detail: String(args.note || ""),
          });
        }
        return { path: args.path, bytes: r.bytes };
      }

      /* The browser tells us which session belongs to which project, so the
         approval gate below knows whose writes to stop. Called right after
         session.create, and again on reconnect. */
      /* Start a clone and hand back a job id.
         Node's own requestTimeout is 300 s and a real repository can take
         longer than that, so holding the browser's POST open for the duration
         would turn a slow clone into a dead window. */
      case "clone": {
        const { url, name } = validateCloneUrl(args.url);
        const parent = String(args.parent || "").trim() || homedir();
        const parentReal = await realpath(parent);
        const dest = join(parentReal, name);
        if (!SAFE_NAME.test(name)) throw new Error('code: "' + name + '" is not a usable folder name');
        if (await isDir(dest)) throw new Error('code: "' + name + '" already exists in ' + parentReal);

        const id = "clone-" + Date.now().toString(36) + "-" + (++cloneSeq);
        const job = { id, done: false, error: null, root: null, name, message: "Starting…" };
        jobs.set(id, job);
        /* Deliberately not awaited: this call returns the id immediately. */
        runClone(job, url, dest, args.token);
        return { job: id, name };
      }

      case "cloneStatus": {
        const job = jobs.get(String(args.job || ""));
        if (!job) throw new Error("code: no such clone");
        if (job.done) jobs.delete(job.id);          /* read once, then forget */
        return { done: job.done, error: job.error, root: job.root, name: job.name, message: job.message };
      }

      /* What is waiting on this window right now.
         The "before" text is read here rather than in the browser so the diff
         compares against what is actually on disk at this moment — and so a
         path the browser could not have known is still correct. */
      case "pending": {
        const sid = String(args.sessionId || "");
        const out = [];
        for (const a of asks.values()) {
          if (sid && a.sessionId !== sid) continue;
          /* A command has no "before" to diff against — the command line IS
             the thing being approved, so it is shown verbatim. */
          if (a.command) {
            out.push({ id: a.id, toolName: a.toolName, command: a.command,
                       reason: a.reason, at: a.at });
            continue;
          }
          let oldText = "";
          try {
            const file = await within(a.root, a.path.replace(a.root + "/", ""));
            const r = await os.sys.read(file);
            oldText = typeof r === "string" ? r : (r.content ?? "");
          } catch { oldText = ""; }        /* a new file has no before */
          out.push({
            id: a.id, toolName: a.toolName, path: a.path, reason: a.reason,
            oldText, newText: a.newText, oldStr: a.oldStr, at: a.at,
          });
        }
        return { asks: out.sort((x, y) => x.at - y.at) };
      }

      case "decide": {
        const a = asks.get(String(args.id || ""));
        if (!a) throw new Error("code: that request is no longer waiting");
        /* The harness's own vocabulary — "allowed-once" and not "approved",
           because the grant is for this one call and nothing after it. */
        const outcome = args.approve ? "allowed-once" : "rejected";
        a.settle(outcome);
        scope.observe({
          actor: "user", verb: args.approve ? "approve" : "reject", target: a.path,
          summary: (args.approve ? "approved " : "rejected ") + a.toolName + " " + a.path,
          sessionId: a.sessionId,
        });
        /* The journal records this for the desktop; the trail records it for the
           REPOSITORY, which is a different question with a different lifetime —
           "who let the agent touch this code" outlives one machine's journal. */
        if (a.root) {
          forgetFiles(a.root);
          await record(a.root, caller, {
            kind: args.approve ? "approve" : "reject",
            summary: (args.approve ? "allowed " : "refused ") + a.toolName + " " +
                     (a.command ? "in " + basename(a.root) : a.path),
            detail: a.command || "",
          });
        }
        return { id: a.id, outcome };
      }

      /* Run a command in the open project.
         This exists for the same reason the write-repair path does: a model
         that cannot call tools writes its shell steps out as prose, and the
         alternative is the user retyping them into a terminal by hand. It is
         NOT a general shell — it runs in the project, with the project as the
         only writable root, and only ever after the browser has shown the
         exact command line and someone approved it. */
      case "run": {
        const root = await rootOf(args);
        const command = String(args.command || "").trim();
        if (!command) throw new Error("code: no command given");
        /* Was 4000, and it refused a legitimate step: a heredoc that writes a
           source file is long by nature, and the one it rejected was the
           `flutter create` that would have made the project the NEXT command
           tried to cd into. So one refusal produced two failures, and the
           second one — "No such file or directory" — pointed at the wrong
           cause entirely.

           Raised, and the refusal now says what to do instead. A cap still
           exists: a step nobody can read in the approval card is a step nobody
           is really approving, which is the whole point of the gate. */
        if (command.length > 16000) {
          throw new Error(
            "code: that command is " + command.length + " characters, over the 16000 limit for one " +
            "step. Write files with the write/edit tools rather than heredocs, and run one thing " +
            "at a time — a step too long to read in the approval card is a step nobody is approving.");
        }

        const r = await os.sys.shell(command, {
          cwd: root,
          /* Without this the sandbox confines writes to the directory dsh was
             started in, so `mkdir` inside the user's own project is denied. */
          workspaceRoot: root,
          env: toolEnv(),
          timeoutMs: Math.min(Number(args.timeoutMs) || 300000, 600000),
        });
        /* A command that installed a dependency or scaffolded a folder just
           invalidated every cached answer about this project. */
        forgetFiles(root);
        scope.observe({
          actor: "user", verb: "run", target: command.slice(0, 120),
          summary: (r.exitCode === 0 ? "ran: " : "failed: ") + command.slice(0, 120),
        });
        /* The sandbox refuses a write outside the open project with the kernel's
           own words — "Operation not permitted" — which names the symptom and
           not the cause. An agent reading that concludes its syntax was wrong
           and tries again with a different flag. Saying which fence it hit, and
           where the fence is, turns a retry loop into one correct next step. */
        const fenced = /Operation not permitted|Read-only file system|file access denied/i
          .test(r.stderr || "");
        return {
          command, exitCode: r.exitCode, stdout: r.stdout, stderr: r.stderr,
          ms: r.ms, timedOut: !!r.timedOut,
          sandbox: r.sandbox || null,
          hint: fenced
            ? "That was refused by the sandbox, not by the command. Writes are confined to " +
              root + " — work inside the open project, or open the other folder as a project first."
            : null,
        };
      }

      case "claim": {
        const sid = String(args.sessionId || "");
        const root = await rootOf(args);
        if (!sid) throw new Error("code: claim needs a sessionId");
        codeSessions.set(sid, root);
        return { sessionId: sid, root, gated: true };
      }

      case "release": {
        codeSessions.delete(String(args.sessionId || ""));
        return { released: args.sessionId };
      }

      /* ---- finding things ------------------------------------------------ */

      /* Files by name. With no query this is the whole list, which is what the
         go-to-file palette shows before you have typed anything. */
      case "find": {
        const root = await rootOf(args);
        const { files, capped } = await filesOf(root);
        const q = String(args.q || "").trim().toLowerCase();
        const limit = Math.min(Number(args.limit) || 50, 200);
        if (!q) {
          return { files: files.slice(0, limit), total: files.length, capped, q: "" };
        }
        const scored = [];
        for (const p of files) {
          const lower = p.toLowerCase();
          const base = lower.slice(lower.lastIndexOf("/") + 1);
          /* The name is worth more than the path. Typing "index" should find
             `index.js` before `src/index-helpers/thing.js`, and only the
             weighting decides that. */
          const byName = fuzzyScore(base, q);
          const byPath = fuzzyScore(lower, q);
          const score = Math.max(byName >= 0 ? byName * 2 : -1, byPath);
          if (score >= 0) scored.push({ path: p, score });
        }
        scored.sort((a, b) => (b.score - a.score) || a.path.length - b.path.length);
        return { files: scored.slice(0, limit).map((s) => s.path), total: scored.length, capped, q };
      }

      /* Text, across the project.
         A walk and a substring rather than `git grep`: this has to work in a
         folder that is not a repository, and one implementation that always
         works beats two that disagree about untracked files. The caps are real
         and are reported — a search that quietly stopped early is a search that
         lies about what is not there. */
      case "grep": {
        const root = await rootOf(args);
        const q = String(args.q == null ? "" : args.q);
        if (q.trim().length < 2) throw new Error("code: type at least two characters to search for");
        if (q.length > 400) throw new Error("code: that search is too long");
        const matchCase = !!args.matchCase;
        const needle = matchCase ? q : q.toLowerCase();
        const maxFiles = 3000, maxHits = 400, maxPerFile = 20, maxBytes = 512 * 1024;

        const { files, capped } = await filesOf(root);
        const out = [];
        let scanned = 0, skipped = 0, hits = 0, stopped = capped;

        for (const rel of files) {
          if (hits >= maxHits || scanned >= maxFiles) { stopped = true; break; }
          if (BINARY_EXT.test(rel)) { skipped++; continue; }
          const abs = join(root, rel);
          let s;
          try { s = await stat(abs); } catch { continue; }
          if (s.size > maxBytes) { skipped++; continue; }
          scanned++;
          let text;
          try {
            const r = await os.sys.read(abs);
            text = typeof r === "string" ? r : (r.content ?? "");
          } catch { continue; }
          if (text.indexOf("\u0000") >= 0) { skipped++; continue; }   /* binary after all */
          if ((matchCase ? text : text.toLowerCase()).indexOf(needle) < 0) continue;

          const lines = text.split("\n");
          const found = [];
          for (let n = 0; n < lines.length && found.length < maxPerFile && hits < maxHits; n++) {
            const line = lines[n];
            const at = (matchCase ? line : line.toLowerCase()).indexOf(needle);
            if (at < 0) continue;
            /* A minified bundle is one line of 400 KB. Send a window around the
               match and say where the match sits INSIDE that window, so the
               browser can mark it without recomputing anything. */
            let show = line, mark = at;
            if (line.length > 300) {
              const from = Math.max(0, at - 60);
              show = line.slice(from, from + 300);
              mark = at - from;
            }
            found.push({ line: n + 1, col: at + 1, text: show, at: mark, len: q.length });
            hits++;
          }
          if (found.length) out.push({ path: rel, lines: found });
        }
        return { q, matchCase, files: out, hits, scanned, skipped, stopped };
      }

      /* ---- git ------------------------------------------------------------
         Reading is free and polled. Everything that CHANGES the repository —
         stage, unstage, commit — is a separate command with a separate button
         behind it, and none of them is ever called as a side effect of another.
         That separation is the feature. */

      case "gitStatus":
        return statusOf(await rootOf(args));

      /* The committed version of one file, for the diff view. */
      case "gitHead": {
        const root = await rootOf(args);
        const repo = await requireRepo(root);
        const file = await within(root, args.path);
        const rel = relative(repo.top, file).split(sep).join("/");
        if (!rel || rel.startsWith("..")) throw new Error("code: that file is not in this repository");
        const r = await git(root, ["show", "HEAD:" + rel], { tolerate: true });
        /* Exit 128 is git saying the path is not in HEAD — a new file, or an
           unborn branch. That is a diff against nothing, not a failure. */
        if (r.exitCode !== 0) return { path: args.path, missing: true, content: "", reason: gitSaid(r) };
        const content = r.stdout || "";
        return {
          path: args.path, missing: false, content,
          binary: content.indexOf("\u0000") >= 0,
          /* The spawn seam clips collected output at 256 KB; a body that lands
             exactly on the cap almost certainly lost its tail, and a diff drawn
             against half a file invents changes that are not there. */
          truncated: content.length >= 256 * 1024,
        };
      }

      case "gitStage":
      case "gitUnstage": {
        const root = await rootOf(args);
        const repo = await requireRepo(root);
        const specs = await pathspecs(root, repo, args.paths);
        /* Run from the repository root so the pathspecs above — which are
           relative to it — mean what they say. */
        let r;
        if (command === "gitStage") {
          r = await git(repo.top, ["add", "--", ...specs], { tolerate: true, timeoutMs: 60000 });
        } else {
          r = await git(repo.top, ["restore", "--staged", "--", ...specs], { tolerate: true, timeoutMs: 60000 });
          /* Before the first commit there is no HEAD to restore from, and git
             says so: "fatal: could not resolve 'HEAD'". Removing the entry from
             the index is the same outcome for a file that has only ever been
             added. */
          if (r.exitCode !== 0 && /could not resolve 'HEAD'|unknown revision/i.test(r.stderr || "")) {
            r = await git(repo.top, ["rm", "--cached", "-r", "--", ...specs], { tolerate: true, timeoutMs: 60000 });
          }
        }
        if (r.exitCode !== 0) throw new Error(gitSaid(r));
        const n = specs.length;
        scope.observe({
          actor: "user", verb: "write", target: repo.top,
          summary: (command === "gitStage" ? "staged " : "unstaged ") + n +
                   (n === 1 ? " path" : " paths") + " in " + basename(repo.top),
        });
        return statusOf(root);
      }

      /* Commit what is in the index, and nothing else.
         There is no `-a` here and there never will be: the point of a staging
         area is that you chose what goes in it, and a commit button that stages
         for you has quietly removed the only step where that choice happens. */
      case "gitCommit": {
        const root = await rootOf(args);
        const repo = await requireRepo(root);
        const message = String(args.message || "").replace(/\r/g, "").trim();
        if (!message) throw new Error("code: a commit needs a message");
        if (message.length > 4000) throw new Error("code: that commit message is too long");
        if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(message)) {
          throw new Error("code: that message contains control characters");
        }

        const before = await statusOf(root);
        if (!before.staged && !before.outsideStaged) {
          throw new Error("code: nothing is staged. Tick the files you want and press Stage — " +
                          "this never stages anything for you.");
        }

        const r = await git(repo.top, ["commit", "-m", message], { tolerate: true, timeoutMs: 120000 });
        if (r.exitCode !== 0) throw new Error(gitSaid(r));
        const head = await git(repo.top, ["rev-parse", "--short", "HEAD"], { tolerate: true });
        const sha = head.exitCode === 0 ? String(head.stdout || "").trim() : "";

        forgetFiles(root);
        scope.observe({
          actor: "user", verb: "write", target: repo.top,
          summary: "committed " + sha + " — " + message.split("\n")[0].slice(0, 100),
        });
        await record(root, caller, {
          kind: "commit",
          summary: sha + " " + message.split("\n")[0].slice(0, 200),
          detail: before.staged + " staged file" + (before.staged === 1 ? "" : "s") +
                  (before.outsideStaged ? " and " + before.outsideStaged + " outside this project" : ""),
        });
        return { sha, message, status: await statusOf(root) };
      }

      /* What was decided about this project, and where that record lives. */
      case "history": {
        const root = await rootOf(args);
        const store = await storeFor(root, caller);
        let entries = [];
        if (store.where === "postgres") {
          try {
            const id = await logDocFor(caller, store.key, basename(root));
            const full = await os.data.read(caller, id);
            entries = (full.body && full.body.entries) || [];
          } catch (e) {
            /* A database that is there but refusing is not the same as no
               database, and pretending the trail is empty would hide that. */
            return { store: "postgres", key: store.key, entries: [], error: e.message };
          }
        } else {
          const held = localLogs.get(store.key);
          entries = (held && held.entries) || [];
        }
        return {
          store: store.where, key: store.key, why: store.why || "",
          entries: entries.slice(-40).reverse(),
        };
      }

      default:
        throw new Error('code: unknown command "' + command + '"');
    }
  }

  const dispose = os.registerApp({
    id: "code",
    name: "Code",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-code",
    icon: "i-code",
    tile: "g-code",
    /* Wider than it was. There are three columns now — tree or search, the
       editor, and the agent — and 720 px left the middle one too narrow to read
       a diff in, which is the column the other two exist to serve. */
    window: { w: 1280, h: 780, minW: 900, minH: 520, multi: true },
    placement: { dock: true, desktop: true, order: 15 },
    aliases: ["code", "editor", "ide", "project", "repo", "git", "diff", "commit"],
    permissions: { grant: ["fs:read", "fs:write"], deny: ["net:egress"] },
    contributes: {
      /* No tools. The agent already has read / write / edit / glob / grep from
         the `standard` preset, and they are better than anything this app
         could contribute: they run inside the sandbox, against the session's
         own cwd. Registering a second, weaker file API next to them would give
         the model two ways to do one thing and one of them unconfined. */
      tools: [],
      commands: ["recent", "open", "create", "clone", "cloneStatus", "forget", "browse",
                 "tree", "read", "readImage", "bundle", "modelInfo", "write", "run",
                 "claim", "release", "pending", "decide",
                 "find", "grep", "gitStatus", "gitHead", "gitStage", "gitUnstage",
                 "gitCommit", "history", "env",
                 "deviceSources", "deviceList", "deviceBoot", "deviceBootStatus", "deviceShutdown",
                 "deviceFrame", "deviceTap", "deviceText", "deviceKey",
                 "termOpen", "termSend", "termRead", "termClose"],
      /* `browse` reads directory names and nothing else, and `cloneStatus` is
         polled every second — neither should fill the journal with entries
         nobody asked for. The clone itself is journalled, once, when it lands.

         `gitStatus` is polled every few seconds by every open Code window and
         `find` runs on every keystroke of the go-to-file box, so both would
         swamp the journal with the fact that a window is open. The three
         commands that CHANGE the repository are deliberately absent from this
         list: staging and committing are exactly what a journal is for. */
      /* `deviceFrame` and `termRead` are the two that matter most here: one
         runs three times a second and the other every few hundred milliseconds.
         Journalling either would bury every real entry under the fact that a
         window is open. */
      readOnly: ["recent", "browse", "tree", "read", "readImage", "bundle", "modelInfo",
                 "cloneStatus", "pending",
                 "find", "grep", "gitStatus", "gitHead", "history", "env",
                 "deviceSources", "deviceList", "deviceFrame", "deviceBootStatus", "termRead"],
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  const scope = dispose.scope;

  /* ---- the approval gate -------------------------------------------------
     Registered as a waterfall listener on the tool runtime. Returning
     `{kind:"ask"}` routes the call to the harness's approval service, which is
     what puts it in front of the user — the same path every other gated action
     on this desktop already uses, so a file write looks like every other
     decision rather than inventing a second consent UI.

     Scoped three ways, deliberately:
       - only sessions this app opened (codeSessions), so the Chat window's
         agent is unaffected;
       - only tools that write;
       - and `next()` is called for everything else, so this listener is
         invisible to the rest of the harness.

     If the approval service is absent the harness denies rather than allows,
     which is the right way for this to fail. */
  ctx.effect(() => ctx.on("tools/pre-execute", (exec, next) => {
    const sid = exec && exec.agent && exec.agent.session ? exec.agent.session.id : null;
    if (!sid || !codeSessions.has(sid)) return next();

    const args = exec.arguments || {};

    /* A shell command asks too, and shows the command line itself. */
    if (SHELL_TOOLS.has(exec.name)) {
      const command = String(args.command || args.cmd || args.script || "").trim();
      if (!command) return next();
      if (exec.callId) {
        proposals.set(String(exec.callId), { toolName: exec.name, command, path: null });
      }
      scope.observe({
        actor: "agent", verb: "ask", target: command.slice(0, 120),
        summary: "asked to run: " + command.slice(0, 120), sessionId: sid,
      });
      return Promise.resolve({
        kind: "ask",
        reason: "The agent wants to run a command in your open project.",
      });
    }

    if (!WRITING_TOOLS.has(exec.name)) return next();

    const path = args.path || args.file_path || args.file || "a file";

    /* Stash what the call is actually going to do, keyed by callId.
       This is the only place the arguments are available in a shape we can
       trust — the browser cannot read them off the event stream reliably, and
       trying to was what produced "(unknown file)" in the diff card. The
       approval answerer below picks this up by callId. */
    if (exec.callId) {
      proposals.set(String(exec.callId), {
        toolName: exec.name,
        path: String(path),
        newText: typeof args.content === "string" ? args.content
               : typeof args.new_str === "string" ? args.new_str : null,
        oldStr: typeof args.old_str === "string" ? args.old_str : null,
      });
    }

    scope.observe({
      actor: "agent", verb: "ask", target: String(path),
      summary: "asked to " + exec.name + " " + path,
      sessionId: sid,
    });
    return Promise.resolve({
      kind: "ask",
      reason: "The agent wants to " + exec.name + " " + path + " in your open project.",
    });
  }), "app-code: approval gate on agent writes");

  /* ---- and the half that was missing -------------------------------------
     Returning {kind:"ask"} only asks. Something has to ANSWER, and nothing in
     this desktop did: `ctx.approval.decide()` runs an `approval/request`
     waterfall whose default resolves to "unavailable", and the service is
     fail-closed — so every single request was rejected before anyone saw it.
     The desktop's approval bar reads `approval/asked` out of the journal to
     DISPLAY it, which looks like the same thing and is not.

     This listener is that answerer. It returns a promise deliberately: the
     waterfall stays open until the browser calls `decide`, which is what makes
     the agent wait rather than race ahead.

     Scoped to sessions this app owns, and `next()` for everything else — the
     package README is explicit that sibling listener order is not a priority
     mechanism, so answering for agents we do not own would silently take over
     approvals for the whole harness. */
  ctx.effect(() => ctx.on("approval/request", (req, next) => {
    const sid = req && req.agent && req.agent.session ? req.agent.session.id : null;
    if (!sid || !codeSessions.has(sid)) return next();

    const callId = req.callId ? String(req.callId) : null;
    const proposal = (callId && proposals.get(callId)) || {};
    if (callId) proposals.delete(callId);

    const id = "ask-" + (++askSeq) + "-" + Date.now().toString(36);
    return new Promise((resolve) => {
      const entry = {
        id, sessionId: sid, root: codeSessions.get(sid),
        toolName: req.toolName || proposal.toolName || "write",
        path: proposal.path || (proposal.command ? null : "a file"),
        command: proposal.command || null,
        newText: proposal.newText, oldStr: proposal.oldStr,
        reason: req.reason || "",
        at: Date.now(),
        settle(outcome) {
          if (!asks.has(id)) return false;      /* already answered */
          asks.delete(id);
          resolve(outcome);
          return true;
        },
      };
      asks.set(id, entry);

      /* The agent can be cancelled while we are waiting. Without this the
         promise never settles and the turn hangs on a question nobody can
         still answer. */
      if (req.signal) {
        req.signal.addEventListener("abort", () => entry.settle("cancelled"), { once: true });
      }
    });
  }), "app-code: answer approval requests for our own sessions");

  console.log("[app-code] layer 3 registered - 23 commands, shell + writes gated, " +
              "approval answered here, git read by argv and never staged for you");
}
