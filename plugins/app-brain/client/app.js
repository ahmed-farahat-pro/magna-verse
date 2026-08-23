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
    /* The 2D renderer, which is now the default view. A separate bundle from
       the 3D one — loading only the 3D library left window.ForceGraph
       undefined and the flat view drew nothing at all, silently. */
    await script("force-graph.min.js");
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
[data-mv-app="brain"] .bn-opts{flex:none;display:flex;gap:7px;align-items:center;flex-wrap:wrap;
  padding:0 14px 11px;border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="brain"] .bn-opts select,[data-mv-app="brain"] .bn-opts .scope{
  font:inherit;font-size:11.5px;padding:5px 9px;border-radius:8px;
  background:var(--glass-1,rgba(255,255,255,.04));color:var(--tx-2,#b3c0c6);
  border:1px solid var(--glass-line-2,rgba(255,255,255,.14))}
[data-mv-app="brain"] .bn-opts .scope{flex:1;min-width:190px;
  font-family:var(--mono,ui-monospace,monospace);font-size:11px}
[data-mv-app="brain"] .bn-opts .scope:focus,[data-mv-app="brain"] .bn-opts select:focus{
  outline:0;border-color:var(--accent,#3fd3b6)}
[data-mv-app="brain"] .bn-opts .tog{font:inherit;font-size:11.5px;padding:5px 11px;border-radius:8px;
  background:transparent;color:var(--tx-3,#87959c);
  border:1px solid var(--glass-line-2,rgba(255,255,255,.14))}
[data-mv-app="brain"] .bn-opts .tog[aria-pressed="true"]{color:var(--accent,#3fd3b6);
  border-color:var(--accent,#3fd3b6);background:rgba(63,211,182,.10)}
/* The similarity of the top hit is the only honest relevance number here — the
   fused score is 1/(60+rank) and says nothing about quality. */
[data-mv-app="brain"] .bn-hit .sim{font-variant-numeric:tabular-nums;color:var(--tx-3,#87959c)}
[data-mv-app="brain"] .bn-hit .sim.low{color:var(--warn,#e8b339)}
[data-mv-app="brain"] .bn-hit .stat{border:1px solid var(--warn,#e8b339);color:var(--warn,#e8b339);
  border-radius:99px;padding:0 7px;font-size:9.5px;letter-spacing:.06em}
[data-mv-app="brain"] .bn-hit.stale{border-color:rgba(232,179,57,.42)}
[data-mv-app="brain"] .bn-co{margin-bottom:16px}
[data-mv-app="brain"] .bn-co .path{display:flex;gap:9px;align-items:baseline;margin-bottom:9px;
  flex-wrap:wrap}
[data-mv-app="brain"] .bn-co .path .k{font-family:var(--mono,ui-monospace,monospace);font-size:10px;
  letter-spacing:.09em;text-transform:uppercase;color:var(--tx-3,#87959c)}
[data-mv-app="brain"] .bn-co code{font-family:var(--mono,ui-monospace,monospace);font-size:11.5px;
  background:var(--glass-1,rgba(255,255,255,.05));border:1px solid var(--glass-line,rgba(255,255,255,.11));
  border-radius:7px;padding:3px 8px;word-break:break-all}
[data-mv-app="brain"] .hint{font-size:12px;line-height:1.6;color:var(--tx-3,#87959c);max-width:62ch;margin:0}
[data-mv-app="brain"] .bn-weak{border:1px solid var(--warn,#e8b339);
  background:rgba(232,179,57,.10);color:var(--warn,#e8b339);border-radius:9px;
  padding:10px 13px;margin-bottom:11px;font-size:12px;line-height:1.55}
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
[data-mv-app="brain"] .bn-gbar select{font:inherit;font-size:11px;padding:3px 7px;
  border-radius:7px;background:var(--glass-1,rgba(255,255,255,.05));color:var(--tx-2,#b3c0c6);
  border:1px solid var(--glass-line-2,rgba(255,255,255,.14))}
[data-mv-app="brain"] .bn-gbar select:focus{outline:0;border-color:var(--accent,#3fd3b6)}
[data-mv-app="brain"] .bn-gbar button:disabled{opacity:.4}
[data-mv-app="brain"] .bn-gbar .tag{font-family:var(--mono,ui-monospace,monospace);font-size:10.5px;
  color:var(--tx-4,#5f6e75)}
[data-mv-app="brain"] .bn-legend{display:flex;gap:9px;flex-wrap:wrap;font-size:10px;
  font-family:var(--mono,ui-monospace,monospace);color:var(--tx-3,#87959c)}
[data-mv-app="brain"] .bn-legend i{display:inline-block;width:8px;height:8px;border-radius:99px;
  margin-right:4px}
[data-mv-app="brain"] .bn-gask{flex:none;display:flex;gap:7px;align-items:center;
  padding:9px 14px;border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="brain"] .bn-gask input{flex:1;font:inherit;font-size:12.5px;padding:7px 11px;
  border-radius:8px;background:var(--glass-1,rgba(255,255,255,.04));color:var(--tx,#fff);
  border:1px solid var(--glass-line-2,rgba(255,255,255,.14))}
[data-mv-app="brain"] .bn-gask input:focus{outline:0;border-color:var(--accent,#3fd3b6)}

/* The answer rail. Sits over the stage on the left; the node panel is on the
   right, so the two never fight for the same corner. */
[data-mv-app="brain"] .bn-rail{position:absolute;left:12px;top:12px;bottom:12px;width:290px;
  z-index:5;overflow-y:auto;background:var(--glass-2,rgba(20,26,29,.95));
  border:1px solid var(--glass-line-2,rgba(255,255,255,.14));border-radius:10px;padding:11px}
[data-mv-app="brain"] .bn-rail[hidden]{display:none}
[data-mv-app="brain"] .rl-h{font-size:11.5px;color:var(--tx-3,#87959c);margin-bottom:9px;
  padding-right:20px;position:relative;line-height:1.5}
[data-mv-app="brain"] .rl-h b{color:var(--accent,#3fd3b6)}
[data-mv-app="brain"] .rl-x{position:absolute;right:-4px;top:-4px;border:0;background:transparent;
  color:var(--tx-3,#87959c);font-size:16px;line-height:1;padding:2px 5px}
[data-mv-app="brain"] .rl-x:hover{color:var(--tx,#fff)}
[data-mv-app="brain"] .rl-weak{border:1px solid var(--warn,#e8b339);background:rgba(232,179,57,.10);
  color:var(--warn,#e8b339);border-radius:8px;padding:8px 10px;font-size:11px;margin-bottom:9px;
  line-height:1.5}
[data-mv-app="brain"] .rl-doc{border:1px solid var(--glass-line,rgba(255,255,255,.11));
  border-radius:9px;padding:9px 10px;margin-bottom:8px;background:var(--glass-1,rgba(255,255,255,.03))}
[data-mv-app="brain"] .rl-doc.stale{border-color:rgba(232,179,57,.45)}
[data-mv-app="brain"] .rl-doc .ttl{font-size:12px;font-weight:650;color:var(--tx-2,#b3c0c6);
  margin-bottom:6px;word-break:break-word}
[data-mv-app="brain"] .rl-doc .pg{border-top:1px solid var(--glass-line,rgba(255,255,255,.08));
  padding-top:6px;margin-top:6px}
[data-mv-app="brain"] .rl-doc .pg:first-of-type{border-top:0;padding-top:0;margin-top:0}
[data-mv-app="brain"] .rl-doc .hd{display:flex;justify-content:space-between;gap:7px;
  font-family:var(--mono,ui-monospace,monospace);font-size:9.5px;color:var(--tx-4,#5f6e75);
  margin-bottom:4px}
[data-mv-app="brain"] .rl-doc .sim{font-variant-numeric:tabular-nums;flex:none}
[data-mv-app="brain"] .rl-doc .sim.low{color:var(--warn,#e8b339)}
[data-mv-app="brain"] .rl-doc .tx{font-size:11.5px;line-height:1.55;color:var(--tx-3,#87959c);
  white-space:pre-wrap;word-break:break-word}
[data-mv-app="brain"] .rl-doc .tx[dir="rtl"]{text-align:right}
[data-mv-app="brain"] .rl-ents{margin-top:10px;display:flex;flex-wrap:wrap;gap:4px}
[data-mv-app="brain"] .rl-ents .k{width:100%;font-family:var(--mono,ui-monospace,monospace);
  font-size:9.5px;text-transform:uppercase;letter-spacing:.08em;color:var(--tx-4,#5f6e75);
  margin-bottom:3px}
[data-mv-app="brain"] .ent{border:1px solid var(--glass-line-2,rgba(255,255,255,.14));
  border-radius:99px;background:transparent;color:var(--tx-3,#87959c);font:inherit;font-size:10.5px;
  padding:2px 9px}
[data-mv-app="brain"] .ent:hover{color:var(--accent,#3fd3b6);border-color:var(--accent,#3fd3b6)}
[data-mv-app="brain"] .bn-src{display:flex;justify-content:space-between;gap:7px;font-size:11px;
  padding:4px 0;border-bottom:1px solid var(--glass-line,rgba(255,255,255,.07));line-height:1.45}
[data-mv-app="brain"] .bn-src:last-child{border-bottom:0}
[data-mv-app="brain"] .bn-src .n{color:var(--tx-4,#5f6e75);flex:none;
  font-family:var(--mono,ui-monospace,monospace);font-size:9.5px}
[data-mv-app="brain"] .bn-src.stale{color:var(--warn,#e8b339)}
[data-mv-app="brain"] .bn-sel .stat{border:1px solid var(--warn,#e8b339);color:var(--warn,#e8b339);
  border-radius:99px;padding:0 5px;font-size:8.5px}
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
[data-mv-app="brain"] .bn-reix{border:1px solid var(--glass-line-2,rgba(255,255,255,.14));
  border-radius:7px;background:transparent;color:var(--tx-3,#87959c);font:inherit;font-size:11px;
  padding:3px 9px;white-space:nowrap}
[data-mv-app="brain"] .bn-reix:hover:not(:disabled){color:var(--tx,#fff);
  border-color:var(--accent,#3fd3b6)}
[data-mv-app="brain"] .bn-reix:disabled{opacity:.5}
[data-mv-app="brain"] .ok{color:var(--ok,#4ade80)}
[data-mv-app="brain"] .bad{color:var(--fail,#ef8080)}
[data-mv-app="brain"] .warn{color:var(--warn,#e8b339)}
[data-mv-app="brain"] .bn-kv{display:grid;grid-template-columns:170px 1fr;gap:6px 14px;
  font-size:12.5px;margin-bottom:16px}
[data-mv-app="brain"] .bn-kv .k{color:var(--tx-3,#87959c);font-family:var(--mono,ui-monospace,monospace);
  font-size:11px}

[data-mv-app="brain"] .bn-add{flex:none;display:flex;gap:8px;align-items:center;flex-wrap:wrap;
  padding:11px 14px;border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="brain"] .bn-add input{flex:1;min-width:220px;font:inherit;font-size:12.5px;
  padding:8px 11px;border-radius:8px;background:var(--glass-1,rgba(255,255,255,.04));
  color:var(--tx,#fff);border:1px solid var(--glass-line-2,rgba(255,255,255,.14));
  font-family:var(--mono,ui-monospace,monospace)}
[data-mv-app="brain"] .bn-add input:focus{outline:0;border-color:var(--accent,#3fd3b6)}
[data-mv-app="brain"] .bn-add .hint{font-size:10.5px;color:var(--tx-4,#5f6e75);
  width:100%;line-height:1.5}
[data-mv-app="brain"] .bn-q{flex:none;display:none;align-items:center;gap:10px;padding:9px 14px;
  background:var(--glass-1,rgba(255,255,255,.04));
  border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11));font-size:11.5px;
  font-family:var(--mono,ui-monospace,monospace);color:var(--tx-2,#b3c0c6)}
[data-mv-app="brain"] .bn-q.on{display:flex}
[data-mv-app="brain"] .bn-q .bar{flex:1;height:5px;border-radius:99px;overflow:hidden;
  background:var(--glass-2,rgba(255,255,255,.07))}
[data-mv-app="brain"] .bn-q .bar i{display:block;height:100%;background:var(--accent,#3fd3b6);
  transition:width .5s ease}
`;

/* Colour themes for the graph.
   Each names its own kind palette plus a background and link colour, because a
   palette that reads well on near-black is muddy on paper and vice versa. The
   kinds keep their MEANING across all of them — a person is always the warm
   one — so switching theme never re-teaches the legend. */
const THEMES = {
  night:  { name: "Night", bg: "rgba(0,0,0,0)", link: "rgba(255,255,255,.24)",
            hi: "rgba(63,211,182,.85)", dim: "rgba(150,160,170,.16)", text: "#e8eef0",
            kinds: { person:"#ef8080", org:"#4ade80", project:"#3fd3b6", document:"#8f8ff0",
                     decision:"#e8b339", standard:"#e8d84a", system:"#67b7f0", event:"#f078c8" } },
  paper:  { name: "Paper", bg: "#fbfaf7", link: "rgba(20,30,28,.22)",
            hi: "rgba(10,111,96,.9)", dim: "rgba(20,30,28,.10)", text: "#1c1a15",
            kinds: { person:"#b3372a", org:"#2f7a3e", project:"#0a6f60", document:"#4a4ab8",
                     decision:"#a06c07", standard:"#8a7a05", system:"#2b5c8a", event:"#a3357f" } },
  blueprint:{ name:"Blueprint", bg:"#0a1a2e", link:"rgba(140,190,240,.28)",
            hi:"rgba(255,220,120,.9)", dim:"rgba(140,190,240,.12)", text:"#cfe4f7",
            kinds: { person:"#ffd166", org:"#8ecae6", project:"#a8dadc", document:"#bde0fe",
                     decision:"#ffb703", standard:"#e9c46a", system:"#90e0ef", event:"#cdb4db" } },
  mono:   { name: "Mono", bg: "rgba(0,0,0,0)", link: "rgba(255,255,255,.2)",
            hi: "#ffffff", dim: "rgba(255,255,255,.10)", text: "#e8eef0",
            kinds: { person:"#f2f2f2", org:"#cfcfcf", project:"#ababab", document:"#8f8f8f",
                     decision:"#f2f2f2", standard:"#cfcfcf", system:"#ababab", event:"#8f8f8f" } },
};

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
  mk("ask", "Ask", true); mk("company", "Company"); mk("graph", "Graph");
  mk("docs", "Documents"); mk("health", "Health");
  tabs.appendChild(el("span", "sp"));
  const live = el("div", "bn-live");
  live.innerHTML = '<i></i><span>connecting</span>';
  tabs.appendChild(live);
  root.appendChild(tabs);

  const panes = {};
  for (const id of ["ask", "company", "graph", "docs", "health"]) {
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
      if (tab === "company") loadCompany();
    if (tab === "health") loadHealth();
  });

  /* ---- Ask -------------------------------------------------------------- */
  const askBar = el("div", "bn-ask");
  const askIn = document.createElement("input");
  askIn.placeholder = "Ask about your documents — in Arabic or English";
  askIn.setAttribute("aria-label", "Question");
  const askBtn = el("button", "primary", "Ask");
  askBar.append(askIn, askBtn);

  /* Controls for the three things the service has always supported and the
     window could not reach. `where` matters most: two revisions of one
     specification are near-identical in wording, and scoping to current is the
     only thing that reliably keeps the superseded one out of an answer. */
  const askOpts = el("div", "bn-opts");
  const collSel = document.createElement("select");
  collSel.setAttribute("aria-label", "Collection");
  const scopeIn = document.createElement("input");
  scopeIn.className = "scope";
  scopeIn.placeholder = "scope — status:current, doc_type:contract";
  scopeIn.setAttribute("aria-label", "Metadata filter");
  const rrBtn = el("button", "tog", "Rerank");
  rrBtn.type = "button";
  rrBtn.setAttribute("aria-pressed", "false");
  rrBtn.title = "Re-order results with a model judging each passage against the " +
                "question. Slow — several seconds per query — and measured on the " +
                "golden set it does not currently improve the ranking.";
  askOpts.append(collSel, scopeIn, rrBtn);
  rrBtn.addEventListener("click", () => {
    rrBtn.setAttribute("aria-pressed",
      rrBtn.getAttribute("aria-pressed") === "true" ? "false" : "true");
  });

  const askBody = el("div", "bn-body");
  panes.ask.append(askBar, askOpts, askBody);

  /* `a:b, c:d` → {a:"b", c:"d"}. Deliberately not JSON: nobody types braces
     and quotes into a search bar, and a filter people will not use is a filter
     that does not exist. */
  function parseScope(text) {
    const out = {};
    String(text || "").split(",").forEach((pair) => {
      const i = pair.indexOf(":");
      if (i < 1) return;
      const k = pair.slice(0, i).trim(), v = pair.slice(i + 1).trim();
      if (k && v) out[k] = v;
    });
    return Object.keys(out).length ? out : null;
  }

  async function loadCollections() {
    try {
      const r = await host.invoke("collections", {});
      const list = r.collections || [];
      collSel.innerHTML = list.map((c) =>
        '<option value="' + esc(c.name) + '">' + esc(c.name) + "</option>").join("");
      /* Default to the one the desktop actually writes into, not whichever
         sorts first — `eval` sorts before `workspace` and searching it by
         accident would look like the index had lost everything. */
      if (list.some((c) => c.name === "workspace")) collSel.value = "workspace";
    } catch {
      collSel.innerHTML = '<option value="">workspace</option>';
    }
  }
  loadCollections();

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
      const r = await host.invoke("ask", {
        q, hops: 2,
        collection: collSel.value || null,
        where: parseScope(scopeIn.value),
        rerank: rrBtn.getAttribute("aria-pressed") === "true",
      });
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
    /* Shown above the results, not instead of them. The signal is advisory —
       it catches roughly two thirds of unanswerable questions and warns falsely
       on a real answer about one time in twenty — so hiding results behind it
       would suppress correct answers to prevent wrong ones. */
    const ans = r.answerable || {};
    const banner = ans.weak
      ? '<div class="bn-weak">Nothing here stands out from the rest — this corpus may '
        + 'not answer that. The passages below are the closest matches, which is not '
        + 'the same as being right.</div>'
      : "";

    askBody.innerHTML = banner + hits.map((h) => {
      const rtl = h.lang === "ar";
      const st = (h.meta || {}).status;
      const stale = st && st !== "current";
      /* Shown, and shown as a number, because it is the only signal here that
         says how good a match is. Below 0.46 it is inside the range measured
         for questions the corpus cannot answer at all, so it is marked rather
         than left to look like every other result. */
      const sim = typeof h.similarity === "number" ? h.similarity : null;
      const bits = [
        "<b>" + esc(h.title || (h.source || "").split("/").pop()) + "</b>",
        stale ? '<span class="stat">' + esc(String(st).toUpperCase()) + "</span>" : null,
        h.heading ? esc(h.heading) : null,
        h.page != null ? "p." + h.page : null,
        esc(h.lang),
        sim != null
          ? '<span class="sim' + (sim < 0.46 ? " low" : "") + '" title="Cosine similarity to '
            + 'your question. Below 0.46 is inside the range measured for questions this '
            + 'corpus cannot answer.">' + sim.toFixed(3) + "</span>"
          : null,
        '<span class="why">' + esc((h.why || []).join(" + ")) + "</span>",
      ].filter(Boolean);
      return '<div class="bn-hit' + (stale ? " stale" : "") + '"><div class="cite">'
             + bits.join("<span>·</span>") + "</div>" +
             '<div class="txt"' + (rtl ? ' dir="rtl"' : "") + ">" + esc(h.text) + "</div></div>";
    }).join("");

    if (r.graph && r.graph.nodes && r.graph.nodes.length) {
      askBody.insertAdjacentHTML("beforeend",
        '<div class="bn-empty">These passages mention <b>' + r.graph.nodes.length +
        "</b> entities connected by <b>" + (r.graph.edges || []).length +
        "</b> relations — open the <b>Graph</b> tab to see them.</div>");
    }
  }

  /* ---- Company Knowledge ------------------------------------------------
     A folder, not a tag. Drop a file in and it is company knowledge; take it
     out and it is not. That is a rule a person can hold in their head, which
     matters more than any tagging scheme here — the people who will maintain
     this corpus are not going to run a command. */
  const coBody = el("div", "bn-body");
  panes.company.append(coBody);

  async function loadCompany() {
    coBody.innerHTML = '<div class="bn-empty">Reading…</div>';
    let c;
    try {
      c = await host.invoke("company", {});
    } catch (e) {
      coBody.innerHTML = '<div class="bn-err">' + esc(e.message) + "</div>";
      return;
    }
    const pending = Math.max(0, (c.filesOnDisk || 0) - (c.indexed || 0) - (c.failed || 0));
    coBody.innerHTML =
      '<div class="bn-co">' +
        '<div class="path"><span class="k">Folder</span>' +
        '<code>' + esc(c.folder) + "</code></div>" +
        '<p class="hint">Anything in this folder is what the <b>Company Knowledge</b> ' +
        'switch in Chat searches. Put the documents the company stands behind here — ' +
        'contracts, specifications, approved procedures — and keep drafts out, because ' +
        'everything here is treated as authoritative.</p>' +
      "</div>" +
      '<div class="bn-kv">' +
        kv("Files in the folder", c.filesOnDisk) +
        kv("Indexed", c.indexed, c.indexed ? "ok" : "warn") +
        (c.failed ? kv("Failed", c.failed, "bad", "Open Documents to see why") : "") +
        (pending ? kv("Waiting to index", pending, "warn",
                      "Picked up within a minute") : "") +
        kv("Passages", c.chunks) +
      "</div>" +
      (c.unsupported && c.unsupported.length
        ? '<div class="bn-empty"><b>Not indexed — unsupported format:</b> ' +
          c.unsupported.map(esc).join(", ") +
          ". Convert these to PDF, Office or text if they matter.</div>"
        : "") +
      (!c.filesOnDisk
        ? '<div class="bn-empty">The folder is empty. Drop files into it — from ' +
          'Finder, a share, anywhere — and they are indexed within about a minute. ' +
          'A README in the folder explains how to mark a document superseded.</div>'
        : "") +
      '<div class="bn-add" style="border:0;padding-left:0">' +
        '<button class="primary" data-cosync>Sync now</button>' +
        '<span class="hint">Walks the folder immediately instead of waiting for ' +
        'the timer. Unchanged files cost nothing.</span>' +
      "</div>";

    function kv(k, v, cls, note) {
      return '<span class="k">' + k + "</span><span" + (cls ? ' class="' + cls + '"' : "") +
        ">" + esc(v) + (note ? '<br><span class="warn" style="font-size:11px">' +
        esc(note) + "</span>" : "") + "</span>";
    }
  }

  coBody.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-cosync]");
    if (!b) return;
    b.disabled = true; b.textContent = "Scanning…";
    try {
      const r = await host.invoke("company", { sync: true });
      await loadCompany();
      if (r.queued) lastSig = "";     /* something is indexing — poll faster */
    } catch (err) {
      coBody.insertAdjacentHTML("afterbegin", '<div class="bn-err">' + esc(err.message) + "</div>");
      b.disabled = false; b.textContent = "Sync now";
    }
  });

  /* ---- Graph ------------------------------------------------------------ */
  const gbar = el("div", "bn-gbar");
  const bRefresh = el("button", null, "Refresh");
  /* Rotation is OFF by default now.
     It looked alive in a screenshot and was miserable to use: every time you
     went to click a node it had moved. Motion should be something you turn on
     to admire the shape, not something you fight while reading. */
  const bSpin = el("button", null, "Rotate");
  const bFit = el("button", null, "Fit");
  const bLabels = el("button", "on", "Labels");

  const viewSel = document.createElement("select");
  viewSel.setAttribute("aria-label", "Graph view");
  viewSel.innerHTML = '<option value="2d">2D · flat</option>' +
                      '<option value="3d">3D · orbit</option>';
  /* 2D is the default. Labels are legible without hovering, clicking hits what
     you aimed at, and on a graph this size the third dimension mostly buys
     nodes hiding behind other nodes. */
  viewSel.value = "2d";

  const themeSel = document.createElement("select");
  themeSel.setAttribute("aria-label", "Colour theme");
  themeSel.innerHTML = Object.keys(THEMES)
    .map((k) => '<option value="' + k + '">' + THEMES[k].name + "</option>").join("");

  const legend = el("div", "bn-legend");
  const gtag = el("span", "tag", "");
  function paintLegend() {
    const c = THEMES[themeSel.value].kinds;
    legend.innerHTML = Object.entries(c)
      .map(([k, v]) => '<span><i style="background:' + v + '"></i>' + k + "</span>").join("");
  }
  paintLegend();
  gbar.append(bRefresh, viewSel, themeSel, bFit, bLabels, bSpin, legend,
              el("span", "sp"), gtag);
  /* The stage and the detail panel are SIBLINGS inside a positioned wrapper,
     not parent and child. 3D Force-Graph takes ownership of the element it is
     given and clears it on mount, so an overlay parked inside the stage is
     silently removed the first time the graph draws — which is exactly what
     happened, and it looked like the panel had never been created. */
  const gwrap = el("div", "bn-gwrap");
  const gstage = el("div", "bn-graph");
  const sel = el("div", "bn-sel");
  sel.hidden = true;

  /* Ask a question and watch which part of the graph answered it.
     The Graph tab could draw the whole index and say nothing about WHY any of
     it mattered. Asking here joins the two halves: the passages that answer,
     the entities they assert, and the documents those came out of. */
  const gask = el("div", "bn-gask");
  const gaskIn = document.createElement("input");
  gaskIn.placeholder = "Ask, and see which part of the graph answers it";
  gaskIn.setAttribute("aria-label", "Question");
  const gaskBtn = el("button", "primary", "Ask");
  const gaskClear = el("button", null, "Show all");
  gaskClear.hidden = true;
  gask.append(gaskIn, gaskBtn, gaskClear);

  /* The answer rail. A sibling of the stage, never a child — 3D Force-Graph
     clears the element it is given, which already ate one overlay. */
  const rail = el("div", "bn-rail");
  rail.hidden = true;

  gwrap.append(gstage, sel, rail);
  panes.graph.append(gbar, gask, gwrap);

  let G = null, spin = false, graphData = { nodes: [], links: [] };
  let answer = null;          /* {hits, nodeIds:Set, docs:Map} while a question is open */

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
      const T = THEMES[themeSel.value] || THEMES.night;
      const is2d = viewSel.value === "2d";

      /* Two renderers from the same vendored bundle. ForceGraph (2D) draws to a
         plain canvas, which is what lets labels be painted directly beside each
         node — in 3D a label is a sprite that has to face the camera, so on a
         graph this size they overlap into noise and the dots end up anonymous.
         That is the actual complaint about the old view. */
      const Ctor = is2d
        ? (window.ForceGraph || window["force-graph"])
        : (window.ForceGraph3D || window["3d-force-graph"]);
      if (!Ctor) throw new Error(
        (is2d ? "the 2D" : "the 3D") + " renderer did not load from /desktop/vendor/graph");

      G = Ctor()(gstage)
        .backgroundColor(T.bg)
        .graphData(graphData)
        .nodeId("id")
        .nodeLabel((n) => n.label + " · " + n.kind)
        /* While a question is open, everything that did NOT answer it fades.
           Hiding it instead would be a lie of omission — the rest of the graph
           still exists, and a reader should see that the answer is a small part
           of a larger picture rather than the whole of it. */
        .nodeColor((n) => (answer && !answer.nodeIds.has(n.id))
          ? T.dim
          : (T.kinds[n.kind] || T.kinds.document))
        .nodeVal((n) => {
          const base = Math.max(1, Math.min(12, n.mentions || 1));
          return answer && answer.nodeIds.has(n.id) ? base * 2.2 : base;
        })
        .linkColor((l) => {
          if (!answer) return T.link;
          const a = l.source.id || l.source, b = l.target.id || l.target;
          return (answer.nodeIds.has(a) && answer.nodeIds.has(b)) ? T.hi : T.dim;
        })
        /* Confidence, drawn. An extracted relation is a claim with a
           probability, and a graph whose edges all look alike is asserting
           certainty it does not have. */
        .linkWidth((l) => 0.3 + (l.conf || 0.5) * 2)
        .linkDirectionalParticles((l) => (l.conf > 0.85 ? 2 : 0))
        .linkDirectionalParticleWidth(1.4)
        .onEngineStop(() => { if (!G.__fit) { G.__fit = true; G.zoomToFit(700, 50); } })
        .onNodeClick((n) => {
          sel.hidden = false;
          const links = graphData.links.filter((l) =>
            (l.source.id || l.source) === n.id || (l.target.id || l.target) === n.id);
          /* The documents this entity was actually extracted from. Without
             them the graph is a picture of names with no way back to the
             paper, and a graph you cannot check is decoration. */
          const docs = (answer && answer.docs.get(n.id)) || n.docs || [];
          sel.innerHTML =
            '<div class="k">' + esc(n.kind) + "</div><h4>" + esc(n.label) + "</h4>" +
            (n.note ? "<p>" + esc(n.note) + "</p>" : "") +
            "<p>seen " + (n.mentions || 1) + " time(s) · " + links.length + " relation(s)</p>" +
            (links.length
              ? "<p>" + links.slice(0, 6).map((l) => esc(l.rel)).join(", ") + "</p>"
              : "") +
            (docs.length
              ? '<div class="k" style="margin-top:9px">from these files</div>' +
                docs.slice(0, 6).map((d) => {
                  const stale = d.meta && d.meta.status && d.meta.status !== "current";
                  return '<div class="bn-src' + (stale ? " stale" : "") + '">' +
                    esc(d.title || (d.source || "").split("/").pop()) +
                    (stale ? ' <span class="stat">' + esc(String(d.meta.status).toUpperCase()) + "</span>" : "") +
                    '<span class="n">' + d.asserts + " mention" + (d.asserts === 1 ? "" : "s") + "</span></div>";
                }).join("")
              : '<div class="k" style="margin-top:9px">no source recorded</div>');
        });
      /* Methods the two renderers do NOT share.
         `linkOpacity` is 3D-only, and chaining it on the 2D graph threw
         "is not a function" — which surfaced as "Could not draw" while a
         perfectly good canvas sat behind the error panel. Feature-detect
         rather than assume the APIs match, because they nearly do. */
      if (typeof G.linkOpacity === "function") G.linkOpacity(0.42);

      if (is2d) {
        /* Paint the label with the node. Only above a zoom threshold, or a
           dense graph becomes a wall of overlapping text — which is worse than
           no labels, because it looks like the tool is broken. */
        G.nodeCanvasObjectMode(() => "after")
         .nodeCanvasObject((n, ctx, scale) => {
           const lit = !answer || answer.nodeIds.has(n.id);
           if (!lit || scale < 1.1) return;
           const label = String(n.label || "");
           ctx.font = `${Math.max(3.5, 11 / scale)}px ui-sans-serif, system-ui, sans-serif`;
           ctx.textAlign = "center";
           ctx.textBaseline = "top";
           ctx.fillStyle = T.text;
           const r = Math.sqrt(Math.max(1, Math.min(12, n.mentions || 1))) * 1.4;
           ctx.fillText(label.length > 26 ? label.slice(0, 25) + "…" : label,
                        n.x, n.y + r + 2 / scale);
         })
         .nodeRelSize(4)
         .linkDirectionalParticles(0);
      } else {
        /* Orbit, only if asked. Off by default — see the Rotate button. */
        (function tick() {
          if (G && spin && G.scene) { G.scene().rotation.y += 0.0016; }
          requestAnimationFrame(tick);
        })();
      }
      gtag.textContent = graphData.nodes.length + " entities · " + graphData.links.length + " relations";
    } catch (e) {
      gtag.textContent = "";
      sel.hidden = false;
      sel.innerHTML = '<div class="k">error</div><h4>Could not draw</h4>' + esc(e.message);
    }
  }
  /* ---- asking, inside the graph -----------------------------------------
     One query gives us both halves: the passages that answer, and the
     entities those passages assert. Joining them is the whole feature — you
     can start from an answer and find the file, or start from a node in the
     graph and find the answer that used it. */
  async function askGraph() {
    const q = gaskIn.value.trim();
    if (!q) return;
    gaskBtn.disabled = true;
    const was = gaskBtn.textContent;
    gaskBtn.textContent = "Asking…";
    try {
      if (!G) await drawGraph();
      const r = await host.invoke("ask", { q, hops: 2, graph: true });
      const g = r.graph || { nodes: [], edges: [] };

      answer = {
        q,
        hits: r.hits || [],
        weak: !!(r.answerable && r.answerable.weak),
        nodeIds: new Set((g.nodes || []).map((n) => n.id)),
        docs: new Map((g.nodes || []).map((n) => [n.id, n.docs || []])),
        nodes: g.nodes || [],
      };
      paintRail();
      gaskClear.hidden = false;
      /* Re-run the accessors so the fade and the highlight take effect. */
      if (G) G.nodeColor(G.nodeColor()).nodeVal(G.nodeVal()).linkColor(G.linkColor());
      gtag.textContent = answer.nodeIds.size + " of " + graphData.nodes.length +
        " entities answered this";
    } catch (e) {
      rail.hidden = false;
      rail.innerHTML = '<div class="bn-err">' + esc(e.message) + "</div>";
    } finally {
      gaskBtn.disabled = false;
      gaskBtn.textContent = was;
    }
  }

  function paintRail() {
    if (!answer) { rail.hidden = true; return; }
    rail.hidden = false;

    /* Group the passages by file. The question people ask of an answer is
       "which document is this from", not "which chunk". */
    const byDoc = new Map();
    for (const h of answer.hits) {
      const key = h.documentId;
      if (!byDoc.has(key)) {
        byDoc.set(key, {
          title: h.title || (h.source || "").split("/").pop(),
          meta: h.meta || {}, passages: [],
        });
      }
      byDoc.get(key).passages.push(h);
    }

    rail.innerHTML =
      '<div class="rl-h">' +
        "<b>" + byDoc.size + (byDoc.size === 1 ? " file" : " files") + "</b> answered · " +
        "<b>" + answer.nodeIds.size + "</b> entities lit up" +
        '<button class="rl-x" data-railclose aria-label="Close">×</button>' +
      "</div>" +
      (answer.weak
        ? '<div class="rl-weak">Nothing stood out from the rest — these may not ' +
          "answer the question.</div>"
        : "") +
      [...byDoc.entries()].map(([id, d]) => {
        const stale = d.meta && d.meta.status && d.meta.status !== "current";
        return '<div class="rl-doc' + (stale ? " stale" : "") + '" data-doc="' + esc(id) + '">' +
          '<div class="ttl">' + esc(d.title) +
          (stale ? ' <span class="stat">' + esc(String(d.meta.status).toUpperCase()) + "</span>" : "") +
          "</div>" +
          d.passages.map((h) =>
            '<div class="pg">' +
              '<div class="hd">' + esc(h.heading || "—") +
                '<span class="sim' + (h.similarity != null && h.similarity < 0.46 ? " low" : "") +
                '">' + (h.similarity != null ? h.similarity.toFixed(3) : "") + "</span></div>" +
              '<div class="tx"' + (h.lang === "ar" ? ' dir="rtl"' : "") + ">" +
              esc(h.text.slice(0, 260)) + (h.text.length > 260 ? "…" : "") + "</div>" +
            "</div>").join("") +
        "</div>";
      }).join("") +
      (answer.nodes.length
        ? '<div class="rl-ents"><div class="k">entities in this answer — click to inspect</div>' +
          answer.nodes.slice(0, 24).map((n) =>
            '<button class="ent" data-ent="' + esc(n.id) + '">' + esc(n.label) + "</button>").join("") +
          "</div>"
        : "");
  }

  function clearAnswer() {
    answer = null;
    rail.hidden = true;
    gaskClear.hidden = true;
    gaskIn.value = "";
    if (G) G.nodeColor(G.nodeColor()).nodeVal(G.nodeVal()).linkColor(G.linkColor());
    gtag.textContent = graphData.nodes.length + " entities · " + graphData.links.length + " relations";
  }

  gaskBtn.addEventListener("click", askGraph);
  gaskIn.addEventListener("keydown", (e) => { if (e.key === "Enter") askGraph(); });
  gaskClear.addEventListener("click", clearAnswer);

  rail.addEventListener("click", (e) => {
    if (e.target.closest("[data-railclose]")) { clearAnswer(); return; }
    /* Click an entity in the answer and the camera flies to it in the graph —
       the other direction of the same link. */
    const b = e.target.closest("[data-ent]");
    if (!b || !G) return;
    const id = b.getAttribute("data-ent");
    const n = graphData.nodes.find((x) => x.id === id);
    if (!n || n.x == null) return;
    const d = 90, r = 1 + d / Math.hypot(n.x, n.y, n.z || 1);
    G.cameraPosition({ x: n.x * r, y: n.y * r, z: (n.z || 1) * r }, n, 900);
    G.onNodeClick()(n);
  });

  bRefresh.addEventListener("click", () => { if (G) { G._destructor?.(); G = null; } gstage.querySelectorAll("canvas").forEach((c) => c.remove()); drawGraph(true); });
  /* Rotate only means anything in 3D, so it disables itself in 2D rather than
     sitting there doing nothing when pressed. */
  function syncControls() {
    const is2d = viewSel.value === "2d";
    bSpin.disabled = is2d;
    bSpin.title = is2d ? "Rotation applies to the 3D view" : "Orbit the graph slowly";
    bLabels.disabled = !is2d;
    bLabels.title = is2d ? "Show a name beside each node"
                         : "Labels are drawn on hover in the 3D view";
  }
  syncControls();

  function redraw() {
    if (G) { try { G._destructor?.(); } catch { /* gone */ } G = null; }
    gstage.querySelectorAll("canvas").forEach((c) => c.remove());
    syncControls();
    paintLegend();
    drawGraph(true);
  }
  viewSel.addEventListener("change", redraw);
  themeSel.addEventListener("change", redraw);

  let showLabels = true;
  bLabels.addEventListener("click", function () {
    showLabels = !showLabels;
    this.classList.toggle("on", showLabels);
    if (G && G.nodeCanvasObjectMode) {
      G.nodeCanvasObjectMode(() => (showLabels ? "after" : "replace"));
      G.nodeCanvasObject(showLabels ? G.nodeCanvasObject() : () => {});
      redraw();
    }
  });

  bSpin.addEventListener("click", function () {
    spin = !spin;
    this.classList.toggle("on", spin);
  });
  bFit.addEventListener("click", () => G && G.zoomToFit(600, 50));

  /* ---- Documents -------------------------------------------------------- */
  /* Without this there is no way for a person to put anything IN. Ingest was
     reachable only from the agent or curl, which makes the whole app a viewer
     of something someone else filled. */
  const addBar = el("div", "bn-add");
  const addIn = document.createElement("input");
  addIn.placeholder = "/absolute/path/to/a/file/or/folder";
  addIn.setAttribute("aria-label", "Path to index");
  const addBtn = el("button", "primary", "Index");
  const addHint = el("div", "hint",
    "A folder is walked and each file queued separately, so one unreadable " +
    "document cannot fail the rest. An unchanged file is skipped — use Reindex " +
    "on a row to re-embed one anyway, which is what a chunker or model change needs.");
  addBar.append(addIn, addBtn, addHint);

  /* Queue depth, shown. Drop in a folder of 400 PDFs and the Brain is minutes
     behind; saying nothing makes that look like a broken index rather than a
     working one that is busy. */
  const qStrip = el("div", "bn-q");
  const qText = el("span", null, "");
  const qBar = el("div", "bar");
  const qFill = document.createElement("i");
  qFill.style.width = "0%";
  qBar.appendChild(qFill);
  qStrip.append(qText, qBar);

  const docsBody = el("div", "bn-body");
  panes.docs.append(addBar, qStrip, docsBody);

  let qPeak = 0;
  function showQueue(q) {
    const busy = (q.queued || 0) + (q.running || 0);
    qStrip.classList.toggle("on", busy > 0 || (q.failed || 0) > 0);
    if (!busy && !q.failed) { qPeak = 0; return; }
    qPeak = Math.max(qPeak, busy);
    qText.textContent =
      busy ? busy + " document" + (busy === 1 ? "" : "s") + " waiting"
           : q.failed + " failed";
    qFill.style.width = qPeak ? Math.round((1 - busy / qPeak) * 100) + "%" : "0%";
    qFill.style.background = busy ? "var(--accent,#3fd3b6)" : "var(--fail,#ef8080)";
  }

  async function addPath() {
    const source = addIn.value.trim();
    if (!source) return;
    addBtn.disabled = true;
    const was = addBtn.textContent;
    addBtn.textContent = "Queueing…";
    try {
      const r = await host.invoke("ingest", { source });
      addIn.value = "";
      docsBody.insertAdjacentHTML("afterbegin",
        '<div class="bn-empty">Queued <b>' + (r.queued || 0) + "</b> document(s). " +
        "Indexing starts after a short quiet period — a file saved repeatedly is " +
        "embedded once, when the editing stops.</div>");
      lastSig = "";                       /* force the next poll to redraw */
    } catch (e) {
      docsBody.insertAdjacentHTML("afterbegin",
        '<div class="bn-err">' + esc(e.message) + "</div>");
    } finally {
      addBtn.disabled = false;
      addBtn.textContent = was;
    }
  }
  addBtn.addEventListener("click", addPath);
  addIn.addEventListener("keydown", (e) => { if (e.key === "Enter") addPath(); });

  // Delegated, because the rows are rebuilt on every poll and per-row listeners
  // would be re-bound each time.
  docsBody.addEventListener("click", async (e) => {
    const b = e.target.closest && e.target.closest(".bn-reix");
    if (!b) return;
    b.disabled = true;
    b.textContent = "Queued";
    try {
      await host.invoke("ingest", { source: b.dataset.src, reindex: true });
      lastSig = "";                       /* force the next poll to redraw */
    } catch (err) {
      b.textContent = "Failed";
      b.title = err.message;
    }
  });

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
        "<th>Chunks</th><th>Indexed</th><th></th></tr></thead><tbody>" +
        d.map((x) => {
          const cls = x.status === "ready" ? "ok" : x.status === "failed" ? "bad" : "warn";
          return "<tr><td>" + esc(x.title || x.source) +
            (x.error ? '<br><span class="bad" style="font-size:11px">' + esc(x.error) + "</span>" : "") +
            '</td><td class="' + cls + '">' + esc(x.status) + "</td><td>" + esc(x.lang || "—") +
            "</td><td>" + x.chunks + "</td><td>" +
            (x.ingested_at ? new Date(x.ingested_at).toLocaleString() : "—") +
            // Re-embed a file whose bytes have not changed. Needed after the
            // pipeline changes rather than the document — a fixed chunker
            // leaves every indexed file on its old chunks, because the hash
            // that guards re-ingest covers the file and not what we derive
            // from it.
            '</td><td><button class="bn-reix" data-src="' + esc(x.source) +
            '" title="Re-embed this document even though the file is unchanged. ' +
            'Use after a chunker or embedding-model change.">Reindex</button></td></tr>';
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
    const ai = h.autoIngest || {};
    healthBody.innerHTML =
      '<div class="bn-kv">' +
      kv("Embedding model", esc(e.model) + " · " + e.dims + " dims",
         e.ok ? "ok" : "bad", e.ok ? null : e.reason) +
      // Stated plainly because it is the one behaviour that acts unasked, and
      // both "why is my file missing" and "why is it indexing my files" are
      // answered by this row.
      kv("Indexing as you work",
         ai.on ? "on · a saved file is indexed after " + (ai.debounceSeconds || 20) +
                 "s of quiet" : "off · index by hand",
         ai.on ? "ok" : "warn",
         ai.on ? "Saves and uploads only. Opening a file indexes nothing, and "
               + "build output and unreadable formats are skipped."
               : "Set BRAIN_AUTO_INGEST=true to index files as they are saved.") +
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
      showQueue(q);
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
      if (tab === "company") loadCompany();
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
