/**
 * The workflow library, in Postgres.
 *
 * A workflow is a thing a PERSON owns. It took an afternoon to draw, it is the
 * same on every machine that person signs in from, and losing it because they
 * opened the laptop instead of the desktop is a bug. By the test in
 * `os/lib/data.js` that puts it in `app.documents`, not in a storage domain:
 *
 *     app_id "workflow", kind "graph"
 *     title  the workflow's name
 *     body   {nodes, edges} — the definition, never the picture
 *     meta   {trigger, grant, quarantined, nodes, edges}
 *
 * `meta` carries the counts as well as the trigger because `os.data.list`
 * deliberately does not return `body`. The library list wants to say "9 nodes ·
 * 11 edges" without fetching nine graphs to count them, and that is exactly the
 * job `meta` exists for.
 *
 * ── What is NOT here, and why ───────────────────────────────────────────────
 * Run history stays in the storage domain. A run is something that happened on
 * THIS machine at a wall-clock time, with this machine's shell and this
 * machine's files; carrying it to another laptop would be carrying a claim that
 * is not true there. The same goes for the local mirror below.
 *
 * ── The mirror ──────────────────────────────────────────────────────────────
 * Every write here is followed by a write to the storage domain by the caller.
 * That is not a cache for speed — it is the only way a schedule can fire. A
 * scheduled run happens with nobody present, and every method here needs
 * `caller.jwt`, which only exists while somebody is signed in. So the graph a
 * schedule will execute is mirrored locally at the moment a person saves or
 * approves it, and the scheduler reads the mirror. Postgres is where the
 * library lives; the mirror is what the machine can still run at 06:00.
 *
 * @module @magna/app-workflow/library
 */

/** Which app owns these rows, and which flavour of document they are. */
const APP_ID = "workflow";
const KIND = "graph";

/**
 * @param os the OS handle. `os.data` is null on a deployment with no database,
 *           and that is a supported deployment — the caller falls back to the
 *           storage domain rather than failing to open the app.
 * @returns the library, or null when there is no database at all.
 */
export function createLibrary(os) {
  if (!os || !os.data) return null;
  const data = os.data;

  /** Signed in, with a workspace chosen. Anything less cannot reach a row. */
  function usable(caller) {
    return !!(caller && caller.jwt && caller.workspaceId);
  }

  /**
   * A stored row, as the rest of this package understands a workflow.
   *
   * `created_at`/`updated_at` arrive as ISO strings and everything downstream —
   * the sort in `list`, the fingerprint comparison, the run record — works in
   * epoch milliseconds. Converting here rather than at four call sites is the
   * difference between one place to get it wrong and four.
   */
  function toWorkflow(doc) {
    const body = doc.body || {};
    const meta = doc.meta || {};
    return {
      id: doc.id,
      name: doc.title || "Untitled workflow",
      nodes: Array.isArray(body.nodes) ? body.nodes : [],
      edges: Array.isArray(body.edges) ? body.edges : [],
      trigger: meta.trigger || null,
      grant: meta.grant || null,
      quarantined: !!meta.quarantined,
      created: Date.parse(doc.created_at) || Date.now(),
      modified: Date.parse(doc.updated_at) || Date.now(),
    };
  }

  /** The other direction. `meta` is everything a list needs and `body` is not. */
  function toDocument(wf) {
    return {
      title: String(wf.name || "Untitled workflow").slice(0, 300),
      kind: KIND,
      body: { nodes: wf.nodes || [], edges: wf.edges || [] },
      meta: {
        trigger: wf.trigger || null,
        grant: wf.grant || null,
        quarantined: !!wf.quarantined,
        nodes: (wf.nodes || []).length,
        edges: (wf.edges || []).length,
      },
    };
  }

  return {
    usable,

    /**
     * Every workflow in the active workspace, newest first.
     *
     * Reads `meta` only. A workspace with forty workflows would otherwise pull
     * forty graphs across the wire to render forty rows of "9 nodes".
     */
    async list(caller) {
      const { documents } = await data.list(caller, APP_ID, { kind: KIND });
      return (documents || []).map((d) => {
        const meta = d.meta || {};
        return {
          id: d.id,
          name: d.title || "Untitled workflow",
          nodes: Number(meta.nodes) || 0,
          edges: Number(meta.edges) || 0,
          trigger: meta.trigger ? meta.trigger.kind : null,
          triggerOn: !!(meta.trigger && meta.trigger.enabled),
          granted: !!meta.grant,
          quarantined: !!meta.quarantined,
          modified: Date.parse(d.updated_at) || 0,
        };
      });
    },

    /** One workflow, whole. Throws the same "does not exist, or is not yours"
        the accessor throws — the id is never an existence oracle. */
    async read(caller, id) {
      return toWorkflow(await data.read(caller, id));
    },

    async create(caller, wf) {
      const made = await data.create(caller, APP_ID, toDocument(wf));
      return toWorkflow(made);
    },

    async update(caller, id, wf) {
      const back = await data.update(caller, id, toDocument(wf));
      /* PostgREST answers a PATCH that matched nothing with an empty array, not
         an error. Re-reading turns "you edited a row you cannot see" into the
         same honest failure a read gives, instead of a save that reports
         success and changed nothing. */
      return back ? toWorkflow(back) : this.read(caller, id);
    },

    /** Soft delete, so the row can come back. */
    remove: (caller, id) => data.remove(caller, id),

    async rename(caller, id, name) {
      const back = await data.update(caller, id, { title: String(name || "").slice(0, 300) });
      return back ? toWorkflow(back) : this.read(caller, id);
    },

    async search(caller, q) {
      const { hits } = await data.search(caller, APP_ID, q);
      return (hits || []).filter((h) => h.kind === KIND);
    },
  };
}
