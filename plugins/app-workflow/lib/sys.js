/* No node builtins here any more. Everything below runs through the OS,
   which runs it through the harness. See packages/os/lib/sys.js. */

/**
 * Shell, filesystem and HTTP nodes — descriptors here, execution borrowed.
 *
 * This file used to implement all three itself: `child_process.spawn`,
 * `fs/promises`, and global `fetch`, 254 lines of them. The reasoning was that
 * the harness's own `bash`, `read` and `web_fetch` are `disabled: true` at the
 * host plane and live inside an agent preset's realm, so `ctx.tools.schemas()`
 * from this plugin returns 14 tools and none of them is a shell.
 *
 * That observation was right and the conclusion was wrong. What is disabled is
 * the model-facing TOOL. The SEAM underneath — `ctx.shell`, `ctx.fs`,
 * `ctx.web` — is mounted at the root plane and injectable, which a probe of
 * the live context confirms. The tools are in a realm we are not in; the
 * capabilities never were.
 *
 * So the implementations are gone and these nodes call `os.sys`, which is the
 * OS holding the seams on every app's behalf. Three things get better:
 * commands are now confined by the harness's sandbox instead of spawning
 * `/bin/sh` unconfined; paths go through `FsTarget` resolution instead of a
 * raw string; and Windows works, because `dsh-shell` has a PowerShell backend
 * chosen at compose time rather than an inline `process.platform` branch.
 *
 * The approval gate is unchanged and still ours: there is no path from a
 * workflow node to a shell that does not pass `guard()` in run.js. What moved
 * is only who executes after the gate says yes.
 *
 * Descriptor and implementation still live in the same object on purpose. A
 * palette entry with nothing behind it is precisely the dummy data this
 * project is removing, and keeping them together makes that unrepresentable.
 *
 * @module @magna/app-workflow/sys
 */

const MAIN_IN = [{ id: "main", label: "in" }];
const MAIN_OUT = [{ id: "main", label: "out" }];

/** Hard ceiling on captured output, so one runaway command cannot exhaust memory. */
const MAX_OUT = 256 * 1024;

/** Read a param, interpolated by the executor before it reaches here. */
const S = (v, d) => (v === undefined || v === null || v === "" ? d : String(v));
const N = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

export const SYS = {
  "sys.bash": {
    g: "System", name: "Run a command", icon: "i-term", tile: "g-term",
    ins: MAIN_IN, outs: MAIN_OUT,
    access: "exec", egress: true,
    why: "runs a shell command with your full permissions — the same power as opening Terminal",
    desc: "Runs a command through the shell and returns its output, exit code and duration.",
    params: [
      { k: "command", l: "Command", t: "area", d: "", req: true, hint: "Supports {{expr}} from upstream nodes" },
      { k: "cwd", l: "Working directory", t: "text", d: "", hint: "Defaults to your home directory" },
      { k: "timeout", l: "Timeout (seconds)", t: "num", d: 60 },
    ],
    async run(p, c) {
      const command = S(p.command, "").trim();
      if (!command) throw new Error("sys.bash: no command");
      const cwd = S(p.cwd, process.env.HOME || process.cwd());
      const timeout = Math.max(1, Math.min(3600, N(p.timeout, 60))) * 1000;
      return sysOf(c).shell(command, { cwd, timeoutMs: timeout });
    },
  },

  "sys.read": {
    g: "System", name: "Read a file", icon: "i-doc", tile: "g-docs",
    ins: MAIN_IN, outs: MAIN_OUT,
    access: "read", egress: false,
    why: "reads a file from this machine's disk",
    desc: "Reads a UTF-8 file and returns its contents.",
    params: [
      { k: "path", l: "Path", t: "text", d: "", req: true },
      { k: "maxBytes", l: "Max bytes", t: "num", d: 262144 },
    ],
    async run(p, c) {
      const path = S(p.path, "");
      if (!S(p.path, "")) throw new Error("sys.read: no path");
      const max = Math.max(1, N(p.maxBytes, MAX_OUT));
      const body = await sysOf(c).read(path);
      return {
        path,
        bytes: Buffer.byteLength(body),
        truncated: body.length > max,
        content: body.length > max ? body.slice(0, max) : body,
      };
    },
  },

  "sys.write": {
    g: "System", name: "Write a file on disk", icon: "i-file", tile: "g-docs",
    ins: MAIN_IN, outs: MAIN_OUT,
    access: "write", egress: false,
    why: "creates or overwrites a file on this machine's disk",
    desc: "Writes text to a raw filesystem path. To save into the desktop's documents instead, " +
          "use Docs · save — it offers a picker and can create a new one.",
    params: [
      { k: "path", l: "Path", t: "text", d: "", req: true,
        hint: "An absolute filesystem path, e.g. ~/Desktop/notes.txt" },
      /* Defaults to the incoming value. Blank by default meant a node wired
         to a model wrote an empty file and reported success — the user had to
         know to type {{main}} to get the thing they had just connected. */
      { k: "content", l: "Content", t: "area", d: "{{main}}",
        hint: "{{main}} is whatever the previous node produced. Edit freely." },
      { k: "mode", l: "If it exists", t: "sel", o: ["overwrite", "append", "fail"], d: "fail" },
    ],
    async run(p, c) {
      const raw = S(p.path, "");
      if (!raw) throw new Error("sys.write: no path");
      const path = raw;
      const content = p.content == null ? "" : String(p.content);
      const mode = S(p.mode, "fail");
      /* The harness owns existence and the overwrite rule now. */
      /* `fail` is the default deliberately. A workflow that silently replaced a
         file the first time someone ran it would be the kind of surprise this
         whole approval design exists to prevent. */
      /* `fail` stays the default deliberately. A workflow that silently
         replaced a file the first time someone ran it would be the kind of
         surprise this whole approval design exists to prevent. */
      return sysOf(c).write(path, content, mode);
    },
  },

  "sys.list": {
    g: "System", name: "List a directory", icon: "i-folder", tile: "g-docs",
    ins: MAIN_IN, outs: MAIN_OUT,
    access: "read", egress: false,
    why: "lists the contents of a directory on this machine",
    desc: "Lists directory entries with their type and size.",
    params: [
      { k: "path", l: "Path", t: "text", d: "", req: true },
      { k: "limit", l: "Max entries", t: "num", d: 200 },
    ],
    async run(p, c) {
      const raw = S(p.path, "");
      if (!raw) throw new Error("sys.list: no path");
      const path = raw;
      const limit = Math.max(1, Math.min(5000, N(p.limit, 200)));
      const names = await sysOf(c).list(path);
      const items = names.slice(0, limit).map((d) => ({ name: d.name, dir: d.kind === "dir", size: null }));
      return { path, count: names.length, truncated: names.length > limit, items };
    },
  },

  "sys.http": {
    g: "System", name: "HTTP request", icon: "i-globe", tile: "g-conn",
    ins: MAIN_IN, outs: MAIN_OUT,
    access: "read", egress: true,
    why: "sends a request over the network — this leaves the machine",
    desc: "Makes an HTTP request and returns the status, headers and body.",
    params: [
      { k: "url", l: "URL", t: "text", d: "", req: true },
      { k: "method", l: "Method", t: "sel", o: ["GET", "POST", "PUT", "PATCH", "DELETE"], d: "GET" },
      { k: "headers", l: "Headers", t: "json", d: "{}" },
      { k: "body", l: "Body", t: "area", d: "", hint: "{{main}} for the previous node's value" },
      { k: "timeout", l: "Timeout (seconds)", t: "num", d: 30 },
    ],
    async run(p, c) {
      const url = S(p.url, "").trim();
      if (!url) throw new Error("sys.http: no url");
      const method = S(p.method, "GET").toUpperCase();
      let headers = {};
      try { headers = p.headers ? (typeof p.headers === "string" ? JSON.parse(p.headers) : p.headers) : {}; }
      catch { throw new Error("sys.http: headers is not valid JSON"); }
      /* Through ctx.web rather than global fetch, so the request is subject
         to whatever the deployment's web provider enforces — and so the
         Sovereignty widget's claim about egress has one place to be true. */
      const res = await sysOf(c).http(url, {
        method, headers,
        body: method === "GET" || method === "DELETE" ? undefined : (p.body == null ? undefined : String(p.body)),
      });
      const text = res.body || "";
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON, and that is fine */ }
      return {
        status: res.status, ok: res.status >= 200 && res.status < 300,
        headers: res.headers || {},
        body: text, json,
      };
    },
  },
};

/**
 * The OS's system surface, from the context the runner threads through.
 *
 * Every node above goes through here rather than holding a seam of its own.
 * An app plugin reaches the OS and nothing else — that boundary is what makes
 * apps replaceable and their activity attributable, and it would be odd to
 * defend it against `ctx.tools` and then let this plugin keep a live shell.
 */
function sysOf(c) {
  const sys = c && c.sys;
  if (!sys) {
    throw new Error(
      "This step needs the OS system surface, which this run was not given. " +
      "Check GET /desktop/__os/capabilities for ctx.shell, ctx.fs and ctx.web.",
    );
  }
  return sys;
}
