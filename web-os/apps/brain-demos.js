/**
 * Five renderers over one graph.
 *
 * Each block below is the real library, configured the way it would be in the
 * Brain plugin — not a wrapper that hides the differences. Where a library
 * cannot do something the others can, that shows up as an absent control
 * rather than as a note in a comment.
 *
 * Panes build lazily. Three of these libraries measure their container on
 * construction, and a container inside `display:none` measures zero — which is
 * why an eagerly-built graph appears as an empty box until the window is
 * resized. Building on first reveal is the fix, not a workaround.
 */
(function () {
  "use strict";

  var B = window.BRAIN;
  var css = function (v) {
    return getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  };
  var built = {};
  var say = function (id, html) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  var fail = function (host, name, err) {
    document.getElementById(host).innerHTML =
      '<div class="err"><b>' + name + ' failed to start.</b><br>' +
      String(err && err.message || err) + '</div>';
  };

  document.getElementById("ds").textContent =
    B.nodes.length + " nodes · " + B.edges.length + " edges · five libraries";

  /* ── tabs ─────────────────────────────────────────────────────────────── */
  var tabs = [].slice.call(document.querySelectorAll("nav button"));
  tabs.forEach(function (b) {
    b.addEventListener("click", function () {
      var t = b.getAttribute("data-t");
      tabs.forEach(function (o) { o.setAttribute("aria-selected", String(o === b)); });
      [].forEach.call(document.querySelectorAll(".pane"), function (p) {
        p.classList.toggle("on", p.getAttribute("data-p") === t);
      });
      build(t);
    });
  });

  function build(t) {
    if (built[t]) { if (built[t].resize) built[t].resize(); return; }
    built[t] = true;
    try {
      if (t === "fg3") built[t] = mount3D();
      if (t === "cy")  built[t] = mountCy();
      if (t === "g6")  built[t] = mountG6();
      if (t === "rf")  built[t] = mountRF();
      if (t === "vj")  built[t] = mountVis();
    } catch (e) {
      fail({ fg3:"fg3", cy:"cy", g6:"g6", rf:"rf", vj:"vj" }[t], t, e);
    }
  }

  /* ── 1 · 3D Force-Graph ────────────────────────────────────────────────
     The hero view. Depth is the whole argument: clusters sit behind and in
     front of each other, so structure that is a hairball in 2D stays readable.
     What it is bad at is precision — you filter it, you do not click into it. */
  function mount3D() {
    var el = document.getElementById("fg3");
    var Graph = (window.ForceGraph3D || window["3d-force-graph"])();
    var data = {
      nodes: B.nodes.map(function (n) { return Object.assign({}, n); }),
      links: B.edges.map(function (e) { return { source: e.from, target: e.to, rel: e.rel, conf: e.conf }; })
    };
    var showLinks = true, showLabels = false, byDeg = false;

    var g = Graph(el)
      .backgroundColor(css("--panel"))
      .graphData(data)
      .nodeId("id")
      .nodeLabel(function (n) { return n.label + " · " + n.kind; })
      .nodeColor(function (n) { return B.colourOf(n.kind); })
      .nodeVal(function (n) { return byDeg ? Math.max(1, B.degree[n.id]) : 3; })
      .nodeOpacity(.95)
      .linkColor(function () { return css("--line2"); })
      /* Confidence, drawn. A relation the extractor was unsure about is a
         thinner, fainter line — the same fact the plan says must never be
         hidden behind a uniform edge. */
      .linkWidth(function (l) { return l.conf * 1.6; })
      .linkOpacity(.5)
      .linkDirectionalParticles(function (l) { return l.conf > .9 ? 2 : 0; })
      .linkDirectionalParticleWidth(1.6)
      /* Fit once the force simulation settles. Without this the graph renders
         at whatever the default camera distance is, which on a 32-node graph is
         a small clump in the middle of a large empty canvas. */
      .onEngineStop(function () {
        if (g.__fitted) return;
        g.__fitted = true;
        g.zoomToFit(800, 60);
      })
      .onNodeClick(function (n) {
        var dist = 90;
        var r = Math.hypot(n.x, n.y, n.z) || 1;
        g.cameraPosition({ x: n.x * (1 + dist / r), y: n.y * (1 + dist / r), z: n.z * (1 + dist / r) },
                         n, 900);
        var links = B.edges.filter(function (e) { return e.from === n.id || e.to === n.id; });
        say("fg-out", "<b>" + n.label + "</b> · " + n.kind + " · source " + n.src +
          "<br>" + n.note + "<br>" + links.length + " relation" + (links.length === 1 ? "" : "s") + ": " +
          links.map(function (e) { return e.rel; }).join(", "));
      });

    document.getElementById("fg-links").addEventListener("click", function () {
      showLinks = !showLinks; this.classList.toggle("on", showLinks);
      g.linkVisibility(showLinks);
      say("fg-out", showLinks ? "Links shown." :
        "Links hidden — <b>cluster structure is clearer without them</b>, which is why the 3D view " +
        "is for shape and the 2D view is for relationships.");
    });
    /* Gated on three actually arriving. It loads as a module, which is deferred
       by definition, so the control stays disabled until the event fires rather
       than throwing on a fast click. */
    var lblBtn = document.getElementById("fg-labels");
    lblBtn.disabled = !window.THREE;
    if (!window.THREE) {
      lblBtn.title = "waiting for three.js";
      window.addEventListener("three:ready", function () {
        lblBtn.disabled = false; lblBtn.title = "";
      });
    }
    lblBtn.addEventListener("click", function () {
      if (!window.THREE) return;
      showLabels = !showLabels; this.classList.toggle("on", showLabels);
      g.nodeThreeObjectExtend(true).nodeThreeObject(showLabels ? function (n) {
        var s = document.createElement("canvas"), c = s.getContext("2d");
        s.width = 256; s.height = 64;
        c.font = "600 22px ui-monospace, monospace";
        c.fillStyle = css("--tx");
        c.textAlign = "center"; c.fillText(n.label.slice(0, 22), 128, 40);
        var tex = new window.THREE.CanvasTexture(s);
        var sp = new window.THREE.Sprite(new window.THREE.SpriteMaterial({ map: tex, transparent: true }));
        sp.scale.set(22, 5.5, 1); sp.position.set(0, 6, 0);
        return sp;
      } : null);
      say("fg-out", showLabels
        ? "Labels on. <b>At 33 nodes this is fine; at 3,000 it is unreadable</b> — which is the real limit of 3D."
        : "Labels off.");
    });
    document.getElementById("fg-scale").addEventListener("click", function () {
      byDeg = !byDeg; this.classList.toggle("on", byDeg);
      g.nodeVal(function (n) { return byDeg ? Math.max(1, B.degree[n.id]) : 3; });
      say("fg-out", byDeg
        ? "Sized by degree. The large nodes are the hubs — <b>Package C2 and the systems</b> — which is the first thing you want to see in an unfamiliar graph."
        : "Uniform size.");
    });
    document.getElementById("fg-fit").addEventListener("click", function () {
      g.zoomToFit(700, 40);
    });

    return { resize: function () { g.width(el.clientWidth).height(el.clientHeight); } };
  }

  /* ── 2 · Cytoscape.js ──────────────────────────────────────────────────
     The analytical view. Real layouts, and real graph algorithms — the reason
     it is the second pick rather than a duplicate of vis-network. */
  function mountCy() {
  var FCOSE = { name: "fcose", animate: true, animationDuration: 700,
                idealEdgeLength: 110, nodeRepulsion: 9000, nodeSeparation: 90,
                randomize: true, quality: "proof", padding: 40 };

    if (window.cytoscapeFcose) window.cytoscape.use(window.cytoscapeFcose);

    var cy = window.cytoscape({
      container: document.getElementById("cy"),
      elements: {
        nodes: B.nodes.map(function (n) {
          return { data: { id: n.id, label: n.label, kind: n.kind, note: n.note, src: n.src,
                           deg: B.degree[n.id] } };
        }),
        edges: B.edges.map(function (e, i) {
          return { data: { id: "e" + i, source: e.from, target: e.to, rel: e.rel, conf: e.conf } };
        })
      },
      style: [
        { selector: "node", style: {
            "background-color": function (n) { return B.colourOf(n.data("kind")); },
            "label": "data(label)", "font-size": 9, "font-family": "ui-monospace, monospace",
            "color": css("--tx2"), "text-valign": "bottom", "text-margin-y": 4,
            "width": function (n) { return 14 + Math.min(22, n.data("deg") * 2.2); },
            "height": function (n) { return 14 + Math.min(22, n.data("deg") * 2.2); },
            "border-width": 0
        }},
        { selector: "edge", style: {
            "width": function (e) { return .6 + e.data("conf") * 2; },
            "line-color": css("--line2"),
            "opacity": function (e) { return .3 + e.data("conf") * .5; },
            "curve-style": "bezier", "target-arrow-shape": "triangle",
            "target-arrow-color": css("--line2"), "arrow-scale": .7
        }},
        { selector: ".dim",  style: { "opacity": .12 } },
        { selector: ".hot",  style: { "border-width": 3, "border-color": css("--sig") } },
        { selector: ".path", style: { "line-color": css("--sig"), "target-arrow-color": css("--sig"),
                                      "width": 4, "opacity": 1 } }
      ],
      /* fcose's spread knob is `idealEdgeLength`, NOT `nodeSeparation` — the
         latter only nudges overlapping nodes apart within a cluster. With the
         defaults, 32 nodes laid out into a 145x74 box and `fit()` then zoomed
         to 7.5x to fill the pane, which is why every node looked enormous and
         blurred. */
      layout: FCOSE
    });

    /* Cytoscape measures its container at construction. The pane is revealed in
       the same tick the graph is built, so layout has already run against a box
       the browser has not laid out yet — the graph renders correctly but scaled
       into a corner. Re-fitting after each layout settles is the fix, and it has
       to be on `layoutstop` rather than once, because switching layout
       re-triggers the same race. */
    cy.on("layoutstop", function () { cy.resize(); cy.fit(undefined, 45); });
    requestAnimationFrame(function () { cy.resize(); cy.fit(undefined, 45); });

    cy.on("tap", "node", function (ev) {
      var n = ev.target;
      cy.elements().removeClass("dim hot path");
      var hood = n.closedNeighborhood();
      cy.elements().difference(hood).addClass("dim");
      n.addClass("hot");
      say("cy-out", "<b>" + n.data("label") + "</b> · " + n.data("kind") + " · " + n.data("src") +
        "<br>" + n.data("note") + "<br>degree " + n.data("deg") +
        " — neighbourhood highlighted, everything else dimmed.");
    });
    cy.on("tap", function (ev) { if (ev.target === cy) cy.elements().removeClass("dim hot path"); });

    [].forEach.call(document.querySelectorAll(".cy-l"), function (b) {
      b.addEventListener("click", function () {
        [].forEach.call(document.querySelectorAll(".cy-l"), function (o) { o.classList.toggle("on", o === b); });
        var name = b.getAttribute("data-l");
        var opts = name === "fcose" ? Object.assign({}, FCOSE)
                                    : { name: name, animate: true, animationDuration: 650, padding: 40 };
        if (name === "breadthfirst") { opts.roots = "#p1"; opts.spacingFactor = 1.1; }
        if (name === "concentric") opts.concentric = function (n) { return n.data("deg"); };
        cy.layout(opts).run();
        say("cy-out", ({
          fcose: "<b>fcose</b> — force-directed with real quality. The default, and usually right.",
          breadthfirst: "<b>Hierarchy</b> rooted at Riyadh Tower. Right when edges mean contains / supersedes.",
          concentric: "<b>Concentric</b>, ringed by degree — hubs in the centre, leaves outside.",
          circle: "<b>Circle</b> — every node equally visible. Good for spotting unexpected density."
        })[name]);
      });
    });

    document.getElementById("cy-path").addEventListener("click", function () {
      cy.elements().removeClass("dim hot path");
      /* A real algorithm, not a drawn line: this is the thing Cytoscape has
         and the others do not, and it is exactly what the Reasoning tab needs
         to replay a retrieval trace. */
      var dj = cy.elements().dijkstra({ root: "#e4", weight: function (e) { return 1 / e.data("conf"); } });
      var path = dj.pathTo(cy.$("#d8"));
      cy.elements().difference(path).addClass("dim");
      path.addClass("path");
      path.nodes().addClass("hot");
      say("cy-out", "<b>Dijkstra</b> from the supplier-delay thread to VO-19, weighted by 1/confidence — " +
        path.nodes().map(function (n) { return n.data("label"); }).join(" → ") +
        "<br>This is a built-in graph algorithm. Every other library here would make you write it.");
    });

    document.getElementById("cy-bet").addEventListener("click", function () {
      cy.elements().removeClass("dim hot path");
      var bc = cy.elements().betweennessCentrality();
      var scored = cy.nodes().map(function (n) { return { n: n, v: bc.betweenness(n) }; })
        .sort(function (a, b) { return b.v - a.v; });
      scored.slice(0, 5).forEach(function (s) { s.n.addClass("hot"); });
      say("cy-out", "<b>Betweenness centrality</b> — the five nodes most traffic flows through: " +
        scored.slice(0, 5).map(function (s) { return s.n.data("label"); }).join(", ") +
        "<br>These are the entities whose removal would most fragment the graph.");
    });

    return { resize: function () { cy.resize(); cy.fit(undefined, 40); } };
  }

  /* ── 3 · AntV G6 ───────────────────────────────────────────────────────
     Its argument is scale, so the demo is scale. At 33 nodes it looks like
     everything else; the Load button is where the difference appears. */
  function mountG6() {
    var host = document.getElementById("g6");
    var G6 = window.G6;
    var current = null;

    function makeData(src) {
      return {
        nodes: src.nodes.map(function (n) {
          return { id: n.id, data: { label: n.label, kind: n.kind },
                   style: { fill: B.colourOf(n.kind), size: 14 + Math.min(20, (B.degree[n.id] || 1) * 2),
                            labelText: src.nodes.length > 300 ? "" : n.label,
                            labelFill: css("--tx3"), labelFontSize: 9, labelPlacement: "bottom" } };
        }),
        edges: src.edges.map(function (e, i) {
          return { id: "g" + i, source: e.from, target: e.to,
                   style: { stroke: css("--line2"), lineWidth: .5 + e.conf * 1.5, strokeOpacity: .5 } };
        })
      };
    }

    function render(src, layout) {
      if (current) { try { current.destroy(); } catch (e) {} }
      var t0 = performance.now();
      current = new G6.Graph({
        container: host,
        autoFit: "view",
        data: makeData(src),
        layout: layout === "radial"
          ? { type: "radial", unitRadius: 90, linkDistance: 120 }
          : { type: "force", linkDistance: 90, preventOverlap: true,
              nodeStrength: -60, clustering: false },
        /* No `renderer` option. G6 v5 has no `G6.Renderer` export — passing one
           throws "is not a constructor" before the graph ever draws. The default
           renderer is the right one anyway; the WebGL path is opt-in through a
           separate plugin package, which is itself a reason its scale advantage
           is further away than it first appears. */
        behaviors: ["drag-canvas", "zoom-canvas", "drag-element"]
      });
      current.render().then(function () {
        var ms = Math.round(performance.now() - t0);
        document.getElementById("g6-perf").textContent =
          src.nodes.length.toLocaleString() + " nodes · first render " + ms + " ms";
        say("g6-out", src.nodes.length > 300
          ? "<b>" + src.nodes.length.toLocaleString() + " synthetic nodes.</b> Labels are dropped " +
            "automatically — at this density individual nodes stop meaning anything and you are " +
            "reading <b>shape</b>. <span class='warn'>This is the honest ceiling of every renderer, " +
            "not just this one.</span>"
          : "The real brain graph, " + src.nodes.length + " nodes. <b>At this size G6 shows no " +
            "advantage over Cytoscape</b> — its case only opens above a few thousand.");
      }).catch(function (e) { fail("g6", "G6", e); });
    }

    render({ nodes: B.nodes, edges: B.edges }, "force");
    document.getElementById("g6-force").addEventListener("click", function () {
      this.classList.add("on"); document.getElementById("g6-radial").classList.remove("on");
      render({ nodes: B.nodes, edges: B.edges }, "force");
    });
    document.getElementById("g6-radial").addEventListener("click", function () {
      this.classList.add("on"); document.getElementById("g6-force").classList.remove("on");
      render({ nodes: B.nodes, edges: B.edges }, "radial");
    });
    var big = false;
    document.getElementById("g6-big").addEventListener("click", function () {
      big = !big; this.classList.toggle("on", big);
      this.textContent = big ? "Back to the real graph" : "Load 3,000 nodes";
      render(big ? B.synthetic(3000) : { nodes: B.nodes, edges: B.edges }, "force");
    });

    return { resize: function () { if (current) try { current.resize(); } catch (e) {} } };
  }

  /* ── 4 · React Flow ────────────────────────────────────────────────────
     The only one whose nodes are DOM, so the only one that can put a citation,
     a snippet and a score *inside* the node. That is its whole case — and the
     same property is its ceiling. */
  function mountRF() {
    var R = window.React, RD = window.ReactDOM, XY = window.ReactFlow || window.XYFlow;
    if (!R || !RD || !XY) throw new Error("React Flow UMD bundle did not expose a global");

    var pick = ["p2", "d1", "c1", "d3", "d8", "e1", "d7", "h1"];
    var scores = { p2:.98, d1:.94, c1:.91, d3:.87, d8:.79, e1:.71, d7:.66, h1:.58 };
    var pos = { p2:[40,150], d1:[290,40], c1:[290,250], d3:[560,40],
                d8:[560,250], e1:[830,40], d7:[830,250], h1:[290,430] };

    function Card(props) {
      var d = props.data;
      var col = d.score >= .85 ? css("--sig") : d.score >= .7 ? css("--warn") : css("--bad");
      return R.createElement("div", { className: "rf-card" },
        R.createElement(XY.Handle, { type: "target", position: XY.Position.Left }),
        R.createElement("div", { className: "t" },
          R.createElement("span", null, d.label),
          R.createElement("span", { className: "v", style: { color: col } }, d.score.toFixed(2))),
        R.createElement("div", { className: "s" }, d.note),
        R.createElement(XY.Handle, { type: "source", position: XY.Position.Right }));
    }

    var nodes = pick.map(function (id) {
      var n = B.byId[id];
      return { id: id, type: "card", position: { x: pos[id][0], y: pos[id][1] },
               data: { label: n.label, note: n.note, score: scores[id] } };
    });
    var edges = B.edges.filter(function (e) {
      return pick.indexOf(e.from) >= 0 && pick.indexOf(e.to) >= 0;
    }).map(function (e, i) {
      return { id: "rf" + i, source: e.from, target: e.to, label: e.rel, animated: e.conf > .9,
               style: { stroke: css("--line2"), strokeWidth: .8 + e.conf * 2 },
               labelStyle: { fill: css("--tx3"), fontSize: 10, fontFamily: "ui-monospace, monospace" } };
    });

    function App() {
      return R.createElement(XY.ReactFlow, {
        nodes: nodes, edges: edges,
        nodeTypes: { card: Card },
        fitView: true, minZoom: .3, maxZoom: 2,
        proOptions: { hideAttribution: false }
      }, R.createElement(XY.Background, { color: css("--line"), gap: 22 }),
         R.createElement(XY.Controls, null));
    }

    var root = RD.createRoot(document.getElementById("rf"));
    root.render(R.createElement(App));
    say("rf-out", "Eight nodes as DOM cards, each carrying its label, note and a relevance score. " +
      "<b>No other library here can do that.</b> The ceiling is the same property: a few hundred " +
      "DOM nodes is comfortable, a few thousand is not, and there is no 3D.");
    return { resize: function () {} };
  }

  /* ── 5 · vis-network ───────────────────────────────────────────────────
     The fastest to a working graph. Physics, dragging and stabilisation with
     almost no configuration — and that really is the whole of it. */
  function mountVis() {
    var vis = window.vis;
    var nodes = new vis.DataSet(B.nodes.map(function (n) {
      return { id: n.id, label: n.label, title: n.note,
               color: { background: B.colourOf(n.kind), border: B.colourOf(n.kind) },
               value: Math.max(1, B.degree[n.id]),
               font: { color: css("--tx2"), size: 11, face: "ui-monospace, monospace" } };
    }));
    var edges = new vis.DataSet(B.edges.map(function (e, i) {
      return { id: "v" + i, from: e.from, to: e.to, label: "",
               width: .5 + e.conf * 2, color: { color: css("--line2"), opacity: .3 + e.conf * .5 },
               arrows: "to" };
    }));
    var net = new vis.Network(document.getElementById("vj"), { nodes: nodes, edges: edges }, {
      nodes: { shape: "dot", scaling: { min: 8, max: 30 } },
      edges: { smooth: { type: "continuous" } },
      physics: { barnesHut: { gravitationalConstant: -6000, springLength: 130 }, stabilization: { iterations: 250 } },
      interaction: { hover: true, tooltipDelay: 150 }
    });
    net.on("click", function (p) {
      if (!p.nodes.length) return;
      var n = B.byId[p.nodes[0]];
      say("vj-out", "<b>" + n.label + "</b> · " + n.kind + " · " + n.src + "<br>" + n.note);
    });
    document.getElementById("vj-phys").addEventListener("click", function () {
      var on = !this.classList.contains("on");
      this.classList.toggle("on", on);
      document.getElementById("vj-hier").classList.remove("on");
      net.setOptions({ physics: { enabled: on }, layout: { hierarchical: false } });
      say("vj-out", on ? "Physics on — drag a node and the rest settle." : "Physics frozen.");
    });
    document.getElementById("vj-hier").addEventListener("click", function () {
      this.classList.add("on");
      document.getElementById("vj-phys").classList.remove("on");
      net.setOptions({ layout: { hierarchical: { direction: "UD", sortMethod: "directed", levelSeparation: 110 } } });
      say("vj-out", "Hierarchical layout. <b>Notice what is missing</b> — no compound grouping, no " +
        "path finding, no centrality. Everything vis-network does, Cytoscape also does.");
    });
    return { resize: function () { net.redraw(); net.fit(); } };
  }

  window.addEventListener("resize", function () {
    Object.keys(built).forEach(function (k) {
      if (built[k] && built[k].resize) built[k].resize();
    });
  });

  build("fg3");
})();
