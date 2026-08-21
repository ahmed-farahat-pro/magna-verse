/* Workflow — the browser half. Served from this package at
   /desktop/plugins/workflow/app.js.

   The split that matters here is between a workflow's DEFINITION and its
   PICTURE. What is stored is only the definition: node id, type, position, and
   the user's parameters. Everything needed to draw a node — its label, icon,
   ports, and the access class that decides whether running it needs approval —
   is resolved from the live palette every time a workflow is opened.

   That is deliberate, and it is what stops a stale graph from lying. Save a
   workflow that calls `mail_search`, remove the Mail plugin, and reopen it: the
   node cannot be hydrated, so it renders as a missing node rather than as a
   normal one that would fail at run time. The Console's version stored the
   picture, which meant a saved graph kept looking runnable forever.

   ── What changed, and why ─────────────────────────────────────────────────
   This canvas is real and it draws 136 node types, and that combination was
   the whole problem: there was no answer to "what do I do first". Three things
   answer it now, in ascending order of how much the person already knows.

     - The empty canvas offers TEMPLATES: four shapes that cover most of what
       anybody builds, checked against the live catalogue before being offered.
     - Above them sits DESCRIBE, which sends a sentence and the real catalogue
       to a model and places what comes back — validated, never run.
     - The sidebar is grouped by what a node DOES rather than by which package
       shipped it, because nobody opens this app wanting a Sheets node.

   And underneath all three, the validation strip: every problem in the graph,
   each one naming the node it is on, checked while you type rather than
   discovered four nodes into a run that has already sent something. */

import { NGraph } from "./ngraph.js";
import { STYLE } from "./style.js";

export const manifest = { id: "workflow", name: "Workflow" };

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ico = (id, cls) => '<svg class="ico ' + (cls || "") + '"><use href="#' + id + '"/></svg>';

/** Access classes that must not run without someone saying yes. */
const NEEDS_OK = { write: 1, exec: 1 };

/** How many entries a palette group shows before "+N more". */
const GROUP_PREVIEW = 7;

/** Quiet time after the last edit before the graph is re-checked. */
const CHECK_DEBOUNCE = 450;

const toast = (m) => { if (typeof window.toast === "function") window.toast(m); else console.log("[workflow] " + m); };

export function mount(host, root) {
  root.innerHTML = "";
  /* Never assign root.className — this element is the Console's own window body
     and its class is what positions it below the title bar. Styling is scoped
     by the data-mv-app attribute the OS stamps here. */

  const style = document.createElement("style");
  style.textContent = STYLE;
  root.appendChild(style);

  root.insertAdjacentHTML("beforeend", `
    <div class="wf-top">
      <button class="wf-btn" data-open title="Open a saved workflow">${ico("i-folder")}<span>Open</span></button>
      <input class="wf-nm" data-name value="Untitled workflow" aria-label="Workflow name">
      <span class="wf-store" data-store hidden></span>
      <button class="wf-btn" data-new title="New workflow">${ico("i-plus")}</button>
      <button class="wf-btn mag" data-describe title="Describe a workflow in words">${ico("i-spark")}<span>Describe</span></button>
      <button class="wf-btn" data-save>${ico("i-check")}<span>Save</span></button>
      <button class="wf-btn" data-trigger title="Trigger and permissions">${ico("i-clock")}<span>Trigger</span></button>
      <button class="wf-btn pri" data-run>${ico("i-play")}<span>Run</span></button>
    </div>
    <div class="wf-main">
      <div class="wf-pal">
        <input data-pq placeholder="Search all nodes…" aria-label="Search nodes">
        <div class="list" data-plist></div>
      </div>
      <div class="wf-canvas">
        <div class="wf-cv" data-cv></div>
        <div class="wf-note" data-review hidden></div>
        <div class="wf-check" data-check hidden></div>
        <div class="wf-run" data-runbar hidden></div>
      </div>
      <div class="wf-insp" data-insp></div>
    </div>
  `);

  const $ = (s) => root.querySelector(s);
  const nameEl = $("[data-name]");
  const plist = $("[data-plist]");
  const insp = $("[data-insp]");
  const cv = $("[data-cv]");
  const review = $("[data-review]");
  const checkBar = $("[data-check]");
  const storeChip = $("[data-store]");

  /** The live palette. Refetched on every mount, never cached across them. */
  let PAL = {};
  /** The intent headings, in the order the host wants them shown. */
  let GROUPS = [];
  /** Where workflows are being kept, and the honest sentence about it. */
  let STORE = { kind: "local", durable: true, where: "" };
  /** Starting shapes, each already checked against this machine's catalogue. */
  let TEMPLATES = [];
  /** What the generator can aim at, and which models it could use. */
  let GEN = null;

  let currentId = null;
  let dirty = false;
  /** Palette groups the user has expanded past the preview. */
  const expanded = {};

  const G = NGraph(cv, {
    quickAdd: true,
    emptyHTML: "Loading…",
    onChange: () => { dirty = true; checkSoon(); },
    onSelect: (n) => drawInspector(n),
  });

  /* The empty-canvas layer is where a new user actually lands, so it carries
     the templates and the Describe button rather than a sentence about
     dragging. The engine rewrites its innerHTML on every render, so the
     listeners go on the element itself — which persists — and never on its
     children, which do not. */
  const emptyEl = cv.querySelector("[data-empty]");

  /* ---- definition <-> picture ------------------------------------------ */

  /** Short line under a node's title. Derived, never stored. */
  function subOf(type, data) {
    const p = PAL[type];
    if (!p) return "not installed";
    const first = (p.params || []).find((f) => data && data[f.k] !== undefined && data[f.k] !== "");
    if (first) return String(data[first.k]).replace(/\s+/g, " ").slice(0, 30);
    if (p.desc) return p.desc.replace(/\s+/g, " ").slice(0, 30);
    return type.split(".").slice(1).join(".") || type;
  }

  function chipsOf(p) {
    if (!p) return [{ t: "missing", cls: "warn" }];
    const out = [];
    if (NEEDS_OK[p.access]) out.push({ t: p.access === "exec" ? "exec" : "writes", cls: "warn" });
    if (p.egress) out.push({ t: "egress", cls: "pub" });
    if (p.certain === false) out.push({ t: "unclassified", cls: "warn" });
    return out;
  }

  /** Definition node -> render-ready node. */
  function hydrate(d) {
    const p = PAL[d.type];
    if (!p) {
      /* A node whose type no longer exists. It is shown, because silently
         dropping it would quietly change what the workflow does, and it is
         shown as broken, because pretending it still works is worse. */
      return {
        id: d.id, type: d.type, x: d.x, y: d.y, w: 208,
        title: d.type, sub: "not installed",
        icon: "i-warn", tile: "g-conn",
        ins: [{ id: "main", label: "in" }], outs: [{ id: "main", label: "out" }],
        data: d.data || {}, chips: [{ t: "missing", cls: "warn" }],
      };
    }
    return {
      id: d.id, type: d.type, x: d.x, y: d.y, w: 208,
      title: p.name, sub: subOf(d.type, d.data || {}),
      icon: p.icon, tile: p.tile,
      ins: p.ins, outs: p.outs,
      data: d.data || {}, chips: chipsOf(p),
    };
  }

  /** Render-ready graph -> lean definition, for the store. */
  function definition() {
    const g = G.serialize();
    return {
      nodes: g.nodes.map((n) => ({
        id: n.id, type: n.type, x: Math.round(n.x), y: Math.round(n.y), data: n.data || {},
      })),
      edges: g.edges.map((e) => ({
        id: e.id, from: e.a, fromPort: e.ap, to: e.b, toPort: e.bp,
      })),
    };
  }

  function loadDefinition(wf) {
    G.load({
      nodes: (wf.nodes || []).map(hydrate),
      edges: (wf.edges || []).map((e) => ({
        id: e.id, a: e.from, ap: e.fromPort || "main", b: e.to, bp: e.toPort || "main", label: "",
      })),
    });
  }

  /* ---- palette sidebar --------------------------------------------------
     Grouped by what a node DOES. The old grouping was by package — "Mail",
     "Sheets", "Tools", "Harness" — which is the right answer for whoever
     installed the plugins and useless to everybody else, because nobody arrives
     wanting a Sheets node. They arrive wanting to put something somewhere.

     The package name did not go away: it is the second line on every entry. */

  function paletteItem(type, p) {
    const acc = NEEDS_OK[p.access]
      ? '<span class="acc ' + esc(p.access) + '">' + esc(p.access === "exec" ? "exec" : "write") + "</span>"
      : (p.egress ? '<span class="acc eg">net</span>' : "");
    const unavailable = p.unavailable ? ' data-off="1"' : "";
    return '<button class="wf-pi" draggable="true" data-type="' + esc(type) + '"' + unavailable +
      ' title="' + esc(p.unavailable || p.why || p.desc || "") + '">' +
      ico(p.icon || "i-cube") +
      '<span class="nm">' + esc(p.name) + '<i>' + esc(p.g) + "</i></span>" + acc + "</button>";
  }

  function drawPalette(filter) {
    const q = String(filter || "").trim().toLowerCase();
    const buckets = new Map();
    for (const type of Object.keys(PAL)) {
      const p = PAL[type];
      if (q) {
        /* The group label is searchable too, so typing "send" finds the whole
           heading and not only the nodes with "send" in their name. */
        const label = (GROUPS.find((g) => g.k === p.does) || {}).l || "";
        const hay = (p.name + " " + type + " " + (p.desc || "") + " " + p.g + " " + label).toLowerCase();
        if (hay.indexOf(q) < 0) continue;
      }
      /* `does` comes from the host. Falling back keeps a node VISIBLE if a
         future palette ever omits it — an unbucketed node would otherwise
         vanish from the sidebar entirely, which is the one thing this list
         must never do. */
      const k = p.does || "other";
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push([type, p]);
    }

    if (!buckets.size) {
      plist.innerHTML = '<div class="wf-grp">No node matches "' + esc(q) + '"</div>' +
        '<p class="wf-none">Every node here is something this machine can actually do, so if it is ' +
        "not listed, nothing installed provides it.</p>";
      return;
    }

    /* The host's headings first, in its order; then anything left over under a
       plain label. The leftover pass is what makes an unknown bucket — or a
       host that sent no headings at all — degrade to an ugly sidebar instead of
       an empty one. */
    const headings = GROUPS.concat(
      [...buckets.keys()]
        .filter((k) => !GROUPS.some((g) => g.k === k))
        .map((k) => ({ k, l: "Other", blurb: "" })),
    );

    let html = "";
    for (const g of headings) {
      const items = buckets.get(g.k);
      if (!items || !items.length) continue;
      items.sort((a, b) => a[1].name.localeCompare(b[1].name));
      /* A search shows everything it matched — collapsing results would hide
         the thing somebody just went looking for. */
      const all = !!q || expanded[g.k];
      const shown = all ? items : items.slice(0, GROUP_PREVIEW);
      html += '<div class="wf-grp" title="' + esc(g.blurb) + '">' + esc(g.l) +
        '<span class="ct">' + items.length + "</span></div>";
      html += shown.map(([type, p]) => paletteItem(type, p)).join("");
      if (items.length > shown.length) {
        html += '<button class="wf-more" data-more="' + esc(g.k) + '">+ ' +
          (items.length - shown.length) + " more</button>";
      } else if (all && !q && items.length > GROUP_PREVIEW) {
        html += '<button class="wf-more" data-more="' + esc(g.k) + '">Show fewer</button>';
      }
    }
    plist.innerHTML = html;
  }

  function addNodeAt(type, x, y) {
    const p = PAL[type];
    if (!p) return;
    const data = {};
    for (const f of p.params || []) if (f.d !== undefined && f.d !== "") data[f.k] = f.d;
    const n = G.addNode(hydrate({ id: null, type, x, y, data }));
    G.select(n.id);
  }

  plist.addEventListener("click", (e) => {
    const more = e.target.closest("[data-more]");
    if (more) {
      const k = more.getAttribute("data-more");
      expanded[k] = !expanded[k];
      drawPalette($("[data-pq]").value);
      return;
    }
    const b = e.target.closest("[data-type]");
    if (!b) return;
    /* Click adds at the middle of the visible canvas rather than at 0,0, so a
       node never lands off-screen when the canvas is panned. */
    const r = cv.getBoundingClientRect();
    const [x, y] = G.toContent(r.left + r.width / 2, r.top + r.height / 3);
    addNodeAt(b.getAttribute("data-type"), Math.round(x) - 104, Math.round(y));
  });
  plist.addEventListener("dragstart", (e) => {
    const b = e.target.closest("[data-type]");
    if (!b) return;
    e.dataTransfer.setData("text/mv-node", b.getAttribute("data-type"));
    e.dataTransfer.effectAllowed = "copy";
  });
  cv.addEventListener("dragover", (e) => {
    if ([...e.dataTransfer.types].indexOf("text/mv-node") < 0) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });
  cv.addEventListener("drop", (e) => {
    const type = e.dataTransfer.getData("text/mv-node");
    if (!type) return;
    e.preventDefault();
    const [x, y] = G.toContent(e.clientX, e.clientY);
    addNodeAt(type, Math.round(x) - 104, Math.round(y) - 24);
  });

  $("[data-pq]").addEventListener("input", (e) => drawPalette(e.target.value));

  /* ---- the empty canvas --------------------------------------------------
     Four shapes and a text box, because "drag a node from the left" next to a
     list of 136 things is an instruction about the mechanic and not about the
     shape, and the shape is the part that is hard. */

  function startHTML() {
    const cards = TEMPLATES.map((t) =>
      '<button class="tpl" data-tpl="' + esc(t.id) + '"' + (t.available ? "" : " disabled") + '>' +
        '<b>' + esc(t.name) + "</b>" +
        '<span class="steps">' + t.steps.map((s) => esc(s)).join(" → ") + "</span>" +
        '<span class="blurb">' + esc(t.available ? t.blurb
          : "Needs " + t.missing.join(", ") + ", which this deployment does not have.") + "</span>" +
      "</button>").join("");

    return '<div class="wf-start">' +
      "<h3>Start from a shape, or describe what you want</h3>" +
      '<button class="wf-btn mag big" data-start-describe>' + ico("i-spark") +
        "<span>Describe it in words</span></button>" +
      '<div class="tpls">' + cards + "</div>" +
      '<p class="foot">Or drag a node from the left. Everything in that list is something this ' +
      "machine can actually do — remove a plugin and its nodes stop existing.</p>" +
      "</div>";
  }

  function refreshEmpty() {
    /* `opts` is the same object NGraph closed over, so writing through it is
       what makes the next render pick this up. */
    G.opts.emptyHTML = startHTML();
    if (!G.nodes.length) G.render();
  }

  /* The empty layer sits over the canvas, so a pointerdown inside it would
     otherwise start a pan behind the buttons. */
  emptyEl.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) e.stopPropagation();
  });
  emptyEl.addEventListener("click", (e) => {
    if (e.target.closest("[data-start-describe]")) { openDescribe(); return; }
    const t = e.target.closest("[data-tpl]");
    if (t) applyTemplate(t.getAttribute("data-tpl"));
  });

  async function applyTemplate(id) {
    let def;
    try {
      def = await host.invoke("template", { id });
    } catch (e) {
      toast(e.message);
      return;
    }
    /* A template is a NEW workflow, never an overwrite of whatever was open. */
    currentId = null;
    nameEl.value = def.name;
    loadDefinition(def);
    dirty = true;
    hideReview();
    checkSoon(0);
    /* A template deliberately leaves the answers only the user has — a folder,
       a URL — empty rather than inventing plausible ones. The strip along the
       bottom names each one, so the blanks are a checklist and not a surprise
       four nodes into a run. */
    toast("Placed the template. Nothing is saved or running — the strip below names anything still to fill in.");
  }

  /* ---- describe it in words ---------------------------------------------
     The headline. A sentence plus the REAL catalogue goes to the model; what
     comes back is checked against that same catalogue node by node before a
     single thing is drawn. It is placed as an unsaved draft and it never runs
     — see lib/generate.js for why that line is where it is. */

  const EXAMPLES = [
    "Every weekday at 7am, list my Downloads folder and write a summary into a document.",
    "Fetch our status page, ask a model whether anything looks wrong, and only record a note if it does.",
    "When a webhook is called, run a shell command in my project and save the output.",
  ];

  async function openDescribe() {
    if (!GEN) {
      try { GEN = await host.invoke("generator"); }
      catch (e) { toast("Could not check the generator: " + e.message); return; }
    }

    const cov = GEN.coverage || { total: 0, targetable: 0, percent: 0, excluded: [] };
    const panel = document.createElement("div");
    panel.className = "wf-list wf-gen";
    panel.innerHTML =
      '<div class="wf-top" style="border:0;padding:0 0 12px;background:none">' +
        '<div style="flex:1;font-weight:660">Describe a workflow</div>' +
        '<button class="wf-btn" data-close>' + ico("i-x") + "</button></div>" +

      '<p class="why">Say what you want to happen. The request goes to the model together with the ' +
      "node types this machine actually has, and whatever comes back is checked against that same " +
      "list before it reaches the canvas. Nothing is saved and nothing runs.</p>" +

      '<div class="wf-f"><label for="wf-gen-q">What should it do?</label>' +
        '<textarea id="wf-gen-q" data-q rows="4" placeholder="Every Monday morning…"></textarea></div>' +

      '<div class="wf-ex">' + EXAMPLES.map((x, i) =>
        '<button data-ex="' + i + '">' + esc(x) + "</button>").join("") + "</div>" +

      (GEN.models && GEN.models.length
        ? '<div class="wf-f"><label for="wf-gen-m">Model</label><select id="wf-gen-m" data-model>' +
          GEN.models.map((m) => '<option' + (m === GEN.model ? " selected" : "") + ">" + esc(m) + "</option>").join("") +
          "</select></div>"
        : '<div class="wf-warn">' + ico("i-warn") +
          "<span>No model provider is configured, so nothing can be generated yet. " +
          "Add one in Settings → Models, or start from a template.</span></div>") +

      /* The honest number, next to the box people type into rather than in a
         release note. A generator that quietly covers two thirds of the palette
         while looking like it covers all of it is what teaches people to stop
         trusting the button. */
      '<div class="wf-cov">' +
        "<b>" + cov.targetable + " of " + cov.total + " node types (" + cov.percent + "%)" +
        "</b> can be used by the generator." +
        (cov.excluded && cov.excluded.length
          ? "<ul>" + cov.excluded.map((x) =>
              "<li>" + x.count + " left out — " + esc(x.why) + "</li>").join("") + "</ul>"
          : "") +
        "<span>Anything left out is still there in the sidebar; it just has to be added by hand.</span>" +
      "</div>" +

      '<div class="wf-acts">' +
        '<button class="wf-btn" data-close2>Cancel</button>' +
        '<button class="wf-btn pri" data-go' + (GEN.models && GEN.models.length ? "" : " disabled") + ">" +
          ico("i-spark") + "<span>Build the graph</span></button>" +
      "</div>";

    root.querySelector(".wf-canvas").appendChild(panel);
    const q = panel.querySelector("[data-q]");
    q.focus();

    panel.addEventListener("click", async (e) => {
      if (e.target.closest("[data-close]") || e.target.closest("[data-close2]")) { panel.remove(); return; }
      const ex = e.target.closest("[data-ex]");
      if (ex) { q.value = EXAMPLES[Number(ex.getAttribute("data-ex"))]; q.focus(); return; }
      if (!e.target.closest("[data-go]")) return;

      const request = q.value.trim();
      if (!request) { toast("Say what the workflow should do first."); q.focus(); return; }

      const go = panel.querySelector("[data-go]");
      go.disabled = true;
      go.innerHTML = ico("i-spark") + "<span>Asking the model…</span>";
      const sel = panel.querySelector("[data-model]");
      try {
        const res = await host.invoke("generate", { request, model: sel ? sel.value : undefined });
        panel.remove();
        applyGenerated(res);
      } catch (err) {
        go.disabled = false;
        go.innerHTML = ico("i-spark") + "<span>Build the graph</span>";
        /* In the panel rather than a toast: the request is still on screen and
           the next thing to do is edit it. */
        let bad = panel.querySelector(".wf-genfail");
        if (!bad) {
          bad = document.createElement("div");
          bad.className = "wf-warn wf-genfail";
          panel.querySelector(".wf-acts").before(bad);
        }
        bad.innerHTML = ico("i-warn") + "<span>" + esc(err.message) + "</span>";
      }
    });

    /* Cmd/Ctrl+Enter submits, because this is a textarea people will write a
       paragraph into and reaching for the mouse afterwards is a small tax. */
    q.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") panel.querySelector("[data-go]").click();
    });
  }

  function applyGenerated(res) {
    /* A generated graph is always a NEW workflow. Landing it on top of whatever
       id happened to be open would make "describe something else" a way to
       overwrite the thing you spent the afternoon on. */
    currentId = null;
    nameEl.value = res.name || "Generated workflow";
    loadDefinition(res);
    dirty = true;
    drawReview(res);
    paintProblems(res.problems || [], res.errors || 0, res.warnings || 0);
  }

  function drawReview(res) {
    const notes = res.notes || [];
    const caps = res.capabilities || [];
    review.hidden = false;
    review.innerHTML =
      '<div class="hd">' + ico("i-spark") +
        "<b>Built " + (res.nodes || []).length + " nodes from your description</b>" +
        '<span class="sub">' + esc(res.model || "") + " · " +
        (res.catalogue ? res.catalogue.sent + " of " + res.catalogue.targetable + " usable node types offered" +
          (res.catalogue.ranked ? ", the most relevant" : "") : "") + "</span>" +
        '<button class="wf-btn" data-review-close>' + ico("i-x") + "</button>" +
      "</div>" +
      '<p class="why">Nothing has been saved and nothing has run. Read it, fix what is wrong, ' +
      "then Save.</p>" +
      (caps.length
        ? '<div class="caps"><b>If you run this, it will be allowed to:</b>' +
          caps.map((c) => '<div class="cap"><span class="k">' + esc(c.access) +
            (c.egress ? " · net" : "") + '</span><span class="v">' + esc(c.summary || c.type) + "</span></div>").join("") +
          "</div>"
        : '<p class="why">Nothing in it writes, executes or leaves the machine.</p>') +
      (notes.length
        ? '<div class="notes"><b>What the model asked for that this machine could not give it:</b>' +
          "<ul>" + notes.map((n) => "<li>" + esc(n) + "</li>").join("") + "</ul></div>"
        : "");
  }

  function hideReview() {
    review.hidden = true;
    review.innerHTML = "";
  }

  review.addEventListener("click", (e) => {
    if (e.target.closest("[data-review-close]")) hideReview();
  });

  /* ---- inline validation -------------------------------------------------
     One implementation, on the host, reached through the read-only `validate`
     command — see lib/validate.js. The alternative was a second copy here, and
     a second copy has to be kept in step with a palette that changes whenever
     somebody installs a plugin. */

  let checkTimer = null;
  let checkSeq = 0;

  function checkSoon(delay) {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(runCheck, delay === undefined ? CHECK_DEBOUNCE : delay);
  }

  async function runCheck() {
    const def = definition();
    if (!def.nodes.length) {
      paintProblems([], 0, 0);
      return;
    }
    /* Sequence-guarded: a slow check must never paint over a newer one, or the
       strip ends up describing a graph from three edits ago. */
    const seq = ++checkSeq;
    try {
      const r = await host.invoke("validate", { nodes: def.nodes, edges: def.edges });
      if (seq !== checkSeq) return;
      paintProblems(r.problems || [], r.errors || 0, r.warnings || 0);
    } catch {
      if (seq === checkSeq) paintProblems([], 0, 0);
    }
  }

  let problems = [];
  let checkOpen = false;

  /** One problem, as the inspector shows it. */
  const probHTML = (x) => '<div class="p ' + esc(x.level) + '">' + esc(x.message) + "</div>";

  /**
   * Update the selected node's problems WITHOUT redrawing the inspector.
   *
   * A full redraw would be four lines shorter and would rip the focus out of
   * the field being typed into — the check runs on a debounce, so it lands
   * mid-sentence by design. Only the problem block and the field marks change.
   */
  function syncInspectorProblems() {
    const sel = G.sel.length === 1 ? G.nodeById(G.sel[0]) : null;
    if (!sel) return;
    const mine = problems.filter((x) => x.nodeId === sel.id);
    let box = insp.querySelector(".wf-probs");
    if (mine.length) {
      if (!box) {
        box = document.createElement("div");
        box.className = "wf-probs";
        const why = insp.querySelector("p.why");
        if (why) why.after(box); else insp.prepend(box);
      }
      box.innerHTML = mine.map(probHTML).join("");
    } else if (box) {
      box.remove();
    }
    insp.querySelectorAll("[data-k]").forEach((el) => {
      el.classList.toggle("bad", mine.some((x) => x.param === el.getAttribute("data-k")));
    });
  }

  function paintProblems(list, errors, warnings) {
    problems = list;
    syncInspectorProblems();
    if (!list.length) {
      if (!G.nodes.length) { checkBar.hidden = true; return; }
      checkBar.hidden = false;
      checkBar.className = "wf-check ok";
      checkBar.innerHTML = '<div class="hd">' + ico("i-check") +
        "<b>Nothing wrong with this graph.</b>" +
        '<span class="sub">Every node is installed, every required field is filled.</span></div>';
      return;
    }
    checkBar.hidden = false;
    checkBar.className = "wf-check" + (errors ? " bad" : " warn");
    const head = errors
      ? errors + (errors === 1 ? " problem" : " problems") + (warnings ? " and " + warnings + " warning" + (warnings === 1 ? "" : "s") : "")
      : warnings + (warnings === 1 ? " warning" : " warnings");
    checkBar.innerHTML =
      '<button class="hd" data-toggle aria-expanded="' + (checkOpen ? "true" : "false") + '">' +
        ico(errors ? "i-warn" : "i-shield") + "<b>" + head + "</b>" +
        '<span class="sub">' + esc(list[0].message) + "</span>" +
        '<span class="chev">' + (checkOpen ? "▾" : "▸") + "</span>" +
      "</button>" +
      (checkOpen
        ? '<div class="rows">' + list.map((p, i) =>
            '<button class="row ' + esc(p.level) + '" data-p="' + i + '">' +
            '<span class="lv">' + (p.level === "error" ? "must fix" : "check") + "</span>" +
            '<span class="msg">' + esc(p.message) + "</span>" +
            (p.nodeId ? '<span class="go">show</span>' : "") +
            "</button>").join("") + "</div>"
        : "");
  }

  checkBar.addEventListener("click", (e) => {
    if (e.target.closest("[data-toggle]")) {
      checkOpen = !checkOpen;
      paintProblems(problems, problems.filter((p) => p.level === "error").length,
                    problems.filter((p) => p.level === "warn").length);
      return;
    }
    const row = e.target.closest("[data-p]");
    if (!row) return;
    const p = problems[Number(row.getAttribute("data-p"))];
    if (!p || !p.nodeId) return;
    /* Select AND centre. A message naming a node is only half an answer when
       the node is off-screen on a canvas the size of a city. */
    const n = G.nodeById(p.nodeId);
    if (!n) return;
    G.select(p.nodeId);
    G.centreOn(n);
    if (p.param) {
      const field = insp.querySelector('[data-k="' + p.param + '"]');
      if (field) { field.focus(); field.classList.add("bad"); }
    }
  });

  /* ---- inspector -------------------------------------------------------- */

  function drawInspector(n) {
    if (!n) {
      insp.innerHTML =
        '<h4>Nothing selected</h4><p class="why">Pick a node to see what it does and set its parameters.</p>' +
        /* Where things are kept, said plainly. Somebody has to be able to find
           out whether their work is in the database or on this laptop without
           reading the source. */
        '<div class="wf-where">' + ico(STORE.kind === "postgres" ? "i-shield" : "i-warn") +
        "<span>" + esc(STORE.where) + "</span></div>";
      return;
    }
    const p = PAL[n.type];
    if (!p) {
      insp.innerHTML =
        "<h4>" + esc(n.type) + "</h4>" +
        '<div class="wf-warn">' + ico("i-warn") +
        "<span>Nothing installed provides this node any more, so it cannot run. Install the plugin that " +
        "owned it, or delete the node.</span></div>";
      return;
    }

    const warn = [];
    if (p.unavailable) {
      warn.push('<div class="wf-warn">' + ico("i-warn") + "<span>" + esc(p.unavailable) + "</span></div>");
    }
    if (NEEDS_OK[p.access]) {
      warn.push('<div class="wf-warn">' + ico("i-warn") + "<span><b>Asks before it runs.</b> " + esc(p.why || "") + "</span></div>");
    }
    if (p.egress) {
      warn.push('<div class="wf-warn">' + ico("i-globe") + "<span><b>Leaves this machine.</b> " + esc(p.why || "") + "</span></div>");
    }
    if (p.certain === false) {
      warn.push('<div class="wf-warn">' + ico("i-shield") +
        "<span>Nobody has classified this tool, so it is treated as a write and will always ask first.</span></div>");
    }

    /* The problems on THIS node, at the top of its own panel. The strip at the
       bottom lists everything; this answers "what is wrong with the thing I am
       looking at" without making anybody cross-reference. */
    const mine = problems.filter((x) => x.nodeId === n.id);

    insp.innerHTML =
      "<h4>" + esc(p.name) + '<span class="src">' + esc(p.g) + "</span></h4>" +
      '<p class="why">' + esc(p.desc || p.why || "") + "</p>" +
      (mine.length ? '<div class="wf-probs">' + mine.map(probHTML).join("") + "</div>" : "") +
      warn.join("") +
      ((p.params || []).map((f) => field(f, n.data ? n.data[f.k] : undefined, mine)).join("") ||
        '<p class="why">This node takes no parameters.</p>');

    insp.querySelectorAll("[data-k]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const k = inp.getAttribute("data-k");
        n.data = n.data || {};
        n.data[k] = inp.type === "checkbox" ? inp.checked : inp.value;
        n.sub = subOf(n.type, n.data);
        const tt = n.el && n.el.querySelector(".wfg-n-tt i");
        if (tt) tt.textContent = n.sub;
        dirty = true;
        checkSoon();
      });
    });
  }

  function field(f, value, mine) {
    const v = value !== undefined ? value : f.d;
    const id = "wf-f-" + f.k;
    const hint = f.hint ? '<span class="hint">' + esc(f.hint) + "</span>" : "";
    /* A field the validator named is marked here, so "Run a command needs
       Command" and the empty box are the same fact in the same place. */
    const flagged = (mine || []).some((x) => x.param === f.k) ? " bad" : "";
    if (f.t === "check") {
      return '<div class="wf-f chk"><input type="checkbox" id="' + esc(id) + '" data-k="' + esc(f.k) + '"' +
        (v ? " checked" : "") + '><label for="' + esc(id) + '">' + esc(f.l) + "</label></div>";
    }
    let control;
    if (f.t === "pick") {
      /* Value and label differ here: the value is an opaque id and the label is
         the thing a person recognises. A plain "sel" would put the id on
         screen. */
      const opts = f.o || [];
      const emptyLabel = f.empty || (opts.length ? "Choose…" : "Nothing available");
      control = '<select id="' + esc(id) + '" data-k="' + esc(f.k) + '" class="' + flagged.trim() + '">' +
        '<option value="">' + esc(emptyLabel) + "</option>" +
        opts.map((o) => '<option value="' + esc(o.v) + '"' +
          (String(v) === String(o.v) ? " selected" : "") + ">" + esc(o.l) + "</option>").join("") +
        "</select>";
    } else if (f.t === "sel") {
      control = '<select id="' + esc(id) + '" data-k="' + esc(f.k) + '" class="' + flagged.trim() + '">' +
        (f.o || []).map((o) => '<option' + (String(v) === String(o) ? " selected" : "") + ">" + esc(o) + "</option>").join("") +
        "</select>";
    } else if (f.t === "area" || f.t === "json") {
      control = '<textarea id="' + esc(id) + '" data-k="' + esc(f.k) + '" class="' + flagged.trim() + '">' +
        esc(v == null ? "" : v) + "</textarea>";
    } else if (f.t === "num") {
      control = '<input type="number" id="' + esc(id) + '" data-k="' + esc(f.k) + '" class="' + flagged.trim() +
        '" value="' + esc(v == null ? "" : v) + '">';
    } else {
      control = '<input type="text" id="' + esc(id) + '" data-k="' + esc(f.k) + '" class="' + flagged.trim() +
        '" value="' + esc(v == null ? "" : v) + '">';
    }
    return '<div class="wf-f"><label for="' + esc(id) + '">' + esc(f.l) + (f.req ? " *" : "") + "</label>" + control + hint + "</div>";
  }

  /* ---- open / save ------------------------------------------------------ */

  function paintStore() {
    if (!STORE || !STORE.where) { storeChip.hidden = true; return; }
    storeChip.hidden = false;
    storeChip.className = "wf-store " + (STORE.kind === "postgres" ? "on" : STORE.durable ? "" : "bad");
    storeChip.textContent = STORE.kind === "postgres" ? "workspace" : STORE.durable ? "this machine" : "memory only";
    storeChip.title = STORE.where;
  }

  async function save() {
    const def = definition();
    const r = await host.invoke("save", {
      id: currentId,
      name: nameEl.value || "Untitled workflow",
      nodes: def.nodes,
      edges: def.edges,
    });
    currentId = r.id;
    dirty = false;
    if (r.store) { STORE = r.store; paintStore(); }
    hideReview();
    host.observe({ verb: "write", target: r.id, summary: 'saved workflow "' + r.name + '"' });
    toast("Saved " + r.name + (STORE.kind === "postgres" ? " to your workspace" : ""));
  }

  async function openList() {
    const res = await host.invoke("list");
    const workflows = res.workflows || [];
    if (res.store) { STORE = res.store; paintStore(); }
    const panel = document.createElement("div");
    panel.className = "wf-list";
    panel.innerHTML =
      '<div class="wf-top" style="border:0;padding:0 0 12px;background:none">' +
      '<div style="flex:1;font-weight:660">Saved workflows</div>' +
      '<button class="wf-btn" data-close>' + ico("i-x") + "</button></div>" +
      '<p class="why">' + esc(STORE.where) + "</p>" +
      (workflows.length
        ? workflows.map((w) =>
            '<div class="wf-row" data-id="' + esc(w.id) + '"><div class="mid">' +
            '<div class="nm">' + esc(w.name) + "</div>" +
            '<div class="sub">' + w.nodes + " nodes · " + w.edges + " edges" +
            (w.trigger ? " · " + esc(w.trigger) + (w.triggerOn ? " on" : " off") : "") +
            "</div></div>" +
            '<button class="wf-btn" data-del="' + esc(w.id) + '" title="Delete">' + ico("i-x") + "</button></div>",
          ).join("")
        : '<p class="why" style="color:var(--tx-4)">Nothing saved yet.</p>');
    root.querySelector(".wf-canvas").appendChild(panel);

    panel.addEventListener("click", async (e) => {
      if (e.target.closest("[data-close]")) { panel.remove(); return; }
      const del = e.target.closest("[data-del]");
      if (del) {
        e.stopPropagation();
        const id = del.getAttribute("data-del");
        const ok = await host.confirm({
          title: "Delete this workflow?",
          detail: "The definition and its run history are removed. This cannot be undone.",
          danger: true, confirm: "Delete",
        });
        if (!ok) return;
        await host.invoke("remove", { id });
        if (currentId === id) { currentId = null; G.clear(); nameEl.value = "Untitled workflow"; }
        panel.remove();
        openList();
        return;
      }
      const row = e.target.closest("[data-id]");
      if (!row) return;
      const wf = await host.invoke("read", { id: row.getAttribute("data-id") });
      currentId = wf.id;
      nameEl.value = wf.name;
      loadDefinition(wf);
      dirty = false;
      hideReview();
      panel.remove();
      checkSoon(0);
    });
  }

  /* ---- running ----------------------------------------------------------
     The canvas is the progress display: each node carries its own state, so
     there is no separate list to keep in step with it. The bar underneath
     carries the one thing a node cannot show — the approval question. */

  const runbar = $("[data-runbar]");
  let poll = null;
  let runId = null;

  /* The engine's state vocabulary, which its CSS already styles. */
  const CANVAS_STATE = { queued: "queued", running: "running", ok: "ok", failed: "failed", warning: "warning" };

  async function startRun() {
    /* Check before anything happens. The old order let four nodes go green and
       the fifth fail on an empty required field — by which point a model call
       had been paid for and a file had been read. */
    const def = definition();
    if (!def.nodes.length) { toast("There is nothing to run yet."); return; }
    let check = { problems: [], errors: 0 };
    try { check = await host.invoke("validate", { nodes: def.nodes, edges: def.edges }); }
    catch { /* the run's own errors are still ahead of it; do not block on this */ }
    paintProblems(check.problems || [], check.errors || 0, check.warnings || 0);

    if (check.errors) {
      const errs = (check.problems || []).filter((p) => p.level === "error");
      const ok = await host.confirm({
        title: errs.length + (errs.length === 1 ? " step will fail" : " steps will fail"),
        detail: "These are wrong before the run starts. Steps ahead of them will still execute.",
        rows: errs.slice(0, 8).map((p) => ({ k: "fix", v: p.message, tone: "bad" })),
        danger: true, confirm: "Run anyway",
      });
      if (!ok) return;
    }

    if (!currentId || dirty) {
      /* Running an unsaved graph would run something different from what is
         stored, and the run history would then point at a definition that
         never existed. Save first, always. */
      await save();
    }
    G.resetStates();
    const r = await host.invoke("run", { id: currentId });
    runId = r.runId;
    paintRunning();
    poll = setInterval(tick, 600);
    tick();
  }

  function paintRunning() {
    runbar.hidden = false;
    runbar.innerHTML = '<div class="mid"><b>Running…</b></div>' +
      '<button class="wf-btn" data-cancel>' + ico("i-x") + "<span>Cancel</span></button>";
  }

  async function tick() {
    if (!runId) return;
    let s;
    try {
      s = await host.invoke("runStatus", { runId });
    } catch {
      stopPoll();
      return;
    }

    for (const st of s.steps || []) {
      G.setState(st.nodeId, CANVAS_STATE[st.status] || "idle");
      if (st.summary || st.error) G.setBadge(st.nodeId, st.error ? "✕" : st.summary);
    }

    if (s.pending) {
      drawApproval(s.pending);
      return;
    }
    if (s.status === "running") {
      paintRunning();
      return;
    }

    stopPoll();
    const tone = s.status === "ok" ? "ok" : "bad";
    runbar.innerHTML =
      '<div class="mid"><b data-tone="' + tone + '">' + esc(label(s.status)) + "</b>" +
      (s.error ? '<span class="sub">' + esc(s.error) + "</span>" : "") + "</div>" +
      '<button class="wf-btn" data-close-run>' + ico("i-x") + "</button>";
  }

  function label(status) {
    return { ok: "Finished", failed: "Failed", denied: "Stopped — not approved", cancelled: "Cancelled" }[status] || status;
  }

  function drawApproval(p) {
    const params = Object.keys(p.params || {})
      .map((k) => '<div class="pr"><span class="k">' + esc(k) + '</span><span class="v">' + esc(p.params[k]) + "</span></div>")
      .join("");
    runbar.innerHTML =
      '<div class="ask">' +
        '<div class="hd">' + ico("i-shield") + "<b>" + esc(p.name) + " needs your approval</b></div>" +
        '<p class="why">' + esc(p.why || "") + (p.egress ? " This also leaves the machine." : "") + "</p>" +
        /* The parameters shown are the interpolated ones — what will actually
           run, not the template with {{...}} still in it. Approving a command
           you cannot see is not approval. */
        '<div class="prs">' + params + "</div>" +
      "</div>" +
      '<div class="acts">' +
        '<button class="wf-btn" data-deny>Reject</button>' +
        '<button class="wf-btn pri" data-allow>' + ico("i-check") + "<span>Approve</span></button>" +
      "</div>";
  }

  function stopPoll() {
    if (poll) clearInterval(poll);
    poll = null;
  }

  runbar.addEventListener("click", async (e) => {
    if (e.target.closest("[data-close-run]")) { runbar.hidden = true; runId = null; return; }
    if (e.target.closest("[data-cancel]")) { await host.invoke("cancel", { runId }); return; }
    const allow = e.target.closest("[data-allow]");
    const deny = e.target.closest("[data-deny]");
    if (!allow && !deny) return;
    const s = await host.invoke("runStatus", { runId });
    if (!s.pending) return;
    await host.invoke("decide", { runId, nodeId: s.pending.nodeId, allow: !!allow });
    paintRunning();
  });

  /* ---- triggers and the capability grant --------------------------------
     This is the screen that makes unattended execution defensible. It does not
     let you enable a schedule or a webhook without first showing you every node
     that can write, execute or leave the machine, and having you approve that
     exact list. */

  async function openTrigger() {
    if (!currentId || dirty) await save();
    const wf = await host.invoke("read", { id: currentId });
    const { capabilities } = await host.invoke("capabilities", { id: currentId });
    const t = wf.trigger || { kind: "manual", enabled: false, loopbackOnly: true };

    const panel = document.createElement("div");
    panel.className = "wf-list";
    panel.innerHTML =
      '<div class="wf-top" style="border:0;padding:0 0 12px;background:none">' +
        '<div style="flex:1;font-weight:660">Trigger &amp; permissions</div>' +
        '<button class="wf-btn" data-close>' + ico("i-x") + '</button></div>' +

      '<div class="wf-f"><label>How it starts</label>' +
        '<select data-tkind>' +
          ['manual', 'schedule', 'webhook'].map((k) =>
            '<option value="' + k + '"' + (t.kind === k ? ' selected' : '') + '>' +
            ({ manual: 'Manually — you press Run', schedule: 'On a schedule', webhook: 'When a URL is called' })[k] +
            '</option>').join('') +
        '</select></div>' +

      '<div data-schedule ' + (t.kind === 'schedule' ? '' : 'hidden') + '>' +
        '<div class="wf-f"><label>Cron expression</label>' +
          '<input type="text" data-cron value="' + esc(t.cron || '0 6 * * 1-5') + '">' +
          '<span class="hint">minute hour day-of-month month day-of-week</span></div>' +
        '<div class="wf-f"><label>Timezone</label>' +
          '<select data-tz>' + ['Asia/Riyadh', 'UTC', 'Europe/London', 'America/New_York']
            .map((z) => '<option' + (t.tz === z ? ' selected' : '') + '>' + z + '</option>').join('') +
          '</select></div>' +
        /* Said here because it is surprising: the library is in the database and
           follows you between machines, and a schedule does not. */
        '<p class="why">A schedule fires on the machine you approved it on — it runs there whether ' +
        'or not anybody is signed in, and it does not follow you to another computer.</p>' +
      '</div>' +

      '<div data-webhook ' + (t.kind === 'webhook' ? '' : 'hidden') + '>' +
        (t.token
          ? '<div class="wf-f"><label>Endpoint</label>' +
              '<input type="text" readonly value="' +
              esc(location.origin + '/desktop/hook/workflow/' + wf.id + '?token=' + t.token) + '">' +
              '<span class="hint">Anyone with this URL can start the workflow. Treat it as a password.</span></div>'
          : '<p class="why">A secret URL is generated when you save this trigger.</p>') +
        '<div class="wf-f chk"><input type="checkbox" data-loop' + (t.loopbackOnly !== false ? ' checked' : '') + '>' +
          '<label>Only accept calls from this machine</label></div>' +
        (t.loopbackOnly === false
          ? '<div class="wf-warn">' + ico("i-warn") +
            '<span>This endpoint is reachable from the network. The token is the only thing between a stranger ' +
            'and everything this workflow can do.</span></div>'
          : '') +
      '</div>' +

      /* The list a person actually approves. One row per node, never
         deduplicated: three shell nodes are three things that will run. */
      '<div class="wf-grp">What it will be allowed to do</div>' +
      (capabilities.length
        ? capabilities.map((c) =>
            '<div class="wf-row" style="cursor:default"><div class="mid">' +
            '<div class="nm">' + esc(c.summary || c.type) + '</div>' +
            '<div class="sub">' + esc(c.access) + (c.egress ? ' · leaves this machine' : '') + '</div>' +
            '</div></div>').join('')
        : '<p class="why">Nothing in this workflow writes, executes or leaves the machine. ' +
          'It can run unattended without a grant.</p>') +

      (wf.grant
        ? '<p class="why" style="margin-top:10px">Approved ' + new Date(wf.grant.at).toLocaleString() + '. ' +
          'Editing the graph revokes this automatically.</p>'
        : '') +

      '<div style="display:flex;gap:8px;margin-top:14px">' +
        (wf.grant
          ? '<button class="wf-btn" data-revoke>Revoke and disable</button>'
          : '') +
        '<button class="wf-btn pri" data-approve>' + ico("i-shield") +
        '<span>' + (capabilities.length ? 'Approve and enable' : 'Enable') + '</span></button>' +
      '</div>';

    root.querySelector(".wf-canvas").appendChild(panel);

    const kindSel = panel.querySelector("[data-tkind]");
    kindSel.addEventListener("change", () => {
      panel.querySelector("[data-schedule]").hidden = kindSel.value !== "schedule";
      panel.querySelector("[data-webhook]").hidden = kindSel.value !== "webhook";
    });

    panel.addEventListener("click", async (e) => {
      if (e.target.closest("[data-close]")) { panel.remove(); return; }
      if (e.target.closest("[data-revoke]")) {
        await host.invoke("revoke", { id: currentId });
        panel.remove();
        openTrigger();
        return;
      }
      if (!e.target.closest("[data-approve]")) return;
      try {
        await host.invoke("setTrigger", {
          id: currentId,
          kind: kindSel.value,
          cron: panel.querySelector("[data-cron]") && panel.querySelector("[data-cron]").value,
          tz: panel.querySelector("[data-tz]") && panel.querySelector("[data-tz]").value,
          loopbackOnly: panel.querySelector("[data-loop]") ? panel.querySelector("[data-loop]").checked : true,
        });
      } catch (err) {
        toast(err.message);
        return;
      }
      if (kindSel.value !== "manual") {
        /* The OS's own sheet, not window.confirm — the same one the marketplace
           uses for plugin scopes, so a permission decision always looks the
           same wherever it is made. */
        const ok = await host.confirm({
          title: "Let this run without you?",
          detail: capabilities.length
            ? "It will run on its own, and these steps will not ask again."
            : "This workflow does not write, execute or leave the machine.",
          rows: capabilities.map((c) => ({
            k: c.access + (c.egress ? " · net" : ""),
            v: c.summary || c.type,
            tone: c.access === "exec" ? "bad" : undefined,
          })),
          danger: capabilities.some((c) => c.access === "exec"),
          confirm: "Approve",
        });
        if (!ok) return;
      }
      try {
        await host.invoke("grant", { id: currentId });
        toast("Trigger enabled.");
        panel.remove();
      } catch (err) {
        toast(err.message);
      }
    });
  }

  $("[data-trigger]").addEventListener("click", () => openTrigger().catch((e) => {
    toast("Could not open: " + e.message);
  }));

  $("[data-describe]").addEventListener("click", () => openDescribe().catch((e) => {
    toast("Could not open: " + e.message);
  }));

  $("[data-run]").addEventListener("click", () => startRun().catch((e) => {
    toast("Could not run: " + e.message);
  }));

  $("[data-save]").addEventListener("click", () => save().catch((e) => {
    toast("Could not save: " + e.message);
  }));
  $("[data-open]").addEventListener("click", () => openList().catch((e) => {
    toast("Could not open the list: " + e.message);
  }));
  $("[data-new]").addEventListener("click", async () => {
    if (dirty && !(await host.confirm({
      title: "Discard unsaved changes?",
      detail: "This workflow has changes that have not been saved.",
      danger: true, confirm: "Discard",
    }))) return;
    currentId = null;
    nameEl.value = "Untitled workflow";
    G.clear();
    dirty = false;
    hideReview();
    paintProblems([], 0, 0);
  });
  nameEl.addEventListener("input", () => { dirty = true; });

  /* ---- boot ------------------------------------------------------------- */

  (async () => {
    try {
      const p = await host.invoke("palette");
      PAL = p.nodes;
      GROUPS = p.groups || [];
      STORE = p.store || { kind: "local", durable: p.durable, where: "" };
    } catch (e) {
      plist.innerHTML = '<div class="wf-grp">Palette unavailable</div>';
      console.error("[workflow] could not load the palette:", e);
      return;
    }
    paintStore();
    drawPalette("");
    drawInspector(null);

    /* Templates come second and are allowed to fail: the app is usable without
       them, and an empty canvas that says nothing is better than one that
       throws. */
    try {
      const t = await host.invoke("templates");
      TEMPLATES = t.templates || [];
    } catch (e) {
      console.error("[workflow] could not load templates:", e);
    }
    refreshEmpty();

    /* Quick-add (double-click on the canvas) draws from the same palette, so
       it can never offer a node the sidebar does not have. */
    G.qa && wireQuickAdd();
  })();

  function wireQuickAdd() {
    const list = G.qa.querySelector("[data-qalist]") || G.qa.querySelector(".list");
    const input = G.qa.querySelector("[data-qain]") || G.qa.querySelector("input");
    if (!list || !input) return;
    function paint() {
      const q = input.value.trim().toLowerCase();
      const hits = Object.keys(PAL)
        .filter((t) => !q || (PAL[t].name + " " + t).toLowerCase().indexOf(q) >= 0)
        .slice(0, 40);
      list.innerHTML = hits.map((t) =>
        '<button class="qi" data-qtype="' + esc(t) + '">' + ico(PAL[t].icon || "i-cube") +
        "<span>" + esc(PAL[t].name) + '</span><span class="g">' +
        esc((GROUPS.find((g) => g.k === PAL[t].does) || {}).l || PAL[t].g) + "</span></button>",
      ).join("");
    }
    input.addEventListener("input", paint);
    list.addEventListener("click", (e) => {
      const b = e.target.closest("[data-qtype]");
      if (!b) return;
      const at = G.qa._at || [0, 0];
      addNodeAt(b.getAttribute("data-qtype"), Math.round(at[0]), Math.round(at[1]));
      G.qa.classList.remove("on");
    });
    paint();
  }

  /* Returned to the OS as this window's disposer: mv-dsh.js keeps whatever
     mount() returns in `live[w.id]` and calls it from closeWin. Without it,
     closing the window mid-run leaves a 600ms poll hitting the host forever. */
  return function unmount() {
    stopPoll();
    /* The debounce as well as the poll. A validate timer that fires after the
       window is gone reaches a host.invoke whose window no longer exists. */
    clearTimeout(checkTimer);
    checkSeq++;
    runId = null;
  };
}
