/*
THESIS: Assistant is a working console over dsh, not a staged chat demo; sessions, models, messages, and traces come from the running harness.
OWN-WORLD: MagnaVERSE dark glass, cool neutral structure, one blue action accent, green/amber residency facts, and compact operator typography.
STORY: Choose a real session or start one, inspect its durable conversation and trajectory, choose its model at the composer, then send through dsh.
FIRST VIEWPORT: Collapsible session rail left, readable conversation center, optional trajectory rail right, with the model and send controls anchored together below.
FORM: Existing-surface extension, so no concept roll was required; the desktop-native three-pane operator console inherits MagnaVERSE and the prior magna-os Assistant reference.
CONCEPT-SEED: Sovereign glass operator chat, derived from the approved magna-os Assistant mock and the user's Axora/Voxa references.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
*/

export const manifest = { id: "chat", name: "Assistant" };

const LOCAL_PROVIDERS = new Set(["ollama", "llamacpp", "vllm"]);
const TRACE_TYPES = new Set([
  "user/message", "assistant/message", "tool/call", "tool/result",
  "approval/asked", "approval/decided", "turn/start", "turn/end",
  "step/start", "step/end", "llm/retry", "compaction/start", "compaction/summary",
]);

function icon(name, cls = "") {
  return '<svg class="as-ico ' + cls + '" aria-hidden="true"><use href="#' + name + '"></use></svg>';
}

function make(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function textFromContent(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.flatMap((block) => {
    if (!block) return [];
    if (block.type === "text" && typeof block.text === "string") return [block.text];
    if (Array.isArray(block.content)) return [textFromContent(block.content)];
    return [];
  }).filter(Boolean).join("\n");
}

function userTextFromContent(content) {
  if (!Array.isArray(content)) return textFromContent(content);
  return content.flatMap((block) => {
    if (!block || block.type !== "text" || typeof block.text !== "string") return [];
    if (/^\s*Attached file(?: metadata)?:/i.test(block.text)) return [];
    return [block.text];
  }).filter(Boolean).join("\n");
}

function attachedNamesFromContent(content) {
  if (!Array.isArray(content)) return [];
  return content.flatMap((block) => {
    if (!block || block.type !== "text" || typeof block.text !== "string") return [];
    const match = block.text.match(/^\s*Attached file(?: metadata)?:\s*([^\n(]+)/i);
    return match ? [match[1].trim()] : [];
  });
}

function eventText(event) {
  const data = event.data || {};
  if (event.type === "user/message") return userTextFromContent(data.content || (data.message && data.message.content));
  if (event.type === "assistant/message") return textFromContent((data.message && data.message.content) || data.content);
  if (event.type === "tool/call") return readableJson(data.arguments ?? data.args ?? data.input ?? {});
  if (event.type === "tool/result") {
    return textFromContent((data.message && data.message.content) || data.content) || readableJson(data.result ?? data);
  }
  if (event.type === "turn/end") {
    const reason = data.reason || {};
    return reason.kind === "error" ? ((reason.error && reason.error.message) || "Turn failed") : reason.kind || "completed";
  }
  if (event.type.startsWith("approval/")) return JSON.stringify(data, null, 2);
  return "";
}

function readableJson(value) {
  if (typeof value === "string") {
    try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; }
  }
  return JSON.stringify(value, null, 2);
}

function sessionTitle(summary) {
  const values = summary.projections && summary.projections.values;
  const title = values && values.title;
  if (typeof title === "string" && title.trim()) return title;
  if (title && typeof title.title === "string" && title.title.trim()) return title.title;
  if (summary.cwd) {
    const parts = summary.cwd.split("/").filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return summary.blank ? "New session" : "Untitled session";
}

function relativeTime(time) {
  if (!time) return "";
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000));
  if (seconds < 60) return "now";
  if (seconds < 3600) return Math.round(seconds / 60) + "m";
  if (seconds < 86400) return Math.round(seconds / 3600) + "h";
  return Math.round(seconds / 86400) + "d";
}

function modelLabel(groups, provider, model) {
  for (const group of groups || []) {
    if (group.id !== provider) continue;
    const found = (group.models || []).find((item) => item.id === model);
    return found ? (found.name || found.id) : model;
  }
  return model || "Choose model";
}

function assetUrl(path) {
  return new URL(path, import.meta.url).href;
}

function loadScript(path) {
  return new Promise((resolvePromise, rejectPromise) => {
    const script = document.createElement("script");
    script.src = assetUrl(path);
    script.async = true;
    script.onload = resolvePromise;
    script.onerror = () => rejectPromise(new Error("Could not load " + path));
    document.head.appendChild(script);
  });
}

function loadRenderers() {
  for (const path of ["vendor/katex/katex.min.css", "vendor/highlight.css"]) {
    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = assetUrl(path);
    document.head.appendChild(stylesheet);
  }
  return Promise.all([
    loadScript("vendor/marked.umd.js"),
    loadScript("vendor/purify.min.js"),
    loadScript("vendor/katex/katex.min.js"),
    loadScript("vendor/highlight.min.js"),
    loadScript("vendor/mermaid.min.js"),
  ]).then(() => {
    window.mermaid.initialize({
      startOnLoad: false,
      theme: "dark",
      securityLevel: "strict",
      themeVariables: {
        darkMode: true,
        background: "#0a1018",
        primaryColor: "#123148",
        primaryTextColor: "#edf8ff",
        primaryBorderColor: "#38bdf8",
        lineColor: "#91a9bd",
        secondaryColor: "#153b32",
        secondaryTextColor: "#d9fff2",
        secondaryBorderColor: "#45d6a1",
        tertiaryColor: "#392c18",
        tertiaryTextColor: "#fff0c7",
        tertiaryBorderColor: "#e7ad4f",
        noteBkgColor: "#202b3a",
        noteTextColor: "#f2f3f6",
        noteBorderColor: "#7f8da3",
        clusterBkg: "#101722",
        clusterBorder: "#38465b",
        edgeLabelBackground: "#0b111a",
        fontFamily: '"Segoe UI Variable", "Segoe UI", sans-serif',
      },
    });
  });
}

export function mount(host, root, win) {
  root.innerHTML = "";

  const style = document.createElement("style");
  style.textContent = `
[data-mv-app="chat"]{height:100%;display:flex;overflow:hidden;color:var(--tx);font-size:13px;background:color-mix(in srgb,var(--bg) 88%,transparent)}
[data-mv-app="chat"] *{box-sizing:border-box}
[data-mv-app="chat"] .as-local-icons{position:absolute;width:0;height:0;overflow:hidden;pointer-events:none}
[data-mv-app="chat"] button,[data-mv-app="chat"] input,[data-mv-app="chat"] textarea{font:inherit}
[data-mv-app="chat"] button:focus-visible,[data-mv-app="chat"] input:focus-visible,[data-mv-app="chat"] textarea:focus-visible{outline:2px solid var(--signal,#4c86ff);outline-offset:2px}
[data-mv-app="chat"] [hidden]{display:none!important}
[data-mv-app="chat"] ::selection{background:color-mix(in srgb,var(--signal,#4c86ff) 40%,transparent);color:var(--tx)}
[data-mv-app="chat"] .as-ico{width:16px;height:16px;display:block;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;flex:none}
[data-mv-app="chat"] .as-shell{height:100%;width:100%;display:flex;min-width:0}
[data-mv-app="chat"] .as-side{width:238px;flex:none;display:flex;flex-direction:column;min-width:0;background:color-mix(in srgb,var(--glass,#10131a) 84%,transparent);border-right:1px solid var(--glass-line,rgba(255,255,255,.1));transition:opacity 180ms cubic-bezier(.16,1,.3,1)}
[data-mv-app="chat"] .as-shell[data-side="closed"] .as-side{width:0;opacity:0;pointer-events:none;border-right:0;overflow:hidden;visibility:hidden}
[data-mv-app="chat"] .as-side-top{padding:12px;border-bottom:1px solid var(--glass-line,rgba(255,255,255,.1));display:grid;gap:9px}
[data-mv-app="chat"] .as-side-actions{display:flex;gap:7px}
[data-mv-app="chat"] .as-new{height:36px;flex:1;border:1px solid color-mix(in srgb,var(--signal,#4c86ff) 56%,transparent);border-radius:8px;background:color-mix(in srgb,var(--signal,#4c86ff) 20%,transparent);color:var(--tx);display:flex;align-items:center;justify-content:center;gap:7px;cursor:pointer;font-weight:650}
[data-mv-app="chat"] .as-new:hover{background:color-mix(in srgb,var(--signal,#4c86ff) 28%,transparent)}
[data-mv-app="chat"] .as-side-close,[data-mv-app="chat"] .as-trace-close{display:none;width:36px;height:36px;border:1px solid var(--glass-line);border-radius:8px;background:var(--glass-2);color:var(--tx-3);place-items:center;cursor:pointer}
[data-mv-app="chat"] .as-search{height:32px;border:1px solid var(--glass-line,rgba(255,255,255,.1));border-radius:8px;background:var(--glass-2,rgba(255,255,255,.05));color:var(--tx);padding:0 10px;width:100%}
[data-mv-app="chat"] .as-search::placeholder,[data-mv-app="chat"] .as-input::placeholder{color:var(--tx-3)}
[data-mv-app="chat"] .as-list{flex:1;overflow:auto;padding:8px;scrollbar-color:var(--glass-line-2) transparent;scrollbar-width:thin}
[data-mv-app="chat"] .as-group{padding:8px 8px 5px;font-size:9.5px;font-weight:750;letter-spacing:.1em;text-transform:uppercase;color:var(--tx-3)}
[data-mv-app="chat"] .as-session{width:100%;min-height:48px;border:0;border-radius:8px;background:transparent;color:var(--tx-3);padding:7px 8px;text-align:left;cursor:pointer;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;align-items:center}
[data-mv-app="chat"] .as-session:hover{background:var(--glass-2,rgba(255,255,255,.05));color:var(--tx-2)}
[data-mv-app="chat"] .as-session[aria-current="true"]{background:color-mix(in srgb,var(--signal,#4c86ff) 20%,transparent);color:var(--tx)}
[data-mv-app="chat"] .as-session-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:570}
[data-mv-app="chat"] .as-session-meta{font-family:var(--mono);font-size:9.5px;color:var(--tx-3)}
[data-mv-app="chat"] .as-running{width:6px;height:6px;border-radius:50%;background:var(--private,#3fcf95);box-shadow:0 0 0 3px color-mix(in srgb,var(--private,#3fcf95) 16%,transparent)}
[data-mv-app="chat"] .as-empty-side{padding:18px 10px;color:var(--tx-3);line-height:1.55}
[data-mv-app="chat"] .as-main{flex:1;min-width:0;display:flex;flex-direction:column;background:color-mix(in srgb,var(--bg) 94%,transparent)}
[data-mv-app="chat"] .as-toolbar{height:42px;flex:none;border-bottom:1px solid var(--glass-line,rgba(255,255,255,.1));display:flex;align-items:center;gap:8px;padding:0 10px;position:relative}
[data-mv-app="chat"] .as-toolbar-brand{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;align-items:center;gap:6px;color:var(--tx-3);font:650 9px/1 var(--mono);letter-spacing:.12em;pointer-events:none}
[data-mv-app="chat"] .as-toolbar-brand .as-ico{width:16px;height:16px;color:var(--signal,#5b8cff)}
[data-mv-app="chat"] .as-icon-btn{width:30px;height:30px;border:0;border-radius:7px;background:transparent;color:var(--tx-3);display:grid;place-items:center;cursor:pointer}
[data-mv-app="chat"] .as-icon-btn:hover,[data-mv-app="chat"] .as-icon-btn[aria-pressed="true"]{background:var(--glass-2,rgba(255,255,255,.06));color:var(--tx)}
[data-mv-app="chat"] .as-title{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:650}
[data-mv-app="chat"] .as-status{display:flex;align-items:center;gap:6px;font-family:var(--mono);font-size:10px;color:var(--tx-3)}
[data-mv-app="chat"] .as-status i{width:6px;height:6px;border-radius:50%;background:var(--private,#3fcf95)}
[data-mv-app="chat"] .as-status[data-state="reconnecting"] i{background:var(--public,#e0a33c)}
[data-mv-app="chat"] .as-thread{flex:1;min-height:0;overflow:auto;scrollbar-color:var(--glass-line-2) transparent;scrollbar-width:thin;padding:26px clamp(18px,4vw,54px) 18px}
[data-mv-app="chat"] .as-flow{width:min(760px,100%);margin:0 auto}
[data-mv-app="chat"] .as-welcome{min-height:100%;display:grid;place-items:center;text-align:center;color:var(--tx-3)}
[data-mv-app="chat"] .as-welcome-inner{max-width:46ch;padding:28px}
[data-mv-app="chat"] .as-mark{width:34px;margin:0 auto 14px;color:var(--private,#3fcf95)}
[data-mv-app="chat"] .as-welcome h2{font-size:20px;letter-spacing:-.02em;margin:0 0 7px;color:var(--tx)}
[data-mv-app="chat"] .as-welcome p{margin:0;line-height:1.65}
[data-mv-app="chat"] .as-msg{margin:0 0 24px;position:relative}
[data-mv-app="chat"] .as-msg[data-role="user"]{display:flex;flex-direction:column;align-items:flex-end}
[data-mv-app="chat"] .as-bubble{max-width:min(76%,620px);overflow-wrap:anywhere;line-height:1.65;color:var(--tx-2)}
[data-mv-app="chat"] .as-msg[data-role="user"] .as-bubble{padding:9px 12px;border-radius:12px 12px 3px 12px;border:1px solid var(--glass-line,rgba(255,255,255,.1));background:var(--glass-2,rgba(255,255,255,.06));color:var(--tx)}
[data-mv-app="chat"] .as-msg[data-role="user"] .as-bubble{white-space:pre-wrap}
[data-mv-app="chat"] .as-rich{font-size:13px;line-height:1.72}
[data-mv-app="chat"] .as-rich>*:first-child{margin-top:0}
[data-mv-app="chat"] .as-rich>*:last-child{margin-bottom:0}
[data-mv-app="chat"] .as-rich p{margin:0 0 12px}
[data-mv-app="chat"] .as-rich h1,[data-mv-app="chat"] .as-rich h2,[data-mv-app="chat"] .as-rich h3{color:var(--tx);line-height:1.25;margin:22px 0 9px;font-weight:680}
[data-mv-app="chat"] .as-rich h1{font-size:19px}[data-mv-app="chat"] .as-rich h2{font-size:16px}[data-mv-app="chat"] .as-rich h3{font-size:14px}
[data-mv-app="chat"] .as-rich ul,[data-mv-app="chat"] .as-rich ol{margin:0 0 12px;padding-left:22px}
[data-mv-app="chat"] .as-rich li+li{margin-top:3px}
[data-mv-app="chat"] .as-image-gallery{display:flex;flex-wrap:wrap;gap:7px;margin-top:9px}
[data-mv-app="chat"] .as-image-gallery img{width:112px;height:82px;object-fit:cover;border:1px solid var(--glass-line-2);border-radius:8px;background:var(--glass-2)}
[data-mv-app="chat"] .as-msg[data-role="user"] .as-image-gallery{width:min(72%,630px);justify-content:flex-end}
[data-mv-app="chat"] .as-msg[data-role="user"] .as-image-gallery img{width:min(240px,100%);height:auto;max-height:220px;aspect-ratio:4/3}
[data-mv-app="chat"] .as-image-missing,[data-mv-app="chat"] .as-message-file{font:10px/1.4 var(--mono);color:var(--tx-3)}
[data-mv-app="chat"] .as-message-files{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
[data-mv-app="chat"] .as-message-file{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:4px 7px;border:1px solid var(--glass-line);border-radius:6px;background:var(--glass-2)}
[data-mv-app="chat"] .as-rich a{color:color-mix(in srgb,var(--signal,#5b8cff) 78%,white);text-decoration-color:color-mix(in srgb,var(--signal,#5b8cff) 55%,transparent);text-underline-offset:3px}
[data-mv-app="chat"] .as-rich blockquote{margin:14px 0;padding:5px 0 5px 12px;border-left:1px solid var(--glass-line-2);color:var(--tx-3)}
[data-mv-app="chat"] .as-rich :not(pre)>code{font:11.5px/1.45 var(--mono);padding:2px 5px;border:1px solid var(--glass-line);border-radius:5px;background:var(--glass-2);color:#b5c8ff}
[data-mv-app="chat"] .as-code{margin:14px 0;border:1px solid var(--glass-line-2);border-radius:10px;background:#0b0f16;overflow:hidden}
[data-mv-app="chat"] .as-code-head{height:35px;padding:0 10px;border-bottom:1px solid var(--glass-line);display:flex;align-items:center;gap:7px;color:var(--tx-3);font:10px/1 var(--mono)}
[data-mv-app="chat"] .as-code-head span{color:var(--tx-2)}
[data-mv-app="chat"] .as-code-copy{margin-left:auto;height:25px;border:0;border-radius:6px;background:transparent;color:var(--tx-3);display:flex;align-items:center;gap:5px;padding:0 6px;cursor:pointer}
[data-mv-app="chat"] .as-code-copy:hover{background:var(--glass-2);color:var(--tx)}
[data-mv-app="chat"] .as-code pre{margin:0;padding:13px 14px;overflow:auto;color:#d6dbe6;font:12px/1.65 var(--mono);tab-size:2;white-space:pre}
[data-mv-app="chat"] .as-code code{font:inherit}
[data-mv-app="chat"] .as-rich table{width:100%;margin:14px 0;border-collapse:collapse;font-size:12px}
[data-mv-app="chat"] .as-rich th,[data-mv-app="chat"] .as-rich td{padding:7px 9px;border:1px solid var(--glass-line);text-align:left;vertical-align:top}
[data-mv-app="chat"] .as-rich th{color:var(--tx);background:var(--glass-2);font-weight:650}
[data-mv-app="chat"] .as-math-display{overflow:auto;margin:14px 0;padding:14px;border:1px solid var(--glass-line);border-radius:9px;background:color-mix(in srgb,var(--glass-2) 72%,transparent);text-align:center}
[data-mv-app="chat"] .katex{font-size:1.05em;color:#dce4f6}
[data-mv-app="chat"] .as-diagram{margin:14px 0;padding:14px;border:1px solid var(--glass-line-2);border-radius:10px;background:color-mix(in srgb,var(--glass-2) 78%,transparent);overflow:auto}
[data-mv-app="chat"] .as-diagram-canvas>svg{display:block;width:100%;height:100%;margin:auto}
[data-mv-app="chat"] .as-diagram-error{color:var(--accent,#ff5a60);font:11px/1.55 var(--mono)}
[data-mv-app="chat"] .as-author{display:flex;align-items:center;gap:7px;margin:0 0 7px;font-size:11px;font-weight:650;color:var(--tx-3)}
[data-mv-app="chat"] .as-author .as-ico{width:15px;height:11px;color:var(--private,#3fcf95)}
[data-mv-app="chat"] .as-msg-meta{margin-top:8px;font-family:var(--mono);font-size:9.5px;color:var(--tx-3);display:flex;gap:9px}
[data-mv-app="chat"] .as-thinking{display:flex;align-items:center;gap:8px;color:var(--tx-3);font-family:var(--mono);font-size:10.5px}
[data-mv-app="chat"] .as-thinking i{width:5px;height:5px;border-radius:50%;background:var(--private,#3fcf95);animation:as-pulse 1.2s ease-in-out infinite}
[data-mv-app="chat"] .as-reasoning{margin:0 0 12px;border:1px solid color-mix(in srgb,var(--signal,#5b8cff) 30%,var(--glass-line));border-radius:9px;background:color-mix(in srgb,var(--glass-2) 70%,transparent);overflow:hidden;transition:border-color 180ms ease,background 180ms ease}
[data-mv-app="chat"] .as-reasoning[open]{background:color-mix(in srgb,var(--glass-2) 90%,transparent)}
[data-mv-app="chat"] .as-reasoning summary{height:34px;padding:0 10px;display:flex;align-items:center;gap:8px;color:var(--tx-2);font:10.5px/1 var(--mono);cursor:pointer;list-style:none;user-select:none}
[data-mv-app="chat"] .as-reasoning summary::-webkit-details-marker{display:none}
[data-mv-app="chat"] .as-reasoning summary::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--signal,#5b8cff);box-shadow:0 0 0 3px color-mix(in srgb,var(--signal,#5b8cff) 16%,transparent);flex:none}
[data-mv-app="chat"] .as-reasoning summary::after{content:"";margin-left:auto;width:6px;height:6px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(45deg) translateY(-2px);transition:transform 180ms ease}
[data-mv-app="chat"] .as-reasoning[open] summary::after{transform:rotate(225deg) translate(-2px,-2px)}
[data-mv-app="chat"] .as-reasoning-body{max-height:250px;overflow:auto;border-top:1px solid var(--glass-line);padding:9px 10px;color:var(--tx-3);font:10.5px/1.65 var(--mono);white-space:pre-wrap;animation:as-reveal 180ms cubic-bezier(.16,1,.3,1)}
@keyframes as-reveal{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}
@keyframes as-pulse{50%{opacity:.25;transform:scale(.72)}}
[data-mv-app="chat"] .as-live-activity{margin:8px 0 15px;border-left:1px solid var(--as-line-hi);padding-left:12px;color:var(--tx-3);font:10.5px/1.5 var(--mono)}
[data-mv-app="chat"] .as-live-phase{min-height:28px;display:flex;align-items:center;gap:8px}
[data-mv-app="chat"] .as-live-phase i{width:6px;height:6px;border-radius:50%;background:var(--as-cyan);box-shadow:0 0 0 4px rgba(98,214,255,.08);animation:as-pulse 1.2s ease-in-out infinite}
[data-mv-app="chat"] .as-live-phase[data-state="done"] i{background:var(--private,#3fcf95);animation:none}
[data-mv-app="chat"] .as-live-tool{border-top:1px solid rgba(164,190,224,.09)}
[data-mv-app="chat"] .as-live-tool summary{min-height:34px;display:grid;grid-template-columns:7px minmax(0,1fr) auto;align-items:center;gap:8px;cursor:pointer;list-style:none;color:#9eabba}
[data-mv-app="chat"] .as-live-tool summary::-webkit-details-marker{display:none}
[data-mv-app="chat"] .as-live-tool summary i{width:6px;height:6px;border-radius:50%;background:var(--public,#e0a33c)}
[data-mv-app="chat"] .as-live-tool[data-state="done"] summary i{background:var(--private,#3fcf95)}
[data-mv-app="chat"] .as-live-tool[data-state="error"] summary i{background:var(--accent,#ff5a60)}
[data-mv-app="chat"] .as-live-tool-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#bdc8d5}
[data-mv-app="chat"] .as-live-tool-status{color:#6f7d90;font-size:9px}
[data-mv-app="chat"] .as-live-tool pre{max-height:150px;overflow:auto;margin:0 0 9px;padding:8px 10px;border-radius:7px;background:rgba(3,7,12,.46);color:#7f8da0;white-space:pre-wrap;overflow-wrap:anywhere}
[data-mv-app="chat"] .as-tool-stack{margin:8px 0 22px;border-block:1px solid var(--glass-line,rgba(255,255,255,.1))}
[data-mv-app="chat"] .as-tool{min-height:34px;display:grid;grid-template-columns:8px minmax(0,1fr) auto;gap:8px;align-items:center;color:var(--tx-3);font-size:11.5px;border-bottom:1px solid var(--glass-line,rgba(255,255,255,.07))}
[data-mv-app="chat"] .as-tool:last-child{border-bottom:0}
[data-mv-app="chat"] .as-tool i{width:6px;height:6px;border-radius:50%;background:var(--private,#3fcf95)}
[data-mv-app="chat"] .as-tool[data-state="call"] i{background:var(--public,#e0a33c)}
[data-mv-app="chat"] .as-tool-name{font-family:var(--mono);color:var(--tx-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="chat"] .as-tool-kind{font-family:var(--mono);font-size:9.5px;color:var(--tx-3)}
[data-mv-app="chat"] .as-error{padding:11px 12px;border:1px solid color-mix(in srgb,var(--accent,#ff5a60) 45%,transparent);border-radius:8px;color:#f0b3b5;background:color-mix(in srgb,var(--accent,#ff5a60) 8%,transparent);line-height:1.55}
[data-mv-app="chat"] .as-error strong{display:block;color:#ffd2d4;font-size:12px}
[data-mv-app="chat"] .as-error p{margin:3px 0 0;color:#b99094;font-size:11px}
[data-mv-app="chat"] .as-error button{margin-top:8px;min-height:28px;padding:0 9px;border:1px solid rgba(255,126,133,.35);border-radius:6px;background:rgba(255,126,133,.08);color:#ffd2d4;cursor:pointer;font-size:10.5px}
[data-mv-app="chat"] .as-error button:hover{background:rgba(255,126,133,.14)}
[data-mv-app="chat"] .as-approval{width:min(760px,100%);margin:0 auto 10px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--public,#e0a33c) 50%,transparent);border-radius:8px;background:color-mix(in srgb,var(--public,#e0a33c) 9%,transparent)}
[data-mv-app="chat"] .as-approval-head{font-family:var(--mono);font-size:11.5px;color:var(--public,#e0a33c)}
[data-mv-app="chat"] .as-approval p{margin:4px 0 9px;color:var(--tx-3);font-size:11.5px}
[data-mv-app="chat"] .as-approval-actions{display:flex;gap:7px}
[data-mv-app="chat"] .as-approval-actions button{min-height:30px;border-radius:7px;border:1px solid var(--glass-line-2);background:transparent;color:var(--tx-2);padding:0 11px;cursor:pointer}
[data-mv-app="chat"] .as-approval-actions button:first-child{color:var(--private,#3fcf95);border-color:currentColor}
[data-mv-app="chat"] .as-compose-wrap{flex:none;padding:0 14px 12px}
.win.maxed [data-mv-app="chat"] .as-compose-wrap{padding-bottom:calc(var(--dock-h,80px) + 8px)}
[data-mv-app="chat"] .as-approvals{width:min(760px,100%);margin:0 auto}
[data-mv-app="chat"] .as-compose{width:min(760px,100%);margin:0 auto;border:1px solid var(--glass-line-2,rgba(255,255,255,.16));border-radius:10px;background:var(--glass-2,rgba(255,255,255,.055));box-shadow:0 12px 30px rgba(0,0,0,.14);position:relative}
[data-mv-app="chat"] .as-attachment-list{display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px 0}
[data-mv-app="chat"] .as-attachment-list:empty{display:none}
[data-mv-app="chat"] .as-attachment{max-width:220px;height:29px;border:1px solid var(--glass-line-2);border-radius:7px;background:var(--glass-3);display:flex;align-items:center;gap:6px;padding:0 6px 0 8px;color:var(--tx-2);font:10px/1 var(--mono)}
[data-mv-app="chat"] .as-attachment-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="chat"] .as-attachment-remove{width:20px;height:20px;border:0;border-radius:5px;background:transparent;color:var(--tx-3);display:grid;place-items:center;cursor:pointer}
[data-mv-app="chat"] .as-attachment-remove:hover{background:color-mix(in srgb,var(--accent,#ff5a60) 15%,transparent);color:var(--accent,#ff5a60)}
[data-mv-app="chat"] .as-input{width:100%;min-height:52px;max-height:150px;resize:none;border:0;background:transparent;color:var(--tx);padding:13px 14px 8px;line-height:1.5;outline:0}
[data-mv-app="chat"] .as-input:focus-visible{outline:0}
[data-mv-app="chat"] .as-compose-foot{height:38px;display:flex;align-items:center;gap:7px;padding:0 7px 7px}
[data-mv-app="chat"] .as-model-btn{height:29px;max-width:min(330px,60%);border:0;border-radius:7px;background:transparent;color:var(--tx-3);padding:0 8px;display:flex;align-items:center;gap:7px;cursor:pointer}
[data-mv-app="chat"] .as-model-btn:hover,[data-mv-app="chat"] .as-model-btn[aria-expanded="true"]{background:var(--glass-3,rgba(255,255,255,.08));color:var(--tx)}
[data-mv-app="chat"] .as-model-dot{width:6px;height:6px;border-radius:50%;background:var(--public,#e0a33c);flex:none}
[data-mv-app="chat"] .as-model-dot[data-local="true"]{background:var(--private,#3fcf95)}
[data-mv-app="chat"] .as-model-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="chat"] .as-residency{font-size:9.5px;color:var(--tx-3);white-space:nowrap}
[data-mv-app="chat"] .as-send{margin-left:auto;width:30px;height:30px;border:0;border-radius:7px;background:var(--signal,#367fd3);color:#fff;display:grid;place-items:center;cursor:pointer}
[data-mv-app="chat"] .as-send:hover{filter:brightness(1.08)}
[data-mv-app="chat"] .as-send:disabled{opacity:.38;cursor:not-allowed}
[data-mv-app="chat"] .as-model-backdrop{position:absolute;inset:0;z-index:29;background:rgba(2,5,9,.78);backdrop-filter:blur(5px);animation:as-fade-in 160ms ease-out}
[data-mv-app="chat"] .as-model-pop{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(720px,calc(100% - 32px));max-height:calc(100% - 32px);overflow:auto;z-index:30;padding:7px;border:1px solid var(--glass-line-2);border-radius:10px;background:color-mix(in srgb,var(--bg) 98%,#0d1622);box-shadow:0 24px 80px rgba(0,0,0,.72);animation:as-modal-in 180ms cubic-bezier(.16,1,.3,1)}
[data-mv-app="chat"] .as-model-pop[hidden]{display:none}
[data-mv-app="chat"] .as-model-find{position:sticky;top:-7px;z-index:1;padding:5px;background:color-mix(in srgb,var(--bg) 96%,transparent)}
[data-mv-app="chat"] .as-model-find input{width:100%;height:32px;border:1px solid var(--glass-line-2);border-radius:7px;background:var(--glass-2);color:var(--tx);padding:0 9px}
[data-mv-app="chat"] .as-model-group{padding:9px 8px 4px;color:var(--tx-3);font-size:9px;font-weight:750;letter-spacing:.1em;text-transform:uppercase}
[data-mv-app="chat"] .as-model-empty{padding:36px 18px;text-align:center;color:var(--tx-3);font-size:11.5px}
[data-mv-app="chat"] .as-model-row{width:100%;min-height:58px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--tx-3);display:grid;grid-template-columns:12px minmax(0,1fr) auto;align-items:center;gap:8px;padding:8px;text-align:left;cursor:pointer}
[data-mv-app="chat"] .as-model-row:hover{background:var(--glass-3);color:var(--tx)}
[data-mv-app="chat"] .as-model-row[aria-pressed="true"]{color:var(--tx);border-color:color-mix(in srgb,var(--signal,#5b8cff) 75%,transparent);background:color-mix(in srgb,var(--signal,#5b8cff) 9%,transparent)}
[data-mv-app="chat"] .as-check{opacity:0;color:var(--private,#3fcf95);display:grid;place-items:center}
[data-mv-app="chat"] .as-check .as-ico{width:12px;height:12px}
[data-mv-app="chat"] .as-model-row[aria-pressed="true"] .as-check{opacity:1}
[data-mv-app="chat"] .as-model-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="chat"] .as-model-detail{display:grid;gap:4px;min-width:0}
[data-mv-app="chat"] .as-model-topline{display:flex;align-items:center;gap:6px;min-width:0;font-weight:650;color:var(--tx-2)}
[data-mv-app="chat"] .as-model-desc{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;color:var(--tx-3)}
[data-mv-app="chat"] .as-model-res{font:9px/1.2 var(--mono);padding:3px 6px;border:1px solid currentColor;border-radius:999px;color:var(--public,#e0a33c);white-space:nowrap}
[data-mv-app="chat"] .as-model-res[data-local="true"]{color:var(--private,#3fcf95)}
[data-mv-app="chat"] .as-trace{width:300px;flex:none;display:flex;flex-direction:column;border-left:1px solid var(--glass-line,rgba(255,255,255,.1));background:color-mix(in srgb,var(--glass,#10131a) 84%,transparent);transition:opacity 180ms cubic-bezier(.16,1,.3,1)}
[data-mv-app="chat"] .as-shell[data-trace="closed"] .as-trace{width:0;opacity:0;pointer-events:none;border-left:0;overflow:hidden;visibility:hidden}
[data-mv-app="chat"] .as-trace-head{height:42px;flex:none;border-bottom:1px solid var(--glass-line);display:flex;align-items:center;gap:8px;padding:0 11px;font-weight:650}
[data-mv-app="chat"] .as-trace-head span{flex:1}
[data-mv-app="chat"] .as-trace-summary{padding:10px 12px;border-bottom:1px solid var(--glass-line);display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
[data-mv-app="chat"] .as-stat b{display:block;font-family:var(--mono);font-size:13px;color:var(--tx)}
[data-mv-app="chat"] .as-stat span{font-size:9.5px;color:var(--tx-3)}
[data-mv-app="chat"] .as-trace-list{flex:1;overflow:auto;padding:9px 11px;scrollbar-width:thin;scrollbar-color:var(--glass-line-2) transparent}
[data-mv-app="chat"] .as-event{position:relative;padding:0 0 13px 14px;border-left:1px solid var(--glass-line-2);margin-left:4px}
[data-mv-app="chat"] .as-event::before{content:"";position:absolute;left:-4px;top:4px;width:7px;height:7px;border-radius:50%;background:var(--tx-4)}
[data-mv-app="chat"] .as-event[data-kind="tool"]::before{background:var(--signal,#4c86ff)}
[data-mv-app="chat"] .as-event[data-kind="user"]::before{background:var(--private,#3fcf95)}
[data-mv-app="chat"] .as-event[data-kind="approval"]::before{background:var(--public,#e0a33c)}
[data-mv-app="chat"] .as-event[data-kind="context"]::before{background:var(--cyan,#4fd1c5)}
[data-mv-app="chat"] .as-event-type{font-family:var(--mono);font-size:10px;color:var(--tx-2);overflow-wrap:anywhere}
[data-mv-app="chat"] .as-event-time{font-family:var(--mono);font-size:9px;color:var(--tx-3);margin-top:2px}
[data-mv-app="chat"] .as-event pre{max-height:96px;overflow:auto;margin:5px 0 0;padding:6px;border-radius:6px;background:var(--glass-2);color:var(--tx-3);font:9.5px/1.45 var(--mono);white-space:pre-wrap;overflow-wrap:anywhere}
[data-mv-app="chat"] .as-loading{padding:18px;color:var(--tx-3);font-family:var(--mono);font-size:10.5px}

/* 2026 Assistant visual system: sovereign glass, readable output, visible execution. */
[data-mv-app="chat"]{--as-blue:#54a7ff;--as-cyan:#62d6ff;--as-ink:#070b12;--as-panel:rgba(13,19,29,.78);--as-raised:rgba(24,32,45,.72);--as-line:rgba(164,190,224,.14);--as-line-hi:rgba(164,204,255,.24);font-family:"Segoe UI Variable","Aptos",sans-serif;background:linear-gradient(180deg,rgba(7,11,18,.96),rgba(4,7,12,.99));isolation:isolate}
[data-mv-app="chat"]::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(80% 65% at 56% -12%,rgba(43,111,173,.18),transparent 65%),linear-gradient(112deg,transparent 34%,rgba(91,166,235,.035) 48%,transparent 63%)}
[data-mv-app="chat"] .as-shell{background:rgba(4,7,12,.28)}
[data-mv-app="chat"] .as-side{width:260px;background:linear-gradient(180deg,rgba(17,23,34,.86),rgba(8,12,19,.9));border-right:1px solid var(--as-line);box-shadow:inset -1px 0 rgba(255,255,255,.02);backdrop-filter:blur(24px) saturate(1.15)}
[data-mv-app="chat"] .as-side-top{padding:16px 14px 13px;gap:10px;border-color:var(--as-line)}
[data-mv-app="chat"] .as-new{height:40px;border:1px solid rgba(101,172,255,.46);border-radius:9px;background:linear-gradient(180deg,rgba(77,153,239,.92),rgba(54,122,202,.9));box-shadow:inset 0 1px rgba(255,255,255,.16),0 8px 24px rgba(16,84,153,.18);font-size:12.5px;transition:transform 140ms ease,filter 180ms ease,box-shadow 180ms ease}
[data-mv-app="chat"] .as-new:hover{background:linear-gradient(180deg,rgba(91,167,250,.98),rgba(61,133,218,.96));box-shadow:inset 0 1px rgba(255,255,255,.2),0 10px 28px rgba(16,84,153,.25)}
[data-mv-app="chat"] .as-new:active{transform:translateY(1px)}
[data-mv-app="chat"] .as-search{height:36px;padding:0 12px;border-color:var(--as-line);border-radius:9px;background:rgba(255,255,255,.035);transition:border-color 180ms ease,background 180ms ease}
[data-mv-app="chat"] .as-search:focus{border-color:rgba(84,167,255,.6);background:rgba(255,255,255,.05)}
[data-mv-app="chat"] .as-list{padding:10px 9px 18px}
[data-mv-app="chat"] .as-group{padding:14px 10px 6px;color:#667286;font-size:9px;letter-spacing:.14em}
[data-mv-app="chat"] .as-session{min-height:50px;padding:8px 10px;border-radius:9px;color:#8994a7;transition:background 160ms ease,color 160ms ease,transform 160ms ease}
[data-mv-app="chat"] .as-session:hover{background:rgba(255,255,255,.045);color:#d8e0eb;transform:translateX(2px)}
[data-mv-app="chat"] .as-session[aria-current="true"]{background:linear-gradient(90deg,rgba(69,139,218,.26),rgba(69,139,218,.1));box-shadow:inset 1px 0 rgba(114,185,255,.88);color:#f3f7fc}
[data-mv-app="chat"] .as-session-title{font-size:12.5px;font-weight:590}
[data-mv-app="chat"] .as-main{background:transparent;position:relative}
[data-mv-app="chat"] .as-toolbar{height:54px;padding:0 16px;border-color:var(--as-line);background:rgba(8,12,19,.55);backdrop-filter:blur(18px) saturate(1.12)}
[data-mv-app="chat"] .as-toolbar::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,transparent,rgba(99,188,255,.24),transparent)}
[data-mv-app="chat"] .as-toolbar-brand{gap:8px;color:#b9c5d5;font-size:10px;letter-spacing:.16em}
[data-mv-app="chat"] .as-toolbar-brand .as-ico{width:23px;height:18px;color:#8bcaff;filter:drop-shadow(0 0 9px rgba(77,169,255,.35))}
[data-mv-app="chat"] .as-title{font-size:12.5px;color:#d9e2ee}
[data-mv-app="chat"] .as-icon-btn{width:32px;height:32px;border-radius:8px;transition:background 160ms ease,color 160ms ease,transform 140ms ease}
[data-mv-app="chat"] .as-icon-btn:hover,[data-mv-app="chat"] .as-icon-btn[aria-pressed="true"]{background:rgba(255,255,255,.07);color:#eef7ff}
[data-mv-app="chat"] .as-icon-btn:active{transform:scale(.96)}
[data-mv-app="chat"] .as-status{padding:4px 8px;border:1px solid var(--as-line);border-radius:999px;background:rgba(255,255,255,.025);font-size:9px}
[data-mv-app="chat"] .as-thread{padding:36px clamp(24px,5vw,72px) 24px;scroll-behavior:auto}
[data-mv-app="chat"] .as-flow{width:min(840px,100%)}
[data-mv-app="chat"] .as-welcome{min-height:100%;position:relative}
[data-mv-app="chat"] .as-welcome::before{content:"";position:absolute;left:50%;top:9%;width:1px;height:54%;background:linear-gradient(transparent,rgba(100,190,255,.22),transparent);filter:blur(.3px)}
[data-mv-app="chat"] .as-welcome-inner{position:relative;z-index:1;max-width:620px;padding:44px 24px 70px}
[data-mv-app="chat"] .as-mark-stage{width:92px;height:92px;margin:0 auto 24px;border:1px solid rgba(154,213,255,.22);border-radius:50%;display:grid;place-items:center;background:linear-gradient(145deg,rgba(134,206,255,.11),rgba(76,92,156,.08));box-shadow:inset 0 1px rgba(255,255,255,.14),0 28px 70px rgba(31,110,176,.18);backdrop-filter:blur(20px)}
[data-mv-app="chat"] .as-mark{width:51px;height:38px;margin:0;color:#a8dbff;filter:drop-shadow(0 0 16px rgba(86,175,255,.46))}
[data-mv-app="chat"] .as-welcome h2{margin:0 0 10px;font-size:28px;line-height:1.18;font-weight:650;letter-spacing:0;color:#f4f8fc;text-wrap:balance}
[data-mv-app="chat"] .as-welcome p{max-width:52ch;margin:0 auto;color:#8794a7;font-size:13.5px;line-height:1.65;text-wrap:pretty}
[data-mv-app="chat"] .as-starters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:28px}
[data-mv-app="chat"] .as-starters button{min-height:48px;padding:9px 12px;border:1px solid var(--as-line);border-radius:9px;background:rgba(20,28,40,.56);color:#aeb9c8;font-size:11.5px;cursor:pointer;transition:border-color 180ms ease,background 180ms ease,color 180ms ease,transform 160ms ease}
[data-mv-app="chat"] .as-starters button:hover{border-color:rgba(104,180,255,.42);background:rgba(31,48,68,.7);color:#edf7ff;transform:translateY(-2px)}
[data-mv-app="chat"] .as-msg{margin-bottom:32px;animation:as-message-in 240ms cubic-bezier(.16,1,.3,1)}
@keyframes as-message-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
[data-mv-app="chat"] .as-msg[data-role="user"]{align-items:flex-start}
[data-mv-app="chat"] .as-msg[data-role="user"] .as-bubble{max-width:min(72%,630px);padding:11px 15px;border:1px solid rgba(91,166,244,.25);border-radius:14px 14px 4px 14px;background:linear-gradient(145deg,rgba(31,71,109,.46),rgba(16,34,54,.64));box-shadow:inset 0 1px rgba(255,255,255,.05),0 12px 30px rgba(0,0,0,.12);font-size:13.5px}
[data-mv-app="chat"] .as-author{margin-bottom:10px;gap:9px;color:#aeb9c8;font-size:11.5px}
[data-mv-app="chat"] .as-author .as-ico{width:28px;height:28px;padding:7px;border:1px solid rgba(107,195,255,.24);border-radius:9px;background:linear-gradient(145deg,rgba(44,158,218,.82),rgba(49,91,171,.86));color:#fff;box-shadow:0 8px 22px rgba(27,111,180,.22)}
[data-mv-app="chat"] .as-bubble{max-width:100%}
[data-mv-app="chat"] .as-rich{font-size:14px;line-height:1.75;color:#cdd6e2}
[data-mv-app="chat"] .as-rich p{margin-bottom:14px}
[data-mv-app="chat"] .as-rich h1,[data-mv-app="chat"] .as-rich h2,[data-mv-app="chat"] .as-rich h3{color:#f2f6fb;letter-spacing:0}
[data-mv-app="chat"] .as-rich h1{font-size:22px}[data-mv-app="chat"] .as-rich h2{font-size:18px}[data-mv-app="chat"] .as-rich h3{font-size:15px}
[data-mv-app="chat"] .as-rich strong{color:#eef4fb;font-weight:650}
[data-mv-app="chat"] .as-stream-caret{display:inline-block;width:2px;height:1.05em;margin-left:3px;vertical-align:-.14em;border-radius:2px;background:var(--as-cyan);box-shadow:0 0 10px rgba(98,214,255,.5);animation:as-caret 760ms steps(1,end) infinite}
@keyframes as-caret{50%{opacity:.12}}
[data-mv-app="chat"] .as-code{margin:18px 0;border-color:rgba(127,160,201,.2);border-radius:12px;background:#080d14;box-shadow:inset 0 1px rgba(255,255,255,.025),0 16px 40px rgba(0,0,0,.18)}
[data-mv-app="chat"] .as-code-head{height:42px;padding:0 13px;border-color:rgba(127,160,201,.16);background:linear-gradient(180deg,rgba(27,36,50,.9),rgba(18,25,36,.9));font-size:10px}
[data-mv-app="chat"] .as-code-kind,[data-mv-app="chat"] .as-diagram-kind{color:#8190a5!important;font-weight:700;letter-spacing:.12em}
[data-mv-app="chat"] .as-code-live{margin-left:auto!important;color:#59d9a3!important;font-size:9px}
[data-mv-app="chat"] .as-code-copy{margin-left:0;height:28px;padding:0 8px}
[data-mv-app="chat"] .as-code pre{padding:17px 18px;color:#d8dee9;font-size:12.5px;line-height:1.72;background:#080d14}
[data-mv-app="chat"] .as-code .hljs{background:transparent!important;padding:0!important}
[data-mv-app="chat"] .as-math-display{margin:18px 0;padding:24px 18px;border-color:rgba(117,155,199,.19);border-radius:12px;background:linear-gradient(145deg,rgba(29,39,54,.82),rgba(19,26,37,.88));box-shadow:inset 0 1px rgba(255,255,255,.04)}
[data-mv-app="chat"] .katex{color:#edf4ff;font-size:1.12em}
[data-mv-app="chat"] .as-diagram{margin:18px 0;padding:0;border-color:rgba(126,161,204,.22);border-radius:12px;background:#0a0f17;box-shadow:0 16px 42px rgba(0,0,0,.2)}
[data-mv-app="chat"] .as-diagram-head{height:42px;padding:0 13px;border-bottom:1px solid var(--as-line);display:flex;align-items:center;gap:9px;color:#9aa8ba;font:10px/1 var(--mono);background:linear-gradient(180deg,rgba(27,36,50,.9),rgba(18,25,36,.9))}
[data-mv-app="chat"] .as-diagram-status{color:#5dd3a1;font-size:9px}
[data-mv-app="chat"] .as-diagram-controls{margin-left:auto;display:flex;align-items:center;gap:4px}
[data-mv-app="chat"] .as-diagram-controls button{width:28px;height:28px;border:1px solid transparent;border-radius:6px;background:transparent;color:#8997aa;display:grid;place-items:center;cursor:pointer}
[data-mv-app="chat"] .as-diagram-controls button:hover,[data-mv-app="chat"] .as-diagram-controls button[aria-pressed="true"]{border-color:var(--as-line-hi);background:rgba(255,255,255,.06);color:#eef7ff}
[data-mv-app="chat"] .as-diagram-controls button[aria-pressed="true"]{color:var(--as-cyan)}
[data-mv-app="chat"] .as-diagram-canvas{height:clamp(240px,44vh,520px);min-height:0;padding:16px;display:grid;place-items:center;overflow:hidden;touch-action:none;background-color:#0b1119;background-image:radial-gradient(rgba(150,175,204,.13) .8px,transparent .8px);background-size:20px 20px}
[data-mv-app="chat"] .as-diagram-canvas[data-pan="true"]{cursor:grab}
[data-mv-app="chat"] .as-diagram-canvas[data-dragging="true"]{cursor:grabbing}
[data-mv-app="chat"] .as-diagram-canvas>svg{display:block;width:100%!important;height:100%!important;max-width:none!important;margin:auto;transform-origin:center;transition:transform 140ms cubic-bezier(.16,1,.3,1);filter:drop-shadow(0 10px 18px rgba(0,0,0,.22));user-select:none}
[data-mv-app="chat"] .as-diagram-canvas[data-dragging="true"]>svg{transition:none}
[data-mv-app="chat"] .as-diagram-pending{display:flex;align-items:center;gap:9px;color:#7f8da0;font:10.5px/1.5 var(--mono)}
[data-mv-app="chat"] .as-diagram-pending i{width:8px;height:8px;border-radius:50%;background:var(--as-cyan);box-shadow:0 0 0 4px rgba(98,214,255,.1);animation:as-pulse 1.1s ease-in-out infinite}
[data-mv-app="chat"] .as-diagram-source{width:100%;max-height:220px;margin:0;overflow:auto;color:#8090a4;font:11px/1.6 var(--mono);white-space:pre-wrap}
[data-mv-app="chat"] .as-diagram-actions{height:44px;padding:0 12px;border-top:1px solid var(--as-line);display:flex;align-items:center;justify-content:flex-end;gap:7px;background:rgba(19,25,35,.86)}
[data-mv-app="chat"] .as-diagram-actions button{width:auto;min-width:0;flex:0 0 auto;height:28px;padding:0 9px;border:1px solid var(--as-line);border-radius:7px;background:rgba(255,255,255,.025);color:#9aa7b7;display:flex;align-items:center;gap:6px;font-size:10px;cursor:pointer}
[data-mv-app="chat"] .as-diagram-actions button:hover{border-color:rgba(106,180,255,.36);color:#eef7ff}
[data-mv-app="chat"] .as-reasoning{margin:0 0 14px;border:0;border-radius:10px;background:transparent;overflow:visible}
[data-mv-app="chat"] .as-reasoning[open]{background:rgba(18,25,36,.58);box-shadow:inset 0 0 0 1px var(--as-line)}
[data-mv-app="chat"] .as-reasoning summary{height:38px;padding:0 5px;color:#8d99aa;font-size:10px;letter-spacing:.025em}
[data-mv-app="chat"] .as-reasoning[open] summary{padding-inline:10px}
[data-mv-app="chat"] .as-reasoning summary::before{display:none}
[data-mv-app="chat"] .as-thought-icon{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:linear-gradient(145deg,rgba(36,170,220,.9),rgba(43,103,188,.92));color:#fff;box-shadow:0 7px 18px rgba(31,117,183,.22);position:relative;overflow:hidden}
[data-mv-app="chat"] .as-thought-icon::after{content:"";position:absolute;inset:-40% auto -40% -80%;width:45%;transform:rotate(18deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:as-scan 1.65s ease-in-out infinite}
@keyframes as-scan{55%,100%{left:150%}}
[data-mv-app="chat"] .as-thought-icon .as-ico{width:14px;height:14px}
[data-mv-app="chat"] .as-thought-label{color:#b7c1cf;font-weight:650}
[data-mv-app="chat"] .as-thought-time{color:#6ed2ff;font-variant-numeric:tabular-nums}
[data-mv-app="chat"] .as-reasoning-state{color:#657286}
[data-mv-app="chat"] .as-reasoning-body{max-height:300px;padding:12px 14px 14px;border-color:var(--as-line);color:#8e9bad;background:rgba(3,7,12,.28);font-size:10.5px;line-height:1.72}
[data-mv-app="chat"] .as-tool-stack{margin:10px 0 22px;border:1px solid var(--as-line);border-radius:10px;overflow:hidden;background:rgba(20,27,38,.58)}
[data-mv-app="chat"] .as-tool{min-height:40px;padding:0 11px;border-color:var(--as-line)}
[data-mv-app="chat"] .as-msg-meta{margin-top:11px;color:#687487}
[data-mv-app="chat"] .as-compose-wrap{padding:0 20px 18px;background:linear-gradient(transparent,rgba(5,8,13,.82) 30%)}
[data-mv-app="chat"] .as-approvals,[data-mv-app="chat"] .as-compose{width:min(840px,100%)}
[data-mv-app="chat"] .as-compose{border-color:rgba(132,177,226,.24);border-radius:14px;background:linear-gradient(145deg,rgba(23,31,43,.9),rgba(13,19,28,.92));box-shadow:inset 0 1px rgba(255,255,255,.055),0 18px 48px rgba(0,0,0,.28);backdrop-filter:blur(22px) saturate(1.12);transition:border-color 180ms ease,box-shadow 180ms ease}
[data-mv-app="chat"] .as-compose:focus-within{border-color:rgba(86,171,255,.42);box-shadow:inset 0 1px rgba(255,255,255,.07),0 20px 56px rgba(0,0,0,.32)}
[data-mv-app="chat"] .as-input{min-height:62px;padding:17px 17px 8px;font-size:13.5px}
[data-mv-app="chat"] .as-compose-foot{height:45px;padding:0 10px 9px}
[data-mv-app="chat"] .as-model-btn{height:31px;max-width:min(380px,65%);border:1px solid transparent;padding:0 9px;color:#a5b0c0}
[data-mv-app="chat"] .as-model-btn:hover,[data-mv-app="chat"] .as-model-btn[aria-expanded="true"]{border-color:var(--as-line);background:rgba(255,255,255,.05)}
[data-mv-app="chat"] .as-send{width:34px;height:34px;border-radius:9px;background:linear-gradient(145deg,#5bafff,#337ccb);box-shadow:inset 0 1px rgba(255,255,255,.22),0 8px 20px rgba(33,119,201,.24);transition:transform 140ms ease,filter 160ms ease}
[data-mv-app="chat"] .as-send:active{transform:scale(.95)}
[data-mv-app="chat"] .as-model-pop{padding:8px;border-color:rgba(140,183,229,.32);border-radius:14px;background:linear-gradient(160deg,#141c28,#080d15);box-shadow:inset 0 1px rgba(255,255,255,.07),0 32px 90px rgba(0,0,0,.68)}
@keyframes as-fade-in{from{opacity:0}to{opacity:1}}
@keyframes as-modal-in{from{opacity:0;transform:translate(-50%,calc(-50% + 10px)) scale(.985)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
[data-mv-app="chat"] .as-model-menu-head{padding:13px 14px 11px;display:flex;align-items:start;justify-content:space-between;border-bottom:1px solid var(--as-line)}
[data-mv-app="chat"] .as-model-menu-head div{display:grid;gap:4px}
[data-mv-app="chat"] .as-model-menu-head strong{color:#edf4fb;font-size:14px;text-transform:none;letter-spacing:0}
[data-mv-app="chat"] .as-model-menu-head div span,[data-mv-app="chat"] .as-model-count{color:#6f7d90;font:9.5px/1.4 var(--mono)}
[data-mv-app="chat"] .as-model-find{top:-8px;padding:10px 8px 7px;background:rgba(14,20,30,.98)}
[data-mv-app="chat"] .as-model-find input{height:38px;padding:0 12px;border-color:var(--as-line);border-radius:9px;background:rgba(255,255,255,.04)}
[data-mv-app="chat"] .as-model-group{padding:12px 10px 6px;color:#66758a;letter-spacing:.14em}
[data-mv-app="chat"] .as-model-row{min-height:72px;padding:10px 12px;grid-template-columns:18px minmax(0,1fr) auto;border-radius:10px;transition:border-color 160ms ease,background 160ms ease,transform 160ms ease}
[data-mv-app="chat"] .as-model-row:hover{border-color:rgba(121,174,230,.19);background:rgba(255,255,255,.045);transform:translateX(2px)}
[data-mv-app="chat"] .as-model-row[aria-pressed="true"]{border-color:rgba(84,151,255,.92);background:linear-gradient(90deg,rgba(58,119,203,.16),rgba(30,55,89,.11));box-shadow:inset 0 0 0 1px rgba(93,160,255,.2)}
[data-mv-app="chat"] .as-model-row[aria-pressed="true"] .as-check{color:#6aaeff}
[data-mv-app="chat"] .as-model-topline{gap:8px}
[data-mv-app="chat"] .as-model-name{color:#edf2f8;font-size:14px;font-weight:650}
[data-mv-app="chat"] .as-model-context{padding:3px 6px;border:1px solid var(--as-line);border-radius:6px;color:#8794a8;font:9px/1 var(--mono)}
[data-mv-app="chat"] .as-model-desc{font-size:11.5px;color:#7f8ca0}
[data-mv-app="chat"] .as-model-res{padding:4px 7px;border-radius:6px;text-transform:lowercase}
[data-mv-app="chat"] .as-model-menu-foot{margin:8px 4px 2px;padding:11px 12px;border-top:1px solid var(--as-line);display:flex;align-items:start;gap:9px;color:#748196}
[data-mv-app="chat"] .as-model-menu-foot>span{width:25px;height:25px;border:1px solid rgba(64,207,149,.3);border-radius:7px;display:grid;place-items:center;color:#4bd19d;background:rgba(64,207,149,.07)}
[data-mv-app="chat"] .as-model-menu-foot p{margin:0;font-size:10.5px;line-height:1.55}
[data-mv-app="chat"] .as-model-menu-foot strong{color:#55d4a3}
[data-mv-app="chat"] .as-trace{background:linear-gradient(180deg,rgba(15,21,31,.95),rgba(7,11,17,.96));border-color:var(--as-line);backdrop-filter:blur(22px)}
[data-mv-app="chat"] .as-trace-head{height:54px;border-color:var(--as-line)}
@media(max-width:920px){[data-mv-app="chat"] .as-trace{position:absolute;right:0;top:0;bottom:0;z-index:14;width:min(330px,88%);box-shadow:-18px 0 45px rgba(0,0,0,.35)}[data-mv-app="chat"] .as-trace-close{display:grid}[data-mv-app="chat"] .as-shell{position:relative}}
@media(max-width:700px){[data-mv-app="chat"] .as-side{position:absolute;left:0;top:0;bottom:0;z-index:15;width:min(280px,88%);box-shadow:18px 0 45px rgba(0,0,0,.45)}[data-mv-app="chat"] .as-side-close{display:grid}[data-mv-app="chat"] .as-toolbar{padding-inline:9px}[data-mv-app="chat"] .as-toolbar-brand{font-size:0;gap:0}[data-mv-app="chat"] .as-toolbar-brand .as-ico{width:25px}[data-mv-app="chat"] .as-thread{padding:22px 14px 16px}[data-mv-app="chat"] .as-welcome-inner{padding:28px 8px 54px}[data-mv-app="chat"] .as-mark-stage{width:76px;height:76px}[data-mv-app="chat"] .as-welcome h2{font-size:23px}[data-mv-app="chat"] .as-starters{grid-template-columns:1fr}[data-mv-app="chat"] .as-starters button{min-height:40px}[data-mv-app="chat"] .as-msg[data-role="user"] .as-bubble{max-width:88%}[data-mv-app="chat"] .as-rich{font-size:13.5px}[data-mv-app="chat"] .as-diagram-canvas{padding:14px}[data-mv-app="chat"] .as-status span{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}[data-mv-app="chat"] .as-compose-wrap,.win.maxed [data-mv-app="chat"] .as-compose-wrap{padding:0 10px 126px}[data-mv-app="chat"] .as-model-pop{width:calc(100% - 16px);max-height:calc(100% - 16px)}[data-mv-app="chat"] .as-model-row{min-height:68px;padding-inline:9px}[data-mv-app="chat"] .as-model-desc{max-width:36ch}[data-mv-app="chat"] .as-model-menu-foot{display:none}}
@media(prefers-reduced-motion:reduce){[data-mv-app="chat"] *,[data-mv-app="chat"] *::before,[data-mv-app="chat"] *::after{scroll-behavior:auto!important;animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important}[data-mv-app="chat"] .as-stream-caret{opacity:1}}
  `;
  root.appendChild(style);

  const shell = make("div", "as-shell");
  shell.dataset.side = "open";
  shell.dataset.trace = "closed";
  shell.innerHTML = `
    <svg class="as-local-icons" aria-hidden="true"><defs>
      <symbol id="as-i-paperclip" viewBox="0 0 24 24"><path d="m21.4 11.6-8.9 8.9a6 6 0 0 1-8.5-8.5l9.6-9.6a4 4 0 0 1 5.7 5.7l-9.6 9.6a2 2 0 0 1-2.8-2.8l8.9-8.9"/></symbol>
      <symbol id="as-i-zoom-in" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 8v6M8 11h6"/></symbol>
      <symbol id="as-i-zoom-out" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6"/></symbol>
      <symbol id="as-i-hand" viewBox="0 0 24 24"><path d="M18 11V6a2 2 0 0 0-4 0v5-7a2 2 0 0 0-4 0v7-5a2 2 0 0 0-4 0v8l-1.5-1.5a2 2 0 0 0-3 2.6l4.8 5.2A5 5 0 0 0 10 22h4a6 6 0 0 0 6-6v-5a2 2 0 0 0-4 0"/></symbol>
    </defs></svg>
    <aside class="as-side" aria-label="Sessions">
      <div class="as-side-top">
        <div class="as-side-actions"><button class="as-new" type="button" data-new>${icon("i-plus")}<span>New chat</span></button><button class="as-side-close" type="button" data-side-close aria-label="Close session sidebar">${icon("i-x")}</button></div>
        <input class="as-search" type="search" data-search placeholder="Search sessions" aria-label="Search sessions">
      </div>
      <div class="as-list" data-sessions><div class="as-loading">Loading sessions...</div></div>
    </aside>
    <main class="as-main">
      <header class="as-toolbar">
        <button class="as-icon-btn" type="button" data-side-toggle aria-label="Toggle session sidebar" aria-pressed="true">${icon("i-layers")}</button>
        <div class="as-title" data-title>Assistant</div>
        <div class="as-toolbar-brand" aria-hidden="true">${icon("i-magna")}<span>MAGNA</span></div>
        <div class="as-status" data-status="reconnecting"><i></i><span>connecting</span></div>
        <button class="as-icon-btn" type="button" data-refresh aria-label="Refresh session">${icon("i-reload")}</button>
        <button class="as-icon-btn" type="button" data-trace-toggle aria-label="Toggle trajectory" aria-pressed="false">${icon("i-agent")}</button>
      </header>
      <div class="as-thread" data-thread><div class="as-welcome"><div class="as-welcome-inner"><div class="as-mark-stage">${icon("i-magna","as-mark")}</div><h2>How can Magna help?</h2><p>Private models, durable context, and the full harness behind one conversation.</p><div class="as-starters"><button type="button" data-starter="Summarize the current project and surface the three highest risks.">Summarize this project</button><button type="button" data-starter="Create an implementation plan with milestones and owners.">Plan the next move</button><button type="button" data-starter="Analyze the available data and show the key relationships as a Mermaid diagram.">Map the system</button></div></div></div></div>
      <div class="as-compose-wrap">
        <div class="as-approvals" data-approvals></div>
        <div class="as-compose">
          <div class="as-attachment-list" data-attachments></div>
          <textarea class="as-input" data-input rows="1" placeholder="Ask anything, or type / for skills..." aria-label="Message Assistant"></textarea>
          <div class="as-compose-foot">
            <button class="as-icon-btn" type="button" data-attach aria-label="Attach images or files" title="Attach images or files">${icon("as-i-paperclip")}</button>
            <input type="file" data-file-input multiple hidden aria-label="Choose attachments">
            <button class="as-model-btn" type="button" data-model-button aria-haspopup="dialog" aria-expanded="false">
              <i class="as-model-dot" data-model-dot></i><span class="as-model-label" data-model-label>Loading models...</span><span class="as-residency" data-residency></span>
            </button>
            <button class="as-send" type="button" data-send disabled aria-label="Send message">${icon("i-send")}</button>
          </div>
        </div>
      </div>
      <div class="as-model-backdrop" data-model-backdrop hidden></div>
      <div class="as-model-pop" data-model-pop role="dialog" aria-modal="true" aria-labelledby="as-model-dialog-title" hidden></div>
    </main>
    <aside class="as-trace" aria-label="Trajectory">
      <div class="as-trace-head">${icon("i-agent")}<span>Trajectory</span><button class="as-trace-close" type="button" data-trace-close aria-label="Close trajectory">${icon("i-x")}</button></div>
      <div class="as-trace-summary" data-trace-summary></div>
      <div class="as-trace-list" data-trace-list><div class="as-loading">Open a session to inspect its trace.</div></div>
    </aside>`;
  root.appendChild(shell);
  const narrowMedia = window.matchMedia("(max-width: 700px)");
  const narrowWindow = narrowMedia.matches;
  shell.dataset.side = narrowWindow ? "closed" : "open";
  shell.querySelector("[data-side-toggle]").setAttribute("aria-pressed", String(!narrowWindow));

  const find = (selector) => shell.querySelector(selector);
  const state = {
    sessions: [],
    currentId: null,
    events: [],
    groups: [],
    model: { provider: null, model: null, label: "" },
    running: false,
    streamNode: null,
    turnStarted: 0,
    destroyed: false,
    searchTimer: null,
    pendingApprovals: new Map(),
    attachments: [],
    streamText: "",
    reasoningText: "",
    reasoningBlockText: "",
    renderersReady: false,
    richRenderTimer: null,
    lastRichRender: 0,
    reasoningStarted: 0,
    reasoningFrame: 0,
    scrollFrame: 0,
    mermaidCache: new Map(),
    attachmentUrls: new Set(),
  };
  const rpc = (method, payload) => window.MVDsh.rpc(method, payload || {});

  function decorateCodeBlocks(node) {
    for (const pre of node.querySelectorAll("pre")) {
      if (pre.parentElement && pre.parentElement.classList.contains("as-code")) continue;
      const code = pre.querySelector("code");
      const className = code ? [...code.classList].find((name) => name.startsWith("language-")) : "";
      const language = className ? className.slice(9) : "text";
      if (language === "mermaid") continue;
      if (code && window.hljs) {
        try { window.hljs.highlightElement(code); } catch { /* Preserve readable source. */ }
      }
      const wrapper = make("div", "as-code");
      const header = make("div", "as-code-head");
      header.innerHTML = '<span class="as-code-kind">CODE</span><span></span><span class="as-code-live">rendered</span><button class="as-code-copy" type="button" aria-label="Copy code">' + icon("i-copy") + "<span>Copy</span></button>";
      header.querySelectorAll("span")[1].textContent = language;
      header.querySelector("button").addEventListener("click", async (event) => {
        const button = event.currentTarget;
        try {
          await navigator.clipboard.writeText(pre.textContent || "");
          button.querySelector("span").textContent = "Copied";
          setTimeout(() => { button.querySelector("span").textContent = "Copy"; }, 1200);
        } catch {
          button.querySelector("span").textContent = "Select code";
        }
      });
      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.appendChild(header);
      wrapper.appendChild(pre);
    }
  }

  function renderMath(node) {
    if (!window.katex) return;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
      acceptNode(textNode) {
        const parent = textNode.parentElement;
        if (!parent || parent.closest("pre, code, .katex, script, style")) return NodeFilter.FILTER_REJECT;
        return /\\\[|\\\(|\$\$|(?<!\\)\$[^$\n]+\$/.test(textNode.data)
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const targets = [];
    while (walker.nextNode()) targets.push(walker.currentNode);
    const expression = /\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$|\\\(([\s\S]+?)\\\)|(?<!\\)\$([^$\n]+?)\$/g;
    for (const textNode of targets) {
      const text = textNode.data;
      expression.lastIndex = 0;
      let match;
      let offset = 0;
      const fragment = document.createDocumentFragment();
      while ((match = expression.exec(text))) {
        if (match.index > offset) fragment.appendChild(document.createTextNode(text.slice(offset, match.index)));
        const displayMode = Boolean(match[1] || match[2]);
        const source = match[1] || match[2] || match[3] || match[4] || "";
        const math = make(displayMode ? "div" : "span", displayMode ? "as-math-display" : "as-math-inline");
        math.innerHTML = window.katex.renderToString(source, { displayMode, throwOnError: false, strict: "ignore" });
        fragment.appendChild(math);
        offset = expression.lastIndex;
      }
      if (!offset) continue;
      if (offset < text.length) fragment.appendChild(document.createTextNode(text.slice(offset)));
      textNode.parentNode.replaceChild(fragment, textNode);
    }
  }

  function hasCompleteMermaidFence(markdown, source) {
    const normalized = source.trim();
    return [...String(markdown || "").matchAll(/```mermaid[^\n]*\n([\s\S]*?)```/gi)]
      .some((match) => match[1].trim() === normalized);
  }

  function makeDiagramInteractive(diagram, canvas) {
    const svg = canvas.querySelector("svg");
    const controls = diagram.querySelector(".as-diagram-controls");
    if (!svg || !controls) return;
    controls.hidden = false;
    svg.removeAttribute("width");
    svg.removeAttribute("height");
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    const viewport = { scale: 1, x: 0, y: 0, pan: false, pointerId: null, startX: 0, startY: 0 };
    const apply = () => {
      svg.style.transform = "translate(" + viewport.x + "px," + viewport.y + "px) scale(" + viewport.scale + ")";
      diagram.querySelector(".as-diagram-status").textContent = Math.round(viewport.scale * 100) + "%";
    };
    const zoom = (direction) => {
      viewport.scale = Math.min(3, Math.max(.45, viewport.scale + direction * .2));
      if (viewport.scale === 1) { viewport.x = 0; viewport.y = 0; }
      apply();
    };
    controls.querySelector('[data-diagram-action="pan"]').addEventListener("click", (event) => {
      viewport.pan = !viewport.pan;
      canvas.dataset.pan = String(viewport.pan);
      event.currentTarget.setAttribute("aria-pressed", String(viewport.pan));
    });
    controls.querySelector('[data-diagram-action="zoom-out"]').addEventListener("click", () => zoom(-1));
    controls.querySelector('[data-diagram-action="zoom-in"]').addEventListener("click", () => zoom(1));
    canvas.addEventListener("dblclick", () => {
      viewport.scale = 1;
      viewport.x = 0;
      viewport.y = 0;
      apply();
    });
    canvas.addEventListener("wheel", (event) => {
      if (!viewport.pan) return;
      event.preventDefault();
      zoom(event.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    canvas.addEventListener("pointerdown", (event) => {
      if (!viewport.pan) return;
      viewport.pointerId = event.pointerId;
      viewport.startX = event.clientX - viewport.x;
      viewport.startY = event.clientY - viewport.y;
      canvas.dataset.dragging = "true";
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (viewport.pointerId !== event.pointerId) return;
      viewport.x = event.clientX - viewport.startX;
      viewport.y = event.clientY - viewport.startY;
      apply();
    });
    const stopDrag = (event) => {
      if (viewport.pointerId !== event.pointerId) return;
      viewport.pointerId = null;
      canvas.dataset.dragging = "false";
    };
    canvas.addEventListener("pointerup", stopDrag);
    canvas.addEventListener("pointercancel", stopDrag);
    apply();
  }

  function renderMermaid(node, options = {}) {
    if (!window.mermaid) return;
    for (const code of node.querySelectorAll("code.language-mermaid")) {
      const pre = code.closest("pre");
      if (!pre) continue;
      const source = code.textContent || "";
      const diagram = make("section", "as-diagram");
      diagram.innerHTML = '<div class="as-diagram-head"><span class="as-diagram-kind">DIAGRAM</span><span>Mermaid</span><span class="as-diagram-status">rendering</span><div class="as-diagram-controls" hidden><button type="button" data-diagram-action="pan" aria-label="Toggle pan mode" aria-pressed="false" title="Pan mode">' + icon("as-i-hand") + '</button><button type="button" data-diagram-action="zoom-out" aria-label="Zoom out" title="Zoom out">' + icon("as-i-zoom-out") + '</button><button type="button" data-diagram-action="zoom-in" aria-label="Zoom in" title="Zoom in">' + icon("as-i-zoom-in") + '</button></div></div><div class="as-diagram-canvas"><div class="as-diagram-pending"><i></i><span>Building diagram from the stream</span></div></div>';
      const canvas = diagram.querySelector(".as-diagram-canvas");
      pre.replaceWith(diagram);
      if (options.streaming && !hasCompleteMermaidFence(options.markdown, source)) {
        diagram.querySelector(".as-diagram-status").textContent = "receiving source";
        canvas.innerHTML = '<pre class="as-diagram-source"></pre>';
        canvas.querySelector("pre").textContent = source;
        continue;
      }
      const finishRender = (svg) => {
        if (!diagram.isConnected) return;
        canvas.innerHTML = svg;
        diagram.querySelector(".as-diagram-status").textContent = "100%";
        makeDiagramInteractive(diagram, canvas);
        const actions = make("div", "as-diagram-actions");
        actions.innerHTML = '<button type="button">' + icon("i-copy") + '<span>Copy source</span></button><button type="button">' + icon("i-download") + '<span>Export SVG</span></button>';
        const buttons = actions.querySelectorAll("button");
        buttons[0].addEventListener("click", () => navigator.clipboard.writeText(source).catch(() => {}));
        buttons[1].addEventListener("click", () => {
          const blob = new Blob([svg], { type: "image/svg+xml" });
          const anchor = document.createElement("a");
          anchor.href = URL.createObjectURL(blob);
          anchor.download = "magna-diagram.svg";
          anchor.click();
          setTimeout(() => URL.revokeObjectURL(anchor.href), 0);
        });
        diagram.appendChild(actions);
      };
      const cached = state.mermaidCache.get(source);
      if (cached) {
        finishRender(cached);
        continue;
      }
      const diagramId = "magna-diagram-" + Math.random().toString(36).slice(2);
      window.mermaid.render(diagramId, source).then((result) => {
        state.mermaidCache.set(source, result.svg);
        if (state.mermaidCache.size > 24) state.mermaidCache.delete(state.mermaidCache.keys().next().value);
        finishRender(result.svg);
      }).catch((error) => {
        if (!diagram.isConnected) return;
        if (options.streaming) {
          canvas.innerHTML = '<pre class="as-diagram-source"></pre>';
          canvas.querySelector("pre").textContent = source;
          return;
        }
        canvas.innerHTML = "";
        canvas.appendChild(make("div", "as-diagram-error", "Diagram could not render: " + error.message));
        diagram.querySelector(".as-diagram-status").textContent = "needs correction";
      });
    }
  }

  function renderRichContent(node, markdown, options = {}) {
    if (!state.renderersReady || !window.marked || !window.DOMPurify) {
      node.textContent = markdown;
      return;
    }
    node.innerHTML = window.DOMPurify.sanitize(window.marked.parse(markdown, { gfm: true, breaks: true }));
    for (const link of node.querySelectorAll("a")) {
      link.target = "_blank";
      link.rel = "noreferrer noopener";
    }
    renderMath(node);
    renderMermaid(node, { ...options, markdown });
    decorateCodeBlocks(node);
    if (options.streaming) node.appendChild(make("span", "as-stream-caret"));
  }

  function scheduleRichRender(final = false) {
    if (!state.streamNode) return;
    const streamNode = state.streamNode;
    if (state.richRenderTimer) {
      if (!final) return;
      clearTimeout(state.richRenderTimer);
      state.richRenderTimer = null;
    }
    const elapsed = performance.now() - state.lastRichRender;
    const delay = final ? 0 : Math.max(0, 48 - elapsed);
    state.richRenderTimer = setTimeout(() => {
      state.richRenderTimer = null;
      state.lastRichRender = performance.now();
      const target = streamNode.querySelector(".as-stream-text");
      if (target) renderRichContent(target, state.streamText, { streaming: !final });
      scrollToEnd();
    }, delay);
  }

  function createThinkingPanel(text = "", open = false) {
    const panel = make("details", "as-reasoning");
    panel.open = open;
    panel.innerHTML = '<summary><span class="as-thought-icon">' + icon("i-agent") + '</span><span class="as-thought-label">' + (text ? "Thought process" : "Thinking") + '</span><span class="as-thought-time"></span><span class="as-reasoning-state">' + (text ? "collapsed" : "streaming") + '</span></summary><div class="as-reasoning-body"></div>';
    panel.querySelector(".as-reasoning-body").textContent = text;
    return panel;
  }

  function runReasoningClock(panel) {
    cancelAnimationFrame(state.reasoningFrame);
    const tick = () => {
      if (!panel.isConnected || !state.reasoningStarted) return;
      panel.querySelector(".as-thought-time").textContent = ((performance.now() - state.reasoningStarted) / 1000).toFixed(1) + "s";
      state.reasoningFrame = requestAnimationFrame(tick);
    };
    state.reasoningFrame = requestAnimationFrame(tick);
  }

  function appendReasoning(node, text) {
    let panel = node.querySelector(".as-reasoning");
    if (!panel) {
      panel = createThinkingPanel("", true);
      node.prepend(panel);
    }
    if (!state.reasoningStarted) {
      state.reasoningStarted = performance.now();
      runReasoningClock(panel);
    }
    panel.open = true;
    panel.querySelector(".as-thought-label").textContent = "Thinking";
    const body = panel.querySelector(".as-reasoning-body");
    if (text) body.appendChild(document.createTextNode(text));
    body.scrollTop = body.scrollHeight;
    panel.querySelector(".as-reasoning-state").textContent = "streaming";
  }

  function syncReasoning(node, fullText) {
    if (!fullText) return;
    if (fullText.startsWith(state.reasoningBlockText)) {
      const tail = fullText.slice(state.reasoningBlockText.length);
      state.reasoningText += tail;
      state.reasoningBlockText = fullText;
      appendReasoning(node, tail);
    } else if (!state.reasoningBlockText) {
      state.reasoningText += fullText;
      state.reasoningBlockText = fullText;
      appendReasoning(node, fullText);
    }
  }

  function completeReasoning(node) {
    const panel = node && node.querySelector(".as-reasoning");
    if (!panel) return;
    cancelAnimationFrame(state.reasoningFrame);
    const elapsed = state.reasoningStarted ? performance.now() - state.reasoningStarted : 0;
    panel.querySelector(".as-thought-label").textContent = "Thought for";
    panel.querySelector(".as-thought-time").textContent = (elapsed / 1000).toFixed(1) + "s";
    panel.querySelector(".as-reasoning-state").textContent = "collapsed";
    panel.open = false;
    state.reasoningStarted = 0;
  }

  function imageBlocks(content) {
    return Array.isArray(content) ? content.filter((block) => block && block.type === "image" && block.attachment) : [];
  }

  function renderImageBlocks(message, content) {
    const images = imageBlocks(content);
    if (!images.length || !state.currentId) return;
    const gallery = make("div", "as-image-gallery");
    message.appendChild(gallery);
    for (const image of images) {
      rpc("session.attachment", { sessionId: state.currentId, attachmentId: image.attachment.attachmentId }).then((value) => {
        const binary = atob(value.data);
        const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
        const preview = document.createElement("img");
        const objectUrl = URL.createObjectURL(new Blob([bytes], { type: image.attachment.mediaType }));
        state.attachmentUrls.add(objectUrl);
        preview.src = objectUrl;
        preview.alt = image.attachment.name || "Attached image";
        gallery.appendChild(preview);
      }).catch(() => {
        gallery.appendChild(make("span", "as-image-missing", image.attachment.name || "Image unavailable"));
      });
    }
  }

  function clearAttachmentUrls() {
    for (const objectUrl of state.attachmentUrls) URL.revokeObjectURL(objectUrl);
    state.attachmentUrls.clear();
  }

  function fileKind(file) {
    if (["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) return "image";
    if (file.type.startsWith("text/") || ["application/json", "application/xml"].includes(file.type)) return "text";
    return "file";
  }

  function renderAttachments() {
    const list = find("[data-attachments]");
    list.innerHTML = "";
    state.attachments.forEach((file, index) => {
      const chip = make("div", "as-attachment");
      chip.innerHTML = icon(fileKind(file) === "image" ? "i-image" : "as-i-paperclip") + '<span class="as-attachment-name"></span><button class="as-attachment-remove" type="button" aria-label="Remove attachment">' + icon("i-x") + "</button>";
      chip.querySelector(".as-attachment-name").textContent = file.name;
      chip.querySelector("button").addEventListener("click", () => {
        state.attachments.splice(index, 1);
        renderAttachments();
      });
      list.appendChild(chip);
    });
  }

  function appendFileAttachments(message, files) {
    if (!files.length) return;
    const list = make("div", "as-message-files");
    for (const file of files) {
      const chip = make("span", "as-message-file");
      chip.innerHTML = icon("as-i-paperclip") + "<span></span>";
      chip.querySelector("span").textContent = file.name;
      list.appendChild(chip);
    }
    message.appendChild(list);
  }

  function appendRecordedAttachments(message, content) {
    const names = attachedNamesFromContent(content);
    if (!names.length) return;
    appendFileAttachments(message, names.map((name) => ({ name })));
  }

  function encodeImage(file) {
    return new Promise((resolvePromise, rejectPromise) => {
      const reader = new FileReader();
      reader.onerror = () => rejectPromise(reader.error || new Error("Could not read " + file.name));
      reader.onload = () => resolvePromise(String(reader.result).split(",")[1]);
      reader.readAsDataURL(file);
    });
  }

  async function promptContent(text, files) {
    const content = text ? [{ type: "text", text }] : [];
    for (const file of files) {
      if (fileKind(file) === "image") {
        content.push({ type: "image", mediaType: file.type, data: await encodeImage(file), name: file.name });
      } else if (fileKind(file) === "text" && file.size <= 250000) {
        const source = await file.text();
        content.push({ type: "text", text: "\n\nAttached file: " + file.name + "\n```\n" + source + "\n```" });
      } else {
        content.push({ type: "text", text: "\n\nAttached file metadata: " + file.name + " (" + (file.type || "unknown type") + ", " + file.size + " bytes)." });
      }
    }
    return content;
  }

  function setWindowTitle(title, subtitle) {
    if (!win || !win.node) return;
    const titleNode = win.node.querySelector("[data-wtitle]");
    const subNode = win.node.querySelector("[data-wsub]");
    if (titleNode) titleNode.textContent = title || "Assistant";
    if (subNode) subNode.textContent = subtitle || "";
  }

  function scrollToEnd() {
    const thread = find("[data-thread]");
    if (state.scrollFrame) return;
    state.scrollFrame = requestAnimationFrame(() => {
      state.scrollFrame = 0;
      thread.scrollTop = thread.scrollHeight;
    });
  }

  function setRunning(running) {
    state.running = running;
    const send = find("[data-send]");
    send.innerHTML = running ? icon("i-x") : icon("i-send");
    send.setAttribute("aria-label", running ? "Stop response" : "Send message");
    send.disabled = !running && !find("[data-input]").value.trim() && !state.attachments.length;
  }

  function renderSessionList(items = state.sessions) {
    const list = find("[data-sessions]");
    list.innerHTML = "";
    if (!items.length) {
      list.appendChild(make("p", "as-empty-side", "No sessions match. Start a new chat or change the search."));
      return;
    }
    const groups = new Map([["Today", []], ["Yesterday", []], ["Earlier", []]]);
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    for (const summary of items) {
      const bucket = summary.updatedAt >= startToday ? "Today" : summary.updatedAt >= startToday - 86400000 ? "Yesterday" : "Earlier";
      groups.get(bucket).push(summary);
    }
    for (const [label, rows] of groups) {
      if (!rows.length) continue;
      list.appendChild(make("div", "as-group", label));
      for (const summary of rows) {
        const button = make("button", "as-session");
        button.type = "button";
        button.dataset.session = summary.sessionId;
        button.setAttribute("aria-current", String(summary.sessionId === state.currentId));
        button.appendChild(make("span", "as-session-title", sessionTitle(summary)));
        if (summary.running) button.appendChild(make("i", "as-running"));
        else button.appendChild(make("span", "as-session-meta", relativeTime(summary.updatedAt)));
        button.appendChild(make("span", "as-session-meta", String(summary.sessionId).slice(8, 16)));
        button.addEventListener("click", () => {
          openSession(summary.sessionId);
          if (window.matchMedia("(max-width: 700px)").matches) {
            shell.dataset.side = "closed";
            find("[data-side-toggle]").setAttribute("aria-pressed", "false");
          }
        });
        list.appendChild(button);
      }
    }
  }

  async function loadSessions(selectNewest = false) {
    const value = await rpc("session.list", {});
    state.sessions = (value.items || []).slice().sort((a, b) => b.updatedAt - a.updatedAt);
    renderSessionList();
    if (selectNewest && state.sessions[0]) await openSession(state.sessions[0].sessionId);
  }

  function assistantMessage(text, meta) {
    const message = make("article", "as-msg");
    message.dataset.role = "assistant";
    const author = make("div", "as-author");
    author.innerHTML = icon("i-magna") + "<span>MagnaVERSE</span>";
    message.appendChild(author);
    const bubble = make("div", "as-bubble as-rich");
    renderRichContent(bubble, text);
    message.appendChild(bubble);
    if (meta) message.appendChild(make("div", "as-msg-meta", meta));
    return message;
  }

  function renderConversation() {
    const thread = find("[data-thread]");
    clearAttachmentUrls();
    thread.innerHTML = "";
    const flow = make("div", "as-flow");
    const toolRows = [];
    const flushTools = () => {
      if (!toolRows.length) return;
      const stack = make("div", "as-tool-stack");
      const tools = [];
      const byId = new Map();
      for (const event of toolRows.splice(0)) {
        const data = event.data || {};
        const callId = toolCallId(data);
        if (event.type === "tool/call") {
          const tool = { call: event, result: null };
          tools.push(tool);
          if (callId) byId.set(callId, tool);
        } else {
          const tool = byId.get(callId) || { call: null, result: null };
          tool.result = event;
          if (!byId.has(callId)) tools.push(tool);
        }
      }
      for (const tool of tools) {
        const callData = (tool.call && tool.call.data) || {};
        const resultData = (tool.result && tool.result.data) || {};
        const failed = Boolean(resultData.error || resultData.isError || (resultData.message && resultData.message.isError));
        const row = make("details", "as-live-tool");
        row.dataset.state = failed ? "error" : tool.result ? "done" : "running";
        row.innerHTML = '<summary><i></i><span class="as-live-tool-name"></span><span class="as-live-tool-status"></span></summary><pre></pre>';
        const step = callData.step || resultData.step;
        row.querySelector(".as-live-tool-name").textContent = (step ? "Step " + step + " · " : "") + (callData.name || "Tool");
        row.querySelector(".as-live-tool-status").textContent = failed ? "failed" : tool.result ? "done" : "interrupted";
        const sections = [];
        if (tool.call) sections.push("Arguments\n" + readableToolArguments(callData.arguments));
        if (tool.result) sections.push("Result\n" + eventText(tool.result).slice(0, 2000));
        row.querySelector("pre").textContent = sections.filter(Boolean).join("\n\n");
        stack.appendChild(row);
      }
      flow.appendChild(stack);
    };

    for (const event of state.events) {
      if (event.type === "tool/call" || event.type === "tool/result") { toolRows.push(event); continue; }
      if (event.type === "turn/end" && event.data && event.data.reason && event.data.reason.kind === "error") {
        flushTools();
        flow.appendChild(errorNotice((event.data.reason.error && event.data.reason.error.message) || "The turn failed.", "Response failed"));
        continue;
      }
      if (event.type !== "user/message" && event.type !== "assistant/message") continue;
      if (event.type === "user/message" && (!event.data || !event.data.source || event.data.source.kind !== "user")) continue;
      flushTools();
      const text = eventText(event);
      if (!text) continue;
      if (event.type === "user/message") {
        const message = make("article", "as-msg");
        message.dataset.role = "user";
        const content = event.data && (event.data.content || (event.data.message && event.data.message.content));
        message.appendChild(make("div", "as-bubble", text || "Attached files"));
        appendRecordedAttachments(message, content);
        renderImageBlocks(message, content);
        flow.appendChild(message);
      } else {
        const usage = event.data && event.data.usage;
        const tokens = usage && (usage.outputTokens ?? usage.output);
        const message = assistantMessage(text, tokens ? tokens + " output tokens" : "");
        const content = event.data && ((event.data.message && event.data.message.content) || event.data.content);
        const reasoning = Array.isArray(content) ? content.filter((block) => block && block.type === "reasoning").map((block) => block.text).join("\n") : "";
        if (reasoning) message.querySelector(".as-bubble").prepend(createThinkingPanel(reasoning));
        renderImageBlocks(message, content);
        flow.appendChild(message);
      }
    }
    flushTools();
    if (!flow.children.length) {
      const welcome = make("div", "as-welcome");
      const inner = make("div", "as-welcome-inner");
      inner.innerHTML = '<div class="as-mark-stage">' + icon("i-magna", "as-mark") + '</div><h2>This thread is ready</h2><p>Choose a model and ask Magna to reason, retrieve, write, or build.</p><div class="as-starters"><button type="button" data-starter="Summarize the current project and surface the three highest risks.">Summarize this project</button><button type="button" data-starter="Create an implementation plan with milestones and owners.">Plan the next move</button><button type="button" data-starter="Analyze the available data and show the key relationships as a Mermaid diagram.">Map the system</button></div>';
      welcome.appendChild(inner);
      thread.appendChild(welcome);
    } else thread.appendChild(flow);
    renderTrajectory();
    scrollToEnd();
  }

  function traceKind(event) {
    if (event.type.startsWith("tool/")) return "tool";
    if (event.type.startsWith("approval/")) return "approval";
    if (event.type === "user/message") {
      return event.data && event.data.source && event.data.source.kind === "user" ? "user" : "context";
    }
    return "other";
  }

  function renderTrajectory() {
    const events = state.events.filter((event) => TRACE_TYPES.has(event.type));
    const tools = events.filter((event) => event.type === "tool/call").length;
    const turns = events.filter((event) => event.type === "turn/start").length;
    const approvals = events.filter((event) => event.type === "approval/asked").length;
    find("[data-trace-summary]").innerHTML =
      '<div class="as-stat"><b>' + turns + '</b><span>turns</span></div>' +
      '<div class="as-stat"><b>' + tools + '</b><span>tools</span></div>' +
      '<div class="as-stat"><b>' + approvals + '</b><span>approvals</span></div>';
    const list = find("[data-trace-list]");
    list.innerHTML = "";
    if (!events.length) {
      list.appendChild(make("p", "as-empty-side", "No trajectory records in this session yet."));
      return;
    }
    for (const event of events) {
      const row = make("div", "as-event");
      row.dataset.kind = traceKind(event);
      const label = traceKind(event) === "context"
        ? "runtime context"
        : event.type === "tool/call" && event.data && event.data.name ? event.data.name : event.type;
      row.appendChild(make("div", "as-event-type", label));
      row.appendChild(make("div", "as-event-time", relativeTime(event.time) + " ago"));
      const body = eventText(event);
      if (body && body !== "{}") row.appendChild(make("pre", "", body.slice(0, 900)));
      list.appendChild(row);
    }
  }

  function paintModel() {
    const local = LOCAL_PROVIDERS.has(state.model.provider);
    find("[data-model-label]").textContent = state.model.label || "Choose model";
    find("[data-model-dot]").dataset.local = String(local);
    find("[data-residency]").textContent = state.model.provider ? (local ? "on device" : "cloud") : "";
  }

  function renderModelMenu() {
    const pop = find("[data-model-pop]");
    pop.innerHTML = "";
    const header = make("div", "as-model-menu-head");
    header.innerHTML = '<div><strong id="as-model-dialog-title">Model for this thread</strong><span>Selection persists with the session</span></div><span class="as-model-count"></span>';
    header.querySelector(".as-model-count").textContent = state.groups.reduce((count, group) => count + (group.models || []).length, 0) + " available";
    pop.appendChild(header);
    const search = make("div", "as-model-find");
    search.innerHTML = '<input type="search" placeholder="Search by model or provider" aria-label="Filter models">';
    pop.appendChild(search);
    const ordered = state.groups.slice().sort((a, b) => Number(LOCAL_PROVIDERS.has(b.id)) - Number(LOCAL_PROVIDERS.has(a.id)));
    for (const group of ordered) {
      const heading = make("div", "as-model-group", group.name || group.id);
      pop.appendChild(heading);
      for (const model of group.models || []) {
        const row = make("button", "as-model-row");
        row.type = "button";
        row.dataset.provider = group.id;
        row.dataset.model = model.id;
        row.dataset.label = model.name || model.id;
        const selected = group.id === state.model.provider && model.id === state.model.model;
        row.setAttribute("aria-pressed", String(selected));
        row.tabIndex = selected ? 0 : -1;
        const residency = LOCAL_PROVIDERS.has(group.id) ? "private" : "cloud";
        const contextValue = model.contextWindow || model.contextLength || model.maxContextTokens;
        const contextLabel = typeof contextValue === "number"
          ? (contextValue >= 1000000 ? (contextValue / 1000000).toFixed(1).replace(".0", "") + "M" : Math.round(contextValue / 1000) + "K")
          : "adaptive ctx";
        const description = model.description || (LOCAL_PROVIDERS.has(group.id)
          ? "Runs inside the current Magna deployment."
          : "Connected through the " + (group.name || group.id) + " provider.");
        row.innerHTML = '<span class="as-check">' + icon("i-check") + '</span><span class="as-model-detail"><span class="as-model-topline"><span class="as-model-name"></span><span class="as-model-context"></span></span><span class="as-model-desc"></span></span><span class="as-model-res" data-local="' + LOCAL_PROVIDERS.has(group.id) + '">' + residency + "</span>";
        row.querySelector(".as-model-name").textContent = model.name || model.id;
        row.querySelector(".as-model-context").textContent = contextLabel;
        row.querySelector(".as-model-desc").textContent = description;
        row.addEventListener("click", () => selectModel(group.id, model.id, model.name || model.id));
        row.addEventListener("keydown", (event) => {
          const visible = [...pop.querySelectorAll(".as-model-row:not([hidden])")];
          const index = visible.indexOf(row);
          let target = null;
          if (event.key === "ArrowDown") target = visible[Math.min(index + 1, visible.length - 1)];
          if (event.key === "ArrowUp") target = visible[Math.max(index - 1, 0)];
          if (event.key === "Home") target = visible[0];
          if (event.key === "End") target = visible[visible.length - 1];
          if (target) {
            event.preventDefault();
            row.tabIndex = -1;
            target.tabIndex = 0;
            target.focus();
          }
        });
        pop.appendChild(row);
      }
    }
    const footer = make("div", "as-model-menu-foot");
    footer.innerHTML = '<span>' + icon("i-agent") + '</span><p><strong>Private</strong> models keep inference on the configured Magna runtime. Cloud residency is shown before selection.</p>';
    pop.appendChild(footer);
    const empty = make("div", "as-model-empty", "No models match this search.");
    empty.hidden = true;
    pop.insertBefore(empty, footer);
    const searchInput = search.querySelector("input");
    searchInput.addEventListener("input", (event) => {
      const query = event.target.value.trim().toLowerCase();
      let visibleCount = 0;
      for (const row of pop.querySelectorAll(".as-model-row")) {
        row.hidden = !!query && !(row.dataset.label + " " + row.dataset.provider).toLowerCase().includes(query);
        if (!row.hidden) visibleCount += 1;
      }
      for (const heading of pop.querySelectorAll(".as-model-group")) {
        let sibling = heading.nextElementSibling;
        let visible = false;
        while (sibling && !sibling.classList.contains("as-model-group")) {
          if (sibling.classList.contains("as-model-row") && !sibling.hidden) visible = true;
          sibling = sibling.nextElementSibling;
        }
        heading.hidden = !visible;
      }
      empty.hidden = visibleCount > 0;
      header.querySelector(".as-model-count").textContent = query
        ? visibleCount + " of " + state.groups.reduce((count, group) => count + (group.models || []).length, 0)
        : state.groups.reduce((count, group) => count + (group.models || []).length, 0) + " available";
    });
    searchInput.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown") return;
      const first = pop.querySelector(".as-model-row:not([hidden])");
      if (!first) return;
      event.preventDefault();
      first.tabIndex = 0;
      first.focus();
    });
  }

  async function loadModels() {
    /* The LIST always comes from llm.models — the full catalogue the menu-bar
       picker shows — so the composer offers exactly the same models as the
       header. session.models returns a session-scoped subset, and using it for
       the list made the two pickers disagree the moment a conversation existed.
       We still consult the session, but only for its CURRENT selection. */
    const full = await rpc("llm.models", {});
    state.groups = full.groups || [];
    let current = full.current;
    if (state.currentId) {
      try {
        const sess = await rpc("session.models", { sessionId: state.currentId });
        if (sess && sess.current) current = sess.current;
      } catch (error) { /* keep the catalogue; the session's pick is a nicety */ }
    }
    const value = { groups: state.groups, current };
    if (value.current) {
      state.model = { ...value.current, label: modelLabel(state.groups, value.current.provider, value.current.model) };
    } else if (!state.model.provider) {
      const localGroup = state.groups.find((group) => LOCAL_PROVIDERS.has(group.id) && group.models && group.models.length);
      const group = localGroup || state.groups.find((item) => item.models && item.models.length);
      if (group) {
        const model = group.models[0];
        state.model = { provider: group.id, model: model.id, label: model.name || model.id };
      }
    }
    paintModel();
    renderModelMenu();
  }

  async function selectModel(provider, model, label) {
    const previous = { ...state.model };
    state.model = { provider, model, label };
    paintModel();
    closeModelMenu();
    try {
      if (state.currentId) await rpc("session.selectModel", { sessionId: state.currentId, provider, model });
      host.observe({ verb: "select", target: provider + "/" + model, summary: "Selected " + label + " for Assistant" });
      renderModelMenu();
    } catch (error) {
      state.model = previous;
      paintModel();
      showError("Could not select model: " + error.message);
    }
  }

  function closeModelMenu() {
    const pop = find("[data-model-pop]");
    const restoreFocus = pop.contains(document.activeElement);
    pop.hidden = true;
    find("[data-model-backdrop]").hidden = true;
    find("[data-model-button]").setAttribute("aria-expanded", "false");
    if (restoreFocus) find("[data-model-button]").focus();
  }

  async function openSession(sessionId, force = false) {
    if (!sessionId || !force && state.currentId === sessionId && state.events.length) return;
    state.currentId = sessionId;
    state.streamNode = null;
    clearTimeout(state.richRenderTimer);
    state.richRenderTimer = null;
    cancelAnimationFrame(state.reasoningFrame);
    state.reasoningStarted = 0;
    clearAttachmentUrls();
    find("[data-thread]").innerHTML = '<div class="as-loading">Loading conversation...</div>';
    renderSessionList();
    const summary = state.sessions.find((item) => item.sessionId === sessionId);
    const title = summary ? sessionTitle(summary) : "Assistant";
    find("[data-title]").textContent = title;
    setWindowTitle("Assistant", title);
    try {
      const [history] = await Promise.all([
        rpc("session.history", { sessionId, maxMessages: 80 }),
        loadModels(),
      ]);
      state.events = (history.events || []).map((entry) => entry.event || entry);
      state.running = !!(summary && summary.running);
      renderConversation();
      setRunning(state.running);
    } catch (error) {
      showError("Could not open session: " + error.message);
    }
  }

  async function newChat() {
    find("[data-new]").disabled = true;
    try {
      if (!state.model.provider) await loadModels();
      const value = await rpc("session.create", { agentPreset: "standard" });
      state.currentId = value.sessionId;
      state.events = [];
      if (state.model.provider) {
        await rpc("session.selectModel", { sessionId: state.currentId, provider: state.model.provider, model: state.model.model });
      }
      await loadSessions();
      await openSession(state.currentId, true);
      find("[data-input]").focus();
    } catch (error) {
      showError("Could not start a chat: " + error.message);
    } finally {
      find("[data-new]").disabled = false;
    }
  }

  function ensureFlow() {
    const thread = find("[data-thread]");
    let flow = thread.querySelector(".as-flow");
    if (!flow) {
      thread.innerHTML = "";
      flow = make("div", "as-flow");
      thread.appendChild(flow);
    }
    return flow;
  }

  function openTrajectory() {
    shell.dataset.trace = "open";
    find("[data-trace-toggle]").setAttribute("aria-pressed", "true");
    renderTrajectory();
  }

  function errorNotice(message, title = "Assistant error") {
    const notice = make("div", "as-error");
    notice.innerHTML = "<strong></strong><p></p><button type=\"button\">Open Trajectory</button>";
    notice.querySelector("strong").textContent = title;
    notice.querySelector("p").textContent = message + " Check Trajectory for the full event record.";
    notice.querySelector("button").addEventListener("click", openTrajectory);
    return notice;
  }

  function showError(message) {
    ensureFlow().appendChild(errorNotice(message));
    scrollToEnd();
  }

  function ensureLiveActivity(node) {
    let activity = node.querySelector(".as-live-activity");
    if (activity) return activity;
    activity = make("div", "as-live-activity");
    activity.innerHTML = '<div class="as-live-phase"><i></i><span>Preparing the model request</span></div>';
    const stream = node.querySelector(".as-stream-text");
    node.insertBefore(activity, stream || null);
    return activity;
  }

  function setLivePhase(node, label, done = false) {
    if (!node) return;
    const phase = ensureLiveActivity(node).querySelector(".as-live-phase");
    phase.dataset.state = done ? "done" : "running";
    phase.querySelector("span").textContent = label;
  }

  function toolCallId(data) {
    return String(data.callId || (data.message && (data.message.toolCallId || data.message.callId)) || "");
  }

  function readableToolArguments(raw) {
    if (!raw) return "No arguments supplied.";
    try {
      const value = typeof raw === "string" ? JSON.parse(raw) : raw;
      return JSON.stringify(value, null, 2);
    } catch {
      return String(raw);
    }
  }

  function updateLiveTool(node, event) {
    if (!node) return;
    const data = event.data || {};
    const activity = ensureLiveActivity(node);
    const callId = toolCallId(data);
    let item = callId ? activity.querySelector('[data-call-id="' + CSS.escape(callId) + '"]') : null;
    if (event.type === "tool/call") {
      item = make("details", "as-live-tool");
      item.dataset.callId = callId;
      item.dataset.state = "running";
      item.innerHTML = '<summary><i></i><span class="as-live-tool-name"></span><span class="as-live-tool-status">running</span></summary><pre></pre>';
      item.querySelector(".as-live-tool-name").textContent = data.name || "Tool";
      item.querySelector("pre").textContent = readableToolArguments(data.arguments);
      activity.appendChild(item);
      setLivePhase(node, "Running " + (data.name || "tool"));
      return;
    }
    if (!item) return;
    const failed = Boolean(data.error || data.isError || (data.message && data.message.isError));
    item.dataset.state = failed ? "error" : "done";
    item.querySelector(".as-live-tool-status").textContent = failed ? "failed" : "done";
    const result = eventText(event);
    if (result) item.querySelector("pre").textContent += "\n\n" + result.slice(0, 1200);
    setLivePhase(node, failed ? "A tool failed; the agent may recover" : "Tool completed", !failed);
  }

  if (new URLSearchParams(location.search).get("assistant-redesign") === "1") {
    root.assistantReview = {
      begin() {
        const assistant = assistantMessage("");
        const bubble = assistant.querySelector(".as-bubble");
        bubble.appendChild(make("div", "as-stream-text"));
        ensureFlow().appendChild(assistant);
        state.streamNode = bubble;
        state.streamText = "";
        state.reasoningText = "";
        state.reasoningBlockText = "";
        state.turnStarted = Date.now();
        setRunning(true);
        scrollToEnd();
      },
      reasoning(text) {
        if (!state.streamNode) return;
        state.reasoningText += text;
        appendReasoning(state.streamNode, text);
        scrollToEnd();
      },
      text(text) {
        if (!state.streamNode) return;
        state.streamText += text;
        scheduleRichRender();
      },
      event(type, data = {}) {
        if (!state.streamNode) return;
        if (type === "step/start") setLivePhase(state.streamNode, "Starting step " + (data.step || ""));
        if (type === "tool/call" || type === "tool/result") updateLiveTool(state.streamNode, { type, data });
        if (type === "step/end") setLivePhase(state.streamNode, "Step " + (data.step || "") + " complete", true);
      },
      error(message) {
        if (!state.streamNode) return;
        state.streamNode.appendChild(errorNotice(message, "Response failed"));
      },
      finish() {
        if (!state.streamNode) return;
        scheduleRichRender(true);
        completeReasoning(state.streamNode);
        state.streamNode = null;
        setRunning(false);
      },
    };
  }

  async function send() {
    if (state.running) {
      if (state.currentId) await rpc("session.cancel", { sessionId: state.currentId }).catch(() => {});
      return;
    }
    const input = find("[data-input]");
    const text = input.value.trim();
    const files = state.attachments.splice(0);
    if (!text && !files.length) return;
    if (!state.currentId) await newChat();
    if (!state.currentId) return;
    input.value = "";
    input.style.height = "auto";
    renderAttachments();
    const flow = ensureFlow();
    const user = make("article", "as-msg");
    user.dataset.role = "user";
    user.appendChild(make("div", "as-bubble", text || "Attached files"));
    appendFileAttachments(user, files);
    flow.appendChild(user);
    const assistant = assistantMessage("");
    const bubble = assistant.querySelector(".as-bubble");
    const waiting = make("div", "as-thinking");
    waiting.innerHTML = "<i></i><span>Thinking with " + state.model.label + "</span>";
    bubble.appendChild(waiting);
    bubble.appendChild(make("div", "as-stream-text"));
    flow.appendChild(assistant);
    state.streamNode = bubble;
    state.streamText = "";
    state.reasoningText = "";
    state.reasoningBlockText = "";
    state.turnStarted = Date.now();
    setRunning(true);
    scrollToEnd();
    try {
      await rpc("session.prompt", {
        sessionId: state.currentId,
        mode: "queue",
        content: await promptContent(text, files),
        clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      host.observe({ verb: "run", target: state.currentId, summary: "Prompted " + state.model.label, sessionId: state.currentId });
    } catch (error) {
      const failedNode = state.streamNode;
      if (failedNode) {
        const thinking = failedNode.querySelector(".as-thinking");
        if (thinking) thinking.remove();
        const stream = failedNode.querySelector(".as-stream-text");
        if (stream) stream.remove();
        failedNode.appendChild(errorNotice(error.message, "Message could not be sent"));
      }
      state.streamNode = null;
      setRunning(false);
    }
  }

  function showApproval(frame, payload) {
    if (!payload || payload.sessionId !== state.currentId || state.pendingApprovals.has(payload.approvalId)) return;
    const card = make("div", "as-approval");
    card.innerHTML = '<div class="as-approval-head"></div><p></p><div class="as-approval-actions"><button type="button">Allow once</button><button type="button">Reject</button></div>';
    card.querySelector(".as-approval-head").textContent = (payload.toolName || "A tool") + " wants to run";
    card.querySelector("p").textContent = payload.reason || "Review this action before the agent continues.";
    const answer = (outcome) => {
      fetch("/api/respond", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type: "client-response",
          rpcId: frame.rpcId,
          result: { ok: true, value: { sessionId: payload.sessionId, approvalId: payload.approvalId, outcome } },
        }),
      }).catch(() => {});
    };
    const buttons = card.querySelectorAll("button");
    buttons[0].addEventListener("click", () => answer("allowed-once"));
    buttons[1].addEventListener("click", () => answer("rejected"));
    find("[data-approvals]").appendChild(card);
    state.pendingApprovals.set(payload.approvalId, card);
  }

  function settleApproval(payload) {
    const card = payload && state.pendingApprovals.get(payload.approvalId);
    if (!card) return;
    card.querySelector(".as-approval-actions").textContent = payload.outcome || "resolved";
    setTimeout(() => card.remove(), 1200);
    state.pendingApprovals.delete(payload.approvalId);
  }

  const offMux = window.MVDsh.on((kind, payload, frame) => {
    if (kind === "approval/requested") { showApproval(frame, payload); return; }
    if (kind === "approval/resolved") { settleApproval(payload); return; }
    if (kind !== "session/event" || !payload || payload.sessionId !== state.currentId) return;
    const event = payload.event;
    if (!event) return;
    state.events.push(event);
    if (event.type === "assistant/chunk") {
      const chunk = (event.data || {}).chunk || {};
      if (chunk.type === "block-start" && state.streamNode) {
        const thinking = state.streamNode.querySelector(".as-thinking");
        if (thinking) thinking.remove();
        if (chunk.blockType === "reasoning") {
          state.reasoningBlockText = "";
          appendReasoning(state.streamNode, "");
          setLivePhase(state.streamNode, "Reasoning through this step");
        } else if (chunk.blockType === "text") {
          completeReasoning(state.streamNode);
          setLivePhase(state.streamNode, "Writing the response");
        } else if (chunk.blockType === "tool-call") {
          setLivePhase(state.streamNode, "Preparing a tool call");
        }
      }
      if (chunk.type === "text-delta" && chunk.text && state.streamNode) {
        const thinking = state.streamNode.querySelector(".as-thinking");
        if (thinking) thinking.remove();
        completeReasoning(state.streamNode);
        setLivePhase(state.streamNode, "Writing the response");
        state.streamText += chunk.text;
        scheduleRichRender();
      }
      if (chunk.type === "reasoning-delta" && chunk.text && state.streamNode) {
        const thinking = state.streamNode.querySelector(".as-thinking");
        if (thinking) thinking.remove();
        state.reasoningText += chunk.text;
        state.reasoningBlockText += chunk.text;
        appendReasoning(state.streamNode, chunk.text);
        setLivePhase(state.streamNode, "Reasoning through this step");
        scrollToEnd();
      }
      if (chunk.type === "block-end" && chunk.block && chunk.block.type === "reasoning" && state.streamNode) {
        syncReasoning(state.streamNode, chunk.block.text || "");
      }
    }
    if (event.type === "step/start" && state.streamNode) {
      const thinking = state.streamNode.querySelector(".as-thinking");
      if (thinking) thinking.remove();
      setLivePhase(state.streamNode, "Starting step " + ((event.data || {}).step || ""));
    }
    if ((event.type === "tool/call" || event.type === "tool/result") && state.streamNode) {
      updateLiveTool(state.streamNode, event);
      scrollToEnd();
    }
    if (event.type === "step/end" && state.streamNode) {
      setLivePhase(state.streamNode, "Step " + ((event.data || {}).step || "") + " complete", true);
    }
    if (TRACE_TYPES.has(event.type) && shell.dataset.trace === "open") renderTrajectory();
    if (event.type === "turn/end") {
      const reason = (event.data || {}).reason || {};
      if (state.streamNode) {
        const thinking = state.streamNode.querySelector(".as-thinking");
        if (thinking) thinking.remove();
        if (reason.kind === "error") {
          state.streamNode.appendChild(errorNotice((reason.error && reason.error.message) || "The turn failed.", "Response failed"));
        } else if (!state.streamText.trim()) {
          state.streamNode.appendChild(errorNotice("The model completed without returning visible text. Try a reasoning-capable model or inspect the provider response.", "No visible response"));
        } else {
          scheduleRichRender(true);
        }
        setLivePhase(state.streamNode, reason.kind === "error" ? "Turn stopped" : "Turn complete", true);
        completeReasoning(state.streamNode);
        const message = state.streamNode.closest(".as-msg");
        if (message) message.appendChild(make("div", "as-msg-meta", state.model.label + " | " + (Date.now() - state.turnStarted) + " ms"));
      }
      state.streamNode = null;
      setRunning(false);
      loadSessions().catch(() => {});
      setTimeout(() => openSession(state.currentId, true).catch(() => {}), 250);
    }
  });

  const onLink = (event) => {
    const status = find("[data-status]");
    status.dataset.state = event.detail;
    status.querySelector("span").textContent = event.detail === "live" ? "connected" : "reconnecting";
  };
  document.addEventListener("mv:link", onLink);
  onLink({ detail: window.MVDsh.link() });

  find("[data-new]").addEventListener("click", newChat);
  find("[data-thread]").addEventListener("click", (event) => {
    const starter = event.target.closest("[data-starter]");
    if (!starter) return;
    const input = find("[data-input]");
    input.value = starter.dataset.starter;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  });
  find("[data-refresh]").addEventListener("click", () => state.currentId ? openSession(state.currentId, true) : loadSessions());
  find("[data-side-toggle]").addEventListener("click", (event) => {
    const open = shell.dataset.side !== "open";
    shell.dataset.side = open ? "open" : "closed";
    event.currentTarget.setAttribute("aria-pressed", String(open));
  });
  find("[data-side-close]").addEventListener("click", () => {
    shell.dataset.side = "closed";
    find("[data-side-toggle]").setAttribute("aria-pressed", "false");
  });
  find("[data-trace-toggle]").addEventListener("click", (event) => {
    const open = shell.dataset.trace !== "open";
    shell.dataset.trace = open ? "open" : "closed";
    event.currentTarget.setAttribute("aria-pressed", String(open));
    if (open) renderTrajectory();
  });
  find("[data-trace-close]").addEventListener("click", () => {
    shell.dataset.trace = "closed";
    find("[data-trace-toggle]").setAttribute("aria-pressed", "false");
  });
  find("[data-model-button]").addEventListener("click", () => {
    const pop = find("[data-model-pop]");
    pop.hidden = !pop.hidden;
    find("[data-model-backdrop]").hidden = pop.hidden;
    find("[data-model-button]").setAttribute("aria-expanded", String(!pop.hidden));
    if (!pop.hidden) {
      const input = pop.querySelector("input");
      if (input) input.focus();
    }
  });
  find("[data-model-backdrop]").addEventListener("click", closeModelMenu);
  find("[data-send]").addEventListener("click", send);
  find("[data-attach]").addEventListener("click", () => find("[data-file-input]").click());
  find("[data-file-input]").addEventListener("change", (event) => {
    state.attachments.push(...[...event.target.files]);
    event.target.value = "";
    renderAttachments();
    if (!state.running) find("[data-send]").disabled = !state.attachments.length && !find("[data-input]").value.trim();
  });
  const input = find("[data-input]");
  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 150) + "px";
    if (!state.running) find("[data-send]").disabled = !input.value.trim() && !state.attachments.length;
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(); }
  });
  find("[data-search]").addEventListener("input", (event) => {
    clearTimeout(state.searchTimer);
    const query = event.target.value.trim();
    state.searchTimer = setTimeout(async () => {
      if (!query) { renderSessionList(); return; }
      try {
        const value = await rpc("session.search", { query });
        const ids = new Set((value.items || []).map((item) => item.sessionId));
        renderSessionList(state.sessions.filter((item) => ids.has(item.sessionId)));
      } catch {
        renderSessionList(state.sessions.filter((item) => sessionTitle(item).toLowerCase().includes(query.toLowerCase())));
      }
    }, 220);
  });
  const onOutsideModel = (event) => {
    const pop = find("[data-model-pop]");
    if (!pop.hidden && !pop.contains(event.target) && !find("[data-model-button]").contains(event.target)) closeModelMenu();
  };
  const onDocumentKeydown = (event) => {
    const pop = find("[data-model-pop]");
    if (pop.hidden) return;
    if (event.key === "Escape") {
      closeModelMenu();
      find("[data-model-button]").focus();
      return;
    }
    if (event.key === "Tab") {
      const focusable = [pop.querySelector("input"), ...pop.querySelectorAll('.as-model-row:not([hidden])[tabindex="0"]')].filter(Boolean);
      if (!focusable.length) return;
      const current = focusable.indexOf(document.activeElement);
      const next = event.shiftKey
        ? focusable[(current <= 0 ? focusable.length : current) - 1]
        : focusable[(current + 1) % focusable.length];
      event.preventDefault();
      next.focus();
    }
  };
  document.addEventListener("pointerdown", onOutsideModel);
  document.addEventListener("keydown", onDocumentKeydown);
  const onNarrowChange = (event) => {
    if (!event.matches) return;
    shell.dataset.side = "closed";
    shell.dataset.trace = "closed";
    find("[data-side-toggle]").setAttribute("aria-pressed", "false");
    find("[data-trace-toggle]").setAttribute("aria-pressed", "false");
    closeModelMenu();
  };
  narrowMedia.addEventListener("change", onNarrowChange);

  loadRenderers().then(() => {
    state.renderersReady = true;
    if (state.events.length) renderConversation();
  }).catch((error) => showError("Rich rendering is unavailable: " + error.message));
  Promise.all([loadSessions(), loadModels()]).catch((error) => showError("Assistant could not connect to dsh: " + error.message));

  return function unmount() {
    state.destroyed = true;
    clearTimeout(state.searchTimer);
    clearTimeout(state.richRenderTimer);
    cancelAnimationFrame(state.reasoningFrame);
    cancelAnimationFrame(state.scrollFrame);
    clearAttachmentUrls();
    delete root.assistantReview;
    offMux();
    document.removeEventListener("mv:link", onLink);
    document.removeEventListener("pointerdown", onOutsideModel);
    document.removeEventListener("keydown", onDocumentKeydown);
    narrowMedia.removeEventListener("change", onNarrowChange);
  };
}