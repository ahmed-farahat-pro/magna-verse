/* Docs — the browser half of @magna/app-docs.
 *
 * Served by the OS from this package's own directory at
 * /desktop/plugins/docs/app.js. Nothing is copied or bundled, so removing the
 * plugin removes the route too.
 *
 * Note what is absent: no fetch to /api, no knowledge of sessions, no direct
 * storage. Everything goes through the host API it is handed, which is what
 * makes an app replaceable and what makes its activity visible to the brain.
 * It does not know whether its documents live in Postgres or in a file on this
 * machine either — it asks `status` and says which, because a person deserves
 * to know whether what they are typing follows them to another laptop.
 *
 * The editor is a plain textarea over Markdown text, deliberately. A rich
 * contenteditable would mean the stored body is HTML or some node tree, and the
 * agent reading a document through docs_read would get markup instead of prose.
 * The toolbar writes Markdown into the same text a person can type by hand.
 */

export const manifest = { id: "docs", name: "Docs" };

/* Kept in step with WORD in lib/index.js, which computes the same numbers when
   it stores them. The sidebar shows that one and the status bar shows this one,
   side by side, so a difference between them is visible immediately.
   A token needs a letter or a digit to count as a word — otherwise a heading's
   # and a list's - inflate the count of a document nobody wrote more of. */
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu;
const counts = (t) => ({
  words: (String(t || "").match(WORD) || []).length,
  chars: String(t || "").length,
});

/* Written as an escape rather than the character itself: this file's CSS lives
   in a template literal, and a stray backtick anywhere near it ends the string
   somewhere nobody is looking. */
const TICK = "`";
const FENCE = TICK + TICK + TICK;

function ago(ms) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return Math.round(s / 60) + "m";
  if (s < 86400) return Math.round(s / 3600) + "h";
  if (s < 86400 * 7) return Math.round(s / 86400) + "d";
  return new Date(ms).toLocaleDateString();
}

export function mount(host, root, win) {
  root.innerHTML = "";
  /* Never assign root.className: this element is the Console's own window
     body and its class is what positions it below the title bar. Assigning
     wipes it and the app draws over the titlebar. Styling is scoped by the
     data-mv-app attribute the OS stamps here, so no class is needed. */

  const style = document.createElement("style");
  /* Every selector scoped under the attribute, and every colour carries a
     literal fallback — the theme variables are undefined until a theme applies,
     and an unscoped .list would land in the Console's global sheet and win or
     lose by load order.

     The menu and the toast below are DESCENDANTS of this root rather than
     children of document.body. An overlay appended to the body carries the
     data-mv-app attribute ITSELF, so a descendant selector never matches it —
     that bug has shipped here before. Keeping them inside the root avoids the
     whole question. */
  style.textContent = `
[data-mv-app="docs"]{display:flex;height:100%;min-height:0;font-size:14px;position:relative}
[data-mv-app="docs"] button{font:inherit;cursor:pointer;border-radius:7px;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #c6cad2);min-height:28px;padding:0 10px}
[data-mv-app="docs"] button:hover:not(:disabled){color:var(--tx, #fff);background:var(--glass-3, rgba(255,255,255,.10))}
[data-mv-app="docs"] button:disabled{opacity:.4;cursor:default}
[data-mv-app="docs"] button.primary{background:var(--accent, #3b82f6);border-color:transparent;color:#fff}
[data-mv-app="docs"] input{font:inherit;background:var(--glass-1, rgba(255,255,255,.04));
  color:var(--tx, #fff);border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  border-radius:7px;padding:5px 8px}
[data-mv-app="docs"] input:focus{outline:0;border-color:var(--accent, #3b82f6)}

[data-mv-app="docs"] .dc-side{width:236px;flex:none;display:flex;flex-direction:column;min-height:0;
  border-right:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="docs"] .dc-top{display:flex;gap:6px;padding:8px;flex:none}
[data-mv-app="docs"] .dc-top input{flex:1;min-width:0;font-size:12.5px}
[data-mv-app="docs"] .dc-list{flex:1;overflow-y:auto;min-height:0}
[data-mv-app="docs"] .dc-item{display:flex;align-items:stretch;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="docs"] .dc-item:hover{background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="docs"] .dc-pick{flex:1;min-width:0;text-align:left;border:0;border-radius:0;background:transparent;
  padding:9px 4px 9px 12px;display:block;min-height:auto}
[data-mv-app="docs"] .dc-item[aria-current="true"]{background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="docs"] .dc-item[aria-current="true"] .dc-t{color:var(--tx, #fff)}
[data-mv-app="docs"] .dc-t{font-size:13px;color:var(--tx-2, #c6cad2);overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="docs"] .dc-m{font-size:11px;color:var(--tx-4, #6d7480);margin-top:3px;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="docs"] .dc-sn{font-size:11.5px;color:var(--tx-3, #9aa1ad);margin-top:4px;line-height:1.45;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
[data-mv-app="docs"] .dc-more{border:0;border-radius:0;background:transparent;color:var(--tx-4, #6d7480);
  padding:0 9px;opacity:0;flex:none}
[data-mv-app="docs"] .dc-item:hover .dc-more,[data-mv-app="docs"] .dc-more:focus{opacity:1}
[data-mv-app="docs"] .dc-none{padding:16px 12px;color:var(--tx-4, #6d7480);font-size:12.5px;line-height:1.6}
[data-mv-app="docs"] .dc-import{margin:0 8px 8px;padding:9px 10px;border-radius:9px;font-size:12px;
  line-height:1.5;color:var(--tx-2, #c6cad2);background:var(--glass-2, rgba(255,255,255,.06));
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));display:none}
[data-mv-app="docs"] .dc-import.on{display:block}
[data-mv-app="docs"] .dc-import button{margin-top:7px;width:100%;font-size:12px}

[data-mv-app="docs"] .dc-main{flex:1;display:flex;flex-direction:column;min-width:0;min-height:0}
[data-mv-app="docs"] .dc-head{display:flex;gap:6px;align-items:center;padding:8px 10px;flex:none;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="docs"] .dc-title{flex:1;min-width:0;font-size:15px;font-weight:600;background:transparent;
  border:1px solid transparent;color:var(--tx, #fff);padding:5px 7px}
[data-mv-app="docs"] .dc-title:hover{border-color:var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="docs"] .dc-head button{font-size:12px}

[data-mv-app="docs"] .dc-tools{display:flex;flex-wrap:wrap;gap:4px;padding:6px 10px;flex:none;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="docs"] .dc-tools button{min-height:26px;padding:0 8px;font-size:12px;
  background:transparent;border-color:transparent;color:var(--tx-3, #9aa1ad)}
[data-mv-app="docs"] .dc-tools button:hover:not(:disabled){background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="docs"] .dc-tools .b{font-weight:700}
[data-mv-app="docs"] .dc-tools .i{font-style:italic}
[data-mv-app="docs"] .dc-tools .sep{width:1px;align-self:stretch;margin:2px 4px;flex:none;
  background:var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="docs"] .dc-tools .sp{flex:1}

[data-mv-app="docs"] .dc-stage{flex:1;position:relative;min-height:0}
[data-mv-app="docs"] .dc-body{position:absolute;inset:0;width:100%;height:100%;border:0;resize:none;
  background:transparent;color:var(--tx-2, #c6cad2);font:inherit;font-size:14.5px;line-height:1.7;
  padding:18px 22px;tab-size:2}
[data-mv-app="docs"] .dc-body:focus{outline:0}
/* Hidden with opacity rather than display:none. A frame taken out of the
   layout tree can come back with nothing painted in it, which looks exactly
   like the preview losing its content for no reason. */
[data-mv-app="docs"] .dc-prev{position:absolute;inset:0;width:100%;height:100%;border:0;background:var(--bg, #16181c);
  opacity:0;pointer-events:none;transition:opacity .12s}
[data-mv-app="docs"] .dc-prev.on{opacity:1;pointer-events:auto}
[data-mv-app="docs"] .dc-blank{position:absolute;inset:0;display:none;align-items:center;justify-content:center;
  text-align:center;padding:24px;color:var(--tx-4, #6d7480);line-height:1.7;font-size:13px}
[data-mv-app="docs"] .dc-blank.on{display:flex}

[data-mv-app="docs"] .dc-status{display:flex;align-items:center;gap:10px;flex:none;padding:6px 12px;
  font-size:11.5px;color:var(--tx-4, #6d7480);
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="docs"] .dc-status .sp{flex:1}
[data-mv-app="docs"] .dc-save{color:var(--tx-3, #9aa1ad)}
[data-mv-app="docs"] .dc-save.dirty{color:var(--warn, #e8b339)}
[data-mv-app="docs"] .dc-err{color:var(--fail, #f26d6d)}
[data-mv-app="docs"] .dc-store{padding:2px 8px;border-radius:999px;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));color:var(--tx-3, #9aa1ad)}

[data-mv-app="docs"] .dc-menu{position:absolute;z-index:40;min-width:172px;padding:5px;display:none;
  border-radius:11px;background:var(--surface-2, #21242b);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  box-shadow:0 18px 44px rgba(0,0,0,.42)}
[data-mv-app="docs"] .dc-menu.on{display:block}
[data-mv-app="docs"] .dc-menu button{display:block;width:100%;text-align:left;border:0;background:transparent;
  padding:7px 10px;font-size:12.5px;min-height:auto}
[data-mv-app="docs"] .dc-menu button.danger:hover{color:var(--fail, #f26d6d)}

[data-mv-app="docs"] .dc-toast{position:absolute;left:50%;bottom:44px;transform:translateX(-50%);z-index:50;
  display:none;align-items:center;gap:10px;padding:9px 10px 9px 14px;border-radius:11px;font-size:12.5px;
  color:var(--tx, #fff);background:var(--surface-2, #21242b);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));box-shadow:0 18px 44px rgba(0,0,0,.42)}
[data-mv-app="docs"] .dc-toast.on{display:flex}

[data-mv-app="docs"] .dc-ai-fab{position:absolute;bottom:12px;right:12px;z-index:30;width:40px;height:40px;
  border-radius:50%;border:1px solid rgba(59,130,246,.35);
  background:linear-gradient(135deg,#3b82f6,#6366f1);color:#fff;font-size:17px;cursor:pointer;
  display:flex;align-items:center;justify-content:center;box-shadow:0 4px 20px rgba(59,130,246,.4);
  transition:all .2s ease}
[data-mv-app="docs"] .dc-ai-fab:hover{filter:brightness(1.15);box-shadow:0 6px 28px rgba(59,130,246,.55);
  transform:scale(1.06)}
[data-mv-app="docs"] .dc-ai-panel{position:absolute;bottom:0;right:0;z-index:35;width:400px;max-height:100%;
  background:linear-gradient(180deg,rgba(22,25,35,.97),rgba(18,20,30,.99));
  border-left:1px solid rgba(255,255,255,.08);
  backdrop-filter:blur(20px);display:flex;flex-direction:column;overflow:hidden;
  box-shadow:-8px 0 40px rgba(0,0,0,.4);animation:dcSlideIn .25s ease-out}
@keyframes dcSlideIn{from{transform:translateX(100%);opacity:0}to{transform:translateX(0);opacity:1}}
[data-mv-app="docs"] .dc-ai-panel[hidden]{display:none}
[data-mv-app="docs"] .dc-ai-head{display:flex;align-items:center;gap:8px;padding:12px 14px;
  border-bottom:1px solid rgba(255,255,255,.07);flex:none;
  background:linear-gradient(90deg,rgba(59,130,246,.08),transparent)}
[data-mv-app="docs"] .dc-ai-head .dc-ai-title{flex:1;font-size:13.5px;font-weight:600;color:var(--tx, #fff);
  display:flex;align-items:center;gap:7px}
[data-mv-app="docs"] .dc-ai-head .dc-ai-title::before{content:"";width:8px;height:8px;border-radius:50%;
  background:linear-gradient(135deg,#3b82f6,#6366f1);box-shadow:0 0 8px rgba(59,130,246,.5);flex:none}
[data-mv-app="docs"] .dc-ai-head .dc-ai-controls{display:flex;gap:2px}
[data-mv-app="docs"] .dc-ai-head button{background:transparent;border:0;color:var(--tx-3, #9aa1ad);
  cursor:pointer;font-size:14px;padding:4px 6px;border-radius:6px;transition:all .15s ease}
[data-mv-app="docs"] .dc-ai-head button:hover{color:var(--tx, #fff);background:rgba(255,255,255,.08)}
[data-mv-app="docs"] .dc-ai-head button.active{color:#3b82f6;background:rgba(59,130,246,.12)}
[data-mv-app="docs"] .dc-ai-model{font-size:10px;color:var(--tx-4, #6d7480);padding:2px 7px;
  border-radius:4px;background:rgba(255,255,255,.05);margin-left:auto;font-weight:500}
[data-mv-app="docs"] .dc-ai-msgs{flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px;
  scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.1) transparent}
[data-mv-app="docs"] .dc-ai-msg{padding:10px 14px;border-radius:12px;font-size:13px;line-height:1.6;
  max-width:92%;word-wrap:break-word;position:relative;
  animation:dcMsgIn .2s ease-out}
@keyframes dcMsgIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
[data-mv-app="docs"] .dc-ai-msg.user{background:linear-gradient(135deg,#3b82f6,#4f6ef7);color:#fff;
  align-self:flex-end;border-bottom-right-radius:3px;box-shadow:0 2px 12px rgba(59,130,246,.25)}
[data-mv-app="docs"] .dc-ai-msg.ai{background:rgba(255,255,255,.05);color:var(--tx-2, #c6cad2);
  align-self:flex-start;border-bottom-left-radius:3px;border:1px solid rgba(255,255,255,.06)}
[data-mv-app="docs"] .dc-ai-msg.ai code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
  font-size:12px;background:rgba(59,130,246,.1);color:#93c5fd;padding:1px 5px;border-radius:4px}
[data-mv-app="docs"] .dc-ai-msg.ai .dc-ai-speak{position:absolute;top:6px;right:6px;background:transparent;
  border:0;color:var(--tx-4, #6d7480);cursor:pointer;font-size:11px;padding:2px 5px;border-radius:4px;
  opacity:0;transition:opacity .15s ease}
[data-mv-app="docs"] .dc-ai-msg.ai:hover .dc-ai-speak{opacity:1}
[data-mv-app="docs"] .dc-ai-msg.ai .dc-ai-speak:hover{color:var(--accent, #3b82f6);background:rgba(59,130,246,.1)}
[data-mv-app="docs"] .dc-ai-msg.ai .dc-ai-speak.speaking{opacity:1;color:var(--accent, #3b82f6);
  animation:dcPulse 1.2s ease-in-out infinite}
@keyframes dcPulse{0%,100%{opacity:.6}50%{opacity:1}}
[data-mv-app="docs"] .dc-ai-msg.tool{background:rgba(99,102,241,.06);color:var(--tx-4, #6d7480);
  align-self:flex-start;font-size:11.5px;border:1px solid rgba(99,102,241,.15);
  border-left:3px solid rgba(99,102,241,.4);padding:8px 12px;border-radius:8px;
  display:flex;align-items:center;gap:6px}
[data-mv-app="docs"] .dc-ai-msg.tool .dc-tool-icon{color:#6366f1;font-size:12px}
[data-mv-app="docs"] .dc-ai-input{display:flex;gap:8px;padding:12px 14px;
  border-top:1px solid rgba(255,255,255,.07);flex:none;
  background:rgba(0,0,0,.15)}
[data-mv-app="docs"] .dc-ai-input input{flex:1;font:inherit;font-size:13px;padding:10px 14px;border-radius:10px;
  background:rgba(255,255,255,.04);color:var(--tx, #fff);
  border:1px solid rgba(255,255,255,.1);transition:all .2s ease}
[data-mv-app="docs"] .dc-ai-input input:focus{outline:0;border-color:rgba(59,130,246,.5);
  box-shadow:0 0 0 3px rgba(59,130,246,.12)}
[data-mv-app="docs"] .dc-ai-input button{min-height:36px;padding:0 14px;font-size:12.5px;font-weight:600;
  border-radius:10px;border:none;
  background:linear-gradient(135deg,#3b82f6,#4f6ef7);color:#fff;cursor:pointer;
  box-shadow:0 2px 10px rgba(59,130,246,.3);transition:all .2s ease}
[data-mv-app="docs"] .dc-ai-input button:hover{filter:brightness(1.1);box-shadow:0 4px 14px rgba(59,130,246,.45)}
[data-mv-app="docs"] .dc-ai-input button:disabled{opacity:.4;cursor:default;filter:none;box-shadow:none}
[data-mv-app="docs"] .dc-ai-thinking{color:var(--tx-4, #6d7480);font-size:12px;padding:6px 14px;
  display:flex;align-items:center;gap:7px}
[data-mv-app="docs"] .dc-ai-thinking .dc-ai-dots{display:flex;gap:3px}
[data-mv-app="docs"] .dc-ai-thinking .dc-ai-dots span{width:5px;height:5px;border-radius:50%;
  background:var(--accent, #3b82f6);animation:dcDot 1.2s ease-in-out infinite}
[data-mv-app="docs"] .dc-ai-thinking .dc-ai-dots span:nth-child(2){animation-delay:.15s}
[data-mv-app="docs"] .dc-ai-thinking .dc-ai-dots span:nth-child(3){animation-delay:.3s}
@keyframes dcDot{0%,100%{opacity:.3;transform:scale(.8)}50%{opacity:1;transform:scale(1.2)}}
  `;
  root.appendChild(style);

  /* ---- chrome ----------------------------------------------------------- */
  const mk = (label, cls, title) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (cls) b.className = cls;
    if (title) { b.title = title; b.setAttribute("aria-label", title); }
    return b;
  };
  const div = (cls) => { const d = document.createElement("div"); d.className = cls; return d; };

  const side = div("dc-side");
  const top = div("dc-top");
  const bNew = mk("New", "primary", "New document");
  const find = document.createElement("input");
  find.type = "search";
  find.placeholder = "Search…";
  find.setAttribute("aria-label", "Search documents");
  top.append(bNew, find);
  const importBar = div("dc-import");
  const importText = document.createElement("div");
  const bImport = mk("Bring them across");
  importBar.append(importText, bImport);
  const list = div("dc-list");
  side.append(top, importBar, list);

  const main = div("dc-main");
  const head = div("dc-head");
  const title = document.createElement("input");
  title.className = "dc-title";
  title.setAttribute("aria-label", "Document title");
  title.placeholder = "Untitled";
  const bPreview = mk("Preview", "", "Show the document as it will export");
  const bMore = mk("⋯", "", "Document actions");
  head.append(title, bPreview, bMore);

  const tools = div("dc-tools");
  const stage = div("dc-stage");
  const body = document.createElement("textarea");
  body.className = "dc-body";
  body.setAttribute("aria-label", "Document body, in Markdown");
  body.spellcheck = true;
  body.placeholder = "Write in Markdown…";
  /* No allow-same-origin: the preview gets an opaque origin, so a script in a
     document — and a document is whatever the agent last wrote into it —
     cannot read this desktop's cookies or call /desktop/* as you. */
  const prev = document.createElement("iframe");
  prev.className = "dc-prev";
  prev.setAttribute("sandbox", "allow-popups");
  prev.setAttribute("title", "Document preview");
  const blank = div("dc-blank");
  stage.append(body, prev, blank);

  const status = div("dc-status");
  const countTag = document.createElement("span");
  const saveTag = document.createElement("span");
  saveTag.className = "dc-save";
  const errTag = document.createElement("span");
  errTag.className = "dc-err";
  const statusSp = document.createElement("span");
  statusSp.className = "sp";
  const storeTag = document.createElement("span");
  storeTag.className = "dc-store";
  storeTag.textContent = "…";
  status.append(countTag, saveTag, errTag, statusSp, storeTag);

  main.append(head, tools, stage, status);

  const menu = div("dc-menu");
  menu.setAttribute("role", "menu");
  const toast = div("dc-toast");
  const toastText = document.createElement("span");
  const bUndo = mk("Undo");
  toast.append(toastText, bUndo);

  root.append(side, main, menu, toast);

  /* ---- AI panel ---------------------------------------------------------- */
  const aiPanel = div("dc-ai-panel");
  aiPanel.hidden = true;
  const aiHead = div("dc-ai-head");
  const aiTitle = document.createElement("span");
  aiTitle.className = "dc-ai-title";
  aiTitle.textContent = "AI Assistant";
  const aiControls = div("dc-ai-controls");
  const aiVoiceToggle = mk("\u{1f50a}", "", "Toggle auto-speak (voice)");
  aiVoiceToggle.className = "dc-ai-voice-toggle";
  aiVoiceToggle.dataset.active = "false";
  const aiModelBadge = document.createElement("span");
  aiModelBadge.className = "dc-ai-model";
  aiModelBadge.textContent = MVDsh.model.model || "AI";
  const aiClose = mk("\u00d7", "", "Close AI panel");
  aiControls.append(aiVoiceToggle);
  aiHead.append(aiTitle, aiControls, aiModelBadge, aiClose);

  const aiMsgs = div("dc-ai-msgs");
  const aiThinking = div("dc-ai-thinking");
  const aiThinkingDots = div("dc-ai-dots");
  aiThinkingDots.innerHTML = "<span></span><span></span><span></span>";
  const aiThinkingText = document.createElement("span");
  aiThinkingText.textContent = "Thinking\u2026";
  aiThinking.append(aiThinkingDots, aiThinkingText);
  const aiInput = div("dc-ai-input");
  const aiIn = document.createElement("input");
  aiIn.type = "text";
  aiIn.placeholder = "Ask AI to write, create, or edit\u2026";
  aiIn.setAttribute("aria-label", "Ask AI about this document");
  const aiSendBtn = mk("Send", "primary");
  aiInput.append(aiIn, aiSendBtn);
  aiPanel.append(aiHead, aiMsgs, aiThinking, aiInput);

  const aiFab = mk("\u2728", "dc-ai-fab", "Open AI assistant");
  main.append(aiFab, aiPanel);

  /* ---- state ------------------------------------------------------------ */
  let docs = [];               /* the sidebar's list, newest first */
  let hits = null;             /* search results, or null when not searching */
  let current = null;          /* open document id */
  let dirty = false;
  let saving = false;
  let previewOn = false;
  let menuFor = null;          /* which document the open menu belongs to */
  let undoId = null;
  let lastError = "";
  /* False only in one situation: this deployment keeps documents in Postgres
     and nobody is signed in. Everything that would write is turned off rather
     than left to fail — a New button that throws teaches people not to trust
     buttons. */
  let ready = true;

  const timers = [];
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  let saveTimer = null, searchTimer = null, previewTimer = null, toastTimer = null;

  function fail(e) {
    lastError = e && e.message ? e.message : String(e || "");
    errTag.textContent = lastError;
  }
  function clearFail() { lastError = ""; errTag.textContent = ""; }

  /* ---- the formatting toolbar -------------------------------------------
     Everything here writes Markdown into the textarea. That is the whole
     design: the toolbar is a shortcut for characters a person could type, so
     the stored body stays text that anything can read — including the agent,
     which gets the same string through docs_read that you see on screen. */

  /**
   * Replace a range, keeping the browser's own undo stack.
   *
   * `execCommand` is deprecated and used anyway: assigning `.value` wipes the
   * undo history of the textarea, so Cmd-Z after pressing Bold would throw
   * away everything typed before it. `setRangeText` is the standard fallback
   * for the day it stops working.
   */
  function put(start, end, text) {
    body.focus();
    body.setSelectionRange(start, end);
    let ok = false;
    try { ok = document.execCommand("insertText", false, text); } catch { ok = false; }
    if (!ok) body.setRangeText(text, start, end, "end");
    touched();
  }
  const pick = (a, b) => body.setSelectionRange(a, b == null ? a : b);

  function wrap(before, after) {
    const s = body.selectionStart, e = body.selectionEnd;
    const v = body.value;
    const sel = v.slice(s, e);
    /* Pressing Bold on text that is already bold takes the markers off. A
       toolbar button that can only ever add is a button you have to undo. */
    if (sel.startsWith(before) && sel.endsWith(after) && sel.length >= before.length + after.length) {
      const inner = sel.slice(before.length, sel.length - after.length);
      put(s, e, inner);
      pick(s, s + inner.length);
      return;
    }
    if (v.slice(Math.max(0, s - before.length), s) === before && v.slice(e, e + after.length) === after) {
      put(s - before.length, e + after.length, sel);
      pick(s - before.length, s - before.length + sel.length);
      return;
    }
    put(s, e, before + sel + after);
    if (sel) pick(s + before.length, s + before.length + sel.length);
    else pick(s + before.length);
  }

  /** Run a function over every line the selection touches, whole lines. */
  function eachLine(fn) {
    const v = body.value;
    const from = v.lastIndexOf("\n", Math.max(0, body.selectionStart - 1)) + 1;
    let to = v.indexOf("\n", body.selectionEnd);
    if (to < 0) to = v.length;
    const lines = v.slice(from, to).split("\n");
    const next = lines.map(fn).join("\n");
    put(from, to, next);
    pick(from, from + next.length);
  }

  function heading(level) {
    eachLine((line) => {
      const bare = line.replace(/^\s*#{1,6}\s*/, "");
      const had = /^\s*(#{1,6})\s+/.exec(line);
      /* H2 on a line that is already H2 turns it back into a paragraph — the
         same toggle a person expects from every other formatting button. */
      if (had && had[1].length === level) return bare;
      return "#".repeat(level) + " " + bare;
    });
  }

  function bullets() {
    const v = body.value;
    const from = v.lastIndexOf("\n", Math.max(0, body.selectionStart - 1)) + 1;
    let to = v.indexOf("\n", body.selectionEnd);
    if (to < 0) to = v.length;
    const lines = v.slice(from, to).split("\n");
    const all = lines.every((l) => /^\s*[-*+]\s+/.test(l) || !l.trim());
    eachLine((line) => (all ? line.replace(/^\s*[-*+]\s+/, "")
                            : (line.trim() ? "- " + line.replace(/^\s*/, "") : line)));
  }

  function numbers() {
    const v = body.value;
    const from = v.lastIndexOf("\n", Math.max(0, body.selectionStart - 1)) + 1;
    let to = v.indexOf("\n", body.selectionEnd);
    if (to < 0) to = v.length;
    const lines = v.slice(from, to).split("\n");
    const all = lines.every((l) => /^\s*\d+[.)]\s+/.test(l) || !l.trim());
    let n = 0;
    eachLine((line) => {
      if (all) return line.replace(/^\s*\d+[.)]\s+/, "");
      if (!line.trim()) return line;
      n++;
      return n + ". " + line.replace(/^\s*/, "");
    });
  }

  function quote() {
    const v = body.value;
    const from = v.lastIndexOf("\n", Math.max(0, body.selectionStart - 1)) + 1;
    let to = v.indexOf("\n", body.selectionEnd);
    if (to < 0) to = v.length;
    const all = v.slice(from, to).split("\n").every((l) => /^\s*>\s?/.test(l) || !l.trim());
    eachLine((line) => (all ? line.replace(/^\s*>\s?/, "") : (line.trim() ? "> " + line : line)));
  }

  function code() {
    const s = body.selectionStart, e = body.selectionEnd;
    const sel = body.value.slice(s, e);
    /* A block of lines wants a fence; a phrase wants a code span. Guessing
       from the selection is right far more often than making people choose. */
    if (sel.indexOf("\n") >= 0) {
      const text = FENCE + "\n" + sel + "\n" + FENCE;
      put(s, e, text);
      pick(s + FENCE.length + 1, s + FENCE.length + 1 + sel.length);
      return;
    }
    wrap(TICK, TICK);
  }

  function link() {
    const s = body.selectionStart, e = body.selectionEnd;
    const sel = body.value.slice(s, e);
    const isUrl = /^(https?:\/\/|mailto:)\S+$/i.test(sel.trim());
    if (isUrl) {
      const text = "[](" + sel.trim() + ")";
      put(s, e, text);
      pick(s + 1);                       /* caret between the brackets */
      return;
    }
    const label = sel || "link";
    const text = "[" + label + "](https://)";
    put(s, e, text);
    pick(s + label.length + 3, s + text.length - 1);
  }

  const TOOLBAR = [
    { label: "B", cls: "b", hint: "Bold  (Cmd/Ctrl-B)", run: () => wrap("**", "**") },
    { label: "I", cls: "i", hint: "Italic  (Cmd/Ctrl-I)", run: () => wrap("*", "*") },
    { sep: true },
    { label: "H1", hint: "Heading 1", run: () => heading(1) },
    { label: "H2", hint: "Heading 2", run: () => heading(2) },
    { label: "H3", hint: "Heading 3", run: () => heading(3) },
    { sep: true },
    { label: "List", hint: "Bulleted list", run: bullets },
    { label: "1.", hint: "Numbered list", run: numbers },
    { label: "Quote", hint: "Block quote", run: quote },
    { label: "Code", hint: "Code", run: code },
    { label: "Link", hint: "Link  (Cmd/Ctrl-K)", run: link },
  ];
  for (const t of TOOLBAR) {
    if (t.sep) { tools.appendChild(div("sep")); continue; }
    const b = mk(t.label, t.cls, t.hint);
    b.addEventListener("click", () => { t.run(); });
    tools.appendChild(b);
  }
  const toolSp = div("sp");
  const bMd = mk("Export .md", "", "Download this document as Markdown");
  const bHtml = mk("Export .html", "", "Download this document as a web page");
  tools.append(toolSp, bMd, bHtml);

  /* ---- counting and saving ---------------------------------------------- */
  function touched() {
    dirty = true;
    updateCounts();
    saveState();
    if (saveTimer) clearTimeout(saveTimer);
    /* Autosave on a pause rather than only on blur. A writing app that loses a
       paragraph because the window was closed mid-sentence is not a writing
       app, and the agent should see what was typed without waiting for focus
       to move. */
    saveTimer = setTimeout(() => { save().catch(fail); }, 1100);
    if (previewOn) {
      if (previewTimer) clearTimeout(previewTimer);
      previewTimer = setTimeout(() => { renderPreview().catch(() => {}); }, 700);
    }
  }

  function updateCounts() {
    const c = counts(body.value);
    countTag.textContent = c.words + (c.words === 1 ? " word" : " words") +
      " · " + c.chars + (c.chars === 1 ? " character" : " characters");
  }

  function saveState() {
    saveTag.classList.toggle("dirty", dirty && !saving);
    saveTag.textContent = !current ? "" : saving ? "Saving…" : dirty ? "Unsaved" : "Saved";
  }

  async function save() {
    if (!current || !dirty || saving) return;
    saving = true;
    dirty = false;
    saveState();
    try {
      await host.invoke("write", { id: current, title: title.value, body: body.value });
      host.observe({ verb: "write", target: current, summary: 'edited "' + title.value + '"' });
      clearFail();
    } catch (e) {
      /* The edit is still on screen and still unsaved — say so rather than
         pretending it landed. Marking it dirty again means the next autosave
         or blur retries it. */
      dirty = true;
      fail(e);
    } finally {
      saving = false;
      saveState();
      await refreshList().catch(() => {});
    }
  }

  /* ---- the document list ------------------------------------------------- */
  function itemFor(d, snippet) {
    const row = div("dc-item");
    row.setAttribute("aria-current", String(d.id === current));
    const b = mk("", "dc-pick");
    const t = div("dc-t");
    t.textContent = d.title || "Untitled";
    const m = div("dc-m");
    const bits = [];
    if (Number.isFinite(d.words)) bits.push(d.words + (d.words === 1 ? " word" : " words"));
    if (d.modified) bits.push(ago(d.modified));
    m.textContent = bits.join(" · ");
    b.append(t, m);
    if (snippet) {
      const s = div("dc-sn");
      s.textContent = snippet;
      b.appendChild(s);
    }
    b.addEventListener("click", () => open(d.id).catch(fail));
    const more = mk("⋯", "dc-more", "Actions for " + (d.title || "Untitled"));
    more.addEventListener("click", (ev) => { ev.stopPropagation(); openMenu(d, more); });
    row.append(b, more);
    return row;
  }

  function renderList() {
    list.innerHTML = "";
    const q = find.value.trim();
    let shown;
    if (!q) shown = docs.map((d) => ({ d, snippet: "" }));
    else {
      /* Two sources, merged. The title filter is instant and matches part of a
         word, which is what someone typing into a search box expects; the
         host's search is full text across bodies and is what finds a document
         by something inside it. Neither alone is the feature. */
      const lower = q.toLowerCase();
      const byTitle = docs.filter((d) => (d.title || "").toLowerCase().indexOf(lower) >= 0);
      const seen = new Set(byTitle.map((d) => d.id));
      shown = byTitle.map((d) => ({ d, snippet: "" }));
      for (const h of hits || []) {
        if (seen.has(h.id)) continue;
        seen.add(h.id);
        const known = docs.filter((d) => d.id === h.id)[0];
        shown.push({ d: known || { id: h.id, title: h.title }, snippet: h.snippet });
      }
    }
    if (!shown.length) {
      const p = div("dc-none");
      p.textContent = !ready
        ? "Sign in to see the documents in your workspace."
        : q ? (hits === null ? "Searching…" : 'Nothing matches "' + q + '".')
            : "No documents yet. New starts one.";
      list.appendChild(p);
      return;
    }
    for (const s of shown) list.appendChild(itemFor(s.d, s.snippet));
  }

  async function refreshList() {
    const r = await host.invoke("list");
    docs = r.docs || [];
    renderList();
    return docs;
  }

  function runSearch() {
    const q = find.value.trim();
    if (searchTimer) clearTimeout(searchTimer);
    if (!q) { hits = null; renderList(); return; }
    hits = null;
    renderList();                 /* title matches show immediately */
    searchTimer = setTimeout(async () => {
      try {
        const r = await host.invoke("search", { q });
        hits = r.hits || [];
        clearFail();
      } catch (e) { hits = []; fail(e); }
      renderList();
    }, 300);
  }

  /* ---- opening ----------------------------------------------------------- */
  function show(d) {
    current = d.id;
    title.value = d.title;
    body.value = d.body;
    dirty = false;
    updateCounts();
    saveState();
    blank.classList.remove("on");
    renderList();          /* which also moves the aria-current marker */
  }

  /** A person opened this. Recorded — unlike the poll below, which is the same
      read and must not be, or the journal fills with machinery. */
  async function open(id) {
    const d = await host.invoke("read", { id });
    show(d);
    host.observe({ verb: "open", target: d.id, summary: 'opened "' + d.title + '"' });
    if (previewOn) renderPreview().catch(() => {});
  }

  /**
   * Re-read the open document without saying anything about it.
   *
   * This is what makes the welcome document's promise true: an agent calling
   * docs_append changes the text in front of you. The guard is that it never
   * runs while the document is dirty or focused, so it cannot overwrite
   * typing, and the caret is put back where it was — assigning .value sends it
   * to the end otherwise, on every poll, which is worse than the staleness.
   */
  async function sync() {
    if (!current) return;
    const at = body.selectionStart;
    const d = await host.invoke("read", { id: current });
    if (dirty || document.activeElement === body || document.activeElement === title) return;
    if (title.value !== d.title) title.value = d.title;
    if (body.value !== d.body) {
      body.value = d.body;
      const to = Math.min(at, body.value.length);
      body.setSelectionRange(to, to);
      updateCounts();
      if (previewOn) renderPreview().catch(() => {});
    }
  }

  function showBlank(message) {
    current = null;
    title.value = "";
    body.value = "";
    updateCounts();
    saveState();
    blank.textContent = message;
    blank.classList.add("on");
  }

  /* ---- actions ----------------------------------------------------------- */
  const MENU = [
    { label: "Rename", run: (d) => renameDoc(d) },
    { label: "Duplicate", run: (d) => duplicate(d) },
    { label: "Export as Markdown", run: (d) => download("md", d.id) },
    { label: "Export as HTML", run: (d) => download("html", d.id) },
    { label: "Delete", cls: "danger", run: (d) => remove(d) },
  ];
  for (const m of MENU) {
    const b = mk(m.label, m.cls);
    b.setAttribute("role", "menuitem");
    b.addEventListener("click", () => {
      const d = menuFor;
      closeMenu();
      if (d) Promise.resolve(m.run(d)).catch(fail);
    });
    menu.appendChild(b);
  }

  function openMenu(d, anchor) {
    menuFor = d;
    /* Positioned against the ROOT's own box, because the menu is inside the
       root — page coordinates would be wrong the moment the window moves. */
    const a = anchor.getBoundingClientRect();
    const r = root.getBoundingClientRect();
    menu.classList.add("on");
    const w = menu.offsetWidth || 172;
    const h = menu.offsetHeight || 180;
    menu.style.left = Math.min(a.left - r.left, r.width - w - 8) + "px";
    menu.style.top = Math.min(a.bottom - r.top + 4, Math.max(4, r.height - h - 8)) + "px";
  }
  function closeMenu() { menu.classList.remove("on"); menuFor = null; }

  async function renameDoc(d) {
    /* Rename opens the document and puts the caret in its title, rather than
       asking for the new name in a dialog. The title field IS the rename, and
       one way to do a thing is better than two that can disagree. */
    if (d.id !== current) await open(d.id);
    title.focus();
    title.select();
  }

  async function duplicate(d) {
    const r = await host.invoke("duplicate", { id: d.id });
    host.observe({ verb: "create", target: r.id, summary: 'duplicated "' + d.title + '"' });
    await refreshList();
    await open(r.id);
  }

  async function remove(d) {
    await save().catch(() => {});
    const r = await host.invoke("delete", { id: d.id });
    host.observe({ verb: "delete", target: r.deleted, summary: 'deleted "' + r.title + '"' });
    if (current === d.id) current = null;
    await refreshList();
    if (!current) {
      if (docs.length) await open(docs[0].id);
      else showBlank("No documents. New starts one.");
    }
    /* The Undo is the confirmation. A dialog before the fact interrupts
       everyone to protect the rare case; a soft delete with a way back
       protects the rare case and interrupts nobody — and the row really is
       still there, so the offer is not a lie. */
    showToast('Deleted "' + (r.title || "Untitled") + '"', r.deleted);
  }

  function showToast(text, id) {
    toastText.textContent = text;
    undoId = id || null;
    bUndo.style.display = id ? "" : "none";
    toast.classList.add("on");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.classList.remove("on"); undoId = null; }, 9000);
  }

  bUndo.addEventListener("click", async () => {
    const id = undoId;
    toast.classList.remove("on");
    undoId = null;
    if (!id) return;
    try {
      const r = await host.invoke("restore", { id });
      host.observe({ verb: "create", target: r.restored, summary: 'restored "' + r.title + '"' });
      await refreshList();
      await open(id);
    } catch (e) { fail(e); }
  });

  async function download(format, id) {
    const args = id && id !== current
      ? { id, format }
      /* The open document is exported from what is on SCREEN, not from what
         was last written. Exporting a stale save of the paragraph you are
         looking at is the kind of bug nobody reports, they just stop trusting
         the button. */
      : { title: title.value || "Untitled", text: body.value, format };
    const r = await host.invoke("export", args);
    const url = URL.createObjectURL(new Blob([r.content], { type: r.mime + ";charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = r.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    later(() => URL.revokeObjectURL(url), 4000);
    host.observe({ verb: "run", target: id || current,
                   summary: "exported " + r.name });
  }

  async function renderPreview() {
    const r = await host.invoke("export", {
      title: title.value || "Untitled", text: body.value, format: "html",
    });
    prev.srcdoc = r.content;
  }

  function setPreview(on) {
    previewOn = on;
    prev.classList.toggle("on", on);
    bPreview.textContent = on ? "Write" : "Preview";
    bPreview.classList.toggle("primary", on);
    if (on) renderPreview().catch(fail);
  }

  /* ---- which store, and the documents left behind in the old one --------- */
  function setReady(on) {
    ready = on;
    bNew.disabled = !on;
    find.disabled = !on;
    body.readOnly = !on;
    title.readOnly = !on;
    for (const b of tools.querySelectorAll("button")) b.disabled = !on;
    bPreview.disabled = !on;
    bMore.disabled = !on;
  }

  async function refreshStatus() {
    try {
      const s = await host.invoke("status");
      setReady(!(s.store === "postgres" && !s.signedIn));
      storeTag.textContent = s.store === "postgres"
        ? (s.signedIn ? "Postgres" : "Not signed in")
        : "Local file";
      storeTag.title = s.note;
      const n = s.stranded || 0;
      importBar.classList.toggle("on", n > 0);
      if (n > 0) {
        importText.textContent = n + (n === 1 ? " document is" : " documents are") +
          " still in this machine's old local file, from before documents moved to the workspace.";
      }
      return s;
    } catch (e) { fail(e); return null; }
  }

  bImport.addEventListener("click", async () => {
    bImport.disabled = true;
    try {
      const r = await host.invoke("import_local");
      showToast(r.imported + (r.imported === 1 ? " document brought across" : " documents brought across"));
      await refreshList();
      await refreshStatus();
    } catch (e) { fail(e); }
    bImport.disabled = false;
  });

  /* ---- wiring ------------------------------------------------------------ */
  bNew.addEventListener("click", async () => {
    try {
      await save().catch(() => {});
      const r = await host.invoke("create", { title: "Untitled", body: "" });
      host.observe({ verb: "create", target: r.id, summary: "created a document" });
      find.value = "";
      hits = null;
      await refreshList();
      await open(r.id);
      title.focus();
      title.select();
    } catch (e) { fail(e); }
  });

  bPreview.addEventListener("click", () => setPreview(!previewOn));
  bMd.addEventListener("click", () => { download("md").catch(fail); });
  bHtml.addEventListener("click", () => { download("html").catch(fail); });
  bMore.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (menuFor) { closeMenu(); return; }
    const d = docs.filter((x) => x.id === current)[0];
    if (d) openMenu(d, bMore);
  });
  root.addEventListener("click", () => { if (menuFor) closeMenu(); });

  find.addEventListener("input", runSearch);
  body.addEventListener("input", touched);
  title.addEventListener("input", touched);
  body.addEventListener("blur", () => { save().catch(fail); });
  title.addEventListener("blur", () => { save().catch(fail); });

  function keys(ev) {
    if (!(ev.metaKey || ev.ctrlKey)) {
      if (ev.key === "Escape" && menuFor) closeMenu();
      return;
    }
    const k = ev.key.toLowerCase();
    const inBody = document.activeElement === body;
    if (k === "s") { ev.preventDefault(); save().catch(fail); return; }
    if (!inBody) return;
    if (k === "b") { ev.preventDefault(); wrap("**", "**"); }
    else if (k === "i") { ev.preventDefault(); wrap("*", "*"); }
    else if (k === "k") { ev.preventDefault(); link(); }
  }
  root.addEventListener("keydown", keys);

  /* Poll rather than subscribe, for now. The store is on the host, so an agent
     writing through docs_create must show up here without the user reloading.
     A projection push replaces this in the brain stage; until then a 2 s poll
     is honest and cheap, and stops itself when the window goes away. */
  const timer = setInterval(() => {
    if (!document.body.contains(root)) { clearInterval(timer); return; }
    if (dirty || saving) return;
    /* Signing in happens in another window of the same desktop, so this one
       has to notice on its own. Without it, the person signs in and comes back
       to a Docs window still telling them to sign in. */
    if (!ready) {
      refreshStatus().then((s) => (s && ready ? boot() : null)).catch(fail);
      return;
    }
    if (document.activeElement === body || document.activeElement === title) return;
    /* While a search is on screen, only the open document is refreshed. Re-
       running the query every two seconds would reorder the results under the
       cursor of somebody reading them. */
    const p = find.value.trim() ? sync() : refreshList().then(sync);
    p.then(clearFail).catch(fail);
  }, 2000);

  /* A file handed over by the Console's Files app. Document files used to open
     in the Console's own built-in editor, which meant removing this plugin
     changed nothing about opening a .docx — the whole point of an app being a
     plugin. They now route here, and arrive as params. */
  async function adopt(params) {
    const name = String(params.fileName || "Untitled").replace(/\.(md|markdown|txt|docx?|html?)$/i, "");
    const raw = String(params.content || "");
    /* VFS files hold HTML from the old rich editor. Documents here are
       Markdown text, so the markup is unwrapped rather than stored and shown
       literally — and unwrapped into Markdown, not stripped to a wall of
       prose, because the headings are the part worth keeping. */
    const text = /<[a-z][\s\S]*>/i.test(raw)
      ? raw
          .replace(/<h([1-6])[^>]*>/gi, (m, n) => "\n" + "#".repeat(Number(n)) + " ")
          .replace(/<li[^>]*>/gi, "\n- ")
          .replace(/<(strong|b)>/gi, "**").replace(/<\/(strong|b)>/gi, "**")
          .replace(/<(em|i)>/gi, "*").replace(/<\/(em|i)>/gi, "*")
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<\/(p|div|h[1-6]|li|ul|ol|blockquote)>/gi, "\n")
          .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\n{3,}/g, "\n\n").trim()
      : raw;
    await refreshList();
    /* Opening the same file twice must not make a second copy. */
    const existing = docs.filter((d) => d.title === name)[0];
    if (existing) { await open(existing.id); return; }
    const made = await host.invoke("create", { title: name, body: text });
    await refreshList();
    await open(made.id);
  }

  async function boot() {
    const s = await refreshStatus();
    /* A deployment with a database but nobody signed in has no documents to
       list and nothing useful to say in a sidebar. Say the one true thing. */
    if (s && s.store === "postgres" && !s.signedIn) {
      showBlank("Sign in to MagnaVERSE to open the documents in your workspace.");
      renderList();
      return;
    }
    const params = (win && win.params) || {};
    if (params.fileName) { await adopt(params); return; }
    await refreshList();
    if (params.id && docs.filter((d) => d.id === params.id)[0]) { await open(params.id); return; }
    if (docs.length) await open(docs[0].id);
    else showBlank("No documents yet. New starts one.");
  }

  updateCounts();
  boot().catch((e) => {
    fail(e);
    showBlank("Docs could not load: " + (e.message || e));
  });

  /* ---- AI panel logic ---------------------------------------------------- */
  let aiSessionId = null;
  let aiRunning = false;
  let aiStreamEl = null;
  let aiStreamText = "";
  let aiSpeaking = false;
  let aiAutoSpeak = false;
  let aiCurrentUtterance = null;
  const rpc = (method, payload) => window.MVDsh.rpc(method, payload || {});

  /* ---- Voice (TTS) ---------------------------------------------------- */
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
  function updateSpeakingUI() { document.querySelectorAll(".dc-ai-speak.speaking").forEach((b) => b.classList.remove("speaking")); }
  function aiScroll() { aiMsgs.scrollTop = aiMsgs.scrollHeight; }

  function aiAddMsg(role, text) {
    const msg = div("dc-ai-msg " + role);
    msg.textContent = text;
    if (role === "ai") {
      const speakBtn = document.createElement("button");
      speakBtn.className = "dc-ai-speak";
      speakBtn.innerHTML = "\u{1f50a}";
      speakBtn.title = "Listen to this message";
      speakBtn.addEventListener("click", () => {
        if (aiSpeaking && aiCurrentUtterance) { aiStopSpeaking(); }
        else { aiSpeak(text); speakBtn.classList.add("speaking"); }
      });
      msg.appendChild(speakBtn);
    }
    aiMsgs.appendChild(msg);
    aiScroll();
    return msg;
  }

  function aiAddToolMsg(text) {
    const msg = div("dc-ai-msg tool");
    const icon = document.createElement("span");
    icon.className = "dc-tool-icon";
    icon.textContent = "\u2699";
    const txt = document.createElement("span");
    txt.textContent = text;
    msg.append(icon, txt);
    aiMsgs.appendChild(msg);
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

  async function aiSend() {
    if (aiRunning) return;
    const text = aiIn.value.trim();
    if (!text) return;
    aiIn.value = "";
    aiAddMsg("user", text);
    aiRunning = true;
    aiSendBtn.disabled = true;
    aiThinkingText.textContent = "Thinking\u2026";

    try {
      await aiEnsureSession();

      let context = "";
      if (current) {
        context = "\n\n[Current document: \"" + (title.value || "Untitled") + "\" (id: " + current + ")]\n" +
                  "Document body:\n---\n" + body.value.slice(0, 3000) + "\n---\n";
      } else {
        context = "\n\n[No document is currently open. Use docs_create to create one.]";
      }

      const systemPrompt = "You are the Docs AI assistant inside the MagnaVERSE Docs app. " +
        "You can create, read, write, and search documents. " +
        "When the user asks you to write or create something, use the appropriate tool. " +
        "Available tools: docs_create (create new doc), docs_read (read a doc), " +
        "docs_append (append to a doc), docs_list (list docs), docs_search (search docs). " +
        "After using a tool, tell the user what you did. Be concise and helpful." + context;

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
        sessionId: aiSessionId,
        mode: "queue",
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
        const speakBtn = aiStreamEl.querySelector(".dc-ai-speak");
        if (speakBtn) speakBtn.classList.add("speaking");
      }
    } catch (e) {
      aiAddMsg("ai", "Error: " + e.message);
    } finally {
      aiRunning = false;
      aiSendBtn.disabled = false;
      aiThinkingText.textContent = "";
      aiStreamEl = null;
      aiStreamText = "";
    }
  }

  async function routeToolCall(name, args) {
    if (name === "docs_create") {
      const r = await host.invoke("create", { title: args.title, body: args.body || "" });
      await refreshList();
      return r;
    }
    if (name === "docs_read") { return host.invoke("read", { id: args.id }); }
    if (name === "docs_append") {
      const r = await host.invoke("append", { id: args.id, text: args.text || "" });
      if (current === args.id) await sync();
      return r;
    }
    if (name === "docs_list") { return host.invoke("list"); }
    if (name === "docs_search") { return host.invoke("search", { q: args.q }); }
    if (name === "os_invoke") { return host.invoke(args.command, args.args || {}); }
    return null;
  }

  /* AI panel wiring */
  aiFab.addEventListener("click", () => {
    aiPanel.hidden = !aiPanel.hidden;
    if (!aiPanel.hidden) aiIn.focus();
  });
  aiClose.addEventListener("click", () => { aiPanel.hidden = true; aiStopSpeaking(); });
  aiSendBtn.addEventListener("click", aiSend);
  aiIn.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); aiSend(); }
  });
  aiVoiceToggle.addEventListener("click", () => {
    aiAutoSpeak = !aiAutoSpeak;
    aiVoiceToggle.dataset.active = String(aiAutoSpeak);
    aiVoiceToggle.classList.toggle("active", aiAutoSpeak);
    aiVoiceToggle.title = aiAutoSpeak ? "Auto-speak ON \u2014 click to disable" : "Auto-speak OFF \u2014 click to enable";
  });

  /* Returned to the OS and called when the window closes. The interval above
     also self-checks, but an explicit teardown is the contract — and every
     other timer here has to go with it, or a closed window keeps autosaving
     into a textarea nobody can see. */
  return function unmount() {
    clearInterval(timer);
    if (saveTimer) clearTimeout(saveTimer);
    if (searchTimer) clearTimeout(searchTimer);
    if (previewTimer) clearTimeout(previewTimer);
    if (toastTimer) clearTimeout(toastTimer);
    for (const t of timers) clearTimeout(t);
  };
}
