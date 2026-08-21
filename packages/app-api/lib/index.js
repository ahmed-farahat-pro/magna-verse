import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { z } from "zod";

/**
 * API Studio — a layer-3 app plugin.
 *
 * The Console's version had three collections — Magna Internal, SAP Bridge,
 * P6 Bridge — whose responses came from an `API_RESPONSES` object keyed by
 * request id. Pressing Send looked up a canned body and printed an invented
 * `200 OK · 142 ms · 1.9 KB`. Nothing was ever sent, and the endpoints it
 * offered do not exist.
 *
 * This sends the request. The status, the duration, the byte count and the body
 * are all measured or received. If a host does not resolve you get the DNS
 * error, not a green 200.
 *
 * Requests run on the HOST rather than in the browser on purpose: the browser
 * is subject to CORS, so a request to any API that does not opt in would fail
 * for a reason that has nothing to do with the API. From here it behaves like
 * curl, which is what an API client is for.
 *
 * ── Where saved work lives ─────────────────────────────────────────────────
 * In Postgres, per workspace, as the signed-in user — `os.data` with app_id
 * "api". The storage domain that used to hold saved requests had no user in it
 * and no workspace, so a request saved on a laptop did not exist on a desktop
 * and two colleagues on one deployment shared one file. Losing a saved request
 * when you change machine is a bug, so it goes in the database.
 *
 * The domain has not been deleted. A deployment with no `SUPABASE_URL` still
 * has to open a working API client, so `os.data` being null falls back to it
 * rather than throwing — and the window says which store it got, because an
 * app that silently forgets is worse than one that admits it will.
 *
 * ── Composing a request from a sentence ────────────────────────────────────
 * The headline feature lives half here and half in the browser, and the split
 * is the safety property. `compose` builds a prompt; the browser asks the model
 * through MVDsh, exactly as the Code app does; `adopt` parses the reply into a
 * validated draft. Neither command can send. There is one code path that puts
 * bytes on the network — `send` — and it is only ever reached by a person
 * pressing a button, because an HTTP request is not undoable and a composed
 * DELETE aimed at the wrong host is a bad afternoon.
 *
 * @module @magna/app-api
 */

export const name = "magna-app-api";
export const inject = ["magnaOS", "storageDomain"];

const HERE = dirname(fileURLToPath(import.meta.url));

/** Bound on a captured body. An API client must not be a memory exhaustion tool. */
const MAX_BODY = 2 * 1024 * 1024;

/** How much of a response is worth keeping in history. Enough to recognise it. */
const HISTORY_PREVIEW = 4000;

/** History is a rolling window, not an archive. */
const HISTORY_KEEP = 200;

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

/** Methods that change something at the other end. Named once, used in three places. */
const MUTATING = ["POST", "PUT", "PATCH", "DELETE"];

const Header = z.object({ k: z.string(), v: z.string(), on: z.boolean().default(true) });

const Auth = z.object({
  kind: z.enum(["none", "bearer", "basic", "header"]).default("none"),
  token: z.string().default(""),
  user: z.string().default(""),
  pass: z.string().default(""),
  headerName: z.string().default("X-API-Key"),
});

/**
 * One response assertion.
 *
 * Deliberately a small closed vocabulary rather than a scripting hook. A test
 * that is a sandboxed JavaScript expression is a second execution surface to
 * secure, and every assertion anyone actually writes against an API is one of
 * these five questions.
 */
const Assertion = z.object({
  on: z.boolean().default(true),
  kind: z.enum(["status", "time", "header", "body", "json"]).default("status"),
  op: z.enum(["eq", "ne", "lt", "gt", "contains", "exists", "matches"]).default("eq"),
  /* A header name for `header`, a dotted path for `json`, unused otherwise. */
  path: z.string().default(""),
  value: z.string().default(""),
});

/** The body of a kind:"request" document. */
const RequestBody = z.object({
  method: z.enum(METHODS).default("GET"),
  url: z.string().default(""),
  params: z.array(Header).default([]),
  headers: z.array(Header).default([]),
  auth: Auth.default({}),
  body: z.string().default(""),
  bodyType: z.enum(["none", "json", "text", "form"]).default("none"),
  assertions: z.array(Assertion).default([]),
});

/** The body of a kind:"environment" document. */
const EnvBody = z.object({
  vars: z.array(z.object({
    k: z.string().default(""),
    v: z.string().default(""),
    on: z.boolean().default(true),
    /* A secret is still stored in plain text — see the note the UI shows. The
       flag exists so code generation and the compose prompt can leave it out,
       which is where a token most often escapes: pasted into a chat, or handed
       to a model that runs on somebody else's hardware. */
    secret: z.boolean().default(false),
  })).default([]),
});

/**
 * One stored row, in the shape `os.data` returns.
 *
 * The local fallback stores exactly this too, so everything above the store
 * boundary sees one shape and there is no second set of field names to keep
 * in step. `body` and `meta` are unconstrained here on purpose: each kind
 * validates its own body when it is written, and a row that was written by an
 * older version must still load rather than take the whole table down.
 */
const Doc = z.object({
  id: z.string(),
  kind: z.enum(["request", "collection", "environment", "history"]).default("request"),
  title: z.string().default("Untitled"),
  body: z.any(),
  meta: z.any(),
  created_at: z.string().default(""),
  updated_at: z.string().default(""),
});

/**
 * The shape saved requests had before they moved to the database.
 *
 * Still declared because the table is still read once, at open, to carry old
 * rows across. Removing it would not tidy anything up — it would silently
 * orphan whatever a developer saved before today.
 */
const LegacyRequest = z.object({
  id: z.string(),
  name: z.string().default(""),
  collection: z.string().default("Saved"),
  method: z.enum(METHODS).default("GET"),
  url: z.string().default(""),
  params: z.array(Header).default([]),
  headers: z.array(Header).default([]),
  auth: Auth.default({}),
  body: z.string().default(""),
  bodyType: z.enum(["none", "json", "text", "form"]).default("none"),
  created: z.number(),
  modified: z.number(),
});

/* Same name and same version as before. Both matter: the JSON backend rejects
   a medium whose stored version differs from the descriptor's, so bumping it
   would make every existing file fail to open and fall through to the
   in-memory store — losing exactly the data the bump was meant to migrate.
   Adding a table is safe; a table absent from the file loads as empty. */
const SPEC = {
  name: "magna_api",
  version: 1,
  tables: {
    docs: { valueSchema: Doc },
    requests: { valueSchema: LegacyRequest },
  },
};

let seq = 0;
const nextId = (p) => p + Date.now().toString(36) + "-" + (++seq).toString(36);
const nowIso = () => new Date().toISOString();

export async function apply(ctx) {
  const os = ctx.magnaOS;

  let domain = null;
  try { domain = await ctx.storageDomain.open(SPEC); }
  catch (e) { console.error("[app-api] durable storage unavailable: " + e.message); }
  const docTable = domain ? domain.table("docs") : null;
  const mem = new Map();

  ctx.effect(() => () => { if (domain) domain.close().catch(() => {}); }, "app-api: close storage domain");

  /* ---- the local store ---------------------------------------------------
     What a deployment without a database gets. Same method names as the
     Postgres store below, so nothing downstream branches on which one it has
     beyond naming it once in the UI. */

  const localRows = () => (docTable ? [...docTable.entries()].map(([, d]) => d) : [...mem.values()]);
  const localPut = (d) => (docTable ? docTable.put(d.id, d) : Promise.resolve(mem.set(d.id, d)));
  const localGet = (id) => (docTable ? docTable.get(id) : mem.get(id));

  const local = {
    kind: docTable ? "local" : "memory",
    async list(kind, limit) {
      return localRows()
        .filter((d) => !kind || d.kind === kind)
        .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
        .slice(0, limit || 200);
    },
    async read(id) {
      const d = localGet(id);
      if (!d) throw new Error("That request does not exist, or was deleted.");
      return d;
    },
    async create(doc) {
      const d = Doc.parse({
        id: nextId("api-"),
        kind: doc.kind || "request",
        title: String(doc.title || "Untitled").slice(0, 300),
        body: doc.body ?? {},
        meta: doc.meta ?? {},
        created_at: nowIso(),
        updated_at: nowIso(),
      });
      await localPut(d);
      return d;
    },
    async update(id, patch) {
      const prev = localGet(id);
      if (!prev) throw new Error("That request does not exist, or was deleted.");
      /* A table `get` hands back a decoded COPY, so this mutation persists only
         because of the `put` below. The Map it can also be backed by returns
         the same reference, which is the sort of difference that hides a bug
         until the day someone runs without a domain. */
      const next = Doc.parse({
        ...prev,
        ...(typeof patch.title === "string" ? { title: patch.title.slice(0, 300) } : {}),
        ...(patch.body !== undefined ? { body: patch.body } : {}),
        ...(patch.meta !== undefined ? { meta: patch.meta } : {}),
        updated_at: nowIso(),
      });
      await localPut(next);
      return next;
    },
    /* A hard delete, unlike Postgres. There is no Trash on this side to
       restore from, so keeping a tombstone would only be a leak. */
    async remove(id) {
      if (docTable) await docTable.delete(id); else mem.delete(id);
      return { deleted: id };
    },
  };

  /* Carry anything saved under the old flat shape into the new one, once.
     Ordered before the first list so a developer who saved requests yesterday
     opens the window today and finds them, rather than an empty sidebar and no
     explanation. */
  if (domain) {
    const legacy = domain.table("requests");
    for (const [id, r] of legacy.entries()) {
      try {
        await local.create({
          kind: "request",
          title: r.name || r.url || "Untitled",
          body: RequestBody.parse({
            method: r.method, url: r.url, params: r.params, headers: r.headers,
            auth: r.auth, body: r.body, bodyType: r.bodyType, assertions: [],
          }),
          /* The old `collection` was a free-text label, not a row. Kept as the
             folder NAME here; `list` turns names it cannot resolve into real
             folders on the way out, so the grouping survives the move. */
          meta: { method: r.method, url: r.url, folder: null, folderName: r.collection || "Saved" },
        });
        await legacy.delete(id);
      } catch (e) {
        console.error("[app-api] could not migrate saved request " + id + ": " + e.message);
      }
    }
  }

  /* ---- the Postgres store ------------------------------------------------
     Per workspace, as the signed-in user, so row-level security decides what
     comes back rather than this file deciding. The caller arrives as the third
     argument of `invoke` and is never taken from an argument body — a
     workspace id in a body is a workspace id a caller can forge. */

  function pgStore(caller) {
    return {
      kind: "postgres",
      async list(kind, limit) {
        /* `limit` is not decoration: `os.data.list` defaults to 200, which is
           exactly HISTORY_KEEP — so a prune that asked for the default would
           always come back with nothing past the cap and history would grow
           without bound while looking like it was being trimmed. */
        const r = await os.data.list(caller, "api", {
          ...(kind ? { kind } : {}), ...(limit ? { limit } : {}),
        });
        return r.documents || [];
      },
      read: (id) => os.data.read(caller, id),
      create: (doc) => os.data.create(caller, "api", doc),
      update: (id, patch) => os.data.update(caller, id, patch),
      remove: (id) => os.data.remove(caller, id),
    };
  }

  /** Which store this caller gets. Decided per call, not once at boot. */
  function storeFor(caller) {
    if (os.data && caller && caller.jwt && caller.workspaceId) return pgStore(caller);
    return local;
  }

  /** Said in the window, in one sentence, wherever it lands. */
  function storeNote(kind) {
    if (kind === "postgres") return "Saved in your workspace database — on every machine you sign in from.";
    if (kind === "local") return "Saved on this machine only. No database is configured, so these do not follow you.";
    return "Not saved. Storage is unavailable, so anything here is gone when the harness restarts.";
  }

  /* ---- environments ------------------------------------------------------ */

  const VAR = /\{\{\s*([A-Za-z0-9_.:-]+)\s*\}\}/g;

  /** The variables an environment defines, as a plain lookup. */
  function varsOf(envDoc) {
    const out = new Map();
    const list = (envDoc && envDoc.body && envDoc.body.vars) || [];
    for (const v of list) {
      if (v.on === false || !v.k) continue;
      out.set(String(v.k), { value: v.v == null ? "" : String(v.v), secret: !!v.secret });
    }
    return out;
  }

  /**
   * Substitute {{name}} from the environment.
   *
   * An unresolved variable is an ERROR rather than a literal `{{token}}` sent
   * to somebody's API. The second behaviour produces a 401 from a stranger's
   * server that says nothing about the actual mistake, which is that you have
   * the wrong environment selected.
   */
  function interp(text, vars, missing) {
    if (!text) return text || "";
    return String(text).replace(VAR, (whole, key) => {
      if (!vars.has(key)) { if (missing.indexOf(key) < 0) missing.push(key); return whole; }
      return vars.get(key).value;
    });
  }

  /** A copy of the request with every {{name}} resolved, plus what was missing. */
  function resolveRequest(req, vars) {
    const missing = [];
    const kv = (list) => (list || []).map((x) => ({
      k: interp(x.k, vars, missing), v: interp(x.v, vars, missing), on: x.on !== false,
    }));
    const a = req.auth || {};
    return {
      request: {
        method: String(req.method || "GET").toUpperCase(),
        url: interp(req.url, vars, missing),
        params: kv(req.params),
        headers: kv(req.headers),
        auth: {
          kind: a.kind || "none",
          token: interp(a.token, vars, missing),
          user: interp(a.user, vars, missing),
          pass: interp(a.pass, vars, missing),
          headerName: interp(a.headerName || "X-API-Key", vars, missing),
        },
        body: interp(req.body, vars, missing),
        bodyType: req.bodyType || "none",
        assertions: req.assertions || [],
      },
      missing,
    };
  }

  /** Which resolved strings came from a variable marked secret. */
  function secretValues(vars) {
    const out = [];
    for (const [, v] of vars) if (v.secret && v.value) out.push(v.value);
    return out;
  }

  /* ---- building the call ------------------------------------------------- */

  /** Build the final URL, so what is sent is what the UI showed. */
  function buildUrl(req) {
    const raw = String(req.url || "").trim();
    if (!raw) throw new Error("api: no URL");
    /* A bare host is the commonest thing to type; assume https rather than
       failing, and never assume http. */
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : "https://" + raw;
    let u;
    try { u = new URL(withScheme); }
    catch { throw new Error('api: "' + raw + '" is not a valid URL'); }
    for (const p of req.params || []) {
      if (p.on === false || !p.k) continue;
      u.searchParams.set(p.k, p.v == null ? "" : String(p.v));
    }
    return u;
  }

  function buildHeaders(req) {
    const h = {};
    for (const x of req.headers || []) {
      if (x.on === false || !x.k) continue;
      h[x.k] = x.v == null ? "" : String(x.v);
    }
    const a = req.auth || {};
    if (a.kind === "bearer" && a.token) h.authorization = "Bearer " + a.token;
    else if (a.kind === "basic" && (a.user || a.pass)) {
      h.authorization = "Basic " + Buffer.from(String(a.user) + ":" + String(a.pass)).toString("base64");
    } else if (a.kind === "header" && a.token) h[a.headerName || "X-API-Key"] = a.token;

    if (req.bodyType === "json" && !Object.keys(h).some((k) => k.toLowerCase() === "content-type")) {
      h["content-type"] = "application/json";
    }
    if (req.bodyType === "form" && !Object.keys(h).some((k) => k.toLowerCase() === "content-type")) {
      h["content-type"] = "application/x-www-form-urlencoded";
    }
    return h;
  }

  const hasRequestBody = (req) =>
    req.method !== "GET" && req.method !== "HEAD" && req.bodyType !== "none";

  async function send(req) {
    const u = buildUrl(req);
    const method = String(req.method || "GET").toUpperCase();
    const headers = buildHeaders(req);
    const withBody = hasRequestBody(req);

    if (req.bodyType === "json" && withBody && String(req.body || "").trim()) {
      /* Caught here rather than at the server, so the error names the problem
         instead of arriving as a 400 from someone else's API. */
      try { JSON.parse(req.body); }
      catch (e) { throw new Error("api: the JSON body is not valid — " + e.message); }
    }

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 60000);
    const started = Date.now();
    let res;
    try {
      res = await fetch(u.toString(), {
        method, headers,
        body: withBody ? String(req.body || "") : undefined,
        redirect: "follow",
        signal: ac.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      const ms = Date.now() - started;
      /* A transport failure is a real outcome and is reported as one, with the
         cause named. The screen this replaces could only ever show 200. */
      throw new Error(describeFetchError(e, u) + " (after " + ms + "ms)");
    }
    clearTimeout(timer);

    const buf = Buffer.from(await res.arrayBuffer());
    const ms = Date.now() - started;
    const text = buf.subarray(0, MAX_BODY).toString("utf8");
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON, which is fine */ }

    return {
      status: res.status,
      statusText: res.statusText || "",
      ok: res.ok,
      ms,
      bytes: buf.length,
      truncated: buf.length > MAX_BODY,
      /* The final URL after redirects, which is not always what was typed. */
      url: res.url || u.toString(),
      headers: Object.fromEntries(res.headers.entries()),
      body: text,
      json,
    };
  }

  /* ---- assertions --------------------------------------------------------
     Run against the response that just arrived, on the host, in the same call
     that fetched it — so a check can never be shown against a different
     response than the one it was run on. */

  /** Walk `a.b.0.c` and `a[0].b` into a parsed body. */
  function jsonAt(root, path) {
    if (root == null) return undefined;
    const parts = String(path || "").replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean);
    let at = root;
    for (const p of parts) {
      if (at == null || typeof at !== "object") return undefined;
      at = at[p];
    }
    return at;
  }

  function compare(op, actual, expected) {
    const bothNumeric = actual !== "" && expected !== "" &&
      !Number.isNaN(Number(actual)) && !Number.isNaN(Number(expected));
    const A = String(actual == null ? "" : actual);
    const E = String(expected == null ? "" : expected);
    switch (op) {
      case "exists": return actual !== undefined && actual !== null;
      case "eq": return bothNumeric ? Number(actual) === Number(expected) : A === E;
      case "ne": return bothNumeric ? Number(actual) !== Number(expected) : A !== E;
      case "lt": return Number(actual) < Number(expected);
      case "gt": return Number(actual) > Number(expected);
      case "contains": return A.indexOf(E) >= 0;
      case "matches":
        /* A bad pattern fails its own check with the reason named. Letting it
           throw would take down the whole send, which measured fine. */
        try { return new RegExp(E).test(A); }
        catch (e) { throw new Error("that is not a valid regular expression — " + e.message); }
      default: return false;
    }
  }

  const OP_WORDS = {
    eq: "is", ne: "is not", lt: "is under", gt: "is over",
    contains: "contains", exists: "exists", matches: "matches",
  };

  function runChecks(assertions, res) {
    const out = [];
    for (const a of assertions || []) {
      if (a.on === false) continue;
      let actual;
      let subject;
      if (a.kind === "status") { actual = res.status; subject = "status"; }
      else if (a.kind === "time") { actual = res.ms; subject = "time (ms)"; }
      else if (a.kind === "header") {
        const want = String(a.path || "").toLowerCase();
        const key = Object.keys(res.headers).filter((k) => k.toLowerCase() === want)[0];
        actual = key ? res.headers[key] : undefined;
        subject = "header " + (a.path || "?");
      } else if (a.kind === "body") { actual = res.body; subject = "body"; }
      else {
        if (res.json == null) {
          out.push({ ok: false, label: "$." + (a.path || "") + " " + (OP_WORDS[a.op] || a.op) + " " + a.value,
                     detail: "the response is not JSON" });
          continue;
        }
        actual = jsonAt(res.json, a.path);
        subject = "$." + (a.path || "");
      }
      const label = subject + " " + (OP_WORDS[a.op] || a.op) +
        (a.op === "exists" ? "" : " " + String(a.value == null ? "" : a.value));
      let ok = false;
      let detail = "";
      try {
        /* `2xx` and friends read the way people say it, and every API client
           that lacks it grows a status assertion per code instead. */
        if (a.kind === "status" && a.op === "eq" && /^[1-5]xx$/i.test(String(a.value))) {
          ok = Math.floor(Number(actual) / 100) === Number(String(a.value)[0]);
        } else {
          ok = compare(a.op, actual, a.value);
        }
        if (!ok) {
          detail = actual === undefined ? "not present"
            : "got " + JSON.stringify(actual).slice(0, 120);
        }
      } catch (e) {
        ok = false;
        detail = e.message;
      }
      out.push({ ok, label, detail });
    }
    return out;
  }

  /* ---- code generation ---------------------------------------------------
     Generated from the RESOLVED request, so what it prints is what would go on
     the wire — a curl line full of {{base_url}} is a curl line that does not
     run, and pasting one into a terminal to debug a difference is the whole
     reason to generate it. */

  const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
  const jsq = (s) => JSON.stringify(String(s));

  function toCurl(req, mask) {
    const u = buildUrl(req);
    const h = buildHeaders(req);
    const lines = ["curl -X " + req.method + " " + shq(mask(u.toString()))];
    for (const k of Object.keys(h)) lines.push("  -H " + shq(k + ": " + mask(h[k])));
    if (hasRequestBody(req) && String(req.body || "")) {
      lines.push("  --data-raw " + shq(mask(req.body)));
    }
    return lines.join(" \\\n");
  }

  function toFetch(req, mask) {
    const u = buildUrl(req);
    const h = buildHeaders(req);
    const head = Object.keys(h).map((k) => "    " + jsq(k) + ": " + jsq(mask(h[k]))).join(",\n");
    const parts = ["  method: " + jsq(req.method)];
    if (head) parts.push("  headers: {\n" + head + ",\n  }");
    if (hasRequestBody(req) && String(req.body || "")) parts.push("  body: " + jsq(mask(req.body)));
    return "const res = await fetch(" + jsq(mask(u.toString())) + ", {\n" +
      parts.join(",\n") + ",\n});\nconst data = await res.json();";
  }

  /* ---- composing from a sentence -----------------------------------------
     `compose` returns the prompt and never calls a model; the browser sends it
     through MVDsh so the request is composed by whichever model the user
     picked in the menu bar — including a local one, which is the difference
     between this feature being usable against an internal API and not.

     What crosses that line is deliberate. Variable NAMES go, and so do the
     values of variables not marked secret, because a model that does not know
     `base_url` cannot build a URL. A secret's value never goes: the point of
     the flag. */

  function composePrompt(prompt, envDoc, folders) {
    const vars = varsOf(envDoc);
    const known = [];
    for (const [k, v] of vars) {
      known.push(v.secret
        ? "  {{" + k + "}} — a secret; use the placeholder, never a literal value"
        : "  {{" + k + "}} = " + String(v.value).slice(0, 200));
    }
    return [
      "You are composing ONE HTTP request for an API client. Answer with a single JSON",
      "object and nothing else — no explanation, no prose before or after it.",
      "",
      "Shape:",
      '{ "method": "GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS",',
      '  "url": "https://…",',
      '  "headers": { "header-name": "value" },',
      '  "query": { "param": "value" },',
      '  "body": <a JSON value, or a string, or null>,',
      '  "note": "one short sentence on what this calls" }',
      "",
      known.length
        ? "The environment" + (envDoc ? ' "' + envDoc.title + '"' : "") +
          " defines these variables. Use the {{name}} form in the url, headers or body\n" +
          "wherever one applies, rather than writing the value out:\n" + known.join("\n")
        : "No environment variables are defined, so write literal values.",
      "",
      folders.length ? "Existing collections: " + folders.join(", ") + "." : "",
      "",
      "Rules:",
      "  - Never invent an API key, a token or a password. Use a {{placeholder}}.",
      "  - If the instruction does not name a host, use a {{base_url}} placeholder.",
      "  - Prefer the least destructive method that satisfies the instruction.",
      "",
      "The instruction:",
      prompt,
    ].filter((l) => l !== "").join("\n");
  }

  /** Pull the first JSON object out of a reply that may be fenced, or prose. */
  function extractJson(text) {
    const s = String(text || "");
    const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/);
    const candidates = [];
    if (fenced) candidates.push(fenced[1]);
    const first = s.indexOf("{");
    const last = s.lastIndexOf("}");
    if (first >= 0 && last > first) candidates.push(s.slice(first, last + 1));
    for (const c of candidates) {
      try { return JSON.parse(c); } catch { /* try the next shape */ }
    }
    return null;
  }

  /** Object or array of {k,v} — models emit both, and both are reasonable. */
  function toKv(x) {
    if (!x) return [];
    if (Array.isArray(x)) {
      return x.filter((r) => r && (r.k || r.key || r.name))
        .map((r) => ({ k: String(r.k || r.key || r.name), v: String(r.v ?? r.value ?? ""), on: true }));
    }
    if (typeof x === "object") {
      return Object.keys(x).map((k) => ({ k, v: x[k] == null ? "" : String(x[k]), on: true }));
    }
    return [];
  }

  /**
   * Turn a model's reply into a draft request, and say what had to be changed.
   *
   * The notes are not decoration. A composed request is a guess, and the
   * difference between a review screen that is read and one that is clicked
   * through is whether it points at the parts that were not in the answer.
   */
  function adopt(text) {
    const raw = extractJson(text);
    if (!raw || typeof raw !== "object") {
      throw new Error(
        "The model did not answer with a JSON request object. Its reply is above — " +
        "try again, or say what you want more concretely.",
      );
    }
    const notes = [];
    let method = String(raw.method || "GET").toUpperCase();
    if (METHODS.indexOf(method) < 0) {
      notes.push('"' + method + '" is not an HTTP method the client supports — used GET.');
      method = "GET";
    }

    const url = String(raw.url || raw.uri || "").trim();
    if (!url) notes.push("No URL came back. Fill it in before sending.");
    else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && url.indexOf("{{") !== 0) {
      notes.push("The URL has no scheme; https:// is assumed at send time.");
    }

    const headers = toKv(raw.headers);
    const params = toKv(raw.query || raw.params || raw.searchParams);

    let bodyText = "";
    let bodyType = "none";
    if (raw.body != null && raw.body !== "") {
      if (typeof raw.body === "string") {
        bodyText = raw.body;
        bodyType = extractJson(raw.body) ? "json" : "text";
      } else {
        bodyText = JSON.stringify(raw.body, null, 2);
        bodyType = "json";
      }
    }
    if (bodyType !== "none" && (method === "GET" || method === "HEAD")) {
      notes.push("A body was proposed for a " + method + ", which cannot carry one — it is kept but will not be sent.");
    }

    /* Anything still in {{…}} that the environment does not define. Named here
       rather than discovered at send time, because the review screen is where
       there is room to say it. */
    const placeholders = [];
    const scan = (s) => String(s || "").replace(VAR, (w, k) => {
      if (placeholders.indexOf(k) < 0) placeholders.push(k);
      return w;
    });
    scan(url); scan(bodyText);
    for (const h of headers) { scan(h.k); scan(h.v); }
    for (const p of params) { scan(p.k); scan(p.v); }

    const draft = RequestBody.parse({
      method, url, params, headers,
      auth: { kind: "none" },
      body: bodyText, bodyType, assertions: [],
    });

    return {
      draft,
      note: String(raw.note || "").slice(0, 240),
      notes,
      placeholders,
      /* Surfaced separately from the notes so the UI can weight it. A composed
         GET that is wrong wastes a second; a composed DELETE that is wrong
         does not have an undo. */
      mutating: MUTATING.indexOf(method) >= 0,
    };
  }

  /* ---- history ----------------------------------------------------------- */

  /**
   * Record what was sent and what came back.
   *
   * The SYMBOLIC request is what gets stored — the one with {{base_url}} still
   * in it — not the resolved one that went on the wire. Two reasons, and both
   * matter. Storing the resolved copy would write every secret the environment
   * holds into a second place, permanently, in plain text: history would
   * quietly become the least protected copy of your credentials. And replay
   * would then re-send yesterday's staging token at today's production
   * environment, which is the wrong behaviour even when nothing leaks.
   *
   * The displayed URL is the resolved one, masked, because "{{base_url}}/users"
   * eleven times in a row is a history you cannot read.
   */
  async function recordHistory(store, entry) {
    const { symbolic, shownUrl, res, err, checks, envTitle } = entry;
    const meta = {
      method: symbolic.method,
      url: shownUrl,
      status: res ? res.status : null,
      ok: res ? res.ok : false,
      ms: res ? res.ms : null,
      bytes: res ? res.bytes : null,
      error: err || null,
      env: envTitle || null,
      failed: (checks || []).filter((c) => !c.ok).length,
      checks: (checks || []).length,
      at: nowIso(),
    };
    await store.create({
      kind: "history",
      title: symbolic.method + " " + String(shownUrl || "").slice(0, 200),
      /* The request is kept whole so an entry can be replayed; the response is
         kept only as far as it is still recognisable. History that grows
         without bound is a different kind of bug from history that forgets. */
      body: {
        request: symbolic,
        response: res ? {
          status: res.status, statusText: res.statusText, ms: res.ms, bytes: res.bytes,
          headers: res.headers, body: String(res.body || "").slice(0, HISTORY_PREVIEW),
          truncated: String(res.body || "").length > HISTORY_PREVIEW,
        } : null,
        error: err || null,
        checks: checks || [],
      },
      meta,
    });
    /* Prune from the tail. Done after the write rather than before, so a
       failure to prune costs storage rather than the entry itself. */
    try {
      const all = await store.list("history", HISTORY_KEEP * 2);
      for (const old of all.slice(HISTORY_KEEP)) await store.remove(old.id);
    } catch { /* an over-long history is not worth failing a send over */ }
  }

  /* ---- the command bus --------------------------------------------------- */

  async function invoke(command, args, caller) {
    const store = storeFor(caller);

    switch (command) {
      /**
       * Everything the sidebar draws, in one round trip.
       *
       * Three `list` calls on the host rather than three from the browser: the
       * bodies are not fetched (that is the point of `os.data.list`), so this
       * is three cheap index reads and one request instead of three.
       */
      case "list": {
        const [folders, requests, envs] = await Promise.all([
          store.list("collection"), store.list("request"), store.list("environment"),
        ]);
        const byName = new Map(folders.map((f) => [f.title, f.id]));
        /* Requests saved on this machine before a database was configured.
           They were carried out of the old flat table at boot, but into the
           local store — which the signed-in user never reads. Counting them
           here is what turns "your old requests are gone" into a button. */
        let strays = 0;
        if (store.kind === "postgres") {
          try { strays = (await local.list("request", 500)).length; } catch { strays = 0; }
        }
        return {
          store: store.kind,
          note: storeNote(store.kind),
          strays,
          folders: folders.map((f) => ({ id: f.id, title: f.title, parent: (f.meta || {}).parent || null })),
          requests: requests.map((r) => ({
            id: r.id, title: r.title,
            method: (r.meta || {}).method || "GET",
            url: (r.meta || {}).url || "",
            /* A migrated request carries a folder NAME rather than an id. Match
               it up here so old groupings survive without a second table. */
            folder: (r.meta || {}).folder || byName.get((r.meta || {}).folderName) || null,
            updated_at: r.updated_at,
          })),
          envs: envs.map((e) => ({ id: e.id, title: e.title, count: (e.meta || {}).count || 0 })),
        };
      }

      case "read":
        return store.read(args.id);

      case "history": {
        const rows = await store.list("history");
        return {
          store: store.kind,
          entries: rows.slice(0, 100).map((h) => ({ id: h.id, title: h.title, ...(h.meta || {}) })),
        };
      }

      case "save": {
        const body = RequestBody.parse(args.request || args);
        const title = String(args.title || args.name || "").trim() ||
          body.url.replace(/^https?:\/\//, "").slice(0, 60) || "Untitled";
        const meta = { method: body.method, url: body.url, folder: args.folder || null };
        if (args.id) {
          const r = await store.update(args.id, { title, body, meta });
          return { id: r.id, title: r.title, created: false };
        }
        const r = await store.create({ kind: "request", title, body, meta });
        return { id: r.id, title: r.title, created: true };
      }

      case "folder": {
        const title = String(args.title || "").trim();
        if (!title) throw new Error("A collection needs a name.");
        if (args.id) {
          const r = await store.update(args.id, { title });
          return { id: r.id, title: r.title };
        }
        const r = await store.create({
          kind: "collection", title,
          body: {}, meta: { parent: args.parent || null },
        });
        return { id: r.id, title: r.title };
      }

      case "env": {
        const body = EnvBody.parse({ vars: args.vars || [] });
        const title = String(args.title || "").trim() || "Environment";
        const meta = { count: body.vars.length };
        if (args.id) {
          const r = await store.update(args.id, { title, body, meta });
          return { id: r.id, title: r.title };
        }
        const r = await store.create({ kind: "environment", title, body, meta });
        return { id: r.id, title: r.title };
      }

      case "remove": {
        await store.remove(args.id);
        return { deleted: args.id };
      }

      /**
       * Move what this machine saved before it had a database into the
       * workspace.
       *
       * A copy, then a delete — in that order, one row at a time. The reverse
       * order is faster and loses the row if the insert fails, which for the
       * only copy of somebody's saved request is not a trade worth making.
       * Nothing is deleted locally until its replacement has come back with an
       * id.
       */
      case "import": {
        if (store.kind !== "postgres") {
          throw new Error("There is no database to import into — these requests are already the only copy.");
        }
        const [locFolders, locRequests, locEnvs] = await Promise.all([
          local.list("collection", 500), local.list("request", 500), local.list("environment", 500),
        ]);
        const existing = await store.list("collection");
        const byTitle = new Map(existing.map((f) => [f.title, f.id]));
        /* Fold onto a collection of the same name rather than making a second
           "Billing" beside the one already there. */
        const folderMap = new Map();
        async function folderNamed(title) {
          const name = String(title || "").trim();
          if (!name) return null;
          if (byTitle.has(name)) return byTitle.get(name);
          const made = await store.create({ kind: "collection", title: name, body: {}, meta: { parent: null } });
          byTitle.set(name, made.id);
          return made.id;
        }
        for (const f of locFolders) folderMap.set(f.id, await folderNamed(f.title));

        let imported = 0;
        for (const r of locRequests) {
          const full = await local.read(r.id);
          const m = full.meta || {};
          /* The third case is the one that matters and the one that was
             missing: a request carried out of the old flat table has a
             collection NAME and no row anywhere, because the old shape had no
             collection rows to migrate. Left unhandled it arrives loose, and
             the grouping somebody set up is quietly lost in the move. */
          const folder = folderMap.get(m.folder) || await folderNamed(m.folderName) || null;
          const body = RequestBody.parse(full.body || {});
          await store.create({
            kind: "request", title: full.title, body,
            meta: { method: body.method, url: body.url, folder },
          });
          await local.remove(r.id);
          imported++;
        }
        for (const e of locEnvs) {
          const full = await local.read(e.id);
          const body = EnvBody.parse(full.body || {});
          await store.create({
            kind: "environment", title: full.title, body, meta: { count: body.vars.length },
          });
          await local.remove(e.id);
        }
        for (const f of locFolders) await local.remove(f.id);
        return { imported, folders: locFolders.length, envs: locEnvs.length };
      }

      /**
       * What would actually go on the wire, with the environment applied.
       *
       * Read-only and used by the URL bar's preview: seeing `{{base_url}}/users`
       * become `https://staging.example.com/users` BEFORE pressing Send is the
       * cheapest way to notice the wrong environment is selected.
       */
      case "preview": {
        const envDoc = args.envId ? await store.read(args.envId) : null;
        const vars = varsOf(envDoc);
        const { request, missing } = resolveRequest(RequestBody.parse(args.request || args), vars);
        let url = "";
        try { url = buildUrl(request).toString(); } catch (e) { url = e.message; }
        const secrets = secretValues(vars);
        return {
          url: maskWith(secrets)(url),
          missing,
          env: envDoc ? envDoc.title : null,
        };
      }

      case "codegen": {
        const envDoc = args.envId ? await store.read(args.envId) : null;
        const vars = varsOf(envDoc);
        const { request, missing } = resolveRequest(RequestBody.parse(args.request || args), vars);
        if (missing.length) {
          throw new Error("These variables are not in the selected environment: " + missing.join(", "));
        }
        /* Masked unless asked. A generated curl line is made to be pasted
           somewhere else, and somewhere else is usually a chat window. */
        const mask = args.reveal ? ((s) => s) : maskWith(secretValues(vars));
        return {
          curl: toCurl(request, mask),
          fetch: toFetch(request, mask),
          masked: !args.reveal && secretValues(vars).length > 0,
        };
      }

      case "compose": {
        const envDoc = args.envId ? await store.read(args.envId) : null;
        const folders = (await store.list("collection")).map((f) => f.title);
        const prompt = String(args.prompt || "").trim();
        if (!prompt) throw new Error("Say what the request should do.");
        return {
          prompt: composePrompt(prompt, envDoc, folders),
          env: envDoc ? envDoc.title : null,
          /* Named so the browser can say it out loud before anything is sent to
             a model that may not be on this machine. */
          shares: envDoc
            ? ((envDoc.body || {}).vars || []).filter((v) => v.k && v.on !== false)
                .map((v) => ({ k: v.k, secret: !!v.secret }))
            : [],
        };
      }

      /**
       * Parse a model's reply into a draft.
       *
       * Note what this does NOT do: it does not save, and it does not send. It
       * is declared read-only for that reason as much as for the journal.
       */
      case "adopt":
        return adopt(args.text);

      /* Send is not read-only: it leaves the machine and may change something
         at the other end. It belongs in the journal. */
      case "send": {
        /* The one gate that makes "never auto-sends" a property rather than a
           promise.

           `os_invoke` is a real tool in this harness and it reaches every
           command of every installed app. So the model we ask to COMPOSE a
           request can also reach `api.send` — and a model that has just been
           handed a fully-formed request object is exactly the model most
           likely to try finishing the job. Prompt wording does not prevent
           that; a check here does.
           `actor` is stamped by the OS from the call path — os_invoke sets
           "agent", the desktop's own POST sets none — so it cannot be spoofed
           through the argument body. */
        if (caller && caller.actor === "agent") {
          throw new Error(
            "API Studio does not send on an agent's behalf. Compose the request and it will " +
            "appear in the window for a person to review and send.",
          );
        }
        const envDoc = args.envId ? await store.read(args.envId) : null;
        const vars = varsOf(envDoc);
        const parsed = RequestBody.parse(args.request || args);
        const { request, missing } = resolveRequest(parsed, vars);
        if (missing.length) {
          throw new Error(
            "Nothing was sent. " +
            (missing.length === 1 ? "The variable " : "The variables ") +
            missing.map((m) => "{{" + m + "}}").join(", ") +
            (envDoc ? ' is not defined in "' + envDoc.title + '".' : " needs an environment; none is selected."),
          );
        }

        let res = null;
        let failure = null;
        try {
          res = await send(request);
        } catch (e) {
          failure = e.message;
        }

        const checks = res ? runChecks(parsed.assertions, res) : [];
        const failed = checks.filter((c) => !c.ok).length;

        let u = null;
        try { u = buildUrl(request); } catch { /* already reported */ }
        /* Masked before it reaches the journal. An API key passed as a query
           parameter is common enough that an unmasked target would put one in
           a permanent, widely-read log. */
        const mask = maskWith(secretValues(vars));
        const where = mask(u ? u.origin + u.pathname : request.url);
        os.observe({
          appId: "api", verb: "run",
          target: where,
          summary: request.method + " " + where + " → " +
            (res ? res.status + " in " + res.ms + "ms" : "failed") +
            (checks.length ? " · " + (checks.length - failed) + "/" + checks.length + " checks passed" : ""),
          actor: "human",
        });

        /* Recorded whether it succeeded or not. A history that only keeps the
           calls that worked is no use on the afternoon you need it. */
        await recordHistory(store, {
          symbolic: parsed,
          shownUrl: mask(u ? u.toString() : request.url),
          res, err: failure, checks, envTitle: envDoc ? envDoc.title : null,
        }).catch((e) => console.error("[app-api] history not written: " + e.message));

        if (failure) throw new Error(failure);
        return { ...res, checks, failed };
      }

      default:
        throw new Error('api: unknown command "' + command + '"');
    }
  }

  os.registerApp({
    id: "api",
    name: "API Studio",
    publisher: "Magna",
    version: "0.2.0",
    pkg: "@magna/app-api",
    icon: "i-api",
    tile: "g-api",
    window: { w: 1180, h: 720, minW: 640, minH: 440, multi: false },
    placement: { dock: true, desktop: true, order: 70 },
    aliases: ["api", "rest", "http", "postman", "studio"],
    /* Declared honestly: this app exists to make network requests, and it now
       reads and writes workspace data. The Connections screen reads this
       manifest, so understating it there would understate the machine's egress
       surface and its data surface both. */
    permissions: { grant: ["api:read", "api:write", "net:egress"], deny: ["fs:write"] },
    contributes: {
      tools: [],
      commands: [
        "list", "read", "history", "save", "folder", "env", "remove", "import",
        "preview", "codegen", "compose", "adopt", "send",
      ],
      /* Declared or polling floods the journal. `compose` and `adopt` are here
         because neither writes anything and neither can send — they build a
         prompt and parse a reply. */
      readOnly: ["list", "read", "history", "preview", "codegen", "compose", "adopt"],
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  console.log(
    "[app-api] layer 3 registered - real HTTP, " +
    (os.data ? "workspace storage" : "local storage") + ", compose never auto-sends",
  );
}

/** Replace every secret value with a mask, longest first so nesting is safe. */
function maskWith(secrets) {
  const list = (secrets || []).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!list.length) return (s) => s;
  return (s) => {
    let out = String(s == null ? "" : s);
    for (const v of list) out = out.split(v).join("••••••");
    return out;
  };
}

/** Name the transport failure instead of printing "fetch failed". */
function describeFetchError(e, u) {
  const cause = e.cause || {};
  const code = cause.code || e.code;
  if (e.name === "AbortError") return "The request timed out after 60s";
  if (code === "ENOTFOUND") return "No host found at " + u.hostname;
  if (code === "ECONNREFUSED") return "Connection refused by " + u.host;
  if (code === "ECONNRESET") return "The connection was reset by " + u.host;
  if (code === "CERT_HAS_EXPIRED") return "The TLS certificate for " + u.hostname + " has expired";
  if (code === "DEPTH_ZERO_SELF_SIGNED_CERT" || code === "SELF_SIGNED_CERT_IN_CHAIN") {
    return "The TLS certificate for " + u.hostname + " is self-signed";
  }
  if (code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE") return "The TLS certificate for " + u.hostname + " could not be verified";
  return (cause.message || e.message || "The request failed") + " (" + u.host + ")";
}
