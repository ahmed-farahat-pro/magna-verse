import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { z } from "zod";
import { THEMES, THEME_IDS, themeOf, paletteFor, isBackground, safeCss } from "../client/themes.js";

/**
 * Slides — a layer-3 app plugin.
 *
 * Promoted out of the Console, where the deck editor was `MOUNT.ppt` and kept
 * its slides in `VFS`, the Console's own browser-side file store. Two things
 * were wrong with that and both are the reason this package exists:
 *
 *   1. A deck in `localStorage` is invisible to everything else. The agent
 *      could not read it, Brain could not cite it, and a different browser saw
 *      nothing. Decks now live in Postgres, so `slides_add` from the model and
 *      a person typing into the window are editing the same row.
 *
 *   2. The Console's other slides screen, `MOUNT.slides`, pulled PptxGenJS from
 *      `cdn.jsdelivr.net`. The desktop claims "Egress today: 0 bytes" on four
 *      separate screens, and that one script tag made it false. Export here is
 *      a self-contained HTML file written by string concatenation — no library,
 *      no request, and images embedded as data URLs rather than linked. It
 *      opens in any browser and prints to PDF, which is what the .pptx was
 *      actually being used for.
 *
 * ── Where a deck lives ──────────────────────────────────────────────────────
 * `os.data` when the deployment has a database: one row in `app.documents`,
 * `app_id = "slides"`, the slides in `body`, the count in `meta` so a sidebar
 * can be drawn without pulling every slide of every deck. A storage domain
 * otherwise — a developer with no Postgres must still get a working app.
 *
 * The window prints which of the two it got, because "my deck is not on my
 * other laptop" and "this deployment has no database" are the same fact and the
 * user cannot tell them apart from the outside. What it will NOT do is use both
 * at once: see `storeFor` for why a fallback is only correct when there is no
 * database at all, and an error otherwise.
 *
 * @module @magna/app-slides
 */

export const name = "magna-app-slides";
export const inject = ["magnaOS", "tools", "storageDomain"];

const HERE = dirname(fileURLToPath(import.meta.url));

/* Seven layouts, not an open string. A layout the client has no branch for
   renders as nothing, and "my slide disappeared" is a bad way to find out a
   model invented a name. The enum makes the write fail at the boundary.

   The three added here each earn their place by needing a shape the others
   cannot express: two-col has a second list, image-text has a picture beside
   the text, full-bleed puts the quotation over the whole slide. */
const LAYOUTS = ["bullets", "title", "section", "quote", "two-col", "image-text", "full-bleed"];

/* Which layouts read `bullets2` and `image`. Kept as data because three places
   ask the question — the schema, the outline writer and the export. */
const HAS_COL2 = new Set(["two-col"]);
const HAS_IMAGE = new Set(["image-text", "full-bleed"]);

/**
 * A slide picture, embedded rather than linked.
 *
 * Only `data:` — never an http URL. An exported deck with a linked image is a
 * file that phones a server when it is opened, which is precisely the property
 * this app replaced PptxGenJS to avoid, and the failure would be invisible here
 * and visible only on somebody else's machine with no network. So it is refused
 * at the write, where the error can say why.
 *
 * SVG is excluded on purpose: it is a document, not a bitmap, and it is the one
 * image type that can carry markup into a file people open locally.
 */
const DATA_IMAGE = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/;

/* POST /desktop/__os/invoke reads at most 1 MB of body (readBody's default in
   os/lib/http.js). One picture therefore has to fit in a request comfortably on
   its own — which is also why images travel by `set_image` and never inside a
   whole-deck `save`. The browser downsizes before it gets here; this is the
   backstop that keeps a direct caller from wedging the app with a 4 MB PNG. */
const MAX_IMAGE = 640 * 1024;
/* And a whole deck still has to fit in `body` — os.data refuses over 4 MB. */
const MAX_DECK = 3 * 1024 * 1024;

const Slide = z.object({
  /* Identity that survives reordering. Without it a save could only address a
     slide by position, so dragging slide 5 to the top and saving would hand its
     picture to whatever used to be first. */
  sid: z.string().default(""),
  title: z.string().default(""),
  bullets: z.array(z.string()).default([]),
  /* The right-hand column of a two-col slide. Empty everywhere else, rather
     than a second slide type, because everything else about the two is the
     same and a parallel type is a parallel set of bugs. */
  bullets2: z.array(z.string()).default([]),
  notes: z.string().default(""),
  layout: z.enum(LAYOUTS).default("bullets"),
  image: z.string().default(""),
  /* A token from the theme ("panel", "accent") or a literal hex. See
     client/themes.js for why tokens are the ordinary answer. */
  background: z.string().default(""),
});

const Deck = z.object({
  id: z.string(),
  title: z.string().default("Untitled deck"),
  theme: z.string().default(THEME_IDS[0]),
  slides: z.array(Slide).default([]),
  created: z.number(),
  modified: z.number(),
});

/* Lowercase and underscores only: the domain-name regex is /^[a-z][a-z0-9_]*$/,
   so a hyphen here is rejected at open().

   The version stays 1 although the schema grew. Every field added above carries
   a `.default()`, so a deck written by the previous version decodes into the new
   shape on read with no migration to run — and bumping the version would ask
   the harness to migrate rows that need nothing done to them. */
const SPEC = {
  name: "magna_slides",
  version: 1,
  tables: { decks: { valueSchema: Deck } },
};

let sidSeq = 0;
const nextSid = () => "s" + (++sidSeq).toString(36) + Date.now().toString(36);

const nowSlide = (over) => ({
  sid: nextSid(), title: "", bullets: [], bullets2: [], notes: "",
  layout: "bullets", image: "", background: "", ...over,
});

/* ---- normalising ---------------------------------------------------------
   Every path in and out of a store goes through these. A deck read from
   Postgres, a deck decoded from a domain, a deck posted by a model and a deck
   parsed out of an outline are four different levels of trust arriving in the
   same shape, and one function deciding what that shape is means there is one
   place to look when it is wrong. */

function cleanImage(v, where) {
  const s = String(v == null ? "" : v).trim();
  if (!s) return "";
  if (!DATA_IMAGE.test(s)) {
    throw new Error("slides: " + where + " must be an embedded data: image (png, jpeg, webp or gif). " +
                    "A linked image would make the exported file fetch from the network.");
  }
  if (s.length > MAX_IMAGE) {
    throw new Error("slides: that image is " + Math.round(s.length / 1024) + " KB and the limit is " +
                    Math.round(MAX_IMAGE / 1024) + " KB. Scale it down before adding it.");
  }
  return s;
}

const strList = (v) => (Array.isArray(v) ? v.map((x) => String(x == null ? "" : x)) : []);

/** One slide from anything slide-shaped. `keep` supplies fields left undefined. */
function normSlide(raw, keep) {
  const s = raw || {};
  const base = keep || {};
  const layout = LAYOUTS.indexOf(s.layout) >= 0 ? s.layout : (base.layout || "bullets");
  const background = s.background === undefined ? (base.background || "") : String(s.background || "");
  if (!isBackground(background)) {
    throw new Error('slides: "' + background + '" is not a background. Use a theme token (' +
                    "auto, bg, panel, accent, ink) or a hex colour like #204080.");
  }
  return {
    sid: String(s.sid || base.sid || "") || nextSid(),
    title: s.title === undefined ? String(base.title || "") : String(s.title || ""),
    bullets: s.bullets === undefined ? strList(base.bullets) : strList(s.bullets),
    bullets2: s.bullets2 === undefined ? strList(base.bullets2) : strList(s.bullets2),
    notes: s.notes === undefined ? String(base.notes || "") : String(s.notes || ""),
    layout,
    /* `undefined` means "leave it alone", "" means "remove it". The whole-deck
       save relies on the first: it never sends image data, so every slide it
       sends keeps the picture already stored against its sid. */
    image: s.image === undefined ? String(base.image || "") : cleanImage(s.image, "a slide image"),
    background,
  };
}

/** Give every slide a sid, without writing. Derived from position, so two reads
    of an unchanged deck agree and a save afterwards persists the same ids. */
function withSids(slides) {
  return slides.map((s, i) => (s.sid ? s : { ...s, sid: "s-" + i }));
}

function normDeck(raw) {
  const d = raw || {};
  const slides = withSids(Array.isArray(d.slides) ? d.slides : []).map((s) => normSlide(s, null));
  return {
    id: String(d.id || ""),
    title: String(d.title || "Untitled deck").slice(0, 200),
    theme: THEME_IDS.indexOf(d.theme) >= 0 ? d.theme : THEME_IDS[0],
    slides: slides.length ? slides : [nowSlide({ layout: "title" })],
    created: Number(d.created) || Date.now(),
    modified: Number(d.modified) || Date.now(),
  };
}

function guardSize(deck) {
  const n = JSON.stringify(deck).length;
  if (n > MAX_DECK) {
    throw new Error("slides: that deck is " + Math.round(n / 1024) + " KB, over the " +
                    Math.round(MAX_DECK / 1024) + " KB limit. Remove or shrink some images.");
  }
  return deck;
}

/* ---- the outline ---------------------------------------------------------
   The whole deck as one editable text, and back again.

   The grammar is small enough to type from memory, which is the only reason an
   outline view beats the slide-by-slide editor for restructuring:

     # Deck title            the first line
     @theme paper            deck directives, before the first slide

     ## [quote] Heading      a new slide; [layout] optional, bullets by default
     @bg accent              slide directives
     @image s3k1             keeps the picture already stored under that sid
     - a bullet
     | a right-column bullet (two-col)
     > a line of speaker notes

   `@image` is a handle rather than the picture because the picture is a hundred
   kilobytes of base64 and this is a textarea. It carries the image with the
   slide when lines are moved around, and dropping the line drops the image —
   which is what deleting it out of an outline should mean. */

function formatOutline(deck) {
  const out = ["# " + deck.title, "@theme " + deck.theme, ""];
  for (const s of deck.slides) {
    out.push("## " + (s.layout === "bullets" ? "" : "[" + s.layout + "] ") + s.title);
    if (s.background) out.push("@bg " + s.background);
    if (s.image) out.push("@image " + s.sid);
    for (const b of s.bullets) out.push("- " + b);
    if (HAS_COL2.has(s.layout)) for (const b of s.bullets2) out.push("| " + b);
    if (s.notes) for (const line of s.notes.split("\n")) out.push("> " + line);
    out.push("");
  }
  return out.join("\n").replace(/\n+$/, "\n");
}

/**
 * Parse an outline against the deck it came from.
 *
 * `prev` is not optional decoration: it is where `@image` handles resolve, so
 * parsing has to know which deck this text is an edit of. A handle that names
 * no stored slide is dropped silently rather than failing the whole parse —
 * one stale line should not cost the user the rest of their edit.
 */
function parseOutline(text, prev) {
  const byId = new Map();
  for (const s of (prev && prev.slides) || []) byId.set(s.sid, s);

  let title = prev ? prev.title : "Untitled deck";
  let theme = prev ? prev.theme : THEME_IDS[0];
  const slides = [];
  let cur = null;
  const notes = [];

  const flush = () => {
    if (!cur) return;
    cur.notes = notes.join("\n");
    notes.length = 0;
    slides.push(cur);
    cur = null;
  };

  for (const rawLine of String(text == null ? "" : text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith("## ") || line === "##") {
      flush();
      let head = line.slice(2).trim();
      let layout = "bullets";
      const m = /^\[([a-z-]+)\]\s*/.exec(head);
      if (m) {
        if (LAYOUTS.indexOf(m[1]) < 0) {
          throw new Error('slides: "' + m[1] + '" is not a layout. Use one of: ' + LAYOUTS.join(", ") + ".");
        }
        layout = m[1];
        head = head.slice(m[0].length);
      }
      cur = nowSlide({ layout, title: head });
      continue;
    }

    if (!cur && line.startsWith("# ")) { title = line.slice(2).trim() || title; continue; }

    if (line.startsWith("@")) {
      const sp = line.indexOf(" ");
      const key = (sp === -1 ? line : line.slice(0, sp)).slice(1).toLowerCase();
      const val = sp === -1 ? "" : line.slice(sp + 1).trim();
      if (key === "theme") {
        if (val && THEME_IDS.indexOf(val) < 0) {
          throw new Error('slides: "' + val + '" is not a theme. Use one of: ' + THEME_IDS.join(", ") + ".");
        }
        if (val) theme = val;
      } else if (key === "bg" && cur) {
        if (!isBackground(val)) throw new Error('slides: "' + val + '" is not a background.');
        cur.background = val === "auto" ? "" : val;
      } else if (key === "image" && cur) {
        const src = byId.get(val);
        /* The sid travels with the image, so the slide the user just wrote
           inherits the identity of the one the picture belonged to. That is
           what makes moving the line move the picture. */
        if (src && src.image) { cur.image = src.image; cur.sid = src.sid; }
      }
      continue;
    }

    if (!cur) continue;                       /* stray text above the first slide */
    if (line.startsWith("> ") || line === ">") { notes.push(line.slice(1).trim()); continue; }
    if (line.startsWith("| ")) { cur.bullets2.push(line.slice(2).trim()); continue; }
    if (line.startsWith("- ")) { cur.bullets.push(line.slice(2).trim()); continue; }
    /* Anything else is a bullet. Forgiving on purpose: somebody pasting a list
       that lost its dashes should get their list, not a parse error. */
    cur.bullets.push(line);
  }
  flush();

  return { title, theme, slides: slides.length ? slides : [nowSlide({ layout: "title", title })] };
}

const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

/* ---- export ------------------------------------------------------------
   One self-contained HTML file: every slide a full-height section, print CSS
   so "Save as PDF" gives one slide per page. No script, no stylesheet link,
   no font request, images inlined as data URLs — which is the whole reason
   this replaced PptxGenJS.

   The theme reaches the file as six custom properties per section rather than
   seven stylesheets, so a slide that overrides its background overrides only
   its own six values and the rest of the deck is untouched. */

function slideVars(pal) {
  return "--bg:" + safeCss(pal.bg) + ";--ink:" + safeCss(pal.ink) +
         ";--body:" + safeCss(pal.body) + ";--muted:" + safeCss(pal.muted) +
         ";--accent:" + safeCss(pal.accent) + ";--rule:" + safeCss(pal.rule);
}

const ulOf = (items, cls) => (items.length
  ? '<ul class="' + cls + '">' + items.map((b) => "<li>" + esc(b) + "</li>").join("") + "</ul>"
  : "");

function exportHtml(deck) {
  const theme = themeOf(deck.theme);

  const body = deck.slides.map((s, i) => {
    const pal = paletteFor(theme, s);
    const label = ' aria-label="Slide ' + (i + 1) + '"';
    /* `fbimg` on the section rather than a :has() selector further down. This
       file gets opened on whatever browser the room has, and a scrim that
       silently fails to apply is a quotation nobody can read — the exact
       failure a full-bleed layout invites. */
    const cls = s.layout + (s.layout === "full-bleed" && s.image ? " fbimg" : "");
    const open = '<section class="s ' + cls + '" style="' + slideVars(pal) + '"' + label + ">";
    let inner = "";

    if (s.layout === "full-bleed") {
      /* The picture is the slide. A scrim under the words rather than over
         the picture, because a quotation that cannot be read on a projector
         is the failure this layout invites. */
      const img = s.image
        ? '<img class="fb" src="' + esc(s.image) + '" alt="">'
        : "";
      const attrib = s.bullets.length ? '<p class="attrib">' + esc(s.bullets[0]) + "</p>" : "";
      inner = img + '<div class="fbin"><blockquote>' + esc(s.title) + "</blockquote>" + attrib + "</div>";

    } else if (s.layout === "image-text") {
      const pic = s.image
        ? '<img class="pic" src="' + esc(s.image) + '" alt="">'
        : '<div class="pic ph"></div>';
      inner = '<div class="split">' + pic +
              '<div class="side"><h1>' + esc(s.title) + "</h1>" + ulOf(s.bullets, "pts") + "</div></div>";

    } else if (s.layout === "two-col") {
      inner = "<h1>" + esc(s.title) + "</h1>" +
              '<div class="cols"><div>' + ulOf(s.bullets, "pts") + "</div>" +
              "<div>" + ulOf(s.bullets2, "pts") + "</div></div>";

    } else if (s.layout === "quote") {
      const attrib = s.bullets.length ? '<p class="attrib">' + esc(s.bullets[0]) + "</p>" : "";
      inner = "<blockquote>" + esc(s.title) + "</blockquote>" + attrib;

    } else if (s.layout === "title") {
      inner = "<h1>" + esc(s.title) + "</h1>" +
              (s.bullets.length ? '<p class="sub">' + esc(s.bullets[0]) + "</p>" : "");

    } else {
      inner = "<h1>" + esc(s.title) + "</h1>" + ulOf(s.bullets, "pts");
    }

    return open + inner + "</section>";
  }).join("\n");

  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">\n' +
    "<title>" + esc(deck.title) + "</title>\n<style>\n" +
    "*{margin:0;padding:0;box-sizing:border-box}\n" +
    "body{font:20px/1.5 -apple-system,system-ui,Segoe UI,Roboto,sans-serif;background:" +
      safeCss(themeOf(deck.theme).bg) + "}\n" +
    ".s{min-height:100vh;padding:8vh 9vw;display:flex;flex-direction:column;justify-content:center;\n" +
    "   gap:26px;background:var(--bg);color:var(--body);page-break-after:always;position:relative;\n" +
    "   overflow:hidden}\n" +
    ".s.title{align-items:center;text-align:center}\n" +
    "h1{font-size:clamp(30px,4.4vw,52px);line-height:1.15;font-weight:650;color:var(--ink);\n" +
    "   text-wrap:balance}\n" +
    ".s.title h1{font-size:clamp(38px,6vw,72px)}\n" +
    ".s.section h1{border-left:5px solid var(--accent);padding-left:24px}\n" +
    "blockquote{font-size:clamp(26px,3.6vw,44px);line-height:1.3;font-style:italic;color:var(--ink);\n" +
    "   border-left:3px solid var(--accent);padding-left:28px;text-wrap:balance}\n" +
    ".pts{list-style:none;display:flex;flex-direction:column;gap:16px}\n" +
    ".pts li{padding-left:30px;position:relative;color:var(--body);font-size:clamp(17px,1.9vw,25px)}\n" +
    '.pts li::before{content:"";position:absolute;left:6px;top:.62em;width:8px;height:8px;\n' +
    "   border-radius:2px;background:var(--accent)}\n" +
    ".sub{color:var(--muted);font-size:clamp(16px,1.8vw,23px)}\n" +
    ".attrib{color:var(--muted);font-size:clamp(15px,1.5vw,20px)}\n" +
    ".attrib::before{content:\"\\2014\\00a0\"}\n" +
    /* Two real columns, one column when the page is narrow. A projector is
       wide, but the file also gets opened on a phone. */
    ".cols{display:grid;grid-template-columns:1fr 1fr;gap:38px}\n" +
    ".split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:44px;align-items:center}\n" +
    ".split .side{display:flex;flex-direction:column;gap:22px}\n" +
    ".pic{width:100%;max-height:64vh;object-fit:cover;border-radius:14px;border:1px solid var(--rule)}\n" +
    ".pic.ph{aspect-ratio:4/3;background:var(--rule)}\n" +
    ".s.full-bleed{padding:0;align-items:stretch;justify-content:stretch}\n" +
    ".s.full-bleed .fb{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}\n" +
    ".s.full-bleed .fbin{position:relative;flex:1;display:flex;flex-direction:column;\n" +
    "   justify-content:flex-end;gap:18px;padding:9vh 9vw}\n" +
    /* The scrim only exists over a picture; over flat colour the palette is
       already the right contrast and a second veil would just dull it. */
    ".s.fbimg .fbin{background:linear-gradient(to top,rgba(0,0,0,.82),rgba(0,0,0,.30) 62%,\n" +
    "   rgba(0,0,0,.06));color:#fff}\n" +
    ".s.fbimg blockquote,.s.fbimg .attrib{color:#fff}\n" +
    ".s.full-bleed blockquote{border-left:0;padding-left:0;font-size:clamp(28px,4.6vw,58px)}\n" +
    "@media (max-width:720px){.cols,.split{grid-template-columns:1fr}}\n" +
    /* The theme survives printing. The old export forced black on white,
       which was right when there was one dark palette and no choice; now the
       user picks Paper if they want ink saved, and silently reprinting their
       Ember deck in monochrome would be overruling them. */
    "@media print{@page{size:landscape;margin:0}\n" +
    "  body{background:#fff}\n" +
    "  .s{min-height:100vh;-webkit-print-color-adjust:exact;print-color-adjust:exact}}\n" +
    "</style></head>\n<body>\n" + body + "\n</body></html>\n";
}

function seed() {
  const now = Date.now();
  return [{
    id: "deck-welcome",
    title: "Welcome",
    theme: THEME_IDS[0],
    slides: [
      nowSlide({ layout: "title", title: "Slides",
        bullets: ["Decks live in the database, not in this browser"] }),
      nowSlide({ title: "What changed",
        bullets: [
          "The agent can read and write this deck",
          "Present mode runs offline - nothing is fetched",
          "Export writes one self-contained HTML file",
        ],
        notes: "Ask the agent to add a slide and watch the sidebar grow." }),
      nowSlide({ layout: "two-col", title: "Two columns",
        bullets: ["Drag a thumbnail to reorder", "Duplicate with the button or Ctrl-D"],
        bullets2: ["Pick a theme for the whole deck", "Override one slide's background"],
        notes: "The Outline button edits every slide at once as text." }),
    ],
    created: now,
    modified: now,
  }];
}

export async function apply(ctx) {
  const os = ctx.magnaOS;

  /* The domain is opened whether or not Postgres is configured, because the
     choice is made per call rather than at boot: `os.data` needs a signed-in
     caller with a workspace, and a command can arrive without one. */
  let domain = null;
  try { domain = await ctx.storageDomain.open(SPEC); }
  catch (e) { console.error("[app-slides] durable storage unavailable: " + e.message); }
  const table = domain ? domain.table("decks") : null;
  const mem = new Map();

  ctx.effect(() => () => { if (domain) domain.close().catch(() => {}); }, "app-slides: close storage domain");

  /* ---- the two stores ----------------------------------------------------
     Same five methods, so nothing below this point knows which one it has. */

  let localSeq = 0;
  const local = {
    kind: table ? "domain" : "memory",
    label: table ? "this host's storage domain" : "memory only (nothing is kept)",
    list: () => (table ? [...table.entries()].map(([, d]) => normDeck(d)) : [...mem.values()].map(normDeck)),
    get: (id) => {
      /* With a table this returns a decoded COPY, not the stored object.
         Mutating it changes nothing until it is `put` back — the Map it
         replaced returned the same reference, so in-place edits persisted by
         accident. Every mutating handler below ends in a `put`. */
      const d = table ? table.get(id) : mem.get(id);
      return d ? normDeck(d) : null;
    },
    put: async (deck) => {
      guardSize(deck);
      if (table) await table.put(deck.id, deck); else mem.set(deck.id, deck);
      return deck;
    },
    create: async (deck) => {
      const id = "deck-" + (++localSeq) + "-" + Date.now().toString(36);
      const made = { ...deck, id };
      await local.put(made);
      return made;
    },
    del: async (id) => {
      if (!table) return mem.delete(id);
      const had = table.get(id) !== undefined;
      await table.delete(id);
      return had;
    },
  };

  /* Postgres, as the signed-in user. `body` holds the deck, `meta` holds the
     one number a list needs — os.data.list deliberately omits `body`, and
     re-reading fifty decks to render fifty row labels is the cost that omission
     exists to avoid. */
  function pgStore(caller) {
    const rowDeck = (row) => normDeck({
      id: row.id,
      title: row.title,
      theme: (row.body && row.body.theme) || THEME_IDS[0],
      slides: (row.body && row.body.slides) || [],
      created: Date.parse(row.created_at) || Date.now(),
      modified: Date.parse(row.updated_at) || Date.now(),
    });
    return {
      kind: "postgres",
      label: "Postgres, workspace " + caller.workspaceId,
      async list() {
        const r = await os.data.list(caller, "slides", { kind: "deck" });
        return (r.documents || []).map((row) => ({
          id: row.id,
          title: row.title,
          theme: (row.meta && row.meta.theme) || THEME_IDS[0],
          /* From meta, because body is not here. A row written before meta
             carried it counts as one slide rather than crashing the sidebar. */
          slides: new Array(Math.max(1, Number(row.meta && row.meta.slides) || 1)),
          created: Date.parse(row.created_at) || Date.now(),
          modified: Date.parse(row.updated_at) || Date.now(),
        }));
      },
      async get(id) {
        try { return rowDeck(await os.data.read(caller, id)); }
        catch { return null; }
      },
      async put(deck) {
        guardSize(deck);
        await os.data.update(caller, deck.id, {
          title: deck.title,
          body: { theme: deck.theme, slides: deck.slides },
          meta: { slides: deck.slides.length, theme: deck.theme },
        });
        return deck;
      },
      async create(deck) {
        const row = await os.data.create(caller, "slides", {
          kind: "deck",
          title: deck.title,
          body: { theme: deck.theme, slides: deck.slides },
          meta: { slides: deck.slides.length, theme: deck.theme },
        });
        return { ...deck, id: row.id };
      },
      async del(id) { await os.data.remove(caller, id); return true; },
    };
  }

  /**
   * Which store this call gets. Decided per call, not per boot.
   *
   * No `os.data` means the deployment has no database, and the domain is the
   * whole answer — a developer without Postgres gets a working app, which is
   * the point of keeping the fallback at all.
   *
   * With `os.data` there is exactly one right place for a deck, and it is the
   * caller's workspace. A call that arrives without a session therefore gets an
   * error, NOT the local domain. Falling back there would be worse than
   * failing: the agent would write decks into a file the window never reads,
   * both halves would report success, and the user would be told their deck
   * exists while looking at a list that does not contain it. A refusal names
   * the problem; a silent second store hides it until somebody loses work.
   *
   * Today that is the agent's path. `os_invoke` passes `{actor:"agent"}` and
   * the harness has no user session to attach, so tool calls cannot reach
   * Postgres. Closing that needs a caller on the tool exec context, which is an
   * OS change and not this app's to make.
   */
  function storeFor(caller) {
    if (!os.data) return local;
    if (caller && caller.jwt && caller.workspaceId) return pgStore(caller);
    throw new Error(
      "slides: decks live in Postgres on this deployment, one workspace at a time, and this call " +
      "carried no signed-in session — so there is no workspace to read or write. Agent tool calls " +
      "do not yet carry the user's session; drive Slides from its window until they do.");
  }

  /* Seed an empty store once. Postgres is seeded per workspace, tracked here so
     the check is not repeated on every poll. The tradeoff is honest and small:
     a user who deletes every deck and restarts the harness gets the sample back
     once. Seeding on each `list` instead would resurrect it every two seconds. */
  const seeded = new Set();
  async function seedIfEmpty(store, key) {
    if (seeded.has(key)) return;
    seeded.add(key);
    const have = await store.list();
    if (have.length) return;
    for (const d of seed()) {
      const { id, ...rest } = d;
      await (store.kind === "postgres" ? store.create(normDeck(rest)) : store.put(normDeck(d)));
    }
  }

  /** Load a deck or say which one was missing. */
  async function need(store, id) {
    const d = await store.get(id);
    if (!d) throw new Error('slides: no deck "' + id + '"');
    return d;
  }

  /** Clamp an index into a deck rather than throwing on an off-by-one. */
  function at(deck, index) {
    const i = Number(index);
    if (!Number.isFinite(i) || i < 0 || i >= deck.slides.length) {
      throw new Error("slides: deck " + deck.id + " has no slide " + index +
                      " (it has " + deck.slides.length + ")");
    }
    return i;
  }

  async function touch(store, deck) {
    deck.modified = Date.now();
    await store.put(deck);
    return deck;
  }

  /* ---- the command bus ---------------------------------------------------
     The browser reaches this through POST /desktop/__os/invoke and the model
     through the os_invoke tool, so there is one implementation of each command
     and no way for the two paths to diverge.

     `caller` is the third argument the OS passes through — who is asking and in
     which workspace. It is never taken from `args`: a workspace id in a body is
     a workspace id a caller can forge. */
  async function invoke(command, args, caller) {
    /* Answered before `storeFor`, because the case worth reporting is the one
       where `storeFor` refuses. A window that can only say "something went
       wrong" leaves the user guessing at exactly the moment they need a fact. */
    if (command === "where") {
      if (!os.data) return { store: local.kind, label: local.label, workspace: null };
      if (caller && caller.jwt && caller.workspaceId) {
        return { store: "postgres", label: "Postgres — this workspace", workspace: caller.workspaceId };
      }
      return { store: "none", label: "no signed-in session, so no workspace to read", workspace: null };
    }

    const store = storeFor(caller);
    const key = store.kind === "postgres" ? caller.workspaceId : "local";

    switch (command) {
      case "list": {
        await seedIfEmpty(store, key);
        const all = await store.list();
        return {
          decks: all
            .sort((a, b) => b.modified - a.modified)
            .map((d) => ({ id: d.id, title: d.title, theme: d.theme,
                           slides: d.slides.length, modified: d.modified })),
        };
      }

      case "read":
        return need(store, args.id);

      case "create": {
        const slides = Array.isArray(args.slides) && args.slides.length
          ? args.slides.map((s) => normSlide(s, null))
          : [nowSlide({ layout: "title", title: String(args.title || "Untitled deck") })];
        const t = Date.now();
        const made = await store.create(normDeck({
          id: "", title: args.title || "Untitled deck",
          theme: args.theme, slides, created: t, modified: t,
        }));
        return { id: made.id, title: made.title, slides: made.slides.length, theme: made.theme };
      }

      /* Replace the whole deck. This is what the window sends on save: the
         editor holds the authoritative copy while it is open, and a
         slide-by-slide diff would be a lot of machinery for a document that is
         a few kilobytes.

         Images are the exception and they are why slides carry a sid. A save
         does not send picture data — it would not fit in the 1 MB request body
         with anything else — so each incoming slide is merged over the stored
         slide with the same sid and keeps its image. Position cannot do this
         job: reorder then save and slide 5's photograph would land on slide 1. */
      case "save": {
        const d = await need(store, args.id);
        const prior = new Map(d.slides.map((s) => [s.sid, s]));
        if (typeof args.title === "string") d.title = args.title.slice(0, 200);
        if (typeof args.theme === "string" && THEME_IDS.indexOf(args.theme) >= 0) d.theme = args.theme;
        if (Array.isArray(args.slides)) {
          d.slides = args.slides.map((s) => normSlide(s, prior.get(s && s.sid) || null));
          if (!d.slides.length) d.slides = [nowSlide({ layout: "title" })];
        }
        await touch(store, d);
        return { id: d.id, slides: d.slides.length, theme: d.theme };
      }

      /* The theme on its own, so a model can restyle a deck without rewriting
         it and the picker does not have to send every slide back. */
      case "set_theme": {
        const d = await need(store, args.id);
        if (THEME_IDS.indexOf(args.theme) < 0) {
          throw new Error('slides: "' + args.theme + '" is not a theme. Use one of: ' + THEME_IDS.join(", ") + ".");
        }
        d.theme = args.theme;
        await touch(store, d);
        return { id: d.id, theme: d.theme };
      }

      case "add_slide": {
        const d = await need(store, args.id);
        const slide = nowSlide({
          title: String(args.title || ""),
          bullets: Array.isArray(args.bullets) ? args.bullets.map(String)
                 : args.bullets ? [String(args.bullets)] : [],
          bullets2: Array.isArray(args.bullets2) ? args.bullets2.map(String) : [],
          notes: String(args.notes || ""),
          layout: LAYOUTS.indexOf(args.layout) >= 0 ? args.layout : "bullets",
          background: isBackground(args.background) ? String(args.background || "") : "",
        });
        /* Append by default; `index` inserts. A model building a deck top to
           bottom should not have to compute a position. */
        const where = args.index == null ? d.slides.length
                    : Math.max(0, Math.min(Number(args.index), d.slides.length));
        d.slides.splice(where, 0, slide);
        await touch(store, d);
        return { id: d.id, index: where, sid: slide.sid, slides: d.slides.length };
      }

      case "write_slide": {
        const d = await need(store, args.id);
        const i = at(d, args.index);
        d.slides[i] = normSlide({ ...args, sid: d.slides[i].sid, index: undefined, id: undefined },
                                d.slides[i]);
        await touch(store, d);
        return { id: d.id, index: i };
      }

      /* Duplicate, with a NEW sid. Sharing the sid would make the copy and the
         original the same slide as far as `save` is concerned, and editing one
         would silently rewrite the other's picture. */
      case "duplicate_slide": {
        const d = await need(store, args.id);
        const i = at(d, args.index);
        const copy = { ...d.slides[i], sid: nextSid(), bullets: d.slides[i].bullets.slice(),
                       bullets2: d.slides[i].bullets2.slice() };
        d.slides.splice(i + 1, 0, copy);
        await touch(store, d);
        return { id: d.id, index: i + 1, sid: copy.sid, slides: d.slides.length };
      }

      /* Reorder. `to` is the position the slide ends up at AFTER it is lifted
         out, which is what a drag means and what the sidebar computes. */
      case "move_slide": {
        const d = await need(store, args.id);
        const from = at(d, args.from);
        const to = Math.max(0, Math.min(Number(args.to), d.slides.length - 1));
        if (from !== to) {
          const [s] = d.slides.splice(from, 1);
          d.slides.splice(to, 0, s);
          await touch(store, d);
        }
        return { id: d.id, from, to };
      }

      /* Its own command so a picture never rides inside a whole-deck save —
         see MAX_IMAGE for the 1 MB body limit that forces the split. */
      case "set_image": {
        const d = await need(store, args.id);
        const i = at(d, args.index);
        d.slides[i].image = cleanImage(args.image, "a slide image");
        await touch(store, d);
        return { id: d.id, index: i, bytes: d.slides[i].image.length };
      }

      case "delete_slide": {
        const d = await need(store, args.id);
        const i = at(d, args.index);
        /* A deck with no slides has nothing to render and no way back through
           the UI, so the last one stays. */
        if (d.slides.length <= 1) throw new Error("slides: a deck keeps at least one slide");
        d.slides.splice(i, 1);
        await touch(store, d);
        return { id: d.id, slides: d.slides.length };
      }

      case "delete": {
        if (!(await store.del(args.id))) throw new Error('slides: no deck "' + args.id + '"');
        return { deleted: args.id };
      }

      case "outline": {
        const d = await need(store, args.id);
        return { id: d.id, title: d.title, theme: d.theme, outline: formatOutline(d) };
      }

      /* Rewrite the whole deck from text. Every slide is replaced, which is the
         point — restructuring a deck by moving lines is the thing the
         slide-by-slide editor is bad at. */
      case "set_outline": {
        const d = await need(store, args.id);
        const parsed = parseOutline(args.outline, d);
        d.title = parsed.title.slice(0, 200);
        d.theme = parsed.theme;
        d.slides = parsed.slides;
        await touch(store, d);
        return { id: d.id, title: d.title, theme: d.theme, slides: d.slides.length };
      }

      case "export": {
        const d = await need(store, args.id);
        return { id: d.id, title: d.title, filename: d.title.replace(/[^\w.-]+/g, "-") + ".html",
                 html: exportHtml(d) };
      }

      default:
        throw new Error('slides: unknown command "' + command + '"');
    }
  }

  const dispose = os.registerApp({
    id: "slides",
    name: "Slides",
    publisher: "Magna",
    version: "0.2.0",
    pkg: "@magna/app-slides",
    icon: "i-slides",
    tile: "g-slides",
    /* The minimum grew with the toolbar. Measured rather than guessed: below
       940 the two bars wrap and take 150px of height instead of 83, so a 400px
       window left the slide itself about 220px. Nothing ever overflows
       horizontally — the bars wrap — but a stage you cannot see is not a
       working window. */
    window: { w: 1040, h: 700, minW: 560, minH: 460, multi: false },
    placement: { dock: true, desktop: true, order: 25 },
    aliases: ["slides", "deck", "decks", "presentation", "present", "ppt", "powerpoint"],
    permissions: { grant: ["slides:read", "slides:write"], deny: ["fs:write", "net:egress"] },
    contributes: {
      tools: ["slides_list", "slides_read", "slides_create", "slides_add", "slides_write",
              "slides_outline", "slides_set_outline"],
      commands: ["list", "read", "create", "save", "set_theme", "add_slide", "write_slide",
                 "duplicate_slide", "move_slide", "set_image", "delete_slide", "delete",
                 "outline", "set_outline", "export", "where"],
      /* Polling these must not enter the journal. `export` and `outline` render
         rather than store, so they belong here too. */
      readOnly: ["list", "read", "export", "outline", "where"],
      /* How these look as a form, so the Workflow palette offers real fields
         instead of a hand-written JSON blob. `pick` resolves options by calling
         the command in `from`, so the list is the decks that exist right now. */
      commandParams: {
        create: [
          { k: "title", l: "Deck title", t: "text", d: "", req: true },
          { k: "theme", l: "Theme", t: "sel", o: THEME_IDS, d: THEME_IDS[0] },
        ],
        add_slide: [
          { k: "id", l: "Deck", t: "pick", d: "",
            from: { command: "list", list: "decks", value: "id", label: "title" } },
          { k: "title", l: "Slide title", t: "text", d: "{{main}}" },
          { k: "layout", l: "Layout", t: "sel", o: LAYOUTS, d: "bullets" },
          { k: "notes", l: "Speaker notes", t: "area", d: "" },
        ],
        write_slide: [
          { k: "id", l: "Deck", t: "pick", d: "",
            from: { command: "list", list: "decks", value: "id", label: "title" } },
          { k: "index", l: "Slide number (from 0)", t: "text", d: "0" },
          { k: "title", l: "Slide title", t: "text", d: "" },
          { k: "notes", l: "Speaker notes", t: "area", d: "" },
        ],
        set_theme: [
          { k: "id", l: "Deck", t: "pick", d: "",
            from: { command: "list", list: "decks", value: "id", label: "title" } },
          { k: "theme", l: "Theme", t: "sel", o: THEME_IDS, d: THEME_IDS[0] },
        ],
        set_outline: [
          { k: "id", l: "Deck", t: "pick", d: "",
            from: { command: "list", list: "decks", value: "id", label: "title" } },
          { k: "outline", l: "The whole deck as text", t: "area", d: "{{main}}",
            hint: "# title, then ## per slide, - bullets, > notes." },
        ],
        outline: [
          { k: "id", l: "Deck", t: "pick", d: "",
            from: { command: "list", list: "decks", value: "id", label: "title" } },
        ],
        read: [
          { k: "id", l: "Deck", t: "pick", d: "",
            from: { command: "list", list: "decks", value: "id", label: "title" } },
        ],
        export: [
          { k: "id", l: "Deck", t: "pick", d: "",
            from: { command: "list", list: "decks", value: "id", label: "title" } },
        ],
        delete: [
          { k: "id", l: "Deck", t: "pick", d: "",
            from: { command: "list", list: "decks", value: "id", label: "title" } },
        ],
      },
    },
    clientRoot: resolve(HERE, "..", "client"),
    clientEntry: "app.js",
  }, invoke);

  /* The scoped handle stamps `appId` itself, so this app cannot log activity
     in another app's name even if it tried. */
  const scope = dispose.scope;

  /* ---- tools -------------------------------------------------------------
     Prefixed by owner: the harness tool registry is one flat namespace and
     duplicate registration throws.

     Every one of these forwards `exec.caller` as the third argument, the same
     one the browser's session supplies. Without it the model would write into
     the local store while the person read from Postgres, and each would be
     certain the other had lost their deck. */

  const callerOf = (exec) => (exec && exec.caller) || null;
  const sessionOf = (exec) => (exec && exec.agent ? exec.agent.session.id : null);

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "slides_list",
    description: "List the decks in the user's MagnaVERSE Slides app, most recently changed first.",
    parameters: {},
    output: {
      schema: { type: "object", additionalProperties: false, properties: {
        decks: { type: "array", items: { type: "object", additionalProperties: true, properties: {
          id: { type: "string" }, title: { type: "string" }, slides: { type: "number" },
          theme: { type: "string" } } } } } },
      render: (_a, v) => [{ type: "text", text: v.decks.length
        ? "Decks: " + v.decks.map((d) => d.title + " (" + d.id + ", " + d.slides + " slides)").join("; ")
        : "There are no decks yet." }],
    },
    execute: (_a, exec) => invoke("list", {}, callerOf(exec)),
    presentCall: () => ({ card: "generic", title: "List decks", kind: "other" }),
  })), "app-slides: tool slides_list");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "slides_read",
    description: "Read one deck by id, including every slide's title, bullets, notes and layout.",
    parameters: { id: { type: "string", required: true, description: "The deck id." } },
    output: {
      schema: { type: "object", additionalProperties: true, properties: {
        id: { type: "string" }, title: { type: "string" }, theme: { type: "string" },
        slides: { type: "array" } } },
      render: (_a, v) => [{ type: "text", text: "# " + v.title + "\n\n" + v.slides.map((s, i) =>
        (i + 1) + ". " + (s.title || "(untitled)") +
        (s.bullets.length ? "\n   - " + s.bullets.join("\n   - ") : "")).join("\n") }],
    },
    async execute(args, exec) {
      const r = await invoke("read", args, callerOf(exec));
      scope.observe({ actor: "agent", verb: "read", target: r.id, summary: 'read deck "' + r.title + '"',
                      sessionId: sessionOf(exec) });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: "Read deck " + a.id, kind: "other", rawInput: a }),
  })), "app-slides: tool slides_read");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "slides_create",
    description:
      "Create a new deck in the user's Slides app and return its id. The deck appears in their " +
      "Slides window immediately. Create the deck first, then add slides to it with slides_add — " +
      "or write the whole deck at once with slides_set_outline, which is usually fewer calls.",
    parameters: {
      title: { type: "string", required: true, description: "Deck title. Also used for the opening slide." },
      theme: { type: "string", enum: THEME_IDS, description: "Palette for the whole deck. Defaults to midnight." },
    },
    output: {
      schema: { type: "object", additionalProperties: false, properties: {
        id: { type: "string" }, title: { type: "string" }, slides: { type: "number" },
        theme: { type: "string" } } },
      render: (_a, v) => [{ type: "text", text: 'Created the deck "' + v.title + '" as ' + v.id + "." }],
    },
    async execute(args, exec) {
      const r = await invoke("create", args, callerOf(exec));
      scope.observe({ actor: "agent", verb: "create", target: r.id, summary: 'created the deck "' + r.title + '"',
                      sessionId: sessionOf(exec) });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: 'Create deck "' + a.title + '"', kind: "other", rawInput: a }),
  })), "app-slides: tool slides_create");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "slides_add",
    description:
      "Add a slide to the end of an existing deck. Layouts: bullets (a title and points), " +
      "title (a large centred opener), section (a divider), quote (one large quotation with the " +
      "first bullet as the attribution), two-col (bullets and bullets2 side by side), " +
      "image-text (a picture beside the points; add the picture from the app), full-bleed " +
      "(the quotation over the whole slide). Speaker notes are never shown on the slide itself.",
    parameters: {
      id: { type: "string", required: true, description: "The deck id." },
      title: { type: "string", required: true, description: "The slide's heading, or the quotation for a quote layout." },
      bullets: { type: "array", items: { type: "string" }, description: "Points on the slide." },
      bullets2: { type: "array", items: { type: "string" }, description: "The right column, for the two-col layout." },
      notes: { type: "string", description: "Speaker notes, shown only in present mode." },
      layout: { type: "string", enum: LAYOUTS, description: "Defaults to bullets." },
      background: { type: "string",
        description: "auto, bg, panel, accent, ink, or a hex like #204080. Prefer a token so the slide follows the theme." },
    },
    output: {
      schema: { type: "object", additionalProperties: false, properties: {
        id: { type: "string" }, index: { type: "number" }, sid: { type: "string" },
        slides: { type: "number" } } },
      render: (_a, v) => [{ type: "text", text: "Added slide " + (v.index + 1) + ". The deck now has " +
        v.slides + " slides." }],
    },
    async execute(args, exec) {
      const r = await invoke("add_slide", args, callerOf(exec));
      scope.observe({ actor: "agent", verb: "write", target: r.id,
                      summary: "added a slide to " + r.id, sessionId: sessionOf(exec) });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: 'Add slide "' + a.title + '"', kind: "other", rawInput: a }),
  })), "app-slides: tool slides_add");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "slides_write",
    description:
      "Rewrite one slide of a deck, addressed by its zero-based position. Only the fields you " +
      "pass are changed. Use slides_read first to see what is there.",
    parameters: {
      id: { type: "string", required: true, description: "The deck id." },
      index: { type: "number", required: true, description: "Zero-based slide position." },
      title: { type: "string", description: "New heading." },
      bullets: { type: "array", items: { type: "string" }, description: "Replaces every bullet." },
      bullets2: { type: "array", items: { type: "string" }, description: "Replaces the right column." },
      notes: { type: "string", description: "New speaker notes." },
      layout: { type: "string", enum: LAYOUTS },
      background: { type: "string", description: "auto, bg, panel, accent, ink, or a hex." },
    },
    output: {
      schema: { type: "object", additionalProperties: false, properties: {
        id: { type: "string" }, index: { type: "number" } } },
      render: (_a, v) => [{ type: "text", text: "Rewrote slide " + (v.index + 1) + " of " + v.id + "." }],
    },
    async execute(args, exec) {
      const r = await invoke("write_slide", args, callerOf(exec));
      scope.observe({ actor: "agent", verb: "write", target: r.id,
                      summary: "rewrote slide " + (r.index + 1) + " of " + r.id,
                      sessionId: sessionOf(exec) });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: "Rewrite slide " + (a.index + 1), kind: "other", rawInput: a }),
  })), "app-slides: tool slides_write");

  /* The outline pair is the reason a model can restructure a deck at all.
     Reordering through slides_write means reading every slide, working out the
     permutation and issuing one call per slide — and getting it wrong halfway
     leaves the deck scrambled. One read and one write cannot half-apply. */

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "slides_outline",
    description:
      "Read a whole deck as one plain-text outline: '# title' then '@theme <id>', then '## heading' " +
      "per slide with an optional '[layout]' prefix, '- ' bullets, '| ' right-column bullets, " +
      "'> ' speaker notes, '@bg <token>' and '@image <handle>'. Read this, edit the text, and write " +
      "it back with slides_set_outline to reorder, merge, split or restyle a deck in one call.",
    parameters: { id: { type: "string", required: true, description: "The deck id." } },
    output: {
      schema: { type: "object", additionalProperties: true, properties: {
        id: { type: "string" }, title: { type: "string" }, outline: { type: "string" } } },
      render: (_a, v) => [{ type: "text", text: v.outline }],
    },
    async execute(args, exec) {
      const r = await invoke("outline", args, callerOf(exec));
      scope.observe({ actor: "agent", verb: "read", target: r.id,
                      summary: 'read the outline of "' + r.title + '"', sessionId: sessionOf(exec) });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: "Outline " + a.id, kind: "other", rawInput: a }),
  })), "app-slides: tool slides_outline");

  ctx.effect(() => ctx.tools.register(defineTool({
    name: "slides_set_outline",
    description:
      "Replace every slide of a deck from a plain-text outline. This is destructive: the text you " +
      "send becomes the deck. Call slides_outline first and edit what it returns, so the '@image' " +
      "handles are preserved — a handle you drop takes its picture with it.",
    parameters: {
      id: { type: "string", required: true, description: "The deck id." },
      outline: { type: "string", required: true, description: "The whole deck in the outline grammar." },
    },
    output: {
      schema: { type: "object", additionalProperties: false, properties: {
        id: { type: "string" }, title: { type: "string" }, theme: { type: "string" },
        slides: { type: "number" } } },
      render: (_a, v) => [{ type: "text", text: 'Rewrote "' + v.title + '" — ' + v.slides + " slides, " +
        v.theme + " theme." }],
    },
    async execute(args, exec) {
      const r = await invoke("set_outline", args, callerOf(exec));
      scope.observe({ actor: "agent", verb: "write", target: r.id,
                      summary: 'rewrote the deck "' + r.title + '" from an outline',
                      sessionId: sessionOf(exec) });
      return r;
    },
    presentCall: (a) => ({ card: "generic", title: "Rewrite deck " + a.id + " from an outline",
                           kind: "other", rawInput: a }),
  })), "app-slides: tool slides_set_outline");

  console.log("[app-slides] layer 3 registered - 16 commands, 7 tools, " +
              THEMES.length + " themes, " + LAYOUTS.length + " layouts, no CDN");
}
