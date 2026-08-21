/* Deck themes — the single definition, imported by BOTH halves of this app.
 *
 * It lives in client/ rather than lib/ because that directory is the one the OS
 * serves (clientRoot, any file under it, see http.js "layer 3 assets"), so the
 * browser can import it as ./themes.js. Node has no trouble reaching the other
 * way: lib/index.js imports ../client/themes.js and this file touches no
 * browser global, so it loads in both places unchanged.
 *
 * That direction matters. The obvious alternative — a palette in lib for the
 * export and a matching one in client for the editor — is two lists that drift.
 * The first time somebody adjusts an accent in one and not the other, the
 * exported file stops looking like what the user built, and nothing reports it
 * because both halves are individually correct. One list cannot drift.
 *
 * A theme is deliberately six colours and nothing else. Fonts stay out: this
 * app ships no font files and must not fetch any, so a theme naming a typeface
 * would either be a lie or a request to a CDN.
 */

/**
 * @typedef {{id:string,label:string,dark:boolean,bg:string,panel:string,
 *            ink:string,body:string,muted:string,accent:string,rule:string}} Theme
 */

/** @type {Theme[]} */
export const THEMES = [
  /* First in the list is the default, and it is the palette the app already
     shipped with. Existing decks were exported against these exact values, so
     re-exporting one after this change must produce the same file. */
  { id: "midnight", label: "Midnight", dark: true,
    bg: "#0e1013", panel: "#15181d", ink: "#ffffff",
    body: "#c6cad2", muted: "#9aa1ad", accent: "#3b82f6", rule: "#23262c" },

  { id: "paper", label: "Paper", dark: false,
    bg: "#fbf8f3", panel: "#f1eade", ink: "#1b1a17",
    body: "#45413a", muted: "#7a7469", accent: "#b45309", rule: "#e3dbcc" },

  { id: "slate", label: "Slate", dark: false,
    bg: "#f7f8fa", panel: "#eaeef4", ink: "#0f1219",
    body: "#3d4450", muted: "#6f7889", accent: "#2563eb", rule: "#dde2ea" },

  { id: "ember", label: "Ember", dark: true,
    bg: "#17110f", panel: "#201815", ink: "#fff7f2",
    body: "#dcc9bf", muted: "#a3897d", accent: "#f97316", rule: "#33251f" },

  { id: "forest", label: "Forest", dark: true,
    bg: "#0c1411", panel: "#122019", ink: "#f0fbf5",
    body: "#bcd3c6", muted: "#84a293", accent: "#34d399", rule: "#1e3128" },

  /* Not a mood. This one exists because a projector in a bright room destroys
     every low-contrast palette above it, and "the slides were unreadable in the
     room" is the failure this app is for. */
  { id: "contrast", label: "High contrast", dark: false,
    bg: "#ffffff", panel: "#eeeeee", ink: "#000000",
    body: "#161616", muted: "#454545", accent: "#0b57d0", rule: "#c2c2c2" },
];

export const THEME_IDS = THEMES.map((t) => t.id);

/** The named theme, or the default. Never null: a deck must always render. */
export function themeOf(id) {
  for (const t of THEMES) if (t.id === id) return t;
  return THEMES[0];
}

/* ---- per-slide backgrounds ------------------------------------------------
   Tokens, not colours. A slide storing "panel" follows the deck when the theme
   changes; a slide storing "#15181d" does not, and a deck where six slides
   quietly kept the old theme's grey is exactly the inconsistency a theme picker
   is supposed to remove. A literal hex is still allowed — an explicit override
   is a real thing to want — but it is the exception you have to choose. */
export const BACKGROUNDS = [
  { id: "auto",   label: "Theme default" },
  { id: "bg",     label: "Base" },
  { id: "panel",  label: "Panel" },
  { id: "accent", label: "Accent" },
  { id: "ink",    label: "Ink" },
];

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** #abc and #aabbcc only, normalised to six digits. Anything else is null. */
export function normHex(v) {
  const s = String(v == null ? "" : v).trim();
  if (!HEX.test(s)) return null;
  if (s.length === 4) return ("#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
  return s.toLowerCase();
}

/** True for a value this app is willing to store as a background. */
export function isBackground(v) {
  const s = String(v == null ? "" : v).trim();
  if (!s) return true;
  for (const b of BACKGROUNDS) if (b.id === s) return true;
  return normHex(s) != null;
}

/** WCAG relative luminance. Used to decide text colour, not to grade it. */
export function luminance(hex) {
  const h = normHex(hex) || "#000000";
  const n = parseInt(h.slice(1), 16);
  const chan = (c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan((n >> 16) & 255) + 0.7152 * chan((n >> 8) & 255) + 0.0722 * chan(n & 255);
}

/** Contrast ratio between two hexes, 1..21. */
export function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The literal colour a background token means under a given theme. */
export function resolveBg(theme, token) {
  const s = String(token == null ? "" : token).trim();
  if (!s || s === "auto") return null;              /* caller decides per layout */
  if (s === "bg") return theme.bg;
  if (s === "panel") return theme.panel;
  if (s === "accent") return theme.accent;
  if (s === "ink") return theme.ink;
  return normHex(s);
}

/* Generic text ramps for a background the theme did not design for — an accent
   fill, an ink fill, a hex somebody typed. Translucent white/black rather than
   fixed greys so the ramp sits on whatever hue is underneath instead of
   fighting it. */
const ON_DARK = { ink: "#ffffff", body: "rgba(255,255,255,.86)",
                  muted: "rgba(255,255,255,.62)", rule: "rgba(255,255,255,.26)" };
const ON_LIGHT = { ink: "#000000", body: "rgba(0,0,0,.80)",
                   muted: "rgba(0,0,0,.55)", rule: "rgba(0,0,0,.20)" };

/**
 * The six colours one slide actually renders with.
 *
 * The interesting case is a slide whose background is the theme's own accent.
 * Keeping `accent` for the bullet marks there would draw them in the background
 * colour — invisible, and invisible in a way that only shows up on a projector.
 * So when the slide's background is not one the theme was designed around, the
 * ramp is recomputed from its luminance and the accent is only kept if it still
 * reads against it.
 *
 * @param theme  {Theme}
 * @param slide  {{layout?:string, background?:string}}
 * @returns {{bg:string,ink:string,body:string,muted:string,accent:string,rule:string,designed:boolean}}
 */
export function paletteFor(theme, slide) {
  const s = slide || {};
  let bg = resolveBg(theme, s.background);
  if (!bg) {
    /* "auto" is not one colour. A section divider is a divider because it sits
       on the panel tone while everything around it sits on the base. */
    bg = (s.layout === "section" || s.layout === "full-bleed") ? theme.panel : theme.bg;
  }
  const designed = bg === theme.bg || bg === theme.panel;
  if (designed) {
    return { bg, ink: theme.ink, body: theme.body, muted: theme.muted,
             accent: theme.accent, rule: theme.rule, designed: true };
  }
  const ramp = luminance(bg) < 0.42 ? ON_DARK : ON_LIGHT;
  /* 3:1 is the large-text threshold, and a bullet mark is a graphic. Below it
     the accent is dropped for the ramp's own ink rather than kept for looks. */
  const accent = contrast(theme.accent, bg) >= 3 ? theme.accent : ramp.ink;
  return { bg, ink: ramp.ink, body: ramp.body, muted: ramp.muted,
           accent, rule: ramp.rule, designed: false };
}

/**
 * A last filter before any of this reaches a `style` attribute.
 *
 * Everything above returns a hex or an rgba() this file wrote, so in practice
 * nothing is ever removed. It is here because a background can be a value a
 * person typed, the export is a file that gets opened outside this app, and the
 * distance between those two facts is where a payload would live. Cheap, and it
 * means the export cannot be made to carry markup no matter what is stored.
 */
export function safeCss(v) {
  return String(v == null ? "" : v).replace(/[^#0-9a-zA-Z.,()%\s-]/g, "");
}
