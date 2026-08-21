/* Database — the browser half of @magna/app-database.
 *
 * Three panels over one report: what this account MAY DO, which app.* tables
 * answered and with how many rows, and the rows themselves.
 *
 * The window it replaces looked exactly like a database client and was a
 * drawing of one. So the rule here is that every figure on screen is traceable
 * to a query: the panels say which one, and where a fact could not be obtained
 * they say that instead of filling the space. The most important sentence in
 * the whole app is the one repeated at the bottom of every panel — the wall is
 * in the database, not in this window.
 *
 * There is no polling. A report is a dozen round trips to PostgREST, and a
 * permissions screen that re-asks every two seconds is a load generator with a
 * conscience. It shows when it asked and offers to ask again.
 */

export const manifest = { id: "db", name: "Database" };

const TABS = [
  { k: "may",    l: "What you may do" },
  { k: "tables", l: "Tables" },
  { k: "data",   l: "Your data" },
];

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

function clock(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
}

function day(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toISOString().slice(0, 10);
}

function num(n) {
  return n == null ? "—" : String(n);
}

export function mount(host, root) {
  root.innerHTML = "";
  /* Never assign root.className: this element is the Console's own window
     body and its class is what positions it below the title bar. Assigning
     wipes it and the app draws over the titlebar. Styling is scoped by the
     data-mv-app attribute the OS stamps here, so no class is needed. */

  const style = document.createElement("style");
  /* Two rules being followed to the letter here, both of them scars.

     EVERY selector is scoped to [data-mv-app="db"], not merely prefixed with
     .db-. A plugin's styles land in the same global sheet as the Console's,
     and a bare class name is a bet that nobody else ever picks it — a bet the
     Brain plugin lost when .br-canvas collided and its layout collapsed. This
     app would have lost it too and worse: the verdict chip below wanted to be
     called .v, and .v is already a Console class, used in every key/value row
     it draws. One unscoped rule here would have restyled half the desktop.

     And every colour carries a literal fallback. Theme variables do not exist
     until a theme applies, and a permissions screen rendering black on black
     is the one screen a person must be able to read. */
  style.textContent = `
    /* The root rule targets the attribute, not a class: this element is the
   Console's own window body and assigning className to it wipes win-body. */
[data-mv-app="db"]{height:100%;display:flex;flex-direction:column;font-size:13px;overflow:hidden;
  color:var(--tx-2, #B4B9C6)}
    [data-mv-app="db"] .db-top{flex:none;padding:10px 14px 0;
      border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
    [data-mv-app="db"] .db-idn{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;margin-bottom:9px}
    [data-mv-app="db"] .db-store{font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;padding:2px 8px;
      border-radius:999px;border:1px solid currentColor;white-space:nowrap}
    [data-mv-app="db"] .db-store[data-s="postgres"]{color:var(--private, #35D08A)}
    [data-mv-app="db"] .db-store[data-s="domain"]{color:var(--public, #E3A33A)}
    [data-mv-app="db"] .db-who{font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:12px;
      color:var(--tx-2, #B4B9C6)}
    [data-mv-app="db"] .db-when{margin-left:auto;font-size:11.5px;color:var(--tx-4, #8b90a0);display:flex;gap:9px;
      align-items:center}
    [data-mv-app="db"] .db-when button{min-height:26px;padding:0 10px;font:inherit;font-size:11.5px;
      border-radius:8px;cursor:pointer;border:1px solid var(--glass-line-2, rgba(255,255,255,.17));
      background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #B4B9C6)}
    [data-mv-app="db"] .db-when button:hover{background:var(--glass-3, rgba(255,255,255,.09));
      color:var(--tx, #EAEDF2)}
    [data-mv-app="db"] .db-tabs{display:flex;gap:2px}
    [data-mv-app="db"] .db-tabs button{border:0;background:transparent;color:var(--tx-4, #8b90a0);font:inherit;
      font-size:12px;padding:6px 12px;border-radius:8px 8px 0 0;cursor:pointer;min-height:auto}
    [data-mv-app="db"] .db-tabs button[aria-selected="true"]{background:var(--glass-3, rgba(255,255,255,.09));
      color:var(--tx, #EAEDF2)}
    [data-mv-app="db"] .db-body{flex:1;overflow:auto;padding:14px}
    [data-mv-app="db"] .db-lead{max-width:74ch;line-height:1.65;color:var(--tx-3, #787E8D);font-size:12.5px;
      margin:0 0 14px}
    [data-mv-app="db"] .db-lead strong{color:var(--tx-2, #B4B9C6);font-weight:600}
    [data-mv-app="db"] h4.db-sec{font-size:11px;letter-spacing:.07em;text-transform:uppercase;
      color:var(--tx-4, #8b90a0);font-weight:650;margin:20px 0 8px}
    [data-mv-app="db"] h4.db-sec:first-child{margin-top:0}

    [data-mv-app="db"] .db-ws{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px}
    [data-mv-app="db"] .db-ws .db-w{border:1px solid var(--glass-line, rgba(255,255,255,.11));border-radius:10px;
      padding:7px 11px;background:var(--glass-2, rgba(255,255,255,.06));min-width:150px}
    [data-mv-app="db"] .db-ws .db-w[data-active="true"]{border-color:var(--accent, #4C86FF)}
    [data-mv-app="db"] .db-ws .db-w b{display:block;font-size:12.5px;color:var(--tx, #EAEDF2);font-weight:600}
    [data-mv-app="db"] .db-ws .db-w span{font-size:11px;color:var(--tx-4, #8b90a0);
      font-family:var(--mono, ui-monospace, Menlo, monospace)}

    [data-mv-app="db"] .db-may{display:flex;flex-direction:column;gap:9px}
    [data-mv-app="db"] .db-card{border:1px solid var(--glass-line, rgba(255,255,255,.11));border-radius:10px;
      background:var(--glass-2, rgba(255,255,255,.06));padding:11px 13px}
    [data-mv-app="db"] .db-q{display:flex;gap:9px;align-items:baseline}
    [data-mv-app="db"] .db-q h5{margin:0;font-size:13px;font-weight:600;color:var(--tx, #EAEDF2);flex:1;min-width:0}
    [data-mv-app="db"] .db-v{font-size:10px;letter-spacing:.06em;text-transform:uppercase;padding:2px 8px;
      border-radius:999px;border:1px solid currentColor;white-space:nowrap;font-weight:650}
    [data-mv-app="db"] .db-v[data-v="yes"]{color:var(--private, #35D08A)}
    [data-mv-app="db"] .db-v[data-v="no"]{color:var(--fail, #FF5A52)}
    [data-mv-app="db"] .db-v[data-v="unknown"]{color:var(--tx-4, #8b90a0)}
    [data-mv-app="db"] .db-how{margin:7px 0 0;font-size:12px;line-height:1.6;color:var(--tx-3, #787E8D);
      max-width:82ch}
    [data-mv-app="db"] .db-how b{color:var(--tx-2, #B4B9C6);font-weight:600}
    [data-mv-app="db"] .db-pol{margin-top:9px;border-top:1px dashed var(--glass-line-2, rgba(255,255,255,.17));
      padding-top:8px;font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:11px;
      color:var(--tx-4, #8b90a0);line-height:1.7;overflow-x:auto}
    [data-mv-app="db"] .db-pol i{color:var(--tx-3, #787E8D);font-style:normal}
    [data-mv-app="db"] .db-pol em{color:var(--tx-2, #B4B9C6);font-style:normal}

    [data-mv-app="db"] table.db-t{border-collapse:collapse;width:100%;font-size:12.5px}
    [data-mv-app="db"] table.db-t th{position:sticky;top:0;background:var(--glass-2, rgba(255,255,255,.06));
      color:var(--tx-4, #8b90a0);font-size:10.5px;letter-spacing:.05em;text-align:left;padding:7px 10px;
      font-weight:650;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
    [data-mv-app="db"] table.db-t td{padding:7px 10px;
      border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));color:var(--tx-3, #787E8D);
      vertical-align:top}
    [data-mv-app="db"] table.db-t td.db-n{font-family:var(--mono, ui-monospace, Menlo, monospace);
      text-align:right;white-space:nowrap;color:var(--tx-2, #B4B9C6)}
    [data-mv-app="db"] table.db-t td.db-m{font-family:var(--mono, ui-monospace, Menlo, monospace);
      color:var(--tx-2, #B4B9C6);white-space:nowrap}
    [data-mv-app="db"] table.db-t td.db-dim{color:var(--tx-4, #8b90a0)}
    [data-mv-app="db"] table.db-t td small{display:block;color:var(--tx-4, #8b90a0);font-size:11px;line-height:1.5;
      margin-top:2px;white-space:normal;font-family:inherit}
    [data-mv-app="db"] table.db-t tr[data-pick]{cursor:pointer}
    [data-mv-app="db"] table.db-t tr[data-pick]:hover td{background:var(--glass-3, rgba(255,255,255,.09))}
    [data-mv-app="db"] table.db-t tr[aria-current="true"] td{background:var(--glass-3, rgba(255,255,255,.09));
      color:var(--tx-2, #B4B9C6)}
    [data-mv-app="db"] .db-wide{width:34%}

    [data-mv-app="db"] .db-bar{height:5px;border-radius:3px;background:var(--glass-3, rgba(255,255,255,.09));
      overflow:hidden;min-width:70px;margin-top:5px}
    [data-mv-app="db"] .db-bar i{display:block;height:100%;background:var(--accent, #4C86FF)}
    [data-mv-app="db"] .db-note{margin:12px 0 0;font-size:11.5px;line-height:1.65;color:var(--tx-4, #8b90a0);
      max-width:80ch}
    [data-mv-app="db"] .db-foot{flex:none;padding:9px 14px;
      border-top:1px solid var(--glass-line, rgba(255,255,255,.11));font-size:11.5px;color:var(--tx-4, #8b90a0);
      line-height:1.55}
    [data-mv-app="db"] .db-foot b{color:var(--tx-3, #787E8D);font-weight:600}
    [data-mv-app="db"] .db-empty{color:var(--tx-4, #8b90a0);padding:22px 2px;max-width:62ch;line-height:1.7}
    [data-mv-app="db"] .db-err{color:var(--fail, #FF5A52);padding:22px 2px;max-width:62ch;line-height:1.7}
  `;
  root.appendChild(style);

  const top = document.createElement("div");
  top.className = "db-top";
  const body = document.createElement("div");
  body.className = "db-body";
  const foot = document.createElement("div");
  foot.className = "db-foot";
  root.appendChild(top);
  root.appendChild(body);
  root.appendChild(foot);

  let report = null;
  let tab = "may";
  let pickedApp = "";
  let alive = true;

  /* ---- panels ------------------------------------------------------------ */

  function policyBlock(name, pol) {
    if (!pol) return "";
    const line = (op, pred) => pred
      ? '<div><i>' + esc(op) + '</i> &nbsp;<em>' + esc(pred) + "</em></div>"
      : "";
    return '<div class="db-pol">' +
      "<div>app." + esc(name) + " &mdash; " + esc(pol.file) + "</div>" +
      line("select", pol.select) + line("insert", pol.insert) +
      line("update", pol.update) + line("delete", pol.delete) +
      (pol.note ? '<div style="margin-top:5px">' + esc(pol.note) + "</div>" : "") +
      "</div>";
  }

  function panelMay(r) {
    if (r.store !== "postgres") {
      return '<p class="db-lead"><strong>There is no database in this deployment.</strong> ' +
        "So there is nothing to grant, nothing to refuse, and no row-level security in force. " +
        "Each app keeps its data in a JSON file under ~/.dsh/storages on this machine, and a file " +
        "has no policies: anything that can read the file has all of it, and switching laptops leaves " +
        "the data behind.</p>" +
        '<div class="db-may">' + r.may.map(function (m) {
          return '<div class="db-card"><div class="db-q"><h5>' + esc(m.q) + "</h5>" +
            '<span class="db-v" data-v="' + esc(m.verdict) + '">' + esc(m.verdict) + "</span></div>" +
            '<p class="db-how">' + esc(m.how) + "</p></div>";
        }).join("") + "</div>" +
        '<p class="db-note">' + r.notes.map(esc).join("<br>") + "</p>" +
        (r.apps.length
          ? '<h4 class="db-sec">Apps running here</h4><p class="db-note">' +
            r.apps.map(function (a) { return esc(a.name); }).join(" · ") +
            " &mdash; each opens its own storage domain on this machine.</p>"
          : "");
    }

    const active = r.workspaces.filter(function (w) { return w.active; })[0];
    return '<p class="db-lead">These answers came from the database, not from this window. ' +
      "<strong>Row-level security is what enforces them</strong> — the policies run inside Postgres on " +
      "every row of every query, so they hold for a psql session, for a curl with your token, and for an " +
      "app whose author forgot to write a WHERE clause. Hiding a button here would change nothing; " +
      "removing a policy would change everything.</p>" +

      '<h4 class="db-sec">Signed in as</h4>' +
      '<div class="db-ws"><div class="db-w" data-active="true"><b>' + esc(r.identity.email || "unknown") + "</b>" +
        "<span>" + esc(r.identity.userId || "") + "</span></div></div>" +

      '<h4 class="db-sec">Workspaces you belong to</h4>' +
      '<div class="db-ws">' + r.workspaces.map(function (w) {
        return '<div class="db-w" data-active="' + (w.active ? "true" : "false") + '"><b>' + esc(w.name) +
          (w.active ? " · active" : "") + "</b><span>" + esc(w.role || "no membership row") +
          " · " + esc(w.id) + "</span></div>";
      }).join("") + "</div>" +
      '<p class="db-note">' +
        (r.workspaces.length === 1
          ? "One workspace. Membership is what every policy in this schema tests, so this list is also the "
          : r.workspaces.length + " workspaces. Membership is what every policy in this schema tests, so this list is also the ") +
        "complete set of rows the database will ever hand you. The active one — " +
        esc(active ? active.name : "none") + " — is where anything you create is filed." +
      "</p>" +

      '<h4 class="db-sec">What you may do</h4>' +
      '<div class="db-may">' + r.may.map(function (m) {
        return '<div class="db-card"><div class="db-q"><h5>' + esc(m.q) + "</h5>" +
          '<span class="db-v" data-v="' + esc(m.verdict) + '">' +
          (m.verdict === "yes" ? "may" : m.verdict === "no" ? "may not" : "unknown") + "</span></div>" +
          '<p class="db-how">' + esc(m.how) + "</p>" +
          policyBlock(m.table, (r.tables.filter(function (t) { return t.name === m.table; })[0] || {}).policy) +
          "</div>";
      }).join("") + "</div>" +

      '<p class="db-note"><b>How to read these.</b> A read was <b>probed</b>: a select ran with your token ' +
      "and either answered or did not, and nothing changed either way. A write was <b>not probed</b> — " +
      "proving a delete by deleting is a bug, not a diagnostic — so it is answered from the policy " +
      "predicate above it and your membership role, both shown. The predicates are transcribed from the " +
      "migration named beside them; the database is the authority and this is a copy of it.</p>";
  }

  function panelTables(r) {
    if (r.store !== "postgres") {
      return '<p class="db-empty">No database, so no tables and no policies. ' +
        "The Tables panel has nothing honest to show until SUPABASE_URL is set.</p>";
    }
    return '<p class="db-lead">Every table in the <strong>app</strong> schema, asked twice. ' +
      '<strong>Visible to you</strong> is a counting select with no workspace filter at all — whatever ' +
      "row-level security itself handed back. <strong>In this workspace</strong> is os.data.grants(), " +
      "counting the active workspace. The gap between the two columns is the other workspaces you " +
      "belong to; there is no third number, because rows outside them do not exist as far as your " +
      "token is concerned.</p>" +

      '<table class="db-t"><thead><tr>' +
        "<th>Table</th><th>Select</th>" +
        '<th style="text-align:right">Visible to you</th>' +
        '<th style="text-align:right">In this workspace</th>' +
      "</tr></thead><tbody>" +
      r.tables.map(function (t) {
        const pol = t.policy || {};
        return "<tr><td><b>app." + esc(t.name) + "</b>" +
            (pol.what ? "<small>" + esc(pol.what) + "</small>" : "") + "</td>" +
          '<td class="db-m">' + (t.ok ? "answered " + esc(t.status) : "refused " + esc(t.status || "—")) +
            (t.unreachable ? "<small>" + esc(t.unreachable) + "</small>" : "") + "</td>" +
          '<td class="db-n">' + esc(num(t.rows)) + "</td>" +
          '<td class="db-n">' + esc(num(t.inWorkspace)) + "</td></tr>";
      }).join("") + "</tbody></table>" +

      '<p class="db-note"><b>A zero is not a refusal, and that is the design.</b> Row-level security does ' +
      "not reject a select — it filters one. A table showing 0 is either a table you may read that is " +
      "empty, or one where every row belongs to someone else, and from outside the database those are " +
      "deliberately the same answer: telling them apart would turn every table into an oracle for what " +
      "other people have. A refusal in the Select column is something else entirely — a missing GRANT " +
      "or an expired token — and it is reported with the status the database sent.</p>" +

      '<p class="db-note">Two smaller honesties. The <b>In this workspace</b> column comes from ' +
      "os.data.grants(), which reads its counts through a bare fetch where a refusal leaves no " +
      "Content-Range and lands as 0 — so trust the Select column, not that number, for whether a table " +
      "answered. And the <b>rag</b> schema's seven tables are not listed: os.data sends " +
      "Accept-Profile: app, so this window cannot reach them at all.</p>";
  }

  function panelData(r) {
    if (r.store !== "postgres") {
      return '<p class="db-empty">Your data is in JSON files on this machine, one per app, under ' +
        "~/.dsh/storages. This window will not guess at their contents: ask each app.</p>";
    }
    const s = r.storage;
    const biggest = r.byApp.reduce(function (n, a) { return Math.max(n, a.count || 0); }, 0) || 1;
    const picked = pickedApp || (r.byApp[0] && r.byApp[0].appId) || "";
    const pickedRow = r.byApp.filter(function (a) { return a.appId === picked; })[0];

    let out = '<p class="db-lead">One table holds every app\'s documents — docs, notes, decks, sheets, ' +
      "saved requests, workflows — with <strong>app_id</strong> as the discriminator. They share one set " +
      "of policies rather than six, which is one rule to get right instead of six chances to get one " +
      "wrong. Counts below are one select per installed app, filtered to this workspace, excluding the " +
      "Trash.</p>";

    out += '<h4 class="db-sec">Per-app storage</h4>';
    out += r.byApp.length
      ? '<table class="db-t"><thead><tr><th>app_id</th><th>App</th>' +
        '<th style="text-align:right">Documents</th><th></th></tr></thead><tbody>' +
        r.byApp.map(function (a) {
          const w = Math.round(((a.count || 0) / biggest) * 100);
          return '<tr data-pick="' + esc(a.appId) + '" aria-current="' + (a.appId === picked) + '">' +
            '<td class="db-m">' + esc(a.appId) + "</td><td>" + esc(a.name) +
            (a.error ? "<small>" + esc(a.error) + "</small>" : "") + "</td>" +
            '<td class="db-n">' + (a.count == null ? "—" : esc(a.count) + (a.capped ? "+" : "")) + "</td>" +
            '<td class="db-wide"><div class="db-bar"><i style="width:' + w + '%"></i></div></td></tr>';
        }).join("") + "</tbody></table>"
      : '<p class="db-empty">No app holds a document in this workspace yet.</p>';

    /* The reconciliation. Without it the per-app numbers and the table count
       disagree and the window looks broken; with it, the difference is the
       Trash and the apps that are gone — both real things worth seeing. */
    out += '<p class="db-note"><b>Reconciling.</b> app.documents holds ' + esc(num(s.total)) +
      " rows in this workspace: " + esc(num(s.accounted)) + " listed above, " + esc(num(s.trashed)) +
      " soft-deleted and still restorable" +
      (s.orphaned == null
        ? ", and the remainder unaccounted for."
        : s.orphaned > 0
          ? ", and " + esc(s.orphaned) + " belonging to an app_id no installed app claims — a document " +
            "outlives the plugin that made it, by design, so removing an app does not remove its work."
          : ", and nothing left over.") +
      (r.byApp.some(function (a) { return a.capped; })
        ? " One app hit the accessor's 500-row ceiling, so its figure is a floor, not a total."
        : "") +
      " Apps holding nothing are not listed.</p>";

    if (pickedRow && pickedRow.docs.length) {
      out += '<h4 class="db-sec">app.documents &middot; ' + esc(pickedRow.appId) +
        " &middot; showing " + pickedRow.docs.length + " of " + esc(num(pickedRow.count)) + "</h4>" +
        '<table class="db-t"><thead><tr><th>Title</th><th>kind</th><th>updated</th><th>id</th></tr></thead><tbody>' +
        pickedRow.docs.map(function (d) {
          return "<tr><td>" + esc(d.title || "Untitled") + "</td>" +
            '<td class="db-m">' + esc(d.kind || "") + "</td>" +
            '<td class="db-m">' + esc(day(d.updated_at)) + "</td>" +
            '<td class="db-m db-dim">' + esc(String(d.id).slice(0, 8)) + "</td></tr>";
        }).join("") + "</tbody></table>" +
        '<p class="db-note">Titles and metadata only. The accessor deliberately leaves the body out of a ' +
        "list — fifty decks would be megabytes of slides to draw fifty titles.</p>";
    }

    out += '<h4 class="db-sec">app.tasks &middot; ' + esc(r.tasks.count) + " in this workspace</h4>";
    out += r.tasks.rows.length
      ? '<table class="db-t"><thead><tr><th>Task</th><th>status</th><th>from</th><th>due</th></tr></thead><tbody>' +
        r.tasks.rows.map(function (t) {
          return "<tr><td>" + esc(t.title) + "</td>" +
            '<td class="db-m">' + esc(t.status) + "</td>" +
            '<td class="db-m">' + esc(t.source) + "</td>" +
            '<td class="db-m">' + esc(day(t.due_at)) + "</td></tr>";
        }).join("") + "</tbody></table>" +
        '<p class="db-note">Tasks are their own table because these columns are the questions asked of ' +
        "them — what is open, what is due, what came from Jira. <b>from</b> is provenance: a task the " +
        "agent inferred from a meeting has to be visibly different from one you wrote, because one of " +
        "them can be wrong.</p>"
      : '<p class="db-empty">No tasks in this workspace.</p>';

    return out;
  }

  /* ---- chrome ------------------------------------------------------------ */

  function drawTop() {
    const r = report;
    const store = r ? r.store : "postgres";
    top.innerHTML =
      '<div class="db-idn">' +
        '<span class="db-store" data-s="' + esc(store) + '">' +
          (store === "postgres" ? "Postgres · row-level security" : "Storage domain · this machine") +
        "</span>" +
        '<span class="db-who">' +
          (r && r.store === "postgres"
            ? esc(r.identity.email || "signed in") +
              (r.role ? " · " + esc(r.role) : "") +
              (r.activeWorkspace ? " · " + esc(String(r.activeWorkspace).slice(0, 8)) : "")
            : r ? "no database configured" : "asking the database…") +
        "</span>" +
        '<span class="db-when">' + (r ? "asked at " + clock(r.at) : "") +
          '<button type="button" data-again>Ask again</button></span>' +
      "</div>" +
      '<div class="db-tabs">' + TABS.map(function (t) {
        return '<button type="button" data-tab="' + t.k + '" aria-selected="' + (t.k === tab) + '">' +
          esc(t.l) + "</button>";
      }).join("") + "</div>";
  }

  function drawFoot() {
    const r = report;
    foot.innerHTML = r && r.store === "postgres"
      ? "<b>Nothing here was written.</b> Every figure came back from a select made with your own access " +
        "token — the same select with someone else's returns their rows. What keeps the two apart is a " +
        "policy inside the database, not this window."
      : "<b>No database.</b> Nothing here is enforced by anything — the desktop is single-user by " +
        "construction until SUPABASE_URL is set.";
  }

  function draw() {
    drawTop();
    drawFoot();
    if (!report) { body.innerHTML = '<p class="db-empty">Asking the database what you may do…</p>'; return; }
    body.innerHTML = tab === "tables" ? panelTables(report)
      : tab === "data" ? panelData(report)
      : panelMay(report);
    body.scrollTop = 0;
  }

  async function load(again) {
    try {
      const r = await host.invoke("report");
      if (!alive) return;
      report = r;
      draw();
      if (again) {
        host.observe({ verb: "read", target: "grants",
          summary: "re-asked the database what this account may do" });
      }
    } catch (e) {
      if (!alive) return;
      body.innerHTML = '<p class="db-err">The report failed: ' + esc(e.message) + "</p>" +
        '<p class="db-empty">That message is the database\'s or the OS\'s own — it is not translated here, ' +
        "because a permissions screen that softens a failure into a blank panel is how a broken policy " +
        "goes unnoticed.</p>";
      drawTop();
      drawFoot();
    }
  }

  root.addEventListener("click", function (e) {
    const t = e.target.closest("[data-tab]");
    if (t) {
      tab = t.getAttribute("data-tab");
      draw();
      /* Machine-local, and only that: which panel was open is a property of
         this laptop, not of the person. Losing it on a new machine is correct. */
      host.invoke("remember", { tab: tab, app: pickedApp }).catch(function () {});
      return;
    }
    if (e.target.closest("[data-again]")) { load(true); return; }
    const p = e.target.closest("[data-pick]");
    if (p) {
      pickedApp = p.getAttribute("data-pick");
      draw();
      host.invoke("remember", { tab: tab, app: pickedApp }).catch(function () {});
    }
  });

  /* Restore the last view before the first report lands, so the window opens
     where it was left rather than snapping across a moment later. */
  host.invoke("view").then(function (v) {
    if (!alive || !v) return;
    tab = v.tab || tab;
    pickedApp = v.app || "";
    if (report) draw();
  }).catch(function () {});

  draw();
  load(false);
  host.observe({ verb: "open", target: "grants",
    summary: "opened the database window and asked what this account may do" });

  /* No timers to clear — this window asks when told to. The teardown is still
     here because it is the contract, and because a report in flight must not
     write into a window that has closed. */
  return function unmount() {
    alive = false;
  };
}
