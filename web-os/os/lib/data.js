/**
 * App data — a client for the FastAPI backend.
 *
 * This file used to hold 400 lines of PostgREST queries: the URLs, the profile
 * headers, the soft-delete rule, the Jira upsert, the permissions screen. All of
 * that is `backend/app/routers/data.py` now, in Python, with tests.
 *
 * What is left is the seam. Eight plugins call `os.data.list(caller, appId)` and
 * friends, in-process, and that surface is unchanged — the argument order, the
 * return shapes and the error messages are the same, so not one plugin was
 * touched. Only where the work happens moved.
 *
 * ── Why a client and not a second implementation ────────────────────────────
 * Because two implementations of the same rules is how they drift, and these
 * rules are the ones that decide who can read whose documents. There is exactly
 * one place that knows a workspace comes from the session, one place that knows
 * `deleted_at` is a soft delete, and one place that knows `on_conflict` turns a
 * re-import into an update instead of a duplicate. That place is Python.
 *
 * ── The caller travels as headers ───────────────────────────────────────────
 * A plugin runs inside the harness and holds a caller it was handed — it has no
 * session cookie and never will. So identity is relayed as `X-Magna-*`, which
 * the backend accepts ONLY from a loopback peer. The JWT is checked where it
 * matters: PostgREST verifies it against the database's own key on every
 * request, so a forged header buys nothing.
 *
 * @module @magna/os/data
 */

/** A body larger than this is a mistake, not a document. Checked here as well
 *  as in Python so a plugin gets a synchronous, local error rather than a round
 *  trip that ends in a 413. */
const MAX_BODY = 4 * 1024 * 1024;

export function createData(opts) {
  const base = (opts.apiUrl || process.env.MAGNA_API_URL || "http://127.0.0.1:3080")
    .replace(/\/+$/, "");
  const mount = opts.mount || "/desktop";

  function requireCaller(caller) {
    if (!caller || !caller.jwt) throw new Error("not signed in");
    if (!caller.workspaceId) throw new Error("no active workspace");
    return caller;
  }

  function headers(caller) {
    return {
      "content-type": "application/json",
      "x-magna-jwt": caller.jwt,
      "x-magna-user": caller.userId || "",
      "x-magna-email": caller.email || "",
      "x-magna-workspace": caller.workspaceId || "",
    };
  }

  /**
   * One call to the backend.
   *
   * A refusal comes back as the backend's own message rather than a status
   * code: those messages were written for a person ("Your session has expired.
   * Sign in again.") and a plugin surfacing "HTTP 401" instead would be
   * throwing away the useful half.
   */
  async function call(caller, method, path, body) {
    requireCaller(caller);
    let r;
    try {
      r = await fetch(base + mount + "/__os/data" + path, {
        method,
        headers: headers(caller),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      /* The backend is the thing that holds every app's documents, so "it is
         not running" has to be said plainly. An ECONNREFUSED surfaced raw
         reads like a bug in whichever app happened to ask first. */
      throw new Error(
        "The backend is not reachable, so nothing can be read or saved. " +
        "Start it with `bash harness/scripts/api.sh start`. (" + e.message + ")",
      );
    }
    const text = await r.text();
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch { payload = { error: text }; }
    if (!r.ok) throw new Error((payload && payload.error) || "the backend refused that request");
    return payload;
  }

  const q = (params) =>
    "?" + Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v))
      .join("&");

  return {
    async list(caller, appId, opts2 = {}) {
      return call(caller, "GET", "/documents" + q({
        app_id: appId, kind: opts2.kind, limit: opts2.limit,
      }));
    },

    async read(caller, id) {
      const r = await call(caller, "GET", "/documents/" + encodeURIComponent(id));
      return r.document;
    },

    async create(caller, appId, doc = {}) {
      const body = doc.body ?? {};
      if (JSON.stringify(body).length > MAX_BODY) throw new Error("That document is too large to store.");
      const r = await call(caller, "POST", "/documents", {
        app_id: appId,
        kind: doc.kind || "document",
        title: doc.title || "Untitled",
        body,
        meta: doc.meta || {},
      });
      return r.document;
    },

    async update(caller, id, patch = {}) {
      /* An empty patch is a no-op, answered here rather than by a round trip.
         Six of the eight callers pass whatever changed, which is regularly
         nothing. */
      if (!Object.keys(patch).length) return null;
      if (patch.body !== undefined && JSON.stringify(patch.body).length > MAX_BODY) {
        throw new Error("That document is too large to store.");
      }
      const r = await call(caller, "PATCH", "/documents/" + encodeURIComponent(id), patch);
      return r.document;
    },

    /** Soft delete, so Trash can actually restore. */
    async remove(caller, id) {
      await call(caller, "DELETE", "/documents/" + encodeURIComponent(id));
      return { deleted: id };
    },

    async restore(caller, id) {
      await call(caller, "POST", "/documents/" + encodeURIComponent(id) + "/restore");
      return { restored: id };
    },

    async search(caller, appId, term, limit = 40) {
      if (!String(term || "").trim()) return { hits: [] };
      return call(caller, "GET", "/search" + q({ app_id: appId, q: term, limit }));
    },

    async tasks(caller, filter = {}) {
      return call(caller, "GET", "/tasks" + q({
        status: filter.status, source: filter.source,
        open_only: filter.open ? "true" : undefined,
      }));
    },

    async addTask(caller, t = {}) {
      const r = await call(caller, "POST", "/tasks", t);
      return r.task;
    },

    async updateTask(caller, id, patch = {}) {
      if (!Object.keys(patch).length) return null;
      const r = await call(caller, "PATCH", "/tasks/" + encodeURIComponent(id), patch);
      return r.task;
    },

    async upsertExternal(caller, list = []) {
      if (!list.length) return { upserted: 0 };
      return call(caller, "POST", "/tasks/import", { tasks: list });
    },

    async grants(caller) { return call(caller, "GET", "/grants"); },
    async access(caller) { return call(caller, "GET", "/access"); },
  };
}
