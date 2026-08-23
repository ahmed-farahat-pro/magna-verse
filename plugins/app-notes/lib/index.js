import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { z } from "zod";

/**
 * Notes — a layer-3 app plugin, on Postgres from the first line.
 *
 * ── Why this is not Docs ────────────────────────────────────────────────────
 * Docs is for a document: something you sit down to write, name, and come back
 * to. Notes is for capture: the thing you have to get out of your head in the
 * two seconds before the call starts. They look similar on a screenshot and
 * behave nothing alike — a capture app that asks for a title first has already
 * lost the note. So the fast path here is one field and one Enter, the title is
 * derived rather than demanded, and everything else (tags, pinning, Markdown)
 * is available afterwards, when there is time.
 *
 * The two apps share `app.documents` and differ by `app_id`, which is the point
 * of that table: same access questions, same policy, different meaning of body.
 *
 * ── Where a note lives ──────────────────────────────────────────────────────
 * `os.data` — Postgres, per workspace, as the signed-in user, with row-level
 * security deciding what comes back. Notes are the clearest case for it: losing
 * them when you open a different laptop is exactly the bug the storage domains
 * had, and a note is worth nothing if it is not where you left it.
 *
 * A deployment with no database still gets a working app; it falls back to a
 * storage domain and the window SAYS so, in words, in the corner. A capture app
 * that is quietly machine-local is a trap, and the honest label is the whole
 * difference between a limitation and a data-loss incident.
 *
 * @module @magna/app-notes
 */

export const name = "magna-app-notes";

/* `storageDomain` is injected for the no-database fallback only. Cordis holds
   this plugin until magnaOS publishes, which is why ordering never has to be
   managed here. */
export const inject = ["magnaOS", "tools", "storageDomain"];

const HERE = dirname(fileURLToPath(import.meta.url));

const APP_ID = "notes";

/* Every row this app writes carries kind='note', so a future Notes-adjacent
   thing (a daily journal, say) can live in the same app without the list
   query learning about it. */
const KIND = "note";

/* Capture, not authorship. Half a megabyte is already a long note and well
   under the 4 MB `os.data` refuses at; catching it here means the message
   names the note rather than the database. */
const MAX_MD = 512 * 1024;

/* A list row carries the first line so the sidebar can show what the note is
   about without the body coming with it. That is what `meta` is for. */
const PREVIEW_CHARS = 160;

const MAX_TAGS = 12;
const TAG_CHARS = 32;

/* Lowercase and underscores only — the storage-domain name regex is
   /^[a-z][a-z0-9_]*$/, so a hyphen here is rejected at open(). */
const Note = z.object({
  id: z.string(),
  title: z.string().default("Untitled"),
  md: z.string().default(""),
  tags: z.array(z.string()).default([]),
  pinned: z.boolean().default(false),
  created: z.number(),
  modified: z.number(),
});

const SPEC = {
  name: "magna_notes",
  version: 1,
  tables: { notes: { valueSchema: Note } },
};

/* ---- shaping ------------------------------------------------------------ */

/**
 * Normalise a tag list.
 *
 * Lowercased because "Work" and "work" are one tag to a person and two to a
 * database, and a tag rail that lists both is a rail nobody trusts. The leading
 * hash is stripped so a pasted "#idea" and a typed "idea" land on the same tag.
 */
function cleanTags(list) {
  if (!Array.isArray(list)) {
    /* Accept a comma- or space-separated string too: it is what the agent
       tends to send, and what a person types into one text field. */
    if (typeof list === "string") list = list.split(/[,\s]+/);
    else return [];
  }
  const out = [];
  for (const raw of list) {
    const t = String(raw == null ? "" : raw).trim().replace(/^#+/, "").toLowerCase().slice(0, TAG_CHARS);
    if (!t) continue;
    if (out.indexOf(t) < 0) out.push(t);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** The first line that has anything on it, stripped of Markdown furniture. */
function titleFrom(md) {
  const line = String(md || "").split("\n").map((l) => l.trim()).filter(Boolean)[0] || "";
  const bare = line.replace(/^#{1,6}\s+/, "").replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, "").replace(/^>\s*/, "").trim();
  return (bare || "Untitled").slice(0, 200);
}

/** One line of context for the sidebar: what comes AFTER the title line. */
function previewOf(md) {
  const lines = String(md || "").split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.slice(1).join(" ").replace(/\s+/g, " ").slice(0, PREVIEW_CHARS);
}

/**
 * A window of text around the first match, so a search hit shows WHY it
 * matched rather than only that it did. Docs learned this and it is the single
 * thing that lets the model decide which hit to open without opening all of
 * them.
 */
function snippetAround(text, q) {
  const hay = String(text || "");
  const at = hay.toLowerCase().indexOf(String(q || "").toLowerCase());
  if (at < 0) return hay.replace(/\s+/g, " ").slice(0, PREVIEW_CHARS);
  return hay.slice(Math.max(0, at - 60), at + 140).replace(/\s+/g, " ").trim();
}

function guardLength(md) {
  if (String(md || "").length > MAX_MD) {
    throw new Error("That note is longer than half a megabyte — it wants to be a document, not a note.");
  }
}

export async function apply(ctx) {
  const os = ctx.magnaOS;

  /* ---- the fallback store ------------------------------------------------
     Opened eagerly because a deployment WITHOUT a database uses it for every
     call, and finding out at the first keystroke that storage is unavailable
     is worse than finding out at boot. With a database this stays empty and
     costs one file handle. */
  let domain = null;
  try { domain = await ctx.storageDomain.open(SPEC); }
  catch (e) { console.error("[app-notes] durable local storage unavailable: " + e.message); }
  const table = domain ? domain.table("notes") : null;
  const mem = new Map();

  ctx.effect(() => () => { if (domain) domain.close().catch(() => {}); }, "app-notes: close storage domain");

  /**
   * The last signed-in desk this app was invoked from.
   *
   * Agent tools have no request behind them — `execute(args, exec)` gets a
   * session, and a dsh session carries no user or workspace, because the
   * harness has no idea one exists. So `notes_create` has nothing to become.
   * Every browser invoke DOES arrive with a caller derived from the session
   * cookie, and this remembers the most recent one so the model files notes
   * into the same workspace the person is looking at.
   *
   * Two things this deliberately is not. It is not authorisation: the JWT still
   * goes to PostgREST, which validates it against the database's own key, and
   * RLS still decides what comes back — a stale token fails as "sign in again"
   * rather than succeeding wrongly. And it is not a multi-user answer: with two
   * people signed into one deployment, an agent tool files into whichever desk
   * touched Notes last. That is a real limitation and the fix is a user on the
   * session, in the harness, not a cleverer guess here.
   */
  let desk = null;
  const usable = (c) => (c && c.jwt && c.workspaceId ? c : null);

  /* Only the local store needs this: Postgres mints its own uuids. */
  let counter = 0;

  /* ---- the two stores ----------------------------------------------------
     Same six methods, so `invoke` below never branches on where a note lives
     and the two paths cannot drift into behaving differently. */

  function rowToCard(row) {
    const meta = row.meta || {};
    return {
      id: row.id,
      title: row.title,
      tags: cleanTags(meta.tags),
      pinned: !!meta.pinned,
      preview: String(meta.preview || ""),
      created: row.created_at,
      updated: row.updated_at,
    };
  }

  function rowToNote(row) {
    /* Tolerate a body that is not our shape. Another writer — an import, an
       older version of this app — may have left a bare string there, and
       showing it is better than showing nothing and calling the row corrupt. */
    const body = row.body;
    const md = body && typeof body.md === "string" ? body.md
             : typeof body === "string" ? body : "";
    return Object.assign(rowToCard(row), { md });
  }

  function pgStore(caller) {
    const d = os.data;
    return {
      kind: "postgres",
      where: "Postgres — this workspace, on every machine you sign in from.",

      async list() {
        const { documents } = await d.list(caller, APP_ID, { kind: KIND });
        return documents.map(rowToCard);
      },

      async read(id) {
        return rowToNote(await d.read(caller, id));
      },

      async create(n) {
        guardLength(n.md);
        const made = await d.create(caller, APP_ID, {
          kind: KIND,
          title: n.title,
          body: { md: n.md },
          meta: { tags: n.tags, pinned: n.pinned, preview: previewOf(n.md) },
        });
        return rowToNote(made);
      },

      async update(id, patch) {
        /* Read first, then write the merged whole. `meta` is one jsonb column,
           so a PATCH carrying only `{pinned}` would drop the tags — the
           database has no idea the two are separate facts. */
        const cur = await this.read(id);
        const next = mergeNote(cur, patch);
        guardLength(next.md);
        const back = await d.update(caller, id, {
          title: next.title,
          body: { md: next.md },
          meta: { tags: next.tags, pinned: next.pinned, preview: previewOf(next.md) },
        });
        return back ? rowToNote(back) : next;
      },

      async remove(id) {
        await d.remove(caller, id);
        return { deleted: id };
      },

      async search(q, limit) {
        /* Postgres does the matching — `websearch_to_tsquery`, so quoted
           phrases and -exclusions work the way people type them. */
        const { hits } = await d.search(caller, APP_ID, q, limit);
        /* Then the bodies of the top few, in parallel, purely for snippets.
           `os.data.search` returns no body on purpose (a list must stay small),
           but a hit with no snippet makes the model open every result to find
           out which one it wanted — which costs far more than these reads. */
        const top = hits.slice(0, limit);
        const full = await Promise.all(top.map((h) => this.read(h.id).catch(() => null)));
        return full.filter(Boolean).map((n) => ({
          id: n.id, title: n.title, tags: n.tags, pinned: n.pinned,
          updated: n.updated, snippet: snippetAround(n.title + "\n" + n.md, q),
        }));
      },
    };
  }

  /* The no-database store. `table` when a storage domain opened, otherwise a
     Map — a profile that composes no storage backend should still open a
     usable window and say that it forgets, rather than failing to mount. */
  const localStore = {
    get kind() { return table ? "domain" : "memory"; },
    get where() {
      return table
        ? "A file on this machine — no database is configured, so these notes do not follow you."
        : "Memory only — nothing is saved. Restarting the harness discards these notes.";
    },

    _all() {
      return table ? [...table.entries()].map(([, n]) => n) : [...mem.values()];
    },
    _get(id) {
      return table ? table.get(id) : mem.get(id);
    },
    async _put(n) {
      if (table) await table.put(n.id, n);
      else mem.set(n.id, n);
      return n;
    },

    _card(n) {
      return {
        id: n.id, title: n.title, tags: n.tags, pinned: n.pinned,
        preview: previewOf(n.md),
        created: new Date(n.created).toISOString(),
        updated: new Date(n.modified).toISOString(),
      };
    },
    _note(n) {
      return Object.assign(this._card(n), { md: n.md });
    },

    async list() {
      return this._all().map((n) => this._card(n));
    },

    async read(id) {
      const n = this._get(id);
      if (!n) throw new Error("That note does not exist.");
      return this._note(n);
    },

    async create(n) {
      guardLength(n.md);
      const now = Date.now();
      /* Time plus a counter: two notes captured in the same millisecond — which
         is what a paste-and-Enter burst produces — must not share an id. */
      const id = "note-" + now.toString(36) + "-" + (++counter).toString(36);
      const row = { id, title: n.title, md: n.md, tags: n.tags, pinned: n.pinned, created: now, modified: now };
      await this._put(row);
      return this._note(row);
    },

    async update(id, patch) {
      /* NB: with a table this is a decoded COPY, not the stored object, so
         mutating it changes nothing until it is put back. Docs learned this
         the expensive way when in-place edits stopped persisting. */
      const cur = this._get(id);
      if (!cur) throw new Error("That note does not exist.");
      const merged = mergeNote(this._note(cur), patch);
      guardLength(merged.md);
      const row = {
        id, title: merged.title, md: merged.md, tags: merged.tags, pinned: merged.pinned,
        created: cur.created, modified: Date.now(),
      };
      await this._put(row);
      return this._note(row);
    },

    async remove(id) {
      if (table) {
        const had = table.get(id) !== undefined;
        await table.delete(id);
        if (!had) throw new Error("That note does not exist.");
      } else if (!mem.delete(id)) {
        throw new Error("That note does not exist.");
      }
      return { deleted: id };
    },

    async search(q, limit) {
      /* Substring, case-insensitive. Deliberately not a similarity index: the
         corpus is the user's own notes, an exact match is explainable, and the
         agent can try a different word — which is cheaper and more accurate
         than trusting one ranking it cannot inspect. */
      const needle = String(q || "").toLowerCase();
      const out = [];
      for (const n of this._all()) {
        const hay = n.title + "\n" + n.md + "\n" + n.tags.join(" ");
        if (hay.toLowerCase().indexOf(needle) < 0) continue;
        out.push({
          id: n.id, title: n.title, tags: n.tags, pinned: n.pinned,
          updated: new Date(n.modified).toISOString(),
          snippet: snippetAround(hay, q),
        });
      }
      return out.slice(0, limit);
    },
  };

  /**
   * Merge a patch onto a note, deriving what the caller left out.
   *
   * The title rule is the capture rule: an explicit title wins, a blank one
   * falls back to the first line. That is why Enter on an empty capture bar
   * produces a note called what you typed rather than a fifth "Untitled".
   */
  function mergeNote(cur, patch) {
    const md = patch.md !== undefined ? String(patch.md == null ? "" : patch.md) : cur.md;
    const titleGiven = patch.title !== undefined ? String(patch.title || "").trim() : null;
    return {
      id: cur.id,
      title: titleGiven !== null ? (titleGiven ? titleGiven.slice(0, 200) : titleFrom(md)) : cur.title,
      md,
      tags: patch.tags !== undefined ? cleanTags(patch.tags) : cur.tags,
      pinned: patch.pinned !== undefined ? !!patch.pinned : cur.pinned,
      created: cur.created,
      updated: cur.updated,
    };
  }

  /**
   * Which store this call uses.
   *
   * When there IS a database, the local store is never a fallback — it is a
   * second place notes could be, and an agent writing to a file while the
   * window shows Postgres is the worst outcome available. So this refuses in
   * the only window where that could happen: a database configured, and nobody
   * having opened the app yet in this process.
   */
  function storeFor(caller) {
    if (!os.data) return localStore;
    const who = usable(caller) || desk;
    if (!who) {
      throw new Error(
        "Notes is signed out. Open the Notes window once so it knows which workspace to file into.",
      );
    }
    return pgStore(who);
  }

  /** Pinned first, then most recently touched. */
  function order(cards) {
    return cards.slice().sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return String(b.updated || "").localeCompare(String(a.updated || ""));
    });
  }

  function tagIndex(cards) {
    const counts = new Map();
    for (const c of cards) for (const t of c.tags) counts.set(t, (counts.get(t) || 0) + 1);
    return [...counts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }

  /* ---- the command bus ---------------------------------------------------
     One handler for every way the app can be driven. The browser reaches it
     through POST /desktop/__os/invoke and the model through its tools, so there
     is exactly one implementation of each command and no chance of the two
     paths diverging.

     The third argument is the caller — who invoked this, in which workspace —
     and it is derived from the session cookie by the OS, never from the request
     body. A workspace id taken from a body is a workspace id a caller can
     forge. */
  async function invoke(command, args = {}, caller = null) {
    const known = usable(caller);
    if (known) desk = known;
    const store = storeFor(caller);

    switch (command) {
      /**
       * Everything the sidebar draws, in one call: the notes, the tag index
       * computed from those same notes, and where they are stored.
       *
       * The tag rail is derived rather than kept, so it cannot disagree with
       * the list beside it — a filter offering a tag that matches nothing is a
       * filter that looks broken.
       */
      case "list": {
        const cards = await store.list();
        const tag = String(args.tag || "").trim().toLowerCase();
        const shown = tag ? cards.filter((c) => c.tags.indexOf(tag) >= 0) : cards;
        return {
          notes: order(shown),
          tags: tagIndex(cards),
          total: cards.length,
          store: store.kind,
          where: store.where,
        };
      }

      case "read":
        return store.read(String(args.id || ""));

      /**
       * The fast path. Everything is optional: text alone is a note, and the
       * title comes from its first line. Asking for a title before accepting a
       * thought is how a capture app loses the thought.
       */
      case "create": {
        const md = args.md !== undefined ? String(args.md == null ? "" : args.md)
                 : String(args.text == null ? "" : args.text);
        const title = String(args.title || "").trim() || titleFrom(md);
        const made = await store.create({
          title: title.slice(0, 200),
          md,
          tags: cleanTags(args.tags),
          pinned: !!args.pinned,
        });
        return Object.assign(made, { store: store.kind });
      }

      case "write": {
        const id = String(args.id || "");
        if (!id) throw new Error("notes: write needs the id of a note.");
        const patch = {};
        if (args.title !== undefined) patch.title = args.title;
        if (args.md !== undefined) patch.md = args.md;
        else if (args.body !== undefined) patch.md = args.body;
        if (args.tags !== undefined) patch.tags = args.tags;
        if (args.pinned !== undefined) patch.pinned = args.pinned;
        const saved = await store.update(id, patch);
        return Object.assign(saved, { store: store.kind });
      }

      /** Append is how a running note grows — a call, a day, a thread. */
      case "append": {
        const id = String(args.id || "");
        const cur = await store.read(id);
        const add = String(args.text == null ? "" : args.text);
        const md = cur.md + (cur.md === "" || cur.md.endsWith("\n") ? "" : "\n") + add;
        const saved = await store.update(id, { md });
        return { id: saved.id, title: saved.title, length: saved.md.length };
      }

      case "pin": {
        const id = String(args.id || "");
        /* Absent means toggle, so the UI's one button and the agent's explicit
           `pinned: true` are the same command. */
        const cur = await store.read(id);
        const pinned = args.pinned === undefined ? !cur.pinned : !!args.pinned;
        const saved = await store.update(id, { pinned });
        return { id: saved.id, title: saved.title, pinned: saved.pinned };
      }

      case "search": {
        const q = String(args.q || "").trim();
        const tag = String(args.tag || "").trim().toLowerCase();
        const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 50);
        if (!q && !tag) return { hits: [], store: store.kind };

        /* A tag on its own is a filter, not a query — answer it from the list
           rather than asking the full-text index for a word that may not
           appear in the note at all. */
        if (!q) {
          const cards = await store.list();
          const hits = order(cards.filter((c) => c.tags.indexOf(tag) >= 0)).slice(0, limit).map((c) => ({
            id: c.id, title: c.title, tags: c.tags, pinned: c.pinned,
            updated: c.updated, snippet: c.preview,
          }));
          return { hits, store: store.kind };
        }

        let hits = await store.search(q, limit);
        if (tag) hits = hits.filter((h) => h.tags.indexOf(tag) >= 0);
        return { hits, store: store.kind };
      }

      case "tags": {
        const cards = await store.list();
        return { tags: tagIndex(cards), store: store.kind };
      }

      case "delete":
        return store.remove(String(args.id || ""));

      case "ai_context": {
        const cards = await store.list();
        const currentNote = args.id ? await store.read(args.id).catch(() => null) : null;
        return {
          app: "notes",
          noteCount: cards.length,
          notes: cards.slice(0, 20).map((c) => ({
            id: c.id, title: c.title, tags: c.tags, pinned: c.pinned,
          })),
          currentNote: currentNote ? {
            id: currentNote.id,
            title: currentNote.title,
            md: currentNote.md,
            tags: currentNote.tags,
          } : null,
          capabilities: [
            "Create new notes (notes_create)",
            "Read notes (notes_read)",
            "Search notes (notes_search)",
            "Append to notes via os_invoke",
            "Pin/unpin notes",
            "Add tags to notes",
          ],
        };
      }

      default:
        throw new Error('notes: unknown command "' + command + '"');
    }
  }

  /* ---- registration ------------------------------------------------------
     One call. The disposer it returns is bound to this plugin's fiber, so
     `dsh plugin remove @magna/app-notes` takes the dock entry, the desktop
     icon, the asset route and the command handler with it. */
  const dispose = os.registerApp({
    id: APP_ID,
    name: "Notes",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-notes",
    icon: "i-file",
    tile: "g-skill",
    window: { w: 940, h: 660, minW: 520, minH: 380, multi: true },
    placement: { dock: true, desktop: true, order: 21 },
    /* NB: Docs also claims "notes" in its alias list, from before this app
       existed. The Console takes the first registration and ignores the second,
       so which app Spotlight opens for the word depends on load order — the
       same duplicate-entry problem that the "ppt"/"slides" pair had. The fix is
       to drop it from Docs, whose own name is a better answer for it anyway. */
    aliases: ["notes", "note", "capture", "scratch", "jot"],
    permissions: { grant: ["notes:read", "notes:write"], deny: ["fs:write", "net:egress"] },
    contributes: {
      tools: ["notes_create", "notes_search", "notes_read"],
      commands: ["list", "read", "create", "write", "append", "pin", "search", "tags", "delete", "ai_context"],
      /* Commands that only read. The window polls `list` every few seconds and
         journalling that teaches the brain that the user polls. */
      readOnly: ["list", "read", "search", "tags", "ai_context"],
      /* How these commands look as a form, so callers that generate UI — the
         Workflow palette — offer real fields instead of a hand-written JSON
         blob. `pick` resolves its options by CALLING the command in `from`, so
         the list is the notes that exist right now, not a snapshot. */
      commandParams: {
        create: [
          { k: "text", l: "Note", t: "area", d: "{{main}}",
            hint: "{{main}} is whatever the previous node produced. The first line becomes the title." },
          { k: "title", l: "Title", t: "text", d: "", hint: "Optional — blank uses the first line." },
          { k: "tags", l: "Tags", t: "text", d: "", hint: "Comma separated." },
        ],
        append: [
          { k: "id", l: "Note", t: "pick", d: "",
            from: { command: "list", list: "notes", value: "id", label: "title" } },
          { k: "text", l: "Text to append", t: "area", d: "{{main}}" },
        ],
        write: [
          { k: "id", l: "Note", t: "pick", d: "",
            from: { command: "list", list: "notes", value: "id", label: "title" } },
          { k: "title", l: "New title", t: "text", d: "", hint: "Leave blank to keep it." },
          { k: "md", l: "Body (replaces everything)", t: "area", d: "{{main}}" },
          { k: "tags", l: "Tags", t: "text", d: "", hint: "Comma separated. Leave blank to keep them." },
        ],
        read: [
          { k: "id", l: "Note", t: "pick", d: "",
            from: { command: "list", list: "notes", value: "id", label: "title" } },
        ],
        search: [
          { k: "q", l: "Words", t: "text", d: "", req: true },
          { k: "tag", l: "Only this tag", t: "text", d: "" },
        ],
        pin: [
          { k: "id", l: "Note", t: "pick", d: "",
            from: { command: "list", list: "notes", value: "id", label: "title" } },
        ],
        delete: [
          { k: "id", l: "Note", t: "pick", d: "",
            from: { command: "list", list: "notes", value: "id", label: "title" } },
        ],
      },
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  /* The scoped handle stamps `appId` itself, so this app cannot log activity in
     another app's name even if it tried. */
  const scope = dispose.scope;

  /* ---- tools -------------------------------------------------------------
     Three, and only three, because they are the whole loop: file a thing,
     find it again, read it. Prefixed by owner — the harness tool registry is
     one flat namespace and `create` would collide with the first other app
     that wanted it. */

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "notes_create",
    description:
      "File a short note for the user in their MagnaVERSE Notes app. Use this whenever they ask you " +
      "to remember, jot down, or keep something — and when you learn a durable fact worth keeping. " +
      "The note appears in their Notes window immediately. Markdown is supported; the first line " +
      "becomes the title unless one is given.",
    parameters: {
      text: { type: "string", required: true, description: "The note itself. Markdown." },
      title: { type: "string", description: "Optional. Blank uses the first line of the text." },
      tags: {
        type: "array", items: { type: "string" },
        description: "Lowercase labels for filtering later, e.g. [\"meeting\",\"pricing\"].",
      },
      pinned: { type: "boolean", description: "Keep it at the top of the list." },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: true,
        properties: {
          id: { type: "string" }, title: { type: "string" },
          tags: { type: "array", items: { type: "string" } },
        },
      },
      render: (_a, v) => [{
        type: "text",
        text: 'Noted "' + v.title + '" as ' + v.id + (v.tags.length ? " [" + v.tags.join(", ") + "]" : "") + ".",
      }],
    },
    async execute(args, exec) {
      const r = await invoke("create", args, null);
      scope.observe({
        actor: "agent", verb: "create", target: r.id, summary: 'noted "' + r.title + '"',
        sessionId: exec && exec.agent ? exec.agent.session.id : null,
      });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: "Note: " + String(a.text || "").slice(0, 60), kind: "other", rawInput: a }),
  })), "app-notes: tool notes_create");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "notes_search",
    description:
      "Search the user's notes and get back matching ids with a snippet showing why each matched. " +
      "Reach for this before answering from memory about anything they told you earlier — quoted " +
      "\"phrases\" and -exclusions work. Filter by tag with `tag`, or pass only a tag to list " +
      "everything carrying it. If the first query misses, search again with a different word; that " +
      "is cheaper and far more accurate than reading every note.",
    parameters: {
      q: { type: "string", description: "Words or a quoted phrase. Omit to list a tag." },
      tag: { type: "string", description: "Only notes carrying this tag." },
      limit: { type: "number", description: "Maximum hits, 1-50. Default 20." },
    },
    output: {
      schema: {
        type: "object", additionalProperties: true,
        properties: {
          hits: {
            type: "array",
            items: {
              type: "object", additionalProperties: true,
              properties: { id: { type: "string" }, title: { type: "string" }, snippet: { type: "string" } },
            },
          },
        },
      },
      render: (a, v) => [{
        type: "text",
        text: v.hits.length
          ? v.hits.map((h) => h.title + " (" + h.id + ")" +
              (h.tags && h.tags.length ? " [" + h.tags.join(", ") + "]" : "") +
              ": …" + h.snippet + "…").join("\n")
          : "Nothing matched " + (a.q ? '"' + a.q + '"' : "tag " + a.tag) + ".",
      }],
    },
    async execute(args, exec) {
      const r = await invoke("search", args, null);
      scope.observe({
        actor: "agent", verb: "read", target: args.q || args.tag,
        summary: 'searched notes for "' + (args.q || args.tag) + '"',
        sessionId: exec && exec.agent ? exec.agent.session.id : null,
      });
      return r;
    },
    presentCall: (a) => ({
      card: "generic",
      title: "Search notes for " + (a.q ? '"' + a.q + '"' : "#" + a.tag),
      kind: "other", rawInput: a,
    }),
  })), "app-notes: tool notes_search");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "notes_read",
    description: "Read one note in full by id. Use notes_search to find ids first.",
    parameters: { id: { type: "string", required: true, description: "The note id." } },
    output: {
      schema: {
        type: "object", additionalProperties: true,
        properties: { id: { type: "string" }, title: { type: "string" }, md: { type: "string" } },
      },
      render: (_a, v) => [{
        type: "text",
        text: "# " + v.title + (v.tags.length ? "\n_tags: " + v.tags.join(", ") + "_" : "") + "\n\n" + v.md,
      }],
    },
    async execute(args, exec) {
      const r = await invoke("read", args, null);
      scope.observe({
        actor: "agent", verb: "read", target: r.id, summary: 'read note "' + r.title + '"',
        sessionId: exec && exec.agent ? exec.agent.session.id : null,
      });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: "Read note " + a.id, kind: "other", rawInput: a }),
  })), "app-notes: tool notes_read");

  console.log("[app-notes] layer 3 registered - 9 commands, 3 tools, " +
              (os.data ? "notes in Postgres" : "no database, notes stay on this machine"));
}
