/* Notes — the browser half of @magna/app-notes.
 *
 * Served by the OS from this package's own directory at
 * /desktop/plugins/notes/app.js. Nothing is copied or bundled, so removing the
 * plugin removes the route with it.
 *
 * Everything goes through the host API handed to mount(): no fetch to /api, no
 * knowledge of sessions, no storage of its own. That is what makes the app
 * replaceable and its activity visible to Brain.
 *
 * ── The shape of the window follows the shape of the act ────────────────────
 * Capture first: the bar across the top is always there, always empty, and one
 * Enter turns what is in it into a note without moving the focus. Three
 * thoughts in ten seconds is three Enters. Everything else — the list, the
 * editor, tags, pinning, Markdown — is for later, when there is time, and none
 * of it stands between a thought and its being written down.
 */

export const manifest = { id: "notes", name: "Notes" };

/* How long after the last keystroke a save fires. Docs saves on blur alone,
   which is right for a document you are deliberately writing; a note is
   something you abandon mid-sentence when the call starts, and blur is not
   guaranteed to happen at all. */
const SAVE_AFTER_MS = 900;

/* The list refresh. The store is on the host, so an agent filing a note through
   notes_create must appear here without a reload. */
const POLL_MS = 3000;

export function mount(host, root, win) {
  root.innerHTML = "";
  /* Never assign root.className: this element is the Console's own window body
     and its class is what positions it below the title bar. Assigning wipes it
     and the app draws over the titlebar. Styling is scoped by the data-mv-app
     attribute the OS stamps here, so no class is needed. */

  const uid = "nt-" + ((win && win.id) || Math.random().toString(36).slice(2, 7));

  const style = document.createElement("style");
  /* Every selector is scoped under the attribute. An unscoped .nt-list would
     land in the same global sheet as the Console's own rules and win or lose by
     load order — the Brain plugin's layout collapsed exactly that way.
     Every colour carries a literal fallback, because the theme variables are
     defined in the theme stylesheets and are undefined before one applies. */
  style.textContent = `
[data-mv-app="notes"]{display:flex;flex-direction:column;height:100%;min-height:0;font-size:14px}

[data-mv-app="notes"] .nt-cap{flex:none;display:flex;gap:8px;align-items:center;padding:9px 11px;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="notes"] .nt-capin{flex:1;min-width:0;font:inherit;font-size:14px;padding:9px 12px;
  border-radius:10px;background:var(--glass-1, rgba(255,255,255,.03));color:var(--tx, #fff);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="notes"] .nt-capin::placeholder{color:var(--tx-4, #6d7480)}
[data-mv-app="notes"] .nt-capin:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="notes"] button{font:inherit;cursor:pointer}
[data-mv-app="notes"] .nt-btn{min-height:32px;padding:0 11px;font-size:12.5px;border-radius:9px;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #c6cad2)}
[data-mv-app="notes"] .nt-btn:hover:not(:disabled){color:var(--tx, #fff);background:var(--glass-3, rgba(255,255,255,.10))}
[data-mv-app="notes"] .nt-btn:disabled{opacity:.4;cursor:default}
[data-mv-app="notes"] .nt-btn.primary{background:var(--accent, #3b82f6);border-color:transparent;color:#fff}
[data-mv-app="notes"] .nt-btn[aria-pressed="true"]{border-color:var(--accent, #3b82f6);color:var(--tx, #fff)}

[data-mv-app="notes"] .nt-body{flex:1;display:flex;min-height:0}
[data-mv-app="notes"] .nt-side{width:264px;flex:none;display:flex;flex-direction:column;min-height:0;
  border-right:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="notes"] .nt-find{margin:9px 10px 6px;font:inherit;font-size:13px;padding:7px 10px;border-radius:9px;
  background:var(--glass-1, rgba(255,255,255,.03));color:var(--tx, #fff);
  border:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="notes"] .nt-find:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="notes"] .nt-find::placeholder{color:var(--tx-4, #6d7480)}
[data-mv-app="notes"] .nt-tags{display:flex;flex-wrap:wrap;gap:5px;padding:2px 10px 8px;max-height:88px;overflow-y:auto}
[data-mv-app="notes"] .nt-tag{border-radius:999px;padding:3px 9px;font-size:11.5px;
  border:1px solid var(--glass-line, rgba(255,255,255,.11));background:transparent;color:var(--tx-3, #9aa1ad)}
[data-mv-app="notes"] .nt-tag:hover{color:var(--tx, #fff);background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="notes"] .nt-tag[aria-pressed="true"]{background:var(--accent, #3b82f6);border-color:transparent;color:#fff}
[data-mv-app="notes"] .nt-tag .n{opacity:.6;margin-left:5px;font-variant-numeric:tabular-nums}

[data-mv-app="notes"] .nt-list{flex:1;overflow-y:auto;padding:0 6px 8px;display:flex;flex-direction:column;gap:3px}
[data-mv-app="notes"] .nt-item{display:block;width:100%;text-align:left;padding:8px 10px;border-radius:9px;
  border:1px solid transparent;background:transparent;color:var(--tx-2, #c6cad2);min-height:auto}
[data-mv-app="notes"] .nt-item:hover{background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="notes"] .nt-item[aria-current="true"]{background:var(--glass-3, rgba(255,255,255,.09));
  border-color:var(--accent, #3b82f6);color:var(--tx, #fff)}
[data-mv-app="notes"] .nt-t{display:flex;gap:6px;align-items:baseline}
[data-mv-app="notes"] .nt-t b{font-weight:600;font-size:13px;line-height:1.35;flex:1;min-width:0;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="notes"] .nt-when{font-size:10.5px;color:var(--tx-4, #6d7480);flex:none;font-variant-numeric:tabular-nums}
[data-mv-app="notes"] .nt-pin{color:var(--accent, #3b82f6);font-size:11px;flex:none}
[data-mv-app="notes"] .nt-p{font-size:12px;line-height:1.45;color:var(--tx-4, #6d7480);margin-top:2px;
  overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
[data-mv-app="notes"] .nt-its{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}
[data-mv-app="notes"] .nt-its span{font-size:10.5px;padding:1px 6px;border-radius:999px;
  color:var(--tx-3, #9aa1ad);background:var(--glass-2, rgba(255,255,255,.06))}
[data-mv-app="notes"] .nt-none{padding:16px 12px;color:var(--tx-4, #6d7480);font-size:12.5px;line-height:1.6}

[data-mv-app="notes"] .nt-main{flex:1;display:flex;flex-direction:column;min-width:0;min-height:0}
[data-mv-app="notes"] .nt-head{flex:none;display:flex;gap:7px;align-items:center;padding:8px 11px;flex-wrap:wrap;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="notes"] .nt-title{flex:1;min-width:140px;font:inherit;font-size:15px;font-weight:600;
  background:transparent;border:1px solid transparent;color:var(--tx, #fff);padding:5px 7px;border-radius:8px}
[data-mv-app="notes"] .nt-title:hover{border-color:var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="notes"] .nt-title:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="notes"] .nt-tagin{width:190px;font:inherit;font-size:12px;padding:5px 8px;border-radius:8px;
  background:var(--glass-1, rgba(255,255,255,.03));color:var(--tx-2, #c6cad2);
  border:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="notes"] .nt-tagin:focus{outline:0;border-color:var(--accent, #3b82f6)}

[data-mv-app="notes"] .nt-edit{flex:1;width:100%;min-height:0;border:0;background:transparent;
  color:var(--tx-2, #c6cad2);font:inherit;font-size:14px;line-height:1.7;padding:16px 18px;resize:none}
[data-mv-app="notes"] .nt-edit:focus{outline:0}
[data-mv-app="notes"] .nt-prev{flex:1;min-height:0;overflow-y:auto;padding:16px 18px;
  color:var(--tx-2, #c6cad2);font-size:14px;line-height:1.7}
[data-mv-app="notes"] .nt-prev h1,[data-mv-app="notes"] .nt-prev h2,[data-mv-app="notes"] .nt-prev h3,
[data-mv-app="notes"] .nt-prev h4,[data-mv-app="notes"] .nt-prev h5,[data-mv-app="notes"] .nt-prev h6{
  color:var(--tx, #fff);font-weight:650;line-height:1.3;margin:1.1em 0 .45em}
[data-mv-app="notes"] .nt-prev h1{font-size:22px}
[data-mv-app="notes"] .nt-prev h2{font-size:18px}
[data-mv-app="notes"] .nt-prev h3{font-size:15.5px}
[data-mv-app="notes"] .nt-prev h4,[data-mv-app="notes"] .nt-prev h5,[data-mv-app="notes"] .nt-prev h6{font-size:14px}
[data-mv-app="notes"] .nt-prev p{margin:0 0 .8em}
[data-mv-app="notes"] .nt-prev ul,[data-mv-app="notes"] .nt-prev ol{margin:0 0 .8em;padding-left:1.4em}
[data-mv-app="notes"] .nt-prev li{margin:.2em 0}
[data-mv-app="notes"] .nt-prev blockquote{margin:0 0 .8em;padding:.15em 0 .15em 14px;
  border-left:3px solid var(--accent, #3b82f6);color:var(--tx-3, #9aa1ad)}
[data-mv-app="notes"] .nt-prev hr{border:0;border-top:1px solid var(--glass-line, rgba(255,255,255,.11));margin:1.2em 0}
[data-mv-app="notes"] .nt-prev a{color:var(--accent, #3b82f6)}
[data-mv-app="notes"] .nt-prev code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;
  padding:1px 5px;border-radius:5px;background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx, #fff)}
[data-mv-app="notes"] .nt-prev pre{margin:0 0 .9em;padding:11px 13px;border-radius:10px;overflow-x:auto;
  background:var(--glass-1, rgba(255,255,255,.03));border:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="notes"] .nt-prev pre code{background:transparent;padding:0;font-size:12.5px;line-height:1.6}
[data-mv-app="notes"] .nt-prev .nt-ck{margin-right:6px;color:var(--accent, #3b82f6)}
[data-mv-app="notes"] .nt-prev .nt-hash{color:var(--accent, #3b82f6)}
[data-mv-app="notes"] .nt-prev .nt-blank{color:var(--tx-4, #6d7480)}

[data-mv-app="notes"] .nt-foot{flex:none;display:flex;gap:10px;align-items:center;padding:6px 12px;
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11));font-size:11.5px;color:var(--tx-4, #6d7480)}
[data-mv-app="notes"] .nt-foot .sp{flex:1}
[data-mv-app="notes"] .nt-where{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%}
[data-mv-app="notes"] .nt-empty{flex:1;display:flex;align-items:center;justify-content:center;padding:24px;
  color:var(--tx-4, #6d7480);text-align:center;line-height:1.7;font-size:13px}
[data-mv-app="notes"] .nt-err{color:var(--fail, #f26d6d)}
[data-mv-app="notes"] .nt-ai-fab{position:fixed;bottom:12px;right:12px;z-index:30;width:38px;height:38px;
  border-radius:50%;border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  background:var(--accent, #3b82f6);color:#fff;font-size:17px;cursor:pointer;
  display:flex;align-items:center;justify-content:center;box-shadow:0 4px 16px rgba(0,0,0,.3)}
[data-mv-app="notes"] .nt-ai-fab:hover{filter:brightness(1.15)}
[data-mv-app="notes"] .nt-ai-panel{position:fixed;bottom:60px;right:12px;z-index:35;width:360px;max-height:480px;
  border-radius:14px;background:var(--surface-2, #21242b);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  box-shadow:0 18px 44px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden}
[data-mv-app="notes"] .nt-ai-panel[hidden]{display:none}
[data-mv-app="notes"] .nt-ai-head{display:flex;align-items:center;gap:8px;padding:10px 14px;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));flex:none}
[data-mv-app="notes"] .nt-ai-head .nt-ai-title{flex:1;font-size:13px;font-weight:600;color:var(--tx, #fff)}
[data-mv-app="notes"] .nt-ai-head button{background:transparent;border:0;color:var(--tx-3, #9aa1ad);
  cursor:pointer;font-size:15px;padding:2px 6px;border-radius:6px}
[data-mv-app="notes"] .nt-ai-head button:hover{color:var(--tx, #fff);background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="notes"] .nt-ai-msgs{flex:1;overflow-y:auto;padding:10px 14px;display:flex;flex-direction:column;gap:8px;
  min-height:180px;max-height:340px}
[data-mv-app="notes"] .nt-ai-msg{padding:8px 12px;border-radius:10px;font-size:13px;line-height:1.55;
  max-width:92%;word-wrap:break-word}
[data-mv-app="notes"] .nt-ai-msg.user{background:var(--accent, #3b82f6);color:#fff;align-self:flex-end;
  border-bottom-right-radius:3px}
[data-mv-app="notes"] .nt-ai-msg.ai{background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #c6cad2);
  align-self:flex-start;border-bottom-left-radius:3px}
[data-mv-app="notes"] .nt-ai-msg.ai code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
  font-size:12px;background:var(--glass-1, rgba(255,255,255,.04));padding:1px 4px;border-radius:3px}
[data-mv-app="notes"] .nt-ai-msg.tool{background:var(--glass-1, rgba(255,255,255,.03));color:var(--tx-4, #6d7480);
  align-self:flex-start;font-size:11.5px;border:1px dashed var(--glass-line, rgba(255,255,255,.11));
  padding:6px 10px}
[data-mv-app="notes"] .nt-ai-input{display:flex;gap:6px;padding:10px 14px;
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11));flex:none}
[data-mv-app="notes"] .nt-ai-input input{flex:1;font:inherit;font-size:13px;padding:8px 10px;border-radius:9px;
  background:var(--glass-1, rgba(255,255,255,.04));color:var(--tx, #fff);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="notes"] .nt-ai-input input:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="notes"] .nt-ai-input button{min-height:34px;padding:0 12px;font-size:12.5px;border-radius:9px;
  background:var(--accent, #3b82f6);color:#fff;cursor:pointer;border-color:transparent}
[data-mv-app="notes"] .nt-ai-input button:disabled{opacity:.5;cursor:default}
[data-mv-app="notes"] .nt-ai-thinking{color:var(--tx-4, #6d7480);font-size:12px;padding:4px 14px;font-style:italic}
/* The rules above set display on elements this app also toggles with the
   hidden attribute, and a class beats the browser's own [hidden] rule on
   specificity every time. Without this line, hiding the head or the empty
   state does nothing at all. */
[data-mv-app="notes"] [hidden]{display:none!important}
@media (prefers-reduced-motion:reduce){[data-mv-app="notes"] *{transition:none!important}}
  `;
  root.appendChild(style);

  /* ---- state ------------------------------------------------------------ */
  let cards = [];          /* what the sidebar is showing right now */
  let note = null;         /* the open note, in full */
  let tags = [];           /* {tag,count} across ALL notes, not the filtered set */
  let filterTag = "";
  let query = "";
  let dirty = false;
  let saving = false;
  let preview = false;
  let gone = false;        /* set by unmount, so an in-flight reply is dropped */
  let storeWhere = "";

  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  /* ---- chrome ----------------------------------------------------------- */
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const btn = (label, cls, aria) => {
    const b = el("button", "nt-btn" + (cls ? " " + cls : ""), label);
    b.type = "button";
    if (aria) b.setAttribute("aria-label", aria);
    return b;
  };

  const cap = el("div", "nt-cap");
  const capIn = document.createElement("input");
  capIn.className = "nt-capin";
  capIn.type = "text";
  capIn.placeholder = "Write a note — Enter files it. #tags here become tags.";
  capIn.setAttribute("aria-label", "Capture a note");
  capIn.title = "Enter files it and leaves the cursor here for the next one. Shift+Enter opens it for editing.";
  const capGo = btn("Note it", "primary");
  cap.append(capIn, capGo);

  const bodyEl = el("div", "nt-body");
  const side = el("div", "nt-side");
  const find = document.createElement("input");
  find.className = "nt-find";
  find.type = "search";
  find.placeholder = "Search notes";
  find.setAttribute("aria-label", "Search notes");
  const tagBar = el("div", "nt-tags");
  const listEl = el("div", "nt-list");
  side.append(find, tagBar, listEl);

  const main = el("div", "nt-main");
  const head = el("div", "nt-head");
  const titleIn = document.createElement("input");
  titleIn.className = "nt-title";
  titleIn.type = "text";
  titleIn.id = uid + "-title";
  titleIn.setAttribute("aria-label", "Note title");
  const tagIn = document.createElement("input");
  tagIn.className = "nt-tagin";
  tagIn.type = "text";
  tagIn.id = uid + "-tags";
  tagIn.placeholder = "tags, comma separated";
  tagIn.setAttribute("aria-label", "Tags for this note");
  const pinB = btn("Pin", null, "Pin this note to the top");
  const prevB = btn("Preview", null, "Show the Markdown rendered");
  prevB.setAttribute("aria-pressed", "false");
  const delB = btn("Delete");
  head.append(titleIn, tagIn, pinB, prevB, delB);

  const editor = document.createElement("textarea");
  editor.className = "nt-edit";
  editor.id = uid + "-md";
  editor.setAttribute("aria-label", "Note body, Markdown");
  editor.spellcheck = true;
  const prevEl = el("div", "nt-prev");
  prevEl.hidden = true;
  prevEl.setAttribute("aria-label", "Rendered note");

  const emptyEl = el("div", "nt-empty");
  emptyEl.innerHTML =
    "Nothing open.<br>Type in the bar at the top and press Enter — " +
    "the first line becomes the title.";

  const foot = el("div", "nt-foot");
  const statusEl = el("span", null, "");
  const whereEl = el("span", "nt-where", "");
  foot.append(statusEl, el("span", "sp"), whereEl);

  main.append(head, editor, prevEl, emptyEl, foot);
  bodyEl.append(side, main);
  root.append(cap, bodyEl);

  /* ---- AI panel ---------------------------------------------------------- */
  const aiPanel = el("div", "nt-ai-panel");
  aiPanel.hidden = true;
  const aiHead = el("div", "nt-ai-head");
  const aiTitleEl = el("span", "nt-ai-title", "AI Assistant");
  const aiClose = el("button", null, "\u00d7");
  aiClose.setAttribute("aria-label", "Close AI panel");
  aiHead.append(aiTitleEl, aiClose);
  const aiMsgs = el("div", "nt-ai-msgs");
  const aiThinkingEl = el("div", "nt-ai-thinking");
  const aiInputWrap = el("div", "nt-ai-input");
  const aiIn = document.createElement("input");
  aiIn.type = "text";
  aiIn.placeholder = "Ask AI to write, organize, or find notes\u2026";
  aiIn.setAttribute("aria-label", "Ask AI about notes");
  const aiSendBtn = el("button", null, "Send");
  aiSendBtn.type = "button";
  aiInputWrap.append(aiIn, aiSendBtn);
  aiPanel.append(aiHead, aiMsgs, aiThinkingEl, aiInputWrap);
  const aiFab = el("button", "nt-ai-fab", "\u2728");
  aiFab.setAttribute("aria-label", "Open AI assistant");
  aiFab.type = "button";
  root.append(aiFab, aiPanel);

  /* ---- little helpers --------------------------------------------------- */

  function ago(iso) {
    const t = Date.parse(iso || "");
    if (!t) return "";
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return "now";
    if (s < 3600) return Math.floor(s / 60) + "m";
    if (s < 86400) return Math.floor(s / 3600) + "h";
    if (s < 86400 * 7) return Math.floor(s / 86400) + "d";
    return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function say(text, bad) {
    statusEl.textContent = text;
    statusEl.className = bad ? "nt-err" : "";
  }

  /**
   * Pull #tags out of a captured line.
   *
   * "ring the bank #finance" is one keystroke shorter than filing it after the
   * fact, which is the entire argument for it. The hashes are removed from the
   * text because a title reading "ring the bank #finance" is the tag showing
   * through the paint — unless removing them leaves nothing, in which case the
   * user meant the word.
   */
  function splitTags(text) {
    const found = [];
    const body = String(text || "")
      .replace(/(^|\s)#([A-Za-z0-9][A-Za-z0-9_-]{0,31})(?=\s|$)/g, (m, pre, tag) => {
        found.push(tag.toLowerCase());
        return pre;
      })
      .replace(/\s{2,}/g, " ")
      .trim();
    return body ? { body, tags: found } : { body: String(text || "").trim(), tags: found };
  }

  /* ---- Markdown --------------------------------------------------------- */

  /**
   * A small Markdown renderer, on purpose.
   *
   * No new runtime dependency, and nothing here is guessing at HTML: the source
   * is escaped BEFORE any markup is generated, so a note containing a script
   * tag renders as the words a script tag, which is what a note of that text
   * means. Fenced code is lifted out first so its contents are never parsed as
   * anything else.
   */
  function mdToHtml(src) {
    const fences = [];
    let t = String(src == null ? "" : src).replace(/\r\n?/g, "\n");
    /* NUL as the placeholder delimiter, because it is the one character that
       cannot survive being typed — a readable marker like {{0}} is a marker a
       note can contain, and then the note rewrites itself. */
    t = t.replace(/```[^\n]*\n([\s\S]*?)```/g, (m, code) => {
      fences.push(code.replace(/\n+$/, ""));
      return "\u0000F" + (fences.length - 1) + "\u0000";
    });
    t = esc(t);

    const out = [];
    let para = [];
    let list = null;
    const flushPara = () => {
      if (para.length) { out.push("<p>" + inline(para.join(" ")) + "</p>"); para = []; }
    };
    const flushList = () => { if (list) { out.push("</" + list + ">"); list = null; } };

    for (const line of t.split("\n")) {
      const s = line.trim();
      const fence = /^\u0000F(\d+)\u0000$/.exec(s);
      if (fence) {
        flushPara(); flushList();
        out.push("<pre><code>" + esc(fences[Number(fence[1])]) + "</code></pre>");
        continue;
      }
      if (!s) { flushPara(); flushList(); continue; }

      let m = /^(#{1,6})\s+(.*)$/.exec(s);
      if (m) {
        flushPara(); flushList();
        const n = m[1].length;
        out.push("<h" + n + ">" + inline(m[2]) + "</h" + n + ">");
        continue;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(s)) { flushPara(); flushList(); out.push("<hr>"); continue; }
      /* Matched against &gt; rather than > because escaping already ran — the
         order is deliberate and this is the one line that shows it. */
      m = /^&gt;\s?(.*)$/.exec(s);
      if (m) { flushPara(); flushList(); out.push("<blockquote>" + inline(m[1]) + "</blockquote>"); continue; }

      m = /^[-*+]\s+(.*)$/.exec(s);
      if (m) {
        flushPara();
        if (list !== "ul") { flushList(); out.push("<ul>"); list = "ul"; }
        out.push("<li>" + item(m[1]) + "</li>");
        continue;
      }
      m = /^\d+[.)]\s+(.*)$/.exec(s);
      if (m) {
        flushPara();
        if (list !== "ol") { flushList(); out.push("<ol>"); list = "ol"; }
        out.push("<li>" + inline(m[1]) + "</li>");
        continue;
      }
      flushList();
      para.push(s);
    }
    flushPara(); flushList();
    /* A fence opened mid-line never became a line of its own, so its
       placeholder is still sitting inside a paragraph. Render it as code
       rather than letting a NUL reach the DOM. */
    return out.join("\n").replace(/\u0000F(\d+)\u0000/g,
      (m, i) => "<code>" + esc(fences[Number(i)]) + "</code>");
  }

  /** A list item, which may be a checkbox. Rendered as a glyph, not an input:
      a checkbox you can click but that saves nothing is a lie. */
  function item(text) {
    const m = /^\[([ xX])\]\s+(.*)$/.exec(text);
    if (!m) return inline(text);
    const on = m[1] !== " ";
    return '<span class="nt-ck">' + (on ? "☑" : "☐") + "</span>" + inline(m[2]);
  }

  function inline(s) {
    const spans = [];
    let t = s.replace(/`([^`]+)`/g, (m, c) => {
      spans.push(c);
      return "\u0000C" + (spans.length - 1) + "\u0000";
    });
    t = t
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*\w])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>")
      /* One level of nested parentheses in the target, because Wikipedia-shaped
         URLs have them and because stopping at the first ")" leaves the rest of
         it sitting in the text as debris. */
      .replace(/\[([^\]]*)\]\(((?:[^()\s]|\([^()]*\))+)\)/g, linkTo)
      .replace(/(^|\s)#([A-Za-z0-9][A-Za-z0-9_-]{0,31})(?=\s|$)/g, '$1<span class="nt-hash">#$2</span>');
    return t.replace(/\u0000C(\d+)\u0000/g, (m, i) => "<code>" + spans[Number(i)] + "</code>");
  }

  /**
   * A link, if the scheme is one a link may have.
   *
   * Notes hold text the agent wrote and text the user pasted from anywhere, and
   * `javascript:` in a href is the one thing that turns reading a note into
   * running one. Anything else renders as its own text, visibly.
   */
  function linkTo(m, text, href) {
    if (!/^(https?:\/\/|mailto:)/i.test(href)) return text || href;
    return '<a href="' + href.replace(/"/g, "&quot;") + '" target="_blank" rel="noopener noreferrer">' +
           (text || href) + "</a>";
  }

  /* ---- rendering -------------------------------------------------------- */

  function renderTags() {
    tagBar.innerHTML = "";
    if (!tags.length) return;
    for (const t of tags) {
      const b = el("button", "nt-tag");
      b.type = "button";
      b.setAttribute("aria-pressed", String(t.tag === filterTag));
      b.append(document.createTextNode("#" + t.tag));
      b.appendChild(el("span", "n", String(t.count)));
      b.addEventListener("click", async () => {
        /* Clicking the active tag clears it — the same button both ways, so
           there is never a filter on with no visible way off. */
        filterTag = filterTag === t.tag ? "" : t.tag;
        await refresh();
      });
      tagBar.appendChild(b);
    }
  }

  function renderList() {
    listEl.innerHTML = "";
    if (!cards.length) {
      const p = el("div", "nt-none");
      p.textContent = query || filterTag
        ? "Nothing matches that."
        : "No notes yet. The bar at the top is the fastest way in.";
      listEl.appendChild(p);
      return;
    }
    for (const c of cards) {
      const b = el("button", "nt-item");
      b.type = "button";
      b.dataset.id = c.id;
      b.setAttribute("aria-current", String(!!note && note.id === c.id));

      const row = el("div", "nt-t");
      if (c.pinned) row.appendChild(el("span", "nt-pin", "●"));
      row.appendChild(el("b", null, c.title || "Untitled"));
      row.appendChild(el("span", "nt-when", ago(c.updated)));
      b.appendChild(row);

      if (c.preview) b.appendChild(el("div", "nt-p", c.preview));
      if (c.tags && c.tags.length) {
        const ts = el("div", "nt-its");
        for (const t of c.tags) ts.appendChild(el("span", null, "#" + t));
        b.appendChild(ts);
      }
      b.addEventListener("click", () => open(c.id));
      listEl.appendChild(b);
    }
  }

  function renderEditor() {
    const has = !!note;
    head.hidden = !has;
    foot.hidden = false;
    emptyEl.hidden = has;
    editor.hidden = !has || preview;
    prevEl.hidden = !has || !preview;
    prevB.hidden = !has;
    if (!has) { whereEl.textContent = storeWhere; return; }

    pinB.textContent = note.pinned ? "Pinned" : "Pin";
    pinB.setAttribute("aria-pressed", String(!!note.pinned));
    prevB.setAttribute("aria-pressed", String(preview));
    prevB.textContent = preview ? "Write" : "Preview";
    if (preview) {
      prevEl.innerHTML = note.md.trim()
        ? mdToHtml(note.md)
        : '<p class="nt-blank">This note is empty.</p>';
    }
    /* The footer is narrow and this sentence is long, so it ellipsises. The
       title attribute is what makes the truncated half recoverable — where a
       note actually lives is not a detail to hide behind an ellipsis. */
    whereEl.textContent = storeWhere;
    whereEl.title = storeWhere;
  }

  /* ---- data ------------------------------------------------------------- */

  /**
   * Reload the sidebar.
   *
   * A query goes to `search` (Postgres full-text when there is a database) and
   * a bare tag goes to `list`, because a tag is a filter rather than a
   * question — asking the text index for a word that need not appear in the
   * note would quietly lose notes that carry the tag.
   */
  async function refresh() {
    if (query) {
      const r = await host.invoke("search", { q: query, tag: filterTag || undefined, limit: 40 });
      if (gone) return;
      cards = r.hits.map((h) => ({
        id: h.id, title: h.title, tags: h.tags || [], pinned: !!h.pinned,
        preview: h.snippet, updated: h.updated,
      }));
      /* The tag rail is not rebuilt from a search: it describes the whole
         notebook, and a rail that shrinks as you type is a rail you cannot
         use to widen the search again. */
      renderList();
      return;
    }
    const r = await host.invoke("list", { tag: filterTag || undefined });
    if (gone) return;
    cards = r.notes;
    tags = r.tags;
    storeWhere = r.where || "";
    renderTags();
    renderList();
    renderEditor();
  }

  async function open(id, focusBody) {
    if (note && note.id !== id) await save();
    const n = await host.invoke("read", { id });
    if (gone) return;
    note = n;
    dirty = false;
    preview = false;
    titleIn.value = n.title;
    tagIn.value = n.tags.join(", ");
    editor.value = n.md;
    say("");
    renderEditor();
    for (const b of listEl.querySelectorAll(".nt-item")) {
      b.setAttribute("aria-current", String(b.dataset.id === id));
    }
    host.observe({ verb: "open", target: n.id, summary: 'opened note "' + n.title + '"' });
    if (focusBody) {
      editor.focus();
      editor.setSelectionRange(editor.value.length, editor.value.length);
    }
  }

  /** Re-read the open note without disturbing the caret, so an agent appending
      to it is visible while the window stays usable. */
  async function reopen() {
    if (!note || dirty) return;
    const n = await host.invoke("read", { id: note.id });
    if (gone || !note || n.id !== note.id || dirty) return;
    const caret = editor.selectionStart;
    note = n;
    if (titleIn.value !== n.title && document.activeElement !== titleIn) titleIn.value = n.title;
    const tagText = n.tags.join(", ");
    if (tagIn.value !== tagText && document.activeElement !== tagIn) tagIn.value = tagText;
    if (editor.value !== n.md) {
      editor.value = n.md;
      const at = Math.min(caret, editor.value.length);
      editor.setSelectionRange(at, at);
    }
    renderEditor();
  }

  async function save() {
    if (!note || !dirty || saving) return;
    saving = true;
    dirty = false;
    say("Saving…");
    try {
      const saved = await host.invoke("write", {
        id: note.id,
        title: titleIn.value,
        md: editor.value,
        tags: tagIn.value,
      });
      if (gone) return;
      note = saved;
      /* The host may have derived a title from the first line — show what was
         actually stored rather than what was typed. */
      if (document.activeElement !== titleIn) titleIn.value = saved.title;
      if (document.activeElement !== tagIn) tagIn.value = saved.tags.join(", ");
      say("Saved " + new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }));
      host.observe({ verb: "write", target: note.id, summary: 'edited note "' + saved.title + '"' });
      await refresh();
    } catch (e) {
      /* Put the flag back. A failed save that reports nothing and forgets it
         had changes is how a capture app loses a note. */
      dirty = true;
      say("Not saved: " + e.message, true);
    } finally {
      saving = false;
    }
  }

  let saveTimer = null;
  function touched() {
    dirty = true;
    say("Unsaved");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { save().catch(() => {}); }, SAVE_AFTER_MS);
  }

  /**
   * The fast path: whatever is in the bar becomes a note.
   *
   * Focus stays in the bar unless asked otherwise, because capture is bursty —
   * the second thought usually arrives while the first is still being typed.
   */
  async function capture(jump) {
    const raw = capIn.value.trim();
    if (!raw) { capIn.focus(); return; }
    const { body, tags: t } = splitTags(raw);
    capIn.value = "";
    try {
      const made = await host.invoke("create", { text: body, tags: t });
      if (gone) return;
      host.observe({ verb: "create", target: made.id, summary: 'noted "' + made.title + '"' });
      /* A capture must never be swallowed by an active filter. */
      query = "";
      find.value = "";
      if (t.length && filterTag && t.indexOf(filterTag) < 0) filterTag = "";
      await refresh();
      await open(made.id, !!jump);
      say("Noted");
    } catch (e) {
      /* Hand the text back rather than losing it — the bar is the only copy. */
      capIn.value = raw;
      say("Could not file that: " + e.message, true);
    }
  }

  /* ---- wiring ----------------------------------------------------------- */

  capIn.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); capture(ev.shiftKey); }
    else if (ev.key === "Escape") { capIn.value = ""; }
  });
  capGo.addEventListener("click", () => capture(false));

  let findTimer = null;
  find.addEventListener("input", () => {
    clearTimeout(findTimer);
    findTimer = setTimeout(() => {
      query = find.value.trim();
      refresh().catch((e) => say(e.message, true));
    }, 200);
  });

  editor.addEventListener("input", touched);
  titleIn.addEventListener("input", touched);
  tagIn.addEventListener("input", touched);
  for (const n of [editor, titleIn, tagIn]) {
    n.addEventListener("blur", () => { save().catch(() => {}); });
  }

  prevB.addEventListener("click", () => {
    /* Save before rendering: previewing what is on screen and previewing what
       is stored must be the same thing. */
    save().catch(() => {});
    preview = !preview;
    if (note) note.md = editor.value;
    renderEditor();
    if (!preview) editor.focus();
  });

  pinB.addEventListener("click", async () => {
    if (!note) return;
    await save();
    const r = await host.invoke("pin", { id: note.id });
    if (gone) return;
    note.pinned = r.pinned;
    host.observe({ verb: "write", target: note.id, summary: (r.pinned ? "pinned " : "unpinned ") + '"' + r.title + '"' });
    renderEditor();
    await refresh();
  });

  delB.addEventListener("click", async () => {
    if (!note) return;
    const ok = host.confirm
      ? await host.confirm({
          title: "Delete this note?",
          body: '"' + note.title + '" goes to the trash. It is removed from the list either way.',
          confirm: "Delete",
        })
      : true;
    if (!ok) return;
    const id = note.id;
    const title = note.title;
    dirty = false;
    await host.invoke("delete", { id });
    if (gone) return;
    host.observe({ verb: "delete", target: id, summary: 'deleted note "' + title + '"' });
    note = null;
    renderEditor();
    await refresh();
  });

  /* Cmd/Ctrl+N lands in the capture bar; Cmd/Ctrl+S saves now. Bound to the
     app root rather than the document, so this only fires while the focus is
     genuinely inside this window and never steals the browser's own shortcut
     from the rest of the desktop. */
  root.addEventListener("keydown", (ev) => {
    if (!(ev.metaKey || ev.ctrlKey)) return;
    const k = ev.key.toLowerCase();
    if (k === "n") { ev.preventDefault(); capIn.focus(); capIn.select(); }
    else if (k === "s") { ev.preventDefault(); save().catch(() => {}); }
  });

  /* Poll rather than subscribe, for now. An agent filing through notes_create
     must show up here without the user reloading. Skipped while there are
     unsaved edits, while a field has focus, and while a search is on screen —
     each of those would either overwrite typing or re-run a query nobody
     asked for again. A projection push replaces this in the brain stage. */
  const timer = setInterval(() => {
    if (!document.body.contains(root)) { clearInterval(timer); return; }
    /* A search on screen is the user's own question and re-running it every
       three seconds answers a question nobody asked twice; a write in flight
       would flash the pre-write list. Everything else refreshes. */
    if (saving || query) return;
    /* The sidebar always reloads — it holds no typing, and a note the agent
       filed appearing there IS what this poll exists for. Only re-reading the
       OPEN note is held back, and only while a field that holds it has the
       cursor. Docs blocks the whole refresh on focus, and the cost is that a
       note filed while you are writing stays invisible. */
    const at = document.activeElement;
    const inNote = at === editor || at === titleIn || at === tagIn;
    refresh().then(() => (inNote || dirty ? null : reopen())).catch(() => {});
  }, POLL_MS);

  /* Text handed over by another app — a selection sent to Notes, say. It
     arrives as a window param and becomes a note straight away, because being
     handed something and then asked to press a button is not a hand-over. */
  async function boot() {
    await refresh();
    const params = (win && win.params) || {};
    const handed = String(params.text || params.content || "").trim();
    if (handed) {
      capIn.value = handed;
      await capture(true);
      return;
    }
    /* Only if nothing is open yet. A note captured while this was still
       waiting on the list would otherwise be shoved aside by the boot's own
       choice arriving late — the window would open the right note and then
       replace it with the top of the list. */
    if (!note && cards.length) await open(cards[0].id);
    else if (!note) { renderEditor(); capIn.focus(); }
  }

  boot().catch((e) => {
    listEl.innerHTML = "";
    const p = el("div", "nt-none nt-err", "Notes could not load: " + e.message);
    listEl.appendChild(p);
    renderEditor();
  });

  /* ---- AI panel logic ---------------------------------------------------- */
  let aiSessionId = null;
  let aiRunning = false;
  let aiStreamEl = null;
  let aiStreamText = "";
  let aiSpeaking = false;
  let aiAutoSpeak = false;
  let aiCurrentUtterance = null;
  const rpc = (m, p) => window.MVDsh.rpc(m, p || {});

  const synth = window.speechSynthesis || null;
  function aiSpeak(text) {
    if (!synth || !text || !text.trim()) return;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1; u.pitch = 1; u.volume = 1;
    const voices = synth.getVoices();
    const preferred = voices.find((v) => v.lang.startsWith("en") && v.localService);
    if (preferred) u.voice = preferred;
    else { const en = voices.find((v) => v.lang.startsWith("en")); if (en) u.voice = en; }
    u.onstart = () => { aiSpeaking = true; };
    u.onend = () => { aiSpeaking = false; aiCurrentUtterance = null; updateSpeakingUI(); };
    u.onerror = () => { aiSpeaking = false; aiCurrentUtterance = null; updateSpeakingUI(); };
    aiCurrentUtterance = u;
    synth.speak(u);
  }
  function aiStopSpeaking() { if (synth) synth.cancel(); aiSpeaking = false; aiCurrentUtterance = null; updateSpeakingUI(); }
  function updateSpeakingUI() { document.querySelectorAll(".nt-ai-speak.speaking").forEach((b) => b.classList.remove("speaking")); }
  function aiScroll() { aiMsgs.scrollTop = aiMsgs.scrollHeight; }

  function aiAddMsg(role, text) {
    const n = el("div", "nt-ai-msg " + role);
    n.textContent = text;
    if (role === "ai") {
      const speakBtn = document.createElement("button");
      speakBtn.className = "nt-ai-speak";
      speakBtn.innerHTML = "\u{1f50a}";
      speakBtn.title = "Listen to this message";
      speakBtn.addEventListener("click", () => {
        if (aiSpeaking && aiCurrentUtterance) aiStopSpeaking();
        else { aiSpeak(text); speakBtn.classList.add("speaking"); }
      });
      n.appendChild(speakBtn);
    }
    aiMsgs.appendChild(n);
    aiScroll();
    return n;
  }

  function aiAddToolMsg(text) {
    const n = el("div", "nt-ai-msg tool");
    const icon = el("span", "nt-ai-tool-icon", "\u2699");
    const txt = document.createElement("span");
    txt.textContent = text;
    n.append(icon, txt);
    aiMsgs.appendChild(n);
    aiScroll();
  }

  async function aiEnsureSession() {
    if (aiSessionId) return aiSessionId;
    const v = await rpc("session.create", { agentPreset: "standard" });
    aiSessionId = v.sessionId;
    await rpc("session.selectModel", {
      sessionId: aiSessionId,
      provider: MVDsh.model.provider,
      model: MVDsh.model.model,
    });
    return aiSessionId;
  }

  async function doAiSend() {
    if (aiRunning) return;
    const text = aiIn.value.trim();
    if (!text) return;
    aiIn.value = "";
    aiAddMsg("user", text);
    aiRunning = true;
    aiSendBtn.disabled = true;
    aiThinkingEl.textContent = "Thinking\u2026";

    try {
      await aiEnsureSession();
      let context = "";
      if (note) {
        context = "\n\n[Current note: \"" + note.title + "\" (id: " + note.id + ")]\n" +
                  "Tags: " + (note.tags || []).join(", ") + "\n" +
                  "Content:\n---\n" + (note.md || "").slice(0, 2000) + "\n---\n";
      } else {
        context = "\n\n[No note is currently open.]";
      }

      const systemPrompt = "You are the Notes AI assistant inside the MagnaVERSE Notes app. " +
        "You can create, read, search, and manage notes. Notes are quick captures \u2014 keep them short. " +
        "Available tools: notes_create (create a note), notes_read (read a note), " +
        "notes_search (search notes). Markdown is supported. Tags help organize notes. " +
        "Be concise and helpful." + context;

      aiStreamEl = aiAddMsg("ai", "");
      aiStreamText = "";

      const off = MVDsh.on((kind, p) => {
        if (kind !== "session/event" || !p || p.sessionId !== aiSessionId) return;
        const ev = p.event;
        if (!ev) return;

        if (ev.type === "assistant/chunk") {
          const c = (ev.data || {}).chunk || {};
          if (c.type === "text-delta" && c.text) {
            aiStreamText += c.text;
            aiStreamEl.firstChild.textContent = aiStreamText;
            aiScroll();
          }
        } else if (ev.type === "turn/end") {
          const reason = (ev.data || {}).reason || {};
          if (reason.kind === "error") {
            aiStreamText += "\n\nError: " + ((reason.error && reason.error.message) || "turn failed");
            aiStreamEl.firstChild.textContent = aiStreamText;
          }
        }
      });

      await rpc("session.prompt", {
        sessionId: aiSessionId, mode: "queue",
        content: [{ type: "text", text: systemPrompt + "\n\nUser: " + text }],
      });

      await new Promise((resolve) => {
        const check = MVDsh.on((kind, p) => {
          if (kind !== "session/event" || !p || p.sessionId !== aiSessionId) return;
          const ev = p.event;
          if (ev && (ev.type === "turn/end" || (ev.data || {}).reason)) { check(); resolve(); }
        });
        setTimeout(() => { check(); resolve(); }, 60000);
      });
      off();

      if (aiAutoSpeak && aiStreamText.trim()) {
        aiSpeak(aiStreamText);
        const speakBtn = aiStreamEl.querySelector(".nt-ai-speak");
        if (speakBtn) speakBtn.classList.add("speaking");
      }
    } catch (e) {
      aiAddMsg("ai", "Error: " + e.message);
    } finally {
      aiRunning = false;
      aiSendBtn.disabled = false;
      aiThinkingEl.textContent = "";
      aiStreamEl = null;
      aiStreamText = "";
    }
  }

  async function routeNoteToolCall(name, args) {
    if (name === "notes_create") {
      const r = await host.invoke("create", { text: args.text, title: args.title, tags: args.tags });
      await refresh();
      return r;
    }
    if (name === "notes_read") {
      return host.invoke("read", { id: args.id });
    }
    if (name === "notes_search") {
      return host.invoke("search", { q: args.q, tag: args.tag });
    }
  }

  aiFab.addEventListener("click", () => {
    aiPanel.hidden = !aiPanel.hidden;
    if (!aiPanel.hidden) aiIn.focus();
  });
  aiClose.addEventListener("click", () => { aiPanel.hidden = true; aiStopSpeaking(); });
  aiSendBtn.addEventListener("click", doAiSend);
  aiIn.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); doAiSend(); }
  });
  aiVoiceToggle.addEventListener("click", () => {
    aiAutoSpeak = !aiAutoSpeak;
    aiVoiceToggle.classList.toggle("active", aiAutoSpeak);
    aiVoiceToggle.title = aiAutoSpeak ? "Auto-speak: ON" : "Auto-speak: OFF";
  });

  /* Returned to the OS and called when the window closes. The interval above
     also self-checks, but an explicit teardown is the contract — and the last
     save is fire-and-forget on purpose: the window is going away, and a note
     half-typed is still worth more than nothing. */
  return function unmount() {
    clearInterval(timer);
    clearTimeout(saveTimer);
    clearTimeout(findTimer);
    if (dirty && note) {
      host.invoke("write", { id: note.id, title: titleIn.value, md: editor.value, tags: tagIn.value })
          .catch(() => {});
    }
    gone = true;
  };
}
