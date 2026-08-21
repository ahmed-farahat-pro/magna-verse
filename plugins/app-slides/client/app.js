/* Slides — the browser half of @magna/app-slides.
 *
 * Served by the OS from this package's own directory at
 * /desktop/plugins/slides/app.js. Nothing is copied or bundled, so removing the
 * plugin removes the route with it.
 *
 * Everything goes through the host API handed to mount(): no fetch to /api, no
 * knowledge of sessions, no direct storage. That is what makes the app
 * replaceable and its activity visible to Brain.
 *
 * The palette comes from ./themes.js, which the host half imports too. One
 * definition rather than two that agree today — see that file for why.
 */

import { THEMES, themeOf, paletteFor, BACKGROUNDS, normHex } from "./themes.js";

export const manifest = { id: "slides", name: "Slides" };

const LAYOUTS = [
  { id: "bullets",    label: "Bullets" },
  { id: "title",      label: "Title" },
  { id: "section",    label: "Section" },
  { id: "quote",      label: "Quote" },
  { id: "two-col",    label: "Two columns" },
  { id: "image-text", label: "Image + text" },
  { id: "full-bleed", label: "Full-bleed quote" },
];

/* Which layouts show which editors. The stage builder and the sync-back both
   read this, so a layout cannot render a field that sync ignores — the bug
   where a bullet you typed vanished on the next render. */
const SHAPE = {
  bullets:      { bullets: true },
  title:        { sub: true },
  section:      { bullets: true },
  quote:        { sub: true, quote: true },
  "two-col":    { bullets: true, bullets2: true },
  "image-text": { bullets: true, image: true },
  "full-bleed": { sub: true, quote: true, image: true },
};

/* The picture has to survive a 1 MB request body (readBody's default in the
   OS) with room for the rest of the message, and the host refuses over 640 KB.
   Aim under that here so the user gets a resized image rather than a refusal. */
const IMAGE_BUDGET = 600 * 1024;

export function mount(host, root, win) {
  root.innerHTML = "";
  /* Never assign root.className: this element is the Console's own window body
     and its class is what positions it below the title bar. Styling is scoped
     by the data-mv-app attribute the OS stamps here, so no class is needed. */

  const style = document.createElement("style");
  /* Every selector is scoped under the attribute. An unscoped `.thumb` would
     land in the same global sheet as the Console's own rules and win or lose by
     load order — the Brain plugin's layout collapsed exactly this way.
     Every colour carries a literal fallback, because the theme variables are
     defined in the theme stylesheets and are undefined before one applies. */
  style.textContent = `
[data-mv-app="slides"]{display:flex;flex-direction:column;height:100%;font-size:14px;min-height:0}
[data-mv-app="slides"] .sl-bar{display:flex;align-items:center;gap:6px;padding:7px 10px;flex:none;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));flex-wrap:wrap}
[data-mv-app="slides"] .sl-bar.two{padding-top:0}
[data-mv-app="slides"] .sl-bar button{min-height:30px;padding:0 10px;font:inherit;font-size:12.5px;
  border-radius:8px;border:1px solid var(--glass-line-2, rgba(255,255,255,.14));cursor:pointer;
  background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #c6cad2)}
[data-mv-app="slides"] .sl-bar button:hover:not(:disabled){color:var(--tx, #fff);
  background:var(--glass-3, rgba(255,255,255,.10))}
[data-mv-app="slides"] .sl-bar button:disabled{opacity:.4;cursor:default}
[data-mv-app="slides"] .sl-bar button.primary{background:var(--accent, #3b82f6);border-color:transparent;color:#fff}
[data-mv-app="slides"] .sl-bar button[aria-pressed="true"]{border-color:var(--accent, #3b82f6);
  color:var(--tx, #fff)}
[data-mv-app="slides"] .sl-sp{flex:1}
[data-mv-app="slides"] .sl-count{font-size:12px;color:var(--tx-3, #9aa1ad);
  font-variant-numeric:tabular-nums;min-width:52px;text-align:center}
[data-mv-app="slides"] .sl-deck{font:inherit;font-size:13px;font-weight:600;background:transparent;
  border:1px solid transparent;color:var(--tx, #fff);padding:4px 6px;border-radius:7px;max-width:220px}
[data-mv-app="slides"] .sl-deck:hover{border-color:var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="slides"] .sl-deck:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="slides"] select.sl-sel{font:inherit;font-size:12.5px;padding:5px 8px;border-radius:8px;
  background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #c6cad2);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="slides"] .sl-lbl{font-size:11px;color:var(--tx-4, #6d7480);text-transform:uppercase;
  letter-spacing:.06em}
/* Where the deck actually lives. Small, permanent, and never a guess: it is
   read from the host, because "my deck is not on my other laptop" and "this
   deployment has no database" look identical from in here. */
[data-mv-app="slides"] .sl-store{font-size:11px;color:var(--tx-4, #6d7480);border-radius:999px;
  padding:3px 9px;border:1px solid var(--glass-line, rgba(255,255,255,.11));white-space:nowrap}
[data-mv-app="slides"] .sl-store.warn{color:var(--fail, #f26d6d);border-color:var(--fail, #f26d6d)}
[data-mv-app="slides"] .sl-swatch{width:12px;height:12px;border-radius:3px;flex:none;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}

[data-mv-app="slides"] .sl-body{flex:1;display:flex;min-height:0}
[data-mv-app="slides"] .sl-side{width:200px;flex:none;overflow-y:auto;padding:8px;display:flex;
  flex-direction:column;gap:6px;border-right:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="slides"] .sl-thumb{display:flex;gap:8px;align-items:flex-start;text-align:left;width:100%;
  padding:8px;border-radius:9px;cursor:grab;font:inherit;
  border:1px solid var(--glass-line, rgba(255,255,255,.11));
  background:var(--glass-1, rgba(255,255,255,.03));color:var(--tx-2, #c6cad2)}
[data-mv-app="slides"] .sl-thumb:hover{background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="slides"] .sl-thumb[aria-current="true"]{border-color:var(--accent, #3b82f6);
  background:var(--glass-3, rgba(255,255,255,.09));color:var(--tx, #fff)}
[data-mv-app="slides"] .sl-thumb.drag{opacity:.35;cursor:grabbing}
/* The drop line is a shadow rather than a border so the thumbnail does not
   change height as it passes under the pointer — a list that reflows while you
   are dragging over it is a list you cannot aim at. */
[data-mv-app="slides"] .sl-thumb[data-drop="before"]{box-shadow:0 -2px 0 0 var(--accent, #3b82f6)}
[data-mv-app="slides"] .sl-thumb[data-drop="after"]{box-shadow:0 2px 0 0 var(--accent, #3b82f6)}
[data-mv-app="slides"] .sl-n{font-size:11px;color:var(--tx-4, #6d7480);font-variant-numeric:tabular-nums;
  min-width:14px;padding-top:2px}
[data-mv-app="slides"] .sl-tbox{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
[data-mv-app="slides"] .sl-tt{font-size:12px;line-height:1.35;overflow:hidden;
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
[data-mv-app="slides"] .sl-trow{display:flex;align-items:center;gap:5px}
[data-mv-app="slides"] .sl-tag{font-size:10px;color:var(--tx-4, #6d7480);text-transform:uppercase;
  letter-spacing:.06em}
[data-mv-app="slides"] .sl-pin{font-size:10px;color:var(--tx-4, #6d7480)}

[data-mv-app="slides"] .sl-main{flex:1;display:flex;flex-direction:column;min-width:0;overflow-y:auto}
[data-mv-app="slides"] .sl-stage{flex:1;padding:20px;display:flex;min-height:0}
[data-mv-app="slides"] .sl-notes{flex:none;padding:10px 20px 16px;display:flex;flex-direction:column;gap:6px}
[data-mv-app="slides"] .sl-notes label{font-size:11px;text-transform:uppercase;letter-spacing:.06em;
  color:var(--tx-4, #6d7480)}
[data-mv-app="slides"] .sl-notes textarea{font:inherit;font-size:13px;line-height:1.55;resize:vertical;
  min-height:52px;padding:9px 11px;border-radius:9px;background:var(--glass-1, rgba(255,255,255,.03));
  color:var(--tx-2, #c6cad2);border:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="slides"] .sl-notes textarea:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="slides"] .sl-empty{padding:20px;color:var(--tx-4, #6d7480);line-height:1.6}
[data-mv-app="slides"] .sl-err{color:var(--fail, #f26d6d)}

/* ---- the outline view --------------------------------------------------
   One textarea holding the whole deck. It replaces the stage rather than
   sitting beside it: the point is to stop thinking about one slide. */
[data-mv-app="slides"] .sl-outline{flex:1;display:flex;flex-direction:column;gap:8px;padding:16px 20px;
  min-height:0}
[data-mv-app="slides"] .sl-outline textarea{flex:1;min-height:220px;resize:none;padding:14px 16px;
  font:inherit;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;
  line-height:1.65;tab-size:2;border-radius:11px;
  background:var(--glass-1, rgba(255,255,255,.03));color:var(--tx-2, #c6cad2);
  border:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="slides"] .sl-outline textarea:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="slides"] .sl-orow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
[data-mv-app="slides"] .sl-hint{font-size:11.5px;color:var(--tx-4, #6d7480);line-height:1.7}
[data-mv-app="slides"] .sl-hint code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  color:var(--tx-3, #9aa1ad)}

/* ---- a painted slide ---------------------------------------------------
   One renderer, three places: the editor card, present mode, and the presenter
   view's next-slide preview. The six custom properties come from the theme, so
   what the editor shows is what the export writes. */
[data-mv-app="slides"] .sl-paint{flex:1;border-radius:14px;padding:38px 42px;display:flex;
  flex-direction:column;gap:20px;justify-content:center;min-height:240px;position:relative;
  overflow:hidden;background:var(--bg, #0e1013);color:var(--body, #c6cad2)}
[data-mv-app="slides"] .sl-paint.title{align-items:center;text-align:center}
[data-mv-app="slides"] .sl-paint .h{font-size:30px;line-height:1.18;font-weight:650;
  color:var(--ink, #fff);text-wrap:balance;outline:0}
[data-mv-app="slides"] .sl-paint.title .h{font-size:38px}
[data-mv-app="slides"] .sl-paint.section .h{border-left:5px solid var(--accent, #3b82f6);padding-left:18px}
[data-mv-app="slides"] .sl-paint.quote .h,[data-mv-app="slides"] .sl-paint.full-bleed .h{
  font-style:italic;font-size:26px;line-height:1.32}
[data-mv-app="slides"] .sl-paint.quote .h{border-left:3px solid var(--accent, #3b82f6);padding-left:20px}
[data-mv-app="slides"] .sl-paint .sub{font-size:16px;line-height:1.6;color:var(--muted, #9aa1ad);outline:0}
[data-mv-app="slides"] .sl-paint .sub.attrib::before{content:"\\2014\\00a0"}
[data-mv-app="slides"] .sl-paint .pts{list-style:none;display:flex;flex-direction:column;gap:10px;margin:0;
  padding:0}
[data-mv-app="slides"] .sl-paint .pts li{position:relative;padding-left:30px;display:flex;gap:8px;
  align-items:flex-start;font-size:16px;line-height:1.6;color:var(--body, #c6cad2)}
[data-mv-app="slides"] .sl-paint .pts li::before{content:"";position:absolute;left:6px;top:.62em;width:7px;
  height:7px;border-radius:2px;background:var(--accent, #3b82f6)}
[data-mv-app="slides"] .sl-paint .b{flex:1;outline:0;min-width:0}
[data-mv-app="slides"] .sl-paint .cols{display:grid;grid-template-columns:1fr 1fr;gap:26px;align-items:start}
[data-mv-app="slides"] .sl-paint .split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);
  gap:26px;align-items:center}
[data-mv-app="slides"] .sl-paint .side{display:flex;flex-direction:column;gap:16px;min-width:0}
[data-mv-app="slides"] .sl-paint .pic{width:100%;max-height:46vh;object-fit:cover;border-radius:11px;
  display:block;border:1px solid var(--rule, #23262c)}
[data-mv-app="slides"] .sl-paint .picwrap{position:relative;min-width:0}
[data-mv-app="slides"] .sl-paint .ph{aspect-ratio:4/3;border-radius:11px;display:flex;align-items:center;
  justify-content:center;font-size:12px;color:var(--muted, #9aa1ad);
  border:1px dashed var(--rule, #23262c);background:rgba(128,128,128,.10)}
[data-mv-app="slides"] .sl-paint .picbtns{position:absolute;left:8px;bottom:8px;display:flex;gap:6px}
[data-mv-app="slides"] .sl-paint .picbtns button{font:inherit;font-size:11.5px;padding:4px 9px;
  border-radius:7px;cursor:pointer;border:1px solid rgba(255,255,255,.22);
  background:rgba(12,14,18,.72);color:#fff}
[data-mv-app="slides"] .sl-paint.full-bleed{padding:0;justify-content:stretch;align-items:stretch}
[data-mv-app="slides"] .sl-paint.full-bleed .fb{position:absolute;inset:0;width:100%;height:100%;
  object-fit:cover}
[data-mv-app="slides"] .sl-paint.full-bleed .fbin{position:relative;flex:1;display:flex;
  flex-direction:column;justify-content:flex-end;gap:14px;padding:34px 38px}
[data-mv-app="slides"] .sl-paint.fbimg .fbin{color:#fff;
  background:linear-gradient(to top,rgba(0,0,0,.82),rgba(0,0,0,.30) 62%,rgba(0,0,0,.06))}
[data-mv-app="slides"] .sl-paint.fbimg .h,[data-mv-app="slides"] .sl-paint.fbimg .sub{color:#fff}
[data-mv-app="slides"] .sl-paint .h:empty::before,[data-mv-app="slides"] .sl-paint .b:empty::before,
[data-mv-app="slides"] .sl-paint .sub:empty::before{content:attr(data-ph);color:var(--muted, #9aa1ad);
  opacity:.7}
[data-mv-app="slides"] .sl-x{border:0;background:transparent;color:var(--muted, #9aa1ad);cursor:pointer;
  font:inherit;font-size:15px;line-height:1;padding:2px 6px;border-radius:6px;opacity:0;flex:none}
[data-mv-app="slides"] .sl-paint li:hover .sl-x,[data-mv-app="slides"] .sl-x:focus{opacity:1}
[data-mv-app="slides"] .sl-x:hover{color:var(--fail, #f26d6d);background:rgba(128,128,128,.18)}
[data-mv-app="slides"] .sl-add{align-self:flex-start;border:1px dashed var(--rule, #23262c);
  background:transparent;color:var(--muted, #9aa1ad);font:inherit;font-size:12.5px;padding:5px 11px;
  border-radius:8px;cursor:pointer}
[data-mv-app="slides"] .sl-add:hover{color:var(--ink, #fff);border-color:var(--accent, #3b82f6)}

/* The next-slide preview. Same renderer, fixed small type — scaling with a
   transform would blur the text, and this is the panel a presenter reads. */
[data-mv-app="slides"] .sl-mini .sl-paint{min-height:0;padding:16px 18px;gap:9px;border-radius:10px}
[data-mv-app="slides"] .sl-mini .sl-paint .h{font-size:15px;line-height:1.25}
[data-mv-app="slides"] .sl-mini .sl-paint.title .h{font-size:17px}
[data-mv-app="slides"] .sl-mini .sl-paint.quote .h,
[data-mv-app="slides"] .sl-mini .sl-paint.full-bleed .h{font-size:14px}
[data-mv-app="slides"] .sl-mini .sl-paint .pts{gap:5px}
[data-mv-app="slides"] .sl-mini .sl-paint .pts li{font-size:11.5px;padding-left:16px;line-height:1.45}
[data-mv-app="slides"] .sl-mini .sl-paint .pts li::before{width:4px;height:4px;left:3px}
[data-mv-app="slides"] .sl-mini .sl-paint .sub{font-size:11.5px}
[data-mv-app="slides"] .sl-mini .sl-paint .cols,[data-mv-app="slides"] .sl-mini .sl-paint .split{gap:12px}
[data-mv-app="slides"] .sl-mini .sl-paint .pic{max-height:110px}
[data-mv-app="slides"] .sl-mini .sl-paint .fbin{padding:14px 16px}

/* ---- present mode ------------------------------------------------------
   Fixed to the viewport rather than the window, because a deck shown at window
   size is not a presentation. Escape and the on-screen Close both leave, so
   there is always a way out without a keyboard.

   NOTE the selector shape: this element is appended to document.body and
   carries data-mv-app ITSELF, so it needs [data-mv-app="slides"].sl-present.
   A descendant selector never matches it. That bug shipped once. */
[data-mv-app="slides"].sl-present{position:fixed;inset:0;z-index:400;background:#07090c;color:#e8eaee;
  display:flex;flex-direction:column}
[data-mv-app="slides"].sl-present .sl-pbody{flex:1;display:flex;min-height:0;gap:0}
[data-mv-app="slides"].sl-present .sl-pstage{flex:1;min-width:0;display:flex;padding:0}
[data-mv-app="slides"].sl-present .sl-pstage .sl-paint{border-radius:0;padding:8vh 9vw;min-height:0}
[data-mv-app="slides"].sl-present .sl-pstage .sl-paint .h{font-size:clamp(30px,4vw,52px)}
[data-mv-app="slides"].sl-present .sl-pstage .sl-paint.title .h{font-size:clamp(38px,5.4vw,72px)}
[data-mv-app="slides"].sl-present .sl-pstage .sl-paint.quote .h,
[data-mv-app="slides"].sl-present .sl-pstage .sl-paint.full-bleed .h{font-size:clamp(26px,3.6vw,46px)}
[data-mv-app="slides"].sl-present .sl-pstage .sl-paint .pts li{font-size:clamp(17px,1.8vw,25px);gap:0}
[data-mv-app="slides"].sl-present .sl-pstage .sl-paint .sub{font-size:clamp(16px,1.7vw,23px)}
[data-mv-app="slides"].sl-present .sl-pstage .sl-paint .pic{max-height:62vh}

/* The presenter panel. Deliberately not themed with the deck: it is the
   operator's console, not part of the presentation, and giving it the deck's
   own Paper palette in a dark room would put a white slab beside the screen. */
[data-mv-app="slides"].sl-present .sl-pside{width:min(38vw,420px);flex:none;display:flex;
  flex-direction:column;gap:12px;padding:18px;background:#0b0d10;border-left:1px solid #23262c;
  overflow-y:auto}
[data-mv-app="slides"].sl-present .sl-plab{font-size:11px;text-transform:uppercase;letter-spacing:.08em;
  color:#6d7480;display:flex;align-items:center;justify-content:space-between;gap:8px}
[data-mv-app="slides"].sl-present .sl-mini{border-radius:10px;overflow:hidden;display:flex;
  border:1px solid #23262c;min-height:120px}
[data-mv-app="slides"].sl-present .sl-pnone{padding:22px 16px;color:#6d7480;font-size:12.5px;
  border:1px dashed #23262c;border-radius:10px;text-align:center}
[data-mv-app="slides"].sl-present .sl-pnotes{flex:1;font-size:14.5px;color:#c6cad2;line-height:1.62;
  white-space:pre-wrap;overflow-y:auto;min-height:70px}
[data-mv-app="slides"].sl-present .sl-pnotes.none{color:#4e555f;font-style:italic}
[data-mv-app="slides"].sl-present .sl-clock{font-variant-numeric:tabular-nums;font-size:26px;
  color:#e8eaee;letter-spacing:.02em}
[data-mv-app="slides"].sl-present .sl-pfoot{flex:none;display:flex;align-items:center;gap:10px;
  padding:10px 18px;border-top:1px solid #23262c;background:#0b0d10}
[data-mv-app="slides"].sl-present .sl-pfoot button{min-height:30px;padding:0 12px;font:inherit;
  font-size:12.5px;border-radius:8px;border:1px solid #2b2f36;background:#15181d;color:#c6cad2;
  cursor:pointer}
[data-mv-app="slides"].sl-present .sl-pfoot button:hover:not(:disabled){color:#fff;background:#1d2127}
[data-mv-app="slides"].sl-present .sl-pfoot button:disabled{opacity:.4;cursor:default}
[data-mv-app="slides"].sl-present .sl-pfoot button[aria-pressed="true"]{border-color:#3b82f6;color:#fff}
[data-mv-app="slides"].sl-present .sl-pn{font-size:12px;color:#6d7480;font-variant-numeric:tabular-nums}
[data-mv-app="slides"].sl-present .sl-pkeys{font-size:11px;color:#4e555f}
@media (max-width:900px){[data-mv-app="slides"].sl-present .sl-pside{display:none}}
@media (prefers-reduced-motion:reduce){[data-mv-app="slides"] *{transition:none!important}}
  `;
  root.appendChild(style);

  /* ---- state -------------------------------------------------------------
     `deck` is the authoritative copy while the window is open. Saves send the
     whole thing, which is why the poll below refuses to run while dirty. */
  let decks = [];
  let deck = null;
  let cur = 0;
  let dirty = false;
  let saving = false;
  let presenting = false;
  let outlining = false;
  let busy = false;

  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const themeNow = () => themeOf(deck ? deck.theme : null);
  const slideNow = () => (deck && deck.slides[cur]) || null;

  /* ---- chrome ----------------------------------------------------------- */
  const btn = (label, cls, title) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (cls) b.className = cls;
    if (title) b.title = title;
    return b;
  };
  const sel = (label) => {
    const s = document.createElement("select");
    s.className = "sl-sel";
    s.setAttribute("aria-label", label);
    return s;
  };
  const opt = (v, l) => {
    const o = document.createElement("option");
    o.value = v; o.textContent = l;
    return o;
  };

  const bar1 = document.createElement("div");
  bar1.className = "sl-bar";
  const deckSel = sel("Deck");
  const deckName = document.createElement("input");
  deckName.className = "sl-deck";
  deckName.setAttribute("aria-label", "Deck title");
  const bNew = btn("New deck");
  const themeSel = sel("Deck theme");
  for (const t of THEMES) themeSel.appendChild(opt(t.id, t.label));
  const themeChip = document.createElement("span");
  themeChip.className = "sl-swatch";
  const storeTag = document.createElement("span");
  storeTag.className = "sl-store";
  storeTag.textContent = "checking where decks are kept…";
  const sp1 = document.createElement("span");
  sp1.className = "sl-sp";
  const themeLbl = document.createElement("span");
  themeLbl.className = "sl-lbl";
  themeLbl.textContent = "Theme";
  bar1.append(deckSel, deckName, bNew, sp1, themeLbl, themeChip, themeSel, storeTag);

  const bar2 = document.createElement("div");
  bar2.className = "sl-bar two";
  const bPrev = btn("‹", null, "Previous slide");
  const bNext = btn("›", null, "Next slide");
  const counter = document.createElement("span");
  counter.className = "sl-count";
  const layoutSel = sel("Slide layout");
  for (const l of LAYOUTS) layoutSel.appendChild(opt(l.id, l.label));
  const bgSel = sel("Slide background");
  const bAdd = btn("Add", null, "Add a slide after this one");
  const bDup = btn("Duplicate", null, "Duplicate this slide (Ctrl-D)");
  const bDel = btn("Delete", null, "Delete this slide");
  const bOutline = btn("Outline", null, "Edit the whole deck as text");
  bOutline.setAttribute("aria-pressed", "false");
  const bExport = btn("Export");
  const bPresent = btn("Present", "primary");
  const sp2 = document.createElement("span");
  sp2.className = "sl-sp";
  const bgLbl = document.createElement("span");
  bgLbl.className = "sl-lbl";
  bgLbl.textContent = "Background";
  bar2.append(bPrev, counter, bNext, layoutSel, bgLbl, bgSel, bAdd, bDup, bDel,
              sp2, bOutline, bExport, bPresent);

  /* Two hidden inputs. The file one never leaves the machine — it is read with
     FileReader and drawn to a canvas, so a picture becomes a data URL here and
     no request is made for it anywhere, ever. */
  const filePick = document.createElement("input");
  filePick.type = "file";
  filePick.accept = "image/png,image/jpeg,image/webp,image/gif";
  filePick.style.display = "none";
  const colourPick = document.createElement("input");
  colourPick.type = "color";
  colourPick.style.display = "none";
  colourPick.setAttribute("aria-label", "Custom slide background");

  const bodyEl = document.createElement("div");
  bodyEl.className = "sl-body";
  const side = document.createElement("div");
  side.className = "sl-side";
  side.setAttribute("role", "list");
  side.setAttribute("aria-label", "Slides");
  const main = document.createElement("div");
  main.className = "sl-main";
  bodyEl.append(side, main);

  const stage = document.createElement("div");
  stage.className = "sl-stage";
  const notesWrap = document.createElement("div");
  notesWrap.className = "sl-notes";
  const notesLabel = document.createElement("label");
  notesLabel.textContent = "Speaker notes — never shown on the slide";
  const notes = document.createElement("textarea");
  notes.id = "sl-notes-" + (win && win.id ? win.id : "0");
  notesLabel.setAttribute("for", notes.id);
  notesWrap.append(notesLabel, notes);

  /* The outline view, built once and swapped in for the stage. */
  const outlineWrap = document.createElement("div");
  outlineWrap.className = "sl-outline";
  const outlineArea = document.createElement("textarea");
  outlineArea.setAttribute("aria-label", "The whole deck as text");
  outlineArea.spellcheck = false;
  const outlineRow = document.createElement("div");
  outlineRow.className = "sl-orow";
  const bApply = btn("Apply to deck", "primary");
  const bReload = btn("Discard changes");
  const outlineMsg = document.createElement("span");
  outlineMsg.className = "sl-hint";
  outlineRow.append(bApply, bReload, outlineMsg);
  const outlineHint = document.createElement("p");
  outlineHint.className = "sl-hint";
  outlineHint.innerHTML =
    "<code>#</code> deck title · <code>@theme</code> palette · " +
    "<code>##</code> a slide, with an optional <code>[layout]</code> · " +
    "<code>-</code> bullet · <code>|</code> right column · " +
    "<code>&gt;</code> speaker notes · <code>@bg</code> background · " +
    "<code>@image</code> keeps a picture with its slide — delete the line to drop it. " +
    "Applying replaces every slide.";
  outlineWrap.append(outlineArea, outlineRow, outlineHint);

  main.append(stage, notesWrap);
  root.append(bar1, bar2, bodyEl, filePick, colourPick);

  /* ---- painting a slide --------------------------------------------------
     One renderer for the editor card, present mode and the next-slide preview.
     `edit` adds the contenteditable fields and the affordances; without it the
     output is exactly what the export produces, which is the point — the
     preview and the file cannot disagree about what a layout looks like. */

  function applyPalette(el, slide, theme) {
    const p = paletteFor(theme, slide);
    el.style.setProperty("--bg", p.bg);
    el.style.setProperty("--ink", p.ink);
    el.style.setProperty("--body", p.body);
    el.style.setProperty("--muted", p.muted);
    el.style.setProperty("--accent", p.accent);
    el.style.setProperty("--rule", p.rule);
    return p;
  }

  function editable(cls, text, ph, field, index) {
    const el = document.createElement("div");
    el.className = cls;
    el.contentEditable = "true";
    el.setAttribute("role", "textbox");
    el.dataset.ph = ph;
    el.dataset.f = field;
    if (index != null) el.dataset.i = String(index);
    el.setAttribute("aria-label", ph);
    el.textContent = text || "";
    el.addEventListener("input", () => { dirty = true; });
    return el;
  }

  function staticEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  /** A bullet list. In edit mode each row gains a delete button and the list
      gains an "add" button underneath. */
  function bulletList(items, field, edit, onChange) {
    const ul = document.createElement("ul");
    ul.className = "pts";
    items.forEach((b, i) => {
      const li = document.createElement("li");
      if (edit) {
        li.append(editable("b", b, "Point", field, i));
        const x = staticEl("button", "sl-x", "×");
        x.type = "button";
        x.setAttribute("aria-label", "Delete point " + (i + 1));
        x.addEventListener("click", () => { syncFromDOM(); onChange.remove(i); });
        li.append(x);
      } else {
        li.textContent = b;
      }
      ul.appendChild(li);
    });
    if (!edit) return ul;
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "10px";
    wrap.style.minWidth = "0";
    const add = staticEl("button", "sl-add", "+  Add point");
    add.type = "button";
    add.addEventListener("click", () => { syncFromDOM(); onChange.add(); });
    wrap.append(ul, add);
    return wrap;
  }

  function pictureSlot(slide, edit, big) {
    const wrap = staticEl("div", "picwrap");
    if (slide.image) {
      const img = document.createElement("img");
      img.className = big ? "fb" : "pic";
      img.alt = "";
      img.src = slide.image;
      wrap.appendChild(img);
    } else if (!big) {
      wrap.appendChild(staticEl("div", "ph", edit ? "No picture yet" : ""));
    }
    if (!edit) return wrap;
    const btns = staticEl("div", "picbtns");
    const choose = staticEl("button", null, slide.image ? "Replace" : "Add a picture");
    choose.type = "button";
    choose.addEventListener("click", chooseImage);
    btns.appendChild(choose);
    if (slide.image) {
      const drop = staticEl("button", null, "Remove");
      drop.type = "button";
      drop.addEventListener("click", () => setImage(""));
      btns.appendChild(drop);
    }
    wrap.appendChild(btns);
    return wrap;
  }

  /**
   * Build one slide into `el`.
   *
   * `handlers` is only read when `edit` is true, and only for the two things
   * that change the slide's *shape* rather than its text — adding and removing
   * points. Text edits are pulled back by syncFromDOM instead, because a
   * keystroke that re-rendered the card would take the caret with it.
   */
  function paint(el, slide, theme, edit, handlers) {
    const shape = SHAPE[slide.layout] || SHAPE.bullets;
    el.className = "sl-paint " + slide.layout +
                   (slide.layout === "full-bleed" && slide.image ? " fbimg" : "");
    el.innerHTML = "";
    applyPalette(el, slide, theme);

    const headPh = shape.quote ? "The quotation" : "Slide title";
    const head = edit ? editable("h", slide.title, headPh, "title")
                      : staticEl("div", "h", slide.title);
    const subPh = shape.quote ? "Who said it" : "Subtitle";
    const subText = slide.bullets[0] || "";
    const sub = () => (edit
      ? editable("sub" + (shape.quote ? " attrib" : ""), subText, subPh, "sub")
      : (subText ? staticEl("div", "sub" + (shape.quote ? " attrib" : ""), subText) : null));

    if (slide.layout === "full-bleed") {
      if (slide.image) el.appendChild(pictureSlot(slide, false, true));
      const inner = staticEl("div", "fbin");
      inner.append(head);
      const s = sub();
      if (s) inner.append(s);
      if (edit) {
        const btns = staticEl("div", "picbtns");
        btns.style.position = "static";
        btns.style.marginTop = "6px";
        const choose = staticEl("button", null, slide.image ? "Replace picture" : "Add a picture");
        choose.type = "button";
        choose.addEventListener("click", chooseImage);
        btns.appendChild(choose);
        if (slide.image) {
          const drop = staticEl("button", null, "Remove");
          drop.type = "button";
          drop.addEventListener("click", () => setImage(""));
          btns.appendChild(drop);
        }
        inner.appendChild(btns);
      }
      el.appendChild(inner);
      return;
    }

    if (slide.layout === "image-text") {
      const split = staticEl("div", "split");
      split.append(pictureSlot(slide, edit, false));
      const sideCol = staticEl("div", "side");
      sideCol.append(head, bulletList(slide.bullets, "b", edit, handlers && handlers.b));
      split.append(sideCol);
      el.appendChild(split);
      return;
    }

    el.appendChild(head);

    if (slide.layout === "two-col") {
      const cols = staticEl("div", "cols");
      const left = staticEl("div", null);
      left.append(bulletList(slide.bullets, "b", edit, handlers && handlers.b));
      const right = staticEl("div", null);
      right.append(bulletList(slide.bullets2, "b2", edit, handlers && handlers.b2));
      cols.append(left, right);
      el.appendChild(cols);
      return;
    }

    if (shape.sub) {
      const s = sub();
      if (s) el.appendChild(s);
      return;
    }

    el.appendChild(bulletList(slide.bullets, "b", edit, handlers && handlers.b));
  }

  /* ---- rendering the window ---------------------------------------------- */

  function renderDeckList() {
    deckSel.innerHTML = "";
    for (const d of decks) deckSel.appendChild(opt(d.id, d.title + " (" + d.slides + ")"));
    if (deck) deckSel.value = deck.id;
  }

  function renderBackgroundOptions() {
    const s = slideNow();
    const val = s ? s.background || "auto" : "auto";
    bgSel.innerHTML = "";
    for (const b of BACKGROUNDS) bgSel.appendChild(opt(b.id, b.label));
    /* A hex the slide already has needs an option to sit in, or the select
       would silently show "Theme default" over a slide that is not. */
    if (normHex(val)) bgSel.appendChild(opt(val, val.toUpperCase()));
    bgSel.appendChild(opt("__custom", "Custom colour…"));
    bgSel.value = val;
  }

  function renderSide() {
    side.innerHTML = "";
    if (!deck) return;
    const theme = themeNow();
    deck.slides.forEach((s, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sl-thumb";
      b.draggable = true;
      b.dataset.i = String(i);
      b.setAttribute("aria-current", String(i === cur));
      b.title = "Drag to reorder, or Alt with the arrow keys";

      const n = staticEl("span", "sl-n", String(i + 1));
      const box = staticEl("div", "sl-tbox");
      box.appendChild(staticEl("span", "sl-tt", s.title || "(untitled)"));

      const row = staticEl("div", "sl-trow");
      const chip = staticEl("span", "sl-swatch");
      chip.style.background = paletteFor(theme, s).bg;
      row.appendChild(chip);
      if (s.layout !== "bullets") row.appendChild(staticEl("span", "sl-tag", s.layout));
      if (s.image) row.appendChild(staticEl("span", "sl-pin", "▣"));
      if (s.notes) row.appendChild(staticEl("span", "sl-pin", "♪"));
      box.appendChild(row);

      b.append(n, box);
      b.addEventListener("click", () => {
        if (dragFrom !== null) return;             /* a drag ends in a click too */
        syncFromDOM();
        cur = i;
        renderAll();
      });
      wireDrag(b, i);
      side.appendChild(b);
    });
  }

  const bulletHandlers = {
    b: {
      add: () => { slideNow().bullets.push(""); afterShapeChange("b"); },
      remove: (i) => { slideNow().bullets.splice(i, 1); afterShapeChange(null); },
    },
    b2: {
      add: () => { slideNow().bullets2.push(""); afterShapeChange("b2"); },
      remove: (i) => { slideNow().bullets2.splice(i, 1); afterShapeChange(null); },
    },
  };

  /** Re-render after a list grew or shrank, then put the caret in the new row. */
  function afterShapeChange(focusField) {
    dirty = true;
    renderStage();
    renderSide();
    if (!focusField) return;
    const all = stage.querySelectorAll('[data-f="' + focusField + '"]');
    if (all.length) all[all.length - 1].focus();
  }

  function renderStage() {
    stage.innerHTML = "";
    delete stage.dataset.holds;
    if (!deck || !deck.slides.length) {
      stage.appendChild(staticEl("p", "sl-empty", "No slides yet."));
      return;
    }
    const card = document.createElement("div");
    paint(card, deck.slides[cur], themeNow(), true, bulletHandlers);
    stage.appendChild(card);
    /* Which slide's editors are standing in the stage right now. syncFromDOM
       refuses to read anything else — see there for the bug that earned it. */
    stage.dataset.holds = deck.slides[cur].sid;
  }

  function renderAll() {
    if (!deck) return;
    cur = Math.max(0, Math.min(cur, deck.slides.length - 1));
    deckName.value = deck.title;
    themeSel.value = deck.theme;
    themeChip.style.background = themeNow().accent;
    counter.textContent = (cur + 1) + " / " + deck.slides.length;
    bPrev.disabled = cur === 0;
    bNext.disabled = cur >= deck.slides.length - 1;
    bDel.disabled = deck.slides.length <= 1;
    layoutSel.value = deck.slides[cur] ? deck.slides[cur].layout : "bullets";
    notes.value = deck.slides[cur] ? deck.slides[cur].notes : "";
    renderBackgroundOptions();
    renderSide();
    if (!outlining) renderStage();
    if (presenting) renderPresent();
  }

  /* contenteditable holds the truth between renders, so pull it back before any
     action that re-renders or saves. innerText, not innerHTML: pasted markup
     must not become part of the slide.

     Driven by data-f rather than by element order, so a layout that shows no
     bullet editors cannot be read as "the user deleted every bullet". That is
     the whole reason the fields are labelled — switching to the Title layout
     and back used to empty the slide. */
  function syncFromDOM() {
    const s = slideNow();
    if (!s || outlining) return;
    /* Only read the stage when the stage is actually holding this slide.
       Without the check, anything that replaces the card with a message — a
       status line, an error — makes the next sync see no bullet editors and
       conclude the user deleted every bullet. That is not hypothetical: adding
       a picture put "Resizing the picture…" in the stage and the slide's points
       were gone by the time it finished. */
    if (stage.dataset.holds !== s.sid) return;
    const shape = SHAPE[s.layout] || SHAPE.bullets;
    const b = [];
    const b2 = [];
    let sub = null;
    for (const el of stage.querySelectorAll("[data-f]")) {
      const text = el.innerText.replace(/\s+$/, "");
      if (el.dataset.f === "title") s.title = text.trim();
      else if (el.dataset.f === "sub") sub = text.trim();
      else if (el.dataset.f === "b") b.push(text);
      else if (el.dataset.f === "b2") b2.push(text);
    }
    if (shape.sub) {
      /* A sub-line layout owns bullets[0] and nothing else. Keeping the rest
         means switching a bulleted slide to Quote and back does not throw the
         points away. */
      if (sub !== null) {
        if (sub) s.bullets = [sub].concat(s.bullets.slice(1));
        else if (s.bullets.length) s.bullets = [""].concat(s.bullets.slice(1));
      }
    } else if (shape.bullets) {
      s.bullets = b;
    }
    if (shape.bullets2) s.bullets2 = b2;
    s.notes = notes.value;
  }

  /* ---- drag to reorder ---------------------------------------------------
     Native drag events rather than pointer maths: the browser already owns the
     drag image, the auto-scroll of an overflowing list and the escape-to-cancel.
     Alt with the arrow keys does the same job for anyone not using a mouse —
     a reorder that only exists as a drag is a reorder some people cannot do. */
  let dragFrom = null;

  function clearDropMarks() {
    for (const el of side.querySelectorAll("[data-drop]")) el.removeAttribute("data-drop");
  }

  function wireDrag(el, index) {
    el.addEventListener("dragstart", (e) => {
      dragFrom = index;
      el.classList.add("drag");
      /* Firefox starts no drag at all without payload, even one nothing reads. */
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        try { e.dataTransfer.setData("text/plain", String(index)); } catch { /* older engines */ }
      }
    });
    el.addEventListener("dragend", () => {
      dragFrom = null;
      el.classList.remove("drag");
      clearDropMarks();
    });
    el.addEventListener("dragover", (e) => {
      if (dragFrom === null) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      const box = el.getBoundingClientRect();
      const before = e.clientY < box.top + box.height / 2;
      clearDropMarks();
      if (index !== dragFrom) el.dataset.drop = before ? "before" : "after";
    });
    el.addEventListener("drop", (e) => {
      if (dragFrom === null) return;
      e.preventDefault();
      const box = el.getBoundingClientRect();
      const before = e.clientY < box.top + box.height / 2;
      /* The target index is where the slide lands AFTER it has been lifted out,
         which is what the host's move_slide expects. Dropping below a slide
         that sits above the dragged one is the case that needs the -1. */
      let to = before ? index : index + 1;
      if (dragFrom < to) to -= 1;
      const from = dragFrom;
      dragFrom = null;
      clearDropMarks();
      moveSlide(from, to);
    });
  }

  async function moveSlide(from, to) {
    if (!deck || from === to || to < 0 || to >= deck.slides.length) return;
    await guard(async () => {
      syncFromDOM();
      await save();
      await host.invoke("move_slide", { id: deck.id, from, to });
      host.observe({ verb: "write", target: deck.id,
                     summary: "moved slide " + (from + 1) + " to " + (to + 1) });
      await open(deck.id, to);
    });
  }

  /* ---- pictures ----------------------------------------------------------
     Read locally, resized locally, stored as a data URL. Nothing is fetched and
     nothing is uploaded anywhere but this deck's own row.

     The resize is not a nicety. A phone photograph is three to eight megabytes
     and the invoke endpoint reads at most one, so the honest choices were "the
     picture is refused" or "the picture is made to fit". Quality steps down
     before the dimensions do, because a slightly soft picture at a readable
     size beats a crisp one the size of a stamp. */

  function loadImage(src) {
    return new Promise((ok, fail) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => fail(new Error("that file is not an image this browser can read"));
      img.src = src;
    });
  }

  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      const w0 = img.naturalWidth || img.width;
      const h0 = img.naturalHeight || img.height;
      if (!w0 || !h0) throw new Error("that image has no size");
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      for (const maxEdge of [1600, 1280, 1024, 800, 620]) {
        const scale = Math.min(1, maxEdge / Math.max(w0, h0));
        canvas.width = Math.max(1, Math.round(w0 * scale));
        canvas.height = Math.max(1, Math.round(h0 * scale));
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        for (const q of [0.84, 0.7, 0.56]) {
          /* WebP keeps transparency, which a logo on a coloured slide needs.
             A browser that cannot encode it hands back a PNG instead, and the
             size loop below deals with the consequence rather than assuming. */
          const out = canvas.toDataURL("image/webp", q);
          if (out.length <= IMAGE_BUDGET) return out;
          const jpg = canvas.toDataURL("image/jpeg", q);
          if (jpg.length <= IMAGE_BUDGET) return jpg;
        }
      }
      throw new Error("that picture will not fit even at 620 pixels — try cropping it first");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function chooseImage() {
    filePick.value = "";
    filePick.click();
  }

  async function setImage(dataUrl) {
    if (!deck) return;
    await guard(async () => {
      syncFromDOM();
      await save();
      /* After the save, because the host addresses the slide by position and
         the position it knows is the one it was last told about. */
      await host.invoke("set_image", { id: deck.id, index: cur, image: dataUrl });
      host.observe({ verb: "write", target: deck.id,
                     summary: dataUrl ? "added a picture to slide " + (cur + 1)
                                      : "removed the picture from slide " + (cur + 1) });
      await open(deck.id, cur);
    });
  }

  filePick.addEventListener("change", async () => {
    const file = filePick.files && filePick.files[0];
    if (!file) return;
    /* Pull the card back BEFORE the status message takes its place. The guard
       in syncFromDOM makes this safe rather than merely lucky, but the edits
       still have to be captured while the editors are on screen. */
    syncFromDOM();
    try {
      note("Resizing the picture…");
      const data = await shrink(file);
      await setImage(data);
    } catch (e) {
      note("Could not add that picture: " + e.message, true);
    }
  });

  /* ---- host round trips -------------------------------------------------- */

  /** Run one host round trip at a time and put its failure on screen. Two
      overlapping writes to the same deck is the fastest way to lose an edit. */
  async function guard(fn) {
    if (busy) return;
    busy = true;
    try { await fn(); }
    catch (e) { note(e.message, true); }
    finally { busy = false; }
  }

  async function save() {
    if (!deck || !dirty || saving) return;
    syncFromDOM();
    saving = true;
    dirty = false;
    try {
      /* Pictures are stripped out of the payload deliberately. They are already
         stored against each slide's sid, the host merges them back by that sid,
         and a whole-deck save carrying four photographs would exceed the 1 MB
         the invoke endpoint reads — see set_image. */
      const slides = deck.slides.map((s) => ({
        sid: s.sid, title: s.title, bullets: s.bullets, bullets2: s.bullets2,
        notes: s.notes, layout: s.layout, background: s.background,
      }));
      await host.invoke("save", { id: deck.id, title: deckName.value,
                                  theme: deck.theme, slides });
      host.observe({ verb: "write", target: deck.id, summary: 'edited the deck "' + deck.title + '"' });
    } catch (e) {
      /* Put the flag back: an unsaved change that reports success is how work
         gets lost silently. */
      dirty = true;
      note("Could not save: " + e.message, true);
    } finally { saving = false; }
  }

  function note(msg, bad) {
    const n = staticEl("p", "sl-empty" + (bad ? " sl-err" : ""), msg);
    stage.innerHTML = "";
    delete stage.dataset.holds;
    stage.appendChild(n);
  }

  async function refresh(selectId) {
    const r = await host.invoke("list");
    decks = r.decks || [];
    const want = selectId || (deck && deck.id) || (decks[0] && decks[0].id);
    renderDeckList();
    if (!want) { deck = null; stage.innerHTML = ""; side.innerHTML = ""; return; }
    await open(want, selectId ? 0 : null);
  }

  async function open(id, index) {
    const d = await host.invoke("read", { id });
    const same = deck && deck.id === d.id;
    deck = d;
    /* Keep the position when re-reading the deck already open: the poll below
       calls this, and jumping back to slide 1 every two seconds would make the
       app unusable. */
    cur = index != null ? index : (same ? cur : 0);
    dirty = false;
    deckSel.value = d.id;
    renderAll();
    if (!same) host.observe({ verb: "open", target: d.id, summary: 'opened the deck "' + d.title + '"' });
  }

  /** Where decks are kept, asked rather than assumed. */
  async function readStore() {
    try {
      const w = await host.invoke("where");
      if (w.store === "postgres") {
        storeTag.textContent = "Postgres · this workspace";
        storeTag.title = "Decks are in the database and follow you between machines. Workspace " +
                         w.workspace + ".";
        storeTag.classList.remove("warn");
      } else if (w.store === "none") {
        storeTag.textContent = "no workspace";
        storeTag.title = "This deployment keeps decks in Postgres, but this session has no " +
                         "workspace, so nothing can be read or written.";
        storeTag.classList.add("warn");
      } else {
        storeTag.textContent = w.store === "memory" ? "memory only" : "this machine only";
        storeTag.title = "No database is configured, so decks are kept in a storage domain on this " +
                         "host: " + w.label + ". They will not follow you to another machine.";
        storeTag.classList.toggle("warn", w.store === "memory");
      }
    } catch (e) {
      storeTag.textContent = "store unknown";
      storeTag.title = e.message;
      storeTag.classList.add("warn");
    }
  }

  /* ---- the outline view -------------------------------------------------- */

  async function openOutline() {
    await guard(async () => {
      syncFromDOM();
      await save();
      const r = await host.invoke("outline", { id: deck.id });
      outlineArea.value = r.outline;
      outlineMsg.textContent = "";
      outlining = true;
      bOutline.setAttribute("aria-pressed", "true");
      stage.remove();
      notesWrap.remove();
      main.appendChild(outlineWrap);
      outlineArea.focus();
      host.observe({ verb: "read", target: deck.id, summary: "opened the outline" });
    });
  }

  function closeOutline() {
    outlining = false;
    bOutline.setAttribute("aria-pressed", "false");
    outlineWrap.remove();
    main.append(stage, notesWrap);
    renderAll();
  }

  bOutline.addEventListener("click", () => {
    if (!deck) return;
    if (outlining) closeOutline(); else openOutline();
  });

  bReload.addEventListener("click", closeOutline);

  bApply.addEventListener("click", async () => {
    if (!deck) return;
    await guard(async () => {
      try {
        const r = await host.invoke("set_outline", { id: deck.id, outline: outlineArea.value });
        host.observe({ verb: "write", target: deck.id,
                       summary: "rewrote the deck from its outline" });
        closeOutline();
        await refresh(r.id);
      } catch (e) {
        /* Stay in the view. The text is the user's work and a parse error is a
           thing to fix in place, not a reason to throw the edit away. */
        outlineMsg.textContent = e.message;
        outlineMsg.classList.add("sl-err");
        throw e;
      }
    });
    outlineMsg.classList.remove("sl-err");
  });

  /* ---- present mode + the presenter view --------------------------------- */
  let presentEl = null;
  let pIndex = 0;
  let presenter = true;
  let clockFrom = 0;
  let clockTimer = null;
  let clockEl = null;

  const mmss = (ms) => {
    const t = Math.max(0, Math.floor(ms / 1000));
    return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
  };

  function tickClock() {
    if (clockEl) clockEl.textContent = mmss(Date.now() - clockFrom);
  }

  function renderPresent() {
    if (!presentEl || !deck) return;
    const theme = themeNow();
    const s = deck.slides[pIndex];
    const next = deck.slides[pIndex + 1] || null;
    presentEl.innerHTML = "";

    const body = staticEl("div", "sl-pbody");
    const stageWrap = staticEl("div", "sl-pstage");
    const painted = document.createElement("div");
    paint(painted, s, theme, false, null);
    stageWrap.appendChild(painted);
    body.appendChild(stageWrap);

    if (presenter) {
      const aside = staticEl("div", "sl-pside");

      const nextLab = staticEl("div", "sl-plab");
      nextLab.append(staticEl("span", null, next ? "Next — slide " + (pIndex + 2) : "Next"),
                     staticEl("span", null, deck.slides.length - pIndex - 1 + " to go"));
      aside.appendChild(nextLab);
      if (next) {
        const mini = staticEl("div", "sl-mini");
        const mp = document.createElement("div");
        paint(mp, next, theme, false, null);
        mini.appendChild(mp);
        aside.appendChild(mini);
      } else {
        aside.appendChild(staticEl("div", "sl-pnone", "Last slide"));
      }

      aside.appendChild(staticEl("div", "sl-plab", "Speaker notes"));
      const nt = staticEl("div", "sl-pnotes" + (s.notes ? "" : " none"),
                          s.notes || "No notes on this slide.");
      aside.appendChild(nt);

      const clockLab = staticEl("div", "sl-plab");
      clockLab.appendChild(staticEl("span", null, "Elapsed"));
      const reset = staticEl("button", null, "Reset");
      reset.type = "button";
      reset.style.cssText = "font:inherit;font-size:11px;padding:2px 8px;border-radius:6px;" +
                            "border:1px solid #2b2f36;background:#15181d;color:#9aa1ad;cursor:pointer";
      reset.addEventListener("click", () => { clockFrom = Date.now(); tickClock(); });
      clockLab.appendChild(reset);
      aside.appendChild(clockLab);
      clockEl = staticEl("div", "sl-clock", mmss(Date.now() - clockFrom));
      aside.appendChild(clockEl);

      body.appendChild(aside);
    } else {
      clockEl = null;
    }

    const foot = staticEl("div", "sl-pfoot");
    foot.appendChild(staticEl("span", "sl-pn", (pIndex + 1) + " / " + deck.slides.length));
    foot.appendChild(staticEl("span", "sl-sp"));
    if (!presenter && s.notes) {
      const inline = staticEl("div", "sl-pnotes", s.notes);
      inline.style.maxHeight = "64px";
      inline.style.fontSize = "13px";
      foot.appendChild(inline);
    }
    foot.appendChild(staticEl("span", "sl-pkeys", "← → move · P presenter · Esc close"));
    const pb = staticEl("button", null, "‹ Back");
    pb.type = "button"; pb.disabled = pIndex === 0;
    pb.addEventListener("click", () => { pIndex--; renderPresent(); });
    const nb = staticEl("button", null, "Next ›");
    nb.type = "button"; nb.disabled = pIndex >= deck.slides.length - 1;
    nb.addEventListener("click", () => { pIndex++; renderPresent(); });
    const tg = staticEl("button", null, "Presenter view");
    tg.type = "button";
    tg.setAttribute("aria-pressed", String(presenter));
    tg.addEventListener("click", () => { presenter = !presenter; renderPresent(); });
    const cb = staticEl("button", null, "Close");
    cb.type = "button";
    cb.addEventListener("click", stopPresent);
    foot.append(pb, nb, tg, cb);

    presentEl.append(body, foot);
  }

  function onPresentKey(e) {
    if (!presenting) return;
    if (e.key === "Escape") { stopPresent(); e.preventDefault(); return; }
    if (e.key === "p" || e.key === "P") {
      presenter = !presenter; renderPresent(); e.preventDefault(); return;
    }
    if (e.key === "Home") { pIndex = 0; renderPresent(); e.preventDefault(); return; }
    if (e.key === "End") { pIndex = deck.slides.length - 1; renderPresent(); e.preventDefault(); return; }
    if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
      if (pIndex < deck.slides.length - 1) { pIndex++; renderPresent(); }
      e.preventDefault(); return;
    }
    if (e.key === "ArrowLeft" || e.key === "PageUp") {
      if (pIndex > 0) { pIndex--; renderPresent(); }
      e.preventDefault();
    }
  }

  function startPresent() {
    if (!deck || !deck.slides.length || outlining) return;
    syncFromDOM();
    presenting = true;
    pIndex = cur;
    clockFrom = Date.now();
    presentEl = document.createElement("div");
    presentEl.className = "sl-present";
    /* Stamped so the scoped stylesheet reaches it: the element is appended to
       body, outside the window this app was mounted into — which is also why
       the rules for it are written [data-mv-app="slides"].sl-present and not as
       a descendant. */
    presentEl.setAttribute("data-mv-app", "slides");
    document.body.appendChild(presentEl);
    document.addEventListener("keydown", onPresentKey, true);
    clockTimer = setInterval(tickClock, 1000);
    renderPresent();
    host.observe({ verb: "open", target: deck.id, summary: 'presented "' + deck.title + '"' });
  }

  function stopPresent() {
    presenting = false;
    document.removeEventListener("keydown", onPresentKey, true);
    if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
    clockEl = null;
    if (presentEl) presentEl.remove();
    presentEl = null;
    cur = pIndex;
    renderAll();
  }

  /* ---- wiring ------------------------------------------------------------ */

  bPrev.addEventListener("click", () => { syncFromDOM(); if (cur > 0) { cur--; renderAll(); } });
  bNext.addEventListener("click", () => {
    syncFromDOM();
    if (deck && cur < deck.slides.length - 1) { cur++; renderAll(); }
  });

  bAdd.addEventListener("click", () => guard(async () => {
    if (!deck) return;
    syncFromDOM();
    await save();
    const r = await host.invoke("add_slide", { id: deck.id, title: "", index: cur + 1,
                                               layout: layoutSel.value });
    host.observe({ verb: "write", target: deck.id, summary: "added a slide" });
    await open(deck.id, r.index);
    const h = stage.querySelector('[data-f="title"]');
    if (h) h.focus();
  }));

  bDup.addEventListener("click", () => guard(async () => {
    if (!deck) return;
    syncFromDOM();
    await save();
    const r = await host.invoke("duplicate_slide", { id: deck.id, index: cur });
    host.observe({ verb: "write", target: deck.id, summary: "duplicated slide " + (cur + 1) });
    await open(deck.id, r.index);
  }));

  bDel.addEventListener("click", () => guard(async () => {
    if (!deck || deck.slides.length <= 1) return;
    /* host.confirm is the Console's own sheet, so a destructive action looks
       the same here as everywhere else on the desktop. */
    const ok = host.confirm
      ? await host.confirm({ title: "Delete slide " + (cur + 1) + "?",
                             body: "This cannot be undone.", confirm: "Delete" })
      : true;
    if (!ok) return;
    await host.invoke("delete_slide", { id: deck.id, index: cur });
    host.observe({ verb: "delete", target: deck.id, summary: "deleted slide " + (cur + 1) });
    dirty = false;
    await open(deck.id, Math.max(0, cur - 1));
  }));

  bNew.addEventListener("click", () => guard(async () => {
    await save();
    const r = await host.invoke("create", { title: "Untitled deck", theme: themeSel.value });
    host.observe({ verb: "create", target: r.id, summary: "created a deck" });
    await refresh(r.id);
    deckName.focus();
    deckName.select();
  }));

  bExport.addEventListener("click", () => guard(async () => {
    if (!deck) return;
    syncFromDOM();
    await save();
    const r = await host.invoke("export", { id: deck.id });
    /* A Blob URL, revoked after the click. The file is built on the host from
       the stored deck, so what downloads is what is saved — not what happens to
       be on screen. */
    const url = URL.createObjectURL(new Blob([r.html], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = r.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    host.observe({ verb: "read", target: deck.id, summary: 'exported "' + deck.title + '"' });
  }));

  bPresent.addEventListener("click", startPresent);

  layoutSel.addEventListener("change", () => {
    if (!deck) return;
    syncFromDOM();
    deck.slides[cur].layout = layoutSel.value;
    dirty = true;
    renderAll();
  });

  bgSel.addEventListener("change", () => {
    if (!deck) return;
    if (bgSel.value === "__custom") {
      const s = slideNow();
      colourPick.value = normHex(s.background) || paletteFor(themeNow(), s).bg;
      colourPick.click();
      renderBackgroundOptions();          /* put the select back until one is chosen */
      return;
    }
    syncFromDOM();
    deck.slides[cur].background = bgSel.value === "auto" ? "" : bgSel.value;
    dirty = true;
    renderAll();
  });

  colourPick.addEventListener("change", () => {
    if (!deck) return;
    const hex = normHex(colourPick.value);
    if (!hex) return;
    syncFromDOM();
    deck.slides[cur].background = hex;
    dirty = true;
    renderAll();
  });

  themeSel.addEventListener("change", () => guard(async () => {
    if (!deck) return;
    syncFromDOM();
    deck.theme = themeSel.value;
    dirty = true;
    renderAll();
    await save();
    host.observe({ verb: "write", target: deck.id, summary: "set the theme to " + deck.theme });
  }));

  deckSel.addEventListener("change", () => guard(async () => {
    await save();
    if (outlining) closeOutline();
    await open(deckSel.value, 0);
  }));

  deckName.addEventListener("input", () => { dirty = true; });
  notes.addEventListener("input", () => { dirty = true; });
  deckName.addEventListener("blur", save);
  notes.addEventListener("blur", save);
  stage.addEventListener("focusout", save);

  /* Keyboard reordering and duplication. Bound to the window body rather than
     the document so the app cannot swallow a shortcut while another window has
     focus. Alt-arrow is the accessible half of drag-to-reorder. */
  root.addEventListener("keydown", (e) => {
    if (!deck || presenting || outlining) return;
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      moveSlide(cur, cur + (e.key === "ArrowUp" ? -1 : 1));
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === "d" || e.key === "D")) {
      e.preventDefault();
      bDup.click();
    }
  });

  /* Poll rather than subscribe, for now. The store is on the host, so an agent
     calling slides_add must show up here without a reload. It stops itself when
     the window goes away, and declines while the user is editing so it cannot
     overwrite typing. */
  const timer = setInterval(() => {
    if (!document.body.contains(root)) { clearInterval(timer); return; }
    if (dirty || saving || presenting || outlining || busy) return;
    if (root.contains(document.activeElement) && document.activeElement !== document.body) return;
    refresh().catch(() => {});
  }, 2500);

  /* A file handed over by the Console's Files app. Deck files used to open in
     the Console's own editor, which meant removing this plugin changed nothing
     about opening a .pptx — the whole point of an app being a plugin. They now
     arrive here as params. */
  async function adopt(params) {
    const name = String(params.fileName || "Untitled deck").replace(/\.pptx?$/i, "");
    let slides = [];
    let theme;
    try {
      const parsed = JSON.parse(String(params.content || ""));
      if (parsed && Array.isArray(parsed.slides)) {
        if (parsed.theme) theme = parsed.theme;
        slides = parsed.slides.map((s) => ({
          title: String(s.title || ""),
          bullets: Array.isArray(s.bullets) ? s.bullets.map(String) : [],
          bullets2: Array.isArray(s.bullets2) ? s.bullets2.map(String) : [],
          notes: String(s.notes || ""),
          layout: LAYOUTS.some((l) => l.id === s.layout) ? s.layout : "bullets",
          background: typeof s.background === "string" ? s.background : "",
        }));
      }
    } catch { /* not a deck we wrote; start it as an empty one under its name */ }

    const r = await host.invoke("list");
    decks = r.decks || [];
    /* Opening the same file twice must not make a second copy. */
    const existing = decks.filter((d) => d.title === name)[0];
    if (existing) { await refresh(existing.id); return; }
    const made = await host.invoke("create", { title: name, slides, theme });
    await refresh(made.id);
  }

  const params = (win && win.params) || {};
  readStore();
  const boot = params.fileName ? adopt(params) : refresh();
  boot.catch((e) => {
    stage.innerHTML = "";
    side.innerHTML = "";
    const p = staticEl("p", "sl-empty sl-err", "Slides could not load: " + esc(e.message));
    stage.appendChild(p);
  });

  /* Returned to the OS and called when the window closes. The interval
     self-checks too, but an explicit teardown is the contract — and present
     mode appends to <body>, so leaving it behind would strand a full-screen
     overlay with no window to close it from. */
  return function unmount() {
    clearInterval(timer);
    if (clockTimer) clearInterval(clockTimer);
    document.removeEventListener("keydown", onPresentKey, true);
    if (presentEl) presentEl.remove();
  };
}
