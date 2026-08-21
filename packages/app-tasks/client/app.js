/* Tasks — the browser half of @magna/app-tasks.
 *
 * The screen has one job beyond showing work: never let you forget where a
 * task came from. A line somebody typed into a meeting note, a suggestion a
 * model made about that line, and an issue Jira already owns are three
 * different kinds of thing, and a board that draws them identically is a board
 * that quietly launders a guess into a commitment.
 *
 * So provenance is not a footnote in a detail panel. Every card carries it:
 * written, from notes (with the note it came from, one click away), or the Jira
 * key. The source filter is in the toolbar rather than behind a menu, because
 * "show me only what I actually agreed to" is a question people ask often.
 *
 * Extraction is a two-step by construction. `extract` returns candidates and
 * saves nothing; `confirmTasks` saves what the review sheet was told to save.
 * There is no code path in this file that turns notes into tasks without a
 * click on a button labelled with the number it is about to save.
 */

export const manifest = { id: "tasks", name: "Tasks" };

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ico = (id, cls) => '<svg class="ico ' + (cls || "") + '"><use href="#' + id + '"/></svg>';

/* Four columns, not five. `dropped` is a real status and it is deliberately
   not a column: a board is a picture of live work, and a lane of abandoned
   cards makes it look busier than it is. The list view shows them. */
const COLS = [
  ["open", "To do"],
  ["doing", "Doing"],
  ["blocked", "Blocked"],
  ["done", "Done"],
];

const SOURCE = {
  user:    { label: "written",    cls: "src-user",    why: "Somebody typed this in themselves." },
  meeting: { label: "from notes", cls: "src-meeting", why: "Extracted from meeting notes and confirmed by a person before it was saved." },
  jira:    { label: "Jira",       cls: "src-jira",    why: "Imported from Jira. Jira owns its status, priority and due date." },
  agent:   { label: "agent",      cls: "src-agent",   why: "Proposed by an agent." },
};

const FILTERS = [
  ["all", "Everything"],
  ["user", "Written"],
  ["meeting", "From meetings"],
  ["jira", "Jira"],
];

const DAY = 86400000;

/** A due date as a person reads one, and whether it is late. */
function dueOf(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const theirs = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((theirs - midnight) / DAY);
  let label;
  if (days === 0) label = "today";
  else if (days === 1) label = "tomorrow";
  else if (days === -1) label = "yesterday";
  else if (days < 0) label = Math.abs(days) + " days late";
  else if (days < 7) label = d.toLocaleDateString(undefined, { weekday: "short" });
  else label = d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  /* The value for a <input type="date">, built from LOCAL components rather
     than from toISOString(). A due date stored at the end of a working day is
     the next day in UTC for anyone far enough west, and the date field would
     show — and then save — a day that nobody chose. */
  const pad = (n) => String(n).padStart(2, "0");
  const local = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  return { label, late: days < 0, soon: days >= 0 && days <= 1, iso: local };
}

const PRIORITY_LABEL = { 1: "urgent", 2: "high", 3: "normal", 4: "low", 5: "someday" };

export function mount(host, root, win) {
  root.innerHTML = "";
  /* Never assign root.className — this element is the Console's own window body
     and its class is what positions it below the title bar. */

  const style = document.createElement("style");
  style.textContent = STYLE;
  root.appendChild(style);

  const bar = document.createElement("div");
  bar.className = "tk-bar";
  const main = document.createElement("div");
  main.className = "tk-main";
  root.appendChild(bar);
  root.appendChild(main);

  let view = "board";          /* board | list | notes */
  let filter = "all";
  let showDropped = false;
  let data = { store: null, tasks: [], notes: [], jira: null };
  let noteId = null;           /* the meeting note open in the notes pane */
  let noteText = "";
  let noteDirty = false;
  let models = { available: false, models: [], chosen: "" };
  let flash = null;            /* one line of feedback under the toolbar */
  let sheetOpen = false;
  let busy = false;
  /* Held out here rather than inside wireDrag so the poll can see it: a refresh
     that lands mid-drag replaces the element under the cursor, and the drop
     silently does nothing. */
  let dragging = null;

  /* ---- data ------------------------------------------------------------- */

  async function load() {
    data = await host.invoke("board");
    return data;
  }

  function noteTitle(id) {
    const n = data.notes.filter((x) => x.id === id)[0];
    return n ? n.title : null;
  }

  function visible() {
    return data.tasks.filter((t) => {
      if (filter !== "all" && t.source !== filter) return false;
      if (!showDropped && t.status === "dropped") return false;
      return true;
    });
  }

  /* ---- toolbar ---------------------------------------------------------- */

  function drawBar() {
    const st = data.store || {};
    const counts = { all: 0, user: 0, meeting: 0, jira: 0 };
    for (const t of data.tasks) {
      if (t.status === "dropped") continue;
      counts.all++;
      if (counts[t.source] !== undefined) counts[t.source]++;
    }
    const jira = data.jira || {};

    bar.innerHTML =
      '<div class="tk-tabs" role="tablist">' +
        [["board", "Board"], ["list", "List"], ["notes", "Meeting notes"]].map(([k, l]) =>
          '<button class="tk-tab" role="tab" aria-selected="' + (view === k) + '" data-view="' + k + '">' +
          esc(l) + "</button>").join("") +
      "</div>" +

      (view === "notes" ? "" :
        '<div class="tk-chips">' +
          FILTERS.map(([k, l]) =>
            '<button class="tk-chip" aria-pressed="' + (filter === k) + '" data-filter="' + k + '">' +
            esc(l) + '<span class="tk-n">' + (counts[k] === undefined ? 0 : counts[k]) + "</span></button>").join("") +
        "</div>") +

      '<span class="tk-sp"></span>' +

      '<button class="tk-btn" data-act="sync"' + (busy ? " disabled" : "") +
        ' title="' + esc(jira.message || "") + '">' +
        ico("i-reload") + "<span>" + (jira.connected ? "Sync Jira" : "Jira") + "</span></button>" +
      '<button class="tk-btn pri" data-act="new">' + ico("i-plus") + "<span>New task</span></button>" +

      /* The store, in the toolbar, always. Which store is holding your work is
         not an advanced setting — it is the difference between "this is on
         every machine I sign in from" and "this is on this laptop only". */
      '<button class="tk-store" data-store="' + esc(st.mode || "") + '" data-act="store" ' +
        'title="' + esc(st.detail || "") + '">' + ico("i-db") + "<span>" + esc(st.label || "…") + "</span></button>";
  }

  /* ---- cards ------------------------------------------------------------ */

  function card(t) {
    const src = SOURCE[t.source] || SOURCE.user;
    const due = dueOf(t.due_at);
    const jira = t.source === "jira";
    const from = t.source === "meeting"
      ? (t.source_ref ? noteTitle(t.source_ref) : null)
      : null;
    const key = jira && t.external_id ? String(t.external_id).split(":").pop() : "";

    return (
      '<article class="tk-card" data-id="' + esc(t.id) + '" data-src="' + esc(t.source) + '"' +
        (jira ? "" : ' draggable="true"') + ' tabindex="0">' +
        '<div class="tk-ctop">' +
          '<span class="tk-pill ' + src.cls + '">' + esc(jira && key ? key : src.label) + "</span>" +
          '<span class="tk-pri" data-p="' + esc(t.priority) + '" title="priority ' +
            esc(t.priority) + " · " + esc(PRIORITY_LABEL[t.priority] || "") + '">P' + esc(t.priority) + "</span>" +
          (due ? '<span class="tk-due" data-late="' + due.late + '" data-soon="' + due.soon + '">' +
                 esc(due.label) + "</span>" : "") +
        "</div>" +
        '<p class="tk-title">' + esc(t.title) + "</p>" +
        /* The provenance line. For a meeting task it names the note, so the
           question "where did this come from?" is answered on the card rather
           than two clicks away. */
        (t.source === "meeting"
          ? '<p class="tk-from">' + ico("i-doc") + "<span>" +
            esc(from ? "from " + from : "from a meeting note that has since been deleted") + "</span></p>"
          : "") +
        (jira && t.external_url
          ? '<p class="tk-from">' + ico("i-ext") + '<a href="' + esc(t.external_url) +
            '" target="_blank" rel="noreferrer noopener">open in Jira</a></p>'
          : "") +
      "</article>"
    );
  }

  function drawBoard() {
    const rows = visible();
    const dropped = data.tasks.filter((t) => t.status === "dropped").length;
    main.innerHTML =
      storeBanner() + flashLine() +
      '<div class="tk-board">' +
        COLS.map(([status, label]) => {
          const mine = rows.filter((t) => t.status === status);
          return '<section class="tk-col" data-col="' + status + '">' +
            '<header class="tk-chead"><span>' + esc(label) + "</span>" +
            '<span class="tk-n">' + mine.length + "</span></header>" +
            '<div class="tk-drop" data-drop="' + status + '">' +
              (mine.length ? mine.map(card).join("")
                           : '<p class="tk-none">nothing here</p>') +
            "</div></section>";
        }).join("") +
      "</div>" +
      (dropped
        ? '<p class="tk-foot">' + dropped + " dropped task" + (dropped === 1 ? "" : "s") +
          ' — <button class="tk-link" data-view="list">see the list</button>. ' +
          "Nothing here is ever deleted; a task you decide not to do becomes a record that you decided.</p>"
        : "");
    wireDrag();
  }

  function drawList() {
    const rows = visible().slice().sort((a, b) =>
      String(a.due_at || "9999").localeCompare(String(b.due_at || "9999")) ||
      a.priority - b.priority);
    main.innerHTML =
      storeBanner() + flashLine() +
      '<label class="tk-toggle"><input type="checkbox" data-act="dropped"' +
        (showDropped ? " checked" : "") + "> show dropped</label>" +
      (rows.length
        ? '<table class="tk-list"><thead><tr><th>Source</th><th>Task</th><th>Due</th>' +
          "<th>Priority</th><th>Status</th></tr></thead><tbody>" +
          rows.map((t) => {
            const src = SOURCE[t.source] || SOURCE.user;
            const due = dueOf(t.due_at);
            const key = t.source === "jira" && t.external_id ? String(t.external_id).split(":").pop() : "";
            return '<tr data-id="' + esc(t.id) + '" data-status="' + esc(t.status) + '">' +
              '<td><span class="tk-pill ' + src.cls + '">' + esc(key || src.label) + "</span></td>" +
              "<td>" + esc(t.title) +
                (t.source === "meeting"
                  ? '<span class="tk-sub">from ' +
                    esc(t.source_ref ? (noteTitle(t.source_ref) || "a deleted note") : "a deleted note") + "</span>"
                  : "") + "</td>" +
              '<td>' + (due ? '<span class="tk-due" data-late="' + due.late + '">' + esc(due.label) + "</span>" : "—") + "</td>" +
              "<td>P" + esc(t.priority) + "</td>" +
              '<td><span class="tk-status">' + esc(t.status) + "</span></td></tr>";
          }).join("") + "</tbody></table>"
        : '<p class="tk-none big">Nothing matches this filter.</p>');
  }

  /* ---- meeting notes ---------------------------------------------------- */

  function drawNotes() {
    const list = data.notes;
    const open = list.filter((n) => n.id === noteId)[0] || null;
    main.innerHTML =
      storeBanner() + flashLine() +
      '<div class="tk-notes">' +
        '<aside class="tk-nlist">' +
          '<button class="tk-btn wide" data-act="new-note">' + ico("i-plus") + "<span>New notes</span></button>" +
          (list.length
            ? list.map((n) => {
                const promoted = Number((n.meta || {}).promoted || 0);
                return '<button class="tk-nrow" data-note="' + esc(n.id) + '" aria-current="' +
                  (n.id === noteId) + '"><span class="tk-ntitle">' + esc(n.title) + "</span>" +
                  '<span class="tk-nmeta">' +
                    esc(new Date(n.updated_at).toLocaleDateString()) +
                    (promoted ? " · " + promoted + " task" + (promoted === 1 ? "" : "s") + " taken"
                              : (n.meta || {}).extractedAt ? " · reviewed, none taken" : "") +
                  "</span></button>";
              }).join("")
            : '<p class="tk-none">No meeting notes yet.</p>') +
        "</aside>" +
        '<div class="tk-npane">' +
          (open || noteId === "new"
            ? '<input class="tk-ntitle-in" data-note-title placeholder="Title — blank uses the first line" value="' +
                esc(open ? open.title : "") + '">' +
              '<textarea class="tk-nbody" data-note-body placeholder="Paste or type the meeting notes. ' +
                'They are stored exactly as written — no task is created until you ask for suggestions ' +
                'and confirm them."></textarea>' +
              '<div class="tk-nacts">' +
                '<button class="tk-btn" data-act="save-note">' + ico("i-check") + "<span>Save notes</span></button>" +
                '<span class="tk-hint">Read with</span>' +
                '<select class="tk-sel" data-model>' +
                  '<option value="">rules only — no model</option>' +
                  models.models.map((m) =>
                    '<option value="' + esc(m) + '"' + (m === models.chosen ? " selected" : "") + ">" +
                    esc(m) + "</option>").join("") +
                "</select>" +
                /* Offered on an unsaved note as well: pasting notes and asking
                   what is in them is one intent, and making someone press Save
                   first is a step that exists only because the code needed it.
                   The handler saves on the way through. */
                '<button class="tk-btn pri" data-act="extract"' + (busy ? " disabled" : "") + ">" +
                  ico("i-spark") + "<span>Suggest action items</span></button>" +
                '<span class="tk-sp"></span>' +
                (open
                  ? '<button class="tk-btn danger" data-act="del-note">' + ico("i-x") + "<span>Delete</span></button>"
                  : "") +
              "</div>" +
              '<p class="tk-hint wide">' +
                (models.available
                  ? "A model reads the notes only when you pick one here, and only for this click. " +
                    "The rules never leave this machine."
                  : "No model runtime is mounted in this profile, so suggestions come from the rules alone — " +
                    "which is offline, repeatable, and can tell you which words made it think a line was a task.") +
              "</p>"
            : '<div class="tk-blank"><p>Meeting notes live here as documents you own.</p>' +
              "<p>Suggesting action items is a separate, explicit step, and every suggestion is shown for " +
              "confirmation before anything is saved. A task inferred from notes stays marked as inferred " +
              "for the rest of its life.</p></div>") +
        "</div>" +
      "</div>";

    const body = main.querySelector("[data-note-body]");
    if (body) body.value = noteText;
  }

  /* ---- shared chrome ---------------------------------------------------- */

  function storeBanner() {
    const st = data.store;
    if (!st || st.mode === "postgres") return "";
    return '<div class="tk-banner" data-mode="' + esc(st.mode) + '">' + ico("i-warn") +
           "<span>" + esc(st.detail) + "</span></div>";
  }

  function flashLine() {
    if (!flash) return "";
    return '<p class="tk-flash" data-tone="' + esc(flash.tone) + '">' + esc(flash.text) +
           '<button class="tk-x" data-act="unflash" aria-label="dismiss">' + ico("i-x") + "</button></p>";
  }

  function say(text, tone) {
    flash = text ? { text, tone: tone || "ok" } : null;
    draw();
  }

  function draw() {
    drawBar();
    if (view === "board") drawBoard();
    else if (view === "list") drawList();
    else drawNotes();
  }

  /* ---- drag between columns --------------------------------------------- */

  function wireDrag() {
    main.querySelectorAll(".tk-card[draggable]").forEach((el) => {
      el.addEventListener("dragstart", (e) => {
        dragging = el.dataset.id;
        el.classList.add("lift");
        e.dataTransfer.effectAllowed = "move";
        /* Firefox refuses to start a drag without data on the transfer. */
        try { e.dataTransfer.setData("text/plain", el.dataset.id); } catch { /* older engines */ }
      });
      el.addEventListener("dragend", () => { dragging = null; el.classList.remove("lift"); });
    });
    main.querySelectorAll("[data-drop]").forEach((zone) => {
      zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("over"); });
      zone.addEventListener("dragleave", () => zone.classList.remove("over"));
      zone.addEventListener("drop", async (e) => {
        e.preventDefault();
        zone.classList.remove("over");
        const id = dragging || (e.dataTransfer && e.dataTransfer.getData("text/plain"));
        if (!id) return;
        const status = zone.dataset.drop;
        const was = data.tasks.filter((t) => t.id === id)[0];
        if (!was || was.status === status) return;
        try {
          await host.invoke("updateTask", { id, status });
          host.observe({ verb: "write", target: id, summary: 'moved "' + was.title + '" to ' + status });
          await load();
          draw();
        } catch (err) { say(err.message, "bad"); }
      });
    });
  }

  /* ---- sheets ------------------------------------------------------------
     Appended to `root`, not to document.body. A node appended to the body
     carries the data-mv-app attribute ITSELF rather than having an ancestor
     with it, so a descendant selector would never match and the sheet would
     render unstyled. Keeping it inside root avoids the whole question. */

  function openSheet(html, wire) {
    const el = document.createElement("div");
    el.className = "tk-sheet";
    el.innerHTML = '<div class="tk-sheet-in">' + html + "</div>";
    root.appendChild(el);
    sheetOpen = true;
    const close = () => { el.remove(); sheetOpen = false; };
    el.addEventListener("click", (e) => {
      if (e.target === el || e.target.closest("[data-close]")) close();
    });
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    if (wire) wire(el, close);
    const first = el.querySelector("input,textarea,select,button");
    if (first) first.focus();
    return close;
  }

  function taskForm(t) {
    const due = dueOf(t.due_at);
    return (
      '<label class="tk-f"><span>Task</span>' +
        '<input data-f="title" value="' + esc(t.title || "") + '"></label>' +
      '<label class="tk-f"><span>Detail</span>' +
        '<textarea data-f="detail" rows="3">' + esc(t.detail || "") + "</textarea></label>" +
      '<div class="tk-frow">' +
        '<label class="tk-f"><span>Due</span>' +
          '<input type="date" data-f="due_at" value="' + esc(due ? due.iso : "") + '"></label>' +
        '<label class="tk-f"><span>Priority</span><select data-f="priority">' +
          [1, 2, 3, 4, 5].map((p) => '<option value="' + p + '"' +
            (Number(t.priority || 3) === p ? " selected" : "") + ">P" + p + " · " +
            PRIORITY_LABEL[p] + "</option>").join("") + "</select></label>" +
        '<label class="tk-f"><span>Status</span><select data-f="status">' +
          /* `dropped` is offered only to something already dropped — otherwise
             the select would silently un-drop it, since a status with no
             matching option falls back to the first one in the list. */
          ["open", "doing", "blocked", "done"].concat(t.status === "dropped" ? ["dropped"] : [])
            .map((s) => '<option value="' + s + '"' +
              ((t.status || "open") === s ? " selected" : "") + ">" + s + "</option>").join("") +
          "</select></label>" +
      "</div>"
    );
  }

  function readForm(el) {
    const out = {};
    el.querySelectorAll("[data-f]").forEach((i) => { out[i.dataset.f] = i.value; });
    out.priority = Number(out.priority);
    return out;
  }

  function openNewTask() {
    openSheet(
      '<div class="tk-shead"><h3>New task</h3>' +
        '<button class="tk-btn" data-close>' + ico("i-x") + "</button></div>" +
      '<p class="tk-hint">Saved as <b>written</b> — a task you typed, not one anything inferred.</p>' +
      taskForm({ priority: 3, status: "open" }) +
      '<div class="tk-sacts"><button class="tk-btn" data-close>Cancel</button>' +
        '<button class="tk-btn pri" data-save>Add task</button></div>' +
      '<p class="tk-serr" data-err></p>',
      (el, close) => {
        el.querySelector("[data-save]").addEventListener("click", async () => {
          try {
            const r = await host.invoke("addTask", readForm(el));
            host.observe({ verb: "create", target: r.id, summary: 'added task "' + r.title + '"' });
            close();
            await load();
            say("Added.", "ok");
          } catch (e) { el.querySelector("[data-err]").textContent = e.message; }
        });
      });
  }

  function openTask(id) {
    const t = data.tasks.filter((x) => x.id === id)[0];
    if (!t) return;
    const src = SOURCE[t.source] || SOURCE.user;
    const jira = t.source === "jira";
    const from = t.source === "meeting" && t.source_ref ? noteTitle(t.source_ref) : null;

    const provenance =
      '<div class="tk-prov">' +
        '<span class="tk-pill ' + src.cls + '">' + esc(src.label) + "</span>" +
        "<p>" + esc(src.why) + "</p>" +
        (t.source === "meeting"
          ? (from
              ? '<button class="tk-link" data-open-note="' + esc(t.source_ref) + '">read the notes it came from</button>'
              : "<p>The note it came from has been deleted. The task stays, because a person confirmed it.</p>")
          : "") +
        (jira && t.external_url
          ? '<a class="tk-link" href="' + esc(t.external_url) + '" target="_blank" rel="noreferrer noopener">' +
            esc(String(t.external_id || "").split(":").pop() || "open in Jira") + "</a>"
          : "") +
        (t.external_sync
          ? '<p class="tk-hint">Last synced ' + esc(new Date(t.external_sync).toLocaleString()) + ".</p>"
          : "") +
      "</div>";

    openSheet(
      '<div class="tk-shead"><h3>' + esc(jira ? "Jira issue" : "Task") + "</h3>" +
        '<button class="tk-btn" data-close>' + ico("i-x") + "</button></div>" +
      provenance +
      (jira
        /* Read-only on purpose. This board can change a row in app.tasks but it
           cannot change anything in Jira, so a status edited here would be
           silently reverted by the next sync — a control that undoes itself is
           worse than no control. */
        ? '<p class="tk-hint">Jira owns this one. Editing it here would be undone by the next sync, so ' +
          "the fields are locked — change it in Jira and press Sync.</p>" +
          '<p class="tk-ro">' + esc(t.title) + "</p>" +
          (t.detail ? '<pre class="tk-rodetail">' + esc(t.detail) + "</pre>" : "")
        : taskForm(t) +
          '<div class="tk-sacts">' +
            '<button class="tk-btn danger" data-drop>Drop it</button>' +
            '<span class="tk-sp"></span>' +
            '<button class="tk-btn" data-close>Cancel</button>' +
            '<button class="tk-btn pri" data-save>Save</button>' +
          "</div>") +
      '<p class="tk-serr" data-err></p>',
      (el, close) => {
        const back = el.querySelector("[data-open-note]");
        if (back) back.addEventListener("click", () => {
          close();
          view = "notes";
          openNote(back.dataset.openNote);
        });
        const save = el.querySelector("[data-save]");
        if (save) save.addEventListener("click", async () => {
          try {
            await host.invoke("updateTask", { id, ...readForm(el) });
            host.observe({ verb: "write", target: id, summary: 'edited task "' + t.title + '"' });
            close();
            await load();
            say("Saved.", "ok");
          } catch (e) { el.querySelector("[data-err]").textContent = e.message; }
        });
        const drop = el.querySelector("[data-drop]");
        if (drop) drop.addEventListener("click", async () => {
          const ok = await host.confirm({
            title: "Drop this task?",
            detail: "It stays on record as dropped rather than being deleted, so the decision is still visible later.",
            danger: true, confirm: "Drop it",
          });
          if (!ok) return;
          await host.invoke("dropTask", { id });
          close();
          await load();
          say("Dropped.", "ok");
        });
      });
  }

  /**
   * The review sheet — the only door between a suggestion and a saved task.
   *
   * Every candidate shows the line it came from and how it was found. Anything
   * a model produced that is NOT quoted from the note starts unticked, because
   * an unsupported suggestion is the one most likely to be wrong and the tick
   * should cost a deliberate click.
   */
  function openReview(r) {
    const cands = r.candidates || [];
    if (!cands.length) {
      openSheet(
        '<div class="tk-shead"><h3>Nothing to suggest</h3>' +
          '<button class="tk-btn" data-close>' + ico("i-x") + "</button></div>" +
        "<p>Nothing in these notes looked like an action item" +
        (r.modelUsed ? ", to the rules or to " + esc(r.modelUsed) : ", to the rules") + ". " +
        "Nothing was saved.</p>" +
        (r.modelError ? '<p class="tk-serr">' + esc(r.modelError) + "</p>" : "") +
        '<div class="tk-sacts"><button class="tk-btn pri" data-close>Close</button></div>');
      return;
    }

    const rows = cands.map((c, i) => {
      const due = dueOf(c.due_at);
      return '<div class="tk-cand" data-i="' + i + '" data-grounded="' + (c.grounded !== false) + '">' +
        '<label class="tk-take"><input type="checkbox" data-take' +
          (c.grounded === false ? "" : " checked") + "></label>" +
        '<div class="tk-cbody">' +
          '<input class="tk-ctitle" data-f="title" value="' + esc(c.title) + '">' +
          '<div class="tk-crow">' +
            '<input type="date" data-f="due_at" value="' + esc(due ? due.iso : "") + '">' +
            '<select data-f="priority">' +
              [1, 2, 3, 4, 5].map((p) => '<option value="' + p + '"' +
                (Number(c.priority) === p ? " selected" : "") + ">P" + p + "</option>").join("") +
            "</select>" +
            '<span class="tk-how" data-how="' + esc(String(c.how).split(":")[0]) + '">' +
              esc(String(c.how).indexOf("model") === 0 ? "found by " + String(c.how).slice(6) : "found by rules") +
            "</span>" +
            (c.agreed ? '<span class="tk-how" data-how="agreed">both methods agreed</span>' : "") +
            (c.duePhrase && !c.due_at
              ? '<span class="tk-how" data-how="warn">the notes say "' + esc(c.duePhrase) +
                '" — that is not a date this could work out</span>'
              : "") +
          "</div>" +
          (c.evidence
            ? '<blockquote class="tk-ev">' + esc(c.evidence) +
              (c.line ? '<span class="tk-ln">line ' + c.line + "</span>" : "") + "</blockquote>"
            : '<p class="tk-ev bad">The model did not quote anything that appears in these notes. ' +
              "It may have made this up.</p>") +
          '<p class="tk-why">' + esc(c.why || "") + (c.detail ? " · " + esc(c.detail) : "") + "</p>" +
          '<input type="hidden" data-f="detail" value="' + esc(c.detail || "") + '">' +
        "</div></div>";
    }).join("");

    openSheet(
      '<div class="tk-shead"><h3>Suggested action items</h3>' +
        '<button class="tk-btn" data-close>' + ico("i-x") + "</button></div>" +
      '<p class="tk-hint">' +
        esc(cands.length + " suggestion" + (cands.length === 1 ? "" : "s") + " from " + r.noteTitle) + ". " +
        "Nothing has been saved. Untick anything wrong, fix anything nearly right, and only what is " +
        "ticked below becomes a task — marked <b>from notes</b>, pointing back at this note." +
      "</p>" +
      (r.modelError
        ? '<p class="tk-serr">The model could not be used: ' + esc(r.modelError) +
          " These are the rule-based suggestions only.</p>"
        : "") +
      '<div class="tk-cands">' + rows + "</div>" +
      '<div class="tk-sacts"><button class="tk-btn" data-close>Cancel</button>' +
        '<button class="tk-btn pri" data-save>Save 0 tasks</button></div>' +
      '<p class="tk-serr" data-err></p>',
      (el, close) => {
        const save = el.querySelector("[data-save]");
        const count = () => el.querySelectorAll("[data-take]:checked").length;
        const label = () => {
          const n = count();
          save.textContent = n === 1 ? "Save 1 task" : "Save " + n + " tasks";
          save.disabled = n === 0;
        };
        el.addEventListener("change", label);
        label();

        save.addEventListener("click", async () => {
          const picked = [];
          el.querySelectorAll(".tk-cand").forEach((row) => {
            if (!row.querySelector("[data-take]").checked) return;
            picked.push(readForm(row));
          });
          if (!picked.length) return;
          try {
            const out = await host.invoke("confirmTasks", { noteId: r.noteId, tasks: picked });
            host.observe({
              verb: "create", target: r.noteId,
              summary: "confirmed " + out.saved + " task" + (out.saved === 1 ? "" : "s") +
                       ' from "' + r.noteTitle + '"',
            });
            close();
            await load();
            view = "board";
            say(out.saved + " task" + (out.saved === 1 ? "" : "s") +
                " saved from these notes, marked as inferred.", "ok");
          } catch (e) { el.querySelector("[data-err]").textContent = e.message; }
        });
      });
  }

  /* ---- notes editing ---------------------------------------------------- */

  async function openNote(id) {
    view = "notes";
    if (id === "new") { noteId = "new"; noteText = ""; noteDirty = false; draw(); return; }
    try {
      const n = await host.invoke("note", { id });
      noteId = n.id;
      noteText = n.text;
      noteDirty = false;
      host.observe({ verb: "open", target: n.id, summary: 'opened meeting notes "' + n.title + '"' });
      draw();
    } catch (e) { say(e.message, "bad"); }
  }

  async function saveNote() {
    const titleEl = main.querySelector("[data-note-title]");
    const bodyEl = main.querySelector("[data-note-body]");
    if (!bodyEl) return null;
    const args = { text: bodyEl.value, title: titleEl ? titleEl.value : "" };
    if (noteId && noteId !== "new") args.id = noteId;
    const r = await host.invoke("saveNote", args);
    noteId = r.id;
    noteText = bodyEl.value;
    noteDirty = false;
    await load();
    return r;
  }

  /* ---- events ----------------------------------------------------------- */

  root.addEventListener("click", async (e) => {
    if (e.target.closest(".tk-sheet")) return;    /* sheets wire their own */

    const tab = e.target.closest("[data-view]");
    if (tab) { view = tab.dataset.view; flash = null; draw(); return; }

    const chip = e.target.closest("[data-filter]");
    if (chip) { filter = chip.dataset.filter; draw(); return; }

    const nrow = e.target.closest("[data-note]");
    if (nrow) { openNote(nrow.dataset.note); return; }

    const cardEl = e.target.closest(".tk-card, .tk-list tbody tr");
    if (cardEl && cardEl.dataset.id) { openTask(cardEl.dataset.id); return; }

    const act = e.target.closest("[data-act]");
    if (!act) return;

    switch (act.dataset.act) {
      case "unflash": flash = null; draw(); break;
      case "new": openNewTask(); break;
      case "new-note": openNote("new"); break;
      case "dropped": showDropped = !showDropped; draw(); break;

      case "store":
        openSheet(
          '<div class="tk-shead"><h3>Where this is stored</h3>' +
            '<button class="tk-btn" data-close>' + ico("i-x") + "</button></div>" +
          "<p>" + esc((data.store || {}).detail || "") + "</p>" +
          ((data.store || {}).mode === "postgres"
            ? "<p>Meeting notes are rows in <code>app.documents</code> with <code>app_id = 'tasks'</code> " +
              "and <code>kind = 'meeting'</code>. Tasks are rows in <code>app.tasks</code>, carrying the " +
              "source they came from and, for extracted ones, the id of the note.</p>"
            : "") +
          '<div class="tk-sacts"><button class="tk-btn pri" data-close>Close</button></div>');
        break;

      case "save-note":
        try { await saveNote(); say("Notes saved. No tasks were created.", "ok"); }
        catch (err) { say(err.message, "bad"); }
        break;

      case "del-note": {
        const ok = await host.confirm({
          title: "Delete these meeting notes?",
          detail: "Tasks already confirmed from them are kept — a person agreed to those, and they are " +
                  "work in their own right. They will say the note is gone.",
          danger: true, confirm: "Delete",
        });
        if (!ok) return;
        try {
          await host.invoke("deleteNote", { id: noteId });
          noteId = null; noteText = ""; noteDirty = false;
          await load();
          say("Deleted.", "ok");
        } catch (err) { say(err.message, "bad"); }
        break;
      }

      case "extract": {
        if (busy) return;
        const sel = main.querySelector("[data-model]");
        const model = sel ? sel.value : "";
        try {
          /* Saved BEFORE the redraw, and before anything is read.

             Before the redraw because `draw()` rebuilds the textarea from the
             last saved text, so drawing the busy state first threw away exactly
             the words about to be extracted. Before anything is read because a
             candidate's `source_ref` must point at a note that actually
             contains the line it quotes. */
          if (noteDirty || noteId === "new") await saveNote();
          busy = true; draw();
          const r = await host.invoke("extract", { noteId, model });
          busy = false;
          draw();
          openReview(r);
        } catch (err) {
          busy = false;
          say(err.message, "bad");
        }
        break;
      }

      case "sync": {
        if (busy) return;
        busy = true; draw();
        try {
          const r = await host.invoke("jiraSync");
          busy = false;
          await load();
          if (!r.ok) { say(r.message, "warn"); break; }
          /* The query is part of the answer. "Synced 12 issues" invites the
             question "which twelve?", and the JQL is the whole of the reply. */
          say(r.message + " Query: " + r.jql +
              (r.truncated ? " Jira had more than one page and only the first was read." : ""), "ok");
        } catch (err) {
          busy = false;
          say(err.message, "bad");
        }
        break;
      }
      default: break;
    }
  });

  /* Cards carry tabindex, so Enter and Space must open them. A focusable thing
     that only responds to a mouse is worse than one that cannot be focused. */
  root.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const c = e.target.closest && e.target.closest(".tk-card");
    if (!c || !c.dataset.id) return;
    e.preventDefault();
    openTask(c.dataset.id);
  });

  root.addEventListener("input", (e) => {
    if (e.target.matches("[data-note-body],[data-note-title]")) noteDirty = true;
  });

  /* ---- boot and poll ----------------------------------------------------- */

  load()
    .then(() => host.invoke("models").catch(() => ({ available: false, models: [] })))
    .then((m) => { models = m; draw(); })
    .catch((e) => {
      main.innerHTML = '<p class="tk-none big">Tasks could not load: ' + esc(e.message) + "</p>";
    });

  /* The store is on the host, so an import running elsewhere — or the same
     workspace open on another machine — must show up here without a reload.
     `board` is declared read-only, so this never enters the journal. It stands
     down while a sheet is open or notes are being typed, because redrawing
     under someone's cursor is how an app loses their sentence. */
  const timer = setInterval(() => {
    if (!document.body.contains(root)) { clearInterval(timer); return; }
    if (sheetOpen || busy || noteDirty || dragging) return;
    const el = document.activeElement;
    if (el && el.closest && el.closest('[data-mv-app="tasks"]') &&
        (el.tagName === "TEXTAREA" || el.tagName === "INPUT")) return;
    load().then(draw).catch(() => {});
  }, 4000);

  /* Files handed over by the Console open as meeting notes: a .txt or .md of
     somebody's notes is the exact thing this app wants. */
  const params = (win && win.params) || {};
  if (params.fileName) {
    view = "notes";
    noteId = "new";
    noteText = String(params.content || "");
    setTimeout(() => draw(), 0);
  }

  return function unmount() { clearInterval(timer); };
}

const STYLE = `
[data-mv-app="tasks"]{display:flex;flex-direction:column;height:100%;font-size:13px;position:relative;min-height:0}

[data-mv-app="tasks"] .tk-bar{display:flex;align-items:center;gap:8px;padding:8px 12px;flex:none;flex-wrap:wrap;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.10))}
[data-mv-app="tasks"] .tk-sp{flex:1}
[data-mv-app="tasks"] .tk-main{flex:1;min-height:0;overflow:auto;padding:14px 14px 20px}

[data-mv-app="tasks"] .tk-tabs{display:flex;gap:2px}
[data-mv-app="tasks"] .tk-tab{height:28px;padding:0 12px;border:0;background:transparent;
  color:var(--tx-3, #787E8D);font:inherit;font-size:12.5px;font-weight:620;cursor:pointer;
  border-bottom:2px solid transparent;border-radius:0}
[data-mv-app="tasks"] .tk-tab[aria-selected="true"]{color:var(--tx, #F2F3F6);border-bottom-color:var(--accent, #D71920)}

[data-mv-app="tasks"] .tk-chips{display:flex;gap:5px;flex-wrap:wrap}
[data-mv-app="tasks"] .tk-chip{height:25px;padding:0 9px;border-radius:20px;font:inherit;font-size:11.5px;
  cursor:pointer;display:inline-flex;align-items:center;gap:6px;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.18));background:transparent;color:var(--tx-3, #787E8D)}
[data-mv-app="tasks"] .tk-chip[aria-pressed="true"]{color:var(--tx, #F2F3F6);
  background:var(--glass-3, rgba(34,40,54,.8));border-color:var(--glass-line-2, rgba(255,255,255,.18))}
[data-mv-app="tasks"] .tk-n{font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:10px;
  color:var(--tx-4, #4C5262)}

[data-mv-app="tasks"] .tk-btn{height:27px;padding:0 10px;border-radius:7px;display:inline-flex;align-items:center;
  gap:5px;font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;
  background:var(--glass-3, rgba(34,40,54,.8));border:1px solid var(--glass-line-2, rgba(255,255,255,.18));
  color:var(--tx-2, #B4B9C6)}
[data-mv-app="tasks"] .tk-btn:hover:not(:disabled){color:var(--tx, #F2F3F6);background:var(--glass-2, rgba(26,31,43,.74))}
[data-mv-app="tasks"] .tk-btn:disabled{opacity:.45;cursor:default}
[data-mv-app="tasks"] .tk-btn.pri{background:var(--accent, #D71920);border-color:transparent;color:#fff}
[data-mv-app="tasks"] .tk-btn.danger{color:var(--accent-2, #FF4A50);border-color:var(--accent-dim, rgba(215,25,32,.16))}
[data-mv-app="tasks"] .tk-btn.wide{width:100%;justify-content:center;margin-bottom:8px}
[data-mv-app="tasks"] .tk-btn .ico{width:12px;height:12px}

[data-mv-app="tasks"] .tk-store{height:25px;padding:0 9px;border-radius:20px;display:inline-flex;align-items:center;
  gap:6px;font:inherit;font-size:11px;font-weight:600;cursor:pointer;
  border:1px solid var(--private-dim, rgba(63,207,149,.14));background:transparent;color:var(--private, #3FCF95)}
[data-mv-app="tasks"] .tk-store[data-store="local"]{color:var(--public, #E0A33C);border-color:var(--public-dim, rgba(224,163,60,.14))}
[data-mv-app="tasks"] .tk-store[data-store="unavailable"]{color:var(--accent-2, #FF4A50);border-color:var(--accent-dim, rgba(215,25,32,.16))}
[data-mv-app="tasks"] .tk-store .ico{width:11px;height:11px}

[data-mv-app="tasks"] .tk-banner{display:flex;gap:8px;align-items:flex-start;padding:9px 11px;border-radius:9px;
  margin-bottom:12px;font-size:11.5px;line-height:1.55;color:var(--tx-2, #B4B9C6);
  border:1px solid var(--public-dim, rgba(224,163,60,.14));background:rgba(224,163,60,.08)}
[data-mv-app="tasks"] .tk-banner .ico{width:13px;height:13px;flex:none;margin-top:2px;color:var(--public, #E0A33C)}
[data-mv-app="tasks"] .tk-banner[data-mode="unavailable"]{border-color:var(--accent-dim, rgba(215,25,32,.16));
  background:rgba(215,25,32,.08)}

[data-mv-app="tasks"] .tk-flash{display:flex;align-items:center;gap:8px;margin:0 0 12px;padding:8px 11px;
  border-radius:9px;font-size:11.5px;line-height:1.5;color:var(--tx-2, #B4B9C6);
  background:var(--glass-3, rgba(34,40,54,.8));border:1px solid var(--glass-line, rgba(255,255,255,.10))}
[data-mv-app="tasks"] .tk-flash[data-tone="ok"]{border-color:var(--private-dim, rgba(63,207,149,.14))}
[data-mv-app="tasks"] .tk-flash[data-tone="warn"]{border-color:var(--public-dim, rgba(224,163,60,.14))}
[data-mv-app="tasks"] .tk-flash[data-tone="bad"]{border-color:var(--accent-dim, rgba(215,25,32,.16));color:var(--accent-2, #FF4A50)}
[data-mv-app="tasks"] .tk-x{margin-left:auto;border:0;background:transparent;cursor:pointer;padding:2px;
  color:var(--tx-4, #4C5262);border-radius:5px}
[data-mv-app="tasks"] .tk-x .ico{width:11px;height:11px}

/* ---- board ---- */
[data-mv-app="tasks"] .tk-board{display:grid;grid-template-columns:repeat(4,minmax(180px,1fr));gap:10px;
  align-items:start}
[data-mv-app="tasks"] .tk-col{display:flex;flex-direction:column;min-width:0}
[data-mv-app="tasks"] .tk-chead{display:flex;align-items:center;gap:7px;padding:0 4px 7px;
  font-size:11px;font-weight:660;text-transform:uppercase;letter-spacing:.05em;color:var(--tx-3, #787E8D)}
[data-mv-app="tasks"] .tk-drop{display:flex;flex-direction:column;gap:8px;min-height:70px;padding:4px;
  border-radius:10px;border:1px dashed transparent}
[data-mv-app="tasks"] .tk-drop.over{border-color:var(--accent, #D71920);background:var(--accent-dim, rgba(215,25,32,.16))}

[data-mv-app="tasks"] .tk-card{border:1px solid var(--glass-line, rgba(255,255,255,.10));border-radius:10px;
  background:var(--glass-3, rgba(34,40,54,.8));padding:9px 10px;display:flex;flex-direction:column;gap:6px;
  cursor:pointer;text-align:left}
[data-mv-app="tasks"] .tk-card:hover{border-color:var(--glass-line-2, rgba(255,255,255,.18))}
[data-mv-app="tasks"] .tk-card:focus-visible{outline:2px solid var(--accent, #D71920);outline-offset:1px}
[data-mv-app="tasks"] .tk-card.lift{opacity:.5}
/* Provenance drawn in the border, not only in a badge: a glance across the
   board should already separate what was written from what was inferred. */
[data-mv-app="tasks"] .tk-card[data-src="meeting"]{border-style:dashed;
  border-color:var(--public-dim, rgba(224,163,60,.30))}
[data-mv-app="tasks"] .tk-card[data-src="jira"]{border-left:3px solid var(--blue, #3B7BFF)}
[data-mv-app="tasks"] .tk-ctop{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
[data-mv-app="tasks"] .tk-title{margin:0;font-size:12.5px;line-height:1.45;color:var(--tx, #F2F3F6);
  word-break:break-word}
[data-mv-app="tasks"] .tk-from{margin:0;display:flex;align-items:center;gap:5px;font-size:10.5px;
  color:var(--tx-4, #4C5262)}
[data-mv-app="tasks"] .tk-from .ico{width:10px;height:10px;flex:none}
[data-mv-app="tasks"] .tk-from a{color:var(--blue, #3B7BFF);text-decoration:none}
[data-mv-app="tasks"] .tk-from a:hover{text-decoration:underline}

[data-mv-app="tasks"] .tk-pill{font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:9px;
  text-transform:uppercase;letter-spacing:.05em;border-radius:5px;padding:1px 5px;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.18));color:var(--tx-4, #4C5262)}
[data-mv-app="tasks"] .tk-pill.src-meeting{color:var(--public, #E0A33C);border-color:var(--public-dim, rgba(224,163,60,.30))}
[data-mv-app="tasks"] .tk-pill.src-jira{color:var(--blue, #3B7BFF);border-color:rgba(59,123,255,.35)}
[data-mv-app="tasks"] .tk-pill.src-agent{color:var(--signal, #5B4FE0);border-color:var(--signal-dim, rgba(91,79,224,.30))}

[data-mv-app="tasks"] .tk-pri{font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:9.5px;
  color:var(--tx-4, #4C5262)}
[data-mv-app="tasks"] .tk-pri[data-p="1"]{color:var(--accent-2, #FF4A50);font-weight:700}
[data-mv-app="tasks"] .tk-pri[data-p="2"]{color:var(--public, #E0A33C)}
[data-mv-app="tasks"] .tk-due{margin-left:auto;font-size:10px;color:var(--tx-3, #787E8D)}
[data-mv-app="tasks"] .tk-due[data-late="true"]{color:var(--accent-2, #FF4A50);font-weight:640}
[data-mv-app="tasks"] .tk-due[data-soon="true"]{color:var(--public, #E0A33C)}

[data-mv-app="tasks"] .tk-none{margin:0;padding:10px 6px;font-size:11px;color:var(--tx-4, #4C5262)}
[data-mv-app="tasks"] .tk-none.big{padding:36px;text-align:center;font-size:12.5px}
[data-mv-app="tasks"] .tk-foot{margin:16px 0 0;font-size:11px;line-height:1.6;color:var(--tx-4, #4C5262)}
[data-mv-app="tasks"] .tk-link{border:0;background:transparent;padding:0;font:inherit;cursor:pointer;
  color:var(--cyan, #0EA5B7);text-decoration:underline}

/* ---- list ---- */
[data-mv-app="tasks"] .tk-toggle{display:inline-flex;align-items:center;gap:6px;font-size:11px;
  color:var(--tx-3, #787E8D);margin-bottom:10px}
[data-mv-app="tasks"] .tk-list{width:100%;border-collapse:collapse;font-size:12px}
[data-mv-app="tasks"] .tk-list th{text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.05em;
  color:var(--tx-4, #4C5262);font-weight:640;padding:0 8px 7px;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.10))}
[data-mv-app="tasks"] .tk-list td{padding:8px;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.10));
  color:var(--tx-2, #B4B9C6);vertical-align:top}
[data-mv-app="tasks"] .tk-list tbody tr{cursor:pointer}
[data-mv-app="tasks"] .tk-list tbody tr:hover td{background:var(--glass-3, rgba(34,40,54,.8))}
[data-mv-app="tasks"] .tk-list tr[data-status="done"] td,
[data-mv-app="tasks"] .tk-list tr[data-status="dropped"] td{opacity:.55}
[data-mv-app="tasks"] .tk-sub{display:block;font-size:10px;color:var(--tx-4, #4C5262);margin-top:2px}
[data-mv-app="tasks"] .tk-status{font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:10px;
  color:var(--tx-3, #787E8D)}

/* ---- notes ---- */
[data-mv-app="tasks"] .tk-notes{display:flex;gap:12px;align-items:stretch;min-height:340px}
[data-mv-app="tasks"] .tk-nlist{width:210px;flex:none;display:flex;flex-direction:column;gap:4px}
[data-mv-app="tasks"] .tk-nrow{display:flex;flex-direction:column;gap:2px;text-align:left;padding:7px 9px;
  border-radius:8px;border:1px solid transparent;background:transparent;cursor:pointer;font:inherit;
  color:var(--tx-2, #B4B9C6)}
[data-mv-app="tasks"] .tk-nrow:hover{background:var(--glass-3, rgba(34,40,54,.8))}
[data-mv-app="tasks"] .tk-nrow[aria-current="true"]{background:var(--glass-3, rgba(34,40,54,.8));
  border-color:var(--glass-line-2, rgba(255,255,255,.18));color:var(--tx, #F2F3F6)}
[data-mv-app="tasks"] .tk-ntitle{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="tasks"] .tk-nmeta{font-size:10px;color:var(--tx-4, #4C5262)}
[data-mv-app="tasks"] .tk-npane{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
[data-mv-app="tasks"] .tk-ntitle-in{font:inherit;font-size:13.5px;font-weight:640;padding:6px 9px;border-radius:8px;
  background:var(--glass-1, rgba(255,255,255,.04));color:var(--tx, #F2F3F6);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.18))}
[data-mv-app="tasks"] .tk-nbody{min-height:230px;flex:1;font:inherit;font-size:12.5px;line-height:1.65;
  padding:10px 12px;border-radius:9px;resize:vertical;
  background:var(--glass-1, rgba(255,255,255,.04));color:var(--tx-2, #B4B9C6);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.18))}
[data-mv-app="tasks"] .tk-nbody:focus,[data-mv-app="tasks"] .tk-ntitle-in:focus{outline:0;border-color:var(--cyan, #0EA5B7)}
[data-mv-app="tasks"] .tk-nacts{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
[data-mv-app="tasks"] .tk-sel{height:27px;border-radius:7px;font:inherit;font-size:11.5px;padding:0 7px;
  background:var(--glass-1, rgba(255,255,255,.04));color:var(--tx-2, #B4B9C6);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.18))}
[data-mv-app="tasks"] .tk-hint{margin:0;font-size:10.5px;line-height:1.55;color:var(--tx-4, #4C5262)}
[data-mv-app="tasks"] .tk-hint.wide{max-width:640px}
[data-mv-app="tasks"] .tk-blank{padding:28px 10px;max-width:520px;color:var(--tx-4, #4C5262);
  font-size:12px;line-height:1.7}
[data-mv-app="tasks"] .tk-blank p{margin:0 0 10px}

/* ---- sheets ----
   Inside the app root, so the scoping selector below has an ancestor to match.
   A sheet appended to document.body would carry data-mv-app itself and this
   descendant rule would silently never apply. */
[data-mv-app="tasks"] .tk-sheet{position:absolute;inset:0;z-index:14;display:grid;place-items:center;
  padding:18px;background:rgba(0,0,0,.55);backdrop-filter:blur(3px)}
[data-mv-app="tasks"] .tk-sheet-in{width:min(560px,100%);max-height:100%;overflow-y:auto;padding:16px;
  border-radius:14px;background:var(--bg, #05070C);color:var(--tx-2, #B4B9C6);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.18));box-shadow:0 24px 60px rgba(0,0,0,.5)}
[data-mv-app="tasks"] .tk-shead{display:flex;align-items:center;gap:8px;margin-bottom:10px}
[data-mv-app="tasks"] .tk-shead h3{margin:0;flex:1;font-size:14px;font-weight:660;color:var(--tx, #F2F3F6)}
[data-mv-app="tasks"] .tk-sheet-in p{font-size:11.5px;line-height:1.6}
[data-mv-app="tasks"] .tk-sheet-in code{font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:10.5px}
[data-mv-app="tasks"] .tk-f{display:flex;flex-direction:column;gap:4px;margin-bottom:10px;flex:1;min-width:110px}
[data-mv-app="tasks"] .tk-f span{font-size:10.5px;font-weight:600;color:var(--tx-3, #787E8D)}
[data-mv-app="tasks"] .tk-f input,[data-mv-app="tasks"] .tk-f select,[data-mv-app="tasks"] .tk-f textarea{
  font:inherit;font-size:12px;padding:6px 9px;border-radius:7px;resize:vertical;
  background:var(--glass-1, rgba(255,255,255,.04));color:var(--tx, #F2F3F6);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.18))}
[data-mv-app="tasks"] .tk-f input:focus,[data-mv-app="tasks"] .tk-f select:focus,
[data-mv-app="tasks"] .tk-f textarea:focus{outline:0;border-color:var(--cyan, #0EA5B7)}
[data-mv-app="tasks"] .tk-frow{display:flex;gap:8px;flex-wrap:wrap}
[data-mv-app="tasks"] .tk-sacts{display:flex;align-items:center;gap:7px;margin-top:12px}
[data-mv-app="tasks"] .tk-serr{margin:8px 0 0;font-size:11px;color:var(--accent-2, #FF4A50);min-height:14px}
[data-mv-app="tasks"] .tk-ro{font-size:13px;color:var(--tx, #F2F3F6);margin:10px 0 6px}
[data-mv-app="tasks"] .tk-rodetail{margin:0;padding:9px 10px;border-radius:8px;max-height:200px;overflow:auto;
  font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:11px;line-height:1.55;white-space:pre-wrap;
  color:var(--tx-3, #787E8D);background:var(--glass-1, rgba(255,255,255,.04))}

[data-mv-app="tasks"] .tk-prov{padding:9px 10px;border-radius:9px;margin-bottom:12px;
  background:var(--glass-1, rgba(255,255,255,.04));border:1px solid var(--glass-line, rgba(255,255,255,.10))}
[data-mv-app="tasks"] .tk-prov p{margin:6px 0 0}
[data-mv-app="tasks"] .tk-prov a.tk-link{display:inline-block;margin-top:6px;font-size:11.5px}

/* ---- the review sheet ---- */
[data-mv-app="tasks"] .tk-cands{display:flex;flex-direction:column;gap:9px;margin-top:10px}
[data-mv-app="tasks"] .tk-cand{display:flex;gap:9px;padding:10px;border-radius:10px;
  border:1px solid var(--glass-line, rgba(255,255,255,.10));background:var(--glass-1, rgba(255,255,255,.04))}
[data-mv-app="tasks"] .tk-cand[data-grounded="false"]{border-color:var(--accent-dim, rgba(215,25,32,.30))}
[data-mv-app="tasks"] .tk-take{flex:none;padding-top:5px}
[data-mv-app="tasks"] .tk-cbody{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
[data-mv-app="tasks"] .tk-ctitle{font:inherit;font-size:12.5px;padding:6px 8px;border-radius:7px;
  background:var(--glass-3, rgba(34,40,54,.8));color:var(--tx, #F2F3F6);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.18))}
[data-mv-app="tasks"] .tk-crow{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
[data-mv-app="tasks"] .tk-crow input,[data-mv-app="tasks"] .tk-crow select{font:inherit;font-size:11px;
  padding:4px 7px;border-radius:6px;background:var(--glass-3, rgba(34,40,54,.8));color:var(--tx-2, #B4B9C6);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.18))}
[data-mv-app="tasks"] .tk-how{font-size:10px;border-radius:5px;padding:2px 6px;color:var(--tx-4, #4C5262);
  border:1px solid var(--glass-line, rgba(255,255,255,.10))}
[data-mv-app="tasks"] .tk-how[data-how="model"]{color:var(--signal, #5B4FE0);border-color:var(--signal-dim, rgba(91,79,224,.30))}
[data-mv-app="tasks"] .tk-how[data-how="agreed"]{color:var(--private, #3FCF95);border-color:var(--private-dim, rgba(63,207,149,.30))}
[data-mv-app="tasks"] .tk-how[data-how="warn"]{color:var(--public, #E0A33C);border-color:var(--public-dim, rgba(224,163,60,.30))}
[data-mv-app="tasks"] .tk-ev{margin:0;padding:6px 9px;border-left:2px solid var(--glass-line-2, rgba(255,255,255,.18));
  font-size:11px;line-height:1.55;color:var(--tx-3, #787E8D);white-space:pre-wrap;word-break:break-word}
[data-mv-app="tasks"] .tk-ev.bad{border-left-color:var(--accent-2, #FF4A50);color:var(--accent-2, #FF4A50)}
[data-mv-app="tasks"] .tk-ln{display:block;margin-top:3px;font-family:var(--mono, ui-monospace, Menlo, monospace);
  font-size:9.5px;color:var(--tx-4, #4C5262)}
[data-mv-app="tasks"] .tk-why{margin:0;font-size:10.5px;color:var(--tx-4, #4C5262);line-height:1.5}
`;
