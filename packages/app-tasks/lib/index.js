import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { scan, parse, merge, promptFor, dayToIso } from "./extract.js";

/**
 * Tasks — a layer-3 app plugin, and the first one to live in Postgres.
 *
 * Two sources of work, and the difference between them is the point of the
 * app rather than a detail of it:
 *
 *   MEETINGS — a person pastes notes. The notes are stored as they were typed,
 *     in `app.documents` (app_id "tasks", kind "meeting"). Then, and only if
 *     asked, this app OFFERS a list of action items it thinks the notes
 *     contain. Nothing is saved from that offer until a person confirms it, and
 *     what is saved carries `source:'meeting'` and a `source_ref` pointing at
 *     the note. A task nobody wrote down is a task that might be wrong, and it
 *     must be possible to see which is which a year later.
 *
 *   JIRA — issues assigned to the connected account and not yet resolved,
 *     fetched through the Connections app, which owns the token. Imported with
 *     `upsertExternal`, so pressing Sync twice updates the same rows instead of
 *     doubling the board. If Jira is not connected the app says so and carries
 *     on; a task list is useful without Jira and refusing to open would be a
 *     worse answer than an honest empty column.
 *
 * ── Where the data lives ────────────────────────────────────────────────────
 * `os.data` when the deployment has a database, reached as the signed-in user
 * so row-level security decides what comes back. A storage domain when it does
 * not, because a developer with no Postgres must still get a working app. The
 * UI says which one is in use, in words, on the toolbar — a store that quietly
 * changes underneath someone is how work gets lost without anyone noticing.
 *
 * The domain is NOT a cache of the database. It is the store, or it is unused.
 * Two half-full stores would be worse than either.
 *
 * ── Why this app contributes no agent tools ────────────────────────────────
 * Every `os.data` method takes a caller, and a caller is a session: a user id,
 * a workspace and a JWT the database verifies. Agent tools are executed by the
 * harness with `{actor:"agent"}` and no session, so an agent tool here could
 * not read or write the user's rows — it could only fall through to the local
 * file, which would put agent-created tasks somewhere the user's board never
 * shows. Silently writing to the wrong store is precisely the failure this app
 * is built to avoid, so it registers no tools at all. Every command already
 * accepts a caller; when the OS can mint one for an agent session, tools become
 * a few lines here and nothing else changes.
 *
 * @module @magna/app-tasks
 */

export const name = "magna-app-tasks";

/**
 * `llm` is deliberately absent.
 *
 * Reaching it through `ctx.get` instead means a profile with no model runtime
 * still mounts this app, and the rules extractor — which needs no model — still
 * works. Declaring it here would hold the whole app hostage to a service it
 * only uses when a person explicitly asks a model to read their notes.
 */
export const inject = ["magnaOS", "storageDomain"];

const HERE = dirname(fileURLToPath(import.meta.url));

/** The discriminator on `app.documents`, and this app's id. One word, twice. */
const APP_ID = "tasks";

const STATUSES = ["open", "doing", "blocked", "done", "dropped"];
const SOURCES = ["user", "meeting", "jira", "agent"];

/* ---- the local fallback store ---------------------------------------------
   Shapes mirror the two Postgres tables closely enough that the same browser
   code renders either. Where they differ, the difference is that this one has
   no workspace and no user in it — which is the whole reason it is the
   fallback and not the design. */

const LocalTask = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string().default(""),
  status: z.string().default("open"),
  priority: z.number().default(3),
  due_at: z.string().nullable().default(null),
  source: z.string().default("user"),
  source_ref: z.string().nullable().default(null),
  external_id: z.string().nullable().default(null),
  external_url: z.string().nullable().default(null),
  external_sync: z.string().nullable().default(null),
  created_at: z.string(),
  updated_at: z.string(),
});

const LocalNote = z.object({
  id: z.string(),
  title: z.string().default("Untitled"),
  kind: z.string().default("meeting"),
  text: z.string().default(""),
  meta: z.record(z.string(), z.any()).default({}),
  created_at: z.string(),
  updated_at: z.string(),
});

/* Machine-local, and legitimately so: which model this laptop is willing to
   send meeting notes to is a property of the laptop, not of the person. It is
   the one thing in this app that SHOULD be lost when you switch machines. */
const LocalPref = z.object({ key: z.string(), value: z.string().default("") });

/* Lowercase and underscores only — the domain-name regex is /^[a-z][a-z0-9_]*$/. */
const SPEC = {
  name: "magna_tasks",
  version: 1,
  tables: {
    tasks: { valueSchema: LocalTask },
    notes: { valueSchema: LocalNote },
    prefs: { valueSchema: LocalPref },
  },
};

const nowIso = () => new Date().toISOString();
const newId = (p) => p + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);

/** Clamp and validate a task patch once, so four callers cannot disagree. */
function cleanTask(t) {
  const title = String(t.title || "").trim();
  if (!title) throw new Error("A task needs a title.");
  const priority = Number(t.priority);
  const status = STATUSES.indexOf(t.status) >= 0 ? t.status : "open";
  const source = SOURCES.indexOf(t.source) >= 0 ? t.source : "user";
  let due = null;
  if (t.due_at) {
    /* A date-only value from a form means the end of that day; anything else
       must already be an instant. An unparseable date becomes no date rather
       than today, because a wrong due date is louder than a missing one. */
    due = /^\d{4}-\d{2}-\d{2}$/.test(String(t.due_at))
      ? dayToIso(t.due_at)
      : (isNaN(new Date(t.due_at).getTime()) ? null : new Date(t.due_at).toISOString());
  }
  return {
    title: title.slice(0, 500),
    detail: String(t.detail || "").slice(0, 8000),
    status,
    priority: priority >= 1 && priority <= 5 ? Math.round(priority) : 3,
    due_at: due,
    source,
    source_ref: t.source_ref || null,
  };
}

export async function apply(ctx) {
  const os = ctx.magnaOS;

  let domain = null;
  try { domain = await ctx.storageDomain.open(SPEC); }
  catch (e) { console.error("[app-tasks] durable storage unavailable: " + e.message); }
  const tTasks = domain ? domain.table("tasks") : null;
  const tNotes = domain ? domain.table("notes") : null;
  const tPrefs = domain ? domain.table("prefs") : null;
  ctx.effect(() => () => { if (domain) domain.close().catch(() => {}); }, "app-tasks: close storage domain");

  /* A Map when there is no domain either. Not durable, and the UI says so. */
  const mem = { tasks: new Map(), notes: new Map(), prefs: new Map() };
  const cell = (table, bucket) => ({
    all: () => (table ? [...table.entries()].map(([, v]) => v) : [...mem[bucket].values()]),
    get: (id) => (table ? table.get(id) : mem[bucket].get(id)),
    put: (id, v) => (table ? table.put(id, v) : Promise.resolve(mem[bucket].set(id, v))),
    del: (id) => (table ? table.delete(id) : Promise.resolve(mem[bucket].delete(id))),
  });
  const localTasks = cell(tTasks, "tasks");
  const localNotes = cell(tNotes, "notes");
  const localPrefs = cell(tPrefs, "prefs");

  function optional(key) {
    try { return ctx.get ? ctx.get(key) : null; } catch { return null; }
  }

  /* ---- which store, and is it usable ------------------------------------ */

  /**
   * Three answers, not two.
   *
   * `postgres`    — a database and a signed-in caller.
   * `local`       — no database configured at all. The file is the store.
   * `unavailable` — a database IS configured, but this call arrived without a
   *                 session. Falling back to the file here would scatter a
   *                 person's tasks across two stores depending on whether they
   *                 happened to be signed in, so instead nothing is written and
   *                 the screen says why.
   */
  function storeInfo(caller) {
    if (!os.data) {
      return {
        mode: "local",
        label: domain ? "this machine" : "memory only",
        detail: domain
          ? "No database is configured, so tasks and meeting notes are kept in a file on this machine. " +
            "They will not follow you to another laptop, and nobody else on this deployment can see them."
          : "No database is configured and durable storage failed to open, so everything here is in memory " +
            "and will be gone when the harness restarts.",
        durable: !!domain,
        writable: true,
      };
    }
    if (!caller || !caller.jwt || !caller.workspaceId) {
      return {
        mode: "unavailable",
        label: "signed out",
        detail: "This deployment keeps tasks in Postgres, reached as the signed-in user. This request " +
                "arrived without a session, so there is no user to act as and nothing has been read or written.",
        durable: true,
        writable: false,
      };
    }
    return {
      mode: "postgres",
      label: "workspace database",
      detail: "Tasks and meeting notes are rows in app.tasks and app.documents, scoped to your workspace " +
              "by row-level security. They follow you to any machine you sign in from.",
      durable: true,
      writable: true,
    };
  }

  /* ---- the two backends, one shape --------------------------------------- */

  function pgBackend(caller) {
    return {
      mode: "postgres",

      async listTasks() {
        return (await os.data.tasks(caller, {})).tasks || [];
      },

      async listNotes() {
        const r = await os.data.list(caller, APP_ID, { kind: "meeting" });
        return (r.documents || []).map((d) => ({
          id: d.id, title: d.title, meta: d.meta || {}, updated_at: d.updated_at,
        }));
      },

      async readNote(id) {
        const doc = await os.data.read(caller, id);
        /* `read` is not scoped to an app — it finds any document in the
           workspace. Refusing another app's row here keeps a mistyped id from
           opening a spreadsheet in a notes editor. */
        if (doc.app_id !== APP_ID || doc.kind !== "meeting") {
          throw new Error("That document is not a meeting note.");
        }
        return {
          id: doc.id, title: doc.title, meta: doc.meta || {},
          text: (doc.body && typeof doc.body.text === "string") ? doc.body.text : "",
          updated_at: doc.updated_at,
        };
      },

      async createNote(n) {
        const made = await os.data.create(caller, APP_ID, {
          kind: "meeting", title: n.title, body: { text: n.text }, meta: n.meta || {},
        });
        return { id: made.id, title: made.title };
      },

      async updateNote(id, patch) {
        const next = {};
        if (patch.title !== undefined) next.title = patch.title;
        if (patch.text !== undefined) next.body = { text: patch.text };
        if (patch.meta !== undefined) next.meta = patch.meta;
        await os.data.update(caller, id, next);
        return { id };
      },

      async removeNote(id) { return os.data.remove(caller, id); },

      async addTask(t) { return os.data.addTask(caller, t); },

      async updateTask(id, patch) { return os.data.updateTask(caller, id, patch); },

      async upsertExternal(rows) { return os.data.upsertExternal(caller, rows); },
    };
  }

  const localBackend = {
    mode: "local",

    async listTasks() {
      /* The same order the database returns: status, then what is due soonest,
         then priority. Sorting differently per backend would make the board
         reshuffle itself when a deployment gains a database. */
      return localTasks.all().sort((a, b) =>
        STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) ||
        String(a.due_at || "9999").localeCompare(String(b.due_at || "9999")) ||
        a.priority - b.priority);
    },

    async listNotes() {
      return localNotes.all()
        .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
        .map((n) => ({ id: n.id, title: n.title, meta: n.meta || {}, updated_at: n.updated_at }));
    },

    async readNote(id) {
      const n = localNotes.get(id);
      if (!n) throw new Error("That meeting note does not exist.");
      return { id: n.id, title: n.title, text: n.text, meta: n.meta || {}, updated_at: n.updated_at };
    },

    async createNote(n) {
      const id = newId("note");
      const at = nowIso();
      await localNotes.put(id, LocalNote.parse({
        id, title: n.title, kind: "meeting", text: n.text, meta: n.meta || {},
        created_at: at, updated_at: at,
      }));
      return { id, title: n.title };
    },

    async updateNote(id, patch) {
      const n = localNotes.get(id);
      if (!n) throw new Error("That meeting note does not exist.");
      if (patch.title !== undefined) n.title = patch.title;
      if (patch.text !== undefined) n.text = patch.text;
      if (patch.meta !== undefined) n.meta = patch.meta;
      n.updated_at = nowIso();
      await localNotes.put(id, n);
      return { id };
    },

    async removeNote(id) {
      /* No soft delete here. The Postgres side keeps a `deleted_at` so Trash
         can restore; a JSON file has no Trash to restore into, and pretending
         otherwise would mean rows that are invisible and undeletable. */
      await localNotes.del(id);
      return { deleted: id };
    },

    async addTask(t) {
      const id = newId("task");
      const at = nowIso();
      const row = LocalTask.parse({
        id, ...cleanTask(t), created_at: at, updated_at: at,
        external_id: t.external_id || null,
        external_url: t.external_url || null,
        external_sync: t.external_id ? at : null,
      });
      await localTasks.put(id, row);
      return row;
    },

    async updateTask(id, patch) {
      const t = localTasks.get(id);
      if (!t) throw new Error("That task does not exist.");
      for (const k of ["title", "detail", "status", "due_at", "external_url"]) {
        if (patch[k] !== undefined) t[k] = patch[k];
      }
      if (Number.isInteger(patch.priority)) t.priority = patch.priority;
      t.updated_at = nowIso();
      await localTasks.put(id, t);
      return t;
    },

    async upsertExternal(rows) {
      /* The same idempotence the partial unique index gives the database, done
         by hand: match on external_id, update in place, never append twice. */
      const byExternal = new Map(localTasks.all().filter((t) => t.external_id).map((t) => [t.external_id, t]));
      let n = 0;
      for (const r of rows) {
        if (!r.external_id) continue;
        const had = byExternal.get(r.external_id);
        const at = nowIso();
        if (had) {
          Object.assign(had, cleanTask({ ...r, source: "jira" }), {
            external_url: r.external_url || had.external_url,
            external_sync: at, updated_at: at,
          });
          await localTasks.put(had.id, had);
        } else {
          const id = newId("task");
          await localTasks.put(id, LocalTask.parse({
            id, ...cleanTask({ ...r, source: "jira" }),
            external_id: r.external_id, external_url: r.external_url || null,
            external_sync: at, created_at: at, updated_at: at,
          }));
        }
        n++;
      }
      return { upserted: n };
    },
  };

  /** The store for this caller, or an explanation of why there isn't one. */
  function backendFor(caller) {
    const info = storeInfo(caller);
    if (info.mode === "unavailable") throw new Error(info.detail);
    return info.mode === "postgres" ? pgBackend(caller) : localBackend;
  }

  /* ---- models ------------------------------------------------------------
     Only ever used to SUGGEST. Nothing a model returns is saved by this file. */

  async function modelChoices() {
    const llm = optional("llm");
    if (!llm) return { available: false, models: [] };
    const out = [];
    try {
      for (const p of llm.listProviders() || []) {
        /* `id` is the route key and `name` is a display label; `listModels`
           takes the route key. Passing the label back is the mistake the
           Workflow app documents, and it fails silently. */
        const route = p.id || p.provider || p.name;
        let models = [];
        try { models = await llm.listModels(route); } catch { models = []; }
        for (const m of models.slice(0, 40)) out.push(route + " / " + (m.id || m.name));
      }
    } catch (e) {
      return { available: true, models: [], error: e.message };
    }
    return { available: true, models: out };
  }

  async function askModel(prompt, choice) {
    const llm = optional("llm");
    if (!llm) throw new Error("No model runtime is mounted in this profile, so only the rule-based reading is available.");
    const slash = String(choice).indexOf(" / ");
    if (slash < 0) throw new Error("Pick a model first.");
    const provider = String(choice).slice(0, slash);
    const model = String(choice).slice(slash + 3);
    let text = "";
    for await (const chunk of llm.stream({
      provider, model,
      messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
      system: "Reply with valid JSON only. No prose, no code fences.",
    })) {
      /* `text-delta`, not `text`. Guessing the other name yields a clean run
         that returns an empty string, which reads as "no action items" — the
         opposite of what happened. */
      if (chunk && chunk.type === "text-delta" && chunk.text) text += chunk.text;
      if (chunk && chunk.type === "error") throw new Error(String(chunk.error || "the model reported an error"));
    }
    if (!text.trim()) throw new Error("The model returned nothing. Check its API key in Settings, or pick a local model.");
    return text;
  }

  /* ---- Jira, through the app that owns the token ------------------------- */

  /**
   * Whether Jira can be reached, answered without reaching it.
   *
   * This app declares `deny: net:egress` and means it. Connections holds the
   * credential, makes the call and hands back normalised issues; nothing here
   * ever sees the token. The cost is one cross-app hop, and the benefit is that
   * "Tasks never talks to the internet" is a true sentence.
   */
  async function jiraState() {
    if (!os.apps().some((a) => a.id === "conn")) {
      return { installed: false, connected: false,
               message: "The Connections app is not installed, so there is nowhere to connect Jira." };
    }
    try {
      const r = await os.invoke("conn", "connection", { id: "atlassian" }, { actor: "system" });
      if (!r.known || !r.can || !r.can.issues) {
        return { installed: true, connected: false,
                 message: "This build of Connections has no Jira connector that can list issues." };
      }
      if (!r.connected) {
        return { installed: true, connected: false, name: r.name,
                 message: "Jira is not connected. Open Connections and connect " + r.name +
                          " — it needs your site URL, your account email and an API token." };
      }
      return {
        installed: true, connected: true, name: r.name, account: r.account, site: r.site,
        verifiedAt: r.verifiedAt, lastError: r.lastError,
        message: "Connected as " + (r.account || "an account") + (r.site ? " on " + r.site : "") + ".",
      };
    } catch (e) {
      return { installed: true, connected: false,
               message: "Connections could not be read: " + e.message };
    }
  }

  /* ---- the command bus --------------------------------------------------- */

  let scope = null;

  async function invoke(command, args, caller) {
    switch (command) {

      /** Everything one screen needs, in one round trip, so polling is cheap. */
      case "board": {
        const info = storeInfo(caller);
        if (info.mode === "unavailable") return { store: info, tasks: [], notes: [], jira: null };
        const back = backendFor(caller);
        const [tasks, notes, jira] = await Promise.all([
          back.listTasks(), back.listNotes(), jiraState(),
        ]);
        return { store: info, tasks, notes, jira };
      }

      case "store":
        return { store: storeInfo(caller), jira: await jiraState() };

      case "note":
        return backendFor(caller).readNote(String(args.id || ""));

      /**
       * Save a meeting note. This is the ONLY thing that happens when someone
       * pastes notes: the text is stored as written, and no task exists yet.
       */
      case "saveNote": {
        const back = backendFor(caller);
        const text = String(args.text == null ? "" : args.text);
        /* A title from the first non-empty line rather than "Untitled": a week
           of standups all called Untitled is a list nobody can use. */
        const firstLine = text.split("\n").map((l) => l.trim().replace(/^[#\-*\s]+/, "")).filter(Boolean)[0] || "";
        const title = (String(args.title || "").trim() || firstLine.slice(0, 80) ||
                       "Meeting " + new Date().toLocaleDateString()).slice(0, 300);
        if (args.id) {
          await back.updateNote(String(args.id), { title, text });
          scope.observe({ actor: "human", verb: "write", target: String(args.id),
                          summary: 'edited meeting notes "' + title + '"' });
          return { id: String(args.id), title };
        }
        const made = await back.createNote({ title, text, meta: { source: "typed" } });
        scope.observe({ actor: "human", verb: "create", target: made.id,
                        summary: 'saved meeting notes "' + title + '"' });
        return made;
      }

      case "deleteNote": {
        const back = backendFor(caller);
        const r = await back.removeNote(String(args.id || ""));
        scope.observe({ actor: "human", verb: "delete", target: String(args.id || ""),
                        summary: "deleted a meeting note" });
        /* Tasks promoted from it are left alone on purpose. They were confirmed
           by a person and are now work in their own right; `source_ref` becomes
           null (the database does that on delete) and the card says the note is
           gone rather than the task vanishing with it. */
        return r;
      }

      case "models":
        return { ...(await modelChoices()), chosen: (localPrefs.get("model") || {}).value || "" };

      /**
       * Read a note and SUGGEST action items. Saves nothing. Ever.
       *
       * The reply carries, per candidate, the line it came from, which method
       * found it, and whether a model's quotation actually appears in the note.
       * That is what makes the confirmation step real rather than ceremonial:
       * you are agreeing to something you can check in one glance.
       */
      case "extract": {
        const back = backendFor(caller);
        const note = await back.readNote(String(args.noteId || ""));
        const at = new Date();
        const rules = scan(note.text, at);

        let fromModel = [];
        let modelUsed = null;
        let modelError = null;
        const wanted = String(args.model || "").trim();
        if (wanted) {
          try {
            const raw = await askModel(promptFor(note.text, at), wanted);
            fromModel = parse(raw, note.text, at, wanted.split(" / ")[1] || wanted);
            modelUsed = wanted;
            await localPrefs.put("model", { key: "model", value: wanted });
          } catch (e) {
            /* A model failure must not lose the rule hits. The reader gets the
               deterministic list plus the reason the other half is missing. */
            modelError = e.message;
          }
        }

        const candidates = merge(rules, fromModel);
        scope.observe({
          actor: "human", verb: "read", target: note.id,
          summary: "read " + candidates.length + " possible action item" +
                   (candidates.length === 1 ? "" : "s") + ' out of "' + note.title + '" — nothing saved yet',
        });
        return {
          noteId: note.id, noteTitle: note.title, candidates,
          ruleCount: rules.length, modelCount: fromModel.length,
          modelUsed, modelError,
        };
      }

      /**
       * Promote confirmed suggestions into real tasks.
       *
       * Reached only from the review sheet, one call per confirmation, with the
       * fields as the person edited them. Everything saved here is stamped
       * `source:'meeting'` and `source_ref`, so the board can go on saying
       * "this one was inferred from that note" for as long as the row exists.
       */
      case "confirmTasks": {
        const back = backendFor(caller);
        const noteId = String(args.noteId || "");
        const note = await back.readNote(noteId);
        const list = Array.isArray(args.tasks) ? args.tasks : [];
        if (!list.length) return { saved: 0, tasks: [] };

        const saved = [];
        for (const t of list.slice(0, 50)) {
          const row = await back.addTask({
            ...cleanTask({ ...t, source: "meeting", source_ref: noteId }),
            source: "meeting", source_ref: noteId,
          });
          saved.push(row);
        }

        /* Recorded on the note as well: how many of its suggestions were taken,
           and when. A note that was reviewed and produced nothing looks
           different from one nobody has read, and both are useful to know. */
        const meta = { ...(note.meta || {}), extractedAt: nowIso(),
                       promoted: Number((note.meta || {}).promoted || 0) + saved.length };
        await back.updateNote(noteId, { meta });

        scope.observe({
          actor: "human", verb: "create", target: noteId,
          summary: "confirmed " + saved.length + " task" + (saved.length === 1 ? "" : "s") +
                   ' from "' + note.title + '"',
        });
        return { saved: saved.length, tasks: saved };
      }

      /** A task somebody wrote themselves. `source:'user'`, and it stays that. */
      case "addTask": {
        const back = backendFor(caller);
        const row = await back.addTask(cleanTask({ ...args, source: "user", source_ref: null }));
        scope.observe({ actor: "human", verb: "create", target: row.id,
                        summary: 'added task "' + row.title + '"' });
        return row;
      }

      case "updateTask": {
        const back = backendFor(caller);
        const patch = {};
        for (const k of ["title", "detail"]) if (args[k] !== undefined) patch[k] = String(args[k]);
        if (args.status !== undefined) {
          if (STATUSES.indexOf(args.status) < 0) throw new Error("Not a status this board knows: " + args.status);
          patch.status = args.status;
        }
        if (args.priority !== undefined) {
          const p = Number(args.priority);
          if (!(p >= 1 && p <= 5)) throw new Error("Priority runs from 1 (urgent) to 5 (someday).");
          patch.priority = Math.round(p);
        }
        if (args.due_at !== undefined) {
          patch.due_at = args.due_at
            ? (/^\d{4}-\d{2}-\d{2}$/.test(String(args.due_at)) ? dayToIso(args.due_at) : new Date(args.due_at).toISOString())
            : null;
        }
        const row = await back.updateTask(String(args.id || ""), patch);
        scope.observe({ actor: "human", verb: "write", target: String(args.id || ""),
                        summary: "changed a task" + (patch.status ? " to " + patch.status : "") });
        return row;
      }

      /**
       * There is no delete.
       *
       * `os.data` has no task delete, and that is the right shape rather than a
       * gap: the schema already has `dropped`, which records that a decision was
       * made not to do something. A board that can erase its own history is a
       * board that cannot answer "why did we stop?".
       */
      case "dropTask": {
        const back = backendFor(caller);
        const row = await back.updateTask(String(args.id || ""), { status: "dropped" });
        scope.observe({ actor: "human", verb: "write", target: String(args.id || ""),
                        summary: "dropped a task" });
        return row;
      }

      case "jiraStatus":
        return jiraState();

      /**
       * Import, or refresh, the issues assigned to the connected account.
       *
       * Not connected is a normal answer here, not an error: it returns
       * `ok:false` with something a person can act on. Throwing would put a red
       * failure on a screen whose correct state is "you have not set that up".
       */
      case "jiraSync": {
        const info = storeInfo(caller);
        if (info.mode === "unavailable") throw new Error(info.detail);
        const state = await jiraState();
        if (!state.connected) return { ok: false, ...state, upserted: 0 };

        const back = backendFor(caller);
        let res;
        try {
          res = await os.invoke("conn", "issues", { id: "atlassian" }, { actor: "system" });
        } catch (e) {
          return { ok: false, connected: true, upserted: 0,
                   message: "Jira is connected but the search failed: " + e.message };
        }

        const rows = (res.issues || []).map((i) => ({
          title: i.title,
          /* Jira's own words first, then the description. The board shows the
             first line, and "PLAT-14 · Bug · In Review" is more use on a card
             than the first sentence of a ticket body. */
          detail: [i.key + (i.type ? " · " + i.type : "") + (i.statusName ? " · " + i.statusName : ""),
                   i.detail].filter(Boolean).join("\n\n"),
          status: i.status,
          priority: i.priority,
          due_at: dayToIso(i.due),
          source: "jira",
          external_id: i.id,
          external_url: i.url,
        }));

        const out = await back.upsertExternal(rows);
        scope.observe({
          actor: "human", verb: "run", target: "jira",
          summary: "synced " + out.upserted + " Jira issue" + (out.upserted === 1 ? "" : "s") +
                   " from " + (res.host || "Jira"),
        });
        return {
          ok: true, connected: true, upserted: out.upserted, seen: (res.issues || []).length,
          jql: res.jql, host: res.host, truncated: !!res.truncated,
          message: out.upserted
            ? "Updated " + out.upserted + " issue" + (out.upserted === 1 ? "" : "s") + " from " + res.host + "."
            : "Jira answered, and nothing is assigned to you that is still unresolved.",
        };
      }

      default:
        throw new Error('tasks: unknown command "' + command + '"');
    }
  }

  const dispose = os.registerApp({
    id: APP_ID,
    name: "Tasks",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-tasks",
    icon: "i-task",
    tile: "g-task",
    window: { w: 1000, h: 660, minW: 560, minH: 400, multi: false },
    placement: { dock: true, desktop: true, order: 25 },
    aliases: ["tasks", "todo", "to-do", "board", "kanban", "action items", "jira", "meeting notes"],
    /* No egress. Jira is reached through Connections, which holds the token and
       declares the egress it actually performs. An app that displays remote
       data and an app that fetches it are different things, and only one of
       them should have to say so in its manifest. */
    permissions: { grant: ["tasks:read", "tasks:write"], deny: ["fs:write", "net:egress"] },
    contributes: {
      /* Deliberately empty — see the note at the top of this file. */
      tools: [],
      commands: ["board", "store", "note", "saveNote", "deleteNote", "models", "extract",
                 "confirmTasks", "addTask", "updateTask", "dropTask", "jiraStatus", "jiraSync"],
      /* The board polls; `jiraStatus` is asked on every draw. Neither changes
         anything, and journalling them would bury real activity under machinery.
         `extract` is NOT here: it is a deliberate act, it is never polled, and
         "read four possible action items out of these notes" is exactly the kind
         of thing the journal should remember — not least because it is the step
         before something gets saved. */
      readOnly: ["board", "store", "note", "models", "jiraStatus"],
      commandParams: {
        addTask: [
          { k: "title", l: "Task", t: "text", d: "{{main}}", req: true },
          { k: "detail", l: "Detail", t: "area", d: "" },
          { k: "priority", l: "Priority (1 urgent - 5 someday)", t: "text", d: "3" },
          { k: "due_at", l: "Due (YYYY-MM-DD)", t: "text", d: "" },
        ],
        saveNote: [
          { k: "title", l: "Title", t: "text", d: "",
            hint: "Blank uses the first line of the notes." },
          { k: "text", l: "Meeting notes", t: "area", d: "{{main}}" },
        ],
        extract: [
          { k: "noteId", l: "Meeting note", t: "pick", d: "",
            from: { command: "board", list: "notes", value: "id", label: "title" },
            hint: "Suggests action items. Saves nothing — a person still has to confirm them." },
        ],
        jiraSync: [],
      },
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  scope = dispose.scope;

  console.log("[app-tasks] layer 3 registered - 13 commands, 0 tools, " +
              (os.data ? "postgres when signed in" : "local storage domain"));
}
