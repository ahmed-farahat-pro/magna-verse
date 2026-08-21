/* Code — the browser half of @magna/app-code.
 *
 * A real folder on disk, a real editor over it, and the harness's `standard`
 * coding agent pointed at the same folder. Nothing here is simulated: the tree
 * comes from the filesystem, Save writes bytes, and the chat pane drives an
 * agent session whose cwd IS the open project.
 *
 * Monaco is borrowed from the Console's loader (`window.monacoReady`) rather
 * than bootstrapped again. Two Monaco instances on one page means two AMD
 * registries and two copies of every language contribution, and the second one
 * to load wins in ways that are hard to see. When the loader is absent — this
 * app running outside the Console, or vendor/monaco not present — the editor
 * falls back to a textarea that still reads and writes the same files.
 */

export const manifest = { id: "code", name: "Code" };

/* Tools whose call means "a file is about to change". Kept in step with
   WRITING_TOOLS in lib/index.js — that list decides what to STOP, this one
   decides what to SHOW, and they should not drift. */
const WRITING_TOOLS = ["write", "edit", "str_replace_editor", "notebook_edit"];

const EXT_LANG = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript",
  ts: "typescript", tsx: "typescript", json: "json", html: "html", htm: "html",
  css: "css", scss: "scss", md: "markdown", py: "python", rb: "ruby", go: "go",
  rs: "rust", java: "java", c: "c", h: "c", cpp: "cpp", hpp: "cpp", cs: "csharp",
  sh: "shell", bash: "shell", zsh: "shell", yml: "yaml", yaml: "yaml",
  sql: "sql", php: "php", swift: "swift", kt: "kotlin", xml: "xml", toml: "ini",
};
const langOf = (p) => EXT_LANG[String(p).split(".").pop().toLowerCase()] || "plaintext";

export function mount(host, root, win) {
  root.innerHTML = "";

  const style = document.createElement("style");
  /* Every selector scoped under the attribute the OS stamps. An unscoped
     `.tree` would land in the Console's global sheet and win or lose by load
     order. Every colour carries a literal fallback, because the theme
     variables live in the theme stylesheets and are undefined before one
     applies. */
  style.textContent = `
[data-mv-app="code"]{display:flex;flex-direction:column;height:100%;font-size:13px;min-height:0}
[data-mv-app="code"] .cd-bar{display:flex;align-items:center;gap:6px;padding:7px 10px;flex:none;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));flex-wrap:wrap}
[data-mv-app="code"] button{min-height:28px;padding:0 10px;font:inherit;font-size:12px;border-radius:7px;
  cursor:pointer;border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #c6cad2)}
[data-mv-app="code"] button:hover:not(:disabled){color:var(--tx, #fff);background:var(--glass-3, rgba(255,255,255,.10))}
[data-mv-app="code"] button:disabled{opacity:.4;cursor:default}
[data-mv-app="code"] button.primary{background:var(--accent, #3b82f6);border-color:transparent;color:#fff}
[data-mv-app="code"] button.danger:hover{border-color:var(--fail, #f26d6d);color:var(--fail, #f26d6d)}
[data-mv-app="code"] input,[data-mv-app="code"] select{font:inherit;font-size:12px;padding:5px 8px;
  border-radius:7px;background:var(--glass-1, rgba(255,255,255,.04));color:var(--tx, #fff);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="code"] input:focus,[data-mv-app="code"] select:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="code"] .cd-path{flex:1;min-width:150px;font-family:var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace)}
[data-mv-app="code"] .cd-sp{flex:1}
[data-mv-app="code"] .cd-dirty{color:var(--warn, #e8b339);font-size:11px}

[data-mv-app="code"] .cd-body{flex:1;display:flex;min-height:0}
/* Width and the divider moved to .cd-left, which now owns the column — the
   tree is one of two things that can be in it. */
[data-mv-app="code"] .cd-row{display:flex;align-items:center;gap:5px;width:100%;text-align:left;
  border:0;background:transparent;color:var(--tx-2, #c6cad2);padding:3px 6px;border-radius:6px;
  font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:12px;min-height:22px;cursor:pointer}
[data-mv-app="code"] .cd-row:hover{background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="code"] .cd-row[aria-current="true"]{background:var(--glass-3, rgba(255,255,255,.09));color:var(--tx, #fff)}
[data-mv-app="code"] .cd-tw{color:var(--tx-4, #6d7480);width:11px;flex:none;font-size:9px}
[data-mv-app="code"] .cd-nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="code"] .cd-kids{padding-left:11px}

[data-mv-app="code"] .cd-mid{flex:1;display:flex;flex-direction:column;min-width:0;min-height:0;
  position:relative}
/* The one positioned parent everything in the editor area is measured against.
   The preview used to be a child of .cd-mid with inset:0, which covered the
   file tab strip the moment there was one — so the strip sits OUTSIDE this. */
[data-mv-app="code"] .cd-stage{flex:1;min-height:0;position:relative}
[data-mv-app="code"] .cd-ed{position:absolute;inset:0}
[data-mv-app="code"] .cd-ta{position:absolute;inset:0;width:100%;height:100%;border:0;resize:none;
  padding:10px 12px;background:transparent;color:var(--tx-2, #c6cad2);
  font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:12.5px;line-height:1.6;tab-size:2}
[data-mv-app="code"] .cd-ta:focus{outline:0}
[data-mv-app="code"] .cd-blank{display:flex;align-items:center;justify-content:center;height:100%;
  color:var(--tx-4, #6d7480);padding:20px;text-align:center;line-height:1.6}

[data-mv-app="code"] .cd-side{width:380px;flex:none;display:flex;flex-direction:column;min-height:0;
  position:relative;border-left:1px solid var(--glass-line, rgba(255,255,255,.11))}
/* Draggable edge. 330px was fixed, and the composer is no longer one line —
   a tray of chips and a sentence of meter need room, and how much depends on
   whether you are reading code or talking to the agent. */
[data-mv-app="code"] .cd-grip{flex:none;width:5px;cursor:col-resize;background:transparent;
  margin:0 -2px;z-index:2}
[data-mv-app="code"] .cd-grip:hover,[data-mv-app="code"] .cd-grip.on{background:var(--accent, #3b82f6)}

/* ---- the terminal drawer, under the editor ------------------------------
   A real PTY, not the one-shot run command. It lives under the editor
   because that is where build output belongs — you read it while looking at
   the file it is complaining about. */
[data-mv-app="code"] .cd-term{flex:none;display:none;flex-direction:column;min-height:0;
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11))}
/* A fixed height rather than a share of the column: the editor should keep the
   size it had, and a drawer that grows as output arrives moves the code under
   the cursor while you are reading it. */
[data-mv-app="code"] .cd-term.on{display:flex;height:240px}
[data-mv-app="code"] .cd-tt{display:flex;align-items:center;gap:4px;flex:none;padding:4px 6px;
  background:var(--glass-1, rgba(255,255,255,.03))}
[data-mv-app="code"] .cd-tt .t{padding:3px 9px;border-radius:6px;border:0;background:transparent;
  color:var(--tx-3, #9aa1ad);font-size:11.5px;min-height:22px;
  font-family:var(--mono, ui-monospace, Menlo, monospace)}
[data-mv-app="code"] .cd-tt .t[aria-selected="true"]{background:var(--glass-2, rgba(255,255,255,.07));
  color:var(--tx, #fff)}
[data-mv-app="code"] .cd-tt .sp{flex:1}
[data-mv-app="code"] .cd-out{flex:1;overflow-y:auto;margin:0;padding:8px 11px;white-space:pre-wrap;
  word-break:break-word;font-family:var(--mono, ui-monospace, Menlo, monospace);
  font-size:11.5px;line-height:1.5;color:var(--tx-2, #c6cad2)}
[data-mv-app="code"] .cd-out .g{color:var(--tx-4, #6d7480)}
[data-mv-app="code"] .cd-tin{flex:none;display:flex;align-items:center;gap:7px;padding:5px 10px 7px;
  border-top:1px solid var(--glass-line, rgba(255,255,255,.08))}
[data-mv-app="code"] .cd-tin span{color:var(--ok, #4ade80);font-family:var(--mono, ui-monospace, monospace);
  font-size:12px;flex:none}
[data-mv-app="code"] .cd-tin input{flex:1;border:0;background:transparent;color:var(--tx, #fff);
  font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:12px;padding:3px 0}
[data-mv-app="code"] .cd-tin input:focus{outline:0}

/* ---- the device rail -----------------------------------------------------
   Always visible, because on mobile work the question is always "what does it
   look like now". Collapses to a strip when the window is too narrow to hold
   it and the editor at once. */
[data-mv-app="code"] .cd-rail{width:230px;flex:none;display:flex;flex-direction:column;min-height:0;
  border-left:1px solid var(--glass-line, rgba(255,255,255,.11));
  background:var(--glass-1, rgba(255,255,255,.02))}
[data-mv-app="code"] .cd-rail.off{display:none}
[data-mv-app="code"] .cd-rh{flex:none;display:flex;align-items:center;gap:6px;padding:7px 9px;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-rh b{font-size:11px;letter-spacing:.05em;text-transform:uppercase;
  color:var(--tx-3, #9aa1ad);font-weight:600;flex:1}
[data-mv-app="code"] .cd-rh button{min-height:22px;padding:2px 7px;font-size:11px}
[data-mv-app="code"] .cd-rbody{flex:1;overflow-y:auto;padding:9px;display:flex;
  flex-direction:column;gap:11px;min-height:0}

/* One device. The screen is a canvas so a click can be mapped back to a
   device coordinate without guessing at layout. */
[data-mv-app="code"] .cd-dev{display:flex;flex-direction:column;gap:5px}
[data-mv-app="code"] .cd-dl{display:flex;align-items:center;gap:5px;font-size:10.5px;
  color:var(--tx-3, #9aa1ad)}
[data-mv-app="code"] .cd-dl .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  color:var(--tx-2, #c6cad2)}
[data-mv-app="code"] .cd-dl .dot{width:6px;height:6px;border-radius:50%;flex:none;
  background:var(--tx-4, #6d7480)}
[data-mv-app="code"] .cd-dl .dot.live{background:var(--ok, #4ade80)}
[data-mv-app="code"] .cd-dl button{min-height:19px;padding:1px 6px;font-size:10px;border-radius:5px}
[data-mv-app="code"] .cd-screen{width:100%;border-radius:9px;display:block;background:#000;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));aspect-ratio:1/2;object-fit:contain}
[data-mv-app="code"] .cd-screen.tappable{cursor:crosshair}
[data-mv-app="code"] .cd-screen.view{cursor:not-allowed}
[data-mv-app="code"] .cd-fps{font-size:9.5px;color:var(--tx-4, #6d7480);display:flex;gap:5px;
  font-variant-numeric:tabular-nums}
[data-mv-app="code"] .cd-fps .warn{color:var(--warn, #e8b339)}
[data-mv-app="code"] .cd-empty{font-size:11px;line-height:1.5;color:var(--tx-4, #6d7480);padding:4px 2px}
[data-mv-app="code"] .cd-src{display:flex;gap:4px;padding:7px 9px;flex:none;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-src button{flex:1;min-height:24px;font-size:10.5px;padding:2px 4px}
[data-mv-app="code"] .cd-src button[aria-pressed="true"]{background:var(--accent, #3b82f6);
  border-color:var(--accent, #3b82f6);color:#fff}
[data-mv-app="code"] .cd-src button:disabled{opacity:.45}
[data-mv-app="code"] .cd-tabs{display:flex;flex:none;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-tabs button{flex:1;border:0;border-radius:0;background:transparent;min-height:32px;
  border-bottom:2px solid transparent;color:var(--tx-3, #9aa1ad)}
[data-mv-app="code"] .cd-tabs button[aria-selected="true"]{color:var(--tx, #fff);border-bottom-color:var(--accent, #3b82f6)}
[data-mv-app="code"] .cd-pane{flex:1;overflow-y:auto;padding:10px;display:none;min-height:0}
[data-mv-app="code"] .cd-pane.on{display:block}
/* ---- the composer -------------------------------------------------------
   A column now, not a row: the tray of attachments sits above the input and
   the meter below it, so what the agent is about to be shown is visible
   without opening anything. The row of controls is its own flex line. */
[data-mv-app="code"] .cd-ask{flex:none;display:flex;flex-direction:column;gap:6px;padding:8px;
  position:relative;border-top:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-askrow{display:flex;gap:6px;align-items:flex-end}
[data-mv-app="code"] .cd-ask textarea{flex:1;font:inherit;font-size:12.5px;resize:none;min-height:34px;
  max-height:160px;padding:7px 9px;border-radius:8px;background:var(--glass-1, rgba(255,255,255,.04));
  color:var(--tx, #fff);border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="code"] .cd-ask textarea:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="code"] .cd-clip{flex:none;width:30px;min-height:30px;padding:0;font-size:15px;line-height:1}

/* The tray. Hidden when empty so the composer does not grow a permanent
   empty shelf, which is what a "0 attachments" row amounts to. */
[data-mv-app="code"] .cd-tray{display:flex;flex-wrap:wrap;gap:5px}
[data-mv-app="code"] .cd-tray:empty{display:none}
[data-mv-app="code"] .cd-chip{display:inline-flex;align-items:center;gap:6px;max-width:100%;
  padding:3px 4px 3px 7px;border-radius:7px;font-size:11px;line-height:1.5;
  background:var(--glass-2, rgba(255,255,255,.06));
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));color:var(--tx-2, #c6cad2)}
[data-mv-app="code"] .cd-chip .k{flex:none;opacity:.75;font-size:10px}
[data-mv-app="code"] .cd-chip .n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:190px;
  font-family:var(--mono, ui-monospace, Menlo, monospace)}
[data-mv-app="code"] .cd-chip .s{flex:none;opacity:.6;font-variant-numeric:tabular-nums}
[data-mv-app="code"] .cd-chip button{flex:none;width:17px;height:17px;min-height:0;padding:0;border:0;
  border-radius:5px;background:transparent;color:inherit;opacity:.6;font-size:12px;line-height:1}
[data-mv-app="code"] .cd-chip button:hover{opacity:1;background:var(--glass-2, rgba(255,255,255,.06))}
[data-mv-app="code"] .cd-chip.img{border-color:var(--accent, #3b82f6)}
[data-mv-app="code"] .cd-chip img{width:20px;height:20px;object-fit:cover;border-radius:4px;flex:none}
/* An attachment the model provably cannot read. Marked on the chip rather than
   only in the meter, so it is obvious WHICH one is the problem. */
[data-mv-app="code"] .cd-chip.blocked{border-color:var(--fail, #f26d6d);color:var(--fail, #f26d6d)}

/* A sentence, not a row of cells. This was display:flex with a gap, which
   turned each span into a flex item and broke one line of prose into four
   ragged columns as soon as it had anything to say. */
[data-mv-app="code"] .cd-meter{display:block;font-size:10.5px;line-height:1.5;
  color:var(--tx-4, #6d7480);min-height:14px}
[data-mv-app="code"] .cd-meter span{display:inline}
[data-mv-app="code"] .cd-meter b{font-weight:600;color:var(--tx-3, #9aa1ad);font-variant-numeric:tabular-nums}
[data-mv-app="code"] .cd-meter .warn{color:var(--warn, #e8b339)}
[data-mv-app="code"] .cd-meter .bad{color:var(--fail, #f26d6d)}

/* Drop target. The whole side panel accepts a drag, because aiming at a 30px
   button with a file under the cursor is a needless test of dexterity. */
[data-mv-app="code"] .cd-side.drop{outline:2px dashed var(--accent, #3b82f6);outline-offset:-4px}
[data-mv-app="code"] .cd-drop{position:absolute;inset:0;display:none;align-items:center;justify-content:center;
  background:var(--glass-2, rgba(255,255,255,.06));font-size:12px;color:var(--tx-2, #c6cad2);
  border-radius:8px;pointer-events:none;z-index:3}
[data-mv-app="code"] .cd-side.drop .cd-drop{display:flex}

/* @-mention. Anchored to the composer and above it, because the composer is
   already at the bottom of the panel. */
[data-mv-app="code"] .cd-ment{position:absolute;left:8px;right:8px;bottom:100%;margin-bottom:4px;z-index:6;
  max-height:210px;overflow-y:auto;border-radius:9px;
  background:var(--bg-2, #16181d);border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  box-shadow:0 10px 30px rgba(0,0,0,.45)}
[data-mv-app="code"] .cd-ment[hidden]{display:none}
[data-mv-app="code"] .cd-ment .r{display:flex;align-items:center;gap:7px;width:100%;border:0;border-radius:0;
  background:transparent;padding:6px 9px;font-size:11.5px;text-align:left;color:var(--tx-2, #c6cad2);
  font-family:var(--mono, ui-monospace, Menlo, monospace)}
[data-mv-app="code"] .cd-ment .r .k{opacity:.6;font-size:10px;font-family:var(--ui, inherit)}
[data-mv-app="code"] .cd-ment .r[aria-selected="true"]{background:var(--accent, #3b82f6);color:#fff}
[data-mv-app="code"] .cd-ment .hint{padding:6px 9px;font-size:10.5px;color:var(--tx-4, #6d7480);
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-msg{margin-bottom:12px;padding:9px 11px;border-radius:9px;line-height:1.6;
  font-size:12.5px;white-space:pre-wrap;word-break:break-word}
[data-mv-app="code"] .cd-msg.me{background:var(--accent, #3b82f6);color:#fff;margin-left:24px}
[data-mv-app="code"] .cd-msg.ai{background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #c6cad2)}
[data-mv-app="code"] .cd-msg .mv-err{color:var(--fail, #f26d6d);margin-top:6px;font-size:12px}
[data-mv-app="code"] .think{color:var(--tx-4, #6d7480);font-size:12px}
[data-mv-app="code"] .cd-tool{font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:11.5px;
  color:var(--tx-3, #9aa1ad);padding:5px 9px;margin-bottom:6px;border-radius:7px;
  background:var(--glass-1, rgba(255,255,255,.04));border-left:2px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="code"] .cd-tool.gate{border-left-color:var(--warn, #e8b339);color:var(--tx-2, #c6cad2)}

[data-mv-app="code"] .cd-diff{margin-bottom:10px;border-radius:9px;overflow:hidden;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="code"] .cd-dh{display:flex;align-items:center;gap:6px;padding:7px 9px;font-size:11.5px;
  background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #c6cad2);
  font-family:var(--mono, ui-monospace, Menlo, monospace)}
[data-mv-app="code"] .cd-dh .cd-sp{flex:1}
[data-mv-app="code"] .cd-dbox{height:230px}
[data-mv-app="code"] .cd-dtext{max-height:230px;overflow:auto;margin:0;padding:8px 10px;font-size:11.5px;
  line-height:1.55;font-family:var(--mono, ui-monospace, Menlo, monospace);white-space:pre-wrap;
  color:var(--tx-2, #c6cad2)}
[data-mv-app="code"] .cd-add{color:var(--ok, #4ec38a)}
[data-mv-app="code"] .cd-del{color:var(--fail, #f26d6d)}
[data-mv-app="code"] .cd-empty{color:var(--tx-4, #6d7480);padding:14px 4px;line-height:1.6;font-size:12.5px}

/* A pending decision. The tab label counts them, because the panel it lives in
   may not be the one you are looking at when the agent asks. */
[data-mv-app="code"] .cd-tabs button.hot{color:var(--warn, #e8b339)}
[data-mv-app="code"] .cd-tabs button.hot[aria-selected="true"]{color:var(--tx, #fff)}
[data-mv-app="code"] .cd-why{padding:8px 10px;font-size:12px;line-height:1.55;
  color:var(--tx-2, #c6cad2);background:var(--glass-1, rgba(255,255,255,.04))}
[data-mv-app="code"] .cd-gate{display:flex;align-items:center;gap:7px;padding:8px 9px;
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11));
  background:var(--glass-2, rgba(255,255,255,.06))}
[data-mv-app="code"] .cd-gate button{min-height:30px;padding:0 14px}
[data-mv-app="code"] .cd-cmd{background:var(--glass-3, rgba(255,255,255,.09));white-space:pre;
  overflow-x:auto;color:var(--tx, #fff)}

/* Preview. Sits over the editor rather than beside it: at this width a split
   gives you two things too narrow to use. */
/* Hidden with opacity, NOT with display:none.
   Setting display to none takes the frame out of the layout tree, and a frame
   that is put back can come back with nothing painted in it — the element still
   holds the right srcdoc, so it looks like the content vanished for no reason.
   This keeps the document alive and merely makes it invisible and
   click-through, so flipping Code/Preview never touches the page inside.
   (No backticks in this comment: the whole block is a template literal.) */
[data-mv-app="code"] .cd-prev{position:absolute;inset:0;border:0;width:100%;height:100%;
  background:#fff;opacity:0;pointer-events:none;z-index:3}
[data-mv-app="code"] .cd-prev.on{opacity:1;pointer-events:auto}
[data-mv-app="code"] .cd-seg{display:flex;gap:0;border-radius:7px;overflow:hidden;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="code"] .cd-seg button{border:0;border-radius:0;min-height:26px;padding:0 11px;font-size:11.5px}
[data-mv-app="code"] .cd-seg button[aria-pressed="true"]{background:var(--accent, #3b82f6);color:#fff}

/* A change the model described in words rather than by calling a tool. */
[data-mv-app="code"] .cd-diff.repair{border-color:var(--warn, #e8b339)}
[data-mv-app="code"] .cd-diff.repair .cd-dh{background:rgba(232,179,57,.14)}

/* ---- the start-a-project dialog ----------------------------------------
   Absolute inside the window, not fixed to the viewport: this belongs to one
   Code window, and a viewport overlay would dim the whole desktop for a
   decision that is local to this app. */
[data-mv-app="code"] .cd-modal{position:absolute;inset:0;z-index:40;display:none;
  align-items:center;justify-content:center;padding:18px;
  background:rgba(6,8,11,.55);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}
[data-mv-app="code"] .cd-modal.on{display:flex}
[data-mv-app="code"] .cd-sheet{width:min(560px,100%);max-height:100%;display:flex;flex-direction:column;
  border-radius:13px;overflow:hidden;background:var(--bg-2, #14171c);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));box-shadow:0 18px 50px rgba(0,0,0,.5)}
[data-mv-app="code"] .cd-sh{display:flex;align-items:center;gap:8px;padding:12px 14px;flex:none;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-sh h3{font-size:14px;font-weight:600;color:var(--tx, #fff);margin:0}
[data-mv-app="code"] .cd-stabs{display:flex;gap:2px;padding:8px 10px 0;flex:none}
[data-mv-app="code"] .cd-stabs button{border:0;border-radius:7px 7px 0 0;background:transparent;
  min-height:30px;color:var(--tx-3, #9aa1ad);border-bottom:2px solid transparent}
[data-mv-app="code"] .cd-stabs button[aria-selected="true"]{color:var(--tx, #fff);
  border-bottom-color:var(--accent, #3b82f6);background:var(--glass-2, rgba(255,255,255,.06))}
[data-mv-app="code"] .cd-sbody{flex:1;overflow-y:auto;padding:12px 14px;min-height:190px}
[data-mv-app="code"] .cd-sfoot{display:flex;align-items:center;gap:8px;padding:10px 14px;flex:none;
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-spane{display:none;flex-direction:column;gap:10px}
[data-mv-app="code"] .cd-spane.on{display:flex}
[data-mv-app="code"] .cd-field{display:flex;flex-direction:column;gap:4px}
[data-mv-app="code"] .cd-field label{font-size:11px;text-transform:uppercase;letter-spacing:.06em;
  color:var(--tx-4, #6d7480)}
[data-mv-app="code"] .cd-field .hint{font-size:11.5px;color:var(--tx-4, #6d7480);line-height:1.5}
[data-mv-app="code"] .cd-crumbs{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11.5px;
  font-family:var(--mono, ui-monospace, Menlo, monospace);color:var(--tx-3, #9aa1ad);
  padding-bottom:8px;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-roots{display:flex;gap:5px;flex-wrap:wrap}
[data-mv-app="code"] .cd-roots button{min-height:26px;font-size:11.5px;padding:0 9px;border-radius:20px}
[data-mv-app="code"] .cd-dirs{display:flex;flex-direction:column;gap:1px;max-height:210px;overflow-y:auto}
[data-mv-app="code"] .cd-dirs button{justify-content:flex-start;text-align:left;border:0;border-radius:6px;
  background:transparent;min-height:28px;font-family:var(--mono, ui-monospace, Menlo, monospace);
  font-size:12px;display:flex;align-items:center;gap:7px;width:100%}
[data-mv-app="code"] .cd-dirs button:hover{background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="code"] .cd-badge{font-size:10px;padding:1px 6px;border-radius:20px;
  background:var(--glass-3, rgba(255,255,255,.09));color:var(--tx-3, #9aa1ad);
  font-family:inherit;letter-spacing:.03em}
[data-mv-app="code"] .cd-err{color:var(--fail, #f26d6d);font-size:12px;line-height:1.5}
[data-mv-app="code"] .cd-busy{color:var(--tx-3, #9aa1ad);font-size:12.5px;line-height:1.6}
[data-mv-app="code"] .cd-proj{display:flex;align-items:center;gap:7px;font-size:12.5px;
  color:var(--tx-2, #c6cad2);padding:0 4px}
[data-mv-app="code"] .cd-proj b{color:var(--tx, #fff);font-weight:600}

/* ---- the left column: a tree or a search, never both ---------------------
   Two modes rather than two stacked panels. At 240px a split gives you a tree
   too short to navigate above results too narrow to read. */
[data-mv-app="code"] .cd-left{width:246px;flex:none;display:flex;flex-direction:column;min-height:0;
  border-right:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-modes{display:flex;flex:none;padding:5px 5px 0;gap:2px}
[data-mv-app="code"] .cd-modes button{flex:1;border:0;border-radius:7px;background:transparent;
  min-height:26px;font-size:11.5px;color:var(--tx-3, #9aa1ad)}
[data-mv-app="code"] .cd-modes button[aria-selected="true"]{background:var(--glass-3, rgba(255,255,255,.09));
  color:var(--tx, #fff)}
[data-mv-app="code"] .cd-lpane{flex:1;min-height:0;display:none;flex-direction:column}
[data-mv-app="code"] .cd-lpane.on{display:flex}
[data-mv-app="code"] .cd-tree{flex:1;overflow:auto;padding:6px 4px;min-height:0}
[data-mv-app="code"] .cd-sbox{flex:none;display:flex;flex-direction:column;gap:6px;padding:7px 7px 6px;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-sbox input{width:100%}
[data-mv-app="code"] .cd-srow{display:flex;align-items:center;gap:5px}
[data-mv-app="code"] .cd-srow .cd-seg{flex:1}
[data-mv-app="code"] .cd-srow .cd-seg button{flex:1}
[data-mv-app="code"] .cd-case{min-height:24px;padding:0 8px;font-size:11px;flex:none}
[data-mv-app="code"] .cd-case[aria-pressed="true"]{background:var(--accent, #3b82f6);color:#fff;
  border-color:transparent}
[data-mv-app="code"] .cd-hits{flex:1;overflow:auto;min-height:0;padding:4px 3px 10px}
[data-mv-app="code"] .cd-hf{margin-top:6px}
[data-mv-app="code"] .cd-hfile{display:flex;align-items:baseline;gap:5px;padding:3px 6px;
  font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:11px;color:var(--tx-3, #9aa1ad);
  word-break:break-all}
[data-mv-app="code"] .cd-hfile b{color:var(--tx-2, #c6cad2);font-weight:600}
[data-mv-app="code"] .cd-hline{display:flex;gap:6px;width:100%;text-align:left;border:0;
  background:transparent;padding:2px 6px;border-radius:5px;min-height:20px;
  font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:11px;
  color:var(--tx-3, #9aa1ad);cursor:pointer}
[data-mv-app="code"] .cd-hline:hover{background:var(--glass-3, rgba(255,255,255,.09))}
[data-mv-app="code"] .cd-hn{color:var(--tx-4, #6d7480);flex:none;min-width:30px;text-align:right}
[data-mv-app="code"] .cd-hx{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="code"] .cd-hx mark{background:rgba(232,179,57,.28);color:var(--tx, #fff);border-radius:2px}
[data-mv-app="code"] .cd-note{padding:8px 8px;font-size:11.5px;line-height:1.55;color:var(--tx-4, #6d7480)}

/* ---- the file tab strip -------------------------------------------------
   A dot, not a word: "unsaved" spelled out on six tabs is six times the width
   of the filename it belongs to. The bar above still says it in words for the
   one file you are actually in. */
[data-mv-app="code"] .cd-ftabs{display:flex;flex:none;gap:2px;padding:4px 5px 0;overflow-x:auto;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-ft{display:flex;align-items:center;gap:6px;flex:none;max-width:200px;
  min-height:27px;padding:0 5px 0 10px;border-radius:8px 8px 0 0;border:1px solid transparent;
  background:transparent;color:var(--tx-3, #9aa1ad);font-size:11.5px;cursor:pointer}
[data-mv-app="code"] .cd-ft:hover{background:var(--glass-2, rgba(255,255,255,.06))}
[data-mv-app="code"] .cd-ft[aria-selected="true"]{background:var(--glass-3, rgba(255,255,255,.09));
  color:var(--tx, #fff);border-color:var(--glass-line-2, rgba(255,255,255,.14));border-bottom-color:transparent}
[data-mv-app="code"] .cd-ft .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font-family:var(--mono, ui-monospace, Menlo, monospace)}
[data-mv-app="code"] .cd-ft .dot{width:6px;height:6px;border-radius:50%;flex:none;
  background:var(--warn, #e8b339);opacity:0}
[data-mv-app="code"] .cd-ft.dirty .dot{opacity:1}
[data-mv-app="code"] .cd-ft .x{width:16px;height:16px;flex:none;border-radius:4px;border:0;padding:0;
  background:transparent;color:var(--tx-4, #6d7480);font-size:13px;line-height:1;min-height:0;
  display:flex;align-items:center;justify-content:center}
[data-mv-app="code"] .cd-ft .x:hover{background:var(--glass-3, rgba(255,255,255,.14));color:var(--tx, #fff)}
[data-mv-app="code"] .cd-ft .kind{font-size:10px;color:var(--tx-4, #6d7480);flex:none}

/* The diff-against-HEAD surface. A sibling of the code editor rather than a
   replacement for it: Monaco's diff editor and its normal editor cannot share
   a container without one destroying the other's DOM. */
[data-mv-app="code"] .cd-dv{position:absolute;inset:0;display:none;z-index:2}
[data-mv-app="code"] .cd-dv.on{display:block}
[data-mv-app="code"] .cd-dvhead{position:absolute;left:0;right:0;top:0;z-index:1;display:flex;
  align-items:center;gap:8px;padding:5px 10px;font-size:11.5px;color:var(--tx-3, #9aa1ad);
  background:var(--glass-2, rgba(255,255,255,.06));
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-dvbox{position:absolute;inset:29px 0 0 0}

/* ---- go to file ---------------------------------------------------------
   Absolute inside the window, like the project dialog. A palette fixed to the
   viewport would dim the whole desktop to pick a file in one window — and the
   overlay-scoping trap does not bite here precisely because this stays inside
   the app root rather than being appended to document.body. */
[data-mv-app="code"] .cd-pal{position:absolute;inset:0;z-index:45;display:none;
  justify-content:center;align-items:flex-start;padding:64px 18px 18px;
  background:rgba(6,8,11,.42)}
[data-mv-app="code"] .cd-pal.on{display:flex}
[data-mv-app="code"] .cd-palbox{width:min(560px,100%);max-height:100%;display:flex;flex-direction:column;
  border-radius:12px;overflow:hidden;background:var(--bg-2, #14171c);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));box-shadow:0 18px 50px rgba(0,0,0,.5)}
[data-mv-app="code"] .cd-palbox input{border:0;border-radius:0;padding:11px 13px;font-size:13px;
  background:transparent}
[data-mv-app="code"] .cd-palbox input:focus{border:0;outline:0}
[data-mv-app="code"] .cd-pallist{flex:1;overflow-y:auto;min-height:0;padding:4px;
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="code"] .cd-pi{display:flex;align-items:baseline;gap:8px;width:100%;text-align:left;border:0;
  background:transparent;color:var(--tx-2, #c6cad2);padding:5px 9px;border-radius:7px;min-height:26px;
  font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:12px;cursor:pointer}
[data-mv-app="code"] .cd-pi .dir{color:var(--tx-4, #6d7480);font-size:11px;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="code"] .cd-pi[aria-selected="true"]{background:var(--accent, #3b82f6);color:#fff}
[data-mv-app="code"] .cd-pi[aria-selected="true"] .dir{color:rgba(255,255,255,.72)}
[data-mv-app="code"] .cd-palfoot{padding:7px 12px;font-size:11px;color:var(--tx-4, #6d7480);
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11))}

/* ---- ask for a change to the selection ---------------------------------- */
[data-mv-app="code"] .cd-inline{position:absolute;left:14px;right:14px;bottom:14px;z-index:20;display:none;
  flex-direction:column;gap:7px;padding:10px 11px;border-radius:11px;background:var(--bg-2, #14171c);
  border:1px solid var(--accent, #3b82f6);box-shadow:0 14px 34px rgba(0,0,0,.45)}
[data-mv-app="code"] .cd-inline.on{display:flex}
[data-mv-app="code"] .cd-inhead{display:flex;align-items:center;gap:7px;font-size:11.5px;
  color:var(--tx-3, #9aa1ad);font-family:var(--mono, ui-monospace, Menlo, monospace)}
[data-mv-app="code"] .cd-inrow{display:flex;gap:6px}
[data-mv-app="code"] .cd-inrow input{flex:1}
[data-mv-app="code"] .cd-instat{font-size:11.5px;color:var(--tx-4, #6d7480);line-height:1.5}

/* ---- the git strip ------------------------------------------------------
   Full width and always visible when a project is open, because "what is
   uncommitted right now" is the fact you want without asking. Nothing in it
   commits: the button opens the panel where the choosing happens. */
[data-mv-app="code"] .cd-git{display:flex;align-items:center;gap:10px;flex:none;padding:5px 10px;
  font-size:11.5px;color:var(--tx-3, #9aa1ad);
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11));flex-wrap:wrap}
[data-mv-app="code"] .cd-git .cd-sp{flex:1}
[data-mv-app="code"] .cd-git button{min-height:24px;padding:0 9px;font-size:11px}
[data-mv-app="code"] .cd-branch{display:inline-flex;align-items:center;gap:5px;color:var(--tx-2, #c6cad2);
  font-family:var(--mono, ui-monospace, Menlo, monospace)}
[data-mv-app="code"] .cd-count{color:var(--warn, #e8b339)}
[data-mv-app="code"] .cd-staged{color:var(--ok, #4ec38a)}
[data-mv-app="code"] .cd-store{font-size:11px;color:var(--tx-4, #6d7480)}

/* ---- source control ----------------------------------------------------- */
[data-mv-app="code"] .cd-sec{font-size:11px;text-transform:uppercase;letter-spacing:.06em;
  color:var(--tx-4, #6d7480);margin:12px 0 5px}
[data-mv-app="code"] .cd-sec:first-child{margin-top:0}
[data-mv-app="code"] .cd-gf{display:flex;align-items:center;gap:6px;padding:3px 4px;border-radius:6px;
  font-size:11.5px}
[data-mv-app="code"] .cd-gf:hover{background:var(--glass-2, rgba(255,255,255,.06))}
[data-mv-app="code"] .cd-gf .st{width:16px;flex:none;text-align:center;
  font-family:var(--mono, ui-monospace, Menlo, monospace);font-size:11px}
[data-mv-app="code"] .cd-gf .st.a{color:var(--ok, #4ec38a)}
[data-mv-app="code"] .cd-gf .st.m{color:var(--warn, #e8b339)}
[data-mv-app="code"] .cd-gf .st.d{color:var(--fail, #f26d6d)}
[data-mv-app="code"] .cd-gf .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;
  white-space:nowrap;text-align:left;border:0;background:transparent;padding:0;min-height:0;
  color:var(--tx-2, #c6cad2);font-family:var(--mono, ui-monospace, Menlo, monospace);cursor:pointer}
[data-mv-app="code"] .cd-gf .nm:hover{color:var(--tx, #fff);text-decoration:underline}
[data-mv-app="code"] .cd-gf .act,[data-mv-app="code"] .cd-sec .act{min-height:22px;padding:0 7px;
  font-size:10.5px;flex:none;text-transform:none;letter-spacing:0}
[data-mv-app="code"] .cd-msgbox{width:100%;font:inherit;font-size:12.5px;resize:vertical;min-height:56px;
  padding:7px 9px;border-radius:8px;background:var(--glass-1, rgba(255,255,255,.04));
  color:var(--tx, #fff);border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="code"] .cd-msgbox:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="code"] .cd-warn{color:var(--warn, #e8b339);font-size:11.5px;line-height:1.5;margin-top:6px}
[data-mv-app="code"] .cd-hist{display:flex;flex-direction:column;gap:5px}
[data-mv-app="code"] .cd-he{font-size:11.5px;line-height:1.5;color:var(--tx-3, #9aa1ad);
  padding-left:9px;border-left:2px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="code"] .cd-he b{color:var(--tx-2, #c6cad2);font-weight:600}
[data-mv-app="code"] .cd-he .when{color:var(--tx-4, #6d7480);font-size:10.5px}
  `;
  root.appendChild(style);

  /* ---- state ------------------------------------------------------------ */
  let project = null;          /* {root, name} */
  let openPath = null;         /* the active FILE tab's path, or null */
  let dirty = false;           /* …and whether it has unsaved edits */
  let editor = null;           /* monaco editor, or null when on the textarea */
  let sessionId = null;
  let busy = false;
  const expanded = new Set();
  const diffEditors = [];      /* monaco diff editors, disposed on unmount */

  /* ---- open documents ----------------------------------------------------
     A tab is a file you have open, or a comparison of one against HEAD. Two
     kinds in one strip, because "close the thing I am looking at" should be the
     same gesture whichever it is.

     The dirty flag is per tab and always derived from Monaco's alternative
     version id rather than from a string comparison. That id goes BACK to its
     old value when you undo, so undoing your way to what is on disk correctly
     stops calling the file unsaved — which comparing strings also does, but
     only by comparing a megabyte on every keystroke. */
  const tabs = [];
  let activeTab = null;
  const models = new Map();    /* path -> monaco model, one per open file */

  let gitState = { repo: false, files: [], changed: 0, staged: 0 };
  let historyState = null;     /* {store, entries, …} — null until first load */

  const winKey = "code:" + (win && win.id != null ? win.id : "0");
  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  /* ---- chrome ----------------------------------------------------------- */
  const mk = (t, cls) => { const b = document.createElement("button"); b.type = "button"; b.textContent = t; if (cls) b.className = cls; return b; };

  const bar = document.createElement("div");
  bar.className = "cd-bar";
  /* One button instead of the old "type an absolute path" field. Nobody knows
     the absolute path of a folder they have not opened yet, and a repo you want
     to clone does not have one at all. */
  const bStart = mk("Open project…", "primary");
  const projTag = document.createElement("span");
  projTag.className = "cd-proj";
  const bSave = mk("Save");
  const dirtyTag = document.createElement("span");
  dirtyTag.className = "cd-dirty";
  const sp = document.createElement("span");
  sp.className = "cd-sp";

  /* Code / Preview. The Console's old editor had a live preview and it went
     when MOUNT.code did; this is it back, at the size that fits here. */
  const seg = document.createElement("div");
  seg.className = "cd-seg";
  const bCode = mk("Code");
  const bPrev = mk("Preview");
  seg.append(bCode, bPrev);

  /* Compare the file you are in against what is committed. Beside Save because
     that is the question you ask immediately before or after pressing it. */
  const bDiff = mk("Diff ⇄ HEAD");
  bDiff.title = "Compare this file with the committed version";

  /* Two toggles rather than always-on panels. A terminal you never opened and
     a device rail on a web project are both just lost width. */
  const bTerm = mk("Terminal");
  bTerm.title = "A real shell in this project";
  const bDevices = mk("Devices");
  bDevices.title = "Show simulators beside the code";
  bDevices.setAttribute("aria-pressed", "false");
  bar.append(bStart, projTag, sp, seg, dirtyTag, bTerm, bDevices, bDiff, bSave);

  const bodyEl = document.createElement("div");
  bodyEl.className = "cd-body";

  /* ---- left column: files, or a search across them ---------------------- */
  const left = document.createElement("div");
  left.className = "cd-left";
  const modes = document.createElement("div");
  modes.className = "cd-modes";
  const mFiles = mk("Files");
  const mFind = mk("Search");
  modes.append(mFiles, mFind);

  const filesPane = document.createElement("div");
  filesPane.className = "cd-lpane on";
  const tree = document.createElement("div");
  tree.className = "cd-tree";
  filesPane.appendChild(tree);

  const findPane = document.createElement("div");
  findPane.className = "cd-lpane";
  const sBox = document.createElement("div");
  sBox.className = "cd-sbox";
  const findInput = document.createElement("input");
  findInput.placeholder = "Search this project";
  findInput.setAttribute("aria-label", "Search this project");
  const sRow = document.createElement("div");
  sRow.className = "cd-srow";
  const kindSeg = document.createElement("div");
  kindSeg.className = "cd-seg";
  const kText = mk("In files");
  const kName = mk("By name");
  kindSeg.append(kText, kName);
  const bCase = mk("Aa", "cd-case");
  bCase.title = "Match case";
  sRow.append(kindSeg, bCase);
  sBox.append(findInput, sRow);
  const hits = document.createElement("div");
  hits.className = "cd-hits";
  findPane.append(sBox, hits);

  left.append(modes, filesPane, findPane);

  const mid = document.createElement("div");
  mid.className = "cd-mid";
  const ftabs = document.createElement("div");
  ftabs.className = "cd-ftabs";
  ftabs.setAttribute("role", "tablist");
  ftabs.setAttribute("aria-label", "Open files");
  /* Everything that can occupy the editor area stacks here: the code editor,
     the diff against HEAD, the preview frame and the inline-edit box. One
     positioned parent, four absolutely positioned children, so switching
     between them never touches the others' layout. */
  const stage = document.createElement("div");
  stage.className = "cd-stage";
  const edWrap = document.createElement("div");
  edWrap.className = "cd-ed";
  /* A SIBLING of the editor, not a child. Mounting an editor clears its
     container with innerHTML = "", so an iframe inside it is destroyed the
     first time a file is opened — and an iframe that is removed and re-added
     reloads, which would throw away the preview on every keystroke anyway.
     It overlays the editor area from here instead.

     `sandbox` without allow-same-origin: the previewed page gets an opaque
     origin, so a script in it cannot read this desktop's cookies or call
     /desktop/* as you. It is your own file — but it is also whatever the model
     just wrote, and those are not the same claim. */
  const preview = document.createElement("iframe");
  preview.className = "cd-prev";
  preview.setAttribute("sandbox", "allow-scripts allow-forms allow-modals");
  preview.setAttribute("title", "Preview");

  /* The diff against HEAD. Its own Monaco diff editor, made once and re-modelled
     per file — creating one per tab would leak an editor and two models every
     time you looked at a change. */
  const diffView = document.createElement("div");
  diffView.className = "cd-dv";
  const dvHead = document.createElement("div");
  dvHead.className = "cd-dvhead";
  const dvBox = document.createElement("div");
  dvBox.className = "cd-dvbox";
  diffView.append(dvHead, dvBox);

  /* ---- change this selection ------------------------------------------- */
  const inline = document.createElement("div");
  inline.className = "cd-inline";
  const inHead = document.createElement("div");
  inHead.className = "cd-inhead";
  const inRow = document.createElement("div");
  inRow.className = "cd-inrow";
  const inWhat = document.createElement("input");
  inWhat.placeholder = "What should this become?";
  inWhat.setAttribute("aria-label", "Describe the change to the selected code");
  const inGo = mk("Ask", "primary");
  const inNo = mk("Cancel");
  inRow.append(inWhat, inGo, inNo);
  const inStat = document.createElement("div");
  inStat.className = "cd-instat";
  inline.append(inHead, inRow, inStat);

  stage.append(edWrap, diffView, preview, inline);
  mid.append(ftabs, stage);

  const side = document.createElement("div");
  side.className = "cd-side";
  const sideTabs = document.createElement("div");
  sideTabs.className = "cd-tabs";
  const tChat = mk("Agent");
  const tChanges = mk("Changes");
  const tSource = mk("Source");
  sideTabs.append(tChat, tChanges, tSource);
  const chatPane = document.createElement("div");
  chatPane.className = "cd-pane on";
  const diffPane = document.createElement("div");
  diffPane.className = "cd-pane";
  const gitPane = document.createElement("div");
  gitPane.className = "cd-pane";
  const ask = document.createElement("div");
  ask.className = "cd-ask";

  /* What the agent will be shown, above the box you type in. */
  const tray = document.createElement("div");
  tray.className = "cd-tray";

  /* File suggestions for @. Built once, filled on each keystroke. */
  const ment = document.createElement("div");
  ment.className = "cd-ment";
  ment.hidden = true;
  ment.setAttribute("role", "listbox");
  ment.setAttribute("aria-label", "Attach a file");

  const askRow = document.createElement("div");
  askRow.className = "cd-askrow";
  const askBox = document.createElement("textarea");
  askBox.rows = 1;
  askBox.placeholder = "Ask the agent to change this project…  @ to attach a file";
  askBox.setAttribute("aria-label", "Message to the agent");
  const bClip = mk("＋");
  bClip.className += " cd-clip";
  bClip.title = "Attach a file, a folder or an image";
  bClip.setAttribute("aria-label", "Attach");
  const bSend = mk("Send", "primary");
  askRow.append(askBox, bClip, bSend);

  /* Says what the attachments cost and what the model can do with them. */
  const meter = document.createElement("div");
  meter.className = "cd-meter";

  /* A hidden input is the only way to open the OS file chooser, and it is how
     an image gets in from outside the project — a screenshot on the Desktop is
     not a file the project tree can reach. */
  const filePick = document.createElement("input");
  filePick.type = "file";
  filePick.accept = "image/png,image/jpeg,image/gif,image/webp";
  filePick.multiple = true;
  filePick.hidden = true;

  const dropHint = document.createElement("div");
  dropHint.className = "cd-drop";
  dropHint.textContent = "Drop images to attach";

  ask.append(tray, ment, askRow, meter, filePick);
  side.append(sideTabs, chatPane, diffPane, gitPane, ask, dropHint);

  /* ---- resizing the agent panel -----------------------------------------
     A pointer capture rather than window-level mousemove: the pointer crosses
     the Monaco iframe-like surface during a drag, and without capture the
     editor swallows the move events and the panel sticks. */
  const grip = document.createElement("div");
  grip.className = "cd-grip";
  grip.setAttribute("role", "separator");
  grip.setAttribute("aria-label", "Resize the agent panel");
  grip.setAttribute("aria-orientation", "vertical");

  const SIDE_MIN = 300, SIDE_MAX = 780;
  const clampSide = (px) => Math.max(SIDE_MIN, Math.min(SIDE_MAX, px));
  try {
    const saved = parseInt(localStorage.getItem("mv.code.side") || "", 10);
    if (saved) side.style.width = clampSide(saved) + "px";
  } catch { /* private mode; the default width is fine */ }

  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    /* Best effort. Capture is what keeps the drag alive as the pointer crosses
       Monaco, but it throws NotFoundError when the pointer is not one the input
       system knows about — and an uncaught throw here skipped every line below
       it, so the grip highlighted and then did nothing at all. A drag without
       capture still works; it just stops if the pointer leaves the element. */
    try { grip.setPointerCapture(e.pointerId); } catch { /* drag uncaptured */ }
    grip.classList.add("on");
    const move = (ev) => {
      /* Measured from the RIGHT edge of the body, because the panel is the
         right-hand column — using clientX directly would invert the drag. */
      const w = clampSide(bodyEl.getBoundingClientRect().right - ev.clientX);
      side.style.width = w + "px";
    };
    const up = () => {
      grip.classList.remove("on");
      try { grip.releasePointerCapture(e.pointerId); } catch { /* never captured */ }
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      try { localStorage.setItem("mv.code.side", String(parseInt(side.style.width, 10) || 380)); }
      catch { /* nothing to persist to */ }
      /* Monaco lays out to its container and does not observe it. Without this
         the editor keeps the width it had before the drag and its cursor lands
         in the wrong column. */
      if (editor) { try { editor.layout(); } catch { /* disposed */ } }
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
  });

  /* ---- the terminal drawer ----------------------------------------------
     Appended INTO the editor column, under the editor, so it takes height from
     the code rather than from the agent panel. */
  const term = document.createElement("div");
  term.className = "cd-term";
  const termTabs = document.createElement("div");
  termTabs.className = "cd-tt";
  const termTabsSp = document.createElement("span");
  termTabsSp.className = "sp";
  const bTermNew = mk("＋");
  bTermNew.title = "New terminal";
  const bTermHide = mk("×");
  bTermHide.title = "Hide the terminal";
  termTabs.append(termTabsSp, bTermNew, bTermHide);
  const termOut = document.createElement("pre");
  termOut.className = "cd-out";
  termOut.setAttribute("aria-label", "Terminal output");
  const termIn = document.createElement("div");
  termIn.className = "cd-tin";
  const termPrompt = document.createElement("span");
  termPrompt.textContent = "$";
  const termBox = document.createElement("input");
  termBox.setAttribute("aria-label", "Terminal input");
  termBox.spellcheck = false;
  termBox.autocapitalize = "off";
  termBox.autocomplete = "off";
  termIn.append(termPrompt, termBox);
  term.append(termTabs, termOut, termIn);
  mid.appendChild(term);

  /* ---- the device rail --------------------------------------------------- */
  const rail = document.createElement("div");
  rail.className = "cd-rail off";
  const railSrc = document.createElement("div");
  railSrc.className = "cd-src";
  railSrc.setAttribute("role", "group");
  railSrc.setAttribute("aria-label", "Where devices come from");
  const railHead = document.createElement("div");
  railHead.className = "cd-rh";
  const railTitle = document.createElement("b");
  railTitle.textContent = "Devices";
  const bRailRefresh = mk("↻");
  bRailRefresh.title = "Rescan for devices";
  const bRailAdd = mk("＋");
  bRailAdd.title = "Show a device";
  railHead.append(railTitle, bRailRefresh, bRailAdd);
  const railBody = document.createElement("div");
  railBody.className = "cd-rbody";
  rail.append(railSrc, railHead, railBody);

  bodyEl.append(left, mid, grip, side, rail);

  /* ---- the git strip ----------------------------------------------------
     Read-only. Every button on it opens the panel where a decision is made;
     none of them makes one. */
  const strip = document.createElement("div");
  strip.className = "cd-git";
  const stripBranch = document.createElement("span");
  stripBranch.className = "cd-branch";
  const stripCounts = document.createElement("span");
  const stripSp = document.createElement("span");
  stripSp.className = "cd-sp";
  const stripStore = document.createElement("span");
  stripStore.className = "cd-store";
  const bSource = mk("Stage & commit…");
  strip.append(stripBranch, stripCounts, stripSp, stripStore, bSource);

  /* ---- go to file ------------------------------------------------------- */
  const palette = document.createElement("div");
  palette.className = "cd-pal";
  palette.setAttribute("role", "dialog");
  palette.setAttribute("aria-label", "Go to file");
  const palBox = document.createElement("div");
  palBox.className = "cd-palbox";
  const palInput = document.createElement("input");
  palInput.placeholder = "Go to file…";
  palInput.setAttribute("aria-label", "File name");
  const palList = document.createElement("div");
  palList.className = "cd-pallist";
  const palFoot = document.createElement("div");
  palFoot.className = "cd-palfoot";
  palBox.append(palInput, palList, palFoot);
  palette.appendChild(palBox);

  /* ---- start a project ---------------------------------------------------
     Four ways in, because there are four real situations: a folder already on
     this Mac, a repo that is not here yet, nothing at all, and something opened
     before. The old UI served only the first, and only if you could type its
     absolute path from memory. */
  const modal = document.createElement("div");
  modal.className = "cd-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Start a project");
  const sheet = document.createElement("div");
  sheet.className = "cd-sheet";

  const sHead = document.createElement("div");
  sHead.className = "cd-sh";
  const sTitle = document.createElement("h3");
  sTitle.textContent = "Start a project";
  const sHsp = document.createElement("span");
  sHsp.className = "cd-sp";
  const bClose = mk("Close");
  sHead.append(sTitle, sHsp, bClose);

  const sTabs = document.createElement("div");
  sTabs.className = "cd-stabs";
  const TABS = [
    { k: "open",   label: "Open a folder" },
    { k: "clone",  label: "Clone a repo" },
    { k: "new",    label: "New project" },
    { k: "recent", label: "Recent" },
  ];
  const tabBtn = {};
  for (const t of TABS) {
    const b = mk(t.label);
    b.setAttribute("role", "tab");
    b.addEventListener("click", () => showTab(t.k));
    tabBtn[t.k] = b;
    sTabs.appendChild(b);
  }

  const sBody = document.createElement("div");
  sBody.className = "cd-sbody";
  const pane = {};
  for (const t of TABS) {
    pane[t.k] = document.createElement("div");
    pane[t.k].className = "cd-spane";
    sBody.appendChild(pane[t.k]);
  }

  const sFoot = document.createElement("div");
  sFoot.className = "cd-sfoot";
  const footMsg = document.createElement("span");
  footMsg.className = "cd-busy";
  const footSp = document.createElement("span");
  footSp.className = "cd-sp";
  const bGo = mk("Open", "primary");
  sFoot.append(footMsg, footSp, bGo);

  sheet.append(sHead, sTabs, sBody, sFoot);
  modal.appendChild(sheet);

  root.append(bar, bodyEl, strip, modal, palette);

  function selectTab(which) {
    const map = { chat: chatPane, changes: diffPane, source: gitPane };
    const btn = { chat: tChat, changes: tChanges, source: tSource };
    for (const k of Object.keys(map)) {
      btn[k].setAttribute("aria-selected", String(k === which));
      map[k].classList.toggle("on", k === which);
    }
    /* The composer belongs to the agent. Leaving it under the source panel
       would put a "send to the model" box directly beneath a commit button,
       which is two very different Enter keys in one column. */
    ask.style.display = which === "chat" ? "" : "none";
    if (which === "source") { loadGit(); loadHistory(); }
  }
  tChat.addEventListener("click", () => selectTab("chat"));
  tChanges.addEventListener("click", () => selectTab("changes"));
  tSource.addEventListener("click", () => selectTab("source"));
  selectTab("chat");

  function selectMode(which) {
    const on = which === "find";
    mFiles.setAttribute("aria-selected", String(!on));
    mFind.setAttribute("aria-selected", String(on));
    filesPane.classList.toggle("on", !on);
    findPane.classList.toggle("on", on);
    if (on) findInput.focus();
  }
  mFiles.addEventListener("click", () => selectMode("files"));
  mFind.addEventListener("click", () => selectMode("find"));
  selectMode("files");

  /* ---- editor ------------------------------------------------------------
     Monaco when the Console's loader is on the page, a textarea otherwise. The
     two are behind one interface so nothing below has to know which is live. */
  let textarea = null;
  let monacoApi = null;         /* set once the loader answers */
  let blankEl = null;           /* the "nothing open" message, when it is up */

  /** Run `cb` with monaco, or with null when there is no loader on the page. */
  function withMonaco(cb) {
    if (monacoApi) return cb(monacoApi);
    if (!window.monacoReady) return cb(null);
    window.monacoReady((m) => { monacoApi = m || null; cb(monacoApi); });
  }

  function showBlank(msg) {
    hideBlank();
    if (editor) editor.setModel(null);
    blankEl = document.createElement("div");
    blankEl.className = "cd-blank";
    blankEl.textContent = msg;
    /* Appended over the editor rather than replacing edWrap's contents. The old
       version cleared the container, which destroyed the Monaco instance living
       in it — so every blank state cost a full editor rebuild, and any tab you
       had open lost its scroll position on the way back. */
    blankEl.style.position = "absolute";
    blankEl.style.inset = "0";
    blankEl.style.background = "var(--bg, #0b0e12)";
    blankEl.style.zIndex = "4";
    stage.appendChild(blankEl);
  }

  function hideBlank() {
    if (blankEl) { blankEl.remove(); blankEl = null; }
  }

  /* ---- one editor, many models -------------------------------------------
     Monaco keeps a model per document, and switching a tab is `setModel` — not
     `setValue`. The difference is everything a tab is for: undo history, the
     cursor, folded regions and the scroll position all belong to the model, so
     leaving a file and coming back leaves you where you were. `setValue` on one
     shared model throws all of that away every time. */
  function ensureEditor(monaco) {
    if (editor) return editor;
    edWrap.innerHTML = "";
    editor = monaco.editor.create(edWrap, {
      automaticLayout: true, theme: "vs-dark", minimap: { enabled: false },
      fontSize: 12.5, scrollBeyondLastLine: false, tabSize: 2,
    });
    /* Cmd-P and Cmd-K again, from INSIDE Monaco. A keydown listener on the app
       root never sees them while the editor has focus — Monaco consumes the
       event — so the shortcut worked everywhere except the place you use it. */
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyP, () => openPalette());
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK, () => openInline());
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => save());
    return editor;
  }

  function modelFor(monaco, t) {
    let model = models.get(t.path);
    if (model && !model.isDisposed()) return model;
    model = monaco.editor.createModel(t.saved, langOf(t.path));
    models.set(t.path, model);
    t.savedVersion = model.getAlternativeVersionId();
    model.onDidChangeContent(() => {
      const now = model.getAlternativeVersionId() !== t.savedVersion;
      if (now === t.dirty) return;
      t.dirty = now;
      renderFileTabs();
      if (t === activeTab) reflectDirty();
    });
    return model;
  }

  /** The active file's text, from whichever editor is live. */
  const editorValue = () => {
    const t = activeTab;
    if (!t || t.kind !== "file") return "";
    const model = models.get(t.path);
    if (model && !model.isDisposed()) return model.getValue();
    if (textarea && t === activeTab) return textarea.value;
    return t.text != null ? t.text : t.saved;
  };

  function plainEditor(t) {
    if (!textarea) {
      edWrap.innerHTML = "";
      textarea = document.createElement("textarea");
      textarea.className = "cd-ta";
      textarea.spellcheck = false;
      textarea.setAttribute("aria-label", "File contents");
      textarea.addEventListener("input", () => {
        const cur = activeTab;
        if (!cur || cur.kind !== "file") return;
        cur.text = textarea.value;
        const now = cur.text !== cur.saved;
        if (now !== cur.dirty) { cur.dirty = now; renderFileTabs(); }
        reflectDirty();
      });
      edWrap.appendChild(textarea);
    }
    textarea.value = t.text != null ? t.text : t.saved;
    textarea.readOnly = !!t.truncated;
  }

  /* ---- preview ------------------------------------------------------------
     `srcdoc` rather than a URL, so what renders is exactly what is in the
     editor — including edits you have not saved. The honest limitation: a
     relative <link> or <img> cannot resolve, because the document has no
     location to be relative to. Single-file pages, which is what "make me a
     landing page" produces, work completely. */
  let previewing = false;
  /* The file as read from disk now lives on the tab — `tab.saved` — so the
     preview still never depends on the editor having finished mounting, and
     switching tabs cannot leave it showing the previous file's text. */
  let lastPreviewed = null;

  function setPreview(on) {
    previewing = on && isPreviewable(openPath);
    bCode.setAttribute("aria-pressed", String(!previewing));
    bPrev.setAttribute("aria-pressed", String(previewing));
    preview.classList.toggle("on", previewing);
    if (previewing) renderPreview();
  }

  const isPreviewable = (p) => /\.(html?|svg)$/i.test(String(p || ""));

  /**
   * What to preview.
   *
   * NOT just `editorValue()`. That reads the live editor, and there are moments
   * when the editor legitimately holds nothing — Monaco is still coming up, or
   * a mount cleared its container — and an empty string renders as a white
   * void that looks exactly like a broken preview. `loadedText` is the content
   * as read from disk, so there is always something true to fall back to.
   */
  async function previewSource() {
    const live = editorValue();
    if (live && live.trim()) return live;
    const loadedText = activeTab && activeTab.kind === "file" ? activeTab.saved : "";
    if (loadedText && loadedText.trim()) return loadedText;
    /* Last resort: go and get it. Both caches above can legitimately be empty —
       the editor while Monaco mounts, `loadedText` if the editor was reset by a
       blank-state message — and the file on disk is the one source that is
       never stale. This is what stops a flip landing on a white page. */
    if (openPath && project) {
      try {
        const r = await host.invoke("read", { root: project.root, path: openPath });
        if (activeTab && activeTab.kind === "file" && activeTab.path === openPath) {
          activeTab.saved = r.content;
        }
        return r.content;
      } catch { /* deleted or unreadable: fall through to the empty state */ }
    }
    return "";
  }

  async function renderPreview() {
    if (!previewing) return;
    const src = await previewSource();
    /* Awaited above, so re-check: the user may have flipped back to Code. */
    if (!previewing) return;

    if (!src || !src.trim()) {
      /* Say so, rather than showing white. A blank frame is indistinguishable
         from a bug; this is the one message that tells you which it is. */
      preview.srcdoc =
        '<body style="margin:0;height:100vh;display:grid;place-items:center;' +
        'font:14px -apple-system,system-ui,sans-serif;color:#8a8f98;background:#fff">' +
        "<p>Nothing to preview yet — open an .html file.</p></body>";
      lastPreviewed = null;
      return;
    }

    const doc = /\.svg$/i.test(openPath || "")
      ? '<body style="margin:0;display:grid;place-items:center;height:100vh">' + src + "</body>"
      : src;

    /* Assign ONCE, and only when the content actually changed.

       My previous attempt cleared it first — `srcdoc = ""` then `srcdoc = doc`
       — to force a reload. That is two navigations queued in one task, and the
       frame can settle on the empty one: a guaranteed-white preview, caused by
       the code meant to prevent a white preview. It is also unnecessary now
       that the frame is never removed from the layout tree: an unchanged
       document is still rendered, so there is nothing to force. */
    if (doc === lastPreviewed) return;
    lastPreviewed = doc;
    preview.srcdoc = doc;
  }

  bCode.addEventListener("click", () => setPreview(false));
  bPrev.addEventListener("click", async () => {
    /* If nothing previewable is open, open the obvious thing rather than
       refusing. Pressing Preview in a project whose whole point is a web page
       should show the web page. */
    if (!isPreviewable(openPath)) {
      const html = await firstHtml();
      if (!html) {
        dirtyTag.textContent = "no .html file in this project yet";
        setTimeout(() => { if (!dirty) dirtyTag.textContent = ""; }, 2600);
        return;
      }
      await openFile(html);
      return;                       /* openFile turns the preview on itself */
    }
    setPreview(true);
  });

  /** index.html if there is one, otherwise the first page at the top level. */
  async function firstHtml() {
    if (!project) return null;
    try {
      const r = await host.invoke("tree", { root: project.root, path: "." });
      const files = (r.entries || []).filter((e) => !e.dir && isPreviewable(e.path));
      const index = files.filter((e) => /^index\.html?$/i.test(e.name))[0];
      return (index || files[0] || {}).path || null;
    } catch { return null; }
  }

  let previewTimer = null;

  /** Push the active tab's state into the window's chrome. */
  function reflectDirty() {
    const t = activeTab;
    dirty = !!(t && t.kind === "file" && t.dirty);
    openPath = t && t.kind === "file" ? t.path : null;
    dirtyTag.textContent = t && t.truncated
      ? "read-only — this file is too large to edit here"
      : dirty ? "unsaved" : "";
    bSave.disabled = !dirty || !openPath || !!(t && t.truncated);
    bDiff.disabled = !project || !gitState.repo || !t;
    /* Debounced: reassigning srcdoc reloads the whole frame, and doing that on
       every keystroke makes typing feel broken. */
    if (previewing) {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(renderPreview, 350);
    }
  }

  /* ---- the tab strip ------------------------------------------------------
     Rebuilt whole on every change. It holds at most a handful of buttons, and
     the alternative — patching individual nodes as tabs open, close and become
     dirty — is four code paths that have to agree about the same strip. */
  function renderFileTabs() {
    ftabs.innerHTML = "";
    ftabs.style.display = tabs.length ? "" : "none";
    for (const t of tabs) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cd-ft" + (t.dirty ? " dirty" : "");
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(t === activeTab));
      b.title = t.path + (t.kind === "diff" ? " — compared with HEAD" : "");

      const dot = document.createElement("span");
      dot.className = "dot";
      const nm = document.createElement("span");
      nm.className = "nm";
      nm.textContent = t.path === "." && project ? project.name : t.path.split("/").pop();
      b.append(dot, nm);
      if (t.kind === "diff") {
        const kind = document.createElement("span");
        kind.className = "kind";
        kind.textContent = "⇄ HEAD";
        b.appendChild(kind);
      }
      const x = document.createElement("button");
      x.type = "button";
      x.className = "x";
      x.textContent = "×";
      x.title = "Close";
      x.setAttribute("aria-label", "Close " + t.path);
      x.addEventListener("click", (e) => { e.stopPropagation(); closeTab(t); });
      b.appendChild(x);

      b.addEventListener("click", () => activate(t));
      ftabs.appendChild(b);
    }
  }

  const findTab = (kind, path) => tabs.filter((t) => t.kind === kind && t.path === path)[0] || null;

  /** Show one tab, remembering where we were in the one being left. */
  function activate(t) {
    if (activeTab && activeTab !== t) stash(activeTab);
    activeTab = t || null;
    /* Set here and not only in reflectDirty(): setPreview() reads openPath, and
       showFileTab() calls it before the chrome is refreshed — so leaving it
       stale for those few lines means the preview decides using the path of the
       tab you just left. */
    openPath = t && t.kind === "file" ? t.path : null;
    hideBlank();
    renderFileTabs();

    if (!t) {
      showBlank("Pick a file on the left, or ask the agent to change something.");
      reflectDirty();
      return;
    }

    const isDiff = t.kind === "diff";
    diffView.classList.toggle("on", isDiff);
    edWrap.style.visibility = isDiff ? "hidden" : "";
    if (isDiff) { setPreview(false); showDiffTab(t); }
    else showFileTab(t);

    for (const b of tree.querySelectorAll(".cd-row")) {
      b.setAttribute("aria-current", String(b.dataset.path === t.path));
    }
    reflectDirty();
  }

  function stash(t) {
    if (t.kind !== "file") return;
    if (editor && models.get(t.path) === editor.getModel()) t.viewState = editor.saveViewState();
    else if (textarea) t.text = textarea.value;
  }

  function showFileTab(t) {
    withMonaco((monaco) => {
      if (activeTab !== t) return;          /* the loader answers on a later tick */
      if (!monaco) { plainEditor(t); return; }
      const ed = ensureEditor(monaco);
      ed.setModel(modelFor(monaco, t));
      /* A file the host could not hand over whole must not be editable: saving
         it would write the part we got over the part we did not. */
      ed.updateOptions({ readOnly: !!t.truncated });
      if (t.viewState) ed.restoreViewState(t.viewState);
    });
    setPreview(previewing && isPreviewable(t.path));
  }

  /**
   * Open a file, or bring it forward if it is already open.
   *
   * `at` optionally scrolls to a line — that is what a search result and a
   * changed-file row both want, and neither should have to know how.
   */
  async function openFile(path, at) {
    const existing = findTab("file", path);
    if (existing) {
      activate(existing);
      if (at) revealLine(at);
      return existing;
    }
    if (!project) return null;
    let r;
    try { r = await host.invoke("read", { root: project.root, path }); }
    catch (e) { showBlank(e.message); return null; }
    const t = {
      kind: "file", path, saved: r.content, text: r.content,
      dirty: false, truncated: !!r.truncated, viewState: null, savedVersion: 0,
    };
    tabs.push(t);
    activate(t);
    if (at) revealLine(at);
    /* Opening a page you can look at should show it; opening anything else has
       to leave preview mode, or the frame keeps displaying the last file while
       the editor shows a different one. */
    setPreview(isPreviewable(path));
    host.observe({ verb: "read", target: path, summary: "opened " + path });
    return t;
  }

  function revealLine(line) {
    withMonaco((monaco) => {
      if (monaco && editor) {
        editor.revealLineInCenter(line);
        editor.setPosition({ lineNumber: line, column: 1 });
        editor.focus();
        return;
      }
      /* The textarea has no notion of a line, so put the caret at the start of
         one — browsers scroll a focused caret into view, which is the whole
         point of clicking a search result. */
      if (!textarea) return;
      const upto = textarea.value.split("\n").slice(0, Math.max(0, line - 1)).join("\n").length;
      const at = line > 1 ? upto + 1 : 0;
      textarea.focus();
      textarea.setSelectionRange(at, at);
    });
  }

  /** Tell an open tab that the file underneath it now holds `content`. */
  function adoptWrite(path, content) {
    const t = findTab("file", path);
    if (!t) return;
    t.saved = content;
    t.text = content;
    t.dirty = false;
    const model = models.get(path);
    if (model && !model.isDisposed()) {
      model.setValue(content);
      t.savedVersion = model.getAlternativeVersionId();
    } else if (textarea && t === activeTab) {
      textarea.value = content;
    }
    renderFileTabs();
    reflectDirty();
  }

  async function closeTab(t) {
    if (t.kind === "file" && t.dirty && !(await confirmDiscard(t.path))) return;
    const i = tabs.indexOf(t);
    if (i < 0) return;
    tabs.splice(i, 1);
    if (t.kind === "file") {
      const model = models.get(t.path);
      /* Disposed, not merely dropped. A Monaco model that is only forgotten
         stays alive inside Monaco's own registry, and re-creating one for the
         same URI later throws. */
      if (model && !model.isDisposed()) { if (editor && editor.getModel() === model) editor.setModel(null); model.dispose(); }
      models.delete(t.path);
    }
    if (activeTab === t) activate(tabs[Math.min(i, tabs.length - 1)] || null);
    else renderFileTabs();
  }

  function closeAllTabs() {
    for (const t of tabs.slice()) {
      if (t.kind !== "file") continue;
      const model = models.get(t.path);
      if (model && !model.isDisposed()) model.dispose();
      models.delete(t.path);
    }
    tabs.length = 0;
    activeTab = null;
    if (editor) editor.setModel(null);
    renderFileTabs();
  }

  /* ---- project + tree ---------------------------------------------------- */

  /* ---- the dialog's own state ------------------------------------------- */
  let tab = "open";
  let browsePath = null;      /* where the folder browser currently is */
  let browseRepo = false;     /* is that folder a git checkout? */
  let recents = [];
  let working = false;

  function say(msg, bad) {
    footMsg.className = bad ? "cd-err" : "cd-busy";
    footMsg.textContent = msg || "";
  }

  function openDialog(which) {
    modal.classList.add("on");
    showTab(which || (project ? "open" : recents.length ? "recent" : "open"));
    if (!browsePath) loadBrowse(null).catch((e) => say(e.message, true));
  }
  function closeDialog() {
    modal.classList.remove("on");
    say("");
  }

  function showTab(k) {
    tab = k;
    for (const t of TABS) {
      tabBtn[t.k].setAttribute("aria-selected", String(t.k === k));
      pane[t.k].classList.toggle("on", t.k === k);
    }
    bGo.textContent = k === "clone" ? "Clone" : k === "new" ? "Create" : "Open";
    bGo.style.display = k === "recent" ? "none" : "";
    say("");
    if (k === "recent") renderRecent();
  }

  /* ---- pane: open a folder ---------------------------------------------- */
  const crumbs = document.createElement("div");
  crumbs.className = "cd-crumbs";
  const rootsRow = document.createElement("div");
  rootsRow.className = "cd-roots";
  const dirsBox = document.createElement("div");
  dirsBox.className = "cd-dirs";
  {
    const hint = document.createElement("div");
    hint.className = "hint";
    hint.textContent = "Pick the folder you want to work in, then Open. The agent will be confined to it.";
    pane.open.append(rootsRow, crumbs, dirsBox, hint);
  }

  async function loadBrowse(path) {
    say("Reading…");
    const r = await host.invoke("browse", path ? { path } : {});
    browsePath = r.path;
    browseRepo = !!r.isRepo;

    rootsRow.innerHTML = "";
    for (const rt of r.roots) {
      const b = mk(rt.name);
      b.addEventListener("click", () => loadBrowse(rt.path).catch((e) => say(e.message, true)));
      rootsRow.appendChild(b);
    }

    crumbs.innerHTML = "";
    const here = document.createElement("span");
    here.textContent = r.path;
    crumbs.appendChild(here);
    if (r.isRepo) {
      const tag = document.createElement("span");
      tag.className = "cd-badge";
      tag.textContent = "git repo";
      crumbs.appendChild(tag);
    }

    dirsBox.innerHTML = "";
    if (r.parent) {
      const up = mk("↰   ..");
      up.addEventListener("click", () => loadBrowse(r.parent).catch((e) => say(e.message, true)));
      dirsBox.appendChild(up);
    }
    for (const d of r.dirs) {
      const b = mk("");
      const nm = document.createElement("span");
      nm.textContent = d.name;
      b.append(document.createTextNode("▸"), nm);
      b.addEventListener("click", () => loadBrowse(d.path).catch((e) => say(e.message, true)));
      dirsBox.appendChild(b);
    }
    if (!r.dirs.length && !r.parent) {
      const e = document.createElement("div");
      e.className = "cd-empty";
      e.textContent = "No folders here.";
      dirsBox.appendChild(e);
    }
    say(r.dirs.length + " folder" + (r.dirs.length === 1 ? "" : "s") + " here");
  }

  /* ---- pane: new project ------------------------------------------------- */
  const newName = document.createElement("input");
  newName.placeholder = "my-project";
  newName.setAttribute("aria-label", "Project name");
  const newWhere = document.createElement("div");
  newWhere.className = "hint";
  {
    const f1 = document.createElement("div");
    f1.className = "cd-field";
    const l1 = document.createElement("label");
    l1.textContent = "Name";
    f1.append(l1, newName);
    const f2 = document.createElement("div");
    f2.className = "cd-field";
    const l2 = document.createElement("label");
    l2.textContent = "Inside";
    const pick = mk("Choose a folder…");
    pick.addEventListener("click", () => showTab("open"));
    f2.append(l2, newWhere, pick);
    const hint = document.createElement("div");
    hint.className = "hint";
    hint.textContent =
      "Creates an empty folder and opens it. Then describe what you want in the Agent panel and it " +
      "will build it there — nothing outside that folder.";
    pane.new.append(f1, f2, hint);
  }

  /* ---- pane: clone a repo ------------------------------------------------ */
  const cloneUrl = document.createElement("input");
  cloneUrl.placeholder = "https://github.com/owner/repo.git";
  cloneUrl.setAttribute("aria-label", "Repository URL");
  const cloneToken = document.createElement("input");
  cloneToken.type = "password";
  cloneToken.placeholder = "Only for a private repo";
  cloneToken.setAttribute("aria-label", "Access token");
  const cloneWhere = document.createElement("div");
  cloneWhere.className = "hint";
  {
    const f1 = document.createElement("div");
    f1.className = "cd-field";
    const l1 = document.createElement("label");
    l1.textContent = "Repository URL — GitHub, GitLab, or any HTTPS remote";
    const h1 = document.createElement("div");
    h1.className = "hint";
    h1.textContent = "Paste the same URL you would give to git clone.";
    f1.append(l1, cloneUrl, h1);

    const f2 = document.createElement("div");
    f2.className = "cd-field";
    const l2 = document.createElement("label");
    l2.textContent = "Access token";
    const h2 = document.createElement("div");
    h2.className = "hint";
    h2.textContent =
      "Leave blank for a public repo. A token is used for this one clone and is not stored, " +
      "and it is never written into the checkout's git config.";
    f2.append(l2, cloneToken, h2);

    const f3 = document.createElement("div");
    f3.className = "cd-field";
    const l3 = document.createElement("label");
    l3.textContent = "Clone into";
    const pick = mk("Choose a folder…");
    pick.addEventListener("click", () => showTab("open"));
    f3.append(l3, cloneWhere, pick);

    /* Your own repositories, if a git host is connected.
       Pasting a clone URL is fine for someone else's repo and silly for your
       own — the desktop already holds a token that can list them. The token
       never comes back to the browser: the Connections app resolves it from the
       credential store and returns URLs only. */
    const f0 = document.createElement("div");
    f0.className = "cd-field";
    const l0 = document.createElement("label");
    l0.textContent = "Your repositories";
    const mine = document.createElement("div");
    mine.className = "cd-dirs";
    const load = mk("Load from GitHub / GitLab");
    load.addEventListener("click", () => loadRepos(mine, load));
    f0.append(l0, load, mine);

    pane.clone.append(f0, f1, f2, f3);
  }

  /**
   * Ask the Connections app what this account can see.
   *
   * Both hosts are tried, and a failure on one is reported without hiding the
   * other — "GitLab is not connected" is a useful sentence, and it should not
   * stop GitHub's list appearing beside it.
   */
  async function loadRepos(into, btn) {
    btn.disabled = true;
    btn.textContent = "Loading…";
    into.innerHTML = "";
    const notes = [];
    for (const id of ["github", "gitlab"]) {
      let r;
      try { r = await host.invokeApp("conn", "repos", { id }); }
      catch (e) { notes.push((id === "github" ? "GitHub" : "GitLab") + ": " + e.message); continue; }
      for (const repo of (r && r.repos) || []) {
        const b = mk("");
        const nm = document.createElement("span");
        nm.textContent = repo.full || repo.name;
        const tag = document.createElement("span");
        tag.className = "cd-badge";
        tag.textContent = (id === "github" ? "GitHub" : "GitLab") + (repo.private ? " · private" : "");
        b.append(nm, tag);
        b.title = repo.description || repo.url;
        b.addEventListener("click", () => {
          cloneUrl.value = repo.url;
          /* Selecting a repo is choosing it, not cloning it — the Clone button
             stays the one thing that starts work. */
          btn.textContent = "Selected " + (repo.full || repo.name);
        });
        into.appendChild(b);
      }
    }
    btn.disabled = false;
    if (!into.children.length) {
      const e = document.createElement("div");
      e.className = "cd-empty";
      e.textContent = notes.length
        ? notes.join("  ·  ")
        : "No repositories came back. Connect GitHub or GitLab in the Connections app first.";
      into.appendChild(e);
      btn.textContent = "Try again";
    } else if (btn.textContent === "Loading…") {
      btn.textContent = "Reload";
    }
  }

  /**
   * Clone, and open what came down.
   *
   * Written to accept either answer from the host: a finished project, or a
   * job id to poll. A clone of a large repo can run for minutes, which is
   * longer than a request/response call should be asked to hold open, so the
   * host is free to hand back a job instead — and the UI does not need to know
   * which until it sees the reply.
   *
   * The token is sent once, over the same-origin connection this desktop
   * already runs on, and is never kept in this window: it is read out of the
   * field at submit and the field is cleared as soon as the call returns.
   */
  async function doClone() {
    const url = cloneUrl.value.trim();
    if (!url) { say("Paste a repository URL.", true); cloneUrl.focus(); return; }
    if (!browsePath) { say("Choose a folder to clone into.", true); showTab("open"); return; }

    say("Cloning " + url + " …");
    let r;
    try {
      r = await host.invoke("clone", {
        url,
        parent: browsePath,
        token: cloneToken.value || undefined,
      });
    } finally {
      /* Cleared whether it worked or not — a failed clone is exactly when
         someone retries, and a token sitting in a field is a token on screen. */
      cloneToken.value = "";
    }

    if (r && r.job) r = await pollClone(r.job);
    if (!r || !r.root) throw new Error("clone: the host did not say where the repo landed");

    closeDialog();
    cloneUrl.value = "";
    await openProject(r.root);
    selectTab("chat");
    bubble("ai", 'Cloned "' + r.name + '" into ' + r.root +
      ".\n\nAsk me anything about it, or tell me what to change.");
  }

  /** Poll a background clone until it finishes, reporting progress as it goes. */
  async function pollClone(job) {
    for (;;) {
      await new Promise((r) => setTimeout(r, 900));
      const s = await host.invoke("cloneStatus", { job });
      if (s.done) {
        if (s.error) throw new Error(s.error);
        return s;
      }
      say(s.message || "Cloning…");
    }
  }

  /* ---- pane: recent ------------------------------------------------------ */
  function renderRecent() {
    pane.recent.innerHTML = "";
    if (!recents.length) {
      const e = document.createElement("div");
      e.className = "cd-empty";
      e.textContent = "Nothing opened yet.";
      pane.recent.appendChild(e);
      return;
    }
    const box = document.createElement("div");
    box.className = "cd-dirs";
    for (const p of recents) {
      const b = mk("");
      const nm = document.createElement("span");
      nm.textContent = p.name;
      const where = document.createElement("span");
      where.className = "cd-badge";
      where.textContent = p.root.replace(/^\/Users\/[^/]+/, "~");
      b.append(nm, where);
      b.addEventListener("click", async () => {
        closeDialog();
        try { await openProject(p.root); } catch (e) { showBlank(e.message); }
      });
      box.appendChild(b);
    }
    pane.recent.appendChild(box);
  }

  async function loadRecent() {
    const r = await host.invoke("recent");
    recents = r.projects || [];
    if (tab === "recent") renderRecent();
  }

  async function openProject(path) {
    const p = await host.invoke("open", { root: path });
    project = p;
    projTag.innerHTML = "";
    const b = document.createElement("b");
    b.textContent = p.name;
    const where = document.createElement("span");
    where.className = "cd-badge";
    where.textContent = p.root.replace(/^\/Users\/[^/]+/, "~");
    projTag.append(b, where);
    openPath = null;
    expanded.clear();
    /* Every tab belonged to the previous project. Keeping one open would leave
       a path that resolves against a folder nobody is in any more — and Save
       would write it there. */
    closeAllTabs();
    /* A new project means a new confinement, so the old session — whose cwd is
       the previous folder — must not be reused. */
    sessionId = null;
    diffPane.innerHTML = "";
    hits.innerHTML = "";
    findInput.value = "";
    historyState = null;
    gitState = { repo: false, files: [], changed: 0, staged: 0 };
    showBlank("Pick a file on the left, or ask the agent to change something.");
    await loadRecent();
    /* Reopening from the browser should start where this project is, not back
       at home — the next folder you want is usually a sibling of this one. */
    browsePath = p.root;
    newWhere.textContent = p.root;
    cloneWhere.textContent = p.root;
    await renderTree();
    loadGit();
    loadHistory();
    host.observe({ verb: "open", target: p.root, summary: 'opened the project "' + p.name + '"' });
  }

  async function renderTree() {
    tree.innerHTML = "";
    if (!project) {
      const d = document.createElement("div");
      d.className = "cd-empty";
      d.textContent = "No project open.";
      tree.appendChild(d);
      return;
    }
    await renderLevel(tree, ".");
  }

  async function renderLevel(container, path) {
    let r;
    try { r = await host.invoke("tree", { root: project.root, path }); }
    catch (e) {
      const d = document.createElement("div");
      d.className = "cd-empty";
      d.textContent = e.message;
      container.appendChild(d);
      return;
    }
    for (const e of r.entries) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "cd-row";
      row.dataset.path = e.path;
      row.setAttribute("aria-current", String(e.path === openPath));
      const tw = document.createElement("span");
      tw.className = "cd-tw";
      tw.textContent = e.dir ? (expanded.has(e.path) ? "▾" : "▸") : "";
      const nm = document.createElement("span");
      nm.className = "cd-nm";
      nm.textContent = e.name;
      row.append(tw, nm);
      container.appendChild(row);

      if (e.dir) {
        const kids = document.createElement("div");
        kids.className = "cd-kids";
        container.appendChild(kids);
        if (expanded.has(e.path)) renderLevel(kids, e.path);
        row.addEventListener("click", async () => {
          if (expanded.has(e.path)) { expanded.delete(e.path); kids.innerHTML = ""; tw.textContent = "▸"; }
          else { expanded.add(e.path); tw.textContent = "▾"; await renderLevel(kids, e.path); }
        });
      } else {
        row.addEventListener("click", () => openFile(e.path));
      }
    }
  }

  /* Opening a file no longer discards anything: with tabs, the file you were
     editing simply stays open beside the new one. The question moved to
     closeTab, which is now the only place unsaved work can be lost. */
  function confirmDiscard(path) {
    if (!host.confirm) return Promise.resolve(true);
    return host.confirm({ title: "Close without saving?",
                          body: path + " has edits that have not been saved.",
                          confirm: "Close anyway" });
  }

  async function save() {
    const t = activeTab;
    if (!project || !t || t.kind !== "file" || !t.dirty || t.truncated) return;
    const content = editorValue();
    try {
      await host.invoke("write", { root: project.root, path: t.path, content });
      t.saved = content;
      t.text = content;
      t.dirty = false;
      const model = models.get(t.path);
      if (model && !model.isDisposed()) t.savedVersion = model.getAlternativeVersionId();
      renderFileTabs();
      reflectDirty();
      host.observe({ verb: "write", target: t.path, summary: "saved " + t.path });
      /* A save changes what is uncommitted, which is the one number on the
         strip that would otherwise be wrong until the next poll. */
      loadGit();
    } catch (e) {
      /* Leave it dirty: a failed save that reports success is how work is lost. */
      dirtyTag.textContent = "save failed — " + e.message;
    }
  }

  /* ---- the agent ---------------------------------------------------------
     One session per window, created with the project as its cwd and `standard`
     as its preset. cwd is what confines it: the sandbox resolves every path the
     agent's tools touch against that folder. */

  function bubble(cls, text) {
    const d = document.createElement("div");
    d.className = "cd-msg " + cls;
    if (text) d.textContent = text;
    chatPane.appendChild(d);
    chatPane.scrollTop = chatPane.scrollHeight;
    return d;
  }

  async function ensureSession() {
    if (sessionId) return sessionId;
    if (!window.MVDsh) throw new Error("The harness bridge is not loaded.");
    sessionId = await MVDsh.session(winKey, { cwd: project.root, agentPreset: "standard" });
    /* Tell the host which session belongs to which project, so its
       tools/pre-execute gate knows whose writes to stop. */
    await host.invoke("claim", { sessionId, root: project.root });
    return sessionId;
  }

  /* How much of the open file to put in front of the model. Enough for a page,
     short of filling a 32k window with one file. */
  const CONTEXT_CHARS = 12000;

  /**
   * Put the open file in front of the model.
   *
   * A model that emits tool calls as text never gets a tool RESULT back, so it
   * cannot read the file between turns — it is working from memory of what it
   * wrote earlier, and after one edit that memory is wrong. That is why it
   * tried to replace `<style></style>` in a document with no style block, and
   * why the page stopped changing.
   *
   * Handing it the current contents removes the guessing entirely. It also
   * helps a model that CAN call tools, by saving it a read.
   */
  /* ---- the project brief ---------------------------------------------------
     Sent once per session, ahead of the first message.

     Written after watching a turn fail four ways at once. Asked to build a
     Flutter app, the agent proposed `emulator -avd YOUR_AVD_NAME` (the real
     ones are mafesh_api26/api34/pixel), then `cd ~/Desktop/magna_starter`
     (outside the project, so the sandbox refuses it), calling `flutter`
     (not installed on this machine) — and its first command was rejected for
     length, so the folder the second one cd'd into never existed.

     None of that was unknowable. The device rail had every device name on
     screen. The point is that it was on screen for the PERSON, and the agent
     had `tools: []`. Discovering an environment by running commands and reading
     the errors is a slow, expensive way to learn what one cheap call states.
  ------------------------------------------------------------------------- */
  let briefed = false;

  async function projectBrief() {
    if (briefed || !project) return "";
    let e;
    try { e = await host.invoke("env", { root: project.root }); }
    catch { briefed = true; return ""; }
    briefed = true;

    const lines = ["Facts about this machine and this project. Use them instead of guessing:", ""];
    lines.push("Project root: " + e.root);
    lines.push("Writes are confined to that folder. A path outside it is refused by the " +
               "sandbox, not by the command — do not propose one.");
    lines.push("");
    if (e.toolchains) {
      lines.push("Installed: " + (e.toolchains.present.join(", ") || "none of the usual build tools"));
      /* The absent list matters more than the present one. It is the half that
         stops a plan being built on a tool that is not there. */
      lines.push("NOT installed: " + (e.toolchains.absent.join(", ") || "—") +
                 ". Do not write commands that call these; say they are missing instead.");
      lines.push("");
    }
    const ios = (e.devices || []).filter((d) => d.platform === "ios");
    const dro = (e.devices || []).filter((d) => d.platform === "android");
    if (dro.length) {
      lines.push("Android emulators (exact -avd names): " +
                 dro.map((d) => d.avdName + (d.state === "booted" ? " [running]" : "")).join(", "));
    }
    if (ios.length) {
      const booted = ios.filter((d) => d.state === "booted");
      lines.push("iOS simulators: " + ios.length + " available" +
                 (booted.length ? "; booted now: " + booted.map((d) => d.name + " (" + d.udid + ")").join(", ")
                                : "; none booted"));
    }
    if (!ios.length && !dro.length) lines.push("No simulators were found on this machine.");
    lines.push("");
    lines.push("One command per step, and use your write/edit tools for file contents rather " +
               "than shell heredocs — a step over 16000 characters is refused.");
    return lines.join("\n");
  }

  function withOpenFile(text) {
    if (!openPath) return text;
    /* Not when it is already in the tray. Attaching the open file and then
       having this quietly prepend it as well sends the same file twice, pays
       for it twice, and gives the model two copies to reconcile if the editor
       has unsaved edits — they would not be identical. The tray wins, because
       the user put it there on purpose. */
    if (attached.some((a) => a.kind !== "image" && a.path === openPath)) return text;
    const body = editorValue();
    if (!body || body.length > CONTEXT_CHARS) return text;
    return "The file " + openPath + " currently contains:\n\n```\n" + body + "\n```\n\n" +
      "Rewrite the WHOLE file when you change it — do not describe a partial edit.\n\n" + text;
  }

  /* ---- attachments ---------------------------------------------------------
     What the agent gets to look at, chosen deliberately and shown before it is
     sent. Three kinds, and they travel differently:

       file / dir   a PATH. Contents are fetched at SEND time, not at attach
                    time, so a file edited between the two goes over as it is
                    now. Attaching a stale copy of a file you just changed is
                    the exact failure `withOpenFile` was written to fix.
       image        BYTES, base64, carried in the chip itself. A screenshot on
                    the Desktop has no path inside the project, so there is
                    nothing to re-read later — the bytes are all there is.

     Files and folders become one `bundle` text block. Images become one
     `{type:'image'}` block each, and the harness promotes them to durable refs
     before the turn, so the session log stores a reference and never the bytes.
  ------------------------------------------------------------------------- */
  /* Chars of file content per turn. Deliberately below the server's ceiling:
     the conversation itself needs room, and a window filled with attachments
     leaves none. Declared before anything reads it — a `const` is in its
     temporal dead zone until its own line runs, unlike a function. */
  const BUNDLE_BUDGET = 48000;

  const attached = [];
  let attachSeq = 0;
  /* Last measurement from `bundle`, kept so the meter does not re-read the disk
     on every keystroke. Invalidated whenever the tray changes. */
  let sized = null;
  /* {image:true|false|null, contextWindow} for the CURRENT model. `null` means
     unknown, which the harness distinguishes from "no" and so do we. */
  let modelCan = null;

  const IMG_RE = /\.(png|jpe?g|gif|webp)$/i;
  const KB = (n) => (n < 1024 ? n + " B"
    : n < 1024 * 1024 ? Math.round(n / 1024) + " KB"
    : (n / 1024 / 1024).toFixed(1) + " MB");

  function attachedKey(a) { return a.kind + ":" + (a.path || a.name); }

  /** Attached paths that are also open in the editor with unsaved edits. */
  function dirtyAttachments() {
    return attached
      .filter((a) => a.kind === "file" && tabs.some((t) => t.path === a.path && t.dirty))
      .map((a) => a.name);
  }

  function addAttachment(a) {
    /* Attaching the same thing twice is always a mistake and never an
       instruction — the second copy costs budget and says nothing new. */
    if (attached.some((x) => attachedKey(x) === attachedKey(a))) return false;
    a.id = "at" + (++attachSeq);
    attached.push(a);
    sized = null;
    renderTray();
    return true;
  }

  function dropAttachment(id) {
    const i = attached.findIndex((a) => a.id === id);
    if (i < 0) return;
    attached.splice(i, 1);
    sized = null;
    renderTray();
  }

  function renderTray() {
    tray.textContent = "";
    for (const a of attached) {
      const chip = document.createElement("span");
      chip.className = "cd-chip" + (a.kind === "image" ? " img" : "");
      /* An image on a model that cannot see is marked on the chip, so it is
         obvious which attachment is the problem when there are several. */
      if (a.kind === "image" && modelCan && modelCan.image === false) chip.classList.add("blocked");

      if (a.kind === "image") {
        const th = document.createElement("img");
        th.src = "data:" + a.mediaType + ";base64," + a.data;
        th.alt = "";
        chip.appendChild(th);
      } else {
        const k = document.createElement("span");
        k.className = "k";
        k.textContent = a.kind === "dir" ? "▣" : "▤";
        chip.appendChild(k);
      }

      const n = document.createElement("span");
      n.className = "n";
      n.textContent = a.name;
      n.title = a.path || a.name;
      chip.appendChild(n);

      if (a.bytes) {
        const s = document.createElement("span");
        s.className = "s";
        s.textContent = KB(a.bytes);
        chip.appendChild(s);
      }

      const x = document.createElement("button");
      x.type = "button";
      x.textContent = "×";
      x.setAttribute("aria-label", "Remove " + a.name);
      x.addEventListener("click", () => dropAttachment(a.id));
      chip.appendChild(x);
      tray.appendChild(chip);
    }
    refreshMeter();
  }

  /** Ask the harness what the selected model can actually do. */
  async function loadModelCan() {
    const m = window.MVDsh && MVDsh.model;
    if (!m || !m.provider) { modelCan = null; return; }
    try {
      const r = await host.invoke("modelInfo", { models: [{ provider: m.provider, model: m.model }] });
      modelCan = (r.models || [])[0] || null;
    } catch { modelCan = null; }
  }

  /**
   * The exact text a bundle becomes on the wire.
   *
   * One function, used by the meter AND by send, because they were two and they
   * disagreed: send appended the names of every file whose contents did not fit,
   * which the meter never counted, so a tray reported as ~12k tokens went over
   * as ~15k. A meter that is 25% under is worse than no meter.
   *
   * The appendix is also mostly redundant. When a FOLDER is attached, `bundle`'s
   * listing already names every file in it — repeating 301 of those names says
   * nothing new and costs a quarter of the budget. So the names are spelled out
   * only when they appear nowhere else, and otherwise it is a sentence.
   */
  function contextText(b, namesNeeded) {
    let s = "Context the user attached from this project:\n\n" + b.text;
    if (!b.listed.length) return s;
    s += "\n\n" + b.listed.length + " more file" + (b.listed.length === 1 ? "" : "s") +
         " matched but " + (b.listed.length === 1 ? "its contents were" : "their contents were") +
         " not included — the attachment budget filled up. Read " +
         (b.listed.length === 1 ? "it" : "them") + " with your own tools if you need " +
         (b.listed.length === 1 ? "it" : "them") + ".";
    /* Named only when the listing above does not already name them, which is
       the case when individual files were attached rather than a folder. */
    if (namesNeeded) s += "\n" + b.listed.map((p) => "  " + p).join("\n");
    return s;
  }

  /** True when nothing in the tray is a folder, so no listing names the misses. */
  const needsListedNames = () => !attached.some((a) => a.kind === "dir");

  let meterRun = 0;
  async function refreshMeter() {
    const run = ++meterRun;
    const imgs = attached.filter((a) => a.kind === "image");
    const paths = attached.filter((a) => a.kind !== "image");

    if (!attached.length) { meter.textContent = ""; return; }
    meter.textContent = "measuring…";

    if (paths.length && !sized) {
      try {
        sized = await host.invoke("bundle", {
          root: project.root, paths: paths.map((p) => p.path), budget: BUNDLE_BUDGET,
        });
      } catch (e) { sized = { error: e.message }; }
    }
    if (run !== meterRun) return;          /* a newer refresh overtook this one */

    meter.textContent = "";
    const say = (t, cls) => {
      const s = document.createElement("span");
      if (cls) s.className = cls;
      s.textContent = t;
      meter.appendChild(s);
      return s;
    };

    if (sized && sized.error) { say(sized.error, "bad"); return; }

    if (sized) {
      /* Four characters to a token is the usual rule of thumb and it is only
         that — labelled "~" rather than presented as a count, because the real
         number depends on a tokeniser we do not have here.

         Measured on the FINAL text, not on `sized.chars`: the wrapper and the
         appendix are part of what gets sent. */
      const tok = Math.round(contextText(sized, needsListedNames()).length / 4);
      const b = document.createElement("b");
      b.textContent = "~" + (tok >= 1000 ? (tok / 1000).toFixed(1) + "k" : tok) + " tokens";
      meter.appendChild(b);
      say(" of context from " + sized.included.length + " file" +
          (sized.included.length === 1 ? "" : "s"));
      /* The whole reason `bundle` reports three lists. Saying nothing here
         would let a folder go over one tenth read, with no sign of it. */
      if (sized.listed.length) {
        say(" · " + sized.listed.length + " listed by name only (budget full)", "warn");
      }
      if (sized.walkCapped) say(" · the project walk itself was capped", "warn");
      /* `bundle` reads the DISK. A tab with unsaved edits therefore goes over
         as the last saved version — which looks identical in the tray and is
         not what is on screen. Saying so is the difference between the agent
         answering about the wrong code and the user knowing why. */
      const stale = dirtyAttachments();
      if (stale.length) {
        say(" · " + stale.join(", ") + (stale.length === 1 ? " has" : " have") +
            " unsaved edits — the saved version is what will be sent", "warn");
      }
    }

    if (imgs.length) {
      if (sized) say(" · ");
      const wire = imgs.reduce((n, i) => n + (i.bytes || 0), 0);
      say(imgs.length + " image" + (imgs.length === 1 ? "" : "s") + " (" + KB(wire) + ")");
      /* Image token cost is provider-specific — tiles for one, patches for
         another. Guessing a number here would be inventing data, so the count
         and the byte size are what is reported. */
      if (modelCan && modelCan.image === false) {
        say(" — " + (MVDsh.model.label || MVDsh.model.model) + " cannot read images", "bad");
      } else if (modelCan && modelCan.image === null) {
        say(" — unknown whether this model reads images", "warn");
      }
    }
  }

  /** Attach a file or folder from the project by relative path. */
  async function attachPath(rel, kind) {
    if (!project) return;
    const path = rel.replace(/\/+$/, "");
    return addAttachment({
      kind: kind || (rel.endsWith("/") ? "dir" : "file"),
      path,
      /* "." is the project root, and a chip reading "." tells you nothing about
         what you attached. The project's own name does. */
      name: path === "." ? project.name || "this project" : path.split("/").pop() || path,
    });
  }

  /** Attach an image that is already in the browser — pasted, dropped, picked. */
  function attachBlob(file) {
    return new Promise((resolve) => {
      if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) {
        bubble("ai", file.name + " is a " + (file.type || "unknown type") +
               " — a model can read PNG, JPEG, GIF or WebP.");
        return resolve(false);
      }
      const fr = new FileReader();
      fr.onload = () => {
        /* readAsDataURL gives "data:image/png;base64,AAAA…". The wire wants the
           payload only — sending the prefix too is a base64 decode error at the
           provider, several seconds later, with no clue why. */
        const s = String(fr.result);
        const comma = s.indexOf(",");
        resolve(addAttachment({
          kind: "image",
          name: file.name || "pasted image",
          mediaType: file.type,
          data: s.slice(comma + 1),
          bytes: file.size,
        }));
      };
      fr.onerror = () => resolve(false);
      fr.readAsDataURL(file);
    });
  }

  /** Attach an image that lives inside the project — read as bytes server-side. */
  async function attachProjectImage(rel) {
    try {
      const r = await host.invoke("readImage", { root: project.root, path: rel });
      return addAttachment({
        kind: "image", name: rel.split("/").pop(), path: rel,
        mediaType: r.mediaType, data: r.data, bytes: r.bytes,
      });
    } catch (e) { bubble("ai", e.message); return false; }
  }

  /* ---- terminals -----------------------------------------------------------
     One live bash per tab, owned by the agent session this window already
     claimed — which is what fences it to the open project, since the bash
     backend resolves its sandbox from the owning session rather than from the
     cwd we pass.

     Each tab keeps its OWN read offset. A shared offset was the obvious first
     shape and it is wrong: two tabs polling one counter consume each other's
     output, so whichever polls second sees a blank terminal.
  ------------------------------------------------------------------------- */
  const terms = [];                 /* {id, name, offset, text, busy} */
  let termAt = -1;                  /* index of the visible tab */
  let termTimer = 0;

  const termCur = () => terms[termAt] || null;

  function termShow(on) {
    term.classList.toggle("on", on !== false);
    if (term.classList.contains("on")) {
      /* Monaco lays out to its container and does not observe it, so the
         editor keeps its old height until told. */
      if (editor) { try { editor.layout(); } catch { /* disposed */ } }
      if (!terms.length) termNew().catch((e) => flash(e.message));
      else termBox.focus();
    } else if (editor) { try { editor.layout(); } catch { /* disposed */ } }
  }

  async function termNew() {
    if (!project) { flash("open a project first"); return; }
    const sid = await ensureSession();
    const r = await host.invoke("termOpen", {
      root: project.root, sessionId: sid, name: "code-" + (terms.length + 1),
    });
    terms.push({ id: r.id, name: "bash " + (terms.length + 1), offset: 0, text: "", busy: false });
    termAt = terms.length - 1;
    termDrawTabs();
    termDraw();
    termBox.focus();
    termPoll();
  }

  function termDrawTabs() {
    [...termTabs.querySelectorAll(".t")].forEach((b) => b.remove());
    terms.forEach((t, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "t";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(i === termAt));
      b.textContent = t.name;
      b.addEventListener("click", () => { termAt = i; termDrawTabs(); termDraw(); termBox.focus(); });
      termTabs.insertBefore(b, termTabsSp);
    });
  }

  function termDraw() {
    const t = termCur();
    termOut.textContent = t ? t.text : "";
    termOut.scrollTop = termOut.scrollHeight;
    termPrompt.textContent = t && t.busy ? "…" : "$";
    termBox.disabled = !t;
  }

  /* Poll the visible tab only. A background tab that is compiling still
     accumulates output server-side — `termRead` reads from a buffer, so
     nothing is lost by not watching, and watching four tabs at 400 ms would be
     ten requests a second for output nobody is looking at. */
  function termPoll() {
    clearTimeout(termTimer);
    const t = termCur();
    if (!t || !term.classList.contains("on")) return;
    /* `clearTimeout` cancels a SCHEDULED poll; it cannot cancel one already in
       flight. `termRun` calls termPoll to pick the answer up promptly, and if a
       read was already awaiting, both requests carried the same offset — so
       both appended the same bytes and every command echoed twice with its
       output twice. One in-flight read per terminal is the fix. */
    if (t.reading) return;
    t.reading = true;
    host.invoke("termRead", { sessionId: sessionId, id: t.id, offset: t.offset })
      .then((r) => {
        if (r.text) {
          /* The seam reports when our offset pointed at output it has already
             dropped. Silence there would be a gap the user cannot see. */
          if (r.dropped) t.text += "\n[…output above was dropped…]\n";
          t.text = (t.text + stripAnsi(r.text)).slice(-120000);
          t.offset = r.offset;
          if (t === termCur()) termDraw();
        } else if (r.offset > t.offset) { t.offset = r.offset; }
        const wasBusy = t.busy;
        t.busy = !!r.running;
        if (wasBusy !== t.busy && t === termCur()) termDraw();
      })
      .catch(() => { /* a closed terminal simply stops producing */ })
      .finally(() => {
        t.reading = false;
        termTimer = setTimeout(termPoll, t.busy ? 350 : 900);
      });
  }

  /**
   * Turn a PTY byte stream into something a <pre> can show.
   *
   * Not a terminal emulator — no cursor addressing, no scroll regions. What it
   * does handle is the case that actually matters here: build tools that draw
   * a progress line and then rewrite it with a carriage return. Without the CR
   * handling, `npm install` and `gradlew` emit one enormous line containing
   * every intermediate state of their progress bar.
   */
  function stripAnsi(s) {
    const clean = String(s)
      /* Written as \u escapes, never as literal control bytes: an invisible
         0x1b in a source file survives every editor until one of them helpfully
         normalises it away, and then the stripping silently stops working. */
      .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, "")  /* OSC: window titles */
      .replace(/\u001b\[[0-9;?]*[ -\/]*[@-~]/g, "")                     /* CSI: colour, cursor */
      .replace(/\u001b[()][B0UK]/g, "")                                  /* charset selection */
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");     /* other C0 */
    /* Apply carriage returns rather than deleting them: everything before a CR
       on the same line was overwritten, so only the last write survives. */
    return clean.split("\n").map((line) => {
      if (line.indexOf("\r") < 0) return line;
      const parts = line.split("\r");
      return parts[parts.length - 1] || parts[parts.length - 2] || "";
    }).join("\n");
  }

  async function termRun(cmd) {
    const t = termCur();
    if (!t) return;
    /* No local echo. A PTY echoes what you type back through the same stream,
       so printing it here too showed every command twice. The prompt turning
       into "…" is the immediate feedback instead. */
    t.busy = true;
    termDraw();
    try {
      await host.invoke("termSend", { sessionId: sessionId, id: t.id, data: cmd + "\n", waitMs: 1200 });
    } catch (e) {
      t.text += e.message + "\n";
      t.busy = false;
      termDraw();
    }
    termPoll();
  }

  /* ---- the device rail -----------------------------------------------------
     Two sources behind one interface — this Mac, or a remote farm — chosen
     here and passed on every call, so nothing below branches on where a device
     came from.

     The screen is a screenshot feed, not video. Measured on this machine: a
     frame costs about 200 ms end to end and 17 KB, so the ceiling is roughly
     four frames a second. That is fine for "does this look right" and for
     tapping through a flow, and useless for animation — which is why the rate
     is printed under every screen rather than left to be discovered.
  ------------------------------------------------------------------------- */
  let devSource = "local";
  let devSources = [];
  const shown = [];                 /* {id, name, platform, canInput, inputNote,
                                        el, canvas, timer, w, h, ms, fails} */

  /* Three a second when it can keep up. Deliberately below the ~4.8 fps the
     measurements allow: leaving headroom keeps the frame requests from
     stacking up behind each other when the simulator is busy rendering. */
  const FRAME_MS = 330;

  async function railInit() {
    try {
      const r = await host.invoke("deviceSources", {});
      devSources = r.sources || [];
    } catch { devSources = []; }
    railDrawSources();
    railList();
  }

  function railDrawSources() {
    railSrc.textContent = "";
    for (const s of devSources) {
      const b = mk(s.name);
      b.setAttribute("aria-pressed", String(s.kind === devSource));
      /* A source that cannot answer is shown and disabled, with its reason on
         hover. Hiding it would make "remote simulators" look unplanned rather
         than unfinished. */
      if (!s.ready) {
        b.disabled = true;
        b.title = s.reason || "not available on this machine";
      }
      b.addEventListener("click", () => {
        if (s.kind === devSource) return;
        devSource = s.kind;
        /* Every open screen belongs to the old source. Stop them before the
           list changes or their loops keep polling ids that no longer exist. */
        while (shown.length) closeDevice(shown[0].id);
        railDrawSources();
        railList();
      });
      railSrc.appendChild(b);
    }
  }

  let devKnown = [];
  async function railList() {
    try {
      const r = await host.invoke("deviceList", { source: devSource });
      devKnown = r.devices || [];
    } catch (e) {
      devKnown = [];
      railBody.textContent = "";
      const p = document.createElement("div");
      p.className = "cd-empty";
      p.textContent = e.message;
      railBody.appendChild(p);
      return;
    }
    railDraw();
  }

  function railDraw() {
    /* Only the empty state is drawn here. A live screen must NOT be rebuilt on
       every list refresh — replacing the canvas would restart its loop and
       flash the picture black once a second. */
    [...railBody.querySelectorAll(".cd-empty")].forEach((n) => n.remove());
    if (shown.length) return;
    const p = document.createElement("div");
    p.className = "cd-empty";
    const src = devSources.find((s) => s.kind === devSource);
    if (src && !src.ready) p.textContent = src.reason || "This source is not available.";
    else if (!devKnown.length) p.textContent = "No simulators found on this Mac.";
    else p.textContent = devKnown.length + " device" + (devKnown.length === 1 ? "" : "s") +
                         " available. Press ＋ to show one.";
    railBody.appendChild(p);
  }

  function pickDevice() {
    if (!devKnown.length) { flash("no devices found"); return; }
    const opts = devKnown
      .filter((d) => !shown.some((s) => s.id === d.id))
      .slice(0, 14)
      .map((d) => [
        (d.platform === "ios" ? "" : "▣ ") + d.name +
          (d.state === "booted" ? "  ·  running" : ""),
        () => openDevice(d),
      ]);
    if (!opts.length) { flash("every device is already shown"); return; }
    popMenu(bRailAdd, opts);
  }

  async function openDevice(d) {
    if (shown.some((s) => s.id === d.id)) return;

    const el = document.createElement("div");
    el.className = "cd-dev";

    const label = document.createElement("div");
    label.className = "cd-dl";
    const dot = document.createElement("span");
    dot.className = "dot" + (d.state === "booted" ? " live" : "");
    const nm = document.createElement("span");
    nm.className = "nm";
    nm.textContent = d.name;
    const bClose = mk("×");
    bClose.title = "Stop showing this device";
    label.append(dot, nm, bClose);

    const canvas = document.createElement("canvas");
    canvas.className = "cd-screen " + (d.canInput ? "tappable" : "view");
    canvas.title = d.canInput ? "Click to tap" : (d.inputNote || "view only");

    const fps = document.createElement("div");
    fps.className = "cd-fps";

    el.append(label, canvas, fps);
    railBody.appendChild(el);

    const rec = { ...d, el, canvas, fps, dot, timer: 0, w: 0, h: 0, fails: 0, stopped: false };
    shown.push(rec);
    railDraw();

    bClose.addEventListener("click", () => closeDevice(d.id));
    canvas.addEventListener("click", (e) => tapDevice(rec, e));

    if (d.state !== "booted") {
      note(rec, "starting…");
      try { await host.invoke("deviceBoot", { source: devSource, id: d.id }); }
      catch (err) { note(rec, err.message, true); return; }
      /* Wait for READY, not for the boot call to return. An AVD answers adb
         long before its launcher is up, and capturing in between returns
         nothing — which the rail used to render as "waiting for the device…"
         forever, with no way to tell a slow boot from a dead one. `bootStatus`
         distinguishes booting / ready / failed, and a failure carries the
         emulator's own FATAL line. */
      const readyOrDead = await (async () => {
        for (let i = 0; i < 60; i++) {
          if (rec.stopped) return null;
          let s;
          try { s = await host.invoke("deviceBootStatus", { source: devSource, id: d.id }); }
          catch { s = null; }
          if (s && s.state === "ready") return s;
          if (s && s.state === "failed") { note(rec, s.detail || "the device failed to start", true); return null; }
          note(rec, (s && s.detail) || "starting…  " + (i * 3) + "s");
          await new Promise((r) => setTimeout(r, 3000));
        }
        note(rec, "gave up after 3 minutes — check the emulator log", true);
        return null;
      })();
      if (!readyOrDead) return;
      rec.canInput = readyOrDead.canInput !== undefined ? readyOrDead.canInput : rec.canInput;
    }
    frameLoop(rec);
  }

  function closeDevice(id) {
    const i = shown.findIndex((s) => s.id === id);
    if (i < 0) return;
    const rec = shown[i];
    rec.stopped = true;
    clearTimeout(rec.timer);
    rec.el.remove();
    shown.splice(i, 1);
    railDraw();
  }

  function note(rec, text, bad) {
    rec.fps.textContent = "";
    const s = document.createElement("span");
    if (bad) s.className = "warn";
    s.textContent = text;
    rec.fps.appendChild(s);
  }

  async function frameLoop(rec) {
    if (rec.stopped) return;
    const t0 = Date.now();
    try {
      /* Ask for roughly the width the canvas actually occupies. Requesting
         420 px into a 200 px column pays for pixels nobody sees. */
      const want = Math.round((rec.canvas.clientWidth || 200) * (window.devicePixelRatio || 1));
      const f = await host.invoke("deviceFrame", { source: devSource, id: rec.id, width: want });
      if (rec.stopped) return;
      rec.fails = 0;
      rec.w = f.width; rec.h = f.height;
      await paintFrame(rec, f);
      const round = Date.now() - t0;
      rec.dot.classList.add("live");
      note(rec, Math.round(1000 / Math.max(round, 1) * 10) / 10 + " fps · " +
                f.width + "×" + f.height + (rec.canInput ? "" : " · view only"));
    } catch (e) {
      if (rec.stopped) return;
      rec.fails++;
      rec.dot.classList.remove("live");
      /* An emulator that is still booting fails every frame for a minute. Say
         what is happening rather than stopping — but give up eventually, so a
         device that will never answer is not polled forever. */
      note(rec, rec.fails > 20 ? "gave up: " + e.message : "waiting for the device…", true);
      if (rec.fails > 20) return;
    }
    const wait = Math.max(FRAME_MS - (Date.now() - t0), 60);
    rec.timer = setTimeout(() => frameLoop(rec), rec.fails ? 1500 : wait);
  }

  function paintFrame(rec, f) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        /* Size the canvas to the IMAGE, and let CSS scale it down. Painting a
           1206-wide frame into a 200-wide canvas without this stretches it to
           whatever the canvas last was. */
        rec.canvas.width = img.naturalWidth;
        rec.canvas.height = img.naturalHeight;
        rec.canvas.style.aspectRatio = img.naturalWidth + "/" + img.naturalHeight;
        rec.canvas.getContext("2d").drawImage(img, 0, 0);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = "data:" + f.mediaType + ";base64," + f.data;
    });
  }

  async function tapDevice(rec, e) {
    if (!rec.canInput) { flash(rec.inputNote || "this device is view only"); return; }
    const r = rec.canvas.getBoundingClientRect();
    if (!r.width || !rec.w) return;
    /* From CSS pixels on screen back to DEVICE pixels. The frame reports the
       original dimensions rather than the downscaled ones precisely so this
       ratio is right — scaling against the resized copy would land every tap
       at a fraction of where it was aimed. */
    const x = Math.round((e.clientX - r.left) / r.width * rec.w);
    const y = Math.round((e.clientY - r.top) / r.height * rec.h);
    try { await host.invoke("deviceTap", { source: devSource, id: rec.id, x, y }); }
    catch (err) { flash(err.message); }
  }

  /** Put text at the caret. Used by the ＋ menu to start an @ mention. */
  function insertAt(s) {
    const a = askBox.selectionStart, b = askBox.selectionEnd;
    askBox.value = askBox.value.slice(0, a) + s + askBox.value.slice(b);
    askBox.selectionStart = askBox.selectionEnd = a + s.length;
  }

  /**
   * A small menu anchored under a button.
   *
   * Not a <select> and not a modal: this is four verbs, one of which opens the
   * OS file chooser. A modal for that would be a dialog to open a dialog.
   */
  function popMenu(anchor, opts) {
    const old = side.querySelector(".cd-menu");
    if (old) old.remove();
    const m = document.createElement("div");
    m.className = "cd-ment cd-menu";
    m.setAttribute("role", "menu");
    for (const [label, fn] of opts) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "r";
      b.textContent = label;
      b.addEventListener("click", () => { m.remove(); fn(); });
      m.appendChild(b);
    }
    ask.appendChild(m);
    const away = (e) => {
      if (m.contains(e.target) || e.target === anchor) return;
      m.remove(); document.removeEventListener("mousedown", away, true);
    };
    /* Registered on the next frame: the click that OPENED the menu is still
       propagating, and would close it again immediately. */
    setTimeout(() => document.addEventListener("mousedown", away, true), 0);
  }

  /* ---- @ mention -----------------------------------------------------------
     Type @ and part of a filename to attach it. The same `find` command the
     go-to-file palette uses, so the matching behaves identically in both
     places rather than being two fuzzy matchers that disagree.

     The @token is REMOVED from the message when a file is picked, because the
     file becomes a chip. Leaving "@src/main.py" in the text as well would send
     the path twice — once as a word and once as 400 lines of content. */
  let mentItems = [], mentAt = -1, mentSel = 0, mentTimer = 0;

  const mentOpen = () => !ment.hidden;
  function mentClose() { ment.hidden = true; mentItems = []; mentAt = -1; }

  function mentScan() {
    clearTimeout(mentTimer);
    if (!project) return mentClose();
    const caret = askBox.selectionStart;
    const before = askBox.value.slice(0, caret);
    /* @ at a word boundary only, so an email address in a sentence does not
       open a file picker. */
    const m = /(^|\s)@([^\s@]*)$/.exec(before);
    if (!m) return mentClose();
    mentAt = caret - m[2].length - 1;
    mentTimer = setTimeout(() => mentFill(m[2]), 90);
  }

  async function mentFill(q) {
    let files = [];
    try {
      const r = await host.invoke("find", { root: project.root, q, limit: 8 });
      files = r.files || [];
    } catch { return mentClose(); }

    ment.textContent = "";
    mentItems = files;
    mentSel = 0;
    if (!files.length) {
      const h = document.createElement("div");
      h.className = "hint";
      h.textContent = q ? "No file matches “" + q + "”" : "Type part of a file name";
      ment.appendChild(h);
      ment.hidden = false;
      return;
    }
    files.forEach((p, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "r";
      b.setAttribute("role", "option");
      b.setAttribute("aria-selected", String(i === 0));
      const n = document.createElement("span");
      n.textContent = p;
      b.appendChild(n);
      if (IMG_RE.test(p)) {
        const k = document.createElement("span");
        k.className = "k";
        k.textContent = "image";
        b.appendChild(k);
      }
      b.addEventListener("mousedown", (e) => { e.preventDefault(); mentPick(i); });
      ment.appendChild(b);
    });
    const h = document.createElement("div");
    h.className = "hint";
    h.textContent = "↑↓ to choose · Enter to attach · Esc to dismiss";
    ment.appendChild(h);
    ment.hidden = false;
  }

  function mentMark() {
    [...ment.querySelectorAll(".r")].forEach((b, i) => {
      b.setAttribute("aria-selected", String(i === mentSel));
      if (i === mentSel) b.scrollIntoView({ block: "nearest" });
    });
  }

  async function mentPick(i) {
    const rel = mentItems[i];
    if (!rel) return;
    const caret = askBox.selectionStart;
    /* Cut the @token out before attaching, so the message reads as a sentence
       and the file arrives as content. */
    askBox.value = askBox.value.slice(0, mentAt) + askBox.value.slice(caret);
    askBox.selectionStart = askBox.selectionEnd = mentAt;
    mentClose();
    askBox.focus();
    /* An image mention attaches as a PICTURE, not as text. Bundling a PNG
       through the text path is how you get 400 KB of replacement characters
       in the prompt. */
    if (IMG_RE.test(rel)) await attachProjectImage(rel);
    else await attachPath(rel, "file");
  }

  /** @returns true when the mention list consumed the key. */
  function mentKey(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); mentSel = Math.min(mentSel + 1, mentItems.length - 1); mentMark(); return true; }
    if (e.key === "ArrowUp")   { e.preventDefault(); mentSel = Math.max(mentSel - 1, 0); mentMark(); return true; }
    if (e.key === "Escape")    { e.preventDefault(); mentClose(); return true; }
    if ((e.key === "Enter" || e.key === "Tab") && mentItems.length) {
      e.preventDefault(); mentPick(mentSel); return true;
    }
    return false;
  }

  async function send() {
    const text = askBox.value.trim();
    if ((!text && !attached.length) || busy) return;
    if (!project) { bubble("ai", "Open a project first — the agent works inside one folder."); return; }

    /* Refuse a picture the model provably cannot read, HERE, with the reason
       and the fix. The alternative is a MODEL_DOES_NOT_SUPPORT_IMAGES several
       seconds later, after the prompt has been cleared and the tray emptied,
       which reads as "attachments are broken" rather than "this model is text
       only". `null` is unknown and is allowed through — refusing on unknown
       would block every model whose adapter simply declares nothing. */
    const imgs = attached.filter((a) => a.kind === "image");
    if (imgs.length) {
      await loadModelCan();
      if (modelCan && modelCan.image === false) {
        renderTray();
        bubble("ai", (MVDsh.model.label || MVDsh.model.model) + " cannot read images — it is a " +
               "text-only model, so the " + imgs.length + " attached picture" +
               (imgs.length === 1 ? "" : "s") + " would be dropped. Pick a model that reads " +
               "images from the menubar, then send again. Your message and attachments are kept.");
        return;
      }
    }

    askBox.value = "";
    busy = true; bSend.disabled = true;

    /* Show what was sent, not just what was typed — a turn whose real content
       was four files and a screenshot should not read back as one sentence. */
    bubble("me", text + (attached.length
      ? "\n\n" + attached.map((a) => (a.kind === "image" ? "🖼 " : a.kind === "dir" ? "▣ " : "▤ ") +
          (a.path || a.name)).join("\n")
      : ""));
    const out = bubble("ai");
    const think = document.createElement("div");
    think.className = "think";
    think.textContent = "thinking…";
    out.appendChild(think);
    try {
      await ensureSession();

      /* Build the turn. Order is deliberate: the brief, then context, then
         pictures, then the instruction last, so the thing being asked is the
         most recent text the model sees rather than being buried under 40k
         characters of files. */
      const blocks = [];
      const brief = await projectBrief();
      if (brief) blocks.push({ type: "text", text: brief });
      const paths = attached.filter((a) => a.kind !== "image").map((a) => a.path);
      if (paths.length) {
        /* Re-bundled at send time even when the meter already measured it: the
           file may have changed since it was attached, including by the agent's
           own last turn. */
        const b = await host.invoke("bundle", {
          root: project.root, paths, budget: BUNDLE_BUDGET,
        });
        /* Tell the MODEL what was withheld too. Without it, the model reasons
           about a folder it has seen part of while believing it has seen all
           of it — and reports something as missing when it was merely not sent.
           Same function the meter measured, so the two cannot drift. */
        blocks.push({ type: "text", text: contextText(b, needsListedNames()) });
      }
      for (const im of imgs) {
        blocks.push({ type: "image", mediaType: im.mediaType, data: im.data });
      }
      blocks.push({ type: "text", text: withOpenFile(text) });

      /* Cleared only once the turn is built and about to go. Clearing earlier
         loses the attachments if bundling throws. */
      attached.length = 0; sized = null; renderTray();

      await MVDsh.send(winKey, blocks, out, () => {
        busy = false; bSend.disabled = false;
        /* The agent may have changed files under us. */
        refreshOpenFiles();
        renderTree();
        loadGit();
        /* …or it may have described the change instead of making it. Read the
           finished reply and offer anything it meant to write. */
        offerRepairs(out.textContent || "").catch(() => {});
      }, () => { chatPane.scrollTop = chatPane.scrollHeight; },
      { cwd: project.root, agentPreset: "standard" });
    } catch (e) {
      think.remove();
      const err = document.createElement("div");
      err.className = "mv-err";
      err.textContent = e.message;
      out.appendChild(err);
      busy = false; bSend.disabled = false;
    }
  }

  /**
   * Re-read every open file the user has not edited.
   *
   * All of them, not just the visible one: the agent works across a project,
   * and a tab you switch back to twenty seconds later showing the pre-edit text
   * is worse than no tab at all — you would edit the stale copy and save it
   * over the agent's work. A tab with unsaved edits is left strictly alone,
   * because overwriting those is the one unrecoverable outcome here.
   */
  async function refreshOpenFiles() {
    if (!project) return;
    for (const t of tabs.slice()) {
      if (t.kind !== "file" || t.dirty) continue;
      try {
        const r = await host.invoke("read", { root: project.root, path: t.path });
        if (r.content === t.saved) continue;
        t.saved = r.content;
        t.text = r.content;
        t.truncated = !!r.truncated;
        const model = models.get(t.path);
        if (model && !model.isDisposed()) {
          model.setValue(r.content);
          t.savedVersion = model.getAlternativeVersionId();
        } else if (textarea && t === activeTab) {
          textarea.value = r.content;
        }
      } catch { /* deleted under us; the tree re-render will show that */ }
    }
    /* A diff tab is a snapshot of two sides — redraw the one on screen. */
    if (activeTab && activeTab.kind === "diff") showDiffTab(activeTab, true);
    reflectDirty();
  }

  /* ---- watching what the agent does --------------------------------------
     Tool calls arrive on the same event mux the chat stream uses. A write or an
     edit is shown as a diff before it happens, because the loop appends the
     tool/call frame BEFORE the approval gate resolves.

     Approving is deliberately NOT done here. The gate in lib/index.js returns
     {kind:"ask"}, which routes to the harness's approval service and surfaces
     in the desktop's own approval bar — the same place every other gated action
     on this desktop is decided. A second Approve button here would be a second
     consent UI that can disagree with the first. */
  const offEvents = window.MVDsh ? MVDsh.on((kind, p) => {
    if (kind !== "session/event" || !sessionId || p.sessionId !== sessionId) return;
    const e = p.event;
    if (!e) return;
    const d = e.data || {};

    if (e.type === "tool/call") {
      /* Only a label. The ARGUMENTS are deliberately not read from here: the
         event's arg field is not reliably `args`, and reading it anyway is what
         put "(unknown file)" on a diff card and then threw ENOENT when the
         Open button used it. The host has `exec.arguments` for certain, so the
         diff comes from `pending` below instead. */
      const name = d.name || d.toolName || "";
      if (name && WRITING_TOOLS.indexOf(name) < 0) {
        const t = document.createElement("div");
        t.className = "cd-tool";
        t.textContent = name;
        chatPane.appendChild(t);
        chatPane.scrollTop = chatPane.scrollHeight;
      }
      /* A tool call ends the assistant's current sentence. Without this break
         the next message runs straight into the last one — which is why the
         reply read "…understand theThe folder is empty. Let me build theThe
         write was rejected…". */
      breakStream();
    }

    if (e.type === "approval/asked") { loadPending(); }
    if (e.type === "approval/decided") {
      setTimeout(() => { renderTree(); refreshOpenFiles(); loadGit(); loadHistory(); }, 400);
    }
  }) : () => {};

  /* ---- models that describe a tool call instead of making one ------------
     Qwen2.5-Coder does this, and it is not a configuration mistake: asked to
     write a file with a `write` tool available, it replies with

         ```json
         {"name": "write", "arguments": {"file_path": "index.html", …}}
         ```

     as ordinary text, and `finish_reason` is "stop" with no `tool_calls`.
     Verified against both 14B and 32B, on Ollama's native /api/chat AND its
     OpenAI-compatible /v1/chat/completions — so it is the model, not the
     transport, and no setting fixes it.

     The harness cannot act on that, correctly: text is text. But the intent is
     unambiguous and the alternative is a local model that can never edit a
     file. So we read it back out and offer it as a change — through the SAME
     card, the same diff and the same Accept/Reject as a real tool call. It is
     never applied silently, and it is marked as a repair so you can see that
     the model did not actually call anything. */
  function parseTextToolCalls(text) {
    const out = [];
    if (!text || text.indexOf('"name"') < 0) return out;
    /* Fenced blocks first, then a bare object — models emit both. */
    const blocks = [];
    const fence = /```(?:json)?\s*([\s\S]*?)```/g;
    let m;
    while ((m = fence.exec(text))) blocks.push(m[1]);
    if (!blocks.length) {
      const first = text.indexOf("{"), last = text.lastIndexOf("}");
      if (first >= 0 && last > first) blocks.push(text.slice(first, last + 1));
    }
    for (const b of blocks) {
      let o;
      try { o = JSON.parse(b.trim()); } catch { continue; }
      for (const c of Array.isArray(o) ? o : [o]) {
        const name = c && (c.name || c.tool || c.function);
        const a = (c && (c.arguments || c.args || c.parameters)) || {};
        if (!name || WRITING_TOOLS.indexOf(String(name)) < 0) continue;
        const path = a.file_path || a.path || a.file;
        if (typeof path !== "string") continue;

        /* Two different calls wearing one name. `write` carries the whole file;
           `edit` carries a search and a replacement, and the model spells those
           old_string/new_string as often as old_str/new_str. Accepting only
           `content` meant every edit failed the type check and was dropped
           without a word — the file was written once and then never changed
           again, which is exactly what it looked like. */
        if (typeof a.content === "string") {
          out.push({ toolName: String(name), path, content: a.content });
          continue;
        }
        const oldString = a.old_string != null ? a.old_string : a.old_str;
        const newString = a.new_string != null ? a.new_string : a.new_str;
        if (typeof oldString === "string" && typeof newString === "string") {
          out.push({ toolName: String(name), path, oldString, newString });
        }
      }
    }
    return out;
  }

  /**
   * Shell steps the model wrote as prose.
   *
   * Asked to scaffold a project, a model that cannot call tools answers with a
   * numbered recipe — ```bash blocks holding `mkdir`, `npx react-native init`
   * and so on. Every command is correct and none of them run, so the user is
   * expected to retype them into a terminal, which is the thing this app exists
   * to avoid.
   *
   * These are offered, never run. The card shows the exact command line and
   * waits, because a shell command can do anything and — unlike a diff — you
   * cannot always tell what it will do by looking. Consecutive lines in one
   * block are kept together: `cd x` followed by `npm init` is one step, and
   * splitting them would run the second in the wrong directory.
   */
  function parseShellBlocks(text) {
    const out = [];
    if (!text) return out;
    const fence = /```(?:bash|sh|shell|zsh|console|terminal)\s*\n([\s\S]*?)```/g;
    let m;
    while ((m = fence.exec(text))) {
      const lines = m[1].split("\n")
        .map((l) => l.trim())
        /* Comments dropped FIRST. `#` is also the root prompt, and stripping it
           as one turned "# for Android" into the command "for Android" — a
           comment promoted to a shell syntax error. Only `$` and `>` are
           treated as prompts, which is what these recipes actually use. */
        .filter((l) => l && !l.startsWith("#"))
        .map((l) => l.replace(/^[$>]\s+/, "").trim())
        .filter(Boolean);
      if (lines.length) out.push(lines.join("\n"));
    }
    return out;
  }

  async function offerShellBlocks(text) {
    if (!project) return;
    for (const command of parseShellBlocks(text)) renderCommand(command);
  }

  function renderCommand(command) {
    const box = document.createElement("div");
    box.className = "cd-diff repair";

    const head = document.createElement("div");
    head.className = "cd-dh";
    const label = document.createElement("span");
    label.textContent = "shell  in " + project.name;
    const s = document.createElement("span");
    s.className = "cd-sp";
    const tag = document.createElement("span");
    tag.className = "cd-badge";
    tag.textContent = "described, not called";
    head.append(label, s, tag);
    box.appendChild(head);

    const why = document.createElement("div");
    why.className = "cd-why";
    why.textContent = "The model wrote these steps out instead of running them. " +
      "They will run in " + project.root + " and nowhere above it.";
    box.appendChild(why);

    const pre = document.createElement("pre");
    pre.className = "cd-dtext cd-cmd";
    pre.textContent = command;
    box.appendChild(pre);

    const outBox = document.createElement("pre");
    outBox.className = "cd-dtext";
    outBox.style.display = "none";
    box.appendChild(outBox);

    const bar = document.createElement("div");
    bar.className = "cd-gate";
    const sp2 = document.createElement("span");
    sp2.className = "cd-sp";
    const no = mk("Discard", "danger");
    const yes = mk("Run", "primary");
    bar.append(sp2, no, yes);

    no.addEventListener("click", () => {
      box.remove();
      gateBadge(diffPane.querySelectorAll(".cd-diff").length);
    });
    yes.addEventListener("click", async () => {
      yes.disabled = no.disabled = true;
      why.textContent = "Running…";
      try {
        const r = await host.invoke("run", { root: project.root, command });
        outBox.style.display = "";
        /* Both streams, and the exit code. A command that "worked" with a
           non-zero exit is the most common way this goes quietly wrong. */
        outBox.textContent =
          (r.stdout || "") + (r.stderr ? "\n" + r.stderr : "") +
          "\n\nexit " + r.exitCode + (r.timedOut ? "  (timed out)" : "") +
          (r.sandbox && r.sandbox.denied ? "  — the sandbox denied a file effect" : "");
        why.textContent = r.exitCode === 0 ? "Finished." : "Exited " + r.exitCode + ".";
        yes.textContent = "Run again";
        yes.disabled = no.disabled = false;
        await renderTree();
      } catch (e) {
        why.textContent = e.message;
        yes.disabled = no.disabled = false;
      }
    });

    box.appendChild(bar);
    diffPane.appendChild(box);
    gateBadge(diffPane.querySelectorAll(".cd-diff").length);
    selectTab("changes");
  }

  async function offerRepairs(text) {
    await offerShellBlocks(text);
    const calls = parseTextToolCalls(text);
    if (!calls.length || !project) return;
    for (const c of calls) {
      /* The model usually gives a path relative to the project; an absolute one
         inside the project is fine too. Anything outside is refused by the host
         regardless — this only decides what to show. */
      const rel = c.path.replace(project.root + "/", "").replace(/^\/+/, "");
      let oldText = "";
      try {
        const r = await host.invoke("read", { root: project.root, path: rel });
        oldText = r.content;
      } catch { oldText = ""; }

      /* A whole-file write needs no resolving. */
      if (typeof c.content === "string") {
        renderRepair({ ...c, path: rel, oldText });
        continue;
      }

      /* An edit has to be applied against what is actually on disk, and it can
         legitimately fail. The model works blind — it cannot read the file
         between turns — so it guesses at an anchor and is often wrong: it tried
         to replace `<style></style>` in a document that had no style block at
         all. Saying so is the whole value here; silently doing nothing is what
         made the page stop changing. */
      const at = oldText.indexOf(c.oldString);
      if (at < 0) {
        renderRepair({
          toolName: c.toolName, path: rel, oldText,
          failed: 'The text it wanted to replace is not in ' + rel + ".",
          detail: c.oldString,
        });
        continue;
      }
      if (oldText.indexOf(c.oldString, at + 1) >= 0) {
        renderRepair({
          toolName: c.toolName, path: rel, oldText,
          failed: "That text appears more than once in " + rel + ", so there is no single place to put it.",
          detail: c.oldString,
        });
        continue;
      }
      /* Sliced rather than String.replace: a `$` in the replacement is special
         to replace() and would be eaten — CSS and templates are full of them. */
      const content = oldText.slice(0, at) + c.newString + oldText.slice(at + c.oldString.length);
      renderRepair({ toolName: c.toolName, path: rel, oldText, content });
    }
    gateBadge(diffPane.querySelectorAll(".cd-diff").length);
    selectTab("changes");
  }

  function renderRepair(p) {
    const box = document.createElement("div");
    box.className = "cd-diff repair";

    const head = document.createElement("div");
    head.className = "cd-dh";
    const label = document.createElement("span");
    label.textContent = p.toolName + "  " + p.path;
    const s = document.createElement("span");
    s.className = "cd-sp";
    const tag = document.createElement("span");
    tag.className = "cd-badge";
    tag.textContent = p.badge || "described, not called";
    head.append(label, s, tag);
    box.appendChild(head);

    const why = document.createElement("div");
    why.className = "cd-why";
    box.appendChild(why);

    /* An edit that cannot be applied. Shown rather than swallowed: the model
       cannot read the file between turns, so a wrong anchor is a normal
       outcome, and the useful thing is to say which text it was looking for. */
    if (p.failed) {
      why.textContent = p.failed + " Nothing was changed.";
      const pre = document.createElement("pre");
      pre.className = "cd-dtext";
      pre.textContent = "it looked for:\n\n" + String(p.detail || "").slice(0, 1200);
      box.appendChild(pre);

      const bar0 = document.createElement("div");
      bar0.className = "cd-gate";
      const sp0 = document.createElement("span");
      sp0.className = "cd-sp";
      const dismiss = mk("Dismiss");
      /* The fix for a wrong anchor is to let the model see the file, which is
         what this does — the next turn carries the real contents. */
      const retry = mk("Show it the file", "primary");
      dismiss.addEventListener("click", () => {
        box.remove();
        gateBadge(diffPane.querySelectorAll(".cd-diff").length);
      });
      retry.addEventListener("click", async () => {
        box.remove();
        gateBadge(diffPane.querySelectorAll(".cd-diff").length);
        await openFile(p.path);
        selectTab("chat");
        askBox.value = "Here is the current " + p.path + ". Rewrite the whole file with the change I asked for.";
        askBox.focus();
      });
      bar0.append(sp0, dismiss, retry);
      box.appendChild(bar0);
      diffPane.appendChild(box);
      return;
    }

    why.textContent = p.why ||
      (MVDsh && MVDsh.model && MVDsh.model.label
        ? MVDsh.model.label + " wrote this out as text instead of calling the tool. Apply it?"
        : "The model wrote this out as text instead of calling the tool. Apply it?");

    const holder = document.createElement("div");
    holder.className = "cd-dbox";
    box.appendChild(holder);
    showDiffInto(holder, box, p.path, p.oldText || "", p.content);

    const bar = document.createElement("div");
    bar.className = "cd-gate";
    const spacer = document.createElement("span");
    spacer.className = "cd-sp";
    const yes = mk("Apply", "primary");
    const no = mk("Discard", "danger");
    bar.append(spacer, no, yes);

    no.addEventListener("click", () => {
      box.remove();
      gateBadge(diffPane.querySelectorAll(".cd-diff").length);
    });
    yes.addEventListener("click", async () => {
      yes.disabled = no.disabled = true;
      try {
        /* A proposal built by splicing into a snapshot is only valid while the
           FILE ON DISK is the one it was built over. If that moved underneath
           it — the agent's own edit landing, an external tool — applying would
           silently revert whatever happened in between.
           Compared against `diskBase`, not against `oldText`: oldText is the
           editor's buffer, which legitimately differs from disk the whole time
           you have unsaved edits. Comparing to that made every inline edit on
           an unsaved file refuse itself. */
        if (p.diskBase != null) {
          const now = await host.invoke("read", { root: project.root, path: p.path });
          if (now.content !== p.diskBase) {
            why.textContent = p.path + " has changed since this was proposed, so applying it " +
                              "would undo that change. Select the code again and re-ask.";
            no.disabled = false;
            return;
          }
        }
        await host.invoke("write", {
          root: project.root, path: p.path, content: p.content,
          via: p.toolName === "inline edit" ? "an inline edit" : "a repaired " + p.toolName + " call",
        });
        host.observe({ verb: "write", target: p.path, summary: "applied " + p.path + " from the model's reply" });
        box.remove();
        gateBadge(diffPane.querySelectorAll(".cd-diff").length);
        const t = document.createElement("div");
        t.className = "cd-tool gate";
        t.textContent = "Applied — " + p.path + " written.";
        chatPane.appendChild(t);
        /* The tab now matches disk — including any unsaved edits the proposal
           was spliced into, which this write has just saved. Without saying so,
           the tab keeps its dirty dot over content that IS on disk, and the
           next refresh skips it precisely because it looks dirty. */
        adoptWrite(p.path, p.content);
        await renderTree();
        await openFile(p.path);
        await refreshOpenFiles();
        loadGit();
        loadHistory();
      } catch (e) {
        yes.disabled = no.disabled = false;
        why.textContent = e.message;
      }
    });

    box.appendChild(bar);
    diffPane.appendChild(box);
  }

  /** End the current streamed paragraph, so the next one starts on its own line. */
  function breakStream() {
    const streams = chatPane.querySelectorAll(".mv-stream");
    const last = streams[streams.length - 1];
    if (last && last.textContent && !/\n\n$/.test(last.textContent)) {
      last.appendChild(document.createTextNode("\n\n"));
    }
  }

  /* ---- what is waiting on you --------------------------------------------
     Rendered from the host's own record of the call, not from the event
     stream. Accept and Reject are the whole point: without an answerer the
     harness's approval service is fail-closed, so every request was rejected
     before it could be shown. */
  async function loadPending() {
    if (!sessionId) return;
    let r;
    try { r = await host.invoke("pending", { sessionId }); }
    catch { return; }
    const asks = r.asks || [];
    /* Only the ask cards. This used to empty the whole panel, which also threw
       away any proposal sitting beside them — an inline edit or a repaired tool
       call the user had not answered yet vanished the moment the agent asked
       about something else. */
    for (const old of diffPane.querySelectorAll(".cd-diff.ask")) old.remove();
    for (const a of asks) renderAsk(a);
    gateBadge(diffPane.querySelectorAll(".cd-diff").length);
    if (asks.length) selectTab("changes");
  }

  function gateBadge(n) {
    tChanges.textContent = n ? "Changes · " + n : "Changes";
    tChanges.classList.toggle("hot", !!n);
  }

  function renderAsk(a) {
    const box = document.createElement("div");
    /* Marked so loadPending can replace these without touching the proposals
       that share the panel with them. */
    box.className = "cd-diff ask";

    const head = document.createElement("div");
    head.className = "cd-dh";
    const label = document.createElement("span");
    label.textContent = a.toolName + "  " + a.path.replace(/^.*\//, "");
    const s = document.createElement("span");
    s.className = "cd-sp";
    head.append(label, s);
    box.appendChild(head);

    const why = document.createElement("div");
    why.className = "cd-why";
    why.textContent = a.reason || "The agent wants to change this file.";
    box.appendChild(why);

    /* A command is approved by reading it, so it is shown exactly as it will
       run — never trimmed to one line and never summarised. */
    if (a.command) {
      label.textContent = a.toolName + "  in " + (project ? project.name : "this project");
      const pre = document.createElement("pre");
      pre.className = "cd-dtext cd-cmd";
      pre.textContent = a.command;
      box.appendChild(pre);
    } else if (a.newText != null) {
      /* The holder is created and appended NOW, synchronously, because
         monacoReady resolves on a later tick — build it inside the callback and
         the diff lands underneath the Accept/Reject bar. */
      const holder = document.createElement("div");
      holder.className = "cd-dbox";
      box.appendChild(holder);
      showDiffInto(holder, box, a.path, a.oldText || "", a.newText);
    } else if (a.oldStr != null) {
      const pre = document.createElement("pre");
      pre.className = "cd-dtext";
      pre.textContent = "replacing:\n" + a.oldStr;
      box.appendChild(pre);
    }

    const bar = document.createElement("div");
    bar.className = "cd-gate";
    const yes = mk("Accept", "primary");
    const no = mk("Reject", "danger");
    const busyTag = document.createElement("span");
    busyTag.className = "cd-sp";
    bar.append(busyTag, no, yes);

    const answer = async (approve) => {
      yes.disabled = no.disabled = true;
      try {
        await host.invoke("decide", { id: a.id, approve });
        box.remove();
        const t = document.createElement("div");
        t.className = "cd-tool gate";
        t.textContent = approve
          ? (a.command ? "Approved — running it." : "Accepted — " + a.path.replace(/^.*\//, "") + " written.")
          : "Rejected — the agent was told no and can try something else.";
        chatPane.appendChild(t);
        chatPane.scrollTop = chatPane.scrollHeight;
        await loadPending();
        if (approve) setTimeout(() => { renderTree(); refreshOpenFiles(); loadGit(); }, 500);
      } catch (e) {
        yes.disabled = no.disabled = false;
        why.textContent = e.message;
      }
    };
    yes.addEventListener("click", () => answer(true));
    no.addEventListener("click", () => answer(false));

    box.appendChild(bar);
    diffPane.appendChild(box);
  }

  function showDiffInto(holder, box, path, oldText, newText) {
    if (window.monacoReady) {
      window.monacoReady((monaco) => {
        if (!monaco) { holder.remove(); textDiff(box, oldText, newText); return; }
        const de = monaco.editor.createDiffEditor(holder, {
          automaticLayout: true, readOnly: true, renderSideBySide: false,
          theme: "vs-dark", fontSize: 11.5, minimap: { enabled: false },
          scrollBeyondLastLine: false,
        });
        de.setModel({
          original: monaco.editor.createModel(oldText, langOf(path)),
          modified: monaco.editor.createModel(newText, langOf(path)),
        });
        diffEditors.push(de);
      });
    } else {
      textDiff(box, oldText, newText);
    }
  }

  /* showDiff() lived here: it built a diff card from the tool/call event's
     arguments. That was the bug — the event's arg field is not `args`, so the
     card was drawn for "(unknown file)" and its Open button threw ENOENT.
     renderAsk() above replaces it, using the arguments the HOST captured in
     tools/pre-execute, where they are certain. */

  /* A line-level fallback when Monaco is absent. Not a real diff algorithm —
     it marks lines that are not in the other side, which is enough to see what
     changed in a file you are about to approve. */
  function textDiff(box, oldText, newText) {
    const o = oldText.split("\n"), n = newText.split("\n");
    const oSet = new Set(o);
    const pre = document.createElement("pre");
    pre.className = "cd-dtext";
    const nSet = new Set(n);
    for (const line of o) {
      if (nSet.has(line)) continue;
      const s = document.createElement("span");
      s.className = "cd-del";
      s.textContent = "- " + line + "\n";
      pre.appendChild(s);
    }
    for (const line of n) {
      const s = document.createElement("span");
      if (!oSet.has(line)) { s.className = "cd-add"; s.textContent = "+ " + line + "\n"; }
      else { s.textContent = "  " + line + "\n"; }
      pre.appendChild(s);
    }
    box.appendChild(pre);
  }

  /** A passing message in the toolbar, without disturbing a dirty marker. */
  function flash(msg) {
    dirtyTag.textContent = msg;
    setTimeout(() => { if (dirtyTag.textContent === msg) reflectDirty(); }, 2800);
  }

  /* ---- the diff against HEAD ---------------------------------------------
     A tab like any other, because that is what it is: a document you opened,
     that you will close, and that should not evict the file you were editing.
     One diff editor, re-modelled — creating one per comparison would leak an
     editor and two models every time you looked at a change. */
  let dvEditor = null;
  let dvModels = null;

  async function openDiff(path) {
    if (!project || !path) return;
    if (!gitState.repo) { flash("this project is not a git repository"); return; }
    const existing = findTab("diff", path);
    if (existing) { existing.head = null; activate(existing); return; }
    const t = { kind: "diff", path, head: null, work: "", note: "" };
    tabs.push(t);
    activate(t);
  }

  async function showDiffTab(t, refetch) {
    if (t.head == null || refetch) {
      dvHead.textContent = "Reading " + t.path + " …";
      let head, work;
      try { head = await host.invoke("gitHead", { root: project.root, path: t.path }); }
      catch (e) { dvHead.textContent = e.message; return; }
      /* A file deleted from the working tree still has a committed side; the
         read failing IS the change, so it becomes an empty right-hand pane
         rather than an error. */
      try { work = await host.invoke("read", { root: project.root, path: t.path }); }
      catch { work = { content: "", truncated: false }; }
      if (activeTab !== t) return;
      t.head = head.missing ? "" : head.content;
      t.work = work.content || "";
      t.note = head.missing ? "not in HEAD — this file is new"
             : head.binary ? "the committed version is binary; only the working copy is shown"
             : head.truncated || work.truncated ? "one side was too large to read whole — this comparison is partial"
             : "";
    }

    dvHead.innerHTML = "";
    const label = document.createElement("span");
    label.textContent = t.path;
    label.style.fontFamily = "var(--mono, ui-monospace, Menlo, monospace)";
    const sp2 = document.createElement("span");
    sp2.className = "cd-sp";
    sp2.style.flex = "1";
    const note = document.createElement("span");
    note.textContent = t.note || "left: HEAD   ·   right: your working copy";
    if (t.note) note.style.color = "var(--warn, #e8b339)";
    dvHead.append(label, sp2, note);

    withMonaco((monaco) => {
      if (activeTab !== t) return;
      if (!monaco) {
        dvBox.innerHTML = "";
        textDiff(dvBox, t.head || "", t.work || "");
        return;
      }
      if (!dvEditor) {
        dvEditor = monaco.editor.createDiffEditor(dvBox, {
          automaticLayout: true, readOnly: true, renderSideBySide: true,
          theme: "vs-dark", fontSize: 12, minimap: { enabled: false },
          scrollBeyondLastLine: false,
        });
        diffEditors.push(dvEditor);
      }
      const next = {
        original: monaco.editor.createModel(t.head || "", langOf(t.path)),
        modified: monaco.editor.createModel(t.work || "", langOf(t.path)),
      };
      dvEditor.setModel(next);
      /* Disposed AFTER the swap: disposing a model the editor still holds
         leaves it rendering a dead buffer. */
      if (dvModels) {
        try { dvModels.original.dispose(); dvModels.modified.dispose(); } catch { /* already gone */ }
      }
      dvModels = next;
      /* The container was display:none until a moment ago, so Monaco measured
         it as zero. automaticLayout catches up on its own timer; this makes it
         immediate rather than a visible half-second of nothing. */
      dvEditor.layout();
    });
  }

  /* ---- source control -----------------------------------------------------
     Built once, its lists re-rendered. Rebuilding the whole panel on every poll
     would wipe the commit message out from under whoever is typing it. */
  const gitBranchLine = document.createElement("div");
  gitBranchLine.className = "cd-why";
  gitBranchLine.style.borderRadius = "8px";
  const gitWarn = document.createElement("div");
  gitWarn.className = "cd-warn";
  const secStaged = document.createElement("div");
  secStaged.className = "cd-sec";
  const stagedBox = document.createElement("div");
  const secChanged = document.createElement("div");
  secChanged.className = "cd-sec";
  const changedBox = document.createElement("div");
  const secCommit = document.createElement("div");
  secCommit.className = "cd-sec";
  secCommit.textContent = "Commit";
  const msgBox = document.createElement("textarea");
  msgBox.className = "cd-msgbox";
  msgBox.placeholder = "What did you change, and why?";
  msgBox.setAttribute("aria-label", "Commit message");
  const commitRow = document.createElement("div");
  commitRow.className = "cd-gate";
  commitRow.style.background = "transparent";
  commitRow.style.borderTop = "0";
  commitRow.style.padding = "8px 0 0";
  const commitSp = document.createElement("span");
  commitSp.className = "cd-sp";
  const bCommit = mk("Commit", "primary");
  commitRow.append(commitSp, bCommit);
  const commitNote = document.createElement("div");
  commitNote.className = "cd-note";
  commitNote.style.padding = "6px 0 0";
  commitNote.textContent =
    "Nothing here happens on its own. Files are staged only when you press Stage, " +
    "and Commit only ever commits what is already staged — there is no commit-everything " +
    "path in this app. Hooks are not run, and nothing is ever pushed.";
  const secHist = document.createElement("div");
  secHist.className = "cd-sec";
  secHist.textContent = "What was decided here";
  const histBox = document.createElement("div");
  histBox.className = "cd-hist";
  gitPane.append(gitBranchLine, gitWarn, secStaged, stagedBox, secChanged, changedBox,
                 secCommit, msgBox, commitRow, commitNote, secHist, histBox);

  let gitBusy = false;
  let gitSig = "";

  async function loadGit() {
    if (!project || gitBusy) return;
    gitBusy = true;
    try {
      gitState = await host.invoke("gitStatus", { root: project.root });
    } catch (e) {
      gitState = { repo: false, files: [], changed: 0, staged: 0, error: e.message };
    } finally {
      gitBusy = false;
    }
    /* Polled every five seconds, so redraw only when something actually moved.
       Rebuilding the file rows on a timer replaces the Stage button under the
       pointer twice a minute, and a click that lands on a node being replaced
       does nothing at all — the worst kind of bug, because it looks like the
       button simply did not work. */
    const sig = JSON.stringify(gitState);
    if (sig === gitSig) return;
    gitSig = sig;
    renderStrip();
    renderGit();
    reflectDirty();
  }

  function renderStrip() {
    strip.style.display = project ? "" : "none";
    stripBranch.innerHTML = "";
    stripCounts.innerHTML = "";
    if (!project) return;
    if (!gitState.repo) {
      stripBranch.textContent = "not a git repository";
      stripCounts.textContent = gitState.error ? " — " + gitState.error : "";
      /* Still reachable: the panel holds this project's trail whether or not
         git is involved. Only the label changes, because "Stage & commit" for
         a folder with no repository is an offer that cannot be kept. */
      bSource.textContent = "Project history";
      return;
    }
    bSource.textContent = "Stage & commit…";
    const glyph = document.createElement("span");
    glyph.textContent = "⎇";
    const name = document.createElement("span");
    name.textContent = gitState.branch || "(no branch)";
    stripBranch.append(glyph, name);
    if (gitState.ahead || gitState.behind) {
      const tag = document.createElement("span");
      tag.className = "cd-badge";
      tag.textContent = (gitState.ahead ? "↑" + gitState.ahead : "") +
                        (gitState.behind ? " ↓" + gitState.behind : "");
      stripBranch.appendChild(tag);
    }
    const bits = [];
    if (gitState.changed) bits.push(gitState.changed + " changed");
    if (gitState.staged) bits.push(gitState.staged + " staged");
    if (!bits.length) bits.push("nothing to commit");
    const changed = document.createElement("span");
    changed.className = gitState.staged ? "cd-staged" : gitState.changed ? "cd-count" : "";
    changed.textContent = bits.join("  ·  ");
    stripCounts.appendChild(changed);
  }

  function statusLetter(f) {
    if (f.untracked) return { ch: "U", cls: "a", why: "untracked" };
    const ch = f.staged ? f.x : f.y;
    const cls = ch === "A" ? "a" : ch === "D" ? "d" : "m";
    return { ch, cls, why: ch === "A" ? "added" : ch === "D" ? "deleted" : ch === "R" ? "renamed" : "modified" };
  }

  function gitRow(f, staged) {
    const row = document.createElement("div");
    row.className = "cd-gf";
    const s = statusLetter(f);
    const st = document.createElement("span");
    st.className = "st " + s.cls;
    st.textContent = s.ch;
    st.title = s.why;
    const nm = document.createElement("button");
    nm.type = "button";
    nm.className = "nm";
    nm.textContent = f.path === "." ? project.name + "/  (everything)" : f.path;
    nm.title = f.from ? f.path + "  ← was " + f.from : f.path;
    /* A folder has no single before-and-after, so it opens nothing rather than
       opening an empty comparison. */
    nm.addEventListener("click", () => (f.dir ? flash("that is a folder — open a file inside it")
                                              : openDiff(f.path)));
    const act = mk(staged ? "Unstage" : "Stage", "act");
    act.addEventListener("click", () => stageOrNot(staged ? "gitUnstage" : "gitStage", [f.path], act));
    row.append(st, nm, act);
    return row;
  }

  function renderGit() {
    if (!project) return;
    gitWarn.textContent = "";
    if (!gitState.repo) {
      gitBranchLine.textContent = gitState.error
        ? gitState.error
        : "This project is not a git repository, so there is nothing to stage or commit. " +
          "Everything else in this window works exactly the same.";
      stagedBox.innerHTML = "";
      changedBox.innerHTML = "";
      secStaged.textContent = "";
      secChanged.textContent = "";
      msgBox.disabled = true;
      bCommit.disabled = true;
      return;
    }

    msgBox.disabled = false;
    const parts = ["On " + (gitState.branch || "(no branch)")];
    if (gitState.upstream) {
      parts.push("tracking " + gitState.upstream +
        (gitState.ahead || gitState.behind
          ? " — " + [gitState.ahead ? gitState.ahead + " ahead" : "", gitState.behind ? gitState.behind + " behind" : ""]
              .filter(Boolean).join(", ")
          : " — in step"));
    } else if (!gitState.noCommits) {
      parts.push("no upstream branch");
    }
    if (gitState.noCommits) parts.push("no commits yet");
    if (gitState.detached) parts.push("HEAD is detached — a commit here belongs to no branch");
    gitBranchLine.textContent = parts.join("  ·  ");

    if (gitState.outside) {
      /* The single most surprising thing about committing from a window scoped
         to a subfolder: the index is the repository's, not this folder's. */
      gitWarn.textContent = gitState.outside + " change" + (gitState.outside === 1 ? "" : "s") +
        " elsewhere in this repository " + (gitState.outside === 1 ? "is" : "are") + " not listed here" +
        (gitState.outsideStaged
          ? " — and " + gitState.outsideStaged + " of them " +
            (gitState.outsideStaged === 1 ? "is" : "are") + " staged, so " +
            (gitState.outsideStaged === 1 ? "it" : "they") + " will go into your commit too."
          : ".");
    }

    const staged = gitState.files.filter((f) => f.staged);
    const rest = gitState.files.filter((f) => !f.staged);

    secStaged.textContent = "";
    stagedBox.innerHTML = "";
    if (staged.length) {
      secStaged.append(document.createTextNode("Staged — " + staged.length));
      const all = mk("Unstage all", "act");
      all.style.marginLeft = "8px";
      all.addEventListener("click", () => stageOrNot("gitUnstage", staged.map((f) => f.path), all));
      secStaged.appendChild(all);
      for (const f of staged) stagedBox.appendChild(gitRow(f, true));
    }

    secChanged.textContent = "";
    changedBox.innerHTML = "";
    if (rest.length) {
      secChanged.append(document.createTextNode("Not staged — " + rest.length));
      const all = mk("Stage all", "act");
      all.style.marginLeft = "8px";
      all.addEventListener("click", () => stageOrNot("gitStage", rest.map((f) => f.path), all));
      secChanged.appendChild(all);
      for (const f of rest) changedBox.appendChild(gitRow(f, false));
    } else if (!staged.length) {
      const e = document.createElement("div");
      e.className = "cd-empty";
      e.textContent = "The working tree is clean.";
      changedBox.appendChild(e);
    }

    /* The count includes anything staged outside this folder, because the
       commit will. A button reading "Commit 1" that commits two files is the
       kind of small lie that costs somebody an afternoon. */
    const total = staged.length + (gitState.outsideStaged || 0);
    bCommit.textContent = total
      ? "Commit " + total + " staged file" + (total === 1 ? "" : "s")
      : "Nothing staged";
    bCommit.disabled = !total;
  }

  async function stageOrNot(command, paths, btn) {
    if (!project || !paths.length) return;
    btn.disabled = true;
    try {
      gitState = await host.invoke(command, { root: project.root, paths });
      gitSig = JSON.stringify(gitState);
      renderStrip();
      renderGit();
    } catch (e) {
      gitWarn.textContent = e.message;
      btn.disabled = false;
    }
  }

  /**
   * Commit, once, after saying out loud what is about to happen.
   *
   * The confirmation is not ceremony. This is the one action in the window that
   * writes something other people will see, and the count in it is the number
   * the host will actually commit — including anything staged outside this
   * folder, which is the part nobody expects.
   */
  async function doCommit() {
    if (!project || !gitState.repo) return;
    const message = msgBox.value.trim();
    if (!message) { gitWarn.textContent = "A commit needs a message."; msgBox.focus(); return; }
    const n = gitState.staged + (gitState.outsideStaged || 0);
    if (!n) { gitWarn.textContent = "Nothing is staged."; return; }

    if (host.confirm) {
      const ok = await host.confirm({
        title: "Commit " + n + " staged file" + (n === 1 ? "" : "s") + "?",
        body: "On " + (gitState.branch || "this branch") + ": " + message.split("\n")[0] +
              (gitState.outsideStaged
                ? "\n\n" + gitState.outsideStaged + " of these are outside the folder you have open."
                : "") +
              "\n\nThis commits locally. Nothing is pushed.",
        confirm: "Commit",
      });
      if (!ok) return;
    }

    bCommit.disabled = true;
    gitWarn.textContent = "";
    try {
      const r = await host.invoke("gitCommit", { root: project.root, message });
      msgBox.value = "";
      gitState = r.status || gitState;
      gitSig = JSON.stringify(gitState);
      renderStrip();
      renderGit();
      loadHistory();
      const t = document.createElement("div");
      t.className = "cd-tool gate";
      t.textContent = "Committed " + r.sha + " — " + message.split("\n")[0];
      chatPane.appendChild(t);
      chatPane.scrollTop = chatPane.scrollHeight;
    } catch (e) {
      gitWarn.textContent = e.message;
      bCommit.disabled = false;
    }
  }

  /* ---- the review trail --------------------------------------------------- */
  async function loadHistory() {
    if (!project) return;
    try { historyState = await host.invoke("history", { root: project.root }); }
    catch (e) { historyState = { store: "local", entries: [], error: e.message }; }
    renderHistory();
    renderStoreTag();
  }

  function renderStoreTag() {
    if (!historyState) { stripStore.textContent = ""; return; }
    /* Named plainly. "Synced" would be a claim about other machines, and half
       the time it is not true — so the window says where the record is instead
       of implying where it is not. */
    stripStore.textContent = historyState.store === "postgres"
      ? "trail: your workspace"
      : "trail: this machine only";
    stripStore.title = historyState.store === "postgres"
      ? "Decisions about this repository are stored in your workspace, keyed by its git remote, " +
        "so they follow you to another machine."
      : "Decisions about this project are stored on this machine" +
        (historyState.why ? " — " + historyState.why : "") + ".";
  }

  function renderHistory() {
    histBox.innerHTML = "";
    const entries = (historyState && historyState.entries) || [];
    if (historyState && historyState.error) {
      const e = document.createElement("div");
      e.className = "cd-warn";
      e.textContent = "The trail could not be read: " + historyState.error;
      histBox.appendChild(e);
    }
    const where = document.createElement("div");
    where.className = "cd-note";
    where.style.padding = "0 0 4px";
    where.textContent = historyState && historyState.store === "postgres"
      ? "Kept in your workspace, keyed by this repository's remote — the same list on any machine you sign in from."
      : "Kept on this machine" + (historyState && historyState.why ? ", because " + historyState.why : "") + ".";
    histBox.appendChild(where);

    if (!entries.length) {
      const e = document.createElement("div");
      e.className = "cd-empty";
      e.textContent = "Nothing decided here yet.";
      histBox.appendChild(e);
      return;
    }
    for (const en of entries.slice(0, 14)) {
      const d = document.createElement("div");
      d.className = "cd-he";
      const b = document.createElement("b");
      b.textContent = en.summary || en.kind;
      const when = document.createElement("div");
      when.className = "when";
      when.textContent = new Date(en.at).toLocaleString() + (en.who ? "  ·  " + en.who : "");
      d.append(b, when);
      if (en.detail) {
        const detail = document.createElement("div");
        detail.textContent = en.detail;
        detail.style.opacity = ".8";
        d.appendChild(detail);
      }
      histBox.appendChild(d);
    }
  }

  /* ---- searching ----------------------------------------------------------
     Two searches behind one box, because "where is that file" and "where is
     that string" are the same reflex a second apart. */
  let searchKind = "text";
  let matchCase = false;
  let searchTimer = null;
  let searchSeq = 0;

  function setSearchKind(k) {
    searchKind = k;
    kText.setAttribute("aria-pressed", String(k === "text"));
    kName.setAttribute("aria-pressed", String(k === "name"));
    findInput.placeholder = k === "text" ? "Find in files" : "Find a file by name";
    bCase.style.display = k === "text" ? "" : "none";
    runSearch();
  }

  function scheduleSearch() {
    clearTimeout(searchTimer);
    /* Long enough that a normal typing burst is one search, not six. A text
       search reads real files off disk; a name search does not, but one number
       is easier to reason about than two. */
    searchTimer = setTimeout(runSearch, 340);
  }

  function searchNote(text) {
    hits.innerHTML = "";
    const d = document.createElement("div");
    d.className = "cd-note";
    d.textContent = text;
    hits.appendChild(d);
  }

  async function runSearch() {
    const q = findInput.value.trim();
    if (!project) return searchNote("Open a project first.");
    if (!q) return searchNote(searchKind === "text"
      ? "Type at least two characters. This reads the files themselves — node_modules, .git and build folders are skipped."
      : "Type part of a file name. ⌘P does the same thing without leaving the editor.");

    /* Every keystroke starts a request and they can land out of order. The
       sequence number is what stops an older, slower answer painting over a
       newer one — which looks exactly like the search ignoring what you typed. */
    const seq = ++searchSeq;
    searchNote("Searching…");
    try {
      if (searchKind === "name") {
        const r = await host.invoke("find", { root: project.root, q, limit: 120 });
        if (seq !== searchSeq) return;
        renderNameHits(r);
      } else {
        if (q.length < 2) return searchNote("Type at least two characters.");
        const r = await host.invoke("grep", { root: project.root, q, matchCase });
        if (seq !== searchSeq) return;
        renderTextHits(r);
      }
    } catch (e) {
      if (seq === searchSeq) searchNote(e.message);
    }
  }

  function renderNameHits(r) {
    hits.innerHTML = "";
    if (!r.files.length) return searchNote("No file name matches that.");
    for (const p of r.files) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cd-hline";
      const nm = document.createElement("span");
      nm.className = "cd-hx";
      nm.textContent = p;
      b.appendChild(nm);
      b.title = p;
      b.addEventListener("click", () => openFile(p));
      hits.appendChild(b);
    }
    const foot = document.createElement("div");
    foot.className = "cd-note";
    foot.textContent = r.total + " match" + (r.total === 1 ? "" : "es") +
      (r.total > r.files.length ? ", showing " + r.files.length : "") +
      (r.capped ? " — this project has more files than the index holds" : "");
    hits.appendChild(foot);
  }

  function renderTextHits(r) {
    hits.innerHTML = "";
    if (!r.files.length) {
      return searchNote("Nothing matched" + (r.matchCase ? " with matching case" : "") +
        ". " + r.scanned + " files read" + (r.skipped ? ", " + r.skipped + " skipped as binary or too large" : "") + ".");
    }
    for (const f of r.files) {
      const group = document.createElement("div");
      group.className = "cd-hf";
      const head = document.createElement("div");
      head.className = "cd-hfile";
      const nameEl = document.createElement("b");
      const cut = f.path.lastIndexOf("/");
      nameEl.textContent = cut < 0 ? f.path : f.path.slice(cut + 1);
      const dir = document.createElement("span");
      dir.textContent = cut < 0 ? "" : f.path.slice(0, cut);
      head.append(nameEl, dir);
      group.appendChild(head);
      for (const l of f.lines) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "cd-hline";
        const n = document.createElement("span");
        n.className = "cd-hn";
        n.textContent = String(l.line);
        const x = document.createElement("span");
        x.className = "cd-hx";
        /* Built out of three nodes rather than innerHTML with the match wrapped
           in a tag: the line is file content, and the one thing you must never
           do with file content is hand it to the HTML parser. */
        x.append(
          document.createTextNode(l.text.slice(0, l.at)),
          Object.assign(document.createElement("mark"), { textContent: l.text.slice(l.at, l.at + l.len) }),
          document.createTextNode(l.text.slice(l.at + l.len)),
        );
        b.append(n, x);
        b.title = f.path + ":" + l.line;
        b.addEventListener("click", () => openFile(f.path, l.line));
        group.appendChild(b);
      }
      hits.appendChild(group);
    }
    const foot = document.createElement("div");
    foot.className = "cd-note";
    foot.textContent = r.hits + " match" + (r.hits === 1 ? "" : "es") + " in " + r.files.length +
      " file" + (r.files.length === 1 ? "" : "s") + " · " + r.scanned + " read" +
      (r.skipped ? ", " + r.skipped + " skipped" : "") +
      (r.stopped ? " — stopped early, so there may be more" : "");
    hits.appendChild(foot);
  }

  /* ---- go to file --------------------------------------------------------- */
  let palFiles = [];
  let palIndex = 0;
  let palSeq = 0;

  function openPalette() {
    if (!project) { flash("open a project first"); return; }
    palette.classList.add("on");
    palInput.value = "";
    palIndex = 0;
    palInput.focus();
    palRefresh();
  }

  function closePalette() {
    palette.classList.remove("on");
  }

  async function palRefresh() {
    const seq = ++palSeq;
    let r;
    try { r = await host.invoke("find", { root: project.root, q: palInput.value.trim(), limit: 40 }); }
    catch (e) { palFoot.textContent = e.message; return; }
    if (seq !== palSeq || !palette.classList.contains("on")) return;
    palFiles = r.files;
    palIndex = 0;
    palRender();
    palFoot.textContent = r.q
      ? r.total + " of " + (r.capped ? "the first " : "") + "the project's files match"
      : (r.capped ? "showing the first files of a very large project" : r.total + " files") +
        " · ↑↓ to move, ⏎ to open, esc to close";
  }

  function palRender() {
    palList.innerHTML = "";
    if (!palFiles.length) {
      const e = document.createElement("div");
      e.className = "cd-note";
      e.textContent = "No file matches that.";
      palList.appendChild(e);
      return;
    }
    palFiles.forEach((p, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cd-pi";
      b.setAttribute("aria-selected", String(i === palIndex));
      const cut = p.lastIndexOf("/");
      const nm = document.createElement("span");
      nm.textContent = cut < 0 ? p : p.slice(cut + 1);
      const dir = document.createElement("span");
      dir.className = "dir";
      dir.textContent = cut < 0 ? "" : p.slice(0, cut);
      b.append(nm, dir);
      b.addEventListener("click", () => { closePalette(); openFile(p); });
      palList.appendChild(b);
    });
    const sel = palList.children[palIndex];
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: "nearest" });
  }

  /* ---- change this selection ----------------------------------------------
     Select code, say what it should become, get a diff. The agent sees the
     selection and the instruction and nothing else, and answers with the
     replacement — which is spliced back into the file HERE and shown as a
     proposal. Nothing reaches disk until the same Apply button that every other
     proposal in this window goes through. */
  let inlineCtx = null;

  function currentSelection() {
    const t = activeTab;
    if (!t || t.kind !== "file") return null;
    if (editor && models.get(t.path) === editor.getModel()) {
      const model = editor.getModel();
      const sel = editor.getSelection();
      if (!sel || model.getValueInRange(sel) === "") return null;
      return {
        path: t.path,
        text: model.getValueInRange(sel),
        from: model.getOffsetAt(sel.getStartPosition()),
        to: model.getOffsetAt(sel.getEndPosition()),
        startLine: sel.startLineNumber, endLine: sel.endLineNumber,
        /* Two snapshots, and they are different things. `base` is the buffer
           the selection came out of — what gets spliced. `disk` is what the
           file held when it was last read or written, and it is the only fair
           thing to compare against later when deciding whether somebody else
           has changed the file. */
        base: model.getValue(),
        disk: t.saved,
      };
    }
    if (textarea && document.activeElement === textarea && textarea.selectionEnd > textarea.selectionStart) {
      const from = textarea.selectionStart, to = textarea.selectionEnd;
      const base = textarea.value;
      return {
        path: t.path, text: base.slice(from, to), from, to,
        startLine: base.slice(0, from).split("\n").length,
        endLine: base.slice(0, to).split("\n").length,
        base, disk: t.saved,
      };
    }
    return null;
  }

  function openInline() {
    if (!project) return;
    if (busy) { flash("the agent is already working — wait for it to finish"); return; }
    const sel = currentSelection();
    if (!sel || !sel.text.trim()) {
      flash("select the code you want changed, then press ⌘K");
      return;
    }
    inlineCtx = sel;
    inHead.textContent = sel.path + "   lines " + sel.startLine + "–" + sel.endLine +
                         "   (" + sel.text.length + " characters)";
    inStat.textContent = "The agent is shown only this selection. Its answer comes back as a diff you accept or discard.";
    inline.classList.add("on");
    inWhat.value = "";
    inWhat.focus();
  }

  function closeInline() {
    inline.classList.remove("on");
    inlineCtx = null;
  }

  function inlinePrompt(sel, instruction) {
    return "Rewrite one selected passage of " + sel.path + ".\n\n" +
      "Lines " + sel.startLine + " to " + sel.endLine + " currently read:\n\n" +
      "```\n" + sel.text + "\n```\n\n" +
      "Change that passage so that: " + instruction + "\n\n" +
      "Reply with ONLY the replacement for that passage, in one fenced code block. " +
      "No explanation, no line numbers, and nothing from outside the selection. " +
      "Do not call any tool — the replacement text is the whole answer.";
  }

  /** The first fenced block in a reply, or null. */
  function firstFence(text) {
    const m = /```[A-Za-z0-9_+.-]*[ \t]*\r?\n([\s\S]*?)```/.exec(String(text || ""));
    return m ? m[1].replace(/\r?\n$/, "") : null;
  }

  async function runInline() {
    const sel = inlineCtx;
    const instruction = inWhat.value.trim();
    if (!sel || !instruction) { inWhat.focus(); return; }
    if (busy) return;

    closeInline();
    selectTab("chat");
    busy = true; bSend.disabled = true;
    bubble("me", "Change lines " + sel.startLine + "–" + sel.endLine + " of " +
                 sel.path + ": " + instruction);
    const out = bubble("ai");
    const think = document.createElement("div");
    think.className = "think";
    think.textContent = "thinking…";
    out.appendChild(think);

    try {
      await ensureSession();
      await MVDsh.send(winKey, inlinePrompt(sel, instruction), out, () => {
        busy = false; bSend.disabled = false;
        settleInline(sel, instruction, out.textContent || "");
      }, () => { chatPane.scrollTop = chatPane.scrollHeight; },
      { cwd: project.root, agentPreset: "standard" });
    } catch (e) {
      think.remove();
      const err = document.createElement("div");
      err.className = "mv-err";
      err.textContent = e.message;
      out.appendChild(err);
      busy = false; bSend.disabled = false;
    }
  }

  function settleInline(sel, instruction, reply) {
    const replacement = firstFence(reply);
    if (replacement == null) {
      /* Said in the chat, where the reply is, rather than as a card in a panel
         you would have to go and find. The model answered — just not in the
         shape this asked for, and that is worth seeing next to what it said. */
      const t = document.createElement("div");
      t.className = "cd-tool gate";
      t.textContent = "No code block came back, so there is nothing to apply. " +
                      "Try again, or ask in the chat instead.";
      chatPane.appendChild(t);
      chatPane.scrollTop = chatPane.scrollHeight;
      return;
    }
    /* Keep the selection's trailing newline if the model dropped it, or the
       line after the passage joins onto the last line of it. */
    const tail = /\n$/.test(sel.text) && !/\n$/.test(replacement) ? "\n" : "";
    const content = sel.base.slice(0, sel.from) + replacement + tail + sel.base.slice(sel.to);
    renderRepair({
      toolName: "inline edit", path: sel.path, oldText: sel.base, content,
      badge: "your selection, rewritten",
      why: 'You asked for: "' + instruction + '". Nothing has been written yet.' +
           (sel.base !== sel.disk ? " Applying this also saves the edits you already had." : ""),
      diskBase: sel.disk,
    });
    gateBadge(diffPane.querySelectorAll(".cd-diff").length);
    selectTab("changes");
  }

  /* ---- wiring ------------------------------------------------------------ */
  bStart.addEventListener("click", () => openDialog());
  bClose.addEventListener("click", closeDialog);
  modal.addEventListener("mousedown", (e) => { if (e.target === modal) closeDialog(); });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.classList.contains("on")) { closeDialog(); e.preventDefault(); }
  });
  cloneUrl.addEventListener("keydown", (e) => { if (e.key === "Enter") bGo.click(); });
  newName.addEventListener("keydown", (e) => { if (e.key === "Enter") bGo.click(); });

  /* One button, three meanings — because the three actions differ only in what
     they do to the folder before opening it, and splitting them into three
     buttons would make the user choose twice. */
  bGo.addEventListener("click", async () => {
    if (working) return;
    working = true;
    bGo.disabled = true;
    try {
      if (tab === "open") {
        if (!browsePath) { say("Pick a folder first.", true); return; }
        closeDialog();
        await openProject(browsePath);
      } else if (tab === "new") {
        const name = newName.value.trim();
        if (!name) { say("Give the project a name.", true); newName.focus(); return; }
        say("Creating…");
        const p = await host.invoke("create", { parent: browsePath, name });
        closeDialog();
        await openProject(p.root);
        /* Straight to the agent: an empty folder exists to be filled, and
           making the user find the panel first is a step with no purpose. */
        selectTab("chat");
        askBox.focus();
        bubble("ai", 'Empty project "' + p.name + '" created at ' + p.root +
          ".\n\nTell me what to build and I will write it here. I cannot touch anything above this folder.");
      } else if (tab === "clone") {
        await doClone();
      }
    } catch (e) {
      say(e.message, true);
      modal.classList.add("on");        /* a failure must not leave them staring at nothing */
    } finally {
      working = false;
      bGo.disabled = false;
    }
  });
  bSave.addEventListener("click", save);
  bSend.addEventListener("click", send);
  bDiff.addEventListener("click", () => {
    const t = activeTab;
    if (!t) { flash("open a file first"); return; }
    openDiff(t.path);
  });
  askBox.addEventListener("keydown", (e) => {
    /* The mention list owns the arrows and Enter while it is open, or picking
       a file with the keyboard would send the message instead. */
    if (mentOpen() && mentKey(e)) return;
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  });
  askBox.addEventListener("input", () => {
    askBox.style.height = "auto";
    askBox.style.height = Math.min(askBox.scrollHeight, 160) + "px";
    mentScan();
  });
  askBox.addEventListener("blur", () => { setTimeout(mentClose, 120); });

  /* ---- getting things into the tray ---------------------------------------
     Four ways in, because a screenshot and a source file arrive differently:
     paste (the fastest, and how a screenshot usually travels), drop, the ＋
     menu, and @ in the message itself. */

  askBox.addEventListener("paste", (e) => {
    const items = [...((e.clipboardData && e.clipboardData.items) || [])];
    const files = items.filter((i) => i.kind === "file").map((i) => i.getAsFile()).filter(Boolean);
    /* Only intercept when there IS an image. Pasting ordinary text must still
       paste text — the Console's own handler got this wrong in the other
       direction and read every pasted file as text into a fake filesystem. */
    if (!files.length) return;
    e.preventDefault();
    files.forEach((f) => attachBlob(f));
  });

  let dragDepth = 0;
  side.addEventListener("dragenter", (e) => {
    if (![...(e.dataTransfer.types || [])].includes("Files")) return;
    e.preventDefault(); dragDepth++; side.classList.add("drop");
  });
  side.addEventListener("dragover", (e) => {
    if ([...(e.dataTransfer.types || [])].includes("Files")) e.preventDefault();
  });
  side.addEventListener("dragleave", () => {
    /* A counter, not a boolean: dragleave fires when the pointer crosses into
       a CHILD element, so clearing on the first one makes the outline flicker
       off while the file is still over the panel. */
    if (--dragDepth <= 0) { dragDepth = 0; side.classList.remove("drop"); }
  });
  side.addEventListener("drop", (e) => {
    if (![...(e.dataTransfer.types || [])].includes("Files")) return;
    e.preventDefault();
    dragDepth = 0; side.classList.remove("drop");
    [...(e.dataTransfer.files || [])].forEach((f) => attachBlob(f));
  });

  filePick.addEventListener("change", () => {
    [...(filePick.files || [])].forEach((f) => attachBlob(f));
    filePick.value = "";           /* so the same file can be picked twice */
  });

  bClip.addEventListener("click", () => {
    if (!project) { flash("open a project first"); return; }
    /* The open file is the overwhelmingly common case, so it is one click and
       named. Everything else goes through the file box, which already exists
       and already fuzzy-matches. */
    const opts = [];
    if (openPath) opts.push(["▤  " + openPath, () => attachPath(openPath, "file")]);
    opts.push(["▤  A file…", () => { askBox.focus(); insertAt("@"); mentScan(); }]);
    opts.push(["▣  This whole project", () => attachPath(".", "dir")]);
    opts.push(["🖼  An image from this Mac…", () => filePick.click()]);
    popMenu(bClip, opts);
  });

  /* ---- terminal and rail wiring ------------------------------------------ */
  bTermNew.addEventListener("click", () => termNew().catch((e) => flash(e.message)));
  bTermHide.addEventListener("click", () => termShow(false));
  termBox.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const cmd = termBox.value;
    termBox.value = "";
    termRun(cmd);
  });
  bRailRefresh.addEventListener("click", () => railList());
  bRailAdd.addEventListener("click", pickDevice);

  bTerm.addEventListener("click", () => termShow(!term.classList.contains("on")));
  bDevices.addEventListener("click", () => {
    const on = rail.classList.toggle("off");
    bDevices.setAttribute("aria-pressed", String(!on));
    if (!on && !devSources.length) railInit();
    if (editor) { try { editor.layout(); } catch { /* disposed */ } }
  });

  document.addEventListener("mv:model", () => {
    /* The chosen model changed, so "can it read a picture" changed with it.
       Re-ask and redraw, or a chip stays marked unreadable after switching to
       a model that reads it perfectly well. */
    loadModelCan().then(renderTray);
  });
  /* Asked once at mount too. Without this the first image attached in a window
     is unmarked until a send is attempted — the meter would stay silent about
     the one thing it exists to warn about. */
  loadModelCan().then(() => { if (attached.length) renderTray(); });

  /* ---- search, palette, source ------------------------------------------ */
  findInput.addEventListener("input", scheduleSearch);
  findInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); clearTimeout(searchTimer); runSearch(); }
  });
  kText.addEventListener("click", () => setSearchKind("text"));
  kName.addEventListener("click", () => setSearchKind("name"));
  bCase.addEventListener("click", () => {
    matchCase = !matchCase;
    bCase.setAttribute("aria-pressed", String(matchCase));
    runSearch();
  });
  setSearchKind("text");
  bCase.setAttribute("aria-pressed", "false");

  palInput.addEventListener("input", palRefresh);
  palInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); closePalette(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!palFiles.length) return;
      palIndex = (palIndex + (e.key === "ArrowDown" ? 1 : -1) + palFiles.length) % palFiles.length;
      palRender();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const p = palFiles[palIndex];
      if (!p) return;
      closePalette();
      openFile(p);
    }
  });
  palette.addEventListener("mousedown", (e) => { if (e.target === palette) closePalette(); });

  bSource.addEventListener("click", () => selectTab("source"));
  bCommit.addEventListener("click", doCommit);
  msgBox.addEventListener("keydown", (e) => {
    /* Cmd-Enter commits; plain Enter is a newline, because a commit message
       has a second line and pressing return should give you one. */
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); doCommit(); }
  });

  inGo.addEventListener("click", runInline);
  inNo.addEventListener("click", closeInline);
  inWhat.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); runInline(); }
    if (e.key === "Escape") { e.preventDefault(); closeInline(); }
  });

  /* The window's own shortcuts. Monaco gets the same three registered on the
     editor itself (see ensureEditor) — a listener here never sees a key the
     editor has focus for, so both are needed and neither is redundant. */
  root.addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey)) return;
    const k = e.key.toLowerCase();
    if (k === "s") { e.preventDefault(); save(); }
    else if (k === "p" && !e.shiftKey) { e.preventDefault(); openPalette(); }
    else if (k === "k") { e.preventDefault(); openInline(); }
    else if (k === "f" && e.shiftKey) {
      e.preventDefault();
      selectMode("find");
      setSearchKind("text");
    } else if (k === "w" && activeTab) { e.preventDefault(); closeTab(activeTab); }
  });

  /* The event stream is the fast path; this is the safety net. An ask that is
     never shown blocks the agent forever on a question nobody can see, so a
     missed `approval/asked` frame must not be the difference between a working
     window and a hung one. Cheap: it only runs while a turn is in flight, and
     `pending` is declared read-only so it never enters the journal. */
  const gateTimer = setInterval(() => {
    if (!document.body.contains(root)) { clearInterval(gateTimer); return; }
    if (busy && sessionId) loadPending();
  }, 1500);

  /* The repository changes without this window's help — a rebase in a terminal,
     a branch switch, a colleague's script. Polling is how the strip stays true
     rather than merely last-known-true.

     Skipped entirely while the tab is hidden: a background window forking git
     every five seconds forever is a laptop fan, not a feature. `gitStatus` runs
     with GIT_OPTIONAL_LOCKS=0 so it never takes the index lock out from under a
     real git command. */
  const gitTimer = setInterval(() => {
    if (!document.body.contains(root)) { clearInterval(gitTimer); return; }
    if (document.hidden || !project) return;
    loadGit();
  }, 5000);

  reflectDirty();
  renderFileTabs();
  renderStrip();
  showBlank("Open a folder, clone a repo, or start an empty project. The agent works inside whichever " +
            "you pick, and nothing above it.");
  loadRecent().then(() => {
    /* A project handed over by the Console (a folder double-clicked in Files). */
    const params = (win && win.params) || {};
    if (params.root) return openProject(params.root);
    /* Otherwise reopen the most recent, which is what an editor is expected to
       do. With nothing to reopen, put the dialog up rather than an empty window
       — on a first run there is nothing else to do here. */
    if (recents.length) return openProject(recents[0].root);
    openDialog("open");
  }).catch((e) => showBlank(e.message));

  return function unmount() {
    clearInterval(gateTimer);
    clearInterval(gitTimer);
    clearTimeout(searchTimer);
    clearTimeout(previewTimer);
    /* Both of these are self-rescheduling loops, so clearing the handle is not
       enough on its own — a capture already in flight would set a new timer on
       resolve. `stopped` is what actually ends it. */
    clearTimeout(termTimer);
    for (const rec of shown) { rec.stopped = true; clearTimeout(rec.timer); }
    /* Terminals are server-side and outlive the window. Closing them here is
       what stops a window's worth of bash processes leaking on every close. */
    for (const t of terms) {
      host.invoke("termClose", { sessionId, id: t.id }).catch(() => {});
    }
    try { offEvents(); } catch { /* already gone */ }
    for (const de of diffEditors) { try { de.dispose(); } catch { /* disposed with the DOM */ } }
    /* Models outlive the DOM. Monaco keeps every model it created in a registry
       of its own, so a window closed with six tabs open leaks six documents —
       and the next window to open the same file gets a "model already exists"
       throw instead of an editor. */
    if (dvModels) { try { dvModels.original.dispose(); dvModels.modified.dispose(); } catch { /* gone */ } }
    for (const m of models.values()) { try { if (!m.isDisposed()) m.dispose(); } catch { /* gone */ } }
    models.clear();
    if (editor) { try { editor.dispose(); } catch { /* ditto */ } }
    if (sessionId) host.invoke("release", { sessionId }).catch(() => {});
  };
}
