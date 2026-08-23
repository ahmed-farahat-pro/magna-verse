import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { z } from "zod";
import {
  Engine, FORMATS, FUNCTION_NAMES, colName, colIndex, formatValue,
  isErr, isFormat, parseDateToSerial, parseRef, refOf, remapRows, trimNumber,
} from "./formula.js";
import { parseCsv, toCsv } from "./csv.js";

/**
 * Sheets — a layer-3 app plugin, and now actually a spreadsheet.
 *
 * ── What this used to be ───────────────────────────────────────────────────
 * Eight columns by twenty-four rows, fixed. Every cell a string. No formulas —
 * while this very docstring promised "a formula the agent writes and a cell the
 * user types land in the same store". Half of that sentence was true. A grid of
 * strings addressed by A1 is a table with delusions of arithmetic; the thing
 * that makes a spreadsheet a spreadsheet is that a cell can be DERIVED, and
 * that changing one number moves everything that depended on it.
 *
 * So: `formula.js` holds a real language — tokenizer, recursive-descent parser,
 * dependency graph, cycle report — and this file holds the app around it.
 *
 * ── Where a sheet lives now ────────────────────────────────────────────────
 * In Postgres, as one `app.documents` row per sheet, scoped to a workspace by
 * row-level security. The storage domain it replaces was a JSON file under
 * ~/.dsh with no user in it and no workspace: two people on one deployment
 * shared one grid, and the same person on a second laptop had none of their
 * work. That file remains as the fallback, because a developer running this
 * with no database must still get a working app — and the UI says which of the
 * two is in use rather than letting people find out by losing something.
 *
 * The one thing that stays machine-local is which sheet was last open. Losing
 * that when you switch laptops is not a bug; losing the sheet is.
 *
 * ── Why the body is one jsonb document and not a row per cell ──────────────
 * A row per cell is the right shape for a database and the wrong shape for
 * this: recomputing a formula needs the WHOLE sheet in memory anyway, so a
 * hundred round trips to assemble what one round trip already has is latency
 * bought with nothing. One document also means one atomic write, so a sheet
 * cannot be half-saved. The cost is write amplification — a committed cell
 * rewrites the body — and the caps below keep that bounded. The client only
 * writes on COMMIT, never per keystroke, so this is one PATCH per finished
 * edit, not one per character.
 *
 * @module @magna/app-sheets
 */

export const name = "magna-app-sheets";
export const inject = ["magnaOS", "tools", "storageDomain"];

const HERE = dirname(fileURLToPath(import.meta.url));

/** What a brand-new sheet opens as — the shape this app shipped with. */
const DEFAULT_COLS = 8;
const DEFAULT_ROWS = 24;

/* Growth caps. Not arbitrary:
   - 52 columns is A..AZ, the point past which the two-letter header stops
     being readable at a glance and a person wants a database instead.
   - 2,000 rows and 20,000 populated cells keep the serialised body around
     600 KB, comfortably under the 4 MB `os.data` refuses at — so a sheet is
     rejected by a message that names the limit rather than by the database. */
const MAX_COLS = 52;
const MAX_ROWS = 2000;
const MAX_CELLS = 20000;

/* How long a loaded sheet may be served from memory before it is re-read.
   Every command in this process writes through the same cache, so this only
   matters when a SECOND process changed the row — another person in the same
   workspace. Polling reads pass a longer age; anything that is about to write
   passes zero. */
const CACHE_MS = 1200;
const PEEK_MS = 4000;

/* The legacy table. Left declared and left populated: it is the only copy of
   whatever was in the old fixed grid, and the migration below reads it once.
   Note the domain VERSION is unchanged — a medium stamped with a different
   version is rejected at open, which would turn an upgrade into silent data
   loss for exactly the users who have no database to fall back on. */
const Cell = z.object({ ref: z.string(), value: z.string().default("") });

/* A sheet in the local fallback store.
   `body` and `meta` are JSON STRINGS rather than nested objects on purpose: the
   domain validates with zod at the durable boundary, and a schema loose enough
   to accept an arbitrary cell map is a schema that accepts anything — all of
   the cost of validation and none of the benefit. A string is honestly opaque. */
const LocalSheet = z.object({
  id: z.string(),
  title: z.string().default("Untitled"),
  body: z.string().default("{}"),
  meta: z.string().default("{}"),
  created_at: z.string(),
  updated_at: z.string(),
});

/** Machine-local scraps: which sheet was open, whether the migration ran. */
const UiState = z.object({ key: z.string(), value: z.string().default("") });

const SPEC = {
  name: "magna_sheets",
  version: 1,
  tables: {
    cells: { valueSchema: Cell },
    sheets: { valueSchema: LocalSheet },
    ui: { valueSchema: UiState },
  },
};

/* ---- the sheet body -------------------------------------------------------
   One place that decides what a stored body means, so a row written by an
   older version of this app, by the agent, or by hand in psql still opens. */

/**
 * Coerce whatever is in `body` into the shape the rest of this file assumes.
 *
 * Deliberately forgiving except about one thing: the dimensions are widened to
 * cover every cell that actually has content. A body whose `cols` lost track of
 * its own data would render as an empty sheet, which is the difference between
 * a display bug and apparent data loss.
 */
function normaliseBody(raw) {
  const b = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};

  const cells = {};
  const src = b.cells && typeof b.cells === "object" ? b.cells : {};
  let maxC = 0;
  let maxR = 0;
  for (const k of Object.keys(src)) {
    const p = parseRef(k);
    if (!p) continue;
    const v = src[k];
    if (v == null || v === "") continue;
    cells[refOf(p.c, p.r)] = String(v);
    if (p.c > maxC) maxC = p.c;
    if (p.r > maxR) maxR = p.r;
  }

  const formats = {};
  const fsrc = b.formats && typeof b.formats === "object" ? b.formats : {};
  for (const k of Object.keys(fsrc)) {
    const p = parseRef(k);
    if (p && isFormat(fsrc[k]) && fsrc[k] !== "general") formats[refOf(p.c, p.r)] = fsrc[k];
  }

  const colFormats = {};
  const csrc = b.colFormats && typeof b.colFormats === "object" ? b.colFormats : {};
  for (const k of Object.keys(csrc)) {
    const c = colIndex(k);
    if (c >= 0 && isFormat(csrc[k]) && csrc[k] !== "general") colFormats[colName(c)] = csrc[k];
  }

  const cols = clamp(Math.max(Number(b.cols) || DEFAULT_COLS, maxC + 1), 1, MAX_COLS);
  const rows = clamp(Math.max(Number(b.rows) || DEFAULT_ROWS, maxR + 1), 1, MAX_ROWS);
  const currency = typeof b.currency === "string" ? b.currency.slice(0, 4) : "$";

  return { cols, rows, cells, formats, colFormats, currency };
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.trunc(n)));

/** The format that applies to a cell: its own, then its column's, then general. */
function formatAt(body, c, r) {
  return body.formats[refOf(c, r)] || body.colFormats[colName(c)] || "general";
}

/**
 * Which cells the engine must treat as text.
 *
 * The text format is the one format that is not merely cosmetic: a cell marked
 * text is never a number and never a formula, which is the only way "007" and
 * "+44 20..." survive being typed. Only cells that HAVE content need listing,
 * so a text-formatted empty column costs nothing.
 */
function textRefs(body) {
  const out = [];
  for (const ref of Object.keys(body.cells)) {
    const p = parseRef(ref);
    if (p && formatAt(body, p.c, p.r) === "text") out.push(ref);
  }
  return out;
}

/** The summary a list can show without downloading the body. */
function metaOf(body) {
  let cells = 0;
  let formulas = 0;
  for (const ref of Object.keys(body.cells)) {
    cells++;
    if (body.cells[ref][0] === "=" && formatAt(body, parseRef(ref).c, parseRef(ref).r) !== "text") formulas++;
  }
  return { cells, formulas, cols: body.cols, rows: body.rows };
}

/** A worked example rather than an empty grid — it has to demonstrate formulas. */
function seedBody() {
  return normaliseBody({
    cols: DEFAULT_COLS,
    rows: DEFAULT_ROWS,
    cells: {
      A1: "Item", B1: "Qty", C1: "Unit", D1: "Total",
      A2: "Keyboard", B2: "3", C2: "89.5", D2: "=B2*C2",
      A3: "Monitor", B3: "2", C3: "245", D3: "=B3*C3",
      A4: "Cable", B4: "12", C4: "7.25", D4: "=B4*C4",
      A6: "Subtotal", D6: "=SUM(D2:D4)",
      A7: "Average unit price", D7: "=AVG(C2:C4)",
      A8: "Cheapest", D8: "=MIN(C2:C4)",
      A9: "Lines", D9: "=COUNT(B2:B4)",
      A11: "Budget check", D11: '=IF(D6>1000,"over budget","within budget")',
      A13: "Edit any number above and every total below it recalculates.",
    },
    colFormats: { C: "currency", D: "currency" },
    formats: { D9: "integer", D11: "general" },
  });
}

export async function apply(ctx) {
  const os = ctx.magnaOS;

  /* The local fallback. Opening it is allowed to fail: a profile that composes
     no storage backend should still open a usable Sheets window and forget,
     rather than fail to mount. */
  let domain = null;
  try { domain = await ctx.storageDomain.open(SPEC); }
  catch (e) { console.error("[app-sheets] durable storage unavailable: " + e.message); }

  const localSheets = domain ? domain.table("sheets") : null;
  const localUi = domain ? domain.table("ui") : null;
  const legacyCells = domain ? domain.table("cells") : null;

  /* Used only when there is no domain at all. Not a cache — the actual store,
     for a deployment that has neither Postgres nor a storage backend. */
  const memSheets = new Map();
  const memUi = new Map();

  ctx.effect(() => () => { if (domain) domain.close().catch(() => {}); }, "app-sheets: close storage domain");

  /* ---- who we are acting for ---------------------------------------------

     `os.data` is null without a database, and every one of its methods takes
     the caller FIRST — never a workspace id out of a request body, which is a
     workspace id a caller can forge. A browser invoke arrives with one, derived
     from the session cookie by the OS.

     An AGENT invoke does not. `os_invoke` and the tools below pass
     `{actor:"agent"}` and nothing else, because a harness agent session carries
     no user identity — there is no field to read. So the app remembers the last
     authenticated caller to reach it and the agent acts as that caller: the
     desk the agent is sitting at.

     This is stated plainly because it has a limit worth knowing. On a shared
     deployment the agent writes into the workspace of whoever most recently
     used the desktop. It is never a caller-supplied identity — only a verified
     session cookie sets it, it is dropped after thirty minutes of no window
     open, and every write it makes still passes through that user's own JWT and
     that user's row-level security. Nothing here can reach a workspace its
     token cannot. The right fix is identity on the agent session, and that is
     the harness's to give. */
  const DESK_TTL = 30 * 60 * 1000;
  let desk = null;

  function rememberDesk(caller) {
    if (!caller || !caller.jwt || !caller.workspaceId) return;
    /* Identity, not equality. A browser invoke arrives with a caller object
       freshly derived from the session cookie, so a new object means a real
       person is at the desktop right now. An agent tool passes back the very
       object stored here, and letting that re-stamp the clock would mean an
       agent could hold a desk open forever with nobody signed in. */
    if (desk && desk.caller === caller) return;
    desk = { caller, at: Date.now() };
  }

  function deskCaller() {
    if (!desk) return null;
    if (Date.now() - desk.at > DESK_TTL) { desk = null; return null; }
    return desk.caller;
  }

  const onPostgres = (caller) => !!(os.data && caller && caller.jwt && caller.workspaceId);
  const tenantOf = (caller) => (onPostgres(caller) ? caller.workspaceId : "local");

  /* ---- the store ---------------------------------------------------------
     Two backings, one surface. Everything above this point is unaware of which
     one answered, except for the single `store` field the UI reports. */

  const nowIso = () => new Date().toISOString();
  let counter = 0;
  const nextLocalId = () => "sheet-" + (++counter) + "-" + Date.now().toString(36);

  function localRow(rec) {
    return {
      id: rec.id, title: rec.title, updated_at: rec.updated_at, created_at: rec.created_at,
      body: safeParse(rec.body, {}), meta: safeParse(rec.meta, {}),
    };
  }

  function safeParse(s, fallback) {
    try { return JSON.parse(s); } catch { return fallback; }
  }

  const localAll = () => (localSheets ? [...localSheets.entries()].map(([, v]) => v) : [...memSheets.values()]);
  const localGet = (id) => (localSheets ? localSheets.get(id) : memSheets.get(id));
  const localPut = (id, v) => (localSheets ? localSheets.put(id, v) : (memSheets.set(id, v), Promise.resolve()));
  const localDel = (id) => (localSheets ? localSheets.delete(id) : Promise.resolve(memSheets.delete(id)));

  const store = {
    async list(caller) {
      if (onPostgres(caller)) {
        const { documents } = await os.data.list(caller, "sheets", { kind: "sheet" });
        return documents.map((d) => ({
          id: d.id, title: d.title, updated_at: d.updated_at, meta: d.meta || {},
        }));
      }
      return localAll()
        .map((r) => ({ id: r.id, title: r.title, updated_at: r.updated_at, meta: safeParse(r.meta, {}) }))
        .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    },

    async read(caller, id) {
      if (onPostgres(caller)) {
        const d = await os.data.read(caller, id);
        return { id: d.id, title: d.title, body: d.body, meta: d.meta, updated_at: d.updated_at };
      }
      const rec = localGet(id);
      if (!rec) throw new Error("That sheet does not exist.");
      return localRow(rec);
    },

    async create(caller, { title, body }) {
      if (onPostgres(caller)) {
        const d = await os.data.create(caller, "sheets", {
          title, kind: "sheet", body, meta: metaOf(body),
        });
        return { id: d.id, title: d.title, body: d.body, meta: d.meta, updated_at: d.updated_at };
      }
      const id = nextLocalId();
      const at = nowIso();
      const rec = {
        id, title, body: JSON.stringify(body), meta: JSON.stringify(metaOf(body)),
        created_at: at, updated_at: at,
      };
      await localPut(id, rec);
      return localRow(rec);
    },

    async update(caller, id, patch) {
      if (onPostgres(caller)) {
        const d = await os.data.update(caller, id, patch);
        return d ? { id: d.id, title: d.title, updated_at: d.updated_at } : null;
      }
      const rec = localGet(id);
      if (!rec) throw new Error("That sheet does not exist.");
      const next = {
        ...rec,
        title: typeof patch.title === "string" ? patch.title.slice(0, 300) : rec.title,
        body: patch.body !== undefined ? JSON.stringify(patch.body) : rec.body,
        meta: patch.meta !== undefined ? JSON.stringify(patch.meta) : rec.meta,
        /* Postgres has a trigger for this; the local store has this line. Same
           guarantee, and the list below sorts on exactly this column. */
        updated_at: nowIso(),
      };
      await localPut(id, next);
      return { id, title: next.title, updated_at: next.updated_at };
    },

    async remove(caller, id) {
      if (onPostgres(caller)) return os.data.remove(caller, id);
      await localDel(id);
      return { deleted: id };
    },
  };

  /* Which sheet this machine had open, per workspace. Machine-local by the
     stated test: losing it when you switch laptops is not a bug. */
  function uiGet(key) {
    const rec = localUi ? localUi.get(key) : memUi.get(key);
    return rec ? rec.value : null;
  }
  function uiSet(key, value) {
    const rec = { key, value: String(value) };
    if (localUi) return localUi.put(key, rec);
    memUi.set(key, rec);
    return Promise.resolve();
  }

  /* ---- loaded sheets ------------------------------------------------------
     A sheet in memory is its body plus a live Engine. Keeping the Engine
     between commands is the whole reason an edit is cheap: rebuilding the
     dependency graph on every keystroke would make the graph pointless. */

  const live = new Map();

  function build(row, tenant) {
    const body = normaliseBody(row.body);
    const engine = new Engine({ cols: body.cols, rows: body.rows })
      .load(body.cells, { textCells: textRefs(body) });
    return {
      id: row.id, title: row.title, tenant, body, engine,
      at: Date.now(), updated_at: row.updated_at,
    };
  }

  async function loadSheet(caller, id, maxAge = CACHE_MS) {
    const tenant = tenantOf(caller);
    const hit = live.get(id);
    /* The tenant check is not decoration. Serving a cached sheet to a caller
       from another workspace would step around the row-level security that a
       fresh read goes through, which is the one thing this cache must not do. */
    if (hit && hit.tenant === tenant && Date.now() - hit.at < maxAge) return hit;
    const row = await store.read(caller, id);
    const rec = build(row, tenant);
    live.set(id, rec);
    return rec;
  }

  /**
   * Write a sheet back.
   *
   * Awaited by every caller, because `invoke("set")` resolving while the row is
   * still in flight is how the client's next poll reads the old value back —
   * a bug this app has already shipped once.
   */
  async function persist(caller, rec) {
    const populated = Object.keys(rec.body.cells).length;
    if (populated > MAX_CELLS) {
      throw new Error("This sheet is at its limit of " + MAX_CELLS.toLocaleString() +
                      " filled cells. Split it, or delete some rows.");
    }
    const meta = metaOf(rec.body);
    const back = await store.update(caller, rec.id, { body: rec.body, meta });
    rec.at = Date.now();
    if (back && back.updated_at) rec.updated_at = back.updated_at;
    return rec;
  }

  /** Reload the Engine after a change that touched many cells at once. */
  function relink(rec) {
    rec.engine
      .resize(rec.body.cols, rec.body.rows)
      .load(rec.body.cells, { textCells: textRefs(rec.body) })
      .recalculate();
  }

  /* ---- resolving which sheet --------------------------------------------- */

  async function currentId(caller) {
    const tenant = tenantOf(caller);
    const remembered = uiGet("current:" + tenant);
    if (remembered) {
      /* Verified rather than trusted: the sheet may have been deleted, or this
         machine may have been pointed at a different workspace since. Through
         loadSheet rather than store.read so the verification and the load the
         caller is about to do are one round trip, not two. */
      try { await loadSheet(caller, remembered, CACHE_MS); return remembered; }
      catch { await uiSet("current:" + tenant, ""); }
    }
    const list = await store.list(caller);
    if (list.length) return list[0].id;
    return null;
  }

  /* One first-sheet creation at a time, per workspace.
     Two windows polling an empty workspace both reach "there are no sheets"
     inside the same await and both create one, and the user opens the app to
     two identical "Sheet 1"s with no idea why. Single-flighting the create is
     the whole fix. */
  const seeding = new Map();

  async function ensureSheet(caller) {
    await migrateLegacy(caller);
    const id = await currentId(caller);
    if (id) return id;
    const tenant = tenantOf(caller);
    if (seeding.has(tenant)) return seeding.get(tenant);
    const job = (async () => {
      try {
        const made = await store.create(caller, { title: "Sheet 1", body: seedBody() });
        await uiSet("current:" + tenant, made.id);
        live.set(made.id, build(made, tenant));
        return made.id;
      } finally {
        seeding.delete(tenant);
      }
    })();
    seeding.set(tenant, job);
    return job;
  }

  /**
   * `args.id`, else the sheet this machine had open, else a new one.
   *
   * Named `sheetFor` and not `resolve`, which is what it was called for about
   * an hour. A function declaration inside `apply` shadows the module's
   * imports for the whole of `apply` — so `resolve(HERE, "..", "client")` at
   * the bottom of this file stopped being node:path's join-and-absolutise and
   * became this, `clientRoot` became a pending Promise, and the app's browser
   * half was served from nowhere. It also created a spreadsheet every time the
   * plugin loaded. Shadowing an import is legal, silent, and this is what it
   * costs.
   */
  async function sheetFor(caller, args) {
    const maxAge = args && args.__fresh ? 0 : CACHE_MS;
    if (args && args.id) return loadSheet(caller, String(args.id), maxAge);
    return loadSheet(caller, await ensureSheet(caller), maxAge);
  }

  /**
   * A sheet named by the agent: an id, or a title, or nothing for the current one.
   *
   * Titles are accepted because a model that has just called `sheets_list` has
   * titles in front of it, and making it round-trip an opaque uuid for the sake
   * of purity is a tool that is annoying to use.
   */
  async function resolveHint(caller, hint) {
    const want = String(hint || "").trim();
    if (!want) return ensureSheet(caller);
    const list = await store.list(caller);
    const byId = list.filter((s) => s.id === want)[0];
    if (byId) return byId.id;
    const lower = want.toLowerCase();
    const byTitle = list.filter((s) => s.title.toLowerCase() === lower)[0] ||
                    list.filter((s) => s.title.toLowerCase().indexOf(lower) >= 0)[0];
    if (byTitle) return byTitle.id;
    throw new Error('sheets: no sheet called "' + want + '". Open ones: ' +
                    (list.map((s) => s.title).join(", ") || "none yet"));
  }

  /**
   * One-time rescue of the old fixed 8x24 grid.
   *
   * The previous version kept every cell as its own row in the `cells` table.
   * That data is somebody's work and an upgrade that silently drops it is not
   * an upgrade. The legacy rows are read, never deleted — a second deployment
   * pointed at the same machine still finds them.
   */
  let migrating = null;
  function migrateLegacy(caller) {
    const tenant = tenantOf(caller);
    const flag = "migrated:" + tenant;
    if (!legacyCells || uiGet(flag)) return Promise.resolve();
    /* Guarded because two polls can arrive inside one await and produce two
       copies of the rescued sheet. */
    if (migrating) return migrating;
    migrating = (async () => {
      try {
        const cells = {};
        let n = 0;
        for (const [k, row] of legacyCells.entries()) {
          const parts = String(k).split(",");
          const c = Number(parts[0]);
          const r = Number(parts[1]);
          const v = row && row.value;
          if (!Number.isInteger(c) || !Number.isInteger(r) || !v) continue;
          cells[refOf(c, r)] = String(v);
          n++;
        }
        if (n) {
          const body = normaliseBody({ cols: DEFAULT_COLS, rows: DEFAULT_ROWS, cells });
          const made = await store.create(caller, { title: "Sheet (recovered)", body });
          await uiSet("current:" + tenant, made.id);
          console.log("[app-sheets] recovered " + n + " cells from the old fixed grid");
        }
        await uiSet(flag, nowIso());
      } catch (e) {
        console.error("[app-sheets] could not migrate the old grid: " + e.message);
      } finally {
        migrating = null;
      }
    })();
    return migrating;
  }

  /* ---- projections the client and the agent read ------------------------- */

  /**
   * The grid, sparsely.
   *
   * Deliberately NOT the dense `data: string[][]` this command used to return.
   * That was defensible at 8x24 — 192 strings — and is 104,000 of them at the
   * sizes the grid now grows to, sent every two seconds to a window whose cells
   * are almost all empty. The client draws blanks by itself.
   */
  function project(rec) {
    const { body, engine } = rec;
    const cells = {};
    for (const ref of Object.keys(body.cells)) {
      const p = parseRef(ref);
      const fmt = formatAt(body, p.c, p.r);
      const v = engine.valueOf(ref);
      cells[ref] = {
        raw: body.cells[ref],
        text: formatValue(v, fmt, { currency: body.currency }),
        err: isErr(v) ? v.e : null,
        f: body.cells[ref][0] === "=" && fmt !== "text" ? 1 : 0,
      };
    }
    return {
      id: rec.id,
      title: rec.title,
      cols: body.cols,
      rows: body.rows,
      colNames: Array.from({ length: body.cols }, (_, i) => colName(i)),
      cells,
      formats: body.formats,
      colFormats: body.colFormats,
      currency: body.currency,
      cycles: engine.cycles(),
      updated_at: rec.updated_at,
    };
  }

  /**
   * Just the named cells, in the same shape `project` uses.
   *
   * This is what makes typing feel immediate: an edit returns the cells that
   * changed WITH their new values, so the window patches four cells instead of
   * asking for the whole grid back and waiting a round trip to find out that a
   * total moved. A ref that is now empty comes back as null, which the client
   * reads as "blank this one".
   */
  function projectRefs(rec, refs) {
    const out = {};
    for (const ref of refs) {
      const raw = rec.body.cells[ref];
      if (raw === undefined) { out[ref] = null; continue; }
      const p = parseRef(ref);
      const fmt = formatAt(rec.body, p.c, p.r);
      const v = rec.engine.valueOf(ref);
      out[ref] = {
        raw,
        text: formatValue(v, fmt, { currency: rec.body.currency }),
        err: isErr(v) ? v.e : null,
        f: raw[0] === "=" && fmt !== "text" ? 1 : 0,
      };
    }
    return out;
  }

  /**
   * The projection plus everything a freshly-opened window needs.
   *
   * `open` and `grid` both return this because they used not to: `open` sent
   * the bare projection, so switching sheets in the sidebar handed the client a
   * grid with no `limits`, no `formatOptions` and no `store` — and the window
   * quietly lost its format menu and its "where does this live" line until the
   * next full load. Two callers wanting the same answer should call the same
   * function.
   */
  function fullGrid(rec, caller) {
    const p = project(rec);
    p.store = onPostgres(caller) ? "postgres" : "local";
    p.workspace = onPostgres(caller) ? caller.workspaceId : null;
    p.limits = { cols: MAX_COLS, rows: MAX_ROWS, cells: MAX_CELLS };
    p.formatOptions = FORMATS;
    p.functions = FUNCTION_NAMES;
    return p;
  }

  function usedCells(rec) {
    const out = [];
    for (const ref of Object.keys(rec.body.cells)) {
      const p = parseRef(ref);
      const fmt = formatAt(rec.body, p.c, p.r);
      const v = rec.engine.valueOf(ref);
      out.push({
        /* `value` stays the RAW string. Brain reads this field to draw the
           sheet node and a tool contract is not a thing to quietly redefine —
           the computed result arrives beside it as `text`. */
        ref,
        value: rec.body.cells[ref],
        text: formatValue(v, fmt, { currency: rec.body.currency }),
        error: isErr(v) ? v.e : null,
      });
    }
    return out.sort(byRef);
  }

  /** A1, A2, ... A10 — not A1, A10, A2, which is what a string sort gives. */
  function byRef(a, b) {
    const pa = parseRef(a.ref);
    const pb = parseRef(b.ref);
    return pa.r - pb.r || pa.c - pb.c;
  }

  /* ---- editing ------------------------------------------------------------ */

  /**
   * Make room for a reference, or refuse with the limit that stopped it.
   *
   * The grid grows to meet a write rather than rejecting it. "Put the total in
   * D200" is a reasonable thing to ask of a spreadsheet and answering "that is
   * outside this sheet" would be a computer being pedantic about its own
   * default. It only ever grows — a write never shrinks anything — and the
   * caller is told, so the client can redraw at the new size.
   */
  function growFor(rec, p, ref) {
    if (p.c >= MAX_COLS || p.r >= MAX_ROWS) {
      throw new Error('sheets: "' + ref + '" is past this app\'s limit of ' +
                      colName(MAX_COLS - 1) + MAX_ROWS + ". A grid that size wants a database.");
    }
    let grew = false;
    if (p.c >= rec.body.cols) { rec.body.cols = p.c + 1; grew = true; }
    if (p.r >= rec.body.rows) { rec.body.rows = p.r + 1; grew = true; }
    /* Bounds are what turns a reference into #REF!, so the engine has to learn
       the new shape before anything is evaluated against it. */
    if (grew) rec.engine.resize(rec.body.cols, rec.body.rows);
    return grew;
  }

  /**
   * Write one cell into an already-loaded sheet, WITHOUT persisting.
   *
   * Split from persistence so a batch of a hundred cells is one database write
   * rather than a hundred, and so the incremental recompute happens once per
   * cell — which is the point of the dependency graph.
   */
  function applyCell(rec, ref, value) {
    const p = parseRef(ref);
    if (!p) throw new Error('sheets: "' + ref + '" is not a cell reference');
    const grew = growFor(rec, p, ref);
    const key = refOf(p.c, p.r);
    const next = value == null ? "" : String(value);

    if (next === "") delete rec.body.cells[key];
    else rec.body.cells[key] = next;

    /* The format decides whether this is even a formula, so the engine's idea
       of which cells are text has to be current before the value lands. */
    rec.engine.setTextCells(textRefs(rec.body));
    const { changed } = rec.engine.set(key, next);
    return { ref: key, value: next, changed, grew };
  }

  async function setCells(caller, rec, list) {
    const applied = [];
    const changed = new Set();
    let grew = false;
    for (const c of list) {
      const r = applyCell(rec, c.ref, c.value);
      applied.push({ ref: r.ref, value: r.value });
      for (const x of r.changed) changed.add(x);
      if (r.grew) grew = true;
    }
    /* Growing invalidated every cached value, so the cells this batch did not
       touch have to be recomputed before the projection reads them. */
    if (grew) rec.engine.recalculate();
    await persist(caller, rec);
    return { applied, changed: [...changed], grew, cols: rec.body.cols, rows: rec.body.rows };
  }

  /* ---- commands ----------------------------------------------------------
     One handler for every way this app can be driven. The browser reaches it
     through POST /desktop/__os/invoke and the model through os_invoke and the
     tools below, so there is exactly one implementation of each and no way for
     the two paths to disagree. */

  async function invoke(command, args, caller) {
    rememberDesk(caller);
    const a = args || {};

    switch (command) {
      /* ---- sheets as documents ------------------------------------------ */

      case "list": {
        await migrateLegacy(caller);
        const sheets = await store.list(caller);
        return {
          sheets,
          current: await currentId(caller),
          store: onPostgres(caller) ? "postgres" : "local",
          workspace: onPostgres(caller) ? caller.workspaceId : null,
        };
      }

      case "open": {
        const id = a.id ? String(a.id) : await ensureSheet(caller);
        const rec = await loadSheet(caller, id, 0);
        await uiSet("current:" + tenantOf(caller), rec.id);
        return fullGrid(rec, caller);
      }

      case "create": {
        const made = await store.create(caller, {
          title: String(a.title || "Untitled sheet").slice(0, 300),
          /* A new sheet is the worked example by default. An empty grid teaches
             nobody that this app has formulas, and the seed is one Clear away. */
          body: a.blank ? normaliseBody({}) : seedBody(),
        });
        await uiSet("current:" + tenantOf(caller), made.id);
        live.set(made.id, build(made, tenantOf(caller)));
        return { id: made.id, title: made.title };
      }

      case "rename": {
        const rec = await sheetFor(caller, a);
        const title = String(a.title || "").trim().slice(0, 300);
        if (!title) throw new Error("A sheet needs a name.");
        await store.update(caller, rec.id, { title });
        rec.title = title;
        return { id: rec.id, title };
      }

      case "delete": {
        const rec = await sheetFor(caller, a);
        await store.remove(caller, rec.id);
        live.delete(rec.id);
        if (uiGet("current:" + tenantOf(caller)) === rec.id) {
          await uiSet("current:" + tenantOf(caller), "");
        }
        return { deleted: rec.id };
      }

      /* ---- reading ------------------------------------------------------- */

      /** The cheap poll: has anything changed, and is anything broken. */
      case "peek": {
        const id = a.id ? String(a.id) : await ensureSheet(caller);
        const rec = await loadSheet(caller, id, PEEK_MS);
        const m = metaOf(rec.body);
        return {
          id: rec.id, title: rec.title, updated_at: rec.updated_at,
          cells: m.cells, formulas: m.formulas,
          cycles: rec.engine.cycles().length,
          store: onPostgres(caller) ? "postgres" : "local",
        };
      }

      case "grid": {
        const rec = await sheetFor(caller, a);
        return fullGrid(rec, caller);
      }

      case "used": {
        const rec = await sheetFor(caller, a);
        return {
          cells: usedCells(rec),
          id: rec.id, title: rec.title,
          cycles: rec.engine.cycles(),
        };
      }

      case "get": {
        const rec = await sheetFor(caller, a);
        const p = parseRef(a.ref);
        if (!p) throw new Error('sheets: bad reference "' + a.ref + '"');
        const ref = refOf(p.c, p.r);
        const v = rec.engine.valueOf(ref);
        return {
          ref,
          value: rec.body.cells[ref] || "",
          text: formatValue(v, formatAt(rec.body, p.c, p.r), { currency: rec.body.currency }),
          error: isErr(v) ? v.e : null,
        };
      }

      case "find": {
        const q = String(a.q || "").trim().toLowerCase();
        if (!q) return { hits: [] };
        const rec = await sheetFor(caller, a);
        /* Matches the raw text OR what the cell displays, so searching for a
           total you can see on screen finds it even though the cell contains
           "=SUM(D2:D4)". */
        const hits = usedCells(rec).filter(
          (c) => c.value.toLowerCase().indexOf(q) >= 0 || String(c.text).toLowerCase().indexOf(q) >= 0,
        );
        return { hits: hits.slice(0, 100), id: rec.id, title: rec.title };
      }

      /** The dependency graph, made answerable — for a person and for a model. */
      case "explain": {
        const rec = await sheetFor(caller, a);
        const p = parseRef(a.ref);
        if (!p) throw new Error('sheets: bad reference "' + a.ref + '"');
        const e = rec.engine.explain(refOf(p.c, p.r));
        return {
          ...e,
          value: isErr(e.value) ? e.value.e : e.value,
          text: formatValue(e.value, formatAt(rec.body, p.c, p.r), { currency: rec.body.currency }),
          format: formatAt(rec.body, p.c, p.r),
        };
      }

      /* ---- writing -------------------------------------------------------- */

      case "set": {
        const rec = await sheetFor(caller, { ...a, __fresh: true });
        const r = await setCells(caller, rec, [{ ref: a.ref, value: a.value }]);
        return {
          ...r.applied[0], changed: r.changed, id: rec.id,
          grew: r.grew, cols: r.cols, rows: r.rows,
          updates: projectRefs(rec, r.changed),
          cycles: rec.engine.cycles(),
          updated_at: rec.updated_at,
        };
      }

      case "setMany": {
        const rec = await sheetFor(caller, { ...a, __fresh: true });
        const list = Array.isArray(a.cells) ? a.cells : [];
        const r = await setCells(caller, rec, list);
        return {
          applied: r.applied.length, changed: r.changed, id: rec.id,
          grew: r.grew, cols: r.cols, rows: r.rows,
          /* Withheld for a big batch: an import of two thousand cells would
             send the sheet back twice over, and the client is going to redraw
             wholesale at that size anyway. */
          updates: r.changed.length <= 200 ? projectRefs(rec, r.changed) : null,
          cycles: rec.engine.cycles(),
          updated_at: rec.updated_at,
        };
      }

      case "clear": {
        const rec = await sheetFor(caller, { ...a, __fresh: true });
        /* A range, or the whole sheet when none is named. Clearing everything
           by accident is the reason this takes a range at all. */
        const box = a.range ? boxOf(a.range, rec.body) : null;
        if (!box) {
          rec.body.cells = {};
          rec.body.formats = {};
        } else {
          for (let r = box.r1; r <= box.r2; r++) {
            for (let c = box.c1; c <= box.c2; c++) {
              delete rec.body.cells[refOf(c, r)];
              delete rec.body.formats[refOf(c, r)];
            }
          }
        }
        relink(rec);
        await persist(caller, rec);
        return { cleared: true, range: a.range || "all", id: rec.id };
      }

      case "recalc": {
        const rec = await sheetFor(caller, { ...a, __fresh: true });
        rec.engine.recalculate();
        return { id: rec.id, cycles: rec.engine.cycles() };
      }

      /* ---- shape ---------------------------------------------------------- */

      case "resize": {
        const rec = await sheetFor(caller, { ...a, __fresh: true });
        const cols = clamp(Number(a.cols) || rec.body.cols, 1, MAX_COLS);
        const rows = clamp(Number(a.rows) || rec.body.rows, 1, MAX_ROWS);

        /* Shrinking away somebody's data is the one destructive thing this
           command can do, so it refuses and says exactly how much is at stake
           rather than asking a yes/no question the caller cannot evaluate. */
        const orphans = [];
        for (const ref of Object.keys(rec.body.cells)) {
          const p = parseRef(ref);
          if (p.c >= cols || p.r >= rows) orphans.push(ref);
        }
        if (orphans.length && !a.force) {
          return {
            ok: false,
            wouldDrop: orphans.length,
            sample: orphans.slice(0, 8),
            message: "That would drop " + orphans.length + " filled cell(s), including " +
                     orphans.slice(0, 3).join(", ") + ". Pass force to do it anyway.",
          };
        }
        for (const ref of orphans) { delete rec.body.cells[ref]; delete rec.body.formats[ref]; }
        rec.body.cols = cols;
        rec.body.rows = rows;
        relink(rec);
        await persist(caller, rec);
        return { ok: true, cols, rows, dropped: orphans.length, id: rec.id };
      }

      /* ---- presentation --------------------------------------------------- */

      case "format": {
        const rec = await sheetFor(caller, { ...a, __fresh: true });
        const fmt = String(a.format || "general");
        if (!isFormat(fmt)) {
          throw new Error('sheets: "' + fmt + '" is not a format. Try: ' +
                          FORMATS.map((f) => f.id).join(", "));
        }

        if (a.col) {
          const c = colIndex(String(a.col));
          if (c < 0 || c >= rec.body.cols) throw new Error('sheets: no column "' + a.col + '"');
          if (fmt === "general") delete rec.body.colFormats[colName(c)];
          else rec.body.colFormats[colName(c)] = fmt;
          /* Cell overrides in that column go, or setting a column format would
             appear to do nothing wherever somebody had set a cell by hand. */
          for (const ref of Object.keys(rec.body.formats)) {
            if (parseRef(ref).c === c) delete rec.body.formats[ref];
          }
        } else {
          const box = boxOf(a.range || a.ref, rec.body);
          if (!box) throw new Error("sheets: name a range, a cell, or a column to format.");
          for (let r = box.r1; r <= box.r2; r++) {
            for (let c = box.c1; c <= box.c2; c++) {
              const ref = refOf(c, r);
              if (fmt === "general") delete rec.body.formats[ref];
              else rec.body.formats[ref] = fmt;
            }
          }
        }
        /* Text is not cosmetic — it changes what cells MEAN — so the engine is
           reloaded rather than merely repainted. */
        relink(rec);
        await persist(caller, rec);
        return { ok: true, format: fmt, id: rec.id };
      }

      case "sort": {
        const rec = await sheetFor(caller, { ...a, __fresh: true });
        return sortRows(caller, rec, a);
      }

      /* ---- CSV ------------------------------------------------------------ */

      case "csvExport": {
        const rec = await sheetFor(caller, a);
        const formulas = a.mode === "formulas";

        /* The used range, not the grid. A sheet grown to 52 columns to hold one
           value in AZ1 would otherwise export fifty commas per line, and the
           first thing the receiving spreadsheet does is show fifty empty
           columns. Empty rows and columns BETWEEN data are the user's layout
           and are kept; the ones past the end are just the canvas. */
        let lastCol = -1;
        let lastRow = -1;
        for (const ref of Object.keys(rec.body.cells)) {
          const p = parseRef(ref);
          if (p.c > lastCol) lastCol = p.c;
          if (p.r > lastRow) lastRow = p.r;
        }
        if (lastCol < 0) return { csv: "", filename: "empty.csv", rows: 0, cols: 0, mode: "values" };

        const rows = [];
        for (let r = 0; r <= lastRow; r++) {
          const row = [];
          for (let c = 0; c <= lastCol; c++) {
            const ref = refOf(c, r);
            const raw = rec.body.cells[ref];
            if (raw === undefined) { row.push(""); continue; }
            row.push(formulas
              ? raw
              : formatValue(rec.engine.valueOf(ref), formatAt(rec.body, c, r), { currency: rec.body.currency }));
          }
          rows.push(row);
        }
        return {
          csv: toCsv(rows, { delimiter: a.delimiter || "," }),
          filename: (rec.title || "sheet").replace(/[^A-Za-z0-9 ._-]+/g, "_").trim().slice(0, 60) +
                    (formulas ? "-formulas" : "") + ".csv",
          rows: rows.length,
          cols: lastCol + 1,
          mode: formulas ? "formulas" : "values",
        };
      }

      case "csvImport": {
        const rec = await sheetFor(caller, { ...a, __fresh: true });
        return csvImport(caller, rec, a);
      }

      case "ai_context": {
        const sheets = await store.list(caller);
        const currentSheetId = await currentId(caller);
        let currentSheet = null;
        if (a.id || currentSheetId) {
          try {
            const rec = await loadSheet(caller, a.id || currentSheetId, CACHE_MS);
            currentSheet = {
              id: rec.id, title: rec.title,
              cols: rec.body.cols, rows: rec.body.rows,
              cellCount: Object.keys(rec.body.cells).length,
              formulas: metaOf(rec.body).formulas,
            };
          } catch {}
        }
        return {
          app: "sheets",
          sheetCount: sheets.length,
          sheets: sheets.slice(0, 20).map((s) => ({
            id: s.id, title: s.title, cells: s.meta && s.meta.cells,
          })),
          currentSheet,
          capabilities: [
            "Read sheet cells (sheets_read)",
            "Write cells with values or formulas (sheets_set)",
            "Search cells (sheets_find)",
            "List all sheets (sheets_list)",
            "Create/rename/delete sheets via os_invoke",
            "Supported formula functions: " + FUNCTION_NAMES.slice(0, 20).join(", "),
          ],
        };
      }

      default:
        throw new Error('sheets: unknown command "' + command + '"');
    }
  }

  /** "A1:B9", "B", or "A1" -> a normalised box, or null. */
  function boxOf(spec, body) {
    const s = String(spec || "").trim().toUpperCase();
    if (!s) return null;
    const range = /^(\$?[A-Z]+\$?\d+):(\$?[A-Z]+\$?\d+)$/.exec(s);
    if (range) {
      const a = parseRef(range[1]);
      const b = parseRef(range[2]);
      if (!a || !b) return null;
      return {
        c1: Math.min(a.c, b.c), r1: Math.min(a.r, b.r),
        c2: Math.min(Math.max(a.c, b.c), body.cols - 1),
        r2: Math.min(Math.max(a.r, b.r), body.rows - 1),
      };
    }
    const one = parseRef(s);
    if (one) return { c1: one.c, r1: one.r, c2: one.c, r2: one.r };
    return null;
  }

  /**
   * Sort a band of rows by one column, rewriting the formulas that move.
   *
   * A sort that moves `=B2*C2` from row 2 to row 7 and leaves the text alone
   * produces a sheet whose totals are attached to the wrong rows and LOOKS
   * fine, which is the worst outcome available. So the formulas travel through
   * the parser: every reference into the sorted band is remapped through the
   * permutation, and `=B2*C2` arrives in row 7 as `=B7*C7`.
   *
   * Two cases are deliberately left alone rather than remapped:
   *
   *  - A range that spans the whole band — `=SUM(E2:E5)` under a table whose
   *    rows 2 to 5 are being sorted. Sorting permutes that range's contents
   *    without changing which cells are in it, so the total is still the total.
   *  - Anything referring only to rows outside the band.
   *
   * One case refuses: a range that covers PART of the band, like `=SUM(E2:E3)`
   * inside rows 2 to 5. After the sort those two cells hold different rows'
   * data, and there is no rewrite that preserves what the author meant —
   * "the first two" and "these two specific rows" are different intentions and
   * the formula does not say which. The sort stops and names the cell, because
   * a formula that half-follows its data is worse than one the app declined to
   * move: the second is visible.
   *
   * Formulas OUTSIDE the band that point at a single cell inside it are not
   * rewritten, matching every other spreadsheet: `=E3` means row 3, and row 3
   * is where the sort put something else.
   */
  async function sortRows(caller, rec, a) {
    const body = rec.body;
    const col = colIndex(String(a.col || "A"));
    if (col < 0 || col >= body.cols) throw new Error('sheets: no column "' + a.col + '" to sort by');

    const top = clamp(Number(a.top) || 1, 1, body.rows) - 1;
    const bottom = clamp(Number(a.bottom) || body.rows, 1, body.rows) - 1;
    if (bottom <= top) throw new Error("sheets: that is not a range of rows to sort.");

    const desc = String(a.dir || "asc").toLowerCase() === "desc";
    const band = [];
    for (let r = top; r <= bottom; r++) {
      const row = {};
      const fmt = {};
      for (let c = 0; c < body.cols; c++) {
        const ref = refOf(c, r);
        if (body.cells[ref] !== undefined) row[c] = body.cells[ref];
        if (body.formats[ref]) fmt[c] = body.formats[ref];
      }
      /* The key is the cell's VALUE, asked of the engine — not the text in it.
         Sorting a column of `=B2*C2` by its raw contents sorts the strings
         "=B2*C2", "=B3*C3", "=B4*C4", which is alphabetical order over row
         numbers wearing a disguise: the sheet reorders, looks sorted, and is
         not. A computed column is the most likely thing anyone sorts by. */
      band.push({ row, fmt, key: sortKey(rec.engine.valueOf(refOf(col, r))), at: r });
    }

    band.sort((x, y) => {
      /* Rank first, and rank ignores the direction: values, then blanks, then
         errors. A column with gaps that answered "descending" by putting every
         gap at the top would be technically consistent and useless, and #REF!
         is not a large number. */
      if (x.key.rank !== y.key.rank) return x.key.rank - y.key.rank;
      if (x.key.rank !== 0) return x.at - y.at;
      const r = compareKeys(x.key.v, y.key.v);
      /* Stable by original position when the keys tie, so sorting by one column
         and then another leaves the first sort intact within each group. */
      return (desc ? -r : r) || x.at - y.at;
    });

    /* The permutation, as a function. Everything below asks it questions
       rather than recomputing where a row went. */
    const moved = new Map();
    band.forEach((entry, i) => moved.set(entry.at, top + i));
    const moveRow = (r) => (moved.has(r) ? moved.get(r) : r);
    const inBand = (r) => r >= top && r <= bottom;
    const spansBand = (r1, r2) => r1 <= top && r2 >= bottom;

    /* Rewrite before writing anything back, so a refusal leaves the sheet
       exactly as it was rather than half-sorted. */
    const blocked = [];
    let rewritten = 0;
    for (const entry of band) {
      for (const key of Object.keys(entry.row)) {
        const c = Number(key);
        const raw = entry.row[key];
        if (raw[0] !== "=" || formatAt(body, c, entry.at) === "text") continue;
        const out = remapRows(raw, moveRow, inBand, spansBand);
        if (out.blocked) { blocked.push(refOf(c, entry.at)); continue; }
        if (out.text !== raw) { entry.row[key] = out.text; rewritten++; }
      }
    }
    if (blocked.length) {
      return {
        ok: false,
        formulas: blocked.slice(0, 12),
        count: blocked.length,
        message: blocked.length + " formula(s) in rows " + (top + 1) + "-" + (bottom + 1) +
                 " — " + blocked.slice(0, 3).join(", ") + " — read part of the band they sit in, " +
                 "like =SUM(E2:E3) inside rows " + (top + 1) + " to " + (bottom + 1) + ". " +
                 "After sorting those cells hold different rows, and there is no rewrite that " +
                 "keeps what they meant. Nothing was moved. Widen the range to cover the whole " +
                 "band, or move the formula out of it.",
      };
    }

    for (let i = 0; i < band.length; i++) {
      const r = top + i;
      for (let c = 0; c < body.cols; c++) {
        const ref = refOf(c, r);
        delete body.cells[ref];
        delete body.formats[ref];
        if (band[i].row[c] !== undefined) body.cells[ref] = band[i].row[c];
        if (band[i].fmt[c] !== undefined) body.formats[ref] = band[i].fmt[c];
      }
    }
    relink(rec);
    await persist(caller, rec);
    return {
      ok: true, sorted: band.length, rewritten, col: colName(col),
      dir: desc ? "desc" : "asc", top: top + 1, bottom: bottom + 1, id: rec.id,
    };
  }

  /**
   * A cell's value as something sortable: a rank, and a comparable inside it.
   *
   * Three ranks because three things need to be settled before direction is:
   * 0 is a real value, 1 is empty, 2 is an error. Booleans flatten to their
   * own text so TRUE and FALSE sort next to each other rather than next to 0
   * and 1.
   */
  function sortKey(v) {
    if (isErr(v)) return { rank: 2, v: v.e };
    if (v === null || v === undefined || v === "") return { rank: 1, v: "" };
    if (typeof v === "boolean") return { rank: 0, v: v ? "TRUE" : "FALSE" };
    return { rank: 0, v };
  }

  /* Numbers before text, which is what every spreadsheet does — and text
     compared with `numeric` so "item 2" lands before "item 10". Blanks and
     errors are already ranked out by the time this runs. */
  function compareKeys(a, b) {
    const na = typeof a === "number";
    const nb = typeof b === "number";
    if (na && nb) return a - b;
    if (na) return -1;
    if (nb) return 1;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
  }

  /**
   * Bring a CSV in.
   *
   * `mode:"replace"` empties the sheet first; anything else overlays at the
   * anchor. The grid grows to fit rather than truncating: an import that
   * silently drops column nine is worse than one that refuses, and both are
   * worse than one that works.
   */
  async function csvImport(caller, rec, a) {
    const text = String(a.text || "");
    if (!text.trim()) throw new Error("There is nothing in that file to import.");
    const { rows, delimiter } = parseCsv(text, a.delimiter ? { delimiter: a.delimiter } : {});
    if (!rows.length) throw new Error("That file has no rows.");

    const anchor = parseRef(a.at || "A1") || { c: 0, r: 0 };
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const needCols = anchor.c + width;
    const needRows = anchor.r + rows.length;

    if (needCols > MAX_COLS || needRows > MAX_ROWS) {
      throw new Error("That file is " + width + " columns by " + rows.length +
                      " rows, which is past this sheet's limit of " + MAX_COLS + " by " + MAX_ROWS + ".");
    }

    if (String(a.mode) === "replace") {
      rec.body.cells = {};
      rec.body.formats = {};
    }
    rec.body.cols = Math.max(rec.body.cols, needCols);
    rec.body.rows = Math.max(rec.body.rows, needRows);

    /* A leading "=" in a CSV field is a formula this importer did not write.
       Evaluating it is right when re-importing this app's own `mode:"formulas"`
       export and wrong for every other file, so it is opt-in and the apostrophe
       prefix makes the rest literal.

       Tested against the STRINGS as well as `true`, because this flag also
       arrives from a Workflow node whose select yields "text" or "formula" —
       and a bare truthiness check would read "text" as yes, which is the exact
       inversion this flag exists to prevent. */
    const evaluate = a.formulas === true || a.formulas === "formula" || a.formulas === "true";

    let written = 0;
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        const v = rows[r][c];
        const ref = refOf(anchor.c + c, anchor.r + r);
        if (v === "" || v == null) { delete rec.body.cells[ref]; continue; }
        rec.body.cells[ref] = (!evaluate && (v[0] === "=" || v[0] === "'")) ? "'" + v : v;
        written++;
      }
    }

    if (Object.keys(rec.body.cells).length > MAX_CELLS) {
      throw new Error("That import would put this sheet over " + MAX_CELLS + " filled cells.");
    }

    /* Dates arrive as text and stay text unless the column says otherwise —
       but a column already FORMATTED as a date should hold the serial number
       its format expects, or every imported date shows as itself and sorts
       alphabetically. */
    for (const ref of Object.keys(rec.body.cells)) {
      const p = parseRef(ref);
      if (formatAt(rec.body, p.c, p.r) !== "date") continue;
      const serial = parseDateToSerial(rec.body.cells[ref]);
      if (serial !== null) rec.body.cells[ref] = trimNumber(serial);
    }

    relink(rec);
    await persist(caller, rec);
    return {
      ok: true, written, rows: rows.length, cols: width, delimiter,
      at: refOf(anchor.c, anchor.r), mode: a.mode === "replace" ? "replace" : "overlay",
      id: rec.id, cycles: rec.engine.cycles(),
    };
  }

  /* ---- registration ------------------------------------------------------- */

  const dispose = os.registerApp({
    id: "sheets",
    name: "Sheets",
    publisher: "Magna",
    version: "0.2.0",
    pkg: "@magna/app-sheets",
    icon: "i-sheets",
    tile: "g-sheets",
    window: { w: 980, h: 640, minW: 560, minH: 380, multi: false },
    placement: { dock: true, desktop: true, order: 30 },
    aliases: ["sheet", "sheets", "spreadsheet", "grid", "excel", "csv", "formula"],
    permissions: { grant: ["sheets:read", "sheets:write"], deny: ["fs:write", "net:egress"] },
    contributes: {
      tools: ["sheets_read", "sheets_find", "sheets_set", "sheets_list"],
      commands: [
        "list", "open", "create", "rename", "delete",
        "peek", "grid", "used", "get", "find", "explain",
        "set", "setMany", "clear", "recalc",
        "resize", "format", "sort", "csvExport", "csvImport",
        "ai_context",
      ],
      /* Commands that only read. Polling these must not enter the journal —
         `peek` runs every two seconds per open window, and a journal of polls
         is a journal about nothing. */
      readOnly: ["list", "peek", "grid", "used", "get", "find", "explain", "csvExport", "ai_context"],
      /* How these look as a form, so the Workflow palette can offer real fields
         instead of a hand-written JSON blob. `pick` resolves its options by
         calling the named command, so the list is the sheets that exist now. */
      commandParams: {
        set: [
          { k: "id", l: "Sheet", t: "pick", d: "",
            from: { command: "list", list: "sheets", value: "id", label: "title", empty: "Current sheet" } },
          { k: "ref", l: "Cell", t: "text", d: "A1", req: true, hint: "An A1 reference." },
          { k: "value", l: "Value or formula", t: "text", d: "{{main}}",
            hint: "Starts with = for a formula, e.g. =SUM(B2:B9)." },
        ],
        csvImport: [
          { k: "id", l: "Sheet", t: "pick", d: "",
            from: { command: "list", list: "sheets", value: "id", label: "title", empty: "Current sheet" } },
          { k: "text", l: "CSV", t: "area", d: "{{main}}" },
          { k: "at", l: "Anchor cell", t: "text", d: "A1" },
          { k: "mode", l: "Existing contents", t: "sel", o: ["overlay", "replace"], d: "overlay" },
          { k: "formulas", l: "Fields starting with =", t: "sel", o: ["text", "formula"], d: "text",
            hint: "Text is the safe default. Choose formula only for a file this app exported." },
        ],
        csvExport: [
          { k: "id", l: "Sheet", t: "pick", d: "",
            from: { command: "list", list: "sheets", value: "id", label: "title", empty: "Current sheet" } },
          { k: "mode", l: "Write", t: "sel", o: ["values", "formulas"], d: "values" },
        ],
        sort: [
          { k: "id", l: "Sheet", t: "pick", d: "",
            from: { command: "list", list: "sheets", value: "id", label: "title", empty: "Current sheet" } },
          { k: "col", l: "Sort by column", t: "text", d: "A" },
          { k: "top", l: "First row", t: "text", d: "2", hint: "2 keeps a header row in place." },
          { k: "bottom", l: "Last row", t: "text", d: "" },
          { k: "dir", l: "Direction", t: "sel", o: ["asc", "desc"], d: "asc",
            hint: "Formulas move with their rows and their references are rewritten." },
        ],
        format: [
          { k: "id", l: "Sheet", t: "pick", d: "",
            from: { command: "list", list: "sheets", value: "id", label: "title", empty: "Current sheet" } },
          { k: "range", l: "Range", t: "text", d: "", hint: "A1:B9, or leave blank and name a column." },
          { k: "col", l: "Whole column", t: "text", d: "", hint: "A single column letter." },
          { k: "format", l: "Format", t: "sel", o: FORMATS.map((f) => f.id), d: "general" },
        ],
        explain: [
          { k: "ref", l: "Cell", t: "text", d: "A1", req: true },
        ],
        create: [{ k: "title", l: "Name", t: "text", d: "Untitled sheet", req: true }],
      },
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  const scope = dispose.scope;

  /* ---- tools ---------------------------------------------------------------
     The three that existed keep their names, their parameters and the shape of
     what they return, because a tool contract is not a thing to quietly
     redefine — a saved workflow calling `sheets_set` must not break because the
     app grew up. What they gained is optional: a `sheet` to aim at, and the
     computed value beside the raw one. */

  /**
   * Every tool acts as the desk. See the long note where `desk` is declared.
   *
   * The two failure modes a model can actually do something about get their own
   * words. "There is nobody signed in" and "the person who was signed in has
   * been away long enough that their token died" are different situations with
   * the same PostgREST answer, and passing "Your session has expired. Sign in
   * again." to an agent — which cannot sign in — tells it to do the one thing
   * it has no way of doing. Both messages name the human action instead.
   */
  async function asDesk(what, fn) {
    const caller = deskCaller();
    if (!caller && os.data) {
      throw new Error(
        "Sheets has no signed-in desktop session to act for, so " + what + " has nowhere to go. " +
        "Ask the user to open the Sheets window in the desktop, then try again.");
    }
    try {
      return await fn(caller);
    } catch (e) {
      if (/session has expired/i.test(e.message)) {
        /* Dropped rather than retried: the token is dead and holding it only
           produces the same failure on the next call. */
        desk = null;
        throw new Error(
          "The desktop session Sheets was acting for has expired, so " + what + " could not " +
          "happen. Ask the user to reopen the Sheets window, then try again.");
      }
      throw e;
    }
  }

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "sheets_read",
    description:
      "Read the populated cells of the user's Sheets app. Returns only cells that have a value, " +
      "as A1 references — an empty grid returns an empty list. Each cell reports what was typed " +
      "(`value`, which for a formula is the formula itself) and what it currently evaluates to " +
      "(`text`). Any circular references are reported separately: a sheet with a cycle still " +
      "reads, it just has #CYCLE! where the loop is.",
    parameters: {
      sheet: { type: "string", description: "Which sheet, by name or id. Defaults to the open one." },
    },
    output: {
      schema: {
        type: "object", additionalProperties: true,
        properties: {
          cells: {
            type: "array",
            items: { type: "object", additionalProperties: true,
                     properties: { ref: { type: "string" }, value: { type: "string" },
                                   text: { type: "string" }, error: { type: "string" } } },
          },
          cycles: { type: "array", items: { type: "string" } },
        },
      },
      render: (_a, v) => {
        if (!v.cells.length) return [{ type: "text", text: "The sheet is empty." }];
        const lines = v.cells.map((c) => (c.value[0] === "=" ? c.ref + "=" + c.value + " → " + c.text
                                                             : c.ref + "=" + c.value));
        const cyc = (v.cycles || []).length
          ? "\nCircular references: " + v.cycles.join("; ")
          : "";
        return [{ type: "text", text: lines.join(", ") + cyc }];
      },
    },
    execute(args, exec) {
      return asDesk("reading the sheet", async (caller) => {
        const id = await resolveHint(caller, args.sheet);
        const r = await invoke("used", { id }, caller);
        scope.observe({ actor: "agent", verb: "read", target: "sheet",
                        summary: "read " + r.cells.length + " cells from " + r.title,
                        sessionId: exec && exec.agent ? exec.agent.session.id : null });
        return r;
      });
    },
    presentCall: (a) => ({ card: "generic", title: "Read " + (a.sheet || "the sheet"), kind: "other" }),
  })), "app-sheets: tool sheets_read");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "sheets_set",
    description:
      "Write one or more cells in the user's Sheets app. References are A1 style. A value " +
      "beginning with '=' is a FORMULA and is evaluated by the sheet, not stored as text: " +
      "=SUM(B2:B9), =AVG(C1:C10), =MIN/MAX/COUNT over a range, =IF(D6>1000,\"over\",\"ok\"), and " +
      "arithmetic with + - * / ^ % and parentheses. Write the formula rather than the answer — " +
      "the whole point is that the user's numbers stay live when they edit them. " +
      "Available functions: " + FUNCTION_NAMES.join(", ") + ". " +
      "The response says which cells changed as a result, including ones you did not write.",
    parameters: {
      cells: {
        type: "array", required: true,
        description: "Cells to write.",
        items: {
          type: "object", additionalProperties: false,
          properties: { ref: { type: "string" }, value: { type: "string" } },
        },
      },
      sheet: { type: "string", description: "Which sheet, by name or id. Defaults to the open one." },
    },
    output: {
      schema: {
        type: "object", additionalProperties: true,
        properties: { applied: { type: "number" }, changed: { type: "array", items: { type: "string" } } },
      },
      render: (_a, v) => [{
        type: "text",
        text: "Wrote " + v.applied + " cell(s)." +
              (v.changed && v.changed.length > v.applied
                ? " " + (v.changed.length - v.applied) + " dependent cell(s) recalculated."
                : ""),
      }],
    },
    execute(args, exec) {
      return asDesk("writing to the sheet", async (caller) => {
        const id = await resolveHint(caller, args.sheet);
        const r = await invoke("setMany", { id, cells: args.cells }, caller);
        scope.observe({ actor: "agent", verb: "write", target: "sheet",
                        summary: "wrote " + r.applied + " cells",
                        sessionId: exec && exec.agent ? exec.agent.session.id : null });
        return r;
      });
    },
    presentCall: (a) => ({ card: "generic", title: "Write " + (a.cells || []).length + " cell(s)",
                           kind: "other", rawInput: a }),
  })), "app-sheets: tool sheets_set");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "sheets_find",
    description:
      "Find cells whose value contains a string, returning their A1 references. Use this to " +
      "locate a label or a figure before reading or overwriting it, rather than reading the " +
      "whole grid. Matches both what was typed and what the cell displays, so searching for a " +
      "total you can see finds the formula that produces it.",
    parameters: {
      q: { type: "string", required: true, description: "Text to look for." },
      sheet: { type: "string", description: "Which sheet, by name or id. Defaults to the open one." },
    },
    output: {
      schema: { type: "object", additionalProperties: true,
        properties: { hits: { type: "array", items: { type: "object", additionalProperties: true,
          properties: { ref: { type: "string" }, value: { type: "string" }, text: { type: "string" } } } } } },
      render: (a, v) => [{ type: "text", text: v.hits.length
        ? v.hits.map((h) => h.ref + "=" + h.value + (h.value !== h.text ? " → " + h.text : "")).join(", ")
        : 'No cell contains "' + a.q + '".' }],
    },
    execute(args, exec) {
      return asDesk("searching the sheet", async (caller) => {
        const id = await resolveHint(caller, args.sheet);
        const r = await invoke("find", { id, q: args.q }, caller);
        scope.observe({ actor: "agent", verb: "read", target: args.q,
                        summary: 'searched the sheet for "' + args.q + '"',
                        sessionId: exec && exec.agent ? exec.agent.session.id : null });
        return r;
      });
    },
    presentCall: (a) => ({ card: "generic", title: 'Find "' + a.q + '" in the sheet', kind: "other", rawInput: a }),
  })), "app-sheets: tool sheets_find");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "sheets_list",
    description:
      "List the user's spreadsheets — there is more than one now. Call this before reading or " +
      "writing when the user names a sheet, so you aim at the right one instead of whichever " +
      "was last open.",
    parameters: {},
    output: {
      schema: {
        type: "object", additionalProperties: true,
        properties: { sheets: { type: "array", items: { type: "object", additionalProperties: true,
          properties: { id: { type: "string" }, title: { type: "string" } } } } },
      },
      render: (_a, v) => [{
        type: "text",
        text: v.sheets.length
          ? v.sheets.map((s) => s.title + " (" + ((s.meta && s.meta.cells) || 0) + " cells" +
              (s.meta && s.meta.formulas ? ", " + s.meta.formulas + " formulas" : "") + ")").join("; ")
          : "There are no sheets yet.",
      }],
    },
    execute() {
      return asDesk("listing sheets", (caller) => invoke("list", {}, caller));
    },
    presentCall: () => ({ card: "generic", title: "List spreadsheets", kind: "other" }),
  })), "app-sheets: tool sheets_list");

  console.log("[app-sheets] layer 3 registered - 20 commands, 4 tools, " +
              FUNCTION_NAMES.length + " formula functions");
}
