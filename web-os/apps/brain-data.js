/**
 * One brain graph, shared by all five renderers.
 *
 * Defined once on purpose. A comparison where each library ships its own demo
 * data is a comparison of demo data — the only way to see what a library does
 * differently is to give them all the same thing to draw.
 *
 * Shape mirrors what the real service will return from `GET /graph`, so
 * swapping this file for a fetch is the whole integration:
 *
 *   node  {id, kind, label, note, src}
 *   edge  {from, to, rel, conf}
 *
 * `conf` is the extraction confidence. An LLM-extracted relation is a claim
 * with a probability, not a fact, and every renderer below is asked to show
 * that — weak edges drawn thinner and paler. A graph that looks equally certain
 * about everything is the failure mode this field exists to prevent.
 *
 * The content is an illustrative construction-project graph, not data from any
 * real project.
 */
window.BRAIN = (function () {
  "use strict";

  var N = [
    /* --- projects and packages --- */
    ["p1",  "project",  "Riyadh Tower",        "The programme everything below hangs from.", "P6"],
    ["p2",  "project",  "Package C2 · facade", "1,842 activities, baseline r7.", "P6"],
    ["p3",  "project",  "Package D · MEP",     "Runs behind C2 and depends on its handover dates.", "P6"],

    /* --- documents --- */
    ["d1",  "doc",      "Spec SP-114 r3",      "Facade specification. Cladding, fixings, fire performance.", "Docs"],
    ["d2",  "doc",      "Drawing FA-2201 r4",  "Cladding setting-out. Superseded by r5 on the north face.", "Docs"],
    ["d3",  "doc",      "Subcontract GC-8",    "Clause 8.4 sets liquidated damages and the cap.", "Docs"],
    ["d4",  "doc",      "PO 4500219871",       "Al-Yamama · cladding panels. 4 of 6 lines received.", "SAP"],
    ["d5",  "doc",      "Baseline r7",         "The schedule everything is measured against.", "P6"],
    ["d6",  "doc",      "Method statement MS-12","Installation sequence for the revised fixings.", "Docs"],
    ["d7",  "doc",      "Fire test report FT-9","Third-party test supporting the rev. B build-up.", "Docs"],
    ["d8",  "doc",      "VO-19",               "Variation order, priced, not yet signed.", "Docs"],
    ["d9",  "doc",      "Rate card 2026",      "Standby and labour rates the exposure model uses.", "SAP"],

    /* --- decisions --- */
    ["c1",  "decision", "Cladding rev. B",     "Current build-up. Supersedes rev. A.", "Docs"],
    ["c2",  "decision", "Cladding rev. A",     "Superseded. Still referenced by older drawings.", "Docs"],
    ["c3",  "decision", "Resequence north face","Taken to recover float after the rev. B change.", "Mail"],
    ["c4",  "decision", "Hold MEP first fix",  "Consequence of the resequence.", "Mail"],

    /* --- people --- */
    ["h1",  "person",   "Engineering Manager", "Approved rev. B.", "Directory"],
    ["h2",  "person",   "QS Lead",             "Owns the commercial position on VO-19.", "Directory"],
    ["h3",  "person",   "Site Engineer",       "Raised RFI-88.", "Directory"],
    ["h4",  "person",   "Contracts Manager",   "Signs variations above the threshold.", "Directory"],
    ["h5",  "person",   "Facade Consultant",   "External. Authored the fire test commentary.", "Directory"],

    /* --- organisations --- */
    ["o1",  "org",      "Al-Yamama Steel",     "Cladding supplier on PO 4500219871.", "SAP"],
    ["o2",  "org",      "Test house",          "Issued FT-9.", "Docs"],

    /* --- standards --- */
    ["s1",  "standard", "SBC 201 · fire",      "Governs the facade build-up.", "Library"],
    ["s2",  "standard", "SBC 301 · loading",   "Wind loading on the fixings.", "Library"],

    /* --- email threads --- */
    ["e1",  "email",    "RFI-88 · cladding",   "Asks which fixing centres apply after rev. B.", "Mail"],
    ["e2",  "email",    "VO-19 pricing",       "Commercial thread on the variation.", "Mail"],
    ["e3",  "email",    "Fire compliance",     "Consultant confirming FT-9 covers rev. B.", "Mail"],
    ["e4",  "email",    "Delivery slippage",   "Supplier flagging a two-week panel delay.", "Mail"],

    /* --- systems --- */
    ["y1",  "system",   "Primavera P6",        "Schedule of record.", "System"],
    ["y2",  "system",   "SAP S/4HANA",         "Commitments and receipts.", "System"],
    ["y3",  "system",   "Mail",                "Correspondence source.", "System"]
  ].map(function (r) {
    return { id: r[0], kind: r[1], label: r[2], note: r[3], src: r[4] };
  });

  var E = [
    ["p1","p2","contains",1],      ["p1","p3","contains",1],
    ["p2","d1","specified by",.96], ["p2","d5","scheduled in",1],
    ["p2","d3","governed by",.93],  ["p2","d4","committed by",.9],
    ["d1","c1","current revision",.97], ["c1","c2","supersedes",.99],
    ["c1","h1","approved by",.95],  ["c1","d6","implemented by",.86],
    ["d1","s1","must satisfy",.94], ["d1","s2","must satisfy",.88],
    ["c1","d7","evidenced by",.91], ["d7","o2","issued by",.97],
    ["d7","h5","reviewed by",.72],  ["e3","d7","discusses",.83],
    ["d4","o1","supplied by",.99],  ["e4","o1","from",.9],
    ["e4","c3","triggered",.64],    ["c3","p2","affects",.88],
    ["c3","c4","causes",.79],       ["c4","p3","affects",.85],
    ["d3","d8","priced under",.9],  ["d8","h2","owned by",.93],
    ["d8","h4","signed by",.7],     ["e2","d8","discusses",.95],
    ["e1","c1","questions",.81],    ["e1","h3","raised by",.97],
    ["e1","d2","references",.89],   ["d2","c2","drawn for",.75],
    ["d8","d9","uses rates",.68],   ["p2","d9","exposure from",.6],
    ["y1","d5","source of",1],      ["y1","p2","source of",1],
    ["y2","d4","source of",1],      ["y3","e1","source of",1],
    ["y3","e2","source of",1],      ["y3","e3","source of",1],
    ["y3","e4","source of",1],      ["h1","h3","manages",.66],
    ["h2","h4","reports to",.71],   ["p2","c1","built to",.92]
  ].map(function (r) {
    return { from: r[0], to: r[1], rel: r[2], conf: r[3] };
  });

  var COLOUR = {
    project:"--k-project", doc:"--k-doc", decision:"--k-decision",
    person:"--k-person", org:"--k-org", standard:"--k-standard", email:"--k-email"
  };

  function css(v) {
    return getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  }
  function colourOf(kind) { return css(COLOUR[kind] || "--k-doc"); }

  /* Degree, computed once — several renderers size nodes by it, and a node's
     degree is one of the few honest signals available without running a
     centrality algorithm. */
  var deg = {};
  N.forEach(function (n) { deg[n.id] = 0; });
  E.forEach(function (e) { deg[e.from]++; deg[e.to]++; });

  /** A synthetic graph, for the one demo whose point is scale. */
  function synthetic(count) {
    var nodes = [], edges = [], kinds = Object.keys(COLOUR);
    var seed = 1337;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (var i = 0; i < count; i++) {
      nodes.push({ id: "s" + i, kind: kinds[i % kinds.length], label: "n" + i, note: "", src: "synthetic" });
    }
    for (var j = 0; j < count * 1.3; j++) {
      var a = Math.floor(rnd() * count), b = Math.floor(rnd() * count);
      if (a !== b) edges.push({ from: "s" + a, to: "s" + b, rel: "", conf: .5 + rnd() * .5 });
    }
    return { nodes: nodes, edges: edges };
  }

  return {
    nodes: N, edges: E, degree: deg,
    colourOf: colourOf, kinds: Object.keys(COLOUR),
    byId: N.reduce(function (m, n) { m[n.id] = n; return m; }, {}),
    synthetic: synthetic
  };
})();
