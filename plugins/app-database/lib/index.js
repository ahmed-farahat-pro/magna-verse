import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { z } from "zod";

/**
 * Database — what this account can actually see, and what it may actually do.
 *
 * The window it replaces was a demo. It drew three connections that were never
 * opened (`PostgreSQL · magna-prod`, `Redis · cache`, `Qdrant · brain-vectors`),
 * eleven tables of string literals, a SQL box whose Run always printed
 * "6 rows · 41 ms", and a footer reading "read-only role" under rows no role
 * had ever been checked against. Every one of those is a claim about
 * permissions, and all of them were typed by hand.
 *
 * So this app makes exactly the opposite bet: it shows nothing it did not get
 * back from a query, made with the signed-in user's own token, and it labels
 * every line with how it knows. Where it cannot know, it says so rather than
 * filling the gap — an empty cell is a fact and an invented one is a lie that
 * looks like a feature.
 *
 * ── The one rule this whole app exists to make visible ──────────────────────
 * Row-level security decides. Not this window, not `os.data`, and not the
 * `where workspace_id = ?` in any handler — those are conveniences, and a
 * convenience is one forgotten line away from being absent. The policies in
 * supabase/migrations run inside the database on every row of every query, for
 * every client, including a psql session that has never heard of this desktop.
 *
 * ── Reads are probed. Writes are not. ──────────────────────────────────────
 * A read capability is tested by reading: the select either comes back or it
 * does not, and nothing changes either way. A write capability cannot be
 * tested the same way — an app that proves it can delete by deleting is not a
 * diagnostic, it is a bug with a nice icon. So writes are answered from the
 * two things that decide them: the policy predicate, transcribed below from
 * the migration that created it, and this account's own membership row read
 * from `app.memberships`. The UI never shows a write verdict without showing
 * both.
 *
 * @module @magna/app-database
 */

export const name = "magna-app-database";

/* `storageDomain` is here for the machine-local half only — which tab was open
   — and for the deployment that has no database at all. Everything that
   belongs to a PERSON is in Postgres, reached through os.data as that person. */
export const inject = ["magnaOS", "storageDomain"];

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * The policies, transcribed from the migrations that created them.
 *
 * Transcribed, and therefore capable of drifting: the database is the
 * authority and this is a copy of it in a comment. That is stated in the UI
 * next to every predicate, along with the file it came from, so a reader can
 * check rather than trust. It is still worth having — a verdict with no
 * predicate beside it is exactly the "read-only role" label this app deleted.
 *
 * `my()` is shorthand for the real predicate:
 *     workspace_id = any ((select app.my_workspaces())::uuid[])
 * which is written out in full in the first entry so it appears at least once
 * exactly as the database has it.
 */
const MY = "workspace_id = any ((select app.my_workspaces())::uuid[])";
const POLICY = {
  documents: {
    file: "20260821090000_app_documents.sql",
    what: "Everything the apps store: docs, notes, decks, sheets, saved requests, workflows.",
    select: MY,
    insert: MY,
    update: MY,
    delete: MY,
    /* Worth surfacing rather than smoothing over: these four policies check
       MEMBERSHIP and never role. A viewer can write here. That is a property
       of the schema, not of this window, and hiding it would make the window
       wrong in the direction that matters. */
    note: "Role is not consulted. Every member of the workspace may write, including a viewer.",
  },
  tasks: {
    file: "20260821090000_app_documents.sql",
    what: "Tasks, with where each one came from — you, a meeting, Jira, or the agent.",
    select: MY, insert: MY, update: MY, delete: MY,
    note: "Same four policies as documents, for the same reason: one rule to get right.",
  },
  collections: {
    file: "20260820100400_collections.sql",
    what: "The folder tree the apps file things into.",
    select: MY, insert: MY, update: MY, delete: MY,
    note: "One read policy and one for-all policy, both on membership.",
  },
  workspaces: {
    file: "20260820100300_rls.sql",
    what: "The workspaces themselves.",
    select: "app.is_member(id)",
    insert: "owner_id = auth.uid()",
    update: "owner_id = auth.uid()",
    delete: "owner_id = auth.uid()",
    note: "Reading needs membership. Changing needs ownership — a different column from your membership role.",
  },
  memberships: {
    file: "20260820100300_rls.sql",
    what: "Who belongs to which workspace, and in what role.",
    select: "app.is_member(workspace_id)",
    insert: "the workspace's owner_id = auth.uid()",
    update: "the workspace's owner_id = auth.uid()",
    delete: "the workspace's owner_id = auth.uid()",
    note: "Reads go through app.is_member() rather than querying this table, or the policy would recurse forever.",
  },
  profiles: {
    file: "20260820100300_rls.sql",
    what: "Names and emails. No passwords: those are GoTrue's bcrypt hashes and this schema never copies them.",
    select: "id = auth.uid(), or you share a workspace with them",
    insert: "no policy — only the signup trigger writes here",
    update: "id = auth.uid()",
    delete: "no policy",
  },
  user_settings: {
    file: "20260820100300_rls.sql",
    what: "Your own preferences. No workspace in it.",
    select: "user_id = auth.uid()", insert: "user_id = auth.uid()",
    update: "user_id = auth.uid()", delete: "user_id = auth.uid()",
  },
  user_state: {
    file: "20260820100300_rls.sql",
    what: "Your own last-used state, per person rather than per machine.",
    select: "user_id = auth.uid()", insert: "user_id = auth.uid()",
    update: "user_id = auth.uid()", delete: "user_id = auth.uid()",
  },
  workspace_settings: {
    file: "20260820100300_rls.sql",
    what: "Settings shared by everyone in the workspace.",
    select: "app.is_member(workspace_id)",
    insert: "your membership role is owner or admin",
    update: "your membership role is owner or admin",
    delete: "your membership role is owner or admin",
    note: "The only tables in this schema where the ROLE decides, rather than membership alone.",
  },
};

/* Which tab was open, and which app's rows were showing.
   This is the whole of what this app keeps on the machine, and it passes the
   test in os/lib/data.js: losing it when you switch laptops is not a bug. */
const View = z.object({
  tab: z.string().default("may"),
  app: z.string().default(""),
});

/* Lowercase and underscores only — the domain-name regex is /^[a-z][a-z0-9_]*$/. */
const SPEC = {
  name: "magna_db",
  version: 1,
  tables: { view: { valueSchema: View } },
};

/** One key: there is one window's worth of view state, not one per anything. */
const VIEW_KEY = "view";

export async function apply(ctx) {
  const os = ctx.magnaOS;

  let domain = null;
  try { domain = await ctx.storageDomain.open(SPEC); }
  catch (e) { console.error("[app-database] durable storage unavailable: " + e.message); }
  const table = domain ? domain.table("view") : null;
  /* The fallback is deliberate and matches every sibling app: a profile that
     composes no storage backend still opens a usable window, it just forgets
     which tab you were on. */
  let memView = { tab: "may", app: "" };

  ctx.effect(() => () => { if (domain) domain.close().catch(() => {}); },
    "app-database: close storage domain");

  function readView() {
    const v = table ? table.get(VIEW_KEY) : memView;
    return { tab: (v && v.tab) || "may", app: (v && v.app) || "" };
  }

  async function writeView(next) {
    const v = { tab: String(next.tab || "may").slice(0, 24), app: String(next.app || "").slice(0, 64) };
    if (table) await table.put(VIEW_KEY, v); else memView = v;
    return v;
  }

  /* ---- the report ---------------------------------------------------------
     One command builds the whole picture, because every panel in the window is
     a different view of the same answer and two half-answers taken a second
     apart would not add up. It is also why this app does NOT poll: a report is
     a dozen round trips to PostgREST, and a window that re-asks every two
     seconds turns a permissions screen into a load generator. The client shows
     when the report was taken and offers to take another. */

  /**
   * The deployment with no database.
   *
   * `os.data` is null when SUPABASE_URL is unset, and the honest thing to show
   * then is not an error and not an empty grants table — it is the truth that
   * there are no grants at all. Nothing here is protected by anything.
   */
  function noDatabase() {
    return {
      store: "domain",
      at: Date.now(),
      identity: null,
      activeWorkspace: null,
      workspaces: [],
      tables: [],
      may: [
        {
          q: "Everything, and so can anyone else with the file.",
          verdict: "unknown",
          how: "There is no database in this deployment, so there is no row-level security, " +
               "no workspace and no membership. Every app keeps its data in a JSON file under " +
               "~/.dsh/storages on this machine, and a file has no policies.",
          policy: null,
        },
      ],
      byApp: [],
      tasks: { count: 0, rows: [] },
      apps: os.apps().map((a) => ({ id: a.id, name: a.name })),
      notes: [
        "SUPABASE_URL is not set, so os.data is null and this window has nothing to ask.",
        "Run scripts/db-up.sh and restart the harness to get a database, a workspace and policies.",
        "Until then the desktop is single-user by construction: same laptop, same files, no second person to keep out.",
      ],
    };
  }

  /**
   * Ask the database everything, as the caller.
   *
   * Note the order of the two calls at the top. `grants` answers "how much of
   * this workspace is mine"; `access` answers "what does the database hand
   * back when nobody filters by workspace at all". Showing one without the
   * other is how a permissions screen ends up reassuring rather than
   * informative.
   */
  async function report(caller) {
    const data = os.data;
    if (!data) return noDatabase();
    if (!caller || !caller.jwt) {
      throw new Error("This window reads the database as YOU, so it needs your session. Sign in again.");
    }

    const [grants, access] = await Promise.all([data.grants(caller), data.access(caller)]);

    const roleOf = new Map((access.memberships || []).map((m) => [m.workspace_id, m.role]));
    const workspaces = (grants.workspaces || []).map((w) => ({
      id: w.id,
      name: w.name,
      role: roleOf.get(w.id) || null,
      active: w.id === grants.activeWorkspace,
    }));
    const role = roleOf.get(grants.activeWorkspace) || null;
    const member = Boolean(role);

    /* The read probes.

       `access` already ran a counting select against every table with this
       caller's token, so the documents entry IS the probe — a select that
       either answered or did not. Tasks get a second, heavier one through the
       same accessor every other app uses, because those rows are shown below
       and a count would not produce them. */
    const docsProbe = access.tables.filter((t) => t.name === "documents")[0] ||
      { ok: false, status: 0, rows: null };
    let readTasks = { ok: false, rows: 0, error: null };
    let taskRows = [];
    try {
      const r = await data.tasks(caller, {});
      taskRows = r.tasks || [];
      readTasks = { ok: true, rows: taskRows.length, error: null };
    } catch (e) { readTasks = { ok: false, rows: 0, error: e.message }; }

    /* ---- per-app storage ----
       One list() per installed app, in parallel. `list` is workspace-scoped
       and excludes soft-deleted rows, which is exactly what "how much does
       this app hold" means — and it is also why the reconciliation below
       exists, because `grants` counts trashed rows and this does not. */
    const apps = os.apps().map((a) => ({ id: a.id, name: a.name }));
    const byApp = (await Promise.all(apps.map(async (a) => {
      try {
        const r = await data.list(caller, a.id, { limit: 500 });
        const docs = r.documents || [];
        return {
          appId: a.id,
          name: a.name,
          installed: true,
          count: docs.length,
          /* 500 is the accessor's ceiling. At the ceiling the count is a floor,
             not a total, and the UI must not round it up into a fact. */
          capped: docs.length >= 500,
          docs: docs.slice(0, 40).map((d) => ({
            id: d.id, title: d.title, kind: d.kind, updated_at: d.updated_at,
          })),
        };
      } catch (e) {
        return { appId: a.id, name: a.name, installed: true, count: null, capped: false, docs: [], error: e.message };
      }
    }))).filter((a) => a.count === null || a.count > 0 || a.error);

    const totalDocs = grants.counts ? grants.counts.documents : null;
    const trashed = access.trashedDocuments;
    const accounted = byApp.reduce((n, a) => n + (a.count || 0), 0);
    /* Documents whose app_id matches no installed app. Not a rounding error —
       the schema says outright that a document outlives the plugin that made
       it, so this number is the point rather than a discrepancy to hide. */
    const orphaned = (totalDocs != null && trashed != null)
      ? Math.max(0, totalDocs - trashed - accounted)
      : null;

    /* ---- what they may do ----
       Every entry carries its own evidence in `how`, and every `how` begins by
       saying which kind of evidence it is: a select that ran, or a policy
       predicate plus a membership row. That distinction is the difference
       between a measurement and a reading of the rules, and it is never left
       for the reader to infer. */
    const otherWorkspaces = workspaces.length - 1;
    const visibleDocs = docsProbe.rows;
    const may = [
      {
        q: "Read every document in this workspace",
        verdict: docsProbe.ok ? "yes" : "no",
        how: docsProbe.ok
          ? "Probed. A select ran against app.documents with your token and the database answered " +
            docsProbe.status + " — " +
            (totalDocs == null ? "the count came back with it" : totalDocs + " rows in this workspace") +
            ", plus one select per installed app for the breakdown below."
          : "Probed, and the database answered " + docsProbe.status +
            ". That is a missing grant or a dead token, not row-level security — RLS returns fewer rows, never a refusal.",
        table: "documents", op: "select",
      },
      {
        q: "Create, change and delete documents here",
        verdict: member ? "yes" : "no",
        how: member
          ? "Not probed — proving a delete means deleting something. The three write policies check " +
            "membership and nothing else, and your membership row exists with the role " + role + "."
          : "You have no membership row for this workspace, so all four policies refuse.",
        table: "documents", op: "insert",
      },
      {
        q: "Read and change tasks",
        verdict: readTasks.ok ? (member ? "yes" : "no") : "no",
        how: readTasks.ok
          ? "The read was probed and returned " + readTasks.rows + " rows. The write is not probed: " +
            "same membership policies as documents" + (member ? ", and you are a member." : ", and you are not a member.")
          : "Probed, and refused: " + readTasks.error,
        table: "tasks", op: "select",
      },
      {
        q: "Rename or delete this workspace",
        verdict: role === "owner" ? "yes" : "no",
        how: role === "owner"
          ? "Your membership row says owner. The policy checks app.workspaces.owner_id, which is a " +
            "different column this window cannot read — for a workspace created by the signup trigger " +
            "they are the same person, but the database checks the column, not the role."
          : "The policy needs app.workspaces.owner_id to be you. Your membership row says " +
            (role || "nothing at all") + ".",
        table: "workspaces", op: "update",
      },
      {
        q: "Add or remove people in this workspace",
        verdict: role === "owner" ? "yes" : "no",
        how: role === "owner"
          ? "Membership rows are managed by the workspace owner, and your role is owner."
          : "Only the workspace's owner may write app.memberships. Your role is " + (role || "none") + ".",
        table: "memberships", op: "insert",
      },
      {
        q: "Change settings that everyone in the workspace shares",
        verdict: (role === "owner" || role === "admin") ? "yes" : "no",
        how: (role === "owner" || role === "admin")
          ? "app.workspace_settings is the one place where the ROLE decides, and yours is " + role + "."
          : "That policy wants owner or admin. Your role is " + (role || "none") +
            ", so you may read those settings and not change them.",
        table: "workspace_settings", op: "update",
      },
      {
        q: "See a document belonging to a workspace you are not in",
        verdict: "no",
        how: "There is no query this window could make that returns one. app.documents was counted with " +
             "no workspace filter at all and the database returned " +
             (visibleDocs == null ? "only what your policies allow" : visibleDocs + " rows") +
             " — the total across the " + workspaces.length +
             (workspaces.length === 1 ? " workspace you belong to." : " workspaces you belong to.") +
             " The filter is not in the query; it is in the table.",
        table: "documents", op: "select",
      },
      {
        q: "Read another person's profile",
        verdict: "yes",
        how: "Only where you share a workspace with them — that is what the co-member policy says, and " +
             "it is why member lists can show names instead of uuids. Your own row is always readable.",
        table: "profiles", op: "select",
      },
      {
        q: "Read anyone else's personal settings",
        verdict: "no",
        how: "app.user_settings and app.user_state key on auth.uid() directly. There is no workspace in " +
             "them, so nobody's role reaches them — not an owner's, not an admin's.",
        table: "user_settings", op: "select",
      },
    ];

    return {
      store: "postgres",
      at: Date.now(),
      identity: { userId: caller.userId, email: caller.email },
      activeWorkspace: grants.activeWorkspace,
      role,
      workspaces,
      otherWorkspaces,
      /* Two counts per table, and they answer different questions: `rows` is
         everything RLS lets this account see anywhere, `inWorkspace` is what
         os.data.grants counted here. */
      tables: access.tables.map((t) => ({
        ...t,
        inWorkspace: grants.counts && t.name in grants.counts ? grants.counts[t.name] : null,
        policy: POLICY[t.name] || null,
      })),
      may,
      byApp,
      storage: { total: totalDocs, accounted, trashed, orphaned },
      tasks: {
        count: taskRows.length,
        rows: taskRows.slice(0, 60).map((t) => ({
          id: t.id, title: t.title, status: t.status, priority: t.priority,
          source: t.source, due_at: t.due_at, external_url: t.external_url,
        })),
      },
      apps,
      notes: [
        "Every number here came back from a query made with your own access token.",
        "The same queries with somebody else's token return their rows, and this window has no way to ask for yours.",
      ],
    };
  }

  async function invoke(command, args, caller) {
    switch (command) {
      case "report":
        return report(caller);

      /* The view state, and nothing else, kept on this machine. */
      case "view":
        return readView();

      case "remember":
        return writeView(args || {});

      default:
        throw new Error('database: unknown command "' + command + '"');
    }
  }

  /* ---- registration ------------------------------------------------------
     No `contributes.tools`, on purpose. A tool executes for the MODEL, and the
     model has no access token — `os.data` refuses without one, as it should.
     A db_grants tool could therefore only ever answer for nobody, and an
     agent-facing permissions tool that reports "not signed in" is worse than
     no tool: it invites the model to conclude the user has no access. If the
     agent ever gets a delegated token, this is where the tool goes. */
  os.registerApp({
    id: "db",
    name: "Database",
    publisher: "Magna",
    version: "0.1.0",
    pkg: "@magna/app-database",
    icon: "i-db",
    tile: "g-db",
    window: { w: 1000, h: 660, minW: 620, minH: 420, multi: false },
    placement: { dock: true, desktop: true, order: 45 },
    aliases: ["db", "database", "data", "rows", "permissions", "grants", "rls", "access"],
    permissions: { grant: ["data:read"], deny: ["data:write", "fs:write", "net:egress"] },
    contributes: {
      tools: [],
      commands: ["report", "view", "remember"],
      /* `report` and `view` only read. `remember` writes the machine-local tab,
         and a tab change is a thing a person did — small, but not noise, and it
         happens at human speed rather than on a timer. */
      readOnly: ["report", "view"],
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  console.log("[app-database] layer 3 registered - 3 commands, 0 tools");
}
