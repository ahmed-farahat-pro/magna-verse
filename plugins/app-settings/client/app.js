/* Settings — the browser half.
 *
 * Permissions come first, and are the only pane rendered as a decision rather
 * than a form. That ordering is the argument: everything else here changes what
 * the desktop looks like or which model answers, and this one changes whether a
 * person is asked before an agent writes to their disk.
 *
 * The rest of settings.yaml is shown as it is, editable where the OS allows it
 * and read-only where it does not — visible either way, because a value you
 * cannot change still explains behaviour you are living with.
 */

export const manifest = { id: "settings", name: "Settings" };

export function mount(host, root, win) {
  root.innerHTML = "";

  const style = document.createElement("style");
  /* Every colour carries a literal fallback: theme variables are undefined
     until a theme applies, and this window can be open across a theme change —
     which is a thing this very app can cause. */
  style.textContent = `
[data-mv-app="settings"]{display:flex;height:100%;min-height:0;font-size:14px}
[data-mv-app="settings"] .st-side{flex:none;width:186px;padding:12px 8px;overflow-y:auto;
  border-right:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="settings"] .st-side h3{font-size:10px;text-transform:uppercase;letter-spacing:.1em;
  color:var(--tx-4, #6d7480);margin:10px 8px 6px;font-weight:600}
[data-mv-app="settings"] .st-side button{display:block;width:100%;text-align:left;padding:7px 9px;
  border:0;border-radius:8px;background:transparent;color:var(--tx-3, #9aa1ad);
  font:inherit;font-size:12.5px;cursor:pointer;margin-bottom:1px;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
[data-mv-app="settings"] .st-side button:hover{background:var(--glass-2, rgba(255,255,255,.05));
  color:var(--tx, #fff)}
[data-mv-app="settings"] .st-side button[aria-current="true"]{background:var(--glass-3, rgba(255,255,255,.09));
  color:var(--tx, #fff);font-weight:560}
[data-mv-app="settings"] .st-side .ro{opacity:.55}
[data-mv-app="settings"] .st-main{flex:1;min-width:0;overflow-y:auto;padding:18px 22px 28px}
[data-mv-app="settings"] h2{margin:0 0 4px;font-size:16.5px;font-weight:650;color:var(--tx, #fff)}
[data-mv-app="settings"] .ns{font-family:ui-monospace,Menlo,monospace;font-size:11px;
  color:var(--tx-4, #6d7480)}
[data-mv-app="settings"] .note{margin:10px 0 18px;font-size:13px;line-height:1.55;
  color:var(--tx-3, #9aa1ad);max-width:62ch}

/* ---- the permission cards ---- */
[data-mv-app="settings"] .pp{display:grid;gap:10px;margin:16px 0 0}
[data-mv-app="settings"] .pp button{display:grid;grid-template-columns:20px 1fr;gap:0 12px;
  text-align:left;padding:14px 16px;border-radius:12px;cursor:pointer;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  background:var(--glass-1, rgba(255,255,255,.03));color:inherit;font:inherit}
[data-mv-app="settings"] .pp button:hover{background:var(--glass-2, rgba(255,255,255,.06))}
[data-mv-app="settings"] .pp button[aria-pressed="true"]{border-color:var(--accent, #3b82f6);
  background:var(--accent-dim, rgba(59,130,246,.12))}
[data-mv-app="settings"] .pp .tick{font-size:13px;line-height:1.3;color:var(--accent, #3b82f6);opacity:0}
[data-mv-app="settings"] .pp button[aria-pressed="true"] .tick{opacity:1}
[data-mv-app="settings"] .pp b{display:block;font-size:13.5px;font-weight:640;color:var(--tx, #fff);
  margin-bottom:3px}
[data-mv-app="settings"] .pp .what{font-size:12.5px;line-height:1.5;color:var(--tx-3, #9aa1ad)}
[data-mv-app="settings"] .pp .knobs{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}
[data-mv-app="settings"] .pp .knobs span{font-family:ui-monospace,Menlo,monospace;font-size:10px;
  padding:2px 8px;border-radius:20px;border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  color:var(--tx-4, #6d7480)}
[data-mv-app="settings"] .pp .knobs .warn{color:var(--fail, #FF5A52);border-color:currentColor}
[data-mv-app="settings"] .pp .knobs .ok{color:var(--private, #3FCF95);border-color:currentColor}

/* ---- generic namespace rows ---- */
[data-mv-app="settings"] .row{display:grid;grid-template-columns:minmax(140px,1fr) minmax(0,2fr);
  gap:12px;align-items:start;padding:11px 0;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.08))}
[data-mv-app="settings"] .row:last-child{border-bottom:0}
[data-mv-app="settings"] .row .k{font-family:ui-monospace,Menlo,monospace;font-size:12px;
  color:var(--tx-2, #c6cad2);overflow-wrap:anywhere}
[data-mv-app="settings"] .row .v{font-size:12.5px;color:var(--tx-3, #9aa1ad);overflow-wrap:anywhere}
[data-mv-app="settings"] .row pre{margin:0;font-family:ui-monospace,Menlo,monospace;font-size:11.5px;
  line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--tx-3, #9aa1ad);
  max-height:220px;overflow:auto}
[data-mv-app="settings"] input,[data-mv-app="settings"] select{width:100%;font:inherit;font-size:12.5px;
  padding:6px 9px;border-radius:7px;background:var(--glass, rgba(0,0,0,.2));color:var(--tx, #fff);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="settings"] input:focus,[data-mv-app="settings"] select:focus{outline:0;
  border-color:var(--accent, #3b82f6)}
[data-mv-app="settings"] .secret{font-family:ui-monospace,Menlo,monospace;font-size:11px;
  padding:2px 8px;border-radius:20px;border:1px solid currentColor}
[data-mv-app="settings"] .secret[data-set="true"]{color:var(--private, #3FCF95)}
[data-mv-app="settings"] .secret[data-set="false"]{color:var(--tx-4, #6d7480)}
[data-mv-app="settings"] .tag{font-family:ui-monospace,Menlo,monospace;font-size:10px;
  padding:2px 7px;border-radius:4px;margin-left:8px;
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14));color:var(--tx-4, #6d7480)}
[data-mv-app="settings"] .tag.restart{color:var(--public, #E0A33C);border-color:currentColor}
[data-mv-app="settings"] .msg{margin:14px 0 0;font-size:12.5px;line-height:1.5}
[data-mv-app="settings"] .msg[data-k="err"]{color:var(--fail, #FF5A52)}
[data-mv-app="settings"] .msg[data-k="ok"]{color:var(--private, #3FCF95)}
[data-mv-app="settings"] .warnbox{border-left:3px solid var(--public, #E0A33C);
  background:var(--public-dim, rgba(224,163,60,.10));border-radius:0 9px 9px 0;
  padding:12px 15px;margin:16px 0 0;font-size:12.5px;line-height:1.55}
  `;
  root.appendChild(style);

  const side = document.createElement("div");
  side.className = "st-side";
  const main = document.createElement("div");
  main.className = "st-main";
  main.innerHTML = '<p class="note">Reading&hellip;</p>';
  root.append(side, main);

  let data = null;
  let pane = "permission";

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function say(text, kind) {
    const old = main.querySelector(".msg");
    if (old) old.remove();
    if (!text) return;
    const p = document.createElement("p");
    p.className = "msg";
    p.setAttribute("data-k", kind || "");
    p.textContent = text;
    main.appendChild(p);
  }

  const nsOf = (id) => (data.namespaces || []).find((n) => n.ns === id);

  /* ---- the pane that matters ------------------------------------------- */

  function drawPermission() {
    const ns = nsOf("permission");
    const perms = data.permissions || { presets: [] };
    const current = (ns && ns.value && ns.value.defaultPreset) || perms.current;

    let html =
      '<h2>Permissions</h2><div class="ns">permission</div>' +
      '<p class="note">What a <em>new</em> session is allowed to do before it stops and asks you. ' +
      'A session already running keeps the preset it started with.</p>';

    if (!perms.presets.length) {
      html += '<p class="note">' + esc(perms.error || "This deployment offers no presets.") + '</p>';
      main.innerHTML = html;
      return;
    }

    html += '<div class="pp">' + perms.presets.map((p) => {
      /* Two knobs, and the second is the one the NAME hides. "danger-full-access"
         announces the sandbox and says nothing about approval — and it is the
         preset that also turns the asking off entirely. Show both, always. */
      const asks = p.approval !== "never";
      const knobs =
        '<span>' + esc(p.sandbox || "?") + '</span>' +
        '<span class="' + (asks ? "ok" : "warn") + '">' +
        (asks ? "asks before acting" : "never asks") + '</span>';
      return '<button type="button" data-preset="' + esc(p.name) + '" ' +
        'aria-pressed="' + (p.name === current) + '">' +
        '<span class="tick">&#10003;</span><span>' +
        '<b>' + esc(p.label) + '</b>' +
        '<span class="what">' + esc(p.description || describe(p)) + '</span>' +
        '<span class="knobs">' + knobs + '</span>' +
        '</span></button>';
    }).join("") + '</div>';

    const chosen = perms.presets.find((p) => p.name === current);
    if (chosen && chosen.approval === "never") {
      html += '<div class="warnbox"><b>This deployment never asks.</b> ' +
        'With <code>' + esc(chosen.name) + '</code>, an agent writes files and runs commands ' +
        'without a prompt. That is a legitimate choice for a machine you own outright, and it ' +
        'is worth knowing you made it.</div>';
    }
    if (ns && !ns.writable) {
      html += '<p class="note">This build does not allow changing it from here.</p>';
    }
    main.innerHTML = html;
  }

  /** A sentence for a preset the harness gave no description for. */
  function describe(p) {
    const fence = {
      "read-only": "The agent may read your files but not change them.",
      "workspace-write": "The agent may change files inside the open folder, and nothing outside it.",
      "danger-full-access": "No filesystem fence at all.",
    }[p.sandbox] || "Sandbox: " + (p.sandbox || "unknown") + ".";
    return fence + (p.approval === "never" ? "" : " You are asked before anything runs.");
  }

  /* ---- everything else -------------------------------------------------- */

  function drawNamespace(id) {
    const ns = nsOf(id);
    if (!ns) { main.innerHTML = '<p class="note">No such namespace.</p>'; return; }

    let html = '<h2>' + esc(id) + (ns.applies === "restart"
      ? '<span class="tag restart">needs a restart</span>'
      : '<span class="tag">applies live</span>') + '</h2>' +
      '<div class="ns">revision ' + ns.revision + (ns.writable ? "" : " &middot; read-only here") + '</div>';
    if (ns.note) html += '<p class="note">' + esc(ns.note) + '</p>';

    const val = ns.value || {};
    const keys = Object.keys(val);
    if (!keys.length && !(ns.secrets || []).length) {
      html += '<p class="note">Nothing set — this namespace is running on its defaults.</p>';
    }

    html += keys.map((k) => {
      const v = val[k];
      const scalar = v === null || ["string", "number", "boolean"].includes(typeof v);
      /* Only scalars are editable. A nested object is a structure with its own
         schema, and a textarea of JSON is a way to corrupt it that looks like
         a feature. Those are shown, and changed where they are owned — model
         providers in the Add-a-model sheet, and so on. */
      const editor = ns.writable && scalar
        ? (typeof v === "boolean"
            ? '<select data-k="' + esc(k) + '"><option value="true"' + (v ? " selected" : "") +
              '>true</option><option value="false"' + (!v ? " selected" : "") + '>false</option></select>'
            : '<input data-k="' + esc(k) + '" value="' + esc(v == null ? "" : v) + '">')
        : '<pre>' + esc(JSON.stringify(v, null, 1)) + '</pre>';
      return '<div class="row"><div class="k">' + esc(k) + '</div><div class="v">' + editor + '</div></div>';
    }).join("");

    html += (ns.secrets || []).map((s) =>
      '<div class="row"><div class="k">' + esc(s.path.join(".")) + '</div><div class="v">' +
      '<span class="secret" data-set="' + !!s.set + '">' +
      (s.set ? "set" : "not set") + '</span>' +
      ' <span class="ns">the value never leaves the harness</span></div></div>').join("");

    main.innerHTML = html;
  }

  function drawSide() {
    const editable = (data.namespaces || []).filter((n) => n.writable);
    const rest = (data.namespaces || []).filter((n) => !n.writable);
    const item = (n) => '<button data-pane="' + esc(n.ns) + '" ' +
      (n.writable ? "" : 'class="ro" ') +
      'aria-current="' + (n.ns === pane) + '">' + esc(n.ns) + '</button>';
    side.innerHTML =
      '<h3>You can change</h3>' + editable.map(item).join("") +
      (rest.length ? '<h3>For reference</h3>' + rest.map(item).join("") : "");
  }

  function draw() {
    drawSide();
    if (pane === "permission") drawPermission();
    else drawNamespace(pane);
  }

  async function load(keepPane) {
    try {
      data = await host.invoke("read");
      if (!keepPane) {
        /* Open on permissions when it is changeable; otherwise on the first
           thing that is, so the window never opens on a screen of grey. */
        const editable = (data.namespaces || []).filter((n) => n.writable);
        pane = nsOf("permission") ? "permission" : (editable[0] ? editable[0].ns : (data.namespaces[0] || {}).ns);
      }
      draw();
    } catch (e) {
      main.innerHTML = '<p class="note">Could not read settings: ' + esc(e.message) + '</p>';
    }
  }

  async function write(ns, path, value) {
    const row = nsOf(ns);
    try {
      await host.invoke("write", { ns, path, value, revision: row ? row.revision : undefined });
      host.observe({ verb: "write", target: ns + "." + path.join("."), summary: "changed " + ns });
      await load(true);
      say(row && row.applies === "restart"
        ? "Saved. This one takes effect after a restart."
        : "Saved.", "ok");
    } catch (e) {
      say(e.message, "err");
    }
  }

  /* ---- events ----------------------------------------------------------- */

  side.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pane]");
    if (!b) return;
    pane = b.getAttribute("data-pane");
    draw();
  });

  main.addEventListener("click", (e) => {
    const p = e.target.closest("[data-preset]");
    if (!p) return;
    const next = p.getAttribute("data-preset");
    const perms = data.permissions || { presets: [] };
    const chosen = perms.presets.find((x) => x.name === next);
    /* Confirm only when loosening. Tightening is always safe to do quickly;
       turning the asking off is the one that deserves a beat. */
    const loosening = chosen && chosen.approval === "never";
    const go = () => write("permission", ["defaultPreset"], next);
    if (!loosening) return go();
    host.confirm({
      title: "Stop asking before an agent acts?",
      body: "With " + next + ", new sessions write files and run commands without prompting you. " +
            "Sessions already running are unaffected.",
      confirm: "Use it anyway",
      danger: true,
    }).then((yes) => { if (yes) go(); });
  });

  main.addEventListener("change", (e) => {
    const f = e.target.closest("[data-k]");
    if (!f) return;
    const k = f.getAttribute("data-k");
    let v = f.value;
    if (f.tagName === "SELECT" && (v === "true" || v === "false")) v = v === "true";
    else if (v !== "" && !isNaN(Number(v)) && typeof (nsOf(pane).value || {})[k] === "number") v = Number(v);
    write(pane, [k], v);
  });

  load();
  return function unmount() { /* no timers, no listeners outside root */ };
}
