import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { z } from "zod";

/**
 * Docs — a layer-3 app plugin.
 *
 * This package is the smallest complete example of the contract, and it is
 * deliberately small: an app is a manifest, a command handler, a browser half,
 * and some tools. It reaches the OS and nothing else — no `ctx.webServer`, no
 * `ctx.sessions`, no other app's state. If it wanted any of those it would not
 * be an app, it would be a second OS.
 *
 * The document store lives on the host rather than in the browser on purpose.
 * The agent writing a document through `docs_create` and a person typing into
 * the window are then editing the same thing, which is the point of putting the
 * desktop underneath the harness rather than beside it.
 *
 * ── Where documents live now ────────────────────────────────────────────────
 * `os.data`, which is Postgres, per workspace, reached as the signed-in user so
 * row-level security decides what comes back. The storage domain that used to
 * hold them is still here and still works — a deployment with no database must
 * still open a usable Docs window — but it is the FALLBACK, not the store. The
 * old file had no user in it and no workspace, so two people on one deployment
 * shared one file and the same person on a second laptop had none of their
 * work. That is not a store for something a person owns.
 *
 * Every command below reads and writes the same shape it always did:
 * `{id, title, body, created, modified}` with `body` a plain Markdown string.
 * In Postgres that string lives at `body.text` inside the jsonb column. The
 * store changed; the contract did not, so `docs_*` keeps working unchanged and
 * so does every Workflow node wired to these commands.
 *
 * @module @magna/app-docs
 */

export const name = "magna-app-docs";

/**
 * `magnaOS` is the app's only dependency and the reason ordering never has to
 * be managed: Cordis holds this plugin until layer 2 publishes the service.
 * `tools` is separate because the tools are contributed to the harness, not to
 * the OS.
 */
export const inject = ["magnaOS", "tools", "storageDomain"];

const HERE = dirname(fileURLToPath(import.meta.url));

/** Which app owns these rows in `app.documents`. Not a foreign key anywhere —
    a document should outlive the plugin that made it. */
const APP_ID = "docs";

/** `kind` for everything this app writes. The body is portable Markdown text,
    not HTML and not a proprietary tree, so anything that can read a string can
    read a document — including the agent, through `docs_read`. */
const KIND = "markdown";

/* The stored shape of the LOCAL fallback. A schema on the domain means a
   malformed write fails at the boundary rather than surfacing later as an
   undefined title in the UI.

   `meta`, `deleted` and `imported` are optional additions rather than a schema
   version bump: an old row decodes without them, which is exactly what a
   fallback store needs when the feature that writes them may never run. */
const Document = z.object({
  id: z.string(),
  title: z.string().default("Untitled"),
  body: z.string().default(""),
  created: z.number(),
  modified: z.number(),
  meta: z.any().optional(),
  /* Soft delete here too, so Undo behaves the same in both stores. A person
     who deletes at 23:00 asks for it back at 09:00. */
  deleted: z.number().optional(),
  /* When this row was copied into Postgres, so the offer to import cannot
     import the same document twice. */
  imported: z.number().optional(),
});

/* Lowercase and underscores only — the domain-name regex is /^[a-z][a-z0-9_]*$/,
   so a hyphen or a raw uuid here would be rejected at open(). */
const SPEC = {
  name: "magna_docs",
  version: 1,
  tables: { documents: { valueSchema: Document } },
};

/** Seeded so a fresh desktop has something to look at. */
function seed() {
  const now = Date.now();
  return [
    {
      id: "doc-welcome",
      title: "Welcome",
      body:
        "This document lives in the harness, not in the browser.\n\n" +
        "Ask the agent to add a line to it and watch this window change - it is " +
        "the same store, reached through the same command bus.\n\n" +
        "## Markdown\n\n" +
        "The body is **Markdown text**, so it exports cleanly and the agent can " +
        "read it as-is.\n",
      created: now,
      modified: now,
    },
  ];
}

/* ---- counting -----------------------------------------------------------
   A token has to contain a letter or a digit to be a word, so `#`, `**` and a
   `-` bullet are punctuation rather than vocabulary — otherwise a heading and
   a bulleted list inflate the count of a document nobody wrote more of. The
   Unicode classes matter here: this desktop is used in Arabic and English, and
   \w would count neither correctly.

   Kept in step with counts() in client/app.js, which computes the same numbers
   live while you type. They must not drift: the sidebar shows this one and the
   status bar shows that one, side by side. */
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu;

function counts(text) {
  const t = String(text == null ? "" : text);
  return { words: (t.match(WORD) || []).length, chars: t.length };
}

/* ---- Markdown → HTML ----------------------------------------------------
   Small, line-based and dependency-free, because "no new runtime dependencies"
   is a real constraint and because export has to produce a file a person can
   open, not a perfect CommonMark implementation.

   It lives on the HOST rather than in the browser so there is exactly one
   renderer: the preview in the window asks for the same HTML the export
   writes, which means the preview cannot quietly disagree with the file you
   send someone. */
const FENCE = "```";

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Only http(s), mailto and same-document links survive.
 *
 * An exported file is opened by whoever it was sent to, and `javascript:` in a
 * link is a script that runs in their browser under their origin. The body is
 * the user's own text — but it is also whatever an agent wrote into it, and
 * those are not the same claim.
 */
function safeUrl(u) {
  const raw = String(u || "").trim();
  if (/^(https?:|mailto:|#|\/|\.{1,2}\/)/i.test(raw)) return esc(raw).replace(/"/g, "&quot;");
  return "#";
}

function inline(s) {
  let t = esc(s);
  /* Code spans are lifted out FIRST and put back LAST: what is inside one is
     literal and must not be read as emphasis on the way past. The sentinel is a
     NUL rather than something legible like [[0]] because it has to be a string
     the document itself cannot contain — and a document about markup is exactly
     the one that would contain the legible version. */
  const spans = [];
  t = t.replace(/`([^`]+)`/g, (m, c) => {
    spans.push("<code>" + c + "</code>");
    return "\u0000" + (spans.length - 1) + "\u0000";
  });
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, a, b) =>
    '<img alt="' + a.replace(/"/g, "&quot;") + '" src="' + safeUrl(b) + '">');
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, a, b) =>
    '<a href="' + safeUrl(b) + '" rel="noopener noreferrer">' + a + "</a>");
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  t = t.replace(/(^|[^\w])_([^_\n]+)_/g, "$1<em>$2</em>");
  t = t.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  return t.replace(/\u0000(\d+)\u0000/g, (m, i) => spans[Number(i)]);
}

/**
 * Render Markdown to an HTML fragment.
 *
 * One deliberate divergence from CommonMark: a single newline inside a
 * paragraph becomes `<br>` rather than a space. This is a writing app with a
 * plain textarea in it — people press Enter and mean it, and a note whose line
 * breaks silently vanish on export reads as a bug in the export.
 */
export function mdToHtml(src) {
  const lines = String(src == null ? "" : src).replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let para = [];
  let quote = [];
  let list = null;          /* {tag, items:[string]} */
  let code = null;          /* {lang, lines:[string]} */

  const flushPara = () => {
    if (!para.length) return;
    out.push("<p>" + para.map(inline).join("<br>") + "</p>");
    para = [];
  };
  const flushQuote = () => {
    if (!quote.length) return;
    out.push("<blockquote>" + quote.map(inline).join("<br>") + "</blockquote>");
    quote = [];
  };
  const flushList = () => {
    if (!list) return;
    out.push("<" + list.tag + ">" + list.items.map((i) => "<li>" + inline(i) + "</li>").join("") +
             "</" + list.tag + ">");
    list = null;
  };
  const flushAll = () => { flushPara(); flushQuote(); flushList(); };

  for (const line of lines) {
    if (code) {
      if (line.trim().startsWith(FENCE)) {
        out.push('<pre><code class="lang-' + esc(code.lang) + '">' +
                 code.lines.map(esc).join("\n") + "</code></pre>");
        code = null;
      } else code.lines.push(line);
      continue;
    }
    if (line.trim().startsWith(FENCE)) {
      flushAll();
      code = { lang: line.trim().slice(FENCE.length).trim().slice(0, 20), lines: [] };
      continue;
    }
    if (!line.trim()) { flushAll(); continue; }

    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      flushAll();
      out.push("<h" + h[1].length + ">" + inline(h[2].trim()) + "</h" + h[1].length + ">");
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flushAll(); out.push("<hr>"); continue; }

    const q = /^\s*>\s?(.*)$/.exec(line);
    if (q) { flushPara(); flushList(); quote.push(q[1]); continue; }

    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flushPara(); flushQuote();
      const tag = ul ? "ul" : "ol";
      if (!list || list.tag !== tag) { flushList(); list = { tag, items: [] }; }
      list.items.push((ul || ol)[1]);
      continue;
    }

    flushQuote(); flushList();
    para.push(line);
  }
  if (code) out.push("<pre><code>" + code.lines.map(esc).join("\n") + "</code></pre>");
  flushAll();
  return out.join("\n");
}

/**
 * A whole HTML file, self-contained.
 *
 * No stylesheet link and no font URL: an exported document is mailed, dropped
 * in a folder, opened offline. Anything it has to fetch is something it can
 * fail to render, and it would leak that it was opened at all.
 */
function htmlDocument(title, fragment) {
  return "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
    "<title>" + esc(title) + "</title>\n<style>\n" +
    ":root{color-scheme:light dark;--ink:#1b1d21;--dim:#5b6068;--line:#e2e4e8;--bg:#fff;--soft:#f5f6f8}\n" +
    "@media (prefers-color-scheme:dark){:root{--ink:#e8eaee;--dim:#9aa1ad;--line:#2a2e35;--bg:#15171a;--soft:#1d2024}}\n" +
    "*{box-sizing:border-box}\n" +
    "body{margin:0;padding:48px 22px 96px;background:var(--bg);color:var(--ink);\n" +
    "  font:16px/1.7 -apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif}\n" +
    "main{max-width:44rem;margin:0 auto}\n" +
    "h1,h2,h3,h4,h5,h6{line-height:1.25;margin:1.9em 0 .6em;font-weight:650}\n" +
    "h1{font-size:2em;margin-top:0}h2{font-size:1.45em}h3{font-size:1.2em}\n" +
    "p,ul,ol,blockquote,pre{margin:0 0 1.05em}\n" +
    "ul,ol{padding-left:1.35em}li{margin:.25em 0}\n" +
    "a{color:inherit;text-underline-offset:2px}\n" +
    "blockquote{border-left:3px solid var(--line);margin-left:0;padding:.1em 0 .1em 1em;color:var(--dim)}\n" +
    "code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em;\n" +
    "  background:var(--soft);padding:.15em .35em;border-radius:4px}\n" +
    "pre{background:var(--soft);padding:14px 16px;border-radius:9px;overflow-x:auto}\n" +
    "pre code{background:none;padding:0}\n" +
    "hr{border:0;border-top:1px solid var(--line);margin:2em 0}\n" +
    "img{max-width:100%}\n" +
    "footer{max-width:44rem;margin:3em auto 0;padding-top:1em;border-top:1px solid var(--line);\n" +
    "  color:var(--dim);font-size:.8em}\n" +
    "</style>\n</head>\n<body>\n<main>\n" + fragment +
    "\n</main>\n<footer>Exported from MagnaVERSE Docs</footer>\n</body>\n</html>\n";
}

/**
 * The Markdown file to write out.
 *
 * The title is a column in the database and not part of the text, so an export
 * that dropped it would lose the name of the thing. It is prepended as an H1 —
 * unless the body already opens with one, in which case adding a second would
 * be the export inventing a duplicate heading.
 */
function markdownFile(title, text) {
  const body = String(text == null ? "" : text);
  if (/^\s*#\s+\S/.test(body)) return body.endsWith("\n") ? body : body + "\n";
  return "# " + String(title || "Untitled") + "\n\n" + (body.endsWith("\n") ? body : body + "\n");
}

/** A filename that survives every filesystem, without becoming empty. */
function fileSlug(title) {
  const s = String(title || "Untitled").trim().toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return s || "document";
}

/** A window of text around the match, so a hit shows WHY it matched. */
function snippetAround(text, term) {
  const hay = String(text || "");
  const at = hay.toLowerCase().indexOf(String(term || "").toLowerCase());
  const from = at < 0 ? 0 : Math.max(0, at - 60);
  return hay.slice(from, from + (at < 0 ? 160 : 200)).replace(/\s+/g, " ").trim();
}

export async function apply(ctx) {
  const os = ctx.magnaOS;

  /* ---- the local fallback ------------------------------------------------
     Kept, in full, and deliberately. A developer who has not run
     scripts/db-up.sh must still open Docs and be able to write in it — an app
     that refuses to mount without a database is an app nobody can try. It is
     also the bridge: documents written here before the migration are still on
     disk, and `import_local` below moves them across rather than leaving them
     somewhere the user cannot see.

     The in-memory Map under it survives the case where even the domain fails,
     which is the difference between a Docs window that says why it forgets and
     a Docs window that does not open. */
  let domain = null;
  try { domain = await ctx.storageDomain.open(SPEC); }
  catch (e) { console.error("[app-docs] durable storage unavailable: " + e.message); }
  const table = domain ? domain.table("documents") : null;
  const mem = new Map();

  ctx.effect(() => () => { if (domain) domain.close().catch(() => {}); }, "app-docs: close storage domain");

  const rows = {
    values: () => (table ? [...table.entries()].map(([, d]) => d) : [...mem.values()]),
    /* NB: with a table this returns a decoded COPY, not the stored object.
       Mutating it changes nothing until you `set` it back — the Map it
       replaced returned the same reference, so in-place edits used to
       persist by accident. Every mutating path below ends in a `set`. */
    get:    (id) => (table ? table.get(id) : mem.get(id)),
    set:    (id, d) => (table ? table.put(id, d) : mem.set(id, d)),
  };

  let counter = 0;
  const nextId = () => "doc-" + (++counter) + "-" + Date.now().toString(36);

  /* Seeding is LAZY and only happens when the local store is the live one.
     Doing it at startup the way this used to would put a Welcome document in
     the old file on a Postgres deployment — where it would show up not as a
     greeting but as one stranded document the import banner asks about. */
  let seeded = false;
  function ensureSeeded() {
    if (seeded) return;
    seeded = true;
    if (rows.values().length) return;
    for (const d of seed()) rows.set(d.id, { ...d, meta: counts(d.body) });
  }

  const localDoc = (d) => ({
    id: d.id,
    title: d.title,
    body: d.body,
    meta: d.meta || counts(d.body),
    created: d.created,
    modified: d.modified,
  });

  const local = {
    kind: "local",
    async list() {
      ensureSeeded();
      return rows.values()
        .filter((d) => !d.deleted)
        .sort((a, b) => b.modified - a.modified)
        .map((d) => {
          const c = d.meta && typeof d.meta.words === "number" ? d.meta : counts(d.body);
          return { id: d.id, title: d.title, modified: d.modified, created: d.created,
                   words: c.words, chars: c.chars };
        });
    },
    async read(id) {
      ensureSeeded();
      const d = rows.get(id);
      if (!d || d.deleted) throw new Error('docs: no document "' + id + '"');
      return localDoc(d);
    },
    async create({ title, text, meta }) {
      ensureSeeded();
      const now = Date.now();
      const d = {
        id: nextId(),
        title: String(title || "Untitled").slice(0, 300),
        body: String(text || ""),
        meta: { ...(meta || {}), ...counts(text) },
        created: now,
        modified: now,
      };
      await rows.set(d.id, d);
      return localDoc(d);
    },
    async update(id, patch) {
      ensureSeeded();
      const d = rows.get(id);
      if (!d || d.deleted) throw new Error('docs: no document "' + id + '"');
      if (typeof patch.title === "string") d.title = patch.title.slice(0, 300);
      if (typeof patch.text === "string") d.body = patch.text;
      if (patch.meta) d.meta = { ...(d.meta || {}), ...patch.meta };
      d.meta = { ...(d.meta || {}), ...counts(d.body) };
      d.modified = Date.now();
      await rows.set(d.id, d);
      return localDoc(d);
    },
    async remove(id) {
      ensureSeeded();
      const d = rows.get(id);
      if (!d || d.deleted) throw new Error('docs: no document "' + id + '"');
      d.deleted = Date.now();
      await rows.set(d.id, d);
      return { deleted: id };
    },
    async restore(id) {
      const d = rows.get(id);
      if (!d) throw new Error('docs: no document "' + id + '"');
      delete d.deleted;
      d.modified = Date.now();
      await rows.set(d.id, d);
      return { restored: id };
    },
    /* Substring, case-insensitive, over title and body — the whole corpus is
       in this process, so there is nothing cleverer to be gained. */
    async search(q) {
      ensureSeeded();
      const term = q.toLowerCase();
      const hits = [];
      for (const d of rows.values()) {
        if (d.deleted) continue;
        const hay = d.title + "\n" + d.body;
        if (hay.toLowerCase().indexOf(term) < 0) continue;
        hits.push({ id: d.id, title: d.title, snippet: snippetAround(hay, term) });
      }
      return hits.slice(0, 20);
    },
  };

  /* ---- the Postgres store ------------------------------------------------
     `os.data` is read at call time, never captured at apply(): the OS attaches
     it while its own plugin is still applying, and an app that snapshots it
     during load can end up holding the null that was there a moment earlier.

     `body` is jsonb, and this app puts exactly one key in it: `text`, holding
     portable Markdown. Not HTML, not a node tree. Anything that can read a
     string can read a document — which is why `docs_read` still returns the
     same flat `body` string it always did. */
  const bodyText = (b) => (typeof b === "string" ? b : String((b && b.text) || ""));
  const ms = (iso) => Date.parse(iso) || Date.now();

  function fromRow(row) {
    const text = bodyText(row.body);
    return {
      id: row.id,
      title: row.title || "Untitled",
      body: text,
      meta: { ...(row.meta || {}), ...counts(text) },
      created: ms(row.created_at),
      modified: ms(row.updated_at),
    };
  }

  /** How many documents we read to answer a search the index could not.
      Bounded on purpose: a scan is a fallback, not a query plan. */
  const SCAN_LIMIT = 20;
  /** How many hits get a snippet. Each one costs a read of that document. */
  const SNIPPET_LIMIT = 8;

  function postgres(who) {
    const data = os.data;
    return {
      kind: "postgres",
      async list() {
        const r = await data.list(who, APP_ID, {});
        return (r.documents || []).map((row) => ({
          id: row.id,
          title: row.title || "Untitled",
          modified: ms(row.updated_at),
          created: ms(row.created_at),
          words: row.meta && Number.isFinite(row.meta.words) ? row.meta.words : undefined,
          chars: row.meta && Number.isFinite(row.meta.chars) ? row.meta.chars : undefined,
        }));
      },
      async read(id) { return fromRow(await data.read(who, id)); },
      async create({ title, text, meta }) {
        const body = String(text || "");
        return fromRow(await data.create(who, APP_ID, {
          title: String(title || "Untitled"),
          kind: KIND,
          body: { text: body },
          meta: { ...(meta || {}), ...counts(body) },
        }));
      },
      async update(id, patch) {
        const next = {};
        if (typeof patch.title === "string") next.title = patch.title;
        if (typeof patch.text === "string") {
          next.body = { text: patch.text };
          next.meta = { ...(patch.meta || {}), ...counts(patch.text) };
        } else if (patch.meta) next.meta = patch.meta;
        const row = await data.update(who, id, next);
        /* PATCH against a row RLS will not show returns an empty list rather
           than an error, which would otherwise read as a silent success. */
        if (!row) throw new Error('docs: no document "' + id + '", or it is not yours');
        return fromRow(row);
      },
      async remove(id) { return data.remove(who, id); },
      async restore(id) { return data.restore(who, id); },
      async search(term) {
        /* The index first: `websearch_to_tsquery` understands quoted phrases
           and -exclusions, which is what people type without being told they
           can. It matches whole words only, though, and the store this
           replaced matched substrings — so a search for "invoic" that used to
           work would now come back empty. The bounded scan below is what keeps
           that promise, and it only runs on a miss. */
        let hits = [];
        try {
          const r = await data.search(who, APP_ID, term, 20);
          hits = r.hits || [];
        } catch (e) {
          console.error("[app-docs] full-text search unavailable: " + e.message);
        }
        if (hits.length) {
          /* The index says WHICH documents matched but not where, and a hit
             with no snippet tells the model only that something matched. The
             first few are read to find out; the rest keep their titles. */
          const head = hits.slice(0, SNIPPET_LIMIT);
          const full = await Promise.all(head.map((h) =>
            this.read(h.id).catch(() => null)));
          return hits.map((h, i) => {
            const d = i < head.length ? full[i] : null;
            return {
              id: h.id,
              title: h.title || "Untitled",
              snippet: d ? snippetAround(d.title + "\n" + d.body, term) : "",
            };
          });
        }
        const recent = (await this.list()).slice(0, SCAN_LIMIT);
        const full = await Promise.all(recent.map((d) => this.read(d.id).catch(() => null)));
        const lower = term.toLowerCase();
        const out = [];
        for (const d of full) {
          if (!d) continue;
          const hay = d.title + "\n" + d.body;
          if (hay.toLowerCase().indexOf(lower) < 0) continue;
          out.push({ id: d.id, title: d.title, snippet: snippetAround(hay, term) });
        }
        return out;
      },
    };
  }

  /* ---- who the agent is acting for ---------------------------------------
     An app handler is handed its caller by `os.invoke`, and the browser half
     always has one: the desktop route derives it from the session cookie and
     refreshes the token first. The agent tools do not. A tool call arrives
     from the harness, which has no cookie, no workspace and no identity of its
     own, so `caller` is null there and will stay null until it has one.

     Refusing to write would be the wrong answer, and so would writing
     somewhere else: `docs_create` filing into a local file while the window
     reads Postgres would end with the agent and the person editing two
     different corpora that look like one app. That single property — same
     store, same document, both directions — is the reason this app exists.

     So the last caller seen on the command bus is remembered and lent to the
     agent. It is the person at the desktop, which is who the agent is working
     for. The window polls `list` every couple of seconds, so the token is
     usually seconds old. Nothing at all is remembered until somebody signs in,
     and an agent that runs before that is told to sign in rather than quietly
     handed a second store.

     Two things are worth saying plainly. This assumes ONE desk: on a
     deployment where two people are signed in, an agent tool acts for whoever
     touched the desktop last. And the borrowed token is never widened — it is
     the same JWT PostgREST would have received from that person's own click,
     so row-level security still decides everything. Both go away the day the
     harness carries an identity into a tool call. */
  const DESK_TTL = 55 * 60 * 1000;
  let desk = null;

  const usable = (c) => Boolean(c && c.jwt && c.workspaceId);

  function remember(caller) {
    if (usable(caller)) desk = { caller, at: Date.now() };
  }

  function callerFor(caller) {
    if (usable(caller)) return caller;
    if (desk && Date.now() - desk.at < DESK_TTL) return desk.caller;
    return null;
  }

  /** Which store this call goes to. The DEPLOYMENT decides, never the call —
      a per-call decision is how documents end up split across two stores. */
  function storeFor(caller) {
    if (!os.data) return local;
    const who = callerFor(caller);
    if (!who) {
      throw new Error(
        "docs: nobody is signed in to this desktop yet. Open MagnaVERSE, sign in, " +
        "and the documents in your workspace become reachable.");
    }
    return postgres(who);
  }

  /** Documents still sitting in the old local file, waiting to be brought
      across. Zero on a fresh install, which is why the offer is silent then. */
  function strandedLocal() {
    return rows.values().filter((d) => !d.deleted && !d.imported).length;
  }

  /* ---- the command bus ---------------------------------------------------
     One handler for every way the app can be driven. The browser reaches it
     through POST /desktop/__os/invoke and the model through the os_invoke
     tool, so there is exactly one implementation of each command and no
     possibility of the two paths diverging. */
  async function invoke(command, args, caller) {
    remember(caller);

    /* Answered before a store is chosen, because their whole job is to
       describe the situation — including the situation where there is no
       usable store yet, which must not be an exception. */
    if (command === "status") {
      const on = Boolean(os.data);
      const who = on ? callerFor(caller) : null;
      let count = null;
      if (!on) count = (await local.list()).length;
      else if (who) { try { count = (await postgres(who).list()).length; } catch { count = null; } }
      return {
        store: on ? "postgres" : "local",
        signedIn: Boolean(who) || !on,
        workspaceId: who ? who.workspaceId : null,
        count,
        stranded: on ? strandedLocal() : 0,
        note: on
          ? (who
            ? "Documents live in Postgres, in the workspace you are signed in to. The same " +
              "documents open on any machine you sign in from, and everyone in the workspace " +
              "sees them."
            : "This deployment stores documents in Postgres, but nobody is signed in yet.")
          : "No database is configured, so documents are kept in a file on this machine and " +
            "stay on it. Run scripts/db-up.sh and restart to move them into your workspace.",
      };
    }

    /* Export can be handed the text directly — that is how the live preview
       renders what is on screen rather than what was last saved. No store is
       touched in that case, so it must not require one. */
    if (command === "export" && !args.id) {
      return exported(String(args.title || "Untitled"), String(args.text || ""), args.format);
    }

    const store = storeFor(caller);

    switch (command) {
      case "list": {
        const docs = await store.list();
        /* `{docs:[{id,title,modified}]}` exactly as before — docs_list's output
           schema forbids extra keys at the top level, and the Workflow palette
           reads `list` to fill its document picker. The per-item word counts
           are additive; that schema allows extra properties. */
        return { docs };
      }

      case "read": {
        const d = await store.read(args.id);
        return { id: d.id, title: d.title, body: d.body,
                 created: d.created, modified: d.modified,
                 words: d.meta.words, chars: d.meta.chars };
      }

      case "create": {
        const d = await store.create({
          title: String(args.title || "Untitled").slice(0, 300),
          text: args.body || "",
        });
        return { id: d.id, title: d.title };
      }

      /**
       * Save into a document — existing or new, in one call.
       *
       * `create` and `append` each answer half the question, and a caller
       * generating UI (the Workflow palette) had to make the user choose the
       * verb before knowing whether the document exists. This takes a target
       * and decides: empty target means create, otherwise replace or append.
       *
       * That collapse is the whole point — "save the model's answer into a
       * document" is one intent, and it should be one node.
       */
      case "save": {
        const body = args.body == null ? "" : String(args.body);
        const target = String(args.target || "").trim();

        if (!target) {
          /* Title falls back to the first line of the content rather than
             "Untitled": a workflow that writes ten documents should not produce
             ten identically-named ones. */
          const firstLine = body.split("\n").map((l) => l.trim()).filter(Boolean)[0] || "";
          const title = (String(args.title || "").trim() || firstLine.replace(/^#+\s*/, "").slice(0, 60) ||
                         "Untitled").slice(0, 300);
          const d = await store.create({ title, text: body });
          return { id: d.id, title: d.title, created: true, length: body.length };
        }

        /* "It may have been deleted" is the useful half of this message for a
           workflow that saved into a document last week. It is only added to a
           not-found, though — swallowing every failure into it would report an
           expired session as a missing document. */
        const d = await store.read(target).catch((e) => {
          if (/no document|does not exist/i.test(e.message)) {
            throw new Error('docs: no document "' + target + '" — it may have been deleted');
          }
          throw e;
        });
        const text = args.mode === "append" ? joined(d.body, body) : body;
        const patch = { text };
        if (String(args.title || "").trim()) patch.title = String(args.title).trim().slice(0, 300);
        const saved = await store.update(d.id, patch);
        return { id: saved.id, title: saved.title, created: false, length: saved.body.length };
      }

      case "append": {
        const d = await store.read(args.id);
        const saved = await store.update(d.id, { text: joined(d.body, args.text || "") });
        return { id: saved.id, length: saved.body.length };
      }

      case "write": {
        const patch = {};
        if (typeof args.body === "string") patch.text = args.body;
        if (typeof args.title === "string") patch.title = args.title.slice(0, 300);
        /* A write with nothing in it is a read. Passing an empty patch down
           would reach PostgREST as a PATCH with no columns, which comes back
           empty and is indistinguishable from "that row is not yours". */
        if (!Object.keys(patch).length) {
          const d = await store.read(args.id);
          return { id: d.id, length: d.body.length };
        }
        const saved = await store.update(args.id, patch);
        return { id: saved.id, length: saved.body.length };
      }

      /** Rename is its own command rather than a `write` with no body: the
          Workflow palette and the agent should not have to send a document's
          entire text to change its name, and a write that omits the body is
          indistinguishable from a write that means to empty it. */
      case "rename": {
        const title = String(args.title || "").trim();
        if (!title) throw new Error("docs: a document needs a title");
        const saved = await store.update(args.id, { title: title.slice(0, 300) });
        return { id: saved.id, title: saved.title };
      }

      case "duplicate": {
        const d = await store.read(args.id);
        const made = await store.create({
          title: (String(args.title || "").trim() || d.title + " copy").slice(0, 300),
          text: d.body,
          meta: d.meta,
        });
        return { id: made.id, title: made.title, from: d.id };
      }

      case "search": {
        const term = String(args.q || "").trim();
        if (!term) return { hits: [] };
        return { hits: (await store.search(term)).slice(0, 20) };
      }

      /** Soft delete, both stores. The window pairs it with an Undo, and an
          Undo that cannot actually restore is a lie told to somebody who is
          about to find out. The title comes back so the caller can name what
          it just removed without having to have known beforehand. */
      case "delete": {
        const d = await store.read(args.id);
        await store.remove(d.id);
        return { deleted: d.id, title: d.title };
      }

      case "restore": {
        await store.restore(args.id);
        /* Read back rather than trusting the write: restoring something RLS
           will not return is a no-op that should not report success. */
        const d = await store.read(args.id);
        return { restored: d.id, title: d.title };
      }

      case "export": {
        const d = await store.read(args.id);
        return exported(d.title, d.body, args.format);
      }

      /** Bring the pre-Postgres documents across, once.
          Each one is marked as it lands, so pressing the button twice does not
          produce two copies of everything — which is the failure mode of every
          import that treats "did I already do this" as the user's problem. */
      case "import_local": {
        if (!os.data) throw new Error("docs: there is no database to import into");
        const pending = rows.values().filter((d) => !d.deleted && !d.imported);
        let imported = 0;
        for (const d of pending) {
          await store.create({ title: d.title, text: d.body, meta: { importedFrom: "storage-domain" } });
          d.imported = Date.now();
          await rows.set(d.id, d);
          imported++;
        }
        return { imported, remaining: strandedLocal() };
      }

      /**
       * AI context: the current state of the Docs app, so the AI panel can
       * send it along with the user's message to the agent session.
       */
      case "ai_context": {
        const who = callerFor(caller);
        const allDocs = await store.list();
        const currentDoc = args.id ? await store.read(args.id).catch(() => null) : null;
        return {
          app: "docs",
          documentCount: allDocs.length,
          documents: allDocs.slice(0, 20).map((d) => ({ id: d.id, title: d.title })),
          currentDocument: currentDoc ? {
            id: currentDoc.id,
            title: currentDoc.title,
            body: currentDoc.body,
            words: currentDoc.meta && currentDoc.meta.words,
          } : null,
          capabilities: [
            "Create new documents (docs_create)",
            "Read documents (docs_read)",
            "Append text to documents (docs_append)",
            "List all documents (docs_list)",
            "Search documents (docs_search)",
            "Save/overwrite document content via os_invoke",
          ],
        };
      }

      default:
        throw new Error('docs: unknown command "' + command + '"');
    }
  }

  /** Append without gluing two lines together, and without adding a blank
      line to a document that already ends in one. */
  function joined(existing, addition) {
    const base = String(existing || "");
    if (!base) return String(addition || "");
    return base + (base.endsWith("\n") ? "" : "\n") + String(addition || "");
  }

  function exported(title, text, format) {
    const html = String(format || "").toLowerCase() === "html";
    return {
      name: fileSlug(title) + (html ? ".html" : ".md"),
      mime: html ? "text/html" : "text/markdown",
      format: html ? "html" : "md",
      title,
      content: html ? htmlDocument(title, mdToHtml(text)) : markdownFile(title, text),
    };
  }

  /* ---- registration ------------------------------------------------------
     One call. The disposer it returns is bound to this plugin's fiber, so
     `dsh plugin remove @magna/app-docs` takes the dock entry, the desktop
     icon, the asset route and the command handler with it. */
  const dispose = os.registerApp({
    id: APP_ID,
    name: "Docs",
    publisher: "Magna",
    version: "0.2.0",
    pkg: "@magna/app-docs",
    icon: "i-docs",
    tile: "g-docs",
    window: { w: 900, h: 640, minW: 460, minH: 360, multi: false },
    placement: { dock: true, desktop: true, order: 20 },
    aliases: ["docs", "document", "documents", "write", "notes", "markdown"],
    permissions: { grant: ["docs:read", "docs:write"], deny: ["fs:write", "net:egress"] },
    contributes: {
      tools: ["docs_list", "docs_search", "docs_create", "docs_read", "docs_append"],
      commands: ["list", "read", "search", "save", "create", "append", "write",
                 "rename", "duplicate", "delete", "restore", "export", "status", "import_local",
                 "ai_context"],
      /* Commands that only read. Polling these must not enter the journal —
         the window asks for `list` every two seconds and `status` on every
         mount, and a brain trained on that learns that the user polls. */
      readOnly: ["list", "read", "search", "export", "status", "ai_context"],
      /* How these commands look as a form, so callers that generate UI — the
         Workflow palette today — can offer real fields instead of asking for a
         hand-written JSON blob. `pick` resolves its options by calling the
         command named in `from`, so the list is always the documents that
         exist right now rather than a snapshot. */
      commandParams: {
        save: [
          { k: "target", l: "Document", t: "pick", d: "",
            from: { command: "list", list: "docs", value: "id", label: "title",
                    empty: "+  New document" },
            hint: "Pick one, or leave it on New document to create one." },
          { k: "title", l: "Title", t: "text", d: "",
            hint: "For a new document. Blank uses the first line of the content." },
          { k: "body", l: "Content (Markdown)", t: "area", d: "{{main}}",
            hint: "{{main}} is whatever the previous node produced." },
          { k: "mode", l: "If it already exists", t: "sel", o: ["replace", "append"], d: "replace" },
        ],
        create: [
          { k: "title", l: "Title", t: "text", d: "", req: true },
          /* Defaults to the incoming value: the overwhelmingly common wiring is
             something upstream producing text that belongs in a new document. */
          { k: "body", l: "Body (Markdown)", t: "area", d: "{{main}}",
            hint: "{{main}} is whatever the previous node produced." },
        ],
        append: [
          { k: "id", l: "Document", t: "pick", d: "",
            from: { command: "list", list: "docs", value: "id", label: "title" },
            hint: "An existing document. Use Create for a new one." },
          { k: "text", l: "Text to append", t: "area", d: "{{main}}" },
        ],
        write: [
          { k: "id", l: "Document", t: "pick", d: "",
            from: { command: "list", list: "docs", value: "id", label: "title" } },
          { k: "title", l: "New title", t: "text", d: "", hint: "Leave blank to keep it." },
          { k: "body", l: "Body (replaces everything)", t: "area", d: "{{main}}" },
        ],
        read: [
          { k: "id", l: "Document", t: "pick", d: "",
            from: { command: "list", list: "docs", value: "id", label: "title" } },
        ],
        search: [{ k: "q", l: "Keyword", t: "text", d: "", req: true }],
        rename: [
          { k: "id", l: "Document", t: "pick", d: "",
            from: { command: "list", list: "docs", value: "id", label: "title" } },
          { k: "title", l: "New title", t: "text", d: "", req: true },
        ],
        duplicate: [
          { k: "id", l: "Document", t: "pick", d: "",
            from: { command: "list", list: "docs", value: "id", label: "title" } },
          { k: "title", l: "Title for the copy", t: "text", d: "",
            hint: 'Blank uses "<name> copy".' },
        ],
        export: [
          { k: "id", l: "Document", t: "pick", d: "",
            from: { command: "list", list: "docs", value: "id", label: "title" } },
          { k: "format", l: "Format", t: "sel", o: ["md", "html"], d: "md" },
        ],
        delete: [
          { k: "id", l: "Document", t: "pick", d: "",
            from: { command: "list", list: "docs", value: "id", label: "title" } },
        ],
        restore: [{ k: "id", l: "Document id", t: "text", d: "", req: true }],
      },
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  /* The scoped handle stamps `appId` itself, so this app cannot log activity in
     another app's name even if it tried. */
  const scope = dispose.scope;

  /* ---- tools -------------------------------------------------------------
     Prefixed by owner. The harness tool registry is one flat namespace and
     duplicate registration throws, so `create` would collide with the first
     other app that wants it.

     The set is unchanged by the move to Postgres, on purpose: five tools is
     already five tool descriptions in every session's context, and the new
     commands (rename, duplicate, export, restore) are reachable through
     os_invoke by a model that wants them. A store migration is not a reason to
     spend more of the prompt. */

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "docs_list",
    description: "List the documents in the user's MagnaVERSE Docs app, newest first.",
    parameters: {},
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          docs: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: true,
              properties: { id: { type: "string" }, title: { type: "string" } },
            },
          },
        },
      },
      render: (_a, v) => [{
        type: "text",
        text: v.docs.length
          ? "Documents: " + v.docs.map((d) => d.title + " (" + d.id + ")").join("; ")
          : "There are no documents yet.",
      }],
    },
    execute: () => invoke("list", {}, null),
    presentCall: () => ({ card: "generic", title: "List documents", kind: "other" }),
  })), "app-docs: tool docs_list");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "docs_create",
    description:
      "Create a new document in the user's Docs app and return its id. The body is Markdown " +
      "text. The document appears in their Docs window immediately.",
    parameters: {
      title: { type: "string", required: true, description: "Document title." },
      body: { type: "string", description: "Initial contents, as Markdown. May be empty." },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: { id: { type: "string" }, title: { type: "string" } },
      },
      render: (_a, v) => [{ type: "text", text: 'Created "' + v.title + '" as ' + v.id + "." }],
    },
    async execute(args, exec) {
      const r = await invoke("create", args, null);
      scope.observe({ actor: "agent",
        verb: "create", target: r.id, summary: 'created "' + r.title + '"',
        sessionId: exec && exec.agent ? exec.agent.session.id : null, });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: 'Create "' + a.title + '"', kind: "other", rawInput: a }),
  })), "app-docs: tool docs_create");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "docs_read",
    description: "Read one document from the user's Docs app by id. Use docs_list to find ids.",
    parameters: { id: { type: "string", required: true, description: "The document id." } },
    output: {
      schema: {
        type: "object",
        additionalProperties: true,
        properties: { id: { type: "string" }, title: { type: "string" }, body: { type: "string" } },
      },
      render: (_a, v) => [{ type: "text", text: "# " + v.title + "\n\n" + v.body }],
    },
    async execute(args, exec) {
      const r = await invoke("read", args, null);
      scope.observe({ actor: "agent",
        verb: "read", target: r.id, summary: 'read "' + r.title + '"',
        sessionId: exec && exec.agent ? exec.agent.session.id : null, });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: "Read " + a.id, kind: "other", rawInput: a }),
  })), "app-docs: tool docs_read");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "docs_append",
    description: "Append Markdown text to the end of an existing document in the user's Docs app.",
    parameters: {
      id: { type: "string", required: true, description: "The document id." },
      text: { type: "string", required: true, description: "Text to append." },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: { id: { type: "string" }, length: { type: "number" } },
      },
      render: (_a, v) => [{ type: "text", text: "Appended. " + v.id + " is now " + v.length + " characters." }],
    },
    async execute(args, exec) {
      const r = await invoke("append", args, null);
      scope.observe({ actor: "agent",
        verb: "write", target: r.id, summary: "appended to " + r.id,
        sessionId: exec && exec.agent ? exec.agent.session.id : null, });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: "Append to " + a.id, kind: "other", rawInput: a }),
  })), "app-docs: tool docs_append");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "docs_search",
    description:
      "Search the user's documents by keyword and get back matching ids with a snippet showing " +
      "why each matched. Prefer this over listing everything when you are looking for something " +
      "specific — then docs_read the one you want. Search again with a different word if the " +
      "first query misses; that is cheaper and more accurate than reading every document.",
    parameters: { q: { type: "string", required: true, description: "Keyword or phrase." } },
    output: {
      schema: {
        type: "object", additionalProperties: false,
        properties: { hits: { type: "array", items: { type: "object", additionalProperties: true,
          properties: { id: { type: "string" }, title: { type: "string" }, snippet: { type: "string" } } } } },
      },
      render: (a, v) => [{ type: "text", text: v.hits.length
        ? v.hits.map((h) => h.title + " (" + h.id + "): …" + h.snippet + "…").join("\n")
        : 'Nothing matched "' + a.q + '".' }],
    },
    async execute(args, exec) {
      const r = await invoke("search", args, null);
      scope.observe({ actor: "agent", verb: "read", target: args.q, summary: 'searched documents for "' + args.q + '"',
                      sessionId: exec && exec.agent ? exec.agent.session.id : null });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: 'Search documents for "' + a.q + '"', kind: "other", rawInput: a }),
  })), "app-docs: tool docs_search");

  console.log("[app-docs] layer 3 registered - 14 commands, 5 tools, " +
              (os.data ? "documents in Postgres" : "documents in a local storage domain"));
}
