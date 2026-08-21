/**
 * App data in Postgres, per workspace, reached as the signed-in user.
 *
 * This replaces the storage domain for anything a PERSON owns. The domains were
 * right for a prototype and wrong now: `~/.dsh/storages/magna_docs.json` has no
 * user in it, no workspace and no policy, so two people on one deployment share
 * one file and the same person on a second machine has none of their work.
 *
 * ── What stays in a storage domain ──────────────────────────────────────────
 * Machine-local state: which project the Code app had open, a cache, a scratch
 * index. Those belong to the machine and should NOT follow a user around. The
 * test is simple — if losing it when you switch laptops is a bug, it goes here;
 * if losing it is correct, it stays a domain.
 *
 * ── Why a fetch proxy and not a database client ─────────────────────────────
 * The same reason `collections.js` is one: `@magna/os` has no runtime
 * dependencies, and adding `pg` would be the first — plus a second path to the
 * database that nothing else in this project audits. Everything here goes
 * through PostgREST with the caller's own JWT, so row-level security decides
 * what comes back rather than this file deciding.
 *
 * Two headers matter and forgetting the second is a confusing afternoon:
 *   Accept-Profile:  app   — which schema to READ from
 *   Content-Profile: app   — which schema to WRITE to
 * Omit the write one and the insert lands in `public`, where the table does not
 * exist, and PostgREST reports "Could not find table" for a table that plainly
 * does.
 *
 * @module @magna/os/data
 */

/** A body larger than this is a mistake, not a document. */
const MAX_BODY = 4 * 1024 * 1024;

export function createData(opts) {
  const { supabaseUrl, anonKey } = opts;

  function headers(caller, write) {
    const h = {
      apikey: anonKey,
      Authorization: "Bearer " + caller.jwt,
      "Accept-Profile": "app",
      "Content-Type": "application/json",
    };
    if (write) {
      h["Content-Profile"] = "app";
      h.Prefer = "return=representation";
    }
    return h;
  }

  async function rest(path, init) {
    const r = await fetch(`${supabaseUrl}/rest/v1/${path}`, init);
    const text = await r.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = { message: text }; }
    if (!r.ok) {
      /* PostgREST's own words leak schema detail and read like an internal
         fault. Two cases are worth translating because they are things the
         caller can act on; everything else passes through. */
      if (r.status === 401) throw new Error("Your session has expired. Sign in again.");
      if (r.status === 403) throw new Error("You do not have access to that workspace.");
      throw new Error((body && body.message) || "the database refused that request");
    }
    return body;
  }

  function requireCaller(caller) {
    if (!caller || !caller.jwt) throw new Error("not signed in");
    if (!caller.workspaceId) throw new Error("no active workspace");
    return caller;
  }

  /**
   * The surface an app gets. Every method takes the caller as its first
   * argument — never a workspace id from a request body, which is a workspace
   * id a caller can forge.
   */
  return {
    /**
     * List an app's documents, newest first.
     *
     * Deliberately does NOT return `body`. A list of fifty decks would be
     * megabytes of slides to render fifty titles, and the browser only wants
     * enough to draw a sidebar.
     */
    async list(caller, appId, opts2 = {}) {
      requireCaller(caller);
      const limit = Math.min(Number(opts2.limit) || 200, 500);
      let q = `documents?workspace_id=eq.${caller.workspaceId}` +
              `&app_id=eq.${encodeURIComponent(appId)}` +
              `&deleted_at=is.null` +
              `&select=id,title,kind,meta,created_at,updated_at` +
              `&order=updated_at.desc&limit=${limit}`;
      if (opts2.kind) q += `&kind=eq.${encodeURIComponent(opts2.kind)}`;
      return { documents: await rest(q, { headers: headers(caller) }) };
    },

    async read(caller, id) {
      requireCaller(caller);
      const rowsFound = await rest(
        `documents?id=eq.${id}&deleted_at=is.null&select=*`,
        { headers: headers(caller) },
      );
      const doc = Array.isArray(rowsFound) ? rowsFound[0] : null;
      /* "Not found" and "not yours" are deliberately the same answer: RLS
         already returns nothing for another workspace's row, and distinguishing
         them here would turn the id into an existence oracle. */
      if (!doc) throw new Error("That document does not exist, or is not yours.");
      return doc;
    },

    async create(caller, appId, doc = {}) {
      requireCaller(caller);
      const body = doc.body ?? {};
      if (JSON.stringify(body).length > MAX_BODY) throw new Error("That document is too large to store.");
      const made = await rest("documents", {
        method: "POST",
        headers: headers(caller, true),
        body: JSON.stringify({
          /* workspace_id and created_by come from the SESSION. A caller able to
             set either could file a document into someone else's workspace —
             RLS would refuse the write, but refusing late is worse than not
             offering the field. */
          workspace_id: caller.workspaceId,
          created_by: caller.userId,
          app_id: appId,
          kind: doc.kind || "document",
          title: String(doc.title || "Untitled").slice(0, 300),
          body,
          meta: doc.meta || {},
        }),
      });
      return Array.isArray(made) ? made[0] : made;
    },

    async update(caller, id, patch = {}) {
      requireCaller(caller);
      const next = {};
      if (typeof patch.title === "string") next.title = patch.title.slice(0, 300);
      if (patch.body !== undefined) {
        if (JSON.stringify(patch.body).length > MAX_BODY) throw new Error("That document is too large to store.");
        next.body = patch.body;
      }
      if (patch.meta !== undefined) next.meta = patch.meta;
      if (typeof patch.kind === "string") next.kind = patch.kind;
      if (!Object.keys(next).length) return null;
      /* No updated_at here: a database trigger owns it. Six callers each
         remembering to set it is six chances for a row to lie about when it
         changed — and the list query sorts on exactly that column. */
      const rowsBack = await rest(
        `documents?id=eq.${id}&workspace_id=eq.${caller.workspaceId}`,
        { method: "PATCH", headers: headers(caller, true), body: JSON.stringify(next) },
      );
      return Array.isArray(rowsBack) ? rowsBack[0] : rowsBack;
    },

    /** Soft delete, so Trash can actually restore. */
    async remove(caller, id) {
      requireCaller(caller);
      await rest(
        `documents?id=eq.${id}&workspace_id=eq.${caller.workspaceId}`,
        { method: "PATCH", headers: headers(caller, true),
          body: JSON.stringify({ deleted_at: new Date().toISOString() }) },
      );
      return { deleted: id };
    },

    async restore(caller, id) {
      requireCaller(caller);
      await rest(
        `documents?id=eq.${id}&workspace_id=eq.${caller.workspaceId}`,
        { method: "PATCH", headers: headers(caller, true),
          body: JSON.stringify({ deleted_at: null }) },
      );
      return { restored: id };
    },

    /**
     * Full-text search across an app's documents.
     *
     * `websearch_to_tsquery` rather than `plainto_tsquery`: it understands
     * quoted phrases and `-exclusions`, which is what people type without being
     * told they can.
     */
    async search(caller, appId, q, limit = 40) {
      requireCaller(caller);
      const term = String(q || "").trim();
      if (!term) return { hits: [] };
      const hits = await rest(
        `documents?workspace_id=eq.${caller.workspaceId}` +
        `&app_id=eq.${encodeURIComponent(appId)}&deleted_at=is.null` +
        `&or=(title.wfts(simple).${encodeURIComponent(term)},body.wfts(simple).${encodeURIComponent(term)})` +
        `&select=id,title,kind,updated_at&limit=${Math.min(limit, 100)}`,
        { headers: headers(caller) },
      );
      return { hits };
    },

    /* ---- tasks ----------------------------------------------------------
       Their own table because these fields are the questions asked of them. */
    async tasks(caller, filter = {}) {
      requireCaller(caller);
      let q = `tasks?workspace_id=eq.${caller.workspaceId}&deleted_at=is.null` +
              `&select=*&order=status.asc,due_at.asc.nullslast,priority.asc&limit=500`;
      if (filter.status) q += `&status=eq.${encodeURIComponent(filter.status)}`;
      if (filter.source) q += `&source=eq.${encodeURIComponent(filter.source)}`;
      if (filter.open) q += `&status=in.(open,doing,blocked)`;
      return { tasks: await rest(q, { headers: headers(caller) }) };
    },

    async addTask(caller, t = {}) {
      requireCaller(caller);
      if (!String(t.title || "").trim()) throw new Error("A task needs a title.");
      const made = await rest("tasks", {
        method: "POST",
        headers: headers(caller, true),
        body: JSON.stringify({
          workspace_id: caller.workspaceId,
          created_by: caller.userId,
          title: String(t.title).slice(0, 500),
          detail: String(t.detail || ""),
          status: t.status || "open",
          priority: Number.isInteger(t.priority) ? t.priority : 3,
          due_at: t.due_at || null,
          source: t.source || "user",
          source_ref: t.source_ref || null,
          external_id: t.external_id || null,
          external_url: t.external_url || null,
          ...(t.external_id ? { external_sync: new Date().toISOString() } : {}),
        }),
      });
      return Array.isArray(made) ? made[0] : made;
    },

    async updateTask(caller, id, patch = {}) {
      requireCaller(caller);
      const next = {};
      for (const k of ["title", "detail", "status", "due_at", "external_url"]) {
        if (patch[k] !== undefined) next[k] = patch[k];
      }
      if (Number.isInteger(patch.priority)) next.priority = patch.priority;
      if (!Object.keys(next).length) return null;
      const back = await rest(
        `tasks?id=eq.${id}&workspace_id=eq.${caller.workspaceId}`,
        { method: "PATCH", headers: headers(caller, true), body: JSON.stringify(next) },
      );
      return Array.isArray(back) ? back[0] : back;
    },

    /**
     * Import or refresh a batch of external tasks (Jira).
     *
     * `on_conflict` against the partial unique index makes a re-import an
     * UPDATE rather than a duplicate — the difference between syncing and
     * doubling the list every time somebody presses the button.
     */
    async upsertExternal(caller, list = []) {
      requireCaller(caller);
      if (!list.length) return { upserted: 0 };
      const rowsIn = list.map((t) => ({
        workspace_id: caller.workspaceId,
        created_by: caller.userId,
        title: String(t.title || "Untitled").slice(0, 500),
        detail: String(t.detail || ""),
        status: t.status || "open",
        priority: Number.isInteger(t.priority) ? t.priority : 3,
        due_at: t.due_at || null,
        source: t.source || "jira",
        external_id: t.external_id,
        external_url: t.external_url || null,
        external_sync: new Date().toISOString(),
      })).filter((t) => t.external_id);
      if (!rowsIn.length) return { upserted: 0 };
      const back = await rest("tasks?on_conflict=workspace_id,external_id", {
        method: "POST",
        headers: { ...headers(caller, true), Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify(rowsIn),
      });
      return { upserted: Array.isArray(back) ? back.length : 0 };
    },

    /**
     * What this account may actually do, asked of the database rather than
     * assumed. The Database app shows this — and a permission screen that
     * guesses is worse than none.
     */
    async grants(caller) {
      requireCaller(caller);
      const ws = await rest(
        `workspaces?select=id,name&limit=50`,
        { headers: headers(caller) },
      );
      const counts = {};
      for (const t of ["documents", "tasks", "collections"]) {
        try {
          const r = await fetch(
            `${supabaseUrl}/rest/v1/${t}?workspace_id=eq.${caller.workspaceId}&select=id`,
            { headers: { ...headers(caller), Prefer: "count=exact", Range: "0-0" } },
          );
          const cr = r.headers.get("content-range") || "";
          counts[t] = Number((cr.split("/")[1] || "0")) || 0;
        } catch { counts[t] = null; }
      }
      return { workspaces: ws, activeWorkspace: caller.workspaceId, counts };
    },

    /**
     * The same question one level lower: which tables answer at all, how much
     * they hand back, and in what role.
     *
     * `grants` counts the ACTIVE workspace through three named tables. This
     * asks every table in the schema — including the six no accessor here
     * wraps — with no workspace filter at all, so what comes back is whatever
     * row-level security itself decided this caller may see. The Database app
     * shows the two side by side, and the gap between them is the wall made
     * visible: 42 documents in this workspace, 57 in total, and no query this
     * process can write returns the fifty-eighth.
     *
     * Three decisions worth keeping:
     *
     *   - HEAD, not GET. PostgREST puts the count in `Content-Range` and sends
     *     no body, so counting `app.documents` does not drag every stored
     *     document across the wire to be discarded. It is also why a refusal
     *     here has a status and no message: there is no body to read one from.
     *
     *   - A refusal stays a refusal. `grants` reads its counts through a bare
     *     fetch where a 403 leaves no Content-Range and becomes 0 — which
     *     renders as "allowed, and empty", the one mistake a permissions
     *     screen must not make. The status comes back untouched instead.
     *
     *   - The table list is fixed here rather than taken from an argument.
     *     A caller-supplied name would be a path fragment going straight into
     *     a URL, and this module has no business growing a query builder.
     *
     * Note what this CANNOT tell you, and what the app must therefore say out
     * loud: row-level security does not refuse a select. It filters one. A
     * table reading 0 is either a table you may read that is empty, or one
     * where every row belongs to somebody else — and from out here those are
     * the same answer, deliberately.
     */
    async access(caller) {
      requireCaller(caller);
      const TABLES = [
        "profiles", "workspaces", "memberships",
        "user_settings", "workspace_settings", "user_state",
        "collections", "documents", "tasks",
      ];
      const tables = [];
      for (const name of TABLES) {
        try {
          const r = await fetch(`${supabaseUrl}/rest/v1/${name}?select=*`, {
            method: "HEAD",
            headers: { ...headers(caller), Prefer: "count=exact" },
          });
          const total = (r.headers.get("content-range") || "").split("/")[1];
          tables.push({
            name,
            ok: r.ok,
            status: r.status,
            /* "*" means PostgREST declined to count, not zero rows. */
            rows: r.ok && total && total !== "*" ? Number(total) || 0 : null,
          });
        } catch (e) {
          tables.push({ name, ok: false, status: 0, rows: null, unreachable: e.message });
        }
      }

      /* The membership row itself — the only honest way to answer "may I
         write" without writing something. `user_id` is filtered to the caller
         even though the policy on this table would return every member of
         every workspace they belong to: this is a permissions screen about
         one account, and the co-members are a different question. */
      let memberships = [];
      if (caller.userId) {
        memberships = await rest(
          `memberships?user_id=eq.${caller.userId}&select=workspace_id,role,created_at`,
          { headers: headers(caller) },
        );
        if (!Array.isArray(memberships)) memberships = [];
      }

      /* Soft-deleted documents in the active workspace. `grants` counts every
         row including these; `list` excludes them. Without this number the two
         disagree by exactly the size of the Trash and the app has no way to
         say why. */
      let trashed = null;
      try {
        const r = await fetch(
          `${supabaseUrl}/rest/v1/documents?workspace_id=eq.${caller.workspaceId}` +
          `&deleted_at=not.is.null&select=id`,
          { method: "HEAD", headers: { ...headers(caller), Prefer: "count=exact" } },
        );
        const total = (r.headers.get("content-range") || "").split("/")[1];
        trashed = r.ok && total && total !== "*" ? Number(total) || 0 : null;
      } catch { trashed = null; }

      return { tables, memberships, trashedDocuments: trashed };
    },
  };
}
