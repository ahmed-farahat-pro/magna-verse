/* Trajectory — the browser half.
 *
 * Reads sessions through the harness API directly, like the marketplace: this
 * is a systems app whose whole purpose is showing what the harness recorded,
 * and the session log is exactly the verified surface to read it from.
 *
 * The point of the view: agentic retrieval is only better than one-shot RAG if
 * you can see the decisions. So searches are called out separately from other
 * tool calls, with the query the agent chose and what came back — that is the
 * difference between "the model found it somehow" and "the model searched for
 * ZATCA, got three hits, and read the second one".
 */

export const manifest = { id: "trajectory", name: "Trajectory" };

const SEARCH_TOOLS = /(_search|_find|^grep$|^glob$|^web_search$|^session_)/;

export function mount(host, root) {
  root.innerHTML = "";
  /* Never assign root.className: this element is the Console's own window
     body and its class is what positions it below the title bar. Assigning
     wipes it and the app draws over the titlebar. Styling is scoped by the
     data-mv-app attribute the OS stamps here, so no class is needed. */

  const style = document.createElement("style");
  style.textContent = `
    /* The root rule targets the attribute, not a class: this element is the
   Console's own window body and assigning className to it wipes win-body. */
[data-mv-app="trajectory"]{height:100%;display:flex;font-size:13px;overflow:hidden}
[data-mv-app="trajectory"] .tj-side{width:230px;flex:none;border-right:1px solid var(--glass-line, rgba(255,255,255,.11));display:flex;flex-direction:column}
[data-mv-app="trajectory"] .tj-side h4{margin:0;padding:10px 12px;font-size:11px;letter-spacing:.05em;color:var(--tx-4);
      border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));font-weight:650}
[data-mv-app="trajectory"] .tj-list{overflow:auto;flex:1}
[data-mv-app="trajectory"] .tj-list button{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));
      background:transparent;color:var(--tx-2);padding:9px 12px;font:inherit;font-size:12.5px;cursor:pointer;
      border-radius:0;min-height:auto}
[data-mv-app="trajectory"] .tj-list button:hover{background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="trajectory"] .tj-list button[aria-current="true"]{background:var(--glass-3, rgba(255,255,255,.09));color:var(--tx)}
[data-mv-app="trajectory"] .tj-list .ttl{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="trajectory"] .tj-list .sub{display:block;font-family:var(--mono);font-size:10.5px;color:var(--tx-4);margin-top:2px}
/* ---- search over every past session ---- */
[data-mv-app="trajectory"] .tj-find{padding:8px 10px;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="trajectory"] .tj-find input{width:100%;font:inherit;font-size:12px;padding:6px 9px;
  border-radius:7px;background:var(--glass, rgba(0,0,0,.22));color:var(--tx, #fff);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.16))}
[data-mv-app="trajectory"] .tj-find input:focus{outline:0;border-color:var(--accent, #4C86FF)}
/* The matched text, shown under the title. Wraps to three lines, because a
   snippet cut to one line usually cuts away the word you searched for. */
[data-mv-app="trajectory"] .tj-list .snip{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;
  overflow:hidden;font-size:11px;line-height:1.45;color:var(--tx-3, #9aa1ad);margin-top:4px;white-space:normal}
[data-mv-app="trajectory"] .tj-list .snip mark{background:var(--accent-dim, rgba(76,134,255,.22));
  color:var(--tx, #fff);border-radius:3px;padding:0 2px}
[data-mv-app="trajectory"] .tj-note{padding:12px;font-size:11.5px;line-height:1.55;color:var(--tx-3, #9aa1ad)}
[data-mv-app="trajectory"] .tj-note code{font-family:var(--mono);font-size:10.5px;
  background:var(--glass-2, rgba(255,255,255,.06));padding:1px 4px;border-radius:4px}
[data-mv-app="trajectory"] .tj-note b{color:var(--tx, #fff);font-weight:640}
[data-mv-app="trajectory"] .tj-main{flex:1;display:flex;flex-direction:column;min-width:0}
[data-mv-app="trajectory"] .tj-head{padding:10px 14px;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));display:flex;gap:10px;
      align-items:center;flex-wrap:wrap}
[data-mv-app="trajectory"] .tj-head .stat{font-size:11.5px;color:var(--tx-3)}
[data-mv-app="trajectory"] .tj-head .stat b{color:var(--tx);font-weight:600}
[data-mv-app="trajectory"] .tj-head label{font-size:11.5px;color:var(--tx-3);display:flex;gap:5px;align-items:center;cursor:pointer}
[data-mv-app="trajectory"] .tj-body{flex:1;overflow:auto;padding:12px 14px}
[data-mv-app="trajectory"] .ev{border-left:2px solid var(--glass-line, rgba(255,255,255,.11));padding:0 0 12px 12px;margin:0 0 2px;position:relative}
[data-mv-app="trajectory"] .ev::before{content:"";position:absolute;left:-5px;top:4px;width:8px;height:8px;border-radius:50%;
      background:var(--tx-4)}
[data-mv-app="trajectory"] .ev[data-k="search"]::before{background:var(--signal,#8B7CFF)}
[data-mv-app="trajectory"] .ev[data-k="tool"]::before{background:var(--cyan,#4FD1C5)}
[data-mv-app="trajectory"] .ev[data-k="approval"]::before{background:var(--public,#E0A33C)}
[data-mv-app="trajectory"] .ev[data-k="user"]::before{background:var(--private,#3FCF95)}
[data-mv-app="trajectory"] .ev[data-k="turn"]::before{background:var(--accent,#FF5A60)}
[data-mv-app="trajectory"] .ev .h{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
[data-mv-app="trajectory"] .ev .nm{font-family:var(--mono);font-size:12px;color:var(--tx)}
[data-mv-app="trajectory"] .ev[data-k="search"] .nm{color:var(--signal,#8B7CFF)}
[data-mv-app="trajectory"] .ev .tag{font-size:10px;padding:1px 7px;border-radius:999px;border:1px solid var(--glass-line, rgba(255,255,255,.11));color:var(--tx-4)}
[data-mv-app="trajectory"] .ev .t{font-family:var(--mono);font-size:10.5px;color:var(--tx-4);margin-left:auto}
[data-mv-app="trajectory"] .ev pre{margin:5px 0 0;font-family:var(--mono);font-size:11.5px;color:var(--tx-3);white-space:pre-wrap;
      word-break:break-word;max-height:190px;overflow:auto;background:var(--glass-2, rgba(255,255,255,.06));padding:7px 9px;
      border-radius:7px}
[data-mv-app="trajectory"] .tj-empty{color:var(--tx-4);padding:24px 4px;max-width:56ch;line-height:1.6}
  `;
  root.appendChild(style);

  const side = document.createElement("div");
  side.className = "tj-side";
  side.innerHTML =
    '<h4>Sessions</h4>' +
    '<div class="tj-find"><input type="search" id="tjQ" placeholder="Search every session…" ' +
      'aria-label="Search every session" spellcheck="false"></div>' +
    '<div class="tj-list" id="tjList"></div>';
  const main = document.createElement("div");
  main.className = "tj-main";
  main.innerHTML =
    '<div class="tj-head">' +
    '<span class="stat" id="tjStat">Pick a session</span>' +
    '<label style="margin-left:auto"><input type="checkbox" id="tjOnlySearch"> searches and tools only</label>' +
    "</div>" +
    '<div class="tj-body" id="tjBody"></div>';
  root.appendChild(side);
  root.appendChild(main);

  const $ = (id) => root.querySelector("#" + id);
  let current = null;
  let onlyKey = false;

  $("tjOnlySearch").addEventListener("change", (e) => { onlyKey = e.target.checked; if (current) open(current); });

  const rpc = (m, p) => window.MVDsh.rpc(m, p || {});
  const ago = (ms) => {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 60) return s + "s";
    if (s < 3600) return Math.round(s / 60) + "m";
    if (s < 86400) return Math.round(s / 3600) + "h";
    return Math.round(s / 86400) + "d";
  };
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  /* Only for the two places that must build markup as a string — the disabled
     notice and the highlighted snippet. Everything else uses textContent. */
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /**
   * A session's title.
   *
   * `SessionSummary` has no `title` field — this read `s.title` and so every
   * row in this list has always said "Untitled session", including for sessions
   * the harness had perfectly good titles for. The title is a session
   * PROJECTION: a fold over the log that `session-title-first-prompt-llm`
   * computes from the opening prompt, delivered under `projections.values`.
   *
   * The fallbacks are ordered by how much they tell you: a real title, then the
   * working directory's last segment (which is usually the project you were in),
   * then nothing worth pretending about.
   */
  function titleOf(s) {
    const t = s.projections && s.projections.values && s.projections.values.title;
    if (t) return t;
    if (s.cwd) {
      const leaf = String(s.cwd).replace(/\/+$/, "").split("/").pop();
      if (leaf) return leaf;
    }
    return "Untitled session";
  }

  /* ---- searching every past session --------------------------------------

     `session.search` is a ready-made harness RPC — it is not the `sessionQuery`
     seam called directly, and that is deliberate: the RPC intersects hits
     against the sessions this caller may actually list, so authorization is
     already applied. Reaching the seam from the OS plugin would mean
     reimplementing that filter, and getting it wrong would mean one person
     searching another's history.

     It is exact search, not embeddings: what you typed is what is matched. That
     is explainable, needs no model, and is the right first move before anything
     vector-shaped — you can always tell WHY a session came back.

     Two limits worth knowing rather than hiding: at most 20 sessions come back,
     and `hasMore` is the only continuation signal (the cursor is not on the
     wire). So "20 results" means "refine the query", and the UI says so. */

  /** The last `session.list` result, so a search hit — which carries only an
      id and a snippet — can be shown with the title the list already knows.
      Declared here rather than beside loadSessions: runSearch reads it, and a
      `let` used above its declaration works only until someone calls the
      function earlier. */
  let sessionCache = [];

  /** Wrap the matched words so the eye lands on why this session came back. */
  function mark(snippet, query) {
    const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    const div = document.createElement("div");
    div.textContent = snippet;
    let html = div.innerHTML;
    for (const w of words) {
      const safe = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      html = html.replace(new RegExp("(" + safe + ")", "gi"), "<mark>$1</mark>");
    }
    return html;
  }

  async function runSearch(q) {
    const list = $("tjList");
    if (!q.trim()) { loadSessions(); return; }
    list.innerHTML = '<p class="tj-note">Searching&hellip;</p>';

    let v;
    try {
      v = await rpc("session.search", { query: q });
    } catch (e) {
      /* The one refusal worth translating. The sqlite index ships disabled
         (`:memory:` with `openAt:'never'`), so on a deployment that never
         enabled it this is not "no results" — it is "nothing was ever
         indexed", and showing an empty list would read as "you have no
         history". */
      const disabled = /SESSION_QUERY_SEARCH_DISABLED|does not mount|session search is unavailable/i
        .test(e.message || "");
      list.innerHTML = disabled
        ? '<p class="tj-note"><b>Search is not enabled on this deployment.</b> ' +
          'Session content is only indexed when the profile asks for it. Add to ' +
          '<code>cordis.patch.yml</code>:<br><br>' +
          '<code>- id: session-query-sqlite<br>&nbsp;&nbsp;config:<br>' +
          '&nbsp;&nbsp;&nbsp;&nbsp;path: …<br>&nbsp;&nbsp;&nbsp;&nbsp;openAt: first-search</code>' +
          '<br><br>Titles and the session list work without it.</p>'
        : '<p class="tj-note">' + esc(e.message) + '</p>';
      return;
    }

    const items = v.items || [];
    if (!items.length) {
      list.innerHTML = '<p class="tj-note">Nothing matched &ldquo;' + esc(q) + '&rdquo;.</p>';
      return;
    }

    /* Search returns ids and snippets only. Titles come from the list we
       already hold, so a hit reads as a session rather than as a uuid. */
    const known = new Map((sessionCache || []).map((s) => [s.id || s.sessionId, s]));
    list.innerHTML = "";
    for (const hit of items) {
      const s = known.get(hit.sessionId);
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.id = hit.sessionId;
      b.appendChild(el("span", "ttl", s ? titleOf(s) : "Session"));
      b.appendChild(el("span", "sub", String(hit.sessionId).slice(8, 16)));
      const sn = el("span", "snip");
      sn.innerHTML = mark(hit.snippet || "", q);
      b.appendChild(sn);
      b.addEventListener("click", () => open(hit.sessionId));
      list.appendChild(b);
    }
    if (v.hasMore) {
      const more = el("p", "tj-note",
        "Showing the first " + items.length + ". Narrow the search to see the rest.");
      list.appendChild(more);
    }
  }

  async function loadSessions() {
    const v = await rpc("session.list", {});
    const items = v.items || [];
    /* Kept so a search hit — which carries only an id and a snippet — can be
       rendered with the same title the list shows. */
    sessionCache = items;
    const list = $("tjList");
    list.innerHTML = "";
    if (!items.length) {
      list.appendChild(el("p", "tj-empty", "No sessions yet."));
      return;
    }
    for (const s of items.slice(0, 60)) {
      const id = s.id || s.sessionId;
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.id = id;
      b.appendChild(el("span", "ttl", titleOf(s)));
      b.appendChild(el("span", "sub", String(id).slice(8, 16)));
      b.addEventListener("click", () => open(id));
      list.appendChild(b);
    }
    if (!current) open(items[0].id || items[0].sessionId);
  }

  function classify(e) {
    if (e.type === "tool/call") {
      const n = e.data && e.data.name;
      return SEARCH_TOOLS.test(n || "") ? "search" : "tool";
    }
    if (e.type === "tool/result") return "tool";
    if (e.type.startsWith("approval/")) return "approval";
    if (e.type === "user/message") return "user";
    if (e.type === "turn/start" || e.type === "turn/end") return "turn";
    return "other";
  }

  function body(e, kind) {
    const d = e.data || {};
    if (e.type === "tool/call") return JSON.stringify(d.args ?? d.input ?? {}, null, 1);
    if (e.type === "tool/result") {
      const c = d.message && d.message.content;
      if (Array.isArray(c)) {
        const t = c.flatMap((x) => (x.content || [])).filter((x) => x.type === "text").map((x) => x.text);
        if (t.length) return t.join("\n");
      }
      return JSON.stringify(d).slice(0, 900);
    }
    if (e.type === "user/message") {
      const c = d.content || [];
      return c.filter((x) => x.type === "text").map((x) => x.text).join("\n").slice(0, 900);
    }
    if (e.type.startsWith("approval/")) return JSON.stringify(d, null, 1).slice(0, 500);
    return "";
  }

  async function open(id) {
    current = id;
    for (const b of $("tjList").querySelectorAll("button")) {
      b.setAttribute("aria-current", String(b.dataset.id === id));
    }
    const out = $("tjBody");
    out.innerHTML = "";
    $("tjStat").textContent = "Loading…";

    const v = await rpc("session.history", { sessionId: id });
    const evs = (v.events || []).map((w) => w.event || w);

    let tools = 0, searches = 0, approvals = 0;
    for (const e of evs) {
      const k = classify(e);
      if (k === "search") searches++;
      else if (e.type === "tool/call") tools++;
      if (e.type === "approval/asked") approvals++;
    }
    $("tjStat").innerHTML =
      "<b>" + evs.length + "</b> events · <b>" + searches + "</b> searches · <b>" +
      tools + "</b> other tool calls · <b>" + approvals + "</b> approvals";

    const shown = evs.filter((e) => {
      const k = classify(e);
      if (onlyKey) return k === "search" || k === "tool" || k === "approval";
      return k !== "other" || e.type === "assistant/message";
    });

    if (!shown.length) { out.appendChild(el("p", "tj-empty", "Nothing recorded in this session yet.")); return; }

    for (const e of shown) {
      const k = classify(e);
      const row = el("div", "ev");
      row.setAttribute("data-k", k);
      const h = el("div", "h");
      const label = e.type === "tool/call" ? (e.data && e.data.name) || "tool" : e.type;
      h.appendChild(el("span", "nm", label));
      if (k === "search") h.appendChild(el("span", "tag", "retrieval"));
      if (e.time) h.appendChild(el("span", "t", ago(e.time) + " ago"));
      row.appendChild(h);
      const txt = body(e, k);
      if (txt && txt.trim() && txt !== "{}") row.appendChild(el("pre", null, txt.slice(0, 1600)));
      out.appendChild(row);
    }
  }

  /* Sessions grow while you watch. Refresh the open one rather than making the
     user reopen it, and stop when the window goes away. */
  const timer = setInterval(() => {
    if (!document.body.contains(root)) { clearInterval(timer); return; }
    if (current) open(current).catch(() => {});
  }, 4000);

  /* Debounced, because `session.search` walks an index and a keystroke is not
     a question. 260ms is long enough that typing "workflow" is one search
     rather than eight, and short enough that it still feels like typing. */
  let findTimer = null;
  const q = side.querySelector("#tjQ");
  q.addEventListener("input", () => {
    clearTimeout(findTimer);
    const text = q.value;
    findTimer = setTimeout(() => runSearch(text).catch((e) => {
      $("tjList").innerHTML = '<p class="tj-note">' + esc(e.message) + "</p>";
    }), 260);
  });
  q.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !q.value) return;
    /* Clearing returns to the full list rather than leaving stale hits with an
       empty box above them, which reads as "these are all your sessions". */
    e.stopPropagation();
    q.value = "";
    clearTimeout(findTimer);
    loadSessions().catch(() => {});
  });

  loadSessions().catch((e) => {
    main.querySelector("#tjBody").appendChild(el("p", "tj-empty", "Could not load sessions: " + e.message));
  });

  return function unmount() { clearInterval(timer); };
}
