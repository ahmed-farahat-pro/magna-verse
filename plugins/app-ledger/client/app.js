/* Ledger — the audit trail.
 *
 * Two sources, deliberately merged and deliberately labelled: the session log
 * (what the agent did) and the OS activity journal (what you did). A trail that
 * only recorded one of the two would be misleading in the specific way that
 * matters most in an audit — it would attribute your work to the agent, or
 * leave it out entirely.
 *
 * The Tokens tab is the same principle applied to cost. It shows five counts
 * per session and no sixth column, because the harness meters tokens and holds
 * no price list; the numbers it replaced in the Console's Task Manager were
 * string literals in two currencies with nothing behind them.
 */

export const manifest = { id: "ledger", name: "Ledger" };

const KIND = {
  "tool/call":        { label: "tool", tone: "cyan" },
  "approval/asked":   { label: "asked", tone: "amber" },
  "approval/decided": { label: "decided", tone: "amber" },
  "user/message":     { label: "you asked", tone: "green" },
  "turn/end":         { label: "turn end", tone: "grey" },
  "session/title":    { label: "titled", tone: "grey" },
};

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
[data-mv-app="ledger"]{height:100%;display:flex;flex-direction:column;font-size:13px;overflow:hidden}
[data-mv-app="ledger"] .lg-tabs{flex:none;display:flex;gap:2px;padding:8px 12px 0;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="ledger"] .lg-tabs button{border:0;background:transparent;color:var(--tx-4, #8b90a0);font:inherit;font-size:12px;
      padding:6px 12px;border-radius:8px 8px 0 0;cursor:pointer;min-height:auto}
[data-mv-app="ledger"] .lg-tabs button[aria-selected="true"]{background:var(--glass-3, rgba(255,255,255,.09));color:var(--tx, #eef0f4)}
[data-mv-app="ledger"] .lg-bar{flex:none;padding:9px 14px;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));display:flex;gap:10px;
      align-items:center;flex-wrap:wrap}
[data-mv-app="ledger"] .lg-bar input{flex:1;min-width:150px;font:inherit;font-size:12.5px;padding:6px 10px;border-radius:8px;
      border:1px solid var(--glass-line, rgba(255,255,255,.11));background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx)}
[data-mv-app="ledger"] .lg-bar label{font-size:11.5px;color:var(--tx-3);display:flex;gap:5px;align-items:center;cursor:pointer}
[data-mv-app="ledger"] .lg-body{flex:1;overflow:auto}
[data-mv-app="ledger"] table.lg-t{border-collapse:collapse;width:100%;font-size:12.5px}
[data-mv-app="ledger"] table.lg-t th{position:sticky;top:0;background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-4);font-size:10.5px;
      letter-spacing:.05em;text-align:left;padding:7px 12px;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));font-weight:650}
[data-mv-app="ledger"] table.lg-t td{padding:7px 12px;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));color:var(--tx-3);vertical-align:top}
[data-mv-app="ledger"] table.lg-t td.w{font-family:var(--mono);white-space:nowrap;color:var(--tx-4)}
[data-mv-app="ledger"] table.lg-t td.act{font-family:var(--mono);color:var(--tx-2)}
[data-mv-app="ledger"] .tone{font-size:10px;padding:1px 7px;border-radius:999px;border:1px solid;white-space:nowrap}
[data-mv-app="ledger"] .tone[data-t="cyan"]{color:var(--cyan,#4FD1C5);border-color:currentColor}
[data-mv-app="ledger"] .tone[data-t="amber"]{color:var(--public,#E0A33C);border-color:currentColor}
[data-mv-app="ledger"] .tone[data-t="green"]{color:var(--private,#3FCF95);border-color:currentColor}
[data-mv-app="ledger"] .tone[data-t="violet"]{color:var(--signal,#8B7CFF);border-color:currentColor}
[data-mv-app="ledger"] .tone[data-t="grey"]{color:var(--tx-4);border-color:var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="ledger"] .lg-empty{color:var(--tx-4, #8b90a0);padding:24px 14px;max-width:58ch;line-height:1.65}

    /* Counts. tabular-nums so digits line up down the column — a usage table
       whose thousands wander is a table you cannot compare by eye. */
[data-mv-app="ledger"] .lg-note{flex:none;padding:9px 14px;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));
      color:var(--tx-4, #8b90a0);font-size:11.5px;line-height:1.55;max-width:78ch}
[data-mv-app="ledger"] .lg-note b{color:var(--tx-2, #c6cad2);font-weight:600}
[data-mv-app="ledger"] table.lg-t th.n, [data-mv-app="ledger"] table.lg-t td.n{text-align:right;white-space:nowrap;
      font-family:var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-variant-numeric:tabular-nums;font-feature-settings:"tnum" 1;color:var(--tx-2, #c6cad2)}
[data-mv-app="ledger"] table.lg-t td.n.dim{color:var(--tx-4, #8b90a0)}
[data-mv-app="ledger"] table.lg-t td.n.tot{color:var(--tx, #eef0f4)}
[data-mv-app="ledger"] table.lg-t tr.sum td{border-top:1px solid var(--glass-line-2, rgba(255,255,255,.18));
      border-bottom:0;color:var(--tx-2, #c6cad2);font-weight:600}
[data-mv-app="ledger"] .lg-sid{font-family:var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size:10.5px;color:var(--tx-4, #8b90a0);display:block;margin-top:2px}
[data-mv-app="ledger"] .lg-kid{font-size:10px;padding:1px 6px;border-radius:999px;margin-left:6px;white-space:nowrap;
      color:var(--tx-4, #8b90a0);border:1px solid var(--glass-line, rgba(255,255,255,.11))}
  `;
  root.appendChild(style);

  /* One window, two projections of the same log. The trail answers "what
     happened"; the meter answers "what did it cost", in the only unit the
     harness actually measures. */
  const tabs = document.createElement("div");
  tabs.className = "lg-tabs";
  tabs.innerHTML =
    '<button type="button" data-view="trail" aria-selected="true">Trail</button>' +
    '<button type="button" data-view="tokens" aria-selected="false">Tokens</button>';

  const bar = document.createElement("div");
  bar.className = "lg-bar";
  bar.innerHTML =
    '<input id="lgQ" type="search" placeholder="Filter the trail" aria-label="Filter">' +
    '<label><input type="checkbox" id="lgHuman" checked> yours</label>' +
    '<label><input type="checkbox" id="lgAgent" checked> the agent\'s</label>' +
    '<span id="lgCount" style="font-size:11.5px;color:var(--tx-4)"></span>';

  /* The honest header. It is not a disclaimer bolted on after the fact — it is
     the reason the table has five columns and not six, and it stays visible so
     nobody reads these counts as a bill. */
  const note = document.createElement("div");
  note.className = "lg-note";
  note.innerHTML =
    '<b>These are tokens, not money.</b> Measured per session by the harness’s own meter. ' +
    'The harness holds no price list, so this table shows no cost and will not invent one; ' +
    'a currency column can only appear here if real configured pricing appears underneath it. ' +
    '<span id="lgUsageCount"></span>';
  note.style.display = "none";

  const body = document.createElement("div");
  body.className = "lg-body";
  root.appendChild(tabs);
  root.appendChild(bar);
  root.appendChild(note);
  root.appendChild(body);

  const $ = (id) => root.querySelector("#" + id);
  const rpc = (m, p) => window.MVDsh.rpc(m, p || {});
  const stamp = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  /* Grouped, never rounded to "48.2k". This is an audit surface: an exact
     count that is hard to read beats a tidy one that has lost a digit. */
  const num = (n) => (typeof n === "number" && isFinite(n) ? Math.round(n).toLocaleString() : "—");

  let view = "trail";
  let rows = [];
  /* `seam` false means the harness composes no session store — a different
     statement from "nothing has run", and the empty state says which. */
  let usage = { seam: true, rows: [], unmeasured: 0 };

  for (const id of ["lgQ", "lgHuman", "lgAgent"]) {
    setTimeout(() => $(id).addEventListener("input", paint), 0);
  }

  tabs.addEventListener("click", (e) => {
    const b = e.target.closest("[data-view]");
    if (!b) return;
    view = b.getAttribute("data-view");
    for (const x of tabs.querySelectorAll("[data-view]")) {
      x.setAttribute("aria-selected", String(x === b));
    }
    bar.style.display = view === "trail" ? "" : "none";
    note.style.display = view === "tokens" ? "" : "none";
    /* Say "measuring", not nothing. A blank pane during the fan-out is
       indistinguishable from the empty state, and the two mean opposite
       things — one is "we have not asked yet", the other is "we asked and
       there is genuinely nothing". */
    body.innerHTML = view === "tokens" ? '<p class="lg-empty">Measuring…</p>' : "";
    /* Load on switch rather than in the background: the meter costs one
       command per session, and paying for a tab nobody is looking at is how a
       7-second poll turns into a hundred round trips a minute. */
    refresh().catch(() => {});
  });

  async function load() {
    const out = [];

    /* Yours. */
    try {
      const acts = (await host.invoke("activity")).actions || [];
      for (const a of acts) {
        out.push({ at: a.at, who: "you", tone: "violet", kind: a.verb,
                   what: (a.summary || a.target || a.appId), where: a.appId });
      }
    } catch (e) {}

    /* The agent's. */
    const sess = (await rpc("session.list", {})).items || [];
    for (const s of sess.slice(0, 12)) {
      const sid = s.id || s.sessionId;
      let evs = [];
      try { evs = ((await rpc("session.history", { sessionId: sid })).events || []).map((w) => w.event || w); }
      catch (e) { continue; }
      for (const e of evs) {
        const k = KIND[e.type];
        if (!k) continue;
        let what = "";
        if (e.type === "tool/call") what = e.data.name;
        else if (e.type === "approval/asked") what = (e.data.toolName || "a tool") + " — " + (e.data.reason || "");
        else if (e.type === "approval/decided") what = e.data.outcome || "";
        else if (e.type === "user/message") {
          what = (e.data.content || []).filter((c) => c.type === "text").map((c) => c.text).join(" ").slice(0, 130);
        } else if (e.type === "turn/end") what = (e.data.reason && e.data.reason.kind) || "";
        else if (e.type === "session/title") what = e.data.title || "";
        out.push({ at: e.time, who: "agent", tone: k.tone, kind: k.label, what,
                   where: s.title || String(sid).slice(8, 16) });
      }
    }
    rows = out.sort((a, b) => (b.at || 0) - (a.at || 0));
  }

  /* List, then measure. Two commands rather than one because the host keeps
     them separate — `sessions` enumerates the store, `tokens` meters one
     session — so the fan-out happens here, in parallel. */
  async function loadUsage() {
    const listed = await host.invoke("sessions");
    if (!listed.seam) { usage = { seam: false, rows: [], unmeasured: 0 }; return; }
    const measured = await Promise.all((listed.sessions || []).map(async (s) => {
      /* A session can end between the enumeration and the measurement, and the
         meter then has nothing to resolve. That is a race, not a failure —
         count it and say so, rather than drawing the row with dashes where the
         numbers go, which reads as "measured zero". */
      try { return Object.assign({}, s, await host.invoke("tokens", { sessionId: s.id })); }
      catch (e) { return null; }
    }));
    usage = {
      seam: true,
      rows: measured.filter(Boolean).sort((a, b) => (b.total || 0) - (a.total || 0)),
      unmeasured: measured.filter((m) => !m).length,
    };
  }

  function paint() {
    if (view === "tokens") return paintUsage();

    const q = ($("lgQ").value || "").trim().toLowerCase();
    const wantHuman = $("lgHuman").checked, wantAgent = $("lgAgent").checked;
    const shown = rows.filter((r) => {
      if (r.who === "you" && !wantHuman) return false;
      if (r.who === "agent" && !wantAgent) return false;
      if (!q) return true;
      return (r.kind + " " + r.what + " " + r.where).toLowerCase().indexOf(q) >= 0;
    });
    $("lgCount").textContent = shown.length + " of " + rows.length;

    if (!shown.length) {
      body.innerHTML = '<p class="lg-empty">Nothing matches. The trail fills as you and the agent work.</p>';
      return;
    }
    const t = document.createElement("table");
    t.className = "lg-t";
    t.innerHTML = "<tr><th>Time</th><th>Who</th><th>What</th><th>Detail</th><th>Where</th></tr>";
    for (const r of shown.slice(0, 400)) {
      const tr = document.createElement("tr");
      const td = (cls, txt) => { const d = document.createElement("td"); if (cls) d.className = cls; d.textContent = txt; return d; };
      tr.appendChild(td("w", r.at ? stamp(r.at) : ""));
      const who = document.createElement("td");
      const sp = document.createElement("span");
      sp.className = "tone";
      sp.setAttribute("data-t", r.tone);
      sp.textContent = r.who;
      who.appendChild(sp);
      tr.appendChild(who);
      tr.appendChild(td("act", r.kind));
      tr.appendChild(td(null, r.what || ""));
      tr.appendChild(td("w", r.where || ""));
      t.appendChild(tr);
    }
    body.innerHTML = "";
    body.appendChild(t);
  }

  function paintUsage() {
    const count = $("lgUsageCount");
    if (!usage.seam) {
      if (count) count.textContent = "";
      body.innerHTML = '<p class="lg-empty">This deployment composes no session store, so there is nothing ' +
        "to meter. The trail above still works — only the counts are unavailable.</p>";
      return;
    }
    if (count) {
      count.textContent = usage.rows.length
        ? usage.rows.length + (usage.rows.length === 1 ? " session." : " sessions.") +
          (usage.unmeasured ? " " + usage.unmeasured + " ended while being measured and is not shown." : "")
        : "";
    }
    if (!usage.rows.length) {
      body.innerHTML = '<p class="lg-empty">No sessions have run yet. Counts appear here the moment the ' +
        "agent takes its first turn — nothing is shown before then, because nothing has been measured.</p>";
      return;
    }

    const t = document.createElement("table");
    t.className = "lg-t";
    t.innerHTML =
      "<tr><th>Session</th><th class=\"n\">Input</th><th class=\"n\">Output</th>" +
      "<th class=\"n\">Cache read</th><th class=\"n\">Cache write</th><th class=\"n\">Total</th></tr>";

    const sum = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
    for (const r of usage.rows) {
      const tr = document.createElement("tr");

      const name = document.createElement("td");
      const label = document.createElement("span");
      /* The label came out of the session's own log; the id is what you would
         type to find it again. Both, because a title alone is not an identity. */
      label.textContent = r.label || "(untitled session)";
      name.appendChild(label);
      if (r.child) {
        const kid = document.createElement("span");
        kid.className = "lg-kid";
        kid.textContent = "subagent";
        name.appendChild(kid);
      }
      const sid = document.createElement("span");
      sid.className = "lg-sid";
      sid.textContent = r.id;
      name.appendChild(sid);
      tr.appendChild(name);

      const cell = (v, cls) => {
        const d = document.createElement("td");
        d.className = "n" + (cls ? " " + cls : "");
        d.textContent = num(v);
        return d;
      };
      tr.appendChild(cell(r.input));
      tr.appendChild(cell(r.output));
      /* Cache traffic is dimmed, not hidden: it is real usage and it is priced
         differently everywhere it is priced at all, so it must stay separable
         from the uncached input rather than folded into it. */
      tr.appendChild(cell(r.cacheRead, "dim"));
      tr.appendChild(cell(r.cacheWrite, "dim"));
      tr.appendChild(cell(r.total, "tot"));
      t.appendChild(tr);

      for (const k of Object.keys(sum)) sum[k] += Number(r[k]) || 0;
    }

    /* Arithmetic over measured numbers, which is the only kind of derived
       figure this table is allowed to show. */
    const foot = document.createElement("tr");
    foot.className = "sum";
    const lead = document.createElement("td");
    lead.textContent = "All sessions";
    foot.appendChild(lead);
    for (const k of ["input", "output", "cacheRead", "cacheWrite", "total"]) {
      const d = document.createElement("td");
      d.className = "n" + (k === "total" ? " tot" : "");
      d.textContent = num(sum[k]);
      foot.appendChild(d);
    }
    t.appendChild(foot);

    body.innerHTML = "";
    body.appendChild(t);
  }

  async function refresh() {
    if (view === "tokens") { await loadUsage(); paintUsage(); return; }
    await load();
    paint();
  }

  const timer = setInterval(() => {
    if (!document.body.contains(root)) { clearInterval(timer); return; }
    refresh().catch(() => {});
  }, 7000);

  refresh().catch((e) => { body.innerHTML = '<p class="lg-empty">Could not load: ' + e.message + "</p>"; });
  return function unmount() { clearInterval(timer); };
}
