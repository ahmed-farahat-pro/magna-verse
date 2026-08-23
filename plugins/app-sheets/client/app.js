/* Sheets — the browser half of @magna/app-sheets.
 *
 * Served from this package at /desktop/plugins/sheets/app.js. It reaches the OS
 * host API and nothing else: no fetch to /api, no knowledge of sessions, no
 * storage of its own. The grid, the formulas and the dependency graph all live
 * on the host, which is what makes "the agent writes a formula and the user's
 * window changes" true rather than aspirational.
 *
 * ── What this window is, and is not ────────────────────────────────────────
 * It is not an evaluator. It never parses a formula, never computes a total and
 * never decides what a cell displays — it asks. Two implementations of a
 * formula language, one here and one on the host, would disagree within a week,
 * and the one the user believes is the one on screen. So every edit is a
 * command, and every value on screen came back from the same engine the agent
 * uses.
 *
 * What it DOES own is the part a round trip cannot: which cell is selected,
 * where the keyboard goes next, and painting only the cells that changed.
 */

export const manifest = { id: "sheets", name: "Sheets" };

/* One editor, moved around, rather than a live <input> in every cell. The old
   version built one input per cell: 192 of them at 8x24, and 104,000 at the
   size this grid now grows to, each with two event listeners. A table of text
   with a single editor that visits the active cell is what every spreadsheet
   in a browser does, and it is the difference between a grid that scrolls and
   one that stutters. */

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/** 0 -> "A", 26 -> "AA". The host's colName, because headers are drawn here. */
function colName(c) {
  let n = c;
  let s = "";
  for (;;) {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
    if (n < 0) break;
  }
  return s;
}
const refOf = (c, r) => colName(c) + (r + 1);

export function mount(host, root, win) {
  root.innerHTML = "";
  /* Never assign root.className: this element is the Console's own window body
     and its class is what positions it below the title bar. Assigning wipes it
     and the app draws over the titlebar. Styling is scoped by the data-mv-app
     attribute the OS stamps here, so no class is needed. */

  const style = document.createElement("style");
  /* Every selector is scoped under the attribute, and every colour carries a
     literal fallback — theme variables live in the theme stylesheets and are
     undefined until one applies, which includes the moment this window opens.
     Nothing here is appended to document.body, so the overlay trap (a node on
     body CARRIES the attribute rather than descending from it) does not
     arise: the one dialog this app has is a child of the mount root. */
  style.textContent = `
/* position:relative because this app's one dialog is a child of the mount root
   rather than of document.body — see makeDialog for why that matters. */
[data-mv-app="sheets"]{display:flex;flex-direction:column;height:100%;min-height:0;font-size:13px;
  position:relative;color:var(--tx-2, #c6cad2)}
[data-mv-app="sheets"] button{min-height:27px;padding:0 9px;font:inherit;font-size:12px;border-radius:7px;
  cursor:pointer;border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #c6cad2)}
[data-mv-app="sheets"] button:hover:not(:disabled){color:var(--tx, #fff);background:var(--glass-3, rgba(255,255,255,.10))}
[data-mv-app="sheets"] button:disabled{opacity:.4;cursor:default}
[data-mv-app="sheets"] button.danger:hover{border-color:var(--fail, #f26d6d);color:var(--fail, #f26d6d)}
[data-mv-app="sheets"] select,[data-mv-app="sheets"] input{font:inherit;font-size:12px;padding:4px 7px;
  border-radius:7px;background:var(--glass-1, rgba(255,255,255,.04));color:var(--tx, #fff);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="sheets"] select:focus,[data-mv-app="sheets"] input:focus{outline:0;border-color:var(--accent, #3b82f6)}

[data-mv-app="sheets"] .sh-tools{display:flex;align-items:center;gap:6px;padding:6px 10px;flex:none;
  flex-wrap:wrap;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="sheets"] .sh-tools .gap{width:1px;height:18px;background:var(--glass-line-2, rgba(255,255,255,.14));margin:0 2px}
[data-mv-app="sheets"] .sh-tools .sp{flex:1}
[data-mv-app="sheets"] .sh-name{font-weight:600;color:var(--tx, #fff);max-width:190px;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}

[data-mv-app="sheets"] .sh-bar{display:flex;gap:8px;align-items:center;padding:6px 10px;flex:none;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="sheets"] .sh-bar .ref{font-family:var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-weight:600;min-width:62px;color:var(--tx, #fff);font-size:12px}
[data-mv-app="sheets"] .sh-bar .fx{color:var(--tx-4, #6d7480);font-size:12px}
[data-mv-app="sheets"] .sh-bar input{flex:1;font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:12.5px}

[data-mv-app="sheets"] .sh-body{flex:1;display:flex;min-height:0}
[data-mv-app="sheets"] .sh-side{width:172px;flex:none;overflow-y:auto;
  border-right:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="sheets"] .sh-side.off{display:none}
[data-mv-app="sheets"] .sh-side button{display:block;width:100%;text-align:left;border:0;border-radius:0;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));background:transparent;
  padding:8px 10px;min-height:auto;font-size:12.5px}
[data-mv-app="sheets"] .sh-side button[aria-current="true"]{background:var(--glass-3, rgba(255,255,255,.09));
  color:var(--tx, #fff);box-shadow:inset 2px 0 0 var(--accent, #3b82f6)}
[data-mv-app="sheets"] .sh-side .sub{display:block;font-size:10.5px;color:var(--tx-4, #6d7480);margin-top:2px}

[data-mv-app="sheets"] .sh-ai-fab{position:absolute;bottom:36px;right:10px;z-index:30;width:40px;height:40px;
  border-radius:50%;border:1px solid rgba(16,185,129,.35);
  background:linear-gradient(135deg,#10b981,#059669);color:#fff;font-size:17px;cursor:pointer;
  display:flex;align-items:center;justify-content:center;box-shadow:0 4px 20px rgba(16,185,129,.4);
  transition:all .2s ease}
[data-mv-app="sheets"] .sh-ai-fab:hover{filter:brightness(1.15);box-shadow:0 6px 28px rgba(16,185,129,.55);
  transform:scale(1.06)}
[data-mv-app="sheets"] .sh-ai-panel{position:absolute;bottom:0;right:0;z-index:35;width:400px;max-height:100%;
  background:linear-gradient(180deg,rgba(22,25,35,.97),rgba(18,20,30,.99));
  border-left:1px solid rgba(255,255,255,.08);
  backdrop-filter:blur(20px);display:flex;flex-direction:column;overflow:hidden;
  box-shadow:-8px 0 40px rgba(0,0,0,.4);animation:shSlideIn .25s ease-out}
@keyframes shSlideIn{from{transform:translateX(100%);opacity:0}to{transform:translateX(0);opacity:1}}
[data-mv-app="sheets"] .sh-ai-panel[hidden]{display:none}
[data-mv-app="sheets"] .sh-ai-head{display:flex;align-items:center;gap:8px;padding:12px 14px;
  border-bottom:1px solid rgba(255,255,255,.07);flex:none;
  background:linear-gradient(90deg,rgba(16,185,129,.08),transparent)}
[data-mv-app="sheets"] .sh-ai-head .sh-ai-title{flex:1;font-size:13.5px;font-weight:600;color:var(--tx, #fff);
  display:flex;align-items:center;gap:7px}
[data-mv-app="sheets"] .sh-ai-head .sh-ai-title::before{content:"";width:8px;height:8px;border-radius:50%;
  background:linear-gradient(135deg,#10b981,#059669);box-shadow:0 0 8px rgba(16,185,129,.5);flex:none}
[data-mv-app="sheets"] .sh-ai-head .sh-ai-controls{display:flex;gap:2px}
[data-mv-app="sheets"] .sh-ai-head button{background:transparent;border:0;color:var(--tx-3, #9aa1ad);
  cursor:pointer;font-size:14px;padding:4px 6px;border-radius:6px;transition:all .15s ease}
[data-mv-app="sheets"] .sh-ai-head button:hover{color:var(--tx, #fff);background:rgba(255,255,255,.08)}
[data-mv-app="sheets"] .sh-ai-head button.active{color:#10b981;background:rgba(16,185,129,.12)}
[data-mv-app="sheets"] .sh-ai-model{font-size:10px;color:var(--tx-4, #6d7480);padding:2px 7px;
  border-radius:4px;background:rgba(255,255,255,.05);margin-left:auto;font-weight:500}
[data-mv-app="sheets"] .sh-ai-msgs{flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px;
  scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.1) transparent}
[data-mv-app="sheets"] .sh-ai-msg{padding:10px 14px;border-radius:12px;font-size:13px;line-height:1.6;
  max-width:92%;word-wrap:break-word;position:relative;
  animation:shMsgIn .2s ease-out}
@keyframes shMsgIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
[data-mv-app="sheets"] .sh-ai-msg.user{background:linear-gradient(135deg,#10b981,#059669);color:#fff;
  align-self:flex-end;border-bottom-right-radius:3px;box-shadow:0 2px 12px rgba(16,185,129,.25)}
[data-mv-app="sheets"] .sh-ai-msg.ai{background:rgba(255,255,255,.05);color:var(--tx-2, #c6cad2);
  align-self:flex-start;border-bottom-left-radius:3px;border:1px solid rgba(255,255,255,.06)}
[data-mv-app="sheets"] .sh-ai-msg.ai code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
  font-size:12px;background:rgba(16,185,129,.1);color:#6ee7b7;padding:1px 5px;border-radius:4px}
[data-mv-app="sheets"] .sh-ai-msg.ai .sh-ai-speak{position:absolute;top:6px;right:6px;background:transparent;
  border:0;color:var(--tx-4, #6d7480);cursor:pointer;font-size:11px;padding:2px 5px;border-radius:4px;
  opacity:0;transition:opacity .15s ease}
[data-mv-app="sheets"] .sh-ai-msg.ai:hover .sh-ai-speak{opacity:1}
[data-mv-app="sheets"] .sh-ai-msg.ai .sh-ai-speak:hover{color:var(--accent, #10b981);background:rgba(16,185,129,.1)}
[data-mv-app="sheets"] .sh-ai-msg.ai .sh-ai-speak.speaking{opacity:1;color:var(--accent, #10b981);
  animation:shPulse 1.2s ease-in-out infinite}
@keyframes shPulse{0%,100%{opacity:.6}50%{opacity:1}}
[data-mv-app="sheets"] .sh-ai-msg.tool{background:rgba(6,182,212,.06);color:var(--tx-4, #6d7480);
  align-self:flex-start;font-size:11.5px;border:1px solid rgba(6,182,212,.15);
  border-left:3px solid rgba(6,182,212,.4);padding:8px 12px;border-radius:8px;
  display:flex;align-items:center;gap:6px}
[data-mv-app="sheets"] .sh-ai-msg.tool .sh-tool-icon{color:#06b6d4;font-size:12px}
[data-mv-app="sheets"] .sh-ai-input{display:flex;gap:8px;padding:12px 14px;
  border-top:1px solid rgba(255,255,255,.07);flex:none;
  background:rgba(0,0,0,.15)}
[data-mv-app="sheets"] .sh-ai-input input{flex:1;font:inherit;font-size:13px;padding:10px 14px;border-radius:10px;
  background:rgba(255,255,255,.04);color:var(--tx, #fff);
  border:1px solid rgba(255,255,255,.1);transition:all .2s ease}
[data-mv-app="sheets"] .sh-ai-input input:focus{outline:0;border-color:rgba(16,185,129,.5);
  box-shadow:0 0 0 3px rgba(16,185,129,.12)}
[data-mv-app="sheets"] .sh-ai-input button{min-height:36px;padding:0 14px;font-size:12.5px;font-weight:600;
  border-radius:10px;border:none;
  background:linear-gradient(135deg,#10b981,#059669);color:#fff;cursor:pointer;
  box-shadow:0 2px 10px rgba(16,185,129,.3);transition:all .2s ease}
[data-mv-app="sheets"] .sh-ai-input button:hover{filter:brightness(1.1);box-shadow:0 4px 14px rgba(16,185,129,.45)}
[data-mv-app="sheets"] .sh-ai-input button:disabled{opacity:.4;cursor:default;filter:none;box-shadow:none}
[data-mv-app="sheets"] .sh-ai-thinking{color:var(--tx-4, #6d7480);font-size:12px;padding:6px 14px;
  display:flex;align-items:center;gap:7px}
[data-mv-app="sheets"] .sh-ai-thinking .sh-ai-dots{display:flex;gap:3px}
[data-mv-app="sheets"] .sh-ai-thinking .sh-ai-dots span{width:5px;height:5px;border-radius:50%;
  background:var(--accent, #10b981);animation:shDot 1.2s ease-in-out infinite}
[data-mv-app="sheets"] .sh-ai-thinking .sh-ai-dots span:nth-child(2){animation-delay:.15s}
[data-mv-app="sheets"] .sh-ai-thinking .sh-ai-dots span:nth-child(3){animation-delay:.3s}
@keyframes shDot{0%,100%{opacity:.3;transform:scale(.8)}50%{opacity:1;transform:scale(1.2)}}

[data-mv-app="sheets"] .sh-wrap{flex:1;overflow:auto;min-width:0;outline:0;position:relative}
[data-mv-app="sheets"] table.sh{border-collapse:separate;border-spacing:0;table-layout:fixed}
[data-mv-app="sheets"] table.sh th,[data-mv-app="sheets"] table.sh td{
  border-right:1px solid var(--glass-line, rgba(255,255,255,.11));
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));
  height:25px;padding:0 6px;font-weight:400;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;
  width:96px;max-width:96px;box-sizing:border-box}
[data-mv-app="sheets"] table.sh th{background:var(--glass-2, rgba(255,255,255,.06));
  color:var(--tx-4, #6d7480);font-size:10.5px;font-weight:600;text-align:center;cursor:pointer;
  position:sticky;top:0;z-index:2;user-select:none}
[data-mv-app="sheets"] table.sh th.rh{width:42px;max-width:42px;left:0;z-index:1;top:auto;position:sticky}
[data-mv-app="sheets"] table.sh th.corner{left:0;z-index:3;width:42px;max-width:42px}
[data-mv-app="sheets"] table.sh th.hot{color:var(--tx, #fff);background:var(--glass-3, rgba(255,255,255,.11))}
[data-mv-app="sheets"] table.sh td{position:relative;cursor:cell;color:var(--tx-2, #c6cad2);font-size:12.5px}
[data-mv-app="sheets"] table.sh td.num{text-align:right;font-variant-numeric:tabular-nums}
[data-mv-app="sheets"] table.sh td.fx{color:var(--tx, #fff)}
[data-mv-app="sheets"] table.sh td.err{color:var(--fail, #f26d6d);font-family:var(--mono, ui-monospace, Menlo, monospace);
  font-size:11.5px}
[data-mv-app="sheets"] table.sh td.sel{background:var(--glass-2, rgba(255,255,255,.07))}
[data-mv-app="sheets"] table.sh td.cur{box-shadow:inset 0 0 0 2px var(--accent, #3b82f6);color:var(--tx, #fff)}
[data-mv-app="sheets"] table.sh td .ed{position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:0;
  background:var(--bg-1, #12151c);color:var(--tx, #fff);padding:0 5px;
  font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:12.5px;
  box-shadow:inset 0 0 0 2px var(--accent, #3b82f6)}
[data-mv-app="sheets"] table.sh td .ed:focus{outline:0}

[data-mv-app="sheets"] .sh-status{flex:none;display:flex;align-items:center;gap:10px;padding:5px 10px;
  font-size:11.5px;color:var(--tx-4, #6d7480);border-top:1px solid var(--glass-line, rgba(255,255,255,.11));
  flex-wrap:wrap}
[data-mv-app="sheets"] .sh-status .sp{flex:1}
[data-mv-app="sheets"] .sh-status .warn{color:var(--warn, #e8b339)}
[data-mv-app="sheets"] .sh-status .bad{color:var(--fail, #f26d6d);cursor:pointer}
[data-mv-app="sheets"] .sh-status .ok{color:var(--ok, #4ec38a)}
[data-mv-app="sheets"] .sh-status .store{font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:11px}

[data-mv-app="sheets"] .sh-dlg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
  background:rgba(0,0,0,.5);z-index:9}
[data-mv-app="sheets"] .sh-dlg .card{width:min(420px,92%);border-radius:12px;padding:16px;
  background:var(--bg-2, #171b24);border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="sheets"] .sh-dlg h4{margin:0 0 6px;font-size:14px;color:var(--tx, #fff)}
[data-mv-app="sheets"] .sh-dlg p{margin:0 0 12px;font-size:12.5px;line-height:1.55;color:var(--tx-3, #9aa1ad)}
[data-mv-app="sheets"] .sh-dlg .row{display:flex;gap:8px;align-items:center;margin-bottom:10px}
[data-mv-app="sheets"] .sh-dlg .row label{font-size:12px;min-width:96px;color:var(--tx-3, #9aa1ad)}
[data-mv-app="sheets"] .sh-dlg .row input,[data-mv-app="sheets"] .sh-dlg .row select{flex:1}
[data-mv-app="sheets"] .sh-dlg .acts{display:flex;gap:8px;justify-content:flex-end}
[data-mv-app="sheets"] .sh-hint{font-size:11.5px;color:var(--tx-4, #6d7480);line-height:1.5;margin:0 0 12px}
  `;
  root.appendChild(style);

  /* ---- chrome ----------------------------------------------------------- */

  const tools = el("div", "sh-tools");
  const sheetName = el("span", "sh-name", "Sheets");
  const bSide = el("button", null, "Sheets");
  const bNew = el("button", null, "New");
  const bRename = el("button", null, "Rename");
  const bDelete = el("button", "danger", "Delete");
  const fmtSel = el("select");
  fmtSel.setAttribute("aria-label", "Number format");
  const bSortA = el("button", null, "Sort ↑");
  const bSortD = el("button", null, "Sort ↓");
  const bRows = el("button", null, "+25 rows");
  const bCols = el("button", null, "+4 cols");
  const bImport = el("button", null, "Import CSV");
  const bExport = el("button", null, "Export CSV");
  const bRecalc = el("button", null, "Recalculate");
  const file = el("input");
  file.type = "file";
  file.accept = ".csv,.tsv,.txt,text/csv,text/plain";
  file.style.display = "none";

  for (const n of [bSide, sheetName, el("span", "gap"), bNew, bRename, bDelete, el("span", "gap"),
                   fmtSel, bSortA, bSortD, el("span", "gap"), bRows, bCols,
                   el("span", "sp"), bImport, bExport, bRecalc, file]) tools.appendChild(n);

  const bar = el("div", "sh-bar");
  const refLbl = el("span", "ref", "A1");
  const fx = el("span", "fx", "fx");
  const formula = el("input");
  formula.setAttribute("aria-label", "Cell contents or formula");
  formula.placeholder = "A value, or a formula starting with =";
  bar.appendChild(refLbl);
  bar.appendChild(fx);
  bar.appendChild(formula);

  const body = el("div", "sh-body");
  const side = el("div", "sh-side");
  const wrap = el("div", "sh-wrap");
  wrap.tabIndex = 0;
  wrap.setAttribute("role", "grid");
  wrap.setAttribute("aria-label", "Spreadsheet grid");
  body.appendChild(side);
  body.appendChild(wrap);

  const status = el("div", "sh-status");
  const stStore = el("span", "store", "");
  const stSel = el("span", null, "");
  const stMsg = el("span", null, "");
  const stCycle = el("span", "bad", "");
  status.appendChild(stStore);
  status.appendChild(el("span", "sp"));
  status.appendChild(stCycle);
  status.appendChild(stMsg);
  status.appendChild(stSel);

  root.appendChild(tools);
  root.appendChild(bar);
  root.appendChild(body);
  root.appendChild(status);

  /* ---- AI panel ---------------------------------------------------------- */
  const aiPanel = el("div", "sh-ai-panel");
  aiPanel.hidden = true;
  const aiHead = el("div", "sh-ai-head");
  const aiTitle = el("span", "sh-ai-title", "AI Assistant");
  const aiControls = el("div", "sh-ai-controls");
  const aiVoiceToggle = document.createElement("button");
  aiVoiceToggle.textContent = "\u{1f50a}";
  aiVoiceToggle.title = "Toggle auto-speak (voice)";
  aiVoiceToggle.setAttribute("aria-label", "Toggle auto-speak");
  aiVoiceToggle.dataset.active = "false";
  const aiModelBadge = document.createElement("span");
  aiModelBadge.className = "sh-ai-model";
  aiModelBadge.textContent = MVDsh.model.model || "AI";
  const aiClose = el("button", null, "\u00d7");
  aiClose.setAttribute("aria-label", "Close AI panel");
  aiControls.append(aiVoiceToggle);
  aiHead.append(aiTitle, aiControls, aiModelBadge, aiClose);
  const aiMsgs = el("div", "sh-ai-msgs");
  const aiThinking = el("div", "sh-ai-thinking");
  const aiThinkingDots = el("div", "sh-ai-dots");
  aiThinkingDots.innerHTML = "<span></span><span></span><span></span>";
  const aiThinkingText = document.createElement("span");
  aiThinkingText.textContent = "Thinking\u2026";
  aiThinking.append(aiThinkingDots, aiThinkingText);
  const aiInputWrap = el("div", "sh-ai-input");
  const aiIn = document.createElement("input");
  aiIn.type = "text";
  aiIn.placeholder = "Ask AI to calculate, fill cells, create formulas\u2026";
  aiIn.setAttribute("aria-label", "Ask AI about this sheet");
  const aiSend = el("button", null, "Send");
  aiSend.type = "button";
  aiInputWrap.append(aiIn, aiSend);
  aiPanel.append(aiHead, aiMsgs, aiThinking, aiInputWrap);
  const aiFab = el("button", "sh-ai-fab", "\u2728");
  aiFab.setAttribute("aria-label", "Open AI assistant");
  aiFab.type = "button";
  root.append(aiFab, aiPanel);

  /* ---- state -------------------------------------------------------------
     `state` is the last projection the host sent. Nothing is computed from it
     beyond what to draw — the moment this file starts deriving values is the
     moment the two engines can disagree. */

  let state = null;              /* the last `grid` result */
  let sheets = [];               /* the sidebar list */
  let cur = { c: 0, r: 0 };      /* the focused cell */
  let anchor = { c: 0, r: 0 };   /* the other corner of the selection */
  let cellEls = [];              /* [r][c] -> td, for painting without a query */
  let colHeads = [];             /* the header th elements, held for the same reason */
  let rowHeads = [];
  let editor = null;             /* the one <input>, while a cell is open */
  let editingRef = null;
  let dirty = false;             /* an edit is in flight or uncommitted */
  let shape = "";                /* cols x rows, to know when to rebuild */
  let busy = false;
  let stopped = false;

  const selBox = () => ({
    c1: Math.min(cur.c, anchor.c), c2: Math.max(cur.c, anchor.c),
    r1: Math.min(cur.r, anchor.r), r2: Math.max(cur.r, anchor.r),
  });

  function say(msg, kind) {
    stMsg.textContent = msg || "";
    stMsg.className = kind || "";
  }

  /** Every host call goes through here so a failure lands in the status bar. */
  async function call(command, args) {
    try {
      busy = true;
      return await host.invoke(command, args || {});
    } catch (e) {
      say(e.message, "bad");
      throw e;
    } finally {
      busy = false;
    }
  }

  /* ---- drawing ------------------------------------------------------------ */

  function buildTable() {
    const cols = state.cols;
    const rows = state.rows;
    const table = el("table", "sh");

    const thead = el("thead");
    const hr = el("tr");
    hr.appendChild(el("th", "corner"));
    for (let c = 0; c < cols; c++) {
      const th = el("th", null, colName(c));
      th.dataset.c = String(c);
      th.setAttribute("scope", "col");
      hr.appendChild(th);
    }
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = el("tbody");
    cellEls = [];
    colHeads = [...hr.children].slice(1);
    rowHeads = [];
    for (let r = 0; r < rows; r++) {
      const tr = el("tr");
      const rh = el("th", "rh", String(r + 1));
      rh.dataset.r = String(r);
      rh.setAttribute("scope", "row");
      rowHeads.push(rh);
      tr.appendChild(rh);
      const line = [];
      for (let c = 0; c < cols; c++) {
        const td = el("td");
        td.dataset.c = String(c);
        td.dataset.r = String(r);
        tr.appendChild(td);
        line.push(td);
      }
      cellEls.push(line);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    wrap.innerHTML = "";
    wrap.appendChild(table);
    shape = cols + "x" + rows;
  }

  /** Paint one cell from a projection entry (or null for empty). */
  function paintCell(c, r, cell) {
    const td = cellEls[r] && cellEls[r][c];
    if (!td) return;
    /* The editor lives inside a td while it is open; replacing textContent
       would rip it out mid-keystroke. */
    if (editingRef === refOf(c, r)) return;
    if (!cell) {
      if (td.firstChild) td.textContent = "";
      td.className = "";
      td.removeAttribute("title");
      return;
    }
    const text = cell.err || cell.text || "";
    if (td.textContent !== text) td.textContent = text;
    let cls = "";
    if (cell.err) cls = "err";
    else {
      /* Right-aligned when it reads as a number, which is what makes a column
         of figures scannable. The host already decided what the string is; this
         only asks whether it looks numeric. */
      if (/^[-+$€£¥]?[\d,]*\.?\d+%?$/.test(text)) cls = "num";
      if (cell.f) cls = cls ? cls + " fx" : "fx";
    }
    td.className = cls;
    if (cell.f) td.title = cell.raw;
    else td.removeAttribute("title");
  }

  /** Repaint everything from `state`. Cheap because empties are skipped. */
  function paintAll() {
    for (let r = 0; r < cellEls.length; r++) {
      for (let c = 0; c < cellEls[r].length; c++) {
        const td = cellEls[r][c];
        /* Never clear the cell holding the editor — assigning textContent to it
           removes the input the user is typing into, mid-keystroke. */
        if (editingRef && editingRef === refOf(c, r)) continue;
        if (td.textContent) { td.textContent = ""; td.className = ""; td.removeAttribute("title"); }
      }
    }
    for (const ref of Object.keys(state.cells)) {
      const p = refToRC(ref);
      if (p) paintCell(p.c, p.r, state.cells[ref]);
    }
    paintSelection();
  }

  function refToRC(ref) {
    const m = /^([A-Z]+)(\d+)$/.exec(ref);
    if (!m) return null;
    let c = 0;
    for (let i = 0; i < m[1].length; i++) c = c * 26 + (m[1].charCodeAt(i) - 64);
    return { c: c - 1, r: parseInt(m[2], 10) - 1 };
  }

  /* Held rather than queried. Clearing the highlight used to be
     `wrap.querySelectorAll("th")` plus a loop over the selection box, both of
     which are sized by the GRID: one arrow key on a 52x2000 sheet walked a
     hundred thousand cells to move a border by one. Now only what was actually
     highlighted is un-highlighted. */
  let painted = [];
  let hotHeads = [];

  /* A selection larger than this gets its focus ring and its numbers but not a
     tinted background. Painting 100,000 class changes to shade a region nobody
     can see all of is work spent on nothing. */
  const SHADE_LIMIT = 6000;

  function paintSelection() {
    for (const td of painted) td.classList.remove("sel", "cur");
    painted = [];
    const b = selBox();
    const size = (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1);
    if (size <= SHADE_LIMIT) {
      for (let r = b.r1; r <= b.r2; r++) {
        for (let c = b.c1; c <= b.c2; c++) {
          const td = cellEls[r] && cellEls[r][c];
          if (!td) continue;
          td.classList.add("sel");
          painted.push(td);
        }
      }
    }
    const focus = cellEls[cur.r] && cellEls[cur.r][cur.c];
    if (focus) { focus.classList.add("cur"); if (painted.indexOf(focus) < 0) painted.push(focus); }

    for (const th of hotHeads) th.classList.remove("hot");
    hotHeads = [];
    if (colHeads[cur.c]) { colHeads[cur.c].classList.add("hot"); hotHeads.push(colHeads[cur.c]); }
    if (rowHeads[cur.r]) { rowHeads[cur.r].classList.add("hot"); hotHeads.push(rowHeads[cur.r]); }

    const ref = refOf(cur.c, cur.r);
    refLbl.textContent = b.r1 === b.r2 && b.c1 === b.c2
      ? ref
      : refOf(b.c1, b.r1) + ":" + refOf(b.c2, b.r2);
    const cell = state && state.cells[ref];
    if (document.activeElement !== formula) formula.value = cell ? cell.raw : "";
    fmtSel.value = formatOf(cur.c, cur.r);
    updateSelectionStats();
    scrollIntoView();
  }

  function formatOf(c, r) {
    if (!state) return "general";
    return state.formats[refOf(c, r)] || state.colFormats[colName(c)] || "general";
  }

  /**
   * The count/sum/average strip every spreadsheet has in the corner.
   *
   * Computed here from values the HOST already produced, not from formulas —
   * this is arithmetic over displayed numbers, not evaluation, so it cannot
   * disagree with the engine about what a cell is worth.
   */
  function updateSelectionStats() {
    if (!state) return;
    const b = selBox();
    let n = 0;
    let sum = 0;
    let filled = 0;
    /* Over the POPULATED cells, testing each for membership in the box, rather
       than over the box testing each for content. The first is bounded by how
       much data there is; the second by how big the grid is, and the grid is
       mostly empty by design. */
    for (const ref of Object.keys(state.cells)) {
      const p = refToRC(ref);
      if (!p || p.c < b.c1 || p.c > b.c2 || p.r < b.r1 || p.r > b.r2) continue;
      const cell = state.cells[ref];
      filled++;
      if (cell.err) continue;
      const num = Number(String(cell.text).replace(/[^0-9.eE+-]/g, ""));
      if (String(cell.text).trim() !== "" && Number.isFinite(num) && /\d/.test(cell.text)) { n++; sum += num; }
    }
    if (n > 1) {
      stSel.textContent = "Count " + filled + " · Sum " + round(sum) + " · Avg " + round(sum / n);
    } else {
      stSel.textContent = filled ? filled + " filled" : "";
    }
  }

  const round = (x) => (Number.isInteger(x) ? String(x) : String(Number(x.toFixed(4))));

  function scrollIntoView() {
    const td = cellEls[cur.r] && cellEls[cur.r][cur.c];
    if (!td) return;
    const box = td.getBoundingClientRect();
    const view = wrap.getBoundingClientRect();
    /* Allowing for the sticky header and row gutter, which sit ON TOP of the
       scroll area rather than beside it — scrollIntoView alone parks the cell
       underneath them. */
    const padTop = 26;
    const padLeft = 44;
    if (box.top < view.top + padTop) wrap.scrollTop -= (view.top + padTop) - box.top;
    else if (box.bottom > view.bottom) wrap.scrollTop += box.bottom - view.bottom;
    if (box.left < view.left + padLeft) wrap.scrollLeft -= (view.left + padLeft) - box.left;
    else if (box.right > view.right) wrap.scrollLeft += box.right - view.right;
  }

  /* ---- loading ------------------------------------------------------------ */

  function absorb(g) {
    state = g;
    sheetName.textContent = g.title;
    sheetName.title = g.title;
    if (shape !== g.cols + "x" + g.rows) buildTable();
    cur.c = Math.min(cur.c, g.cols - 1);
    cur.r = Math.min(cur.r, g.rows - 1);
    anchor.c = Math.min(anchor.c, g.cols - 1);
    anchor.r = Math.min(anchor.r, g.rows - 1);
    paintAll();
    showStore(g);
    showCycles(g.cycles);
    if (!fmtSel.options.length && g.formatOptions) {
      for (const f of g.formatOptions) {
        const o = el("option", null, f.label);
        o.value = f.id;
        o.title = f.hint;
        fmtSel.appendChild(o);
      }
      fmtSel.value = formatOf(cur.c, cur.r);
    }
    if (g.functions) {
      formula.title = "Functions: " + g.functions.join(", ") +
                      "  ·  ranges like A1:B9  ·  + - * / ^ % and ( )";
    }
  }

  /**
   * Where this sheet actually lives, said out loud.
   *
   * Not decoration. "local" means this sheet is a file on this machine that
   * nobody else can see and that does not follow the user to another laptop,
   * and a person deciding whether to put a quarter's numbers in it deserves to
   * know that before rather than after.
   */
  function showStore(g) {
    if (g.store === "postgres") {
      stStore.textContent = "Postgres · workspace " + String(g.workspace || "").slice(0, 8);
      stStore.title = "Saved to the database for this workspace. Everyone in it sees this sheet, " +
                      "and it follows you to another machine.";
      stStore.className = "store ok";
    } else {
      stStore.textContent = "This machine only";
      stStore.title = "No database is configured, so this sheet is a file on this machine. " +
                      "It does not sync, and nobody else can see it.";
      stStore.className = "store warn";
    }
  }

  function showCycles(cycles) {
    if (!cycles || !cycles.length) { stCycle.textContent = ""; return; }
    stCycle.textContent = (cycles.length === 1 ? "Circular reference: " : cycles.length + " circular references: ") +
                          cycles.slice(0, 2).join("  ·  ");
    stCycle.title = "Click to jump to the first cell in the loop. " +
                    "These cells show #CYCLE! instead of a value — nothing is computing forever.";
  }

  stCycle.addEventListener("click", () => {
    if (!state || !state.cycles.length) return;
    const first = state.cycles[0].split(" → ")[0];
    const p = refToRC(first);
    if (p) { cur = { c: p.c, r: p.r }; anchor = { c: p.c, r: p.r }; paintSelection(); wrap.focus(); }
  });

  async function load(id) {
    const g = await call("grid", id ? { id } : {});
    absorb(g);
    await refreshList();
  }

  async function refreshList() {
    const r = await call("list", {});
    sheets = r.sheets || [];
    side.innerHTML = "";
    for (const s of sheets) {
      const b = el("button");
      b.type = "button";
      b.appendChild(document.createTextNode(s.title));
      const meta = s.meta || {};
      b.appendChild(el("span", "sub",
        (meta.cells || 0) + " cells" + (meta.formulas ? " · " + meta.formulas + " formulas" : "")));
      b.setAttribute("aria-current", String(state && s.id === state.id));
      b.addEventListener("click", async () => {
        if (state && s.id === state.id) return;
        await commitEditor();
        const g = await call("open", { id: s.id });
        cur = { c: 0, r: 0 };
        anchor = { c: 0, r: 0 };
        shape = "";
        absorb(g);
        await refreshList();
        host.observe({ verb: "open", target: s.id, summary: 'opened "' + s.title + '"' });
      });
      side.appendChild(b);
    }
  }

  /* ---- editing ------------------------------------------------------------ */

  function startEdit(seed) {
    if (editor) return;
    const td = cellEls[cur.r] && cellEls[cur.r][cur.c];
    if (!td) return;
    const ref = refOf(cur.c, cur.r);
    const cell = state.cells[ref];
    editingRef = ref;
    td.textContent = "";
    editor = el("input", "ed");
    editor.setAttribute("aria-label", ref);
    editor.value = seed != null ? seed : (cell ? cell.raw : "");
    td.appendChild(editor);
    editor.focus();
    if (seed != null) editor.setSelectionRange(editor.value.length, editor.value.length);
    else editor.select();
    dirty = true;
    editor.addEventListener("keydown", onEditorKey);
    editor.addEventListener("input", () => { formula.value = editor.value; });
    /* Blur commits. Clicking another cell, another window, or the formula bar
       all end an edit, and losing what was typed to any of them is the kind of
       thing people never forgive an app for. */
    editor.addEventListener("blur", () => { commitEditor().catch(() => {}); });
  }

  function cancelEdit() {
    if (!editor) return;
    const ref = editingRef;
    const node = editor;
    editor = null;
    editingRef = null;
    dirty = false;
    node.remove();
    const p = refToRC(ref);
    if (p) paintCell(p.c, p.r, state.cells[ref] || null);
    paintSelection();
    wrap.focus();
  }

  async function commitEditor(move) {
    if (!editor) return;
    const ref = editingRef;
    const value = editor.value;
    const node = editor;
    editor = null;
    editingRef = null;
    node.remove();

    const before = state.cells[ref];
    if ((before ? before.raw : "") === value) {
      dirty = false;
      const p = refToRC(ref);
      if (p) paintCell(p.c, p.r, before || null);
      paintSelection();
      if (move) move();
      wrap.focus();
      return;
    }
    await write(ref, value);
    if (move) move();
    wrap.focus();
  }

  /** One cell to the host, then patch exactly what came back changed. */
  async function write(ref, value) {
    try {
      const r = await call("set", { id: state.id, ref, value });
      dirty = false;
      applyUpdates(r);
      host.observe({ verb: "write", target: ref, summary: "edited " + ref });
      const extra = (r.changed || []).length - 1;
      say(extra > 0 ? ref + " saved — " + extra + " dependent cell(s) recalculated." : ref + " saved.", "");
    } catch (e) {
      dirty = false;
      /* The host refused, so the screen must go back to what the host holds
         rather than keep showing what was typed. */
      const p = refToRC(ref);
      if (p) paintCell(p.c, p.r, state.cells[ref] || null);
    }
  }

  /** Fold a `set`/`setMany` reply into `state` without refetching the grid. */
  function applyUpdates(r) {
    if (!r) return;
    if (r.grew && (r.cols !== state.cols || r.rows !== state.rows)) {
      state.cols = r.cols;
      state.rows = r.rows;
      /* Growing changes the table's shape, so nothing can be patched — the
         cheap path is gone and a rebuild is the honest one. */
      load(state.id).catch(() => {});
      return;
    }
    if (r.updated_at) state.updated_at = r.updated_at;
    if (r.cycles) { state.cycles = r.cycles; showCycles(r.cycles); }
    if (!r.updates) { load(state.id).catch(() => {}); return; }
    for (const ref of Object.keys(r.updates)) {
      const cell = r.updates[ref];
      if (cell) state.cells[ref] = cell;
      else delete state.cells[ref];
      const p = refToRC(ref);
      if (p) paintCell(p.c, p.r, cell);
    }
    paintSelection();
  }

  /**
   * Keys inside the open editor.
   *
   * EVERY branch stops propagation, including the ones that close the editor.
   * The grid's own handler is on the wrapper this input sits inside, and
   * `commitEditor` clears `editor` synchronously — so an Enter that was not
   * stopped reached the grid a moment later with nothing left to suppress it,
   * and moved the cursor a second time. Committing a cell in B2 landed you in
   * B4. Handling a key means handling it, not handling it first.
   */
  function onEditorKey(e) {
    const k = e.key;
    if (k === "Escape") { e.preventDefault(); e.stopPropagation(); cancelEdit(); return; }
    if (k === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      commitEditor(() => move(0, e.shiftKey ? -1 : 1, false)).catch(() => {});
      return;
    }
    if (k === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      commitEditor(() => move(e.shiftKey ? -1 : 1, 0, false)).catch(() => {});
      return;
    }
    /* Every other key belongs to the input — the grid handler treats a bare
       letter as "start editing", and it would fire again for each character. */
    e.stopPropagation();
  }

  /* ---- navigation --------------------------------------------------------- */

  function move(dc, dr, extend) {
    let c = cur.c + dc;
    let r = cur.r + dr;
    /* Walking off the bottom or the right edge GROWS the sheet rather than
       stopping at it — the grid is not a fixed 8x24 any more and behaving as
       though it were is the thing this release exists to fix. */
    if (c >= state.cols || r >= state.rows) {
      if (c >= state.cols && state.cols < state.limits.cols) grow(1, 0);
      if (r >= state.rows && state.rows < state.limits.rows) grow(0, 1);
      return;
    }
    c = Math.max(0, Math.min(c, state.cols - 1));
    r = Math.max(0, Math.min(r, state.rows - 1));
    cur = { c, r };
    if (!extend) anchor = { c, r };
    paintSelection();
  }

  function moveTo(c, r, extend) {
    cur = { c: Math.max(0, Math.min(c, state.cols - 1)), r: Math.max(0, Math.min(r, state.rows - 1)) };
    if (!extend) anchor = { c: cur.c, r: cur.r };
    paintSelection();
  }

  /** Ctrl/Cmd+Arrow: to the far edge of the current block of data, like Excel. */
  function jump(dc, dr, extend) {
    let c = cur.c;
    let r = cur.r;
    const filled = (cc, rr) => !!state.cells[refOf(cc, rr)];
    const inside = (cc, rr) => cc >= 0 && rr >= 0 && cc < state.cols && rr < state.rows;
    const startFilled = filled(c, r);
    for (;;) {
      const nc = c + dc;
      const nr = r + dr;
      if (!inside(nc, nr)) break;
      if (startFilled && !filled(nc, nr)) break;
      c = nc; r = nr;
      if (!startFilled && filled(c, r)) break;
    }
    moveTo(c, r, extend);
  }

  function onGridKey(e) {
    if (!state || editor) return;
    const k = e.key;
    const mod = e.metaKey || e.ctrlKey;
    const shift = e.shiftKey;
    const pageRows = Math.max(1, Math.floor(wrap.clientHeight / 25) - 1);

    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[k]) {
      e.preventDefault();
      const [dc, dr] = arrows[k];
      if (mod) jump(dc, dr, shift);
      else move(dc, dr, shift);
      return;
    }
    if (k === "Tab") { e.preventDefault(); tabMove(shift ? -1 : 1); return; }
    if (k === "Enter") {
      e.preventDefault();
      if (mod) startEdit();
      else move(0, shift ? -1 : 1, false);
      return;
    }
    if (k === "F2") { e.preventDefault(); startEdit(); return; }
    if (k === "Escape") { e.preventDefault(); anchor = { c: cur.c, r: cur.r }; paintSelection(); return; }
    if (k === "Home") { e.preventDefault(); moveTo(0, mod ? 0 : cur.r, shift); return; }
    if (k === "End") { e.preventDefault(); jump(1, 0, shift); return; }
    if (k === "PageDown") { e.preventDefault(); move(0, pageRows, shift); return; }
    if (k === "PageUp") { e.preventDefault(); move(0, -pageRows, shift); return; }
    if (k === "Delete" || k === "Backspace") { e.preventDefault(); clearSelection(); return; }
    if (mod && (k === "a" || k === "A")) {
      /* Select all means all the DATA, not all the canvas. Selecting to AZ2000
         on a sheet with nine filled cells is technically "all" and useful to
         nobody — and it is what makes Delete terrifying instead of handy. */
      e.preventDefault();
      const u = usedBox();
      anchor = { c: u.c1, r: u.r1 };
      cur = { c: u.c2, r: u.r2 };
      paintSelection();
      return;
    }
    /* A printable character starts an edit with that character already in it,
       which is how a spreadsheet is meant to feel: you select and you type. */
    if (!mod && !e.altKey && k.length === 1) { e.preventDefault(); startEdit(k); }
  }

  /** Tab wraps to the next row, which is what makes entering a table bearable. */
  function tabMove(dir) {
    let c = cur.c + dir;
    let r = cur.r;
    if (c >= state.cols) { c = 0; r = Math.min(r + 1, state.rows - 1); }
    if (c < 0) { c = state.cols - 1; r = Math.max(0, r - 1); }
    moveTo(c, r, false);
  }

  async function clearSelection() {
    const b = selBox();
    const cells = [];
    for (let r = b.r1; r <= b.r2; r++) {
      for (let c = b.c1; c <= b.c2; c++) {
        const ref = refOf(c, r);
        if (state.cells[ref]) cells.push({ ref, value: "" });
      }
    }
    if (!cells.length) return;
    const r = await call("setMany", { id: state.id, cells });
    applyUpdates(r);
    host.observe({ verb: "write", target: refOf(b.c1, b.r1), summary: "cleared " + cells.length + " cell(s)" });
    say("Cleared " + cells.length + " cell(s).", "");
  }

  /* ---- pointer ------------------------------------------------------------ */

  wrap.addEventListener("mousedown", (e) => {
    const td = e.target.closest ? e.target.closest("td") : null;
    const th = e.target.closest ? e.target.closest("th") : null;
    if (td) {
      const c = Number(td.dataset.c);
      const r = Number(td.dataset.r);
      if (editor && editingRef === refOf(c, r)) return;
      /* Committing before moving, because mousedown fires before the editor's
         blur and the selection would otherwise jump out from under the commit. */
      if (editor) { commitEditor().catch(() => {}); }
      cur = { c, r };
      if (!e.shiftKey) anchor = { c, r };
      paintSelection();
      wrap.focus();
      e.preventDefault();
      return;
    }
    if (th && th.dataset.c !== undefined) {
      const c = Number(th.dataset.c);
      anchor = { c, r: 0 };
      cur = { c, r: state.rows - 1 };
      paintSelection();
      wrap.focus();
      e.preventDefault();
      return;
    }
    if (th && th.dataset.r !== undefined) {
      const r = Number(th.dataset.r);
      anchor = { c: 0, r };
      cur = { c: state.cols - 1, r };
      paintSelection();
      wrap.focus();
      e.preventDefault();
    }
  });

  wrap.addEventListener("dblclick", (e) => {
    const td = e.target.closest ? e.target.closest("td") : null;
    if (!td) return;
    cur = { c: Number(td.dataset.c), r: Number(td.dataset.r) };
    anchor = { c: cur.c, r: cur.r };
    paintSelection();
    startEdit();
  });

  /* Drag to extend the selection. Only while a button is held, so a stray
     mousemove over the grid does nothing. */
  wrap.addEventListener("mousemove", (e) => {
    if (!e.buttons || editor) return;
    const td = e.target.closest ? e.target.closest("td") : null;
    if (!td) return;
    const c = Number(td.dataset.c);
    const r = Number(td.dataset.r);
    if (c === cur.c && r === cur.r) return;
    cur = { c, r };
    paintSelection();
  });

  wrap.addEventListener("keydown", onGridKey);

  /* ---- clipboard ----------------------------------------------------------
     Tab-separated, because that is what every spreadsheet puts on the
     clipboard — copying out of this grid and pasting into Excel, or the other
     way, is the same format in both directions. */

  wrap.addEventListener("copy", (e) => {
    if (!state || editor) return;
    const b = selBox();
    const lines = [];
    for (let r = b.r1; r <= b.r2; r++) {
      const row = [];
      for (let c = b.c1; c <= b.c2; c++) {
        const cell = state.cells[refOf(c, r)];
        row.push(cell ? (cell.err || cell.text || "") : "");
      }
      lines.push(row.join("\t"));
    }
    e.clipboardData.setData("text/plain", lines.join("\n"));
    e.preventDefault();
    say("Copied " + ((b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1)) + " cell(s).", "");
  });

  wrap.addEventListener("paste", async (e) => {
    if (!state || editor) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    const lines = text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
    const cells = [];
    for (let r = 0; r < lines.length; r++) {
      const parts = lines[r].split("\t");
      for (let c = 0; c < parts.length; c++) {
        cells.push({ ref: refOf(cur.c + c, cur.r + r), value: parts[c] });
      }
    }
    if (!cells.length) return;
    const res = await call("setMany", { id: state.id, cells });
    applyUpdates(res);
    host.observe({ verb: "write", target: refOf(cur.c, cur.r), summary: "pasted " + cells.length + " cell(s)" });
    say("Pasted " + cells.length + " cell(s).", "");
  });

  /* ---- formula bar -------------------------------------------------------- */

  formula.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      formula.value = (state.cells[refOf(cur.c, cur.r)] || {}).raw || "";
      wrap.focus();
      return;
    }
    if (e.key !== "Enter") return;
    e.preventDefault();
    const ref = refOf(cur.c, cur.r);
    write(ref, formula.value).then(() => {
      move(0, 1, false);
      wrap.focus();
    });
  });

  /* ---- toolbar ------------------------------------------------------------ */

  bSide.addEventListener("click", () => {
    side.classList.toggle("off");
    bSide.setAttribute("aria-expanded", String(!side.classList.contains("off")));
  });

  bNew.addEventListener("click", () => {
    const dlg = makeDialog("New sheet",
      "The example is a small costed table with real formulas in it, so there is something to " +
      "take apart. It also carries formats — the columns it prices are currency — which is why " +
      "pasting your own data over it is not the same as starting empty.");
    const name = el("input");
    name.value = "Untitled sheet";
    const kind = el("select");
    for (const [v, l] of [["blank", "An empty grid"], ["example", "A worked example with formulas"]]) {
      const o = el("option", null, l);
      o.value = v;
      kind.appendChild(o);
    }
    dlg.row("Name", name);
    dlg.row("Start with", kind);
    dlg.act("Create", async () => {
      const made = await call("create", {
        title: name.value || "Untitled sheet",
        blank: kind.value === "blank",
      });
      host.observe({ verb: "create", target: made.id, summary: 'created "' + made.title + '"' });
      cur = { c: 0, r: 0 };
      anchor = { c: 0, r: 0 };
      shape = "";
      dlg.close();
      await load(made.id);
    });
    dlg.open();
  });

  bRename.addEventListener("click", () => {
    if (!state) return;
    const dlg = makeDialog("Rename " + state.title, null);
    const name = el("input");
    name.value = state.title;
    dlg.row("Name", name);
    dlg.act("Rename", async () => {
      if (!name.value.trim()) { dlg.close(); return; }
      await call("rename", { id: state.id, title: name.value });
      state.title = name.value;
      sheetName.textContent = name.value;
      dlg.close();
      await refreshList();
    });
    dlg.open();
  });

  bDelete.addEventListener("click", async () => {
    if (!state) return;
    const ok = host.confirm
      ? await host.confirm({
          title: "Delete " + state.title + "?",
          body: "It goes to the trash rather than being destroyed, but this window will open a different sheet.",
          confirm: "Delete it",
        })
      : confirm("Delete " + state.title + "?");
    if (!ok) return;
    await call("delete", { id: state.id });
    host.observe({ verb: "delete", target: state.id, summary: 'deleted "' + state.title + '"' });
    shape = "";
    cur = { c: 0, r: 0 };
    anchor = { c: 0, r: 0 };
    await load();
  });

  fmtSel.addEventListener("change", async () => {
    if (!state) return;
    const b = selBox();
    /* A selection covering every row of its columns is a COLUMN format, which
       is what somebody who clicked the header meant. Anything else applies to
       exactly the cells they picked. */
    const wholeColumns = b.r1 === 0 && b.r2 === state.rows - 1;
    const fmt = fmtSel.value;
    if (wholeColumns) {
      for (let c = b.c1; c <= b.c2; c++) await call("format", { id: state.id, col: colName(c), format: fmt });
    } else {
      await call("format", {
        id: state.id, format: fmt,
        range: refOf(b.c1, b.r1) + ":" + refOf(b.c2, b.r2),
      });
    }
    host.observe({ verb: "write", target: refOf(b.c1, b.r1), summary: "formatted as " + fmt });
    await load(state.id);
    say("Format applied: " + fmt, "");
  });

  /**
   * Sort, with the band taken from the selection.
   *
   * Two shapes of selection mean "the table under my header" rather than
   * literally these rows: a single cell, and a whole column picked by clicking
   * its header. Both start at row 2 and stop at the last row with anything in
   * it — sorting a header into the middle of its own data is the classic
   * spreadsheet injury, and sorting 1,900 empty rows is pointless. What
   * actually happened is said out loud in the status bar, because a rule the
   * app applies silently is a rule the user cannot learn.
   */
  async function doSort(dir) {
    if (!state) return;
    const b = selBox();
    const used = usedBox();
    const wholeColumn = b.r1 === 0 && b.r2 === state.rows - 1;
    let top;
    let bottom;
    let note = "";
    if (b.r1 === b.r2 || wholeColumn) {
      top = 2;
      bottom = used.r2 + 1;
      note = " Row 1 kept as a header.";
    } else {
      top = b.r1 + 1;
      bottom = Math.min(b.r2, used.r2) + 1;
    }
    if (bottom <= top) { say("There is nothing to sort — select the rows you mean.", "warn"); return; }

    const r = await call("sort", { id: state.id, col: colName(cur.c), top, bottom, dir });
    if (!r.ok) { say(r.message, "warn"); return; }
    host.observe({ verb: "write", target: colName(cur.c),
                   summary: "sorted rows " + top + "-" + bottom + " by " + colName(cur.c) });
    await load(state.id);
    say("Sorted rows " + r.top + "–" + r.bottom + " by column " + r.col + " " +
        (dir === "desc" ? "↓" : "↑") + "." + note +
        (r.rewritten ? " " + r.rewritten + " formula(s) moved with their rows." : ""), "");
  }
  bSortA.addEventListener("click", () => doSort("asc"));
  bSortD.addEventListener("click", () => doSort("desc"));

  /** The smallest box containing every filled cell — the sheet's used range. */
  function usedBox() {
    let c1 = Infinity;
    let r1 = Infinity;
    let c2 = 0;
    let r2 = 0;
    for (const ref of Object.keys(state.cells)) {
      const p = refToRC(ref);
      if (!p) continue;
      if (p.c < c1) c1 = p.c;
      if (p.r < r1) r1 = p.r;
      if (p.c > c2) c2 = p.c;
      if (p.r > r2) r2 = p.r;
    }
    if (c1 === Infinity) return { c1: 0, r1: 0, c2: 0, r2: 0 };
    return { c1, r1, c2, r2 };
  }

  async function grow(dc, dr) {
    const cols = Math.min(state.cols + dc, state.limits.cols);
    const rows = Math.min(state.rows + dr, state.limits.rows);
    if (cols === state.cols && rows === state.rows) {
      say("This sheet is at its limit of " + state.limits.cols + " columns by " +
          state.limits.rows + " rows.", "warn");
      return;
    }
    const r = await call("resize", { id: state.id, cols, rows });
    if (!r.ok) { say(r.message, "warn"); return; }
    shape = "";
    await load(state.id);
    say("Now " + r.cols + " columns by " + r.rows + " rows.", "");
  }
  bRows.addEventListener("click", () => grow(0, 25));
  bCols.addEventListener("click", () => grow(4, 0));

  bRecalc.addEventListener("click", async () => {
    const r = await call("recalc", { id: state.id });
    await load(state.id);
    say(r.cycles.length ? "Recalculated. " + r.cycles.length + " circular reference(s)." : "Recalculated.", "");
  });

  /* ---- CSV ---------------------------------------------------------------- */

  bExport.addEventListener("click", () => openExport());

  function openExport() {
    const dlg = makeDialog("Export CSV",
      "Values writes what the sheet displays, formatting and all. Formulas writes what was " +
      "typed, so re-importing it brings the formulas back rather than a snapshot of their answers.");
    const mode = el("select");
    for (const [v, l] of [["values", "Values, as displayed"], ["formulas", "Formulas, as typed"]]) {
      const o = el("option", null, l);
      o.value = v;
      mode.appendChild(o);
    }
    dlg.row("Write", mode);
    dlg.act("Export", async () => {
      const r = await call("csvExport", { id: state.id, mode: mode.value });
      if (!r.csv) { say("There is nothing in this sheet to export.", "warn"); dlg.close(); return; }
      const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = r.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      /* Revoked on a timer rather than immediately: revoking in the same tick
         cancels the download in Safari before it has read the blob. */
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      host.observe({ verb: "read", target: state.id, summary: "exported " + r.rows + " rows as CSV" });
      say("Exported " + r.rows + " rows × " + r.cols + " columns.", "");
      dlg.close();
    });
    dlg.open();
  }

  bImport.addEventListener("click", () => file.click());

  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    file.value = "";
    if (!f) return;
    const text = await f.text();
    const dlg = makeDialog("Import " + f.name,
      "The grid grows to fit the file. Nothing outside the imported block is touched unless you " +
      "replace the contents.");
    const at = el("input");
    at.value = refOf(cur.c, cur.r);
    const mode = el("select");
    for (const [v, l] of [["overlay", "Keep what is already there"], ["replace", "Replace the whole sheet"]]) {
      const o = el("option", null, l);
      o.value = v;
      mode.appendChild(o);
    }
    /* A field beginning with "=" is either a formula somebody exported from
       here or a stray equals sign in someone else's data, and guessing wrong in
       the second direction is how a CSV executes something. Text is the safe
       default; a file this app wrote as formulas says so in its own name, and
       that is evidence enough to flip the default rather than the value. */
    const asFormula = el("select");
    for (const [v, l] of [["text", "Keep as text"], ["formula", "Evaluate as formulas"]]) {
      const o = el("option", null, l);
      o.value = v;
      asFormula.appendChild(o);
    }
    asFormula.value = /-formulas\.csv$/i.test(f.name) ? "formula" : "text";
    dlg.row("Start at", at);
    dlg.row("Existing cells", mode);
    dlg.row("Fields starting with =", asFormula);
    dlg.act("Import", async () => {
      try {
        const r = await call("csvImport", {
          id: state.id, text, at: at.value, mode: mode.value,
          formulas: asFormula.value === "formula",
        });
        host.observe({ verb: "write", target: state.id,
                       summary: "imported " + r.written + " cells from " + f.name });
        shape = "";
        await load(state.id);
        say("Imported " + r.written + " cells — " + r.rows + " rows × " + r.cols +
            " columns, separated by " + (r.delimiter === "\t" ? "tabs" : '"' + r.delimiter + '"') + ".", "");
      } finally {
        dlg.close();
      }
    });
    dlg.open();
  });

  /**
   * A dialog inside the mount root, never on document.body.
   *
   * That is the trap this app is careful about: a node appended to body CARRIES
   * `data-mv-app` rather than descending from one, so `[data-mv-app="sheets"]
   * .sh-dlg` would never match it and it would render unstyled over the whole
   * desktop. Keeping it inside the root sidesteps the question entirely, and
   * the window is the right place for a window's dialog anyway.
   */
  function makeDialog(title, hint) {
    const back = el("div", "sh-dlg");
    const card = el("div", "card");
    card.appendChild(el("h4", null, title));
    if (hint) card.appendChild(el("p", "sh-hint", hint));
    const acts = el("div", "acts");
    const api = {
      row(label, control) {
        const row = el("div", "row");
        const l = el("label", null, label);
        const id = "shd-" + Math.random().toString(36).slice(2, 8);
        control.id = id;
        l.setAttribute("for", id);
        row.appendChild(l);
        row.appendChild(control);
        card.appendChild(row);
        return control;
      },
      act(label, fn) {
        const b = el("button", null, label);
        b.addEventListener("click", async () => {
          b.disabled = true;
          try { await fn(); } catch (e) { say(e.message, "bad"); api.close(); }
        });
        acts.appendChild(b);
      },
      open() {
        const cancel = el("button", null, "Cancel");
        cancel.addEventListener("click", api.close);
        acts.insertBefore(cancel, acts.firstChild);
        card.appendChild(acts);
        back.appendChild(card);
        root.appendChild(back);
        const first = card.querySelector("input,select");
        if (first) first.focus();
        back.addEventListener("keydown", (e) => { if (e.key === "Escape") api.close(); });
      },
      close() { back.remove(); wrap.focus(); },
    };
    return api;
  }

  /* ---- keeping up with the agent -----------------------------------------
     The store is on the host, so a model writing cells must appear here without
     a reload. `peek` is a few dozen bytes and answers "has anything changed";
     the whole grid comes back only when the answer is yes. Polling `grid`
     unconditionally would send the sheet every two seconds forever, which at
     this app's new sizes is real bandwidth for almost always no news. */

  const timer = setInterval(async () => {
    if (stopped) return;
    if (!document.body.contains(root)) { clearInterval(timer); return; }
    if (!state || dirty || editor || busy) return;
    if (document.activeElement === formula) return;
    try {
      const p = await host.invoke("peek", { id: state.id });
      if (p.updated_at === state.updated_at) return;
      const g = await host.invoke("grid", { id: state.id });
      if (dirty || editor) return;
      absorb(g);
      await refreshList();
      say("Updated — the sheet changed elsewhere.", "");
    } catch (e) {
      /* A poll that fails is not worth a red status line; the next one will
         either work or the user will hit something that reports properly. */
    }
  }, 2000);

  /* A file handed over by the Console's Files app arrives as launch params. A
     .csv opened on the desktop should land in the spreadsheet, not in a text
     editor — that is the whole argument for this being an app rather than a
     built-in panel. */
  async function boot() {
    const params = (win && win.params) || {};
    await load(params.sheetId || undefined);
    if (params.content && /\.(csv|tsv)$/i.test(String(params.fileName || ""))) {
      const made = await call("create", { title: String(params.fileName), blank: true });
      await call("csvImport", { id: made.id, text: String(params.content), at: "A1", mode: "replace" });
      shape = "";
      await load(made.id);
      say("Imported " + params.fileName + ".", "");
    }
    wrap.focus();
  }

  boot().catch((e) => {
    wrap.innerHTML = "";
    const p = el("p", null, "Sheets could not load: " + e.message);
    p.style.padding = "20px";
    wrap.appendChild(p);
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
  function updateSpeakingUI() { document.querySelectorAll(".sh-ai-speak.speaking").forEach((b) => b.classList.remove("speaking")); }
  function aiScroll() { aiMsgs.scrollTop = aiMsgs.scrollHeight; }

  function aiAddMsg(role, text) {
    const n = el("div", "sh-ai-msg " + role);
    n.textContent = text;
    if (role === "ai") {
      const speakBtn = document.createElement("button");
      speakBtn.className = "sh-ai-speak";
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
    const n = el("div", "sh-ai-msg tool");
    const icon = el("span", "sh-ai-tool-icon", "\u2699");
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
    aiSend.disabled = true;
    aiThinkingText.textContent = "Thinking\u2026";

    try {
      await aiEnsureSession();
      let context = "\n\n[Current sheet: \"" + (state ? state.title : "none") + "\" (id: " + (state ? state.id : "none") + ")]\n";
      if (state) {
        context += "Dimensions: " + state.cols + " cols x " + state.rows + " rows\n";
        context += "Used cells: " + Object.keys(state.cells || {}).length + "\n";
      }

      const systemPrompt = "You are the Sheets AI assistant inside the MagnaVERSE Sheets app. " +
        "You can read and write spreadsheet cells, create formulas, and manage sheets. " +
        "Available tools: sheets_read (read cells), sheets_set (write cells with values or formulas), " +
        "sheets_find (search cells), sheets_list (list sheets). " +
        "Formulas start with = and support: SUM, AVG, MIN, MAX, COUNT, IF, and arithmetic (+,-,*,/,^,%). " +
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
        const speakBtn = aiStreamEl.querySelector(".sh-ai-speak");
        if (speakBtn) speakBtn.classList.add("speaking");
      }
    } catch (e) {
      aiAddMsg("ai", "Error: " + e.message);
    } finally {
      aiRunning = false;
      aiSend.disabled = false;
      aiThinkingText.textContent = "";
      aiStreamEl = null;
      aiStreamText = "";
    }
  }

  async function routeSheetToolCall(name, args) {
    if (name === "sheets_set" && args.cells) {
      for (const c of args.cells) {
        await host.invoke("set", { id: state && state.id, ref: c.ref, value: c.value });
      }
    } else if (name === "sheets_read") {
      return host.invoke("used", { id: state && state.id });
    } else if (name === "sheets_find") {
      return host.invoke("find", { id: state && state.id, q: args.q });
    }
  }

  aiFab.addEventListener("click", () => {
    aiPanel.hidden = !aiPanel.hidden;
    if (!aiPanel.hidden) aiIn.focus();
  });
  aiClose.addEventListener("click", () => { aiPanel.hidden = true; aiStopSpeaking(); });
  aiSend.addEventListener("click", doAiSend);
  aiIn.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); doAiSend(); }
  });
  aiVoiceToggle.addEventListener("click", () => {
    aiAutoSpeak = !aiAutoSpeak;
    aiVoiceToggle.classList.toggle("active", aiAutoSpeak);
    aiVoiceToggle.title = aiAutoSpeak ? "Auto-speak: ON" : "Auto-speak: OFF";
  });

  /* Returned to the OS and called when the window closes. The interval also
     self-checks, but an explicit teardown is the contract — and an in-flight
     edit is committed rather than dropped on the floor. */
  return function unmount() {
    stopped = true;
    clearInterval(timer);
    if (editor) commitEditor().catch(() => {});
  };
}
