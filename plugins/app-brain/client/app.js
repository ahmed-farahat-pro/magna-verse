/* Brain — the browser half.
 *
 * Four surfaces over one service:
 *
 *   Ask        hybrid retrieval, every hit carrying its citation and the trace
 *              of which half of the search found it
 *   Graph      3D Force-Graph over the entities, growing live as you work
 *   Documents  what is indexed, what failed and why
 *   Health     what the service can and cannot do right now
 *
 * The libraries are the real ones, served from /desktop/vendor/graph. Nothing
 * loads from a CDN: the desktop claims zero egress and a renderer that phoned
 * out would break that on the one screen whose job is to show what stays local.
 */

export const manifest = { id: "brain", name: "Brain" };

const VENDOR = "/desktop/vendor/graph/";

/* Loaded once for the whole page, not per window. Two Brain windows would
   otherwise fetch 1.7 MB twice and register two copies of three.js. */
let vendorReady = null;
function loadVendor() {
  if (vendorReady) return vendorReady;
  const script = (src) => new Promise((ok, no) => {
    const existing = document.querySelector(`script[data-brain="${src}"]`);
    if (existing) { existing.__done ? ok() : existing.addEventListener("load", ok); return; }
    const s = document.createElement("script");
    s.src = VENDOR + src; s.dataset.brain = src;
    s.onload = () => { s.__done = true; ok(); };
    s.onerror = () => no(new Error("could not load " + src));
    document.head.appendChild(s);
  });
  vendorReady = (async () => {
    await script("3d-force-graph.min.js");
    await script("cytoscape.min.js");
    await script("layout-base.js");
    await script("cose-base.js");
    await script("cytoscape-fcose.js");
    if (window.cytoscape && window.cytoscapeFcose) {
      try { window.cytoscape.use(window.cytoscapeFcose); } catch { /* already registered */ }
    }
  })();
  return vendorReady;
}

const CSS = `
[data-mv-app="brain"]{display:flex;flex-direction:column;height:100%;min-height:0;
  font-size:13px;color:var(--tx,#eaf0f2)}
[data-mv-app="brain"] .bn-tabs{display:flex;gap:2px;flex:none;padding:0 10px;
  border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="brain"] .bn-tabs button{border:0;border-radius:8px 8px 0 0;background:transparent;
  color:var(--tx-3,#87959c);padding:9px 15px;min-height:34px;border-bottom:2px solid transparent}
[data-mv-app="brain"] .bn-tabs button[aria-selected="true"]{color:var(--tx,#fff);
  border-bottom-color:var(--accent,#3fd3b6);background:var(--glass-1,rgba(255,255,255,.04))}
[data-mv-app="brain"] .bn-tabs .sp{flex:1}
[data-mv-app="brain"] .bn-live{align-self:center;font-family:var(--mono,ui-monospace,monospace);
  font-size:10.5px;color:var(--tx-4,#5f6e75);padding-right:6px;display:flex;align-items:center;gap:6px}
[data-mv-app="brain"] .bn-live i{width:7px;height:7px;border-radius:99px;background:var(--tx-4,#5f6e75);
  display:block}
[data-mv-app="brain"] .bn-live.on i{background:var(--ok,#4ade80)}
[data-mv-app="brain"] .bn-pane{flex:1;display:none;flex-direction:column;min-height:0;position:relative}
[data-mv-app="brain"] .bn-pane.on{display:flex}

[data-mv-app="brain"] .bn-ask{flex:none;display:flex;gap:8px;padding:12px 14px;
  border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="brain"] .bn-ask input{flex:1;font:inherit;font-size:13.5px;padding:9px 12px;
  border-radius:9px;background:var(--glass-1,rgba(255,255,255,.04));color:var(--tx,#fff);
  border:1px solid var(--glass-line-2,rgba(255,255,255,.14))}
[data-mv-app="brain"] .bn-ask input:focus{outline:0;border-color:var(--accent,#3fd3b6)}
[data-mv-app="brain"] .bn-body{flex:1;overflow-y:auto;padding:14px;min-height:0}

[data-mv-app="brain"] .bn-hit{border:1px solid var(--glass-line,rgba(255,255,255,.11));
  border-radius:10px;padding:12px 14px;margin-bottom:10px;background:var(--glass-1,rgba(255,255,255,.03))}
[data-mv-app="brain"] .bn-hit .cite{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline;
  font-family:var(--mono,ui-monospace,monospace);font-size:10.5px;color:var(--tx-3,#87959c);
  margin-bottom:7px}
[data-mv-app="brain"] .bn-hit .cite b{color:var(--tx-2,#b3c0c6);font-weight:650}
[data-mv-app="brain"] .bn-hit .why{color:var(--accent,#3fd3b6)}
[data-mv-app="brain"] .bn-hit .txt{font-size:12.5px;line-height:1.62;color:var(--tx-2,#b3c0c6);
  white-space:pre-wrap;word-break:break-word;max-height:180px;overflow:auto}
[data-mv-app="brain"] .bn-hit .txt[dir="rtl"]{text-align:right}
[data-mv-app="brain"] .bn-empty{color:var(--tx-4,#5f6e75);font-size:12.5px;line-height:1.6;
  padding:18px 4px;max-width:64ch}
[data-mv-app="brain"] .bn-err{color:var(--fail,#ef8080);font-size:12.5px;line-height:1.6;
  padding:14px;border:1px solid var(--fail,#ef8080);border-radius:9px;white-space:pre-wrap}

[data-mv-app="brain"] .bn-gwrap{flex:1;position:relative;min-height:0}
[data-mv-app="brain"] .bn-graph{position:absolute;inset:0;background:var(--bg-2,#0d1114)}
[data-mv-app="brain"] .bn-gbar{flex:none;display:flex;gap:7px;align-items:center;flex-wrap:wrap;
  padding:9px 14px;border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="brain"] .bn-gbar .tag{font-family:var(--mono,ui-monospace,monospace);font-size:10.5px;
  color:var(--tx-4,#5f6e75)}
[data-mv-app="brain"] .bn-legend{display:flex;gap:9px;flex-wrap:wrap;font-size:10px;
  font-family:var(--mono,ui-monospace,monospace);color:var(--tx-3,#87959c)}
[data-mv-app="brain"] .bn-legend i{display:inline-block;width:8px;height:8px;border-radius:99px;
  margin-right:4px}
[data-mv-app="brain"] .bn-sel{position:absolute;right:12px;top:12px;width:230px;z-index:4;
  background:var(--glass-2,rgba(20,26,29,.94));border:1px solid var(--glass-line-2,rgba(255,255,255,.14));
  border-radius:10px;padding:12px;font-size:11.5px;line-height:1.55}
[data-mv-app="brain"] .bn-sel[hidden]{display:none}
[data-mv-app="brain"] .bn-sel h4{margin:0 0 5px;font-size:13px}
[data-mv-app="brain"] .bn-sel .k{font-family:var(--mono,ui-monospace,monospace);font-size:9.5px;
  color:var(--tx-4,#5f6e75);text-transform:uppercase;letter-spacing:.09em}

[data-mv-app="brain"] table{width:100%;border-collapse:collapse;font-size:12px}
[data-mv-app="brain"] th,[data-mv-app="brain"] td{text-align:left;padding:7px 9px;
  border-bottom:1px solid var(--glass-line,rgba(255,255,255,.09));vertical-align:top}
[data-mv-app="brain"] th{font-family:var(--mono,ui-monospace,monospace);font-size:10px;
  letter-spacing:.08em;text-transform:uppercase;color:var(--tx-3,#87959c);font-weight:600}
[data-mv-app="brain"] .ok{color:var(--ok,#4ade80)}
[data-mv-app="brain"] .bad{color:var(--fail,#ef8080)}
[data-mv-app="brain"] .warn{color:var(--warn,#e8b339)}
[data-mv-app="brain"] .bn-kv{display:grid;grid-template-columns:170px 1fr;gap:6px 14px;
  font-size:12.5px;margin-bottom:16px}
[data-mv-app="brain"] .bn-kv .k{color:var(--tx-3,#87959c);font-family:var(--mono,ui-monospace,monospace);
  font-size:11px}
`;

const KIND_COLOUR = {
  person: "#ef8080", org: "#5cc98c", project: "#3fd3b6", document: "#8f8ff0",
  decision: "#e0a355", standard: "#e8d35c", system: "#7fb2f0", event: "#f08fd0",
};

export function mount(host, root) {
  if (!document.getElementById("mv-brain-css")) {
    const st = document.createElement("style");
    st.id = "mv-brain-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  root.setAttribute("data-mv-app", "brain");
  root.innerHTML = "";

  const el = (t, c, txt) => {
    const n = document.createElement(t);
    if (c) n.className = c;
    if (txt != null) n.textContent = txt;
    return n;
  };
  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  /* ---- chrome ----------------------------------------------------------- */
  const tabs = el("div", "bn-tabs");
  const mk = (id, label, on) => {
    const b = el("button", null, label);
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(!!on));
    b.dataset.t = id;
    tabs.appendChild(b);
    return b;
  };
  mk("ask", "Ask", true); mk("graph", "Graph"); mk("docs", "Documents"); mk("health", "Health");
  tabs.appendChild(el("span", "sp"));
  const live = el("div", "bn-live");
  live.innerHTML = '<i></i><span>connecting</span>';
  tabs.appendChild(live);
  root.appendChild(tabs);

  const panes = {};
  for (const id of ["ask", "graph", "docs", "health"]) {
    panes[id] = el("section", "bn-pane" + (id === "ask" ? " on" : ""));
    panes[id].dataset.p = id;
    root.appendChild(panes[id]);
  }

  let tab = "ask";
  tabs.addEventListener("click", (e) => {
    const b = e.target.closest("[data-t]");
    if (!b) return;
    tab = b.dataset.t;
    [...tabs.querySelectorAll("[data-t]")].forEach((o) =>
      o.setAttribute("aria-selected", String(o === b)));
    for (const [id, p] of Object.entries(panes)) p.classList.toggle("on", id === tab);
    if (tab === "graph") drawGraph();
    if (tab === "docs") loadDocs();
    if (tab === "health") loadHealth();
  });

  /* ---- Ask -------------------------------------------------------------- */
  const askBar = el("div", "bn-ask");
  const askIn = document.createElement("input");
  askIn.placeholder = "Ask about your documents — in Arabic or English";
  askIn.setAttribute("aria-label", "Question");
  const askBtn = el("button", "primary", "Ask");
  askBar.append(askIn, askBtn);
  const askBody = el("div", "bn-body");
  panes.ask.append(askBar, askBody);

  askBody.innerHTML =
    '<div class="bn-empty">Ask a question and every passage comes back with a citation — ' +
    'the document, the page, the heading — and a note saying whether it was found by ' +
    '<b>meaning</b>, by <b>keyword</b>, or by both. Both is the strongest signal there is.</div>';

  async function ask() {
    const q = askIn.value.trim();
    if (!q) return;
    askBtn.disabled = true;
    askBody.innerHTML = '<div class="bn-empty">Searching…</div>';
    try {
      const r = await host.invoke("ask", { q, hops: 2 });
      renderHits(r);
    } catch (e) {
      askBody.innerHTML = '<div class="bn-err">' + esc(e.message) + "</div>";
    } finally {
      askBtn.disabled = false;
    }
  }
  askBtn.addEventListener("click", ask);
  askIn.addEventListener("keydown", (e) => { if (e.key === "Enter") ask(); });

  function renderHits(r) {
    const hits = r.hits || [];
    if (!hits.length) {
      askBody.innerHTML =
        '<div class="bn-empty">Nothing matched. If you expected something, check the ' +
        '<b>Documents</b> tab — a document that failed to parse is indexed as nothing, ' +
        'which looks exactly like a document with nothing relevant in it.</div>';
      return;
    }
    askBody.innerHTML = hits.map((h) => {
      const rtl = h.lang === "ar";
      const bits = [
        "<b>" + esc(h.title || (h.source || "").split("/").pop()) + "</b>",
        h.heading ? esc(h.heading) : null,
        h.page != null ? "p." + h.page : null,
        esc(h.lang),
        '<span class="why">' + esc((h.why || []).join(" + ")) + "</span>",
      ].filter(Boolean);
      return '<div class="bn-hit"><div class="cite">' + bits.join("<span>·</span>") + "</div>" +
             '<div class="txt"' + (rtl ? ' dir="rtl"' : "") + ">" + esc(h.text) + "</div></div>";
    }).join("");

    if (r.graph && r.graph.nodes && r.graph.nodes.length) {
      askBody.insertAdjacentHTML("beforeend",
        '<div class="bn-empty">These passages mention <b>' + r.graph.nodes.length +
        "</b> entities connected by <b>" + (r.graph.edges || []).length +
        "</b> relations — open the <b>Graph</b> tab to see them.</div>");
    }
  }

  /* ---- Graph ------------------------------------------------------------ */
  const gbar = el("div", "bn-gbar");
  const bRefresh = el("button", null, "Refresh");
  const bSpin = el("button", "on", "Rotate");
  const bFit = el("button", null, "Fit");
  const legend = el("div", "bn-legend");
  legend.innerHTML = Object.entries(KIND_COLOUR)
    .map(([k, c]) => '<span><i style="background:' + c + '"></i>' + k + "</span>").join("");
  const gtag = el("span", "tag", "");
  gbar.append(bRefresh, bSpin, bFit, legend, el("span", "sp"), gtag);
  /* The stage and the detail panel are SIBLINGS inside a positioned wrapper,
     not parent and child. 3D Force-Graph takes ownership of the element it is
     given and clears it on mount, so an overlay parked inside the stage is
     silently removed the first time the graph draws — which is exactly what
     happened, and it looked like the panel had never been created. */
  const gwrap = el("div", "bn-gwrap");
  const gstage = el("div", "bn-graph");
  const sel = el("div", "bn-sel");
  sel.hidden = true;
  gwrap.append(gstage, sel);
  panes.graph.append(gbar, gwrap);

  let G = null, spin = true, graphData = { nodes: [], links: [] };

  async function drawGraph(force) {
    if (G && !force) { G.width(gstage.clientWidth).height(gstage.clientHeight); return; }
    gtag.textContent = "loading…";
    try {
      await loadVendor();
      const r = await host.invoke("graph", { hops: 2, limit: 400 });
      graphData = {
        nodes: (r.nodes || []).map((n) => ({ ...n })),
        links: (r.edges || []).map((e) => ({ source: e.from, target: e.to, rel: e.rel, conf: e.conf })),
      };
      if (!graphData.nodes.length) {
        gtag.textContent = "";
        sel.hidden = false;
        sel.innerHTML =
          '<div class="k">empty</div><h4>No entities yet</h4>' +
          "Index something with a folder or a file and entities appear here as extraction " +
          "finishes — usually a few seconds after the document itself.";
        return;
      }
      sel.hidden = true;
      const Ctor = window.ForceGraph3D || window["3d-force-graph"];
      G = Ctor()(gstage)
        .backgroundColor("rgba(0,0,0,0)")
        .graphData(graphData)
        .nodeId("id")
        .nodeLabel((n) => n.label + " · " + n.kind)
        .nodeColor((n) => KIND_COLOUR[n.kind] || "#8f8ff0")
        .nodeVal((n) => Math.max(1, Math.min(12, n.mentions || 1)))
        .linkColor(() => "rgba(255,255,255,.24)")
        /* Confidence, drawn. An extracted relation is a claim with a
           probability, and a graph whose edges all look alike is asserting
           certainty it does not have. */
        .linkWidth((l) => 0.3 + (l.conf || 0.5) * 2)
        .linkOpacity(0.42)
        .linkDirectionalParticles((l) => (l.conf > 0.85 ? 2 : 0))
        .linkDirectionalParticleWidth(1.4)
        .onEngineStop(() => { if (!G.__fit) { G.__fit = true; G.zoomToFit(700, 50); } })
        .onNodeClick((n) => {
          sel.hidden = false;
          const links = graphData.links.filter((l) =>
            (l.source.id || l.source) === n.id || (l.target.id || l.target) === n.id);
          sel.innerHTML =
            '<div class="k">' + esc(n.kind) + "</div><h4>" + esc(n.label) + "</h4>" +
            (n.note ? "<p>" + esc(n.note) + "</p>" : "") +
            "<p>seen " + (n.mentions || 1) + " time(s) · " + links.length + " relation(s)</p>" +
            (links.length
              ? "<p>" + links.slice(0, 6).map((l) => esc(l.rel)).join(", ") + "</p>"
              : "");
        });
      gtag.textContent = graphData.nodes.length + " entities · " + graphData.links.length + " relations";
      (function tick() {
        if (G && spin) { G.scene().rotation.y += 0.0016; }
        requestAnimationFrame(tick);
      })();
    } catch (e) {
      gtag.textContent = "";
      sel.hidden = false;
      sel.innerHTML = '<div class="k">error</div><h4>Could not draw</h4>' + esc(e.message);
    }
  }
  bRefresh.addEventListener("click", () => { if (G) { G._destructor?.(); G = null; } gstage.querySelectorAll("canvas").forEach((c) => c.remove()); drawGraph(true); });
  bSpin.addEventListener("click", function () { spin = !spin; this.classList.toggle("on", spin); });
  bFit.addEventListener("click", () => G && G.zoomToFit(600, 50));

  /* ---- Documents -------------------------------------------------------- */
  const docsBody = el("div", "bn-body");
  panes.docs.append(docsBody);

  async function loadDocs() {
    docsBody.innerHTML = '<div class="bn-empty">Reading…</div>';
    try {
      const r = await host.invoke("documents", {});
      const d = r.documents || [];
      if (!d.length) {
        docsBody.innerHTML =
          '<div class="bn-empty">Nothing indexed yet. Ingest a folder from the agent ' +
          "(<b>brain.ingest</b>) or drop one in from the Code app.</div>";
        return;
      }
      docsBody.innerHTML =
        "<table><thead><tr><th>Document</th><th>Status</th><th>Lang</th>" +
        "<th>Chunks</th><th>Indexed</th></tr></thead><tbody>" +
        d.map((x) => {
          const cls = x.status === "ready" ? "ok" : x.status === "failed" ? "bad" : "warn";
          return "<tr><td>" + esc(x.title || x.source) +
            (x.error ? '<br><span class="bad" style="font-size:11px">' + esc(x.error) + "</span>" : "") +
            '</td><td class="' + cls + '">' + esc(x.status) + "</td><td>" + esc(x.lang || "—") +
            "</td><td>" + x.chunks + "</td><td>" +
            (x.ingested_at ? new Date(x.ingested_at).toLocaleString() : "—") + "</td></tr>";
        }).join("") + "</tbody></table>";
    } catch (e) {
      docsBody.innerHTML = '<div class="bn-err">' + esc(e.message) + "</div>";
    }
  }

  /* ---- Health ----------------------------------------------------------- */
  const healthBody = el("div", "bn-body");
  panes.health.append(healthBody);

  async function loadHealth() {
    healthBody.innerHTML = '<div class="bn-empty">Reading…</div>';
    const h = await host.invoke("health", {});
    if (!h.up) {
      healthBody.innerHTML = '<div class="bn-err">' + esc(h.error) + "</div>";
      return;
    }
    const e = h.embedding || {}, p = h.parsers || {}, c = h.counts || {}, q = h.queue || {};
    healthBody.innerHTML =
      '<div class="bn-kv">' +
      kv("Embedding model", esc(e.model) + " · " + e.dims + " dims",
         e.ok ? "ok" : "bad", e.ok ? null : e.reason) +
      kv("Office parser", p.markitdown ? "markitdown" : "not installed",
         p.markitdown ? "ok" : "warn", p.markitdown ? null : "Office files will not index") +
      kv("PDF parser", p.docling ? "docling" : "not installed",
         p.docling ? "ok" : "warn", p.docling ? null : "PDFs and scans will not index") +
      kv("Documents", c.documents) + kv("Chunks", c.chunks) +
      kv("Entities", c.entities) + kv("Relations", c.relations) +
      kv("Actions recorded", c.actions) +
      kv("Queue", q.queued + " waiting · " + q.running + " running · " + q.failed + " failed",
         q.failed ? "bad" : "ok") +
      "</div>" +
      "<table><thead><tr><th>Collection</th><th>Residency</th><th>Model</th>" +
      "<th>Graph</th></tr></thead><tbody>" +
      (h.collections || []).map((x) =>
        "<tr><td>" + esc(x.name) + '</td><td class="' +
        (x.residency === "private" ? "ok" : "warn") + '">' + esc(x.residency) +
        "</td><td>" + esc(x.embed_model) + "</td><td>" +
        (x.extract_graph ? "yes" : "no") + "</td></tr>").join("") +
      "</tbody></table>";

    function kv(k, v, cls, note) {
      return '<span class="k">' + k + "</span><span" + (cls ? ' class="' + cls + '"' : "") + ">" +
        esc(v) + (note ? '<br><span class="warn" style="font-size:11px">' + esc(note) + "</span>" : "") +
        "</span>";
    }
  }

  /* ---- staying current ---------------------------------------------------
     The service publishes a real SSE change feed, and the browser cannot reach
     it: `clientRoot` serves static files, and the OS command bus is
     request/response with no streaming proxy. Adding one would mean punching a
     socket through the plugin boundary for a cosmetic gain.

     So the window polls `health` — one cheap call — and only redraws when the
     counts it already displays have actually CHANGED. That keeps the promise
     that matters (the graph grows while you work, without touching anything)
     while being honest about the mechanism: this is a poll, and it says so.

     The SSE endpoint stays in the service for a future in-process consumer;
     it is not dead code, it is simply not the browser's route. */
  let lastSig = "";
  let pollTimer = null;

  async function poll() {
    try {
      const h = await host.invoke("health", {});
      if (!h.up) {
        live.classList.remove("on");
        live.querySelector("span").textContent = "service down";
        return;
      }
      const c = h.counts || {}, q = h.queue || {};
      live.classList.add("on");
      live.querySelector("span").textContent =
        q.queued || q.running
          ? (q.queued + q.running) + " indexing"
          : "live";

      const sig = [c.documents, c.chunks, c.entities, c.relations, q.queued, q.running].join("/");
      if (sig === lastSig) return;
      const first = lastSig === "";
      lastSig = sig;
      if (first) return;                    /* the first read is a baseline, not a change */

      if (tab === "graph") drawGraph(true);
      if (tab === "docs") loadDocs();
      if (tab === "health") loadHealth();
    } catch {
      live.classList.remove("on");
      live.querySelector("span").textContent = "offline";
    }
  }

  /* Slower while indexing is idle. A desktop sitting untouched should not
     generate a request every two seconds forever. */
  function schedule() {
    clearTimeout(pollTimer);
    const busy = /indexing/.test(live.textContent);
    pollTimer = setTimeout(async () => { await poll(); schedule(); }, busy ? 2500 : 8000);
  }
  poll().then(schedule);

  loadHealth().catch(() => {});

  return function unmount() {
    clearTimeout(pollTimer);
    if (G) { try { G._destructor?.(); } catch { /* gone */ } G = null; }
  };
}
