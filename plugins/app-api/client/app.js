/* API Studio — the browser half.

   Every number on this screen is measured. The version it replaces looked up a
   canned body by request id and printed "200 OK · 142 ms · 1.9 KB" without
   sending anything, for three collections of endpoints that do not exist.

   Two things here are worth knowing before reading the rest.

   The saved work is in the workspace database, not in this browser and not in
   a file on this machine — so a request saved on a laptop opens on a desktop.
   What IS kept locally is which environment is selected and which request was
   open, because those are facts about this machine and following you between
   them would be wrong rather than helpful.

   And composing: the "describe it in words" box asks the model through MVDsh,
   the same bridge the Code app uses, and then shows you the request. It cannot
   send. Sending is one button, pressed by a person, and the host refuses the
   call outright when the caller is an agent. */

export const manifest = { id: "api", name: "API Studio" };

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ico = (id, cls) => '<svg class="ico ' + (cls || "") + '"><use href="#' + id + '"/></svg>';

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
const MUTATING = ["POST", "PUT", "PATCH", "DELETE"];

const ASSERT_KINDS = { status: "Status", time: "Time (ms)", header: "Header", body: "Body text", json: "JSON path" };
const ASSERT_OPS = { eq: "is", ne: "is not", lt: "is under", gt: "is over", contains: "contains", exists: "exists", matches: "matches /re/" };

const fmtBytes = (n) => (n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB");

function fmtAgo(iso) {
  const t = Date.parse(iso);
  if (!t) return "";
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return s + "s ago";
  if (s < 3600) return Math.round(s / 60) + "m ago";
  if (s < 86400) return Math.round(s / 3600) + "h ago";
  return Math.round(s / 86400) + "d ago";
}

/* Machine-local, and deliberately so: which environment is selected is a fact
   about where you are sitting, not about the workspace. Losing it when you
   switch laptops is correct behaviour, which is the test for what does NOT
   belong in the database. */
const PREF_KEY = "magna.api.prefs";
function readPrefs() {
  try { return JSON.parse(localStorage.getItem(PREF_KEY) || "{}") || {}; }
  catch { return {}; }
}
function writePrefs(p) {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch { /* private mode; not worth a message */ }
}

export function mount(host, root, win) {
  root.innerHTML = "";
  const style = document.createElement("style");
  style.textContent = STYLE;
  root.appendChild(style);

  /* One MVDsh session per window, keyed the way every other app keys it. */
  const winKey = "api:" + (win && win.id != null ? win.id : "0");

  let prefs = readPrefs();
  let envId = prefs.envId || null;

  /** The request being edited. Never persisted until Save is pressed. */
  let cur = blank();
  let tab = "params";
  let sideTab = "coll";
  let catalogue = { folders: [], requests: [], envs: [], store: "", note: "" };
  let collapsed = new Set(prefs.collapsed || []);
  let composeOpen = false;
  let composeTimer = null;
  let previewTimer = null;

  function blank() {
    return {
      id: null, title: "", folder: null,
      body: {
        method: "GET", url: "", params: [], headers: [],
        auth: { kind: "none", token: "", user: "", pass: "", headerName: "X-API-Key" },
        body: "", bodyType: "none", assertions: [],
      },
    };
  }

  root.insertAdjacentHTML("beforeend", `
    <div class="ap-side">
      <div class="ap-sidetabs">
        <button class="ap-stab on" data-side="coll">Collections</button>
        <button class="ap-stab" data-side="hist">History</button>
      </div>
      <div class="ap-sideacts">
        <button class="ap-btn sm" data-new title="New request">${ico("i-plus")}<span>Request</span></button>
        <button class="ap-btn sm" data-newfolder title="New collection">${ico("i-folder")}<span>Folder</span></button>
      </div>
      <div class="ap-list" data-list></div>
      <p class="ap-store" data-store></p>
    </div>
    <div class="ap-main">
      <div class="ap-bar">
        <select class="ap-method" data-method aria-label="Method">${METHODS.map((m) => "<option>" + m + "</option>").join("")}</select>
        <input class="ap-url" data-url placeholder="api.example.com/v1/things  —  or  {{base_url}}/things" aria-label="URL">
        <button class="ap-btn" data-compose title="Describe a request in words">${ico("i-spark")}<span>Compose</span></button>
        <button class="ap-btn" data-save title="Save">${ico("i-check")}<span>Save</span></button>
        <button class="ap-btn pri" data-send>${ico("i-play")}<span>Send</span></button>
      </div>
      <div class="ap-meta">
        <input class="ap-name" data-name placeholder="Untitled request" aria-label="Request name">
        <label class="ap-ml">in</label>
        <select class="ap-sel" data-folder aria-label="Collection"></select>
        <label class="ap-ml">env</label>
        <select class="ap-sel" data-env aria-label="Environment"></select>
        <button class="ap-btn sm" data-envedit title="Edit environments">${ico("i-globe")}</button>
        <span class="ap-resolved" data-resolved></span>
      </div>
      <div class="ap-compose" data-composepanel hidden></div>
      <div class="ap-tabs" data-tabs>
        ${[["params", "Params"], ["headers", "Headers"], ["auth", "Auth"], ["body", "Body"], ["tests", "Tests"], ["code", "Code"]]
          .map(([t, l]) => '<button class="ap-tab' + (t === "params" ? " on" : "") + '" data-tab="' + t + '">' + l + "</button>").join("")}
      </div>
      <div class="ap-pane" data-pane></div>
      <div class="ap-resp" data-resp><p class="ap-empty">No response yet. Press Send.</p></div>
    </div>
  `);

  const $ = (s) => root.querySelector(s);
  const pane = $("[data-pane]");
  const composePanel = $("[data-composepanel]");

  /* ---- editor panes ----------------------------------------------------- */

  function kvRows(list, kind) {
    const rows = (list || []).map((r, i) =>
      '<div class="ap-kv" data-i="' + i + '">' +
        '<input type="checkbox" data-on ' + (r.on === false ? "" : "checked") + ' aria-label="Enabled">' +
        '<input type="text" data-k value="' + esc(r.k) + '" placeholder="name">' +
        '<input type="text" data-v value="' + esc(r.v) + '" placeholder="value  —  {{var}} allowed">' +
        '<button class="ap-btn sm" data-del aria-label="Remove">' + ico("i-x") + "</button>" +
      "</div>").join("");
    return rows + '<button class="ap-add" data-add="' + kind + '">' + ico("i-plus") + " Add " + kind.slice(0, -1) + "</button>";
  }

  function assertRows() {
    const rows = (cur.body.assertions || []).map((a, i) =>
      '<div class="ap-kv as" data-i="' + i + '">' +
        '<input type="checkbox" data-on ' + (a.on === false ? "" : "checked") + ' aria-label="Enabled">' +
        '<select data-akind aria-label="Subject">' +
          Object.keys(ASSERT_KINDS).map((k) =>
            '<option value="' + k + '"' + (a.kind === k ? " selected" : "") + ">" + ASSERT_KINDS[k] + "</option>").join("") +
        "</select>" +
        '<select data-aop aria-label="Comparison">' +
          Object.keys(ASSERT_OPS).map((k) =>
            '<option value="' + k + '"' + (a.op === k ? " selected" : "") + ">" + ASSERT_OPS[k] + "</option>").join("") +
        "</select>" +
        (a.kind === "header" || a.kind === "json"
          ? '<input type="text" data-apath value="' + esc(a.path) + '" placeholder="' +
            (a.kind === "header" ? "header name" : "data.items.0.id") + '">'
          : "") +
        (a.op === "exists" ? "" : '<input type="text" data-avalue value="' + esc(a.value) + '" placeholder="' +
          (a.kind === "status" ? "200  or  2xx" : a.kind === "time" ? "800" : "expected") + '">') +
        '<button class="ap-btn sm" data-adel aria-label="Remove">' + ico("i-x") + "</button>" +
      "</div>").join("");
    return rows +
      '<button class="ap-add" data-aadd>' + ico("i-plus") + " Add check</button>" +
      '<p class="ap-note">' + ico("i-check") +
      " Checks run on the response that just arrived, in the same call that fetched it — " +
      "so a passing check is never shown against a different response than the one it ran on.</p>";
  }

  function drawPane() {
    if (tab === "params") pane.innerHTML = kvRows(cur.body.params, "params");
    else if (tab === "headers") pane.innerHTML = kvRows(cur.body.headers, "headers");
    else if (tab === "tests") pane.innerHTML = assertRows();
    else if (tab === "code") drawCode();
    else if (tab === "auth") {
      const a = cur.body.auth;
      pane.innerHTML =
        '<div class="ap-f"><label>Type</label><select data-authkind>' +
          ["none", "bearer", "basic", "header"].map((k) =>
            '<option value="' + k + '"' + (a.kind === k ? " selected" : "") + ">" +
            ({ none: "None", bearer: "Bearer token", basic: "Basic", header: "API key header" })[k] + "</option>").join("") +
        "</select></div>" +
        (a.kind === "bearer" ? '<div class="ap-f"><label>Token</label><input type="text" data-token value="' + esc(a.token) + '" placeholder="{{api_token}}"></div>' : "") +
        (a.kind === "basic"
          ? '<div class="ap-f"><label>User</label><input type="text" data-user value="' + esc(a.user) + '"></div>' +
            '<div class="ap-f"><label>Password</label><input type="password" data-pass value="' + esc(a.pass) + '"></div>'
          : "") +
        (a.kind === "header"
          ? '<div class="ap-f"><label>Header name</label><input type="text" data-hname value="' + esc(a.headerName) + '"></div>' +
            '<div class="ap-f"><label>Value</label><input type="text" data-token value="' + esc(a.token) + '" placeholder="{{api_key}}"></div>'
          : "") +
        /* Said plainly. The advice changed with environments: the right answer
           is no longer "do not put a secret here", it is "put the NAME here and
           the value in an environment variable marked secret", which at least
           keeps it out of generated curl lines and out of model prompts. */
        (a.kind !== "none"
          ? '<p class="ap-note">' + ico("i-warn") +
            " Anything typed here is saved with the request in plain text. Prefer {{a_variable}} " +
            "and keep the value in an environment, marked secret — those are left out of generated " +
            "code and never sent to a model.</p>"
          : "");
    } else {
      pane.innerHTML =
        '<div class="ap-f"><label>Body type</label><select data-bodytype>' +
          ["none", "json", "text", "form"].map((k) =>
            '<option value="' + k + '"' + (cur.body.bodyType === k ? " selected" : "") + ">" + k + "</option>").join("") +
        "</select></div>" +
        (cur.body.bodyType === "none" ? "" : '<textarea class="ap-body" data-body placeholder="Request body">' + esc(cur.body.body) + "</textarea>");
    }
    drawCounts();
  }

  /** Little numbers on the tabs, so a header set three tabs away is visible. */
  function drawCounts() {
    const on = (l) => (l || []).filter((x) => x.on !== false && (x.k || x.kind)).length;
    root.querySelectorAll(".ap-tab").forEach((b) => {
      const t = b.dataset.tab;
      const n = t === "params" ? on(cur.body.params)
        : t === "headers" ? on(cur.body.headers)
        : t === "tests" ? on(cur.body.assertions) : 0;
      b.setAttribute("data-n", n > 0 ? String(n) : "");
    });
  }

  async function drawCode() {
    pane.innerHTML = '<p class="ap-empty">Generating…</p>';
    const reveal = !!prefs.reveal;
    try {
      const r = await host.invoke("codegen", { request: cur.body, envId, reveal });
      /* Rendered from the RESOLVED request, so this is the call that would
         actually go out — a curl line still full of {{base_url}} is a curl
         line that does not run, and running it elsewhere is the only reason
         to generate one. */
      pane.innerHTML =
        '<div class="ap-genhead">' +
          "<span>Generated from this request with the selected environment applied.</span>" +
          '<label class="ap-reveal"><input type="checkbox" data-reveal ' + (reveal ? "checked" : "") + ">Show secret values</label>" +
        "</div>" +
        (r.masked ? '<p class="ap-note">' + ico("i-shield") +
          " Values from variables marked secret are masked. Tick the box if you are pasting this somewhere private.</p>" : "") +
        codeBlock("curl", r.curl) +
        codeBlock("fetch", r.fetch);
    } catch (e) {
      pane.innerHTML = '<p class="ap-empty">' + esc(e.message) + "</p>";
    }
  }

  function codeBlock(label, text) {
    return '<div class="ap-gen"><div class="ap-genbar"><b>' + label + "</b>" +
      '<button class="ap-btn sm" data-copy>' + ico("i-copy") + "<span>Copy</span></button></div>" +
      "<pre>" + esc(text) + "</pre></div>";
  }

  pane.addEventListener("input", (e) => {
    const kv = e.target.closest(".ap-kv");
    if (kv && !kv.classList.contains("as")) {
      const list = tab === "params" ? cur.body.params : cur.body.headers;
      const r = list[Number(kv.dataset.i)];
      if (e.target.matches("[data-k]")) r.k = e.target.value;
      if (e.target.matches("[data-v]")) r.v = e.target.value;
      drawCounts();
      return;
    }
    if (kv) {
      const a = cur.body.assertions[Number(kv.dataset.i)];
      if (e.target.matches("[data-apath]")) a.path = e.target.value;
      if (e.target.matches("[data-avalue]")) a.value = e.target.value;
      return;
    }
    if (e.target.matches("[data-body]")) cur.body.body = e.target.value;
    if (e.target.matches("[data-token]")) cur.body.auth.token = e.target.value;
    if (e.target.matches("[data-user]")) cur.body.auth.user = e.target.value;
    if (e.target.matches("[data-pass]")) cur.body.auth.pass = e.target.value;
    if (e.target.matches("[data-hname]")) cur.body.auth.headerName = e.target.value;
  });

  pane.addEventListener("change", (e) => {
    const kv = e.target.closest(".ap-kv");
    if (kv && kv.classList.contains("as")) {
      const a = cur.body.assertions[Number(kv.dataset.i)];
      if (e.target.matches("[data-on]")) { a.on = e.target.checked; drawCounts(); return; }
      if (e.target.matches("[data-akind]")) { a.kind = e.target.value; drawPane(); return; }
      if (e.target.matches("[data-aop]")) { a.op = e.target.value; drawPane(); return; }
      return;
    }
    if (kv && e.target.matches("[data-on]")) {
      const list = tab === "params" ? cur.body.params : cur.body.headers;
      list[Number(kv.dataset.i)].on = e.target.checked;
      drawCounts();
      return;
    }
    if (e.target.matches("[data-authkind]")) { cur.body.auth.kind = e.target.value; drawPane(); }
    if (e.target.matches("[data-bodytype]")) { cur.body.bodyType = e.target.value; drawPane(); }
    if (e.target.matches("[data-reveal]")) {
      prefs.reveal = e.target.checked;
      writePrefs(prefs);
      drawCode();
    }
  });

  pane.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    if (add) {
      (add.dataset.add === "params" ? cur.body.params : cur.body.headers).push({ k: "", v: "", on: true });
      drawPane();
      return;
    }
    if (e.target.closest("[data-aadd]")) {
      cur.body.assertions.push({ on: true, kind: "status", op: "eq", path: "", value: "200" });
      drawPane();
      return;
    }
    const adel = e.target.closest("[data-adel]");
    if (adel) {
      cur.body.assertions.splice(Number(adel.closest(".ap-kv").dataset.i), 1);
      drawPane();
      return;
    }
    const del = e.target.closest("[data-del]");
    if (del) {
      const i = Number(del.closest(".ap-kv").dataset.i);
      (tab === "params" ? cur.body.params : cur.body.headers).splice(i, 1);
      drawPane();
      return;
    }
    const copy = e.target.closest("[data-copy]");
    if (copy) {
      const text = copy.closest(".ap-gen").querySelector("pre").textContent;
      navigator.clipboard.writeText(text).then(
        () => { if (window.toast) window.toast("Copied."); },
        () => { if (window.toast) window.toast("The clipboard refused."); },
      );
    }
  });

  $("[data-tabs]").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    tab = b.dataset.tab;
    root.querySelectorAll(".ap-tab").forEach((x) => x.classList.toggle("on", x === b));
    drawPane();
  });

  /* ---- what will actually be sent ----------------------------------------
     The resolved URL, under the URL bar, before anything leaves. Noticing that
     {{base_url}} is still pointing at staging costs one glance here and one
     support ticket if it is missing. */

  function schedulePreview() {
    clearTimeout(previewTimer);
    const raw = $("[data-url]").value;
    if (raw.indexOf("{{") < 0) { $("[data-resolved]").textContent = ""; return; }
    previewTimer = setTimeout(async () => {
      try {
        const r = await host.invoke("preview", { request: { ...cur.body, url: raw }, envId });
        const el = $("[data-resolved]");
        if (r.missing.length) {
          el.textContent = "undefined here: " + r.missing.map((m) => "{{" + m + "}}").join(", ");
          el.setAttribute("data-bad", "true");
        } else {
          el.textContent = "→ " + r.url;
          el.removeAttribute("data-bad");
        }
      } catch { /* a preview that fails is not worth a message; Send will say why */ }
    }, 400);
  }

  /* ---- send --------------------------------------------------------------
     The only path in this file that puts bytes on the network, reached only
     from a click or Enter in the URL bar. */

  async function send() {
    const btn = $("[data-send]");
    const resp = $("[data-resp]");
    syncFromBar();
    btn.disabled = true;
    resp.innerHTML = '<p class="ap-empty">Sending…</p>';
    try {
      const r = await host.invoke("send", { request: cur.body, envId });
      drawResponse(r);
    } catch (e) {
      /* A transport failure is an outcome, shown in the response area where the
         user is already looking — not a toast that disappears. */
      resp.innerHTML =
        '<div class="ap-status"><span class="ap-code bad">failed</span></div>' +
        '<pre class="ap-out">' + esc(e.message) + "</pre>";
    } finally {
      btn.disabled = false;
      /* Only the history list changed, and only if it is the one on screen.
         A full `refresh` here would re-read the whole catalogue on every send
         to redraw a sidebar that did not change. */
      if (sideTab === "hist") drawHistory().catch(() => {});
    }
  }

  function drawResponse(r) {
    const cls = r.status < 300 ? "ok" : r.status < 400 ? "warn" : "bad";
    const pretty = r.json != null ? JSON.stringify(r.json, null, 2) : r.body;
    const checks = r.checks || [];
    $("[data-resp]").innerHTML =
      '<div class="ap-status">' +
        '<span class="ap-code ' + cls + '">' + r.status + " " + esc(r.statusText) + "</span>" +
        "<span>" + r.ms + " ms</span><span>" + fmtBytes(r.bytes) + "</span>" +
        (r.truncated ? '<span class="warn">truncated</span>' : "") +
        (checks.length
          ? '<span class="ap-checks ' + (r.failed ? "bad" : "ok") + '">' +
            (checks.length - r.failed) + "/" + checks.length + " checks</span>"
          : "") +
        '<span class="ap-final">' + esc(r.url) + "</span>" +
      "</div>" +
      (checks.length
        ? '<div class="ap-checklist">' + checks.map((c) =>
            '<div class="ap-check' + (c.ok ? " ok" : " bad") + '">' +
              ico(c.ok ? "i-check" : "i-x") + "<span>" + esc(c.label) + "</span>" +
              (c.detail ? '<em>' + esc(c.detail) + "</em>" : "") +
            "</div>").join("") + "</div>"
        : "") +
      '<div class="ap-rtabs"><button class="on" data-rt="body">Body</button>' +
        '<button data-rt="headers">Headers (' + Object.keys(r.headers).length + ")</button></div>" +
      '<pre class="ap-out" data-out>' + esc(pretty || "(empty body)") + "</pre>";

    const out = $("[data-out]");
    $("[data-resp]").querySelector(".ap-rtabs").addEventListener("click", (e) => {
      const b = e.target.closest("[data-rt]");
      if (!b) return;
      $("[data-resp]").querySelectorAll(".ap-rtabs button").forEach((x) => x.classList.toggle("on", x === b));
      out.textContent = b.dataset.rt === "headers"
        ? Object.keys(r.headers).map((k) => k + ": " + r.headers[k]).join("\n")
        : (pretty || "(empty body)");
    });
  }

  /* ---- composing a request from a sentence -------------------------------
     The host builds the prompt (it knows the environment and the collections);
     MVDsh carries it to whichever model the user picked in the menu bar; the
     host parses the reply back into a validated draft.

     Nothing here calls send, and "Use this request" deliberately loads the
     draft as a NEW request rather than over the one that happens to be open —
     a composed guess must not be able to overwrite something you saved. */

  function drawCompose() {
    composePanel.innerHTML =
      '<div class="ap-crow">' +
        '<textarea class="ap-cbox" data-cbox rows="2" ' +
          'placeholder="Create a customer named Acme with a 30-day trial, on the staging API"></textarea>' +
        '<button class="ap-btn pri" data-cgo>' + ico("i-spark") + "<span>Compose</span></button>" +
        '<button class="ap-btn sm" data-cclose aria-label="Close">' + ico("i-x") + "</button>" +
      "</div>" +
      '<p class="ap-note" data-cshare></p>' +
      '<div class="ap-cout" data-cout></div>';
    drawShareNote();
  }

  /** Say what leaves this machine, before it leaves. */
  async function drawShareNote() {
    const el = composePanel.querySelector("[data-cshare]");
    if (!el) return;
    let names = [];
    let envName = null;
    if (envId) {
      try {
        const doc = await host.invoke("read", { id: envId });
        envName = doc.title;
        names = ((doc.body || {}).vars || []).filter((v) => v.k && v.on !== false);
      } catch { /* the note is a courtesy; composing itself reports real failures */ }
    }
    const secrets = names.filter((n) => n.secret).length;
    el.innerHTML = ico("i-globe") + " Your sentence goes to the model selected in the menu bar" +
      (envName ? ', with the variable names from "' + esc(envName) + '"' : "") +
      (names.length > secrets
        ? " and the values of the " + (names.length - secrets) + " not marked secret"
        : "") +
      (secrets ? ". The " + secrets + " marked secret stay here." : ".") +
      " Pick a model that runs on this machine if the sentence should not leave it.";
  }

  async function compose() {
    const box = composePanel.querySelector("[data-cbox]");
    const go = composePanel.querySelector("[data-cgo]");
    const out = composePanel.querySelector("[data-cout]");
    const text = box.value.trim();
    if (!text) { box.focus(); return; }
    if (!window.MVDsh) {
      out.innerHTML = '<p class="mv-err">The harness bridge is not loaded, so there is no model to ask.</p>';
      return;
    }
    go.disabled = true;
    out.innerHTML = "";
    const stream = document.createElement("div");
    stream.className = "ap-thinking";
    const think = document.createElement("div");
    think.className = "think";
    think.textContent = "composing…";
    stream.appendChild(think);
    out.appendChild(stream);

    let spec;
    try {
      spec = await host.invoke("compose", { prompt: text, envId });
    } catch (e) {
      go.disabled = false;
      out.innerHTML = '<p class="mv-err">' + esc(e.message) + "</p>";
      return;
    }

    /* A turn that never ends would leave the button disabled forever. Cleared
       on completion and in unmount. */
    clearTimeout(composeTimer);
    composeTimer = setTimeout(() => {
      go.disabled = false;
      out.insertAdjacentHTML("beforeend",
        '<p class="mv-err">The model has not answered in two minutes. It may be loading — try again.</p>');
    }, 120000);

    /* `minimal` rather than `standard`: this turn wants one JSON object, not a
       coding agent, and the smallest tool catalogue the harness ships is the
       one least likely to send a small local model wandering off to read files
       instead of answering. The parser downstream copes with a model that
       narrates anyway. */
    await MVDsh.send(winKey, spec.prompt, stream, async (reason) => {
      clearTimeout(composeTimer);
      go.disabled = false;
      if (reason && reason.kind === "error") return;      /* MVDsh already said so */
      /* Read the stream child, not the whole node. MVDsh puts its own error and
         "returned no text" messages in siblings, and feeding those to the
         parser produces a second, less useful complaint on top of the first. */
      const streamEl = stream.querySelector(".mv-stream");
      const raw = streamEl ? streamEl.textContent : "";
      if (!raw.trim()) return;
      try {
        const r = await host.invoke("adopt", { text: raw });
        drawReview(r);
      } catch (e) {
        out.insertAdjacentHTML("beforeend", '<p class="mv-err">' + esc(e.message) + "</p>");
      }
    }, () => { stream.scrollTop = stream.scrollHeight; }, { agentPreset: "minimal" });
  }

  /* The draft last shown for review, held here rather than in a data attribute
     because a request object round-tripped through HTML escaping is a request
     object that can come back subtly different from the one on screen — and
     the whole promise of this panel is that what you approved is what is
     loaded. */
  let lastDraft = null;

  function drawReview(r) {
    const out = composePanel.querySelector("[data-cout]");
    const d = r.draft;
    lastDraft = d;
    const rows = [];
    rows.push(row("Method", d.method));
    rows.push(row("URL", d.url || "(none)"));
    for (const h of d.headers) rows.push(row("Header", h.k + ": " + h.v));
    for (const p of d.params) rows.push(row("Query", p.k + "=" + p.v));
    if (d.bodyType !== "none") rows.push(row("Body (" + d.bodyType + ")", d.body));

    out.innerHTML =
      '<div class="ap-review">' +
        '<div class="ap-rvhead">' + ico("i-spark") + "<b>Composed request</b>" +
          (r.mutating ? '<span class="ap-warnpill">' + esc(d.method) + " changes data</span>" : "") +
        "</div>" +
        (r.note ? '<p class="ap-rvnote">' + esc(r.note) + "</p>" : "") +
        '<div class="ap-rvrows">' + rows.join("") + "</div>" +
        (r.placeholders.length
          ? '<p class="ap-note">' + ico("i-warn") + " Still symbolic: " +
            r.placeholders.map((p) => "<code>{{" + esc(p) + "}}</code>").join(", ") +
            ". Those resolve from the selected environment at send time, or Send will refuse and say which are missing.</p>"
          : "") +
        (r.notes || []).map((n) => '<p class="ap-note">' + ico("i-warn") + " " + esc(n) + "</p>").join("") +
        '<p class="ap-rvsafe">' + ico("i-shield") +
          " Nothing has been sent. This is a guess from a sentence — read the URL and the method, " +
          "load it, then press Send yourself.</p>" +
        '<div class="ap-rvacts">' +
          '<button class="ap-btn pri" data-use>' + ico("i-check") + "<span>Use this request</span></button>" +
          '<button class="ap-btn" data-discard>Discard</button>' +
        "</div>" +
      "</div>";

    function row(k, v) {
      return '<div class="ap-rvrow"><span class="k">' + esc(k) + '</span><span class="v">' + esc(v) + "</span></div>";
    }
  }

  composePanel.addEventListener("click", async (e) => {
    if (e.target.closest("[data-cgo]")) { compose(); return; }
    if (e.target.closest("[data-cclose]")) { toggleCompose(false); return; }
    if (e.target.closest("[data-discard]")) { composePanel.querySelector("[data-cout]").innerHTML = ""; return; }
    const use = e.target.closest("[data-use]");
    if (!use || !lastDraft) return;
    /* A NEW request, never an overwrite. `cur.id = null` is the whole of that
       guarantee, and it is one line worth being deliberate about: the composed
       draft replaced whatever was on screen, and if it inherited the id then
       pressing Save would quietly rewrite a request somebody trusted. */
    const kept = composePanel.querySelector("[data-cbox]").value.trim();
    cur = blank();
    cur.id = null;
    cur.title = kept.slice(0, 60);
    /* A copy, so editing the loaded request does not silently rewrite the card
       still on screen above it. The review is a record of what was approved. */
    cur.body = structuredClone(lastDraft);
    load();
    toggleCompose(false);
    $("[data-resp]").innerHTML =
      '<p class="ap-empty">Composed, not sent. Check the URL and method above, then press Send.</p>';
    $("[data-send]").focus();
  });

  function toggleCompose(open) {
    composeOpen = open === undefined ? !composeOpen : open;
    composePanel.hidden = !composeOpen;
    $("[data-compose]").classList.toggle("on", composeOpen);
    if (composeOpen) {
      if (!composePanel.innerHTML) drawCompose();
      const box = composePanel.querySelector("[data-cbox]");
      if (box) box.focus();
    }
  }

  /* ---- environments ------------------------------------------------------
     The editor is an overlay INSIDE the app root, not appended to
     document.body. Appending to the body is the trap that has already shipped
     once here: the OS stamps data-mv-app on the element it mounts, so an
     overlay parked on the body carries the attribute ITSELF and a descendant
     selector never matches it. Staying inside the window also keeps a modal
     inside the window it belongs to, which is what a windowed desktop means. */

  let envDraft = null;

  async function openEnvEditor(id) {
    let doc = null;
    if (id) {
      try { doc = await host.invoke("read", { id }); }
      catch (e) { if (window.toast) window.toast(e.message); return; }
    }
    envDraft = {
      id: doc ? doc.id : null,
      title: doc ? doc.title : "New environment",
      vars: doc && doc.body && doc.body.vars ? doc.body.vars.map((v) => ({ ...v })) : [{ k: "base_url", v: "", on: true, secret: false }],
    };
    drawEnvEditor();
  }

  function drawEnvEditor() {
    /* Queried by its own class, not by `.ap-overlay`: the naming sheet shares
       the overlay styling, and matching on the shared class would let one sheet
       redraw itself into the other's element. */
    let el = root.querySelector(".ap-envsheet");
    if (!el) {
      el = document.createElement("div");
      el.className = "ap-overlay ap-envsheet";
      root.appendChild(el);
      el.addEventListener("click", onEnvClick);
      el.addEventListener("input", onEnvInput);
      el.addEventListener("change", onEnvChange);
    }
    el.innerHTML =
      '<div class="ap-sheet" role="dialog" aria-modal="true" aria-label="Environment">' +
        '<div class="ap-sheethead">' +
          '<input class="ap-name" data-etitle value="' + esc(envDraft.title) + '" aria-label="Environment name">' +
          '<button class="ap-btn sm" data-eclose aria-label="Close">' + ico("i-x") + "</button>" +
        "</div>" +
        '<div class="ap-sheetbody">' +
          envDraft.vars.map((v, i) =>
            '<div class="ap-kv env" data-i="' + i + '">' +
              '<input type="checkbox" data-eon ' + (v.on === false ? "" : "checked") + ' aria-label="Enabled">' +
              '<input type="text" data-ek value="' + esc(v.k) + '" placeholder="base_url">' +
              '<input type="' + (v.secret ? "password" : "text") + '" data-ev value="' + esc(v.v) + '" placeholder="value">' +
              '<label class="ap-secret"><input type="checkbox" data-esecret ' + (v.secret ? "checked" : "") + ">secret</label>" +
              '<button class="ap-btn sm" data-edel aria-label="Remove">' + ico("i-x") + "</button>" +
            "</div>").join("") +
          '<button class="ap-add" data-eadd>' + ico("i-plus") + " Add variable</button>" +
          '<p class="ap-note">' + ico("i-warn") +
            " Values are stored in the workspace database as written, not encrypted. " +
            "Marking one secret keeps it out of generated code and out of anything sent to a model — " +
            "it does not encrypt it.</p>" +
        "</div>" +
        '<div class="ap-sheetacts">' +
          (envDraft.id ? '<button class="ap-btn danger" data-edelete>Delete</button>' : "") +
          '<span class="ap-sp"></span>' +
          '<button class="ap-btn" data-ecancel>Cancel</button>' +
          '<button class="ap-btn pri" data-esave>' + ico("i-check") + "<span>Save</span></button>" +
        "</div>" +
      "</div>";
  }

  function closeEnvEditor() {
    const el = root.querySelector(".ap-envsheet");
    if (el) el.remove();
    envDraft = null;
  }

  function onEnvInput(e) {
    if (!envDraft) return;
    if (e.target.matches("[data-etitle]")) { envDraft.title = e.target.value; return; }
    const kv = e.target.closest(".ap-kv");
    if (!kv) return;
    const v = envDraft.vars[Number(kv.dataset.i)];
    if (e.target.matches("[data-ek]")) v.k = e.target.value;
    if (e.target.matches("[data-ev]")) v.v = e.target.value;
  }

  function onEnvChange(e) {
    if (!envDraft) return;
    const kv = e.target.closest(".ap-kv");
    if (!kv) return;
    const v = envDraft.vars[Number(kv.dataset.i)];
    if (e.target.matches("[data-eon]")) v.on = e.target.checked;
    if (e.target.matches("[data-esecret]")) { v.secret = e.target.checked; drawEnvEditor(); }
  }

  async function onEnvClick(e) {
    if (e.target.classList.contains("ap-overlay")) { closeEnvEditor(); return; }
    if (e.target.closest("[data-eclose]") || e.target.closest("[data-ecancel]")) { closeEnvEditor(); return; }
    if (e.target.closest("[data-eadd]")) {
      envDraft.vars.push({ k: "", v: "", on: true, secret: false });
      drawEnvEditor();
      return;
    }
    const del = e.target.closest("[data-edel]");
    if (del) {
      envDraft.vars.splice(Number(del.closest(".ap-kv").dataset.i), 1);
      drawEnvEditor();
      return;
    }
    if (e.target.closest("[data-edelete]")) {
      const ok = await host.confirm({
        title: 'Delete "' + envDraft.title + '"?',
        detail: "Requests that use its variables will refuse to send until another environment defines them.",
        danger: true, confirm: "Delete",
      });
      if (!ok) return;
      await host.invoke("remove", { id: envDraft.id });
      if (envId === envDraft.id) { envId = null; prefs.envId = null; writePrefs(prefs); }
      closeEnvEditor();
      refresh();
      return;
    }
    if (e.target.closest("[data-esave]")) {
      try {
        const r = await host.invoke("env", {
          id: envDraft.id, title: envDraft.title,
          vars: envDraft.vars.filter((v) => v.k.trim()),
        });
        envId = r.id;
        prefs.envId = envId;
        writePrefs(prefs);
        closeEnvEditor();
        refresh();
        if (window.toast) window.toast("Environment saved.");
      } catch (err) {
        if (window.toast) window.toast(err.message);
      }
    }
  }

  /**
   * Ask for one short string, inside the window.
   *
   * Not `window.prompt`. This desktop already rejected the browser's own
   * dialogs once — the OS confirm sheet exists because `window.confirm` draws
   * Chrome's chrome, in Chrome's typeface, with the origin as a header, and
   * blocks the whole page. A naming box is the same decision, and answering it
   * in a second visual language would be worse than the friction it saves.
   */
  function askName(title, initial) {
    return new Promise((resolve) => {
      const prev = document.activeElement;
      const el = document.createElement("div");
      el.className = "ap-overlay ap-ask";
      el.innerHTML =
        '<div class="ap-sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
          '<div class="ap-sheethead"><b class="ap-asktitle">' + esc(title) + "</b></div>" +
          '<div class="ap-sheetbody">' +
            '<input class="ap-askbox" data-askbox value="' + esc(initial || "") + '" aria-label="' + esc(title) + '">' +
          "</div>" +
          '<div class="ap-sheetacts"><span class="ap-sp"></span>' +
            '<button class="ap-btn" data-askcancel>Cancel</button>' +
            '<button class="ap-btn pri" data-askok>OK</button>' +
          "</div>" +
        "</div>";
      root.appendChild(el);
      const box = el.querySelector("[data-askbox]");
      box.focus();
      box.select();

      const done = (v) => {
        document.removeEventListener("keydown", onKey, true);
        el.remove();
        if (prev && prev.focus) prev.focus();
        resolve(v);
      };
      function onKey(e) {
        if (e.key === "Escape") { e.preventDefault(); done(null); }
        if (e.key === "Enter" && document.activeElement === box) {
          e.preventDefault();
          done(box.value.trim() || null);
        }
      }
      document.addEventListener("keydown", onKey, true);
      el.addEventListener("click", (e) => {
        if (e.target === el || e.target.closest("[data-askcancel]")) done(null);
        if (e.target.closest("[data-askok]")) done(box.value.trim() || null);
      });
    });
  }

  /* ---- the sidebar ------------------------------------------------------- */

  async function refresh() {
    catalogue = await host.invoke("list");
    const foot = $("[data-store]");
    /* The stray count only ever appears once, on the first sign-in after a
       database is configured, and then never again. Worth the two lines: the
       alternative is a person concluding their saved requests were lost. */
    foot.innerHTML = ico("i-db") + " <span>" + esc(catalogue.note) +
      (catalogue.strays
        ? "<br>" + catalogue.strays + " request" + (catalogue.strays === 1 ? "" : "s") +
          " saved on this machine before that. " +
          '<button class="ap-link" data-import>Move ' + (catalogue.strays === 1 ? "it" : "them") + " in</button>"
        : "") + "</span>";
    foot.setAttribute("data-kind", catalogue.store);

    /* An environment id remembered from a previous session may name one that
       has since been deleted, in this workspace or in another. Drop it rather
       than sending requests against a selection that no longer exists. */
    if (envId && !catalogue.envs.some((e) => e.id === envId)) envId = null;

    const envSel = $("[data-env]");
    envSel.innerHTML = '<option value="">No environment</option>' +
      catalogue.envs.map((e) =>
        '<option value="' + esc(e.id) + '"' + (e.id === envId ? " selected" : "") + ">" +
        esc(e.title) + " (" + e.count + ")</option>").join("");

    const folderSel = $("[data-folder]");
    folderSel.innerHTML = '<option value="">No collection</option>' +
      catalogue.folders.map((f) =>
        '<option value="' + esc(f.id) + '"' + (f.id === cur.folder ? " selected" : "") + ">" +
        esc(f.title) + "</option>").join("");

    drawSide();
  }

  function drawSide() {
    if (sideTab === "hist") { drawHistory(); return; }
    const list = $("[data-list]");
    const { folders, requests } = catalogue;
    if (!folders.length && !requests.length) {
      list.innerHTML = '<p class="ap-empty">Nothing saved yet.<br>Write a request and press Save, ' +
        "or press Compose and describe one.</p>";
      return;
    }
    const inFolder = (id) => requests.filter((r) => r.folder === id);
    const loose = requests.filter((r) => !r.folder || !folders.some((f) => f.id === r.folder));

    list.innerHTML =
      folders.map((f) => {
        const kids = inFolder(f.id);
        const shut = collapsed.has(f.id);
        return '<div class="ap-grp" data-folder-id="' + esc(f.id) + '">' +
            ico(shut ? "i-chev-r" : "i-chev-d") +
            "<span>" + esc(f.title) + "</span><em>" + kids.length + "</em>" +
            '<button class="ap-btn sm" data-rmfolder="' + esc(f.id) + '" aria-label="Delete collection">' + ico("i-x") + "</button>" +
          "</div>" +
          (shut ? "" : kids.map(itemRow).join(""));
      }).join("") +
      (loose.length && folders.length ? '<div class="ap-grp plain"><span>Loose</span></div>' : "") +
      loose.map(itemRow).join("");
  }

  function itemRow(r) {
    return '<div class="ap-item" data-id="' + esc(r.id) + '" title="' + esc(r.url) + '">' +
      '<span class="m ' + String(r.method).toLowerCase() + '">' + esc(r.method) + "</span>" +
      '<span class="u">' + esc(r.title || r.url) + "</span>" +
      '<button class="ap-btn sm" data-rm="' + esc(r.id) + '" aria-label="Delete">' + ico("i-x") + "</button>" +
    "</div>";
  }

  async function drawHistory() {
    const list = $("[data-list]");
    list.innerHTML = '<p class="ap-empty">Reading…</p>';
    try {
      const { entries } = await host.invoke("history");
      if (!entries.length) {
        list.innerHTML = '<p class="ap-empty">No requests sent yet.</p>';
        return;
      }
      list.innerHTML = entries.map((h) =>
        '<div class="ap-hist" data-hid="' + esc(h.id) + '">' +
          '<span class="m ' + String(h.method).toLowerCase() + '">' + esc(h.method) + "</span>" +
          '<span class="u">' + esc(String(h.url).replace(/^https?:\/\//, "")) + "</span>" +
          '<span class="s ' + (h.error ? "bad" : h.ok ? "ok" : "warn") + '">' +
            (h.error ? "failed" : h.status) + "</span>" +
          '<span class="t">' + esc(fmtAgo(h.at)) + (h.ms != null ? " · " + h.ms + "ms" : "") +
            (h.checks ? " · " + (h.checks - h.failed) + "/" + h.checks : "") + "</span>" +
        "</div>").join("");
    } catch (e) {
      list.innerHTML = '<p class="ap-empty">' + esc(e.message) + "</p>";
    }
  }

  $("[data-list]").addEventListener("click", async (e) => {
    const rm = e.target.closest("[data-rm]");
    if (rm) {
      e.stopPropagation();
      const ok = await host.confirm({ title: "Delete this request?", danger: true, confirm: "Delete" });
      if (!ok) return;
      await host.invoke("remove", { id: rm.dataset.rm });
      if (cur.id === rm.dataset.rm) { cur = blank(); load(); }
      refresh();
      return;
    }
    const rmf = e.target.closest("[data-rmfolder]");
    if (rmf) {
      e.stopPropagation();
      const ok = await host.confirm({
        title: "Delete this collection?",
        detail: "The requests inside it are kept — they move to Loose.",
        danger: true, confirm: "Delete",
      });
      if (!ok) return;
      await host.invoke("remove", { id: rmf.dataset.rmfolder });
      refresh();
      return;
    }
    const grp = e.target.closest("[data-folder-id]");
    if (grp) {
      const id = grp.dataset.folderId;
      if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id);
      prefs.collapsed = [...collapsed];
      writePrefs(prefs);
      drawSide();
      return;
    }
    const hist = e.target.closest("[data-hid]");
    if (hist) {
      const d = await host.invoke("read", { id: hist.dataset.hid });
      /* Replaying loads the request as a NEW one — the same reasoning as a
         composed draft. A history entry is a record of what happened, and
         Save should not be able to write it back over its own origin. */
      cur = blank();
      cur.title = d.title;
      cur.body = { ...cur.body, ...(d.body.request || {}) };
      load();
      if (d.body.response) {
        const checks = d.body.checks || [];
        drawResponse({
          ...d.body.response,
          /* The stored response has no final URL of its own — it was never a
             fetch result. The masked one from the entry's meta is the same
             fact and is what the row above showed. */
          url: (d.meta || {}).url || "",
          json: safeJson(d.body.response.body),
          checks, failed: checks.filter((c) => !c.ok).length,
        });
        $("[data-resp]").insertAdjacentHTML("afterbegin",
          '<p class="ap-replay">' + ico("i-clock") + " A stored response from " + esc(fmtAgo((d.meta || {}).at)) +
          ", not a fresh one. Press Send to make the call again.</p>");
      } else if (d.body.error) {
        $("[data-resp]").innerHTML =
          '<div class="ap-status"><span class="ap-code bad">failed</span></div>' +
          '<pre class="ap-out">' + esc(d.body.error) + "</pre>";
      }
      return;
    }
    const item = e.target.closest("[data-id]");
    if (!item) return;
    const d = await host.invoke("read", { id: item.dataset.id });
    cur = { id: d.id, title: d.title, folder: (d.meta || {}).folder || null, body: { ...blank().body, ...(d.body || {}) } };
    prefs.openId = d.id;
    writePrefs(prefs);
    load();
    host.observe({ verb: "open", target: d.id, summary: 'opened "' + d.title + '"' });
  });

  function safeJson(t) {
    try { return JSON.parse(t); } catch { return null; }
  }

  /* Single click collapses, double click renames. Renaming is rare enough not
     to deserve a control of its own in a 232px column, and common enough that
     "delete it and make another one" is the wrong answer.

     No compensating toggle here, which took a moment to get right: a double
     click fires click, click, dblclick — so the collapse handler has already
     run twice and put the collection back where it started. "Undoing" it once
     more, which is the obvious thing to write, is what would leave a renamed
     collection folded shut. */
  $("[data-list]").addEventListener("dblclick", async (e) => {
    const grp = e.target.closest("[data-folder-id]");
    if (!grp) return;
    const id = grp.dataset.folderId;
    const was = catalogue.folders.filter((f) => f.id === id)[0];
    const name = await askName("Rename collection", was ? was.title : "");
    if (!name) return;
    try {
      await host.invoke("folder", { id, title: name });
      refresh();
    } catch (err) { if (window.toast) window.toast(err.message); }
  });

  root.querySelector(".ap-sidetabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-side]");
    if (!b) return;
    sideTab = b.dataset.side;
    root.querySelectorAll(".ap-stab").forEach((x) => x.classList.toggle("on", x === b));
    root.querySelector(".ap-sideacts").hidden = sideTab === "hist";
    drawSide();
  });

  /* ---- the bar ----------------------------------------------------------- */

  function syncFromBar() {
    cur.body.method = $("[data-method]").value;
    cur.body.url = $("[data-url]").value;
    cur.title = $("[data-name]").value;
    cur.folder = $("[data-folder]").value || null;
  }

  function load() {
    $("[data-method]").value = cur.body.method;
    $("[data-url]").value = cur.body.url;
    $("[data-name]").value = cur.title;
    const fs = $("[data-folder]");
    if (fs) fs.value = cur.folder || "";
    $("[data-resolved]").textContent = "";
    drawPane();
    schedulePreview();
  }

  $("[data-save]").addEventListener("click", async () => {
    syncFromBar();
    if (!cur.body.url.trim()) { if (window.toast) window.toast("Give it a URL first."); return; }
    if (!cur.title.trim()) cur.title = cur.body.url.replace(/^https?:\/\//, "").slice(0, 60);
    try {
      const r = await host.invoke("save", {
        id: cur.id, title: cur.title, folder: cur.folder, request: cur.body,
      });
      cur.id = r.id;
      prefs.openId = r.id;
      writePrefs(prefs);
      await refresh();
      load();
      if (window.toast) window.toast(r.created ? "Saved." : "Updated.");
    } catch (e) {
      if (window.toast) window.toast(e.message);
    }
  });

  $("[data-new]").addEventListener("click", () => {
    cur = blank();
    load();
    $("[data-resp]").innerHTML = '<p class="ap-empty">No response yet. Press Send.</p>';
    $("[data-url]").focus();
  });

  $("[data-newfolder]").addEventListener("click", async () => {
    const name = await askName("New collection", "");
    if (!name) return;
    try {
      await host.invoke("folder", { title: name });
      refresh();
    } catch (e) { if (window.toast) window.toast(e.message); }
  });

  $("[data-store]").addEventListener("click", async (e) => {
    if (!e.target.closest("[data-import]")) return;
    const ok = await host.confirm({
      title: "Move them into your workspace?",
      detail: "They are copied into the database first and removed from this machine only once each copy exists.",
      rows: [{ k: "Requests", v: String(catalogue.strays) }],
      confirm: "Move",
    });
    if (!ok) return;
    try {
      const r = await host.invoke("import", {});
      await refresh();
      if (window.toast) window.toast("Moved " + r.imported + " request" + (r.imported === 1 ? "" : "s") + " in.");
    } catch (err) {
      if (window.toast) window.toast(err.message);
    }
  });

  $("[data-envedit]").addEventListener("click", () => openEnvEditor(envId));
  $("[data-env]").addEventListener("change", (e) => {
    envId = e.target.value || null;
    prefs.envId = envId;
    writePrefs(prefs);
    if (tab === "code") drawCode();
    /* The compose panel's disclosure names the environment by title and counts
       its secrets. Left alone it would go on describing the environment that
       was selected when the panel opened, which is the one sentence on this
       screen that must not be out of date. */
    if (composeOpen) drawShareNote();
    schedulePreview();
  });
  $("[data-folder]").addEventListener("change", () => { cur.folder = $("[data-folder]").value || null; });
  $("[data-name]").addEventListener("input", () => { cur.title = $("[data-name]").value; });
  $("[data-compose]").addEventListener("click", () => toggleCompose());
  $("[data-send]").addEventListener("click", send);
  $("[data-method]").addEventListener("change", () => { cur.body.method = $("[data-method]").value; });
  $("[data-url]").addEventListener("input", () => { cur.body.url = $("[data-url]").value; schedulePreview(); });
  $("[data-url]").addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });

  load();
  refresh().then(async () => {
    /* Re-open whatever was open on this machine, if it still exists in this
       workspace. It may not: the same browser can be signed into a different
       workspace than it was yesterday. */
    if (!prefs.openId) return;
    try {
      const d = await host.invoke("read", { id: prefs.openId });
      if (d.kind !== "request") return;
      cur = { id: d.id, title: d.title, folder: (d.meta || {}).folder || null, body: { ...blank().body, ...(d.body || {}) } };
      load();
    } catch { /* deleted, or belongs to a workspace this session is not in */ }
  }).catch((e) => {
    $("[data-list]").innerHTML = '<p class="ap-empty">' + esc(e.message) + "</p>";
  });

  /* Returned to the OS and called when the window closes. There are no
     intervals here — nothing on this screen polls, because nothing but this
     window writes to it — but the compose watchdog is a real timer and a
     window closed mid-turn would otherwise fire it into a detached node.

     The session is cancelled too. Closing the window while a model is still
     composing should stop the model, not leave a turn running against a
     screen nobody is looking at. */
  return function unmount() {
    clearTimeout(composeTimer);
    clearTimeout(previewTimer);
    if (window.MVDsh) MVDsh.cancel(winKey).catch(() => {});
  };
}

const STYLE = `
[data-mv-app="api"]{height:100%;display:flex;font-size:13px;overflow:hidden;position:relative}

[data-mv-app="api"] .ap-side{width:232px;flex:none;border-right:1px solid var(--glass-line,rgba(255,255,255,.11));
  background:rgba(0,0,0,.14);display:flex;flex-direction:column;overflow:hidden}
:root[data-theme="light"] [data-mv-app="api"] .ap-side{background:rgba(0,0,0,.04)}
[data-mv-app="api"] .ap-sidetabs{flex:none;display:flex;gap:2px;padding:7px 8px 0;
  border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="api"] .ap-stab{flex:1;height:26px;border:0;background:transparent;color:var(--tx-4,#75757d);
  font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;border-bottom:2px solid transparent}
[data-mv-app="api"] .ap-stab.on{color:var(--tx,#EAEDF2);border-bottom-color:var(--accent,#3b82f6)}
[data-mv-app="api"] .ap-sideacts{flex:none;display:flex;gap:5px;padding:7px 8px}
/* Any scoped rule that sets display outranks the UA sheet's [hidden]{display:none},
   so an element given both keeps showing. Restated here for the two elements
   this file toggles. */
[data-mv-app="api"] .ap-sideacts[hidden],[data-mv-app="api"] .ap-compose[hidden]{display:none}
[data-mv-app="api"] .ap-list{flex:1;overflow-y:auto;padding:2px 6px 6px}
[data-mv-app="api"] .ap-grp{display:flex;align-items:center;gap:5px;font-size:10px;font-weight:700;
  letter-spacing:.06em;text-transform:uppercase;color:var(--tx-4,#75757d);padding:9px 5px 4px;cursor:pointer}
[data-mv-app="api"] .ap-grp.plain{cursor:default}
[data-mv-app="api"] .ap-grp span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="api"] .ap-grp em{font-style:normal;opacity:.7}
[data-mv-app="api"] .ap-grp .ico{width:10px;height:10px;flex:none}
[data-mv-app="api"] .ap-grp .ap-btn{opacity:0}
[data-mv-app="api"] .ap-grp:hover .ap-btn{opacity:1}
[data-mv-app="api"] .ap-item{display:flex;align-items:center;gap:7px;padding:6px 7px;border-radius:7px;cursor:pointer}
[data-mv-app="api"] .ap-item:hover{background:var(--glass-2,rgba(255,255,255,.06))}
[data-mv-app="api"] .ap-item .u{flex:1;min-width:0;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
[data-mv-app="api"] .ap-item .ap-btn{opacity:0}
[data-mv-app="api"] .ap-item:hover .ap-btn{opacity:1}
[data-mv-app="api"] .m{flex:none;font-family:var(--mono,ui-monospace,monospace);font-size:9px;font-weight:700;
  padding:1px 4px;border-radius:4px;background:var(--glass-3,rgba(255,255,255,.09));color:var(--tx-3,#9aa1ad)}
[data-mv-app="api"] .m.get{color:var(--private,#3FCF95)}
[data-mv-app="api"] .m.post{color:var(--public,#E0A33C)}
[data-mv-app="api"] .m.put,[data-mv-app="api"] .m.patch{color:var(--cyan,#4C86FF)}
[data-mv-app="api"] .m.delete{color:var(--fail,#FF5A52)}
[data-mv-app="api"] .ap-hist{display:grid;grid-template-columns:auto 1fr auto;gap:4px 7px;align-items:center;
  padding:6px 7px;border-radius:7px;cursor:pointer}
[data-mv-app="api"] .ap-hist:hover{background:var(--glass-2,rgba(255,255,255,.06))}
[data-mv-app="api"] .ap-hist .u{min-width:0;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  color:var(--tx-2,#c6cad2)}
[data-mv-app="api"] .ap-hist .s{font-family:var(--mono,ui-monospace,monospace);font-size:10px;font-weight:700}
[data-mv-app="api"] .ap-hist .s.ok{color:var(--private,#3FCF95)}
[data-mv-app="api"] .ap-hist .s.warn{color:var(--public,#E0A33C)}
[data-mv-app="api"] .ap-hist .s.bad{color:var(--fail,#FF5A52)}
[data-mv-app="api"] .ap-hist .t{grid-column:2 / span 2;font-size:10px;color:var(--tx-4,#75757d)}
[data-mv-app="api"] .ap-store{flex:none;margin:0;padding:8px 10px;font-size:10px;line-height:1.5;
  color:var(--tx-4,#75757d);border-top:1px solid var(--glass-line,rgba(255,255,255,.11));
  display:flex;gap:6px;align-items:flex-start}
[data-mv-app="api"] .ap-store .ico{width:11px;height:11px;flex:none;margin-top:2px}
[data-mv-app="api"] .ap-store[data-kind="postgres"] .ico{color:var(--private,#3FCF95)}
[data-mv-app="api"] .ap-store[data-kind="local"] .ico{color:var(--public,#E0A33C)}
[data-mv-app="api"] .ap-store[data-kind="memory"] .ico{color:var(--fail,#FF5A52)}
[data-mv-app="api"] .ap-link{border:0;background:transparent;padding:0;font:inherit;font-size:10px;
  color:var(--cyan,#4C86FF);cursor:pointer;text-decoration:underline}

[data-mv-app="api"] .ap-main{flex:1;min-width:0;display:flex;flex-direction:column;overflow:hidden}
[data-mv-app="api"] .ap-bar{flex:none;display:flex;gap:7px;padding:9px 11px 7px}
[data-mv-app="api"] .ap-method{flex:none;height:31px;padding:0 7px;border-radius:8px;
  background:var(--glass-3,rgba(255,255,255,.09));border:1px solid var(--glass-line-2,rgba(255,255,255,.17));
  color:var(--tx,#EAEDF2);font:inherit;font-size:11.5px;font-weight:640;font-family:var(--mono,ui-monospace,monospace)}
[data-mv-app="api"] .ap-url{flex:1;min-width:0;height:31px;padding:0 11px;border-radius:8px;
  background:var(--glass-3,rgba(255,255,255,.09));border:1px solid var(--glass-line-2,rgba(255,255,255,.17));
  color:var(--tx,#EAEDF2);font:inherit;font-size:12px;font-family:var(--mono,ui-monospace,monospace);outline:none}
[data-mv-app="api"] .ap-url:focus{border-color:var(--cyan,#4C86FF)}
[data-mv-app="api"] .ap-btn{flex:none;height:31px;padding:0 10px;border-radius:8px;display:inline-flex;
  align-items:center;gap:6px;font:inherit;font-size:12px;font-weight:600;cursor:pointer;
  background:var(--glass-3,rgba(255,255,255,.09));border:1px solid var(--glass-line-2,rgba(255,255,255,.17));
  color:var(--tx-2,#c6cad2)}
[data-mv-app="api"] .ap-btn:hover{background:var(--glass-2,rgba(255,255,255,.06));color:var(--tx,#EAEDF2)}
[data-mv-app="api"] .ap-btn.pri{background:var(--accent,#3b82f6);border-color:transparent;color:#fff}
[data-mv-app="api"] .ap-btn.on{border-color:var(--accent,#3b82f6);color:var(--tx,#EAEDF2)}
[data-mv-app="api"] .ap-btn.danger{color:var(--fail,#FF5A52);border-color:currentColor}
[data-mv-app="api"] .ap-btn.sm{height:24px;padding:0 7px;font-size:11px}
[data-mv-app="api"] .ap-btn .ico{width:13px;height:13px}
[data-mv-app="api"] .ap-btn[disabled]{opacity:.5;cursor:default}
[data-mv-app="api"] .ap-btn:focus-visible{outline:2px solid var(--signal,#8B7CFF);outline-offset:2px}
[data-mv-app="api"] .ap-sp{flex:1}

[data-mv-app="api"] .ap-meta{flex:none;display:flex;align-items:center;gap:7px;padding:0 11px 8px;
  border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="api"] .ap-ml{font-size:10.5px;color:var(--tx-4,#75757d)}
[data-mv-app="api"] .ap-name{width:180px;flex:none;height:26px;padding:0 8px;border-radius:7px;
  background:transparent;border:1px solid transparent;color:var(--tx,#EAEDF2);font:inherit;
  font-size:12px;font-weight:600;outline:none}
[data-mv-app="api"] .ap-name:hover{border-color:var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="api"] .ap-name:focus{border-color:var(--cyan,#4C86FF);background:var(--glass-3,rgba(255,255,255,.09))}
[data-mv-app="api"] .ap-sel{height:26px;max-width:150px;padding:0 6px;border-radius:7px;
  background:var(--glass-3,rgba(255,255,255,.09));border:1px solid var(--glass-line-2,rgba(255,255,255,.17));
  color:var(--tx-2,#c6cad2);font:inherit;font-size:11px;outline:none}
[data-mv-app="api"] .ap-resolved{flex:1;min-width:0;text-align:right;font-family:var(--mono,ui-monospace,monospace);
  font-size:10.5px;color:var(--tx-4,#75757d);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
[data-mv-app="api"] .ap-resolved[data-bad]{color:var(--public,#E0A33C)}

[data-mv-app="api"] .ap-compose{flex:none;max-height:46%;overflow-y:auto;padding:10px 11px;
  border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11));
  background:var(--glass-1,rgba(255,255,255,.03))}
[data-mv-app="api"] .ap-crow{display:flex;gap:7px;align-items:flex-start}
[data-mv-app="api"] .ap-cbox{flex:1;min-width:0;resize:vertical;padding:8px 10px;border-radius:8px;
  background:var(--glass-3,rgba(255,255,255,.09));border:1px solid var(--glass-line-2,rgba(255,255,255,.17));
  color:var(--tx,#EAEDF2);font:inherit;font-size:12.5px;line-height:1.5;outline:none}
[data-mv-app="api"] .ap-cbox:focus{border-color:var(--cyan,#4C86FF)}
[data-mv-app="api"] .ap-cout{margin-top:9px}
[data-mv-app="api"] .ap-thinking{font-family:var(--mono,ui-monospace,monospace);font-size:11px;line-height:1.55;
  color:var(--tx-4,#75757d);max-height:130px;overflow-y:auto;white-space:pre-wrap;word-break:break-word}
[data-mv-app="api"] .ap-thinking .think{color:var(--tx-4,#75757d);font-style:italic}
[data-mv-app="api"] .mv-err{margin:6px 0 0;padding:7px 9px;border-radius:7px;font-size:11.5px;line-height:1.5;
  color:var(--fail,#FF5A52);background:rgba(255,90,82,.1)}

[data-mv-app="api"] .ap-review{margin-top:10px;border-radius:11px;padding:12px 13px;
  border:1px solid var(--accent,#3b82f6);background:var(--glass-2,rgba(255,255,255,.06))}
[data-mv-app="api"] .ap-rvhead{display:flex;align-items:center;gap:7px;margin-bottom:8px}
[data-mv-app="api"] .ap-rvhead .ico{width:14px;height:14px;color:var(--accent,#3b82f6)}
[data-mv-app="api"] .ap-rvhead b{font-size:12.5px}
[data-mv-app="api"] .ap-warnpill{margin-left:auto;font-size:10px;font-weight:700;letter-spacing:.03em;
  padding:2px 8px;border-radius:999px;color:var(--fail,#FF5A52);border:1px solid currentColor}
[data-mv-app="api"] .ap-rvnote{margin:0 0 9px;font-size:12px;line-height:1.5;color:var(--tx-3,#9aa1ad)}
[data-mv-app="api"] .ap-rvrows{border-top:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="api"] .ap-rvrow{display:flex;gap:11px;padding:5px 0;
  border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="api"] .ap-rvrow .k{flex:none;width:96px;font-size:10.5px;color:var(--tx-4,#75757d);padding-top:2px}
[data-mv-app="api"] .ap-rvrow .v{flex:1;min-width:0;font-family:var(--mono,ui-monospace,monospace);font-size:11.5px;
  color:var(--tx-2,#c6cad2);word-break:break-word;white-space:pre-wrap;max-height:150px;overflow-y:auto}
[data-mv-app="api"] .ap-rvsafe{display:flex;gap:6px;align-items:flex-start;margin:10px 0 0;font-size:11px;
  line-height:1.5;color:var(--tx-3,#9aa1ad)}
[data-mv-app="api"] .ap-rvsafe .ico{width:12px;height:12px;flex:none;margin-top:1px;color:var(--private,#3FCF95)}
[data-mv-app="api"] .ap-rvacts{display:flex;gap:8px;margin-top:11px}
[data-mv-app="api"] .ap-review code{font-family:var(--mono,ui-monospace,monospace);font-size:11px}

[data-mv-app="api"] .ap-tabs{flex:none;display:flex;gap:2px;align-items:center;padding:7px 11px 0;
  border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="api"] .ap-tab{height:27px;padding:0 11px;border:0;background:transparent;color:var(--tx-3,#9aa1ad);
  font:inherit;font-size:11.5px;font-weight:600;cursor:pointer;border-bottom:2px solid transparent}
[data-mv-app="api"] .ap-tab.on{color:var(--tx,#EAEDF2);border-bottom-color:var(--accent,#3b82f6)}
[data-mv-app="api"] .ap-tab[data-n]:not([data-n=""])::after{content:attr(data-n);margin-left:5px;font-size:9.5px;
  padding:0 4px;border-radius:999px;background:var(--glass-3,rgba(255,255,255,.09));color:var(--tx-4,#75757d)}
[data-mv-app="api"] .ap-pane{flex:none;max-height:216px;overflow-y:auto;padding:10px 11px}
[data-mv-app="api"] .ap-kv{display:flex;gap:6px;align-items:center;margin-bottom:5px}
[data-mv-app="api"] .ap-kv input[type=checkbox]{width:14px;height:14px;flex:none;margin:0;accent-color:var(--accent,#3b82f6)}
[data-mv-app="api"] .ap-kv input[type=text],[data-mv-app="api"] .ap-kv input[type=password]{flex:1;min-width:0;height:26px;
  padding:0 8px;border-radius:6px;background:var(--glass-3,rgba(255,255,255,.09));
  border:1px solid var(--glass-line-2,rgba(255,255,255,.17));color:var(--tx,#EAEDF2);font:inherit;font-size:11.5px;
  font-family:var(--mono,ui-monospace,monospace);outline:none}
[data-mv-app="api"] .ap-kv select{flex:none;height:26px;padding:0 5px;border-radius:6px;
  background:var(--glass-3,rgba(255,255,255,.09));border:1px solid var(--glass-line-2,rgba(255,255,255,.17));
  color:var(--tx-2,#c6cad2);font:inherit;font-size:11px;outline:none}
[data-mv-app="api"] .ap-secret{display:flex;align-items:center;gap:4px;flex:none;font-size:10.5px;
  color:var(--tx-4,#75757d);cursor:pointer}
[data-mv-app="api"] .ap-add{display:inline-flex;align-items:center;gap:5px;margin-top:4px;padding:4px 8px;
  border-radius:6px;border:1px dashed var(--glass-line-2,rgba(255,255,255,.17));background:transparent;
  color:var(--tx-4,#75757d);font:inherit;font-size:11px;cursor:pointer}
[data-mv-app="api"] .ap-add:hover{color:var(--tx-2,#c6cad2)}
[data-mv-app="api"] .ap-add .ico{width:11px;height:11px}
[data-mv-app="api"] .ap-f{display:flex;flex-direction:column;gap:4px;margin-bottom:9px;max-width:340px}
[data-mv-app="api"] .ap-f label{font-size:10.5px;font-weight:600;color:var(--tx-3,#9aa1ad)}
[data-mv-app="api"] .ap-f input,[data-mv-app="api"] .ap-f select{height:28px;padding:0 8px;border-radius:7px;
  background:var(--glass-3,rgba(255,255,255,.09));border:1px solid var(--glass-line-2,rgba(255,255,255,.17));
  color:var(--tx,#EAEDF2);font:inherit;font-size:11.5px;outline:none}
[data-mv-app="api"] .ap-body{width:100%;min-height:110px;resize:vertical;padding:9px;border-radius:7px;
  background:var(--glass-3,rgba(255,255,255,.09));border:1px solid var(--glass-line-2,rgba(255,255,255,.17));
  color:var(--tx,#EAEDF2);font-family:var(--mono,ui-monospace,monospace);font-size:11.5px;line-height:1.55;
  outline:none;box-sizing:border-box}
[data-mv-app="api"] .ap-note{display:flex;gap:6px;align-items:flex-start;margin:8px 0 0;font-size:10.5px;
  color:var(--tx-3,#9aa1ad);line-height:1.5}
[data-mv-app="api"] .ap-note .ico{width:12px;height:12px;flex:none;margin-top:1px;color:var(--public,#E0A33C)}
[data-mv-app="api"] .ap-note code{font-family:var(--mono,ui-monospace,monospace);font-size:10px}

[data-mv-app="api"] .ap-genhead{display:flex;align-items:center;gap:10px;font-size:10.5px;
  color:var(--tx-4,#75757d);margin-bottom:8px}
[data-mv-app="api"] .ap-reveal{display:flex;align-items:center;gap:5px;margin-left:auto;cursor:pointer;white-space:nowrap}
[data-mv-app="api"] .ap-gen{margin-bottom:9px;border-radius:8px;overflow:hidden;
  border:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="api"] .ap-genbar{display:flex;align-items:center;gap:8px;padding:5px 8px;
  background:var(--glass-2,rgba(255,255,255,.06))}
[data-mv-app="api"] .ap-genbar b{flex:1;font-size:10.5px;font-family:var(--mono,ui-monospace,monospace);
  color:var(--tx-3,#9aa1ad)}
[data-mv-app="api"] .ap-gen pre{margin:0;padding:9px 10px;font-family:var(--mono,ui-monospace,monospace);
  font-size:11px;line-height:1.55;color:var(--tx-2,#c6cad2);white-space:pre-wrap;word-break:break-word;
  max-height:170px;overflow:auto}

[data-mv-app="api"] .ap-resp{flex:1;min-height:0;display:flex;flex-direction:column;
  border-top:1px solid var(--glass-line,rgba(255,255,255,.11));overflow:hidden}
[data-mv-app="api"] .ap-status{flex:none;display:flex;align-items:center;gap:11px;padding:8px 11px;
  font-size:11px;color:var(--tx-3,#9aa1ad);font-family:var(--mono,ui-monospace,monospace)}
[data-mv-app="api"] .ap-code{font-weight:700;padding:1px 6px;border-radius:5px}
[data-mv-app="api"] .ap-code.ok{color:var(--private,#3FCF95);background:rgba(63,207,149,.14)}
[data-mv-app="api"] .ap-code.warn{color:var(--public,#E0A33C);background:rgba(224,163,60,.14)}
[data-mv-app="api"] .ap-code.bad{color:var(--fail,#FF5A52);background:rgba(255,90,82,.14)}
[data-mv-app="api"] .ap-checks{font-weight:700}
[data-mv-app="api"] .ap-checks.ok{color:var(--private,#3FCF95)}
[data-mv-app="api"] .ap-checks.bad{color:var(--fail,#FF5A52)}
[data-mv-app="api"] .ap-final{margin-left:auto;color:var(--tx-4,#75757d);white-space:nowrap;overflow:hidden;
  text-overflow:ellipsis;max-width:40%}
[data-mv-app="api"] .ap-checklist{flex:none;max-height:96px;overflow-y:auto;padding:0 11px 6px;
  display:flex;flex-direction:column;gap:3px}
[data-mv-app="api"] .ap-check{display:flex;align-items:center;gap:6px;font-size:11px;
  font-family:var(--mono,ui-monospace,monospace)}
[data-mv-app="api"] .ap-check .ico{width:11px;height:11px;flex:none}
[data-mv-app="api"] .ap-check.ok{color:var(--tx-3,#9aa1ad)}
[data-mv-app="api"] .ap-check.ok .ico{color:var(--private,#3FCF95)}
[data-mv-app="api"] .ap-check.bad{color:var(--tx-2,#c6cad2)}
[data-mv-app="api"] .ap-check.bad .ico{color:var(--fail,#FF5A52)}
[data-mv-app="api"] .ap-check em{font-style:normal;color:var(--tx-4,#75757d)}
[data-mv-app="api"] .ap-replay{margin:0;padding:7px 11px;display:flex;gap:6px;align-items:center;
  font-size:10.5px;color:var(--public,#E0A33C);background:rgba(224,163,60,.09)}
[data-mv-app="api"] .ap-replay .ico{width:12px;height:12px;flex:none}
[data-mv-app="api"] .ap-rtabs{flex:none;display:flex;gap:2px;padding:0 11px}
[data-mv-app="api"] .ap-rtabs button{height:24px;padding:0 9px;border:0;background:transparent;
  color:var(--tx-4,#75757d);font:inherit;font-size:11px;cursor:pointer;border-bottom:2px solid transparent}
[data-mv-app="api"] .ap-rtabs button.on{color:var(--tx-2,#c6cad2);border-bottom-color:var(--accent,#3b82f6)}
[data-mv-app="api"] .ap-out{flex:1;min-height:0;overflow:auto;margin:0;padding:10px 11px;
  font-family:var(--mono,ui-monospace,monospace);font-size:11.5px;line-height:1.55;color:var(--tx-2,#c6cad2);
  white-space:pre-wrap;word-break:break-word}
[data-mv-app="api"] .ap-empty{padding:22px;text-align:center;font-size:11.5px;color:var(--tx-4,#75757d);line-height:1.6}

/* The environment sheet. Scoped to the app root and appended INSIDE it — see
   the note by openEnvEditor for why the document body is the wrong parent. */
[data-mv-app="api"] .ap-overlay{position:absolute;inset:0;z-index:40;display:flex;align-items:center;
  justify-content:center;padding:22px;background:rgba(6,8,11,.55)}
[data-mv-app="api"] .ap-sheet{width:min(560px,100%);max-height:100%;display:flex;flex-direction:column;
  border-radius:13px;background:var(--bg-2,#14171c);color:var(--tx,#EAEDF2);
  border:1px solid var(--glass-line-2,rgba(255,255,255,.17));box-shadow:0 18px 50px rgba(0,0,0,.5)}
[data-mv-app="api"] .ap-sheethead{flex:none;display:flex;align-items:center;gap:8px;padding:11px 13px;
  border-bottom:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="api"] .ap-sheethead .ap-name{flex:1;width:auto;font-size:13.5px}
[data-mv-app="api"] .ap-sheetbody{flex:1;min-height:0;overflow-y:auto;padding:12px 13px}
[data-mv-app="api"] .ap-sheetacts{flex:none;display:flex;gap:8px;align-items:center;padding:11px 13px;
  border-top:1px solid var(--glass-line,rgba(255,255,255,.11))}
[data-mv-app="api"] .ap-ask .ap-sheet{width:min(400px,100%)}
[data-mv-app="api"] .ap-asktitle{font-size:13px;font-weight:600}
[data-mv-app="api"] .ap-askbox{width:100%;box-sizing:border-box;height:32px;padding:0 10px;border-radius:8px;
  background:var(--glass-3,rgba(255,255,255,.09));border:1px solid var(--glass-line-2,rgba(255,255,255,.17));
  color:var(--tx,#EAEDF2);font:inherit;font-size:13px;outline:none}
[data-mv-app="api"] .ap-askbox:focus{border-color:var(--cyan,#4C86FF)}
`;
