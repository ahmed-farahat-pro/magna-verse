/**
 * Magna IDE — the browser half.
 *
 * Describe an app, the agent writes its three files, you watch it run, and you
 * export a .magna. "Run" is not a simulation: it packs the files in the page,
 * POSTs them to the same /desktop/__os/market/upload route a person uses by
 * hand, and mounts the installed app's real browser half in the preview. So the
 * thing you see running is the thing you would install — there is no second,
 * fake code path, which is the same reason the command bus has only one.
 */

export const manifest = { id: "magna-ide", name: "Magna IDE" };

/* ── The instruction the agent is prefilled with ────────────────────────────
   Sent ahead of the user's request every turn. It has to be complete enough
   that the model produces something that installs on the first try — which for
   this system means naming the two failure modes that are otherwise invisible:
   an icon/tile that does not exist, and a bare import that will not resolve.

   The tile and icon lists are a CURATED safe subset, not the full catalogue.
   Every name here is real, so the model cannot pick a broken one; the server
   still validates, so a model that ignores this is caught rather than trusted. */
const PREAMBLE = `You are generating a MagnaVERSE desktop app: a ".magna" package.

An app is THREE files. Output all three, and nothing else outside the code
blocks. Use EXACTLY this format, with a "### FILE:" line before each block:

### FILE: package.json
\`\`\`json
{ ...the package manifest... }
\`\`\`

### FILE: lib/index.js
\`\`\`javascript
// the host half
\`\`\`

### FILE: client/app.js
\`\`\`javascript
// the browser half
\`\`\`

RULES — breaking any of these means the app will not install:

1. package.json MUST have:
   - "type": "module"
   - "name": a package name like "@you/app-<id>"
   - "version": e.g. "0.1.0"
   - a "magna" block: { "appId", "title", "publisher", "category",
     "tagline", "glyph", "permissions": { "grant": [], "deny": [] } }
   - appId is lower-case letters/digits/hyphens. It must NOT be one of these
     reserved ids: agents api approvals autos brain browser chat code conn db
     docs files gantt ledger mail market memory models settings sheets slides
     tasks terminal trash workflow magna-ide. Invent a fresh one.

2. lib/index.js is the HOST half. It runs in Node. It MUST:
   - import only "node:*" builtins or relative paths — NO other imports. There
     is no node_modules; a bare import like "zod" or "lodash" fails to load.
   - export: const name (string), const inject = ["magnaOS"], function apply(ctx)
   - inside apply(ctx): const os = ctx.magnaOS; define
     async function invoke(command, args, caller) { switch(command){...} }
     and call os.registerApp(manifest, invoke).
   - the registerApp manifest MUST set:
       id (== magna.appId), name, publisher, version, pkg (== package.json name),
       icon: one of  i-doc i-chart i-grid i-code i-spark i-cube i-bolt i-task
                     i-file i-search i-clock i-globe i-layers i-model i-vault
       tile: one of  g-docs2 g-sheets g-code g-flow g-task g-brain g-api
                     g-project g-vault g-monitor g-help g-word
       window: { w, h, minW, minH, multi }
       placement: { dock:false, desktop:true, order:500 }
       contributes: { tools: [], commands: [...], readOnly: [...] }
       clientRoot: resolve(HERE, "..", "client"), clientEntry: "app.js"
     where HERE = dirname(fileURLToPath(import.meta.url)) using node:path/node:url.
   - DO NOT set icon to "i-app" or tile to "g-default" — neither exists and the
     app renders blank. Pick from the lists above.
   - every command your UI or the agent calls must be in contributes.commands;
     read-only ones also in contributes.readOnly.

3. client/app.js is the BROWSER half. It MUST:
   - export const manifest = { id: "<appId>", name: "<title>" }
   - export function mount(host, root, win) { ... return unmount }
   - reach data ONLY through host.invoke(command, args) — which returns a
     Promise of your invoke()'s return value. A button and the agent both call
     the same invoke(), so there is one implementation, not two.
   - NEVER set root.className (it is the window body). Scope every CSS rule to
     [data-mv-app="<appId>"], and give every custom property a literal fallback
     like var(--tx, #E6E8EC), var(--glass-2, rgba(255,255,255,.04)).
   - BE INTERACTIVE. Attach event listeners for clicks, input, keydown, etc.
     Bind app events on elements inside \`root\` (root.querySelector(...)
     .addEventListener); bind global shortcuts on \`document\`. \`win\` is a small
     metadata object ({ id, appId }) — you MAY call win.addEventListener for
     window-level events and it is cleaned up for you, but do NOT expect other
     DOM-window methods on it.
   - return an unmount function that clears EVERY interval, timeout and listener
     you set — an interval that outlives the window is the most common bug.

Keep it small and self-contained. Prefer in-memory state unless asked otherwise.
Make it actually work AND look finished — a DESIGN BRIEF follows with the size
and visual style to build to. Treat it as part of the requirements.`;

const UPLOAD_URL = "/desktop/__os/market/upload";

/* ── Size and style, chosen by the person and folded into the prompt ─────────
   The IDE generated apps that WORKED and looked plain — the preamble taught
   correctness, not taste. These two axes fix that: the person picks a size and
   a look, and each choice contributes concrete, checkable design direction to
   the prompt. `window` is what the manifest sets; `brief` is design prose the
   model can act on. The first option in each is the default. */
const SIZES = [
  { id: "compact",  label: "Compact",  window: "{ w: 380, h: 460, minW: 320, minH: 380, multi: false }",
    brief: "A single-purpose tool sized like a widget (about 380x460). One column, generous touch targets, no wasted chrome." },
  { id: "standard", label: "Standard", window: "{ w: 760, h: 580, minW: 420, minH: 380, multi: false }",
    brief: "A standard app window (about 760x580). A clear header, one main area, room to breathe." },
  { id: "large",    label: "Large",    window: "{ w: 1080, h: 720, minW: 640, minH: 460, multi: true }",
    brief: "A large, multi-pane workspace (about 1080x720). A sidebar or list beside a detail area; it should fill the space, not float in the middle." },
];

const STYLES = [
  { id: "magna", label: "MagnaVERSE", brief:
    "Match the MagnaVERSE desktop so the app looks native to it. Dark glass on the OS tokens: " +
    "background var(--glass-2, rgba(255,255,255,.03)); text var(--tx, #E6E8EC) and var(--tx-3, #8A8F98) for secondary; " +
    "borders var(--glass-line-2, rgba(255,255,255,.1)); ONE blue accent var(--cyan, #4C86FF) for the primary action, " +
    "green var(--private, #35D08A) for success. 10-12px radius, an 8px spacing rhythm, 13-14px text. Restrained and precise." },
  { id: "minimal", label: "Minimal", brief:
    "Clean and minimal: lots of whitespace, a near-monochrome palette on the OS tokens, one restrained accent, " +
    "thin borders, larger type for hierarchy. Nothing decorative — every element earns its place." },
  { id: "vibrant", label: "Vibrant", brief:
    "Vivid and friendly: a tasteful gradient header, rounded 14-16px corners, a confident accent colour with a soft glow " +
    "on the primary action, playful but still legible on the dark desktop. Keep contrast high." },
  { id: "data", label: "Data-dense", brief:
    "Operator/data-dense: compact rows, tabular numbers (font-variant-numeric: tabular-nums), tight 6-8px spacing, " +
    "a monospace face for values, subtle zebra striping, small labels. Maximise information per pixel while staying scannable." },
];

/* The design brief prepended to the user's request, from the two choices. */
function designBrief(sizeId, styleId) {
  const size = SIZES.find((s) => s.id === sizeId) || SIZES[0];
  const style = STYLES.find((s) => s.id === styleId) || STYLES[0];
  return [
    "DESIGN BRIEF — follow this as closely as the functional rules:",
    "",
    "Size: " + size.brief,
    "In registerApp set window: " + size.window + ".",
    "",
    "Look: " + style.brief,
    "",
    "In every case: give custom properties a literal fallback (var(--tx, #E6E8EC)); scope every rule to " +
    "[data-mv-app=\"<appId>\"]; use a consistent spacing scale and radius; style hover/active/focus states; " +
    "and make the app fill its window rather than sitting in a small box in the corner. Make it look finished.",
  ].join("\n");
}

export function mount(host, root, win) {
  root.setAttribute("data-mv-app", "magna-ide");

  const style = document.createElement("style");
  style.textContent = css();
  root.appendChild(style);

  const el = document.createElement("div");
  el.className = "ide";
  el.innerHTML = layout();
  root.appendChild(el);

  const $ = (s) => el.querySelector(s);
  const promptBox = $(".ide-prompt");
  const genBtn = $(".ide-gen");
  const status = $(".ide-status");
  const tabsEl = $(".ide-tabs");
  const editor = $(".ide-editor");
  const stream = $(".ide-stream");
  const preview = $(".ide-preview");
  const runBtn = $(".ide-run");
  const exportBtn = $(".ide-export");

  /* The three files, once generated. Kept as editable text so a person can fix
     what the model got wrong before running — the editor is not decoration. */
  const files = { "package.json": "", "lib/index.js": "", "client/app.js": "" };
  let activeTab = "package.json";
  let previewUnmount = null;
  let sizeId = SIZES[0].id;
  let styleId = STYLES[0].id;

  /* The two chip rows. First option selected by default; clicking swaps it. */
  function drawChips() {
    const rows = { size: { opts: SIZES, get: () => sizeId, set: (v) => { sizeId = v; } },
                   style: { opts: STYLES, get: () => styleId, set: (v) => { styleId = v; } } };
    for (const key of Object.keys(rows)) {
      const host = el.querySelector('.ide-chips[data-choice="' + key + '"]');
      const row = rows[key];
      host.innerHTML = "";
      for (const opt of row.opts) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ide-chip" + (opt.id === row.get() ? " on" : "");
        b.textContent = opt.label;
        b.addEventListener("click", () => { row.set(opt.id); drawChips(); });
        host.appendChild(b);
      }
    }
  }

  const FILE_ORDER = ["package.json", "lib/index.js", "client/app.js"];

  function drawTabs() {
    tabsEl.innerHTML = "";
    for (const name of FILE_ORDER) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ide-tab" + (name === activeTab ? " on" : "") + (files[name] ? "" : " empty");
      b.textContent = name;
      b.addEventListener("click", () => { syncEditor(); activeTab = name; drawTabs(); editor.value = files[activeTab]; });
      tabsEl.appendChild(b);
    }
  }
  function syncEditor() { files[activeTab] = editor.value; }

  editor.addEventListener("input", function () {
    syncEditor();
    /* React to edits, not just to a generate. A person who pastes the three
       files by hand, or fixes what the model produced, must get Run enabled —
       and a disabled button silently swallows the click, which is exactly how
       "I pressed Run and nothing happened" begins. */
    updateButtons();
  });

  function setStatus(text, kind) {
    status.textContent = text || "";
    status.setAttribute("data-kind", kind || "");
  }

  function haveAll() { return FILE_ORDER.every((n) => files[n].trim()); }

  function updateButtons() {
    const ready = haveAll();
    runBtn.disabled = !ready;
    exportBtn.disabled = !ready;
  }

  // ── generate ───────────────────────────────────────────────────────────
  genBtn.addEventListener("click", () => {
    const ask = promptBox.value.trim();
    if (!ask) { setStatus("Say what you want to build.", "err"); return; }
    if (!window.MVDsh || !window.MVDsh.send) {
      setStatus("The agent is not available — is dsh running?", "err");
      return;
    }
    genBtn.disabled = true;
    setStatus("Asking the agent…");
    stream.textContent = "";
    stream.classList.add("on");

    const prompt = PREAMBLE + "\n\n" + designBrief(sizeId, styleId) + "\n\n---\n\nBuild this app:\n\n" + ask;

    window.MVDsh.send(
      "magna-ide",
      prompt,
      stream,
      function onDone(reason) {
        genBtn.disabled = false;
        if (reason && reason.kind === "error") { setStatus("The agent could not answer.", "err"); return; }
        const text = stream.textContent || "";
        const parsed = parseFiles(text);
        const got = Object.keys(parsed).filter((k) => parsed[k]);
        if (!got.length) {
          setStatus("The agent replied, but I could not find the three files in it. Read the transcript and try a clearer prompt.", "err");
          return;
        }
        for (const k of FILE_ORDER) if (parsed[k]) files[k] = parsed[k];
        stream.classList.remove("on");
        activeTab = "client/app.js";
        drawTabs();
        editor.value = files[activeTab];
        updateButtons();
        setStatus(
          got.length === 3
            ? "Generated all three files. Edit if you like, then Run."
            : "Generated " + got.length + " of 3 files — check the tabs.",
          got.length === 3 ? "ok" : "err",
        );
      },
      function onTick() { stream.scrollTop = stream.scrollHeight; },
    );
  });

  // ── run live ─────────────────────────────────────────────────────────────
  runBtn.addEventListener("click", async () => {
    syncEditor();
    if (!haveAll()) { setStatus("All three files are needed to run.", "err"); return; }

    let appId, pkgName;
    try {
      const pkg = JSON.parse(files["package.json"]);
      appId = pkg && pkg.magna && pkg.magna.appId;
      pkgName = pkg && pkg.name;
      if (!appId) throw new Error("package.json has no magna.appId");
    } catch (e) {
      activeTab = "package.json"; drawTabs(); editor.value = files["package.json"];
      setStatus("package.json is not valid: " + e.message, "err");
      return;
    }

    runBtn.disabled = true;
    setStatus("Packing and installing " + appId + "…");
    try {
      const bundle = await buildMagna(files, pkg2magna(files));
      const res = await fetch(UPLOAD_URL, {
        method: "POST", credentials: "same-origin",
        headers: { "content-type": "application/zip" },
        body: bundle,
      });
      const body = await res.json().catch(() => null);
      if (!body || !body.ok) throw new Error((body && body.error) || ("upload failed (HTTP " + res.status + ")"));

      /* Let the desktop learn about it too, so its icon appears and a person can
         open it as a normal window after they close the IDE. */
      if (window.MVApps) await window.MVApps.refresh();

      if (!body.installed) {
        setStatus(body.message || "Unpacked, but the agent runtime did not mount it.", "err");
        runBtn.disabled = false;
        return;
      }

      await mountPreview(appId);
      setStatus(body.upgraded ? "Reinstalled and running below." : "Installed and running below.", "ok");
    } catch (e) {
      setStatus("Could not run it: " + e.message, "err");
    } finally {
      runBtn.disabled = false;
    }
  });

  async function mountPreview(appId) {
    if (previewUnmount) { try { previewUnmount(); } catch { /* ignore */ } previewUnmount = null; }
    preview.innerHTML = "";
    /* The app scopes its CSS to its own id, so the mount root must carry it —
       exactly what MVApps.mount does on the real desktop. */
    preview.setAttribute("data-mv-app", appId);
    const url = "/desktop/plugins/" + appId + "/app.js?v=" + Date.now();
    const mod = await import(url);
    /* `win` is a metadata object, but interactive apps reach for
       win.addEventListener expecting a window. Give it one: it delegates to the
       real window and every listener is tracked, so closing the preview removes
       them all — an app cannot leak a global listener past its own lifetime.
       This mirrors what the desktop does, so preview and installed behave the
       same. */
    const win = makeWin({ id: "magna-ide-preview", appId });
    const un = mod.mount(hostFor(appId), preview, win);
    previewUnmount = function () {
      try { if (typeof un === "function") un(); } finally { win.__dispose(); }
    };
  }

  /* A window object that supports addEventListener/removeEventListener without
     leaking. Kept here (not imported) so the IDE has no dependency on OS
     internals; the desktop has its own copy for the same reason. */
  function makeWin(meta) {
    const tracked = [];
    return Object.assign({}, meta, {
      addEventListener(type, fn, opts) { window.addEventListener(type, fn, opts); tracked.push([type, fn, opts]); },
      removeEventListener(type, fn, opts) { window.removeEventListener(type, fn, opts); },
      __dispose() { for (const [t, f, o] of tracked) window.removeEventListener(t, f, o); tracked.length = 0; },
    });
  }

  // ── export ─────────────────────────────────────────────────────────────
  exportBtn.addEventListener("click", async () => {
    syncEditor();
    if (!haveAll()) { setStatus("All three files are needed to export.", "err"); return; }
    let header;
    try { header = pkg2magna(files); }
    catch (e) { setStatus("package.json is not valid: " + e.message, "err"); return; }
    try {
      const bundle = await buildMagna(files, header);
      const name = header.appId + "-" + (header.version || "0.1.0") + ".magna";
      const url = URL.createObjectURL(new Blob([bundle], { type: "application/octet-stream" }));
      const a = document.createElement("a");
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatus("Exported " + name + " — import it from Marketplace → Apps → Add an app.", "ok");
    } catch (e) {
      setStatus("Could not export: " + e.message, "err");
    }
  });

  drawTabs();
  drawChips();
  updateButtons();
  setStatus("Describe an app, pick a size and style, and press Generate.");

  return function unmount() {
    if (previewUnmount) { try { previewUnmount(); } catch { /* ignore */ } }
  };
}

/* ── talking to an installed app, the way the desktop does ─────────────────── */
function hostFor(appId) {
  const call = (id, command, args) =>
    fetch("/desktop/__os/invoke", {
      method: "POST", credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ appId: id, command, args: args || {} }),
    }).then((r) => r.json()).then((b) => { if (!b.ok) throw new Error(b.error || "invoke failed"); return b.result; });
  return {
    appId,
    invoke: (command, args) => call(appId, command, args),
    invokeApp: (other, command, args) => call(other, command, args),
    confirm: (o) => (window.MVConfirm ? window.MVConfirm(o) : Promise.resolve(true)),
    observe: (action) => call(appId, "__observe", action).catch(() => {}),
  };
}

/* ── parsing the agent's reply ─────────────────────────────────────────────
   Tolerant on purpose: models vary the fence language and the exact marker, so
   this keys on the path in the "### FILE:" line and takes the next fenced block,
   whatever its language tag. */
function parseFiles(text) {
  const out = { "package.json": "", "lib/index.js": "", "client/app.js": "" };
  const targets = Object.keys(out);
  const re = /(?:^|\n)[ \t>#*-]*FILE:\s*([^\n`]+?)\s*\n+```[^\n]*\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(text))) {
    const path = m[1].trim().replace(/^\.?\//, "");
    const body = m[2].replace(/\s+$/, "") + "\n";
    for (const t of targets) if (path === t || path.endsWith("/" + t) || path.endsWith(t)) out[t] = body;
  }
  /* Fallback: no markers, but exactly the shape we asked for is still often
     three consecutive blocks — match by content signature. */
  if (!out["package.json"] && !out["lib/index.js"]) {
    const blocks = [...text.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((b) => b[1]);
    for (const b of blocks) {
      const s = b.trim();
      if (!out["package.json"] && /^\{[\s\S]*"magna"/.test(s)) out["package.json"] = s + "\n";
      else if (!out["lib/index.js"] && /registerApp/.test(s)) out["lib/index.js"] = s + "\n";
      else if (!out["client/app.js"] && /export\s+function\s+mount/.test(s)) out["client/app.js"] = s + "\n";
    }
  }
  return out;
}

/* ── building the .magna, in the browser ───────────────────────────────────
   A store-only zip (no compression) plus the plain-text header. Store rather
   than deflate because a correct DEFLATE encoder is a library and a correct
   CRC32 is fifteen lines — and Python's zipfile reads a stored entry exactly
   the same. The server re-derives the header from package.json anyway, so what
   goes here is a convenience for the reader, never the authority. */
function pkg2magna(files) {
  const pkg = JSON.parse(files["package.json"]);
  const magna = pkg.magna || {};
  if (!magna.appId) throw new Error("package.json has no magna.appId");
  return {
    format: 1,
    appId: magna.appId,
    package: pkg.name,
    version: pkg.version || "0.1.0",
    title: magna.title || magna.appId,
    publisher: magna.publisher || "",
    tagline: magna.tagline || "",
    category: magna.category || "Other",
    glyph: magna.glyph || "",
    permissions: { grant: (magna.permissions && magna.permissions.grant) || [], deny: (magna.permissions && magna.permissions.deny) || [] },
  };
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function buildMagna(files, header) {
  const enc = new TextEncoder();
  const entries = [
    { name: "package.json", data: enc.encode(files["package.json"]) },
    { name: "lib/index.js", data: enc.encode(files["lib/index.js"]) },
    { name: "client/app.js", data: enc.encode(files["client/app.js"]) },
  ];

  const locals = [];
  const centrals = [];
  let offset = 0;
  const EXTERNAL = (0o100644 << 16) >>> 0;

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const sum = crc32(e.data);
    const size = e.data.length;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0, true);
    local.setUint16(8, 0, true);   // method 0 = stored
    local.setUint16(10, 0, true);
    local.setUint16(12, 0x21, true);
    local.setUint32(14, sum, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    locals.push(new Uint8Array(local.buffer), nameBytes, e.data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, 0, true);
    central.setUint16(14, 0x21, true);
    central.setUint32(16, sum, true);
    central.setUint32(20, size, true);
    central.setUint32(24, size, true);
    central.setUint16(28, nameBytes.length, true);
    central.setUint16(30, 0, true);
    central.setUint16(32, 0, true);
    central.setUint16(34, 0, true);
    central.setUint16(36, 0, true);
    central.setUint32(38, EXTERNAL, true);
    central.setUint32(42, offset, true);
    centrals.push(new Uint8Array(central.buffer), nameBytes);

    offset += 30 + nameBytes.length + size;
  }

  const centralBytes = concat(centrals);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, centralBytes.length, true);
  eocd.setUint32(16, offset, true);

  const payload = concat([...locals, centralBytes, new Uint8Array(eocd.buffer)]);

  const digest = await crypto.subtle.digest("SHA-256", payload);
  header.sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const json = enc.encode(JSON.stringify(header));
  const line = enc.encode("MAGNA/1 " + json.length + "\n");
  return concat([line, json, payload]);
}

function concat(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/* ── markup and style ──────────────────────────────────────────────────── */
function layout() {
  return `
    <div class="ide-left">
      <label class="ide-lbl">Describe the app you want</label>
      <textarea class="ide-prompt" placeholder="e.g. A tip calculator: a bill amount, a tip percentage, and it shows the tip and the total."></textarea>
      <div class="ide-choice">
        <span class="ide-choice-lbl">Size</span>
        <div class="ide-chips" data-choice="size"></div>
      </div>
      <div class="ide-choice">
        <span class="ide-choice-lbl">Style</span>
        <div class="ide-chips" data-choice="style"></div>
      </div>
      <button type="button" class="ide-gen">Generate with the agent</button>
      <div class="ide-stream" aria-live="polite"></div>
      <div class="ide-tabs"></div>
      <textarea class="ide-editor" spellcheck="false" placeholder="Generated files appear here — editable before you run."></textarea>
    </div>
    <div class="ide-right">
      <div class="ide-bar">
        <button type="button" class="ide-run" disabled>▶ Run live</button>
        <button type="button" class="ide-export" disabled>⭳ Export .magna</button>
      </div>
      <div class="ide-preview-wrap">
        <div class="ide-preview"></div>
      </div>
    </div>
    <div class="ide-status" role="status"></div>`;
}

function css() {
  return `
[data-mv-app="magna-ide"]{height:100%;font-size:13px;color:var(--tx,#E6E8EC)}
[data-mv-app="magna-ide"] .ide{display:grid;grid-template-columns:minmax(360px,44%) 1fr;grid-template-rows:1fr auto;
  gap:0;height:100%;box-sizing:border-box}
[data-mv-app="magna-ide"] .ide-left{display:flex;flex-direction:column;gap:9px;padding:14px;min-height:0;
  border-right:1px solid var(--glass-line-2,rgba(255,255,255,.09))}
[data-mv-app="magna-ide"] .ide-right{display:flex;flex-direction:column;min-height:0}
[data-mv-app="magna-ide"] .ide-lbl{font-size:11px;font-weight:640;color:var(--tx-3,#8A8F98)}
[data-mv-app="magna-ide"] .ide-prompt{height:74px;resize:none;padding:9px 11px;border-radius:9px;font:inherit;
  background:var(--glass-3,rgba(255,255,255,.06));color:inherit;outline:none;
  border:1px solid var(--glass-line-2,rgba(255,255,255,.1))}
[data-mv-app="magna-ide"] .ide-gen{height:36px;border-radius:9px;font:inherit;font-weight:640;cursor:pointer;
  color:var(--bg,#0B0D10);background:var(--tx,#E6E8EC);border:0}
[data-mv-app="magna-ide"] .ide-gen[disabled]{opacity:.55;cursor:default}
[data-mv-app="magna-ide"] .ide-choice{display:flex;align-items:center;gap:10px}
[data-mv-app="magna-ide"] .ide-choice-lbl{font-size:11px;font-weight:640;color:var(--tx-3,#8A8F98);width:38px;flex:none}
[data-mv-app="magna-ide"] .ide-chips{display:flex;gap:5px;flex-wrap:wrap}
[data-mv-app="magna-ide"] .ide-chip{height:26px;padding:0 11px;border-radius:13px;font:inherit;font-size:11.5px;
  cursor:pointer;color:var(--tx-3,#8A8F98);background:var(--glass-2,rgba(255,255,255,.04));
  border:1px solid var(--glass-line-2,rgba(255,255,255,.1));transition:all .12s}
[data-mv-app="magna-ide"] .ide-chip:hover{color:var(--tx,#E6E8EC)}
[data-mv-app="magna-ide"] .ide-chip.on{color:var(--bg,#0B0D10);background:var(--tx,#E6E8EC);border-color:var(--tx,#E6E8EC);font-weight:640}
[data-mv-app="magna-ide"] .ide-stream{display:none;max-height:120px;overflow:auto;padding:8px 10px;border-radius:8px;
  font:11px/1.5 ui-monospace,monospace;white-space:pre-wrap;color:var(--tx-3,#8A8F98);
  background:var(--glass-2,rgba(255,255,255,.04))}
[data-mv-app="magna-ide"] .ide-stream.on{display:block}
[data-mv-app="magna-ide"] .ide-tabs{display:flex;gap:4px;flex-wrap:wrap}
[data-mv-app="magna-ide"] .ide-tab{height:26px;padding:0 10px;border-radius:7px;font:inherit;font-size:11.5px;
  cursor:pointer;color:var(--tx-3,#8A8F98);background:var(--glass-2,rgba(255,255,255,.04));
  border:1px solid var(--glass-line-2,rgba(255,255,255,.09))}
[data-mv-app="magna-ide"] .ide-tab.on{color:var(--tx,#E6E8EC);background:var(--glass-3,rgba(255,255,255,.08))}
[data-mv-app="magna-ide"] .ide-tab.empty{opacity:.5}
[data-mv-app="magna-ide"] .ide-editor{flex:1;min-height:120px;resize:none;padding:10px 12px;border-radius:9px;
  font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--glass-2,rgba(255,255,255,.03));
  color:inherit;outline:none;border:1px solid var(--glass-line-2,rgba(255,255,255,.09));white-space:pre;overflow:auto}
[data-mv-app="magna-ide"] .ide-bar{display:flex;gap:8px;padding:12px 14px;flex:none;
  border-bottom:1px solid var(--glass-line-2,rgba(255,255,255,.09))}
[data-mv-app="magna-ide"] .ide-bar button{height:32px;padding:0 14px;border-radius:8px;font:inherit;font-size:12.5px;
  font-weight:620;cursor:pointer;color:var(--tx,#E6E8EC);background:var(--glass-3,rgba(255,255,255,.06));
  border:1px solid var(--glass-line-2,rgba(255,255,255,.12))}
[data-mv-app="magna-ide"] .ide-bar button[disabled]{opacity:.5;cursor:default}
[data-mv-app="magna-ide"] .ide-bar .ide-run:not([disabled]){color:var(--bg,#0B0D10);background:var(--private,#35D08A);border-color:transparent}
[data-mv-app="magna-ide"] .ide-preview-wrap{flex:1;min-height:0;padding:14px;overflow:auto}
[data-mv-app="magna-ide"] .ide-preview{height:100%;min-height:260px;border-radius:12px;overflow:auto;position:relative;
  background:var(--glass,rgba(255,255,255,.02));border:1px solid var(--glass-line-2,rgba(255,255,255,.08))}
[data-mv-app="magna-ide"] .ide-preview:empty::after{content:"Run an app to see it here.";position:absolute;inset:0;
  display:flex;align-items:center;justify-content:center;color:var(--tx-4,#5A5F68);font-size:12px}
[data-mv-app="magna-ide"] .ide-status{grid-column:1 / -1;padding:9px 14px;font-size:12px;min-height:16px;
  border-top:1px solid var(--glass-line-2,rgba(255,255,255,.09));color:var(--tx-3,#8A8F98)}
[data-mv-app="magna-ide"] .ide-status[data-kind="ok"]{color:var(--private,#35D08A)}
[data-mv-app="magna-ide"] .ide-status[data-kind="err"]{color:var(--fail,#FF5A52)}`;
}
