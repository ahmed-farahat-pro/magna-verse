/* Marketplace — the browser half.
 *
 * Five tabs, and every one shows what the harness actually has. Where a
 * capability is not mounted the tab says so, rather than showing an empty grid
 * that reads as "you have none" — those are different statements and only one
 * of them is true.
 *
 * One deliberate exception to the layer rule: the Models listing calls the
 * harness API directly rather than going through the OS command bus. Data apps
 * must not do that — the boundary is what makes them replaceable and their
 * activity observable — but the marketplace is a systems app whose whole job is
 * showing what the harness contains, and routing a verified RPC method through
 * a hand-written service wrapper only adds a layer that can be wrong.
 *
 * Skills and Agents used to take that exception too, and it is instructive that
 * they are the two that stopped. Both guessed at an RPC shape — `skill.list`
 * with a session, `subagent.list` with a parent — and both got back something
 * empty-shaped, which the tabs then drew as an empty grid. The seams underneath
 * say something much more specific, so those two now go through the command bus
 * where a host that has read the .d.ts can answer properly.
 *
 * Two things this UI is careful about, because both are places a store can
 * quietly mislead:
 *   - Scopes are shown BEFORE the confirm. You agree to what you read.
 *   - Install says "restart to load", because a profile row decides what the
 *     next boot composes. Removal says the app is gone now, because it is.
 */

export const manifest = { id: "market", name: "Marketplace" };

const TABS = [
  { id: "apps", label: "Apps", hint: "Installable desktop apps from this workspace" },
  { id: "skills", label: "Skills", hint: "Instruction packs the agent can load on demand" },
  /* "Providers", not "running subagents". Task Manager already owns who is
     running; the question this tab answers is what a delegation could be
     started on, which is a property of the composition and not of the moment. */
  { id: "agents", label: "Agents", hint: "The transports a delegation can be started on" },
  { id: "models", label: "Models", hint: "Every model route configured in the harness" },
  { id: "automations", label: "Automations", hint: "Scheduled and recurring work" },
];

export function mount(host, root) {
  root.innerHTML = "";
  /* Never assign root.className: this element is the Console's own window
     body and its class is what positions it below the title bar. Assigning
     wipes it and the app draws over the titlebar. Styling is scoped by the
     data-mv-app attribute the OS stamps here, so no class is needed. */

  const style = document.createElement("style");
  style.textContent = `
    /* The root rule targets the attribute, not a class: this element is the
   Console's own window body and assigning className to it wipes win-body. */
[data-mv-app="market"]{height:100%;display:flex;flex-direction:column;font-size:13.5px;overflow:hidden}
[data-mv-app="market"] .mk-top{flex:none;padding:14px 16px 0}
[data-mv-app="market"] .mk-title{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 10px}
[data-mv-app="market"] .mk-title h3{margin:0;font-size:16px}
[data-mv-app="market"] .mk-title .cnt{font-size:12px;color:var(--tx-4)}
[data-mv-app="market"] .mk-search{width:100%;font:inherit;font-size:13.5px;padding:8px 12px;border-radius:9px;
      border:1px solid var(--glass-line, rgba(255,255,255,.11));background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx);margin:0 0 10px}
[data-mv-app="market"] .mk-tabs{display:flex;gap:4px;flex-wrap:wrap;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="market"] .mk-tabs button{border:0;background:transparent;color:var(--tx-3);font:inherit;font-size:13px;
      padding:8px 12px;cursor:pointer;border-bottom:2px solid transparent;border-radius:0;min-height:auto}
[data-mv-app="market"] .mk-tabs button[aria-selected="true"]{color:var(--tx);border-bottom-color:var(--accent)}
[data-mv-app="market"] .mk-tabs button:hover{color:var(--tx)}
[data-mv-app="market"] .mk-hint{font-size:12px;color:var(--tx-4);padding:9px 16px 0}
[data-mv-app="market"] .mk-body{flex:1;overflow:auto;padding:12px 16px 18px}
[data-mv-app="market"] .mk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(248px,1fr));gap:11px}

    /* --- the Shelf --- */
[data-mv-app="market"] .mk-hero{border:1px solid var(--glass-line, rgba(255,255,255,.11));border-radius:14px;padding:16px 18px;margin:0 0 4px;
      background:linear-gradient(180deg,var(--glass-2, rgba(255,255,255,.06)),var(--glass, rgba(255,255,255,.04)))}
[data-mv-app="market"] .mk-hero .k{font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--tx-4);font-weight:650}
[data-mv-app="market"] .mk-hero h4{margin:6px 0 5px;font-size:19px;letter-spacing:-.01em}
[data-mv-app="market"] .mk-hero p{margin:0 0 10px;color:var(--tx-3);font-size:13.5px;max-width:56ch;line-height:1.5}
[data-mv-app="market"] .mk-hero .row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
    /* The hero button sits outside .mk-foot, so it needs the button styling
       spelled out — otherwise the primary action on the page renders as plain
       text, which is how it looked before this line existed. */
[data-mv-app="market"] .mk-hero .row button{min-height:32px;padding:0 15px;border-radius:9px;font:inherit;font-size:13px;
      cursor:pointer;background:transparent;border:1px solid currentColor}
[data-mv-app="market"] .mk-hero .row button.go{color:var(--private,#3FCF95)}
[data-mv-app="market"] .mk-hero .row button.rm{color:var(--public,#E0A33C)}
[data-mv-app="market"] .mk-hero .mk-scopes{font-size:11.5px}
[data-mv-app="market"] .mk-why{font-size:11.5px;color:var(--tx-4);margin:9px 0 0;flex-basis:100%}
[data-mv-app="market"] .mk-shelf-h{display:flex;align-items:baseline;gap:9px;margin:16px 0 8px}
[data-mv-app="market"] .mk-shelf-h h5{margin:0;font-size:13.5px}
[data-mv-app="market"] .mk-shelf-h span{font-size:11.5px;color:var(--tx-4)}
[data-mv-app="market"] .mk-shelf{display:flex;gap:11px;overflow-x:auto;padding:2px 2px 8px;scrollbar-width:thin}
[data-mv-app="market"] .mk-tile{flex:none;width:198px;border:1px solid var(--glass-line, rgba(255,255,255,.11));border-radius:12px;padding:12px;
      background:var(--glass, rgba(255,255,255,.04));display:flex;flex-direction:column;gap:4px}
[data-mv-app="market"] .mk-tile .ic{width:34px;height:34px;border-radius:9px;background:var(--glass-2, rgba(255,255,255,.06));display:flex;
      align-items:center;justify-content:center;font-size:15px;color:var(--tx-2)}
[data-mv-app="market"] .mk-tile h6{margin:2px 0 0;font-size:13.5px}
[data-mv-app="market"] .mk-tile .pub{font-size:10.5px;color:var(--tx-4);font-family:var(--mono)}
[data-mv-app="market"] .mk-tile p{margin:2px 0 0;font-size:12px;color:var(--tx-3);flex:1;min-height:34px;line-height:1.45}
[data-mv-app="market"] .mk-tile .sc{font-family:var(--mono);font-size:10px;color:var(--tx-4);line-height:1.45}
[data-mv-app="market"] .mk-tile .sc b{color:var(--private,#3FCF95);font-weight:600}
[data-mv-app="market"] .mk-tile .foot{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin-top:3px}
[data-mv-app="market"] .mk-card{border:1px solid var(--glass-line, rgba(255,255,255,.11));border-radius:12px;padding:13px 14px;background:var(--glass, rgba(255,255,255,.04));
      display:flex;flex-direction:column;gap:7px}
[data-mv-app="market"] .mk-card h4{margin:0;font-size:14px;display:flex;align-items:baseline;gap:7px;flex-wrap:wrap}
[data-mv-app="market"] .mk-card h4 .pub{font-size:11px;color:var(--tx-4);font-weight:400}
[data-mv-app="market"] .mk-d{color:var(--tx-3);font-size:12.5px;margin:0;flex:1}
[data-mv-app="market"] .mk-meta{font-family:var(--mono);font-size:10.5px;color:var(--tx-4)}
[data-mv-app="market"] .mk-scopes{font-size:11px;color:var(--tx-3);line-height:1.5}
[data-mv-app="market"] .mk-scopes b{color:var(--tx-2);font-weight:600}
[data-mv-app="market"] .mk-foot{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:2px}
[data-mv-app="market"] .mk-foot button{min-height:30px;padding:0 12px;border-radius:8px;font:inherit;font-size:12.5px;
      border:1px solid var(--glass-line, rgba(255,255,255,.11));background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx);cursor:pointer}
[data-mv-app="market"] .mk-foot .go{color:var(--private,#3FCF95);border-color:currentColor}
[data-mv-app="market"] .mk-foot .rm{color:var(--public,#E0A33C);border-color:currentColor}
[data-mv-app="market"] .mk-st{font-size:10.5px;padding:2px 8px;border-radius:999px;border:1px solid;margin-left:auto}
[data-mv-app="market"] .mk-st[data-in="true"]{color:var(--private,#3FCF95);border-color:currentColor}
[data-mv-app="market"] .mk-st[data-in="false"]{color:var(--tx-4);border-color:var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="market"] .mk-note{font-size:11.5px;color:var(--tx-3)}
[data-mv-app="market"] .mk-note[data-kind="err"]{color:var(--accent,#FF5A60)}
[data-mv-app="market"] .mk-empty{color:var(--tx-4, #8a8f99);padding:22px 2px;font-size:13px;max-width:60ch;line-height:1.6}

    /* An explained nothing. A legitimate zero and a failed read must not look
       alike: this one is quiet and left-ruled in the muted colour, the .mk-broke
       below is ruled in the alarm colour. Reading the border should be enough to
       know which of the two you are looking at before reading a word. */
[data-mv-app="market"] .mk-said{max-width:64ch;padding:16px 0 16px 15px;margin:10px 0 0;
      border-left:2px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="market"] .mk-said h6{margin:0 0 7px;font-size:13.5px;font-weight:600;color:var(--tx-2, #c6cad2)}
    /* The sentence. Slightly larger than the surrounding chrome and given room
       to breathe, because on this tab it is the content — everything else here
       is a container for it. */
[data-mv-app="market"] .mk-said p{margin:0;font-size:13px;line-height:1.65;color:var(--tx-3, #9aa0aa)}
[data-mv-app="market"] .mk-said .src{margin:9px 0 0;font-family:var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size:10.5px;color:var(--tx-4, #8a8f99)}
[data-mv-app="market"] .mk-broke{border-left-color:var(--accent, #FF5A60)}
[data-mv-app="market"] .mk-broke h6{color:var(--accent, #FF5A60)}
[data-mv-app="market"] .mk-broke .src{color:var(--tx-3, #9aa0aa)}

    /* Capability chips on a provider card. Present and absent are both worth
       drawing — "does not support persona" is a fact about the transport, and
       omitting the absent ones would leave the reader unable to tell a narrow
       provider from a short list. */
[data-mv-app="market"] .mk-caps{display:flex;flex-wrap:wrap;gap:5px;margin:1px 0 0}
[data-mv-app="market"] .mk-caps span{font-size:10.5px;padding:2px 7px;border-radius:999px;
      border:1px solid var(--glass-line, rgba(255,255,255,.11));color:var(--tx-4, #8a8f99)}
[data-mv-app="market"] .mk-caps span[data-on="true"]{color:var(--private,#3FCF95);border-color:currentColor}
[data-mv-app="market"] .mk-caps span[data-on="false"]{text-decoration:line-through;opacity:.55}

/* ---- Add an app --------------------------------------------------------
   A strip, not a sixth tab. The tabs are five KINDS of thing the deployment
   contains; "upload" is a verb, and a tab for it would be empty whenever
   nobody was mid-upload. It sits above the hero and survives a search — a
   control that vanishes when you type is one you cannot find twice. */
[data-mv-app="market"] .mk-drop{margin:0 0 14px;padding:14px 16px;border-radius:12px;
  border:1px dashed var(--glass-line-2,rgba(255,255,255,.14));background:var(--glass-2,rgba(255,255,255,.03));
  display:flex;align-items:center;gap:12px;transition:border-color .15s,background .15s}
[data-mv-app="market"] .mk-drop[data-drag="1"]{border-color:var(--cyan,#4C86FF);background:var(--glass-3,rgba(255,255,255,.07))}
[data-mv-app="market"] .mk-drop .g{font-size:19px;line-height:1;opacity:.8}
[data-mv-app="market"] .mk-drop .t{flex:1;min-width:0}
[data-mv-app="market"] .mk-drop .t b{display:block;font-size:13px;font-weight:640}
[data-mv-app="market"] .mk-drop .t span{font-size:11.5px;color:var(--tx-3,#8A8F98)}
[data-mv-app="market"] .mk-drop button{height:30px;padding:0 13px;border-radius:8px;font:inherit;
  font-size:12.5px;font-weight:620;cursor:pointer;color:var(--tx,#E6E8EC);
  border:1px solid var(--glass-line-2,rgba(255,255,255,.12));background:var(--glass-3,rgba(255,255,255,.06))}
[data-mv-app="market"] .mk-drop button[disabled]{opacity:.55;cursor:default}
[data-mv-app="market"] .mk-up{margin:0 0 14px;padding:14px 16px;border-radius:12px;
  border:1px solid var(--glass-line-2,rgba(255,255,255,.12));background:var(--glass-2,rgba(255,255,255,.03))}
[data-mv-app="market"] .mk-up b{font-size:13px;font-weight:640}
[data-mv-app="market"] .mk-up .bar{height:4px;border-radius:3px;margin:9px 0 7px;overflow:hidden;
  background:var(--glass-3,rgba(255,255,255,.07))}
[data-mv-app="market"] .mk-up .bar i{display:block;height:100%;width:0;border-radius:3px;
  background:var(--cyan,#4C86FF);transition:width .18s}
[data-mv-app="market"] .mk-up p{margin:0;font-size:11.5px;color:var(--tx-3,#8A8F98);line-height:1.5}
[data-mv-app="market"] .mk-up p[data-kind="err"]{color:var(--fail,#FF5A52)}
[data-mv-app="market"] .mk-up p[data-kind="ok"]{color:var(--private,#35D08A)}
[data-mv-app="market"] .mk-up .act{margin-top:10px;height:30px;padding:0 13px;border-radius:8px;font:inherit;
  font-size:12.5px;font-weight:620;cursor:pointer;color:var(--bg,#0B0D10);background:var(--tx,#E6E8EC);border:0}
  `;
  root.appendChild(style);

  const top = document.createElement("div");
  top.className = "mk-top";
  top.innerHTML =
    '<div class="mk-title"><h3>Marketplace</h3><span class="cnt" id="mkCount"></span></div>' +
    '<input class="mk-search" id="mkQ" type="search" placeholder="Search" aria-label="Search the marketplace">' +
    '<div class="mk-tabs" id="mkTabs" role="tablist"></div>';
  root.appendChild(top);

  const hint = document.createElement("p");
  hint.className = "mk-hint";
  root.appendChild(hint);

  const body = document.createElement("div");
  body.className = "mk-body";
  root.appendChild(body);

  let tab = "apps";
  let query = "";

  const tabsEl = top.querySelector("#mkTabs");
  for (const t of TABS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = t.label;
    b.dataset.tab = t.id;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(t.id === tab));
    b.addEventListener("click", () => { tab = t.id; paintTabs(); render(); });
    tabsEl.appendChild(b);
  }
  function paintTabs() {
    for (const b of tabsEl.querySelectorAll("button")) {
      b.setAttribute("aria-selected", String(b.dataset.tab === tab));
    }
    hint.textContent = (TABS.find((t) => t.id === tab) || {}).hint || "";
  }
  top.querySelector("#mkQ").addEventListener("input", (e) => {
    query = e.target.value.trim().toLowerCase();
    render();
  });

  const match = (...parts) => !query || parts.join(" ").toLowerCase().indexOf(query) >= 0;

  function card(opts) {
    const c = document.createElement("div");
    c.className = "mk-card";
    const h = document.createElement("h4");
    h.textContent = opts.name;
    if (opts.publisher) {
      const p = document.createElement("span");
      p.className = "pub";
      p.textContent = opts.publisher;
      h.appendChild(p);
    }
    if (opts.status) {
      const st = document.createElement("span");
      st.className = "mk-st";
      st.setAttribute("data-in", String(!!opts.installed));
      st.textContent = opts.status;
      h.appendChild(st);
    }
    c.appendChild(h);
    if (opts.meta) {
      const m = document.createElement("p");
      m.className = "mk-meta";
      m.textContent = opts.meta;
      c.appendChild(m);
    }
    const d = document.createElement("p");
    d.className = "mk-d";
    d.textContent = opts.description || "";
    c.appendChild(d);
    if (opts.scopes) {
      const s = document.createElement("p");
      s.className = "mk-scopes";
      s.innerHTML = opts.scopes;
      c.appendChild(s);
    }
    if (opts.action) c.appendChild(opts.action);
    return c;
  }

  function empty(text) {
    const p = document.createElement("p");
    p.className = "mk-empty";
    p.textContent = text;
    return p;
  }

  /**
   * An empty list, with the reason it is empty.
   *
   * The whole argument for this component: a store that shows you an empty grid
   * has told you "you have none", and that is a claim about YOUR setup. Very
   * often the true statement is about the deployment's — a provider was never
   * composed, so nothing was ever going to be found. Those lead to different
   * next actions and only one of them is a bug, so the tab says which.
   *
   * @param head  the one-line claim
   * @param why   ONE plain sentence. Not a paragraph — a reader who bounces off
   *              the first clause has learned nothing, and this is the only
   *              thing on the tab worth reading.
   * @param src   optional machine-readable provenance, in the mono face
   * @param kind  "none" for a legitimate zero, "broke" for a failed read
   */
  function said(head, why, src, kind) {
    const box = document.createElement("div");
    box.className = "mk-said" + (kind === "broke" ? " mk-broke" : "");
    const h = document.createElement("h6");
    h.textContent = head;
    box.appendChild(h);
    const p = document.createElement("p");
    p.textContent = why;
    box.appendChild(p);
    if (src) {
      const s = document.createElement("p");
      s.className = "src";
      s.textContent = src;
      box.appendChild(s);
    }
    return box;
  }

  /* An explanation is prose, not a card. Left in mk-grid it would be squeezed
     into one 248px column and the sentence would wrap eight times, so the grid
     comes off first — the same move renderApps makes for the shelf. */
  function explain(grid, head, why, src, kind) {
    grid.className = "";
    grid.appendChild(said(head, why, src, kind));
    setCount("");
  }

  async function act(item, action, note, btn) {
    const verb = action === "install" ? "Install" : "Remove";
    /* The OS's own sheet, not window.confirm. A permission decision rendered in
       Chrome's dialog arrives with the wrong typeface, the origin as a header,
       and the scopes flattened into one paragraph — the details that should
       decide the answer end up hardest to read. */
    const ok = await host.confirm({
      title: verb + " " + item.name + "?",
      detail: action === "install"
        ? "This links the package into your profile and adds it to the composition. It loads on the next restart."
        : "This removes it from the composition. The app leaves your desktop straight away; its agent tools clear on the next restart.",
      rows: [
        { k: "Package", v: item.pkg + " " + item.version },
        { k: "Publisher", v: item.publisher },
        { k: "Grants", v: (item.permissions.grant || []).join(", ") || "nothing", tone: "grant" },
        { k: "Refuses", v: (item.permissions.deny || []).join(", ") || "nothing", tone: "deny" },
      ],
      confirm: verb,
      danger: action !== "install",
    });
    if (!ok) return;
    btn.disabled = true;
    note.textContent = verb + "ing…";
    note.removeAttribute("data-kind");
    try {
      const r = await host.invoke(action, { target: action === "install" ? item.dir : item.pkg });
      note.textContent = r.message || (r.ok ? "Done." : "Failed.");
      if (!r.ok) note.setAttribute("data-kind", "err");
      /* Without this the desktop's app list stays stale: a removed app keeps its
         icon and its window still tries to import assets that now 404, and a
         freshly installed one has no icon at all. */
      if (window.MVApps) await window.MVApps.refresh();
      host.observe({
        verb: action === "install" ? "install" : "delete",
        target: item.pkg,
        summary: (action === "install" ? "installed " : "removed ") + item.name,
      });
      setTimeout(render, 900);
    } catch (e) {
      note.textContent = e.message;
      note.setAttribute("data-kind", "err");
      btn.disabled = false;
    }
  }

  /* ---- the Shelf ---------------------------------------------------------
     One featured slot, then rows by category.

     The featured app is DERIVED, never hand-picked. A curated hero needs
     somebody to re-curate it every week or it quietly goes stale, and with a
     first-party catalogue it mostly flatters whatever was shipped last. So the
     rule is explicit and the reason is printed under it: anything not installed
     comes first (that is the only card that can change your setup), then
     anything awaiting a restart (that is a job half-done), then the app giving
     the agent the most capability. */
  function feature(items) {
    const notInstalled = items.filter((i) => i.state === "available");
    if (notInstalled.length) {
      return { item: notInstalled[0], why: "Not installed — the one card here that can change what your desktop can do." };
    }
    const pending = items.filter((i) => i.state === "needs-restart");
    if (pending.length) {
      return { item: pending[0], why: "Installed but not loaded. Restart the harness to finish the job." };
    }
    const byTools = items.slice().sort((a, b) => (b.toolCount || 0) - (a.toolCount || 0));
    return {
      item: byTools[0],
      why: byTools[0] && byTools[0].toolCount
        ? "Gives your agent the most capability of anything installed — " + byTools[0].toolCount + " tools."
        : "Everything is installed and running.",
    };
  }

  function tile(item) {
    const c = document.createElement("div");
    c.className = "mk-tile";

    const ic = document.createElement("div");
    ic.className = "ic";
    ic.textContent = item.glyph || "▢";
    c.appendChild(ic);

    const h = document.createElement("h6");
    h.textContent = item.name;
    c.appendChild(h);

    const pub = document.createElement("p");
    pub.className = "pub";
    pub.textContent = item.publisher + " · " + item.version;
    c.appendChild(pub);

    const p = document.createElement("p");
    p.textContent = item.tagline || item.description;
    c.appendChild(p);

    /* Scopes on the tile, not only in the dialog. The Shelf's known weakness is
       that a pretty card hides what it is asking for; printing the grants here
       costs two lines and removes the objection. */
    const sc = document.createElement("p");
    sc.className = "sc";
    sc.innerHTML = "<b>" + ((item.permissions.grant || []).join(", ") || "no grants") + "</b>";
    c.appendChild(sc);

    const foot = document.createElement("div");
    foot.className = "foot";
    const st = document.createElement("span");
    st.className = "mk-st";
    st.setAttribute("data-in", String(item.state === "running"));
    st.textContent = item.state === "running" ? "installed"
                   : item.state === "needs-restart" ? "restart" : "available";
    const note = document.createElement("span");
    note.className = "mk-note";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = item.inProfile ? "rm" : "go";
    btn.textContent = item.inProfile ? "Remove" : "Install";
    btn.addEventListener("click", () => act(item, item.inProfile ? "remove" : "install", note, btn));
    foot.appendChild(btn);
    foot.appendChild(st);
    c.appendChild(foot);
    c.appendChild(note);
    return c;
  }

  /* ---- Add an app ---------------------------------------------------------
     Upload a .magna and install it.

     The manifest is read HERE, in the page, from the bundle's plain-text
     header — before a byte is sent. That is not a nicety. This file already
     promises "Scopes are shown BEFORE the confirm. You agree to what you read",
     and there is no review gate behind this upload: by the time a server could
     tell you what the app declares, its code would already have run. Reading
     the header costs one slice() and one JSON.parse and keeps the promise
     intact.

     What is read here is for DISPLAY only. The server re-derives every field
     from package.json inside the payload and refuses on disagreement — a
     header the uploader writes is a header the uploader can lie in.
     -------------------------------------------------------------------- */

  const UPLOAD_URL = "/desktop/__os/market/upload";
  const MAX_UPLOAD = 16 * 1024 * 1024;

  async function readBundleHeader(file) {
    /* Sliced by BYTES, not by characters, and this is not a nicety: the header
       declares a byte length, and a manifest routinely carries a non-ASCII
       glyph. Decoding first and then slicing by string index runs past the end
       of the JSON by one position per multi-byte character, straight into the
       zip — which presents as "unexpected character after JSON" on a bundle
       that is completely valid. */
    const buf = new Uint8Array(await file.slice(0, 66 * 1024).arrayBuffer());
    const nl = buf.indexOf(10);          /* the header line is ASCII, so this is a byte offset */
    if (nl < 0 || nl > 64) {
      throw new Error("That is not a .magna file — it has no MAGNA header. Build one with: npm run app:pack <directory>");
    }
    const dec = new TextDecoder();
    const m = /^MAGNA\/(\d+) (\d+)\n$/.exec(dec.decode(buf.subarray(0, nl + 1)));
    if (!m) throw new Error("That is not a .magna file — it has no MAGNA header. Build one with: npm run app:pack <directory>");
    if (m[1] !== "1") throw new Error("That bundle is format " + m[1] + "; this deployment reads format 1.");
    const start = nl + 1;
    const len = Number(m[2]);
    if (start + len > buf.length) throw new Error("That bundle is truncated — its header is incomplete.");
    try { return JSON.parse(dec.decode(buf.subarray(start, start + len))); }
    catch (e) { throw new Error("That bundle's header is not readable: " + e.message); }
  }

  function post(file, onProgress) {
    /* XMLHttpRequest rather than fetch, for one reason: xhr.upload.onprogress
       is the only way to get real upload progress. fetch does not expose it,
       and an animated bar that is not measuring anything is the same lie as a
       green tick over a connector nobody called. */
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", UPLOAD_URL, true);
      xhr.setRequestHeader("Content-Type", "application/zip");
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onload = () => {
        let body = null;
        try { body = JSON.parse(xhr.responseText); } catch { /* handled below */ }
        if (!body) return reject(new Error("The server answered with something unreadable (HTTP " + xhr.status + ")."));
        if (!body.ok) return reject(new Error(body.error || "The server refused the bundle."));
        resolve(body);
      };
      xhr.onerror = () => reject(new Error("Could not reach the server. It may be restarting."));
      xhr.send(file);
    });
  }

  async function addApp(file, strip) {
    if (!/\.magna$/i.test(file.name)) {
      return void flash(strip, "That is not a .magna file.", "err");
    }
    if (file.size > MAX_UPLOAD) {
      return void flash(strip, "That file is " + (file.size / 1048576).toFixed(1) + " MB; the limit is 16 MB.", "err");
    }

    let m;
    try { m = await readBundleHeader(file); }
    catch (e) { return void flash(strip, e.message, "err"); }

    /* The same sheet Install uses, with the same four rows — an uploaded app
       and a first-party one should be READ the same way. Two deliberate
       differences: danger is on, because running unreviewed in-process code is
       more consequential than removing a first-party app and must not look
       tamer than it; and the detail says what is actually true. The stock
       install detail ("links the package into your profile… loads on the next
       restart") is wrong twice here: it does not, and it runs now. */
    const ok = await host.confirm({
      title: "Install " + (m.title || m.appId) + "?",
      detail: "Nothing has reviewed this app. It runs as part of the OS process, with the " +
              "access the OS has. The grants below are what its author says it will use — " +
              "nothing enforces them.",
      rows: [
        { k: "File", v: file.name + " · " + (file.size / 1024).toFixed(0) + " KB" },
        { k: "App id", v: m.appId },
        { k: "Package", v: (m.package || "?") + " " + (m.version || "") },
        { k: "Publisher", v: m.publisher || "unstated" },
        { k: "Grants", v: (m.permissions && m.permissions.grant || []).join(", ") || "nothing", tone: "grant" },
        { k: "Refuses", v: (m.permissions && m.permissions.deny || []).join(", ") || "nothing", tone: "deny" },
      ],
      confirm: "Install and run",
      danger: true,
    });
    if (!ok) return;

    const panel = document.createElement("div");
    panel.className = "mk-up";
    panel.innerHTML = '<b></b><div class="bar"><i></i></div><p></p>';
    panel.querySelector("b").textContent = m.title || m.appId;
    const bar = panel.querySelector(".bar i");
    const note = panel.querySelector("p");
    note.textContent = "Uploading…";
    strip.replaceWith(panel);

    try {
      const r = await post(file, (f) => { bar.style.width = Math.round(f * 100) + "%"; });
      bar.style.width = "100%";

      if (window.MVApps) await window.MVApps.refresh();

      if (!r.installed) {
        /* Unpacked but not mounted. Not a failure of the upload, and saying so
           matters: the app IS on disk and the shelf below now lists it as
           available with an Install button that will work. */
        note.textContent = r.message;
        note.setAttribute("data-kind", "err");
      } else if (window.MVHost && window.MVHost.open && window.MVHost.open(r.appId) === false) {
        /* Running, and the desktop has nowhere to put it. The server refuses
           ids that collide with the Console's own, so this should be
           unreachable — but MVHost.addApp returns false and the Console
           discards it, so if it ever happens again it happens in total silence.
           Better a strange message than none. */
        note.textContent = r.appId + " is installed and running, but the desktop has no icon " +
                           "for it. It is reachable from the agent, not from the dock.";
        note.setAttribute("data-kind", "err");
      } else {
        note.textContent = r.message;
        note.setAttribute("data-kind", "ok");
        const open = document.createElement("button");
        open.type = "button";
        open.className = "act";
        open.textContent = "Open " + (m.title || r.appId);
        open.addEventListener("click", () => window.MVHost && window.MVHost.open(r.appId));
        panel.appendChild(open);
        host.observe({ verb: "install", target: r.pkg, summary: "installed " + (m.title || r.appId) + " from a .magna" });
      }
      setTimeout(render, 2600);
    } catch (e) {
      note.textContent = e.message;
      note.setAttribute("data-kind", "err");
      const again = document.createElement("button");
      again.type = "button";
      again.className = "act";
      again.textContent = "Try another file";
      again.addEventListener("click", render);
      panel.appendChild(again);
    }
  }

  function flash(strip, message, kind) {
    const t = strip.querySelector(".t span");
    if (!t) return;
    const was = t.textContent;
    t.textContent = message;
    t.style.color = kind === "err" ? "var(--fail,#FF5A52)" : "";
    setTimeout(() => { t.textContent = was; t.style.color = ""; }, 5200);
  }

  function dropStrip() {
    const strip = document.createElement("div");
    strip.className = "mk-drop";
    strip.innerHTML =
      '<span class="g">↥</span>' +
      '<span class="t"><b>Add an app</b>' +
      '<span>Drop a .magna file here, or choose one. It runs as part of the OS — install only what you trust.</span></span>' +
      '<button type="button">Choose a file…</button>' +
      '<input type="file" accept=".magna" hidden>';

    const input = strip.querySelector("input");
    strip.querySelector("button").addEventListener("click", () => input.click());
    input.addEventListener("change", () => { if (input.files[0]) addApp(input.files[0], strip); });

    /* Listen on the whole window so dropping anywhere works, while the target
       people aim at stays in one place. */
    const over = (e) => { e.preventDefault(); strip.setAttribute("data-drag", "1"); };
    const off = () => strip.removeAttribute("data-drag");
    root.addEventListener("dragover", over);
    root.addEventListener("dragleave", off);
    root.addEventListener("drop", (e) => {
      e.preventDefault(); off();
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) addApp(f, strip);
    });
    return strip;
  }

  async function renderApps(grid) {
    /* The shelf is not a grid; drop the class the other tabs use. */
    grid.className = "";
    const { items } = await host.invoke("list");
    const shown = items.filter((i) => match(i.name, i.pkg, i.description, i.category));

    const running = items.filter((i) => i.state === "running").length;
    const pending = items.filter((i) => i.state === "needs-restart").length;
    setCount(running + " running" + (pending ? " · " + pending + " awaiting restart" : "") +
             " · " + items.length + " in this workspace");

    grid.appendChild(dropStrip());

    if (!shown.length) { grid.appendChild(empty("No apps match that search.")); return; }

    /* Only feature when browsing. A hero over search results is noise. */
    if (!query) {
      const f = feature(items);
      if (f.item) {
        const hero = document.createElement("div");
        hero.className = "mk-hero";
        const k = document.createElement("p");
        k.className = "k";
        k.textContent = f.item.state === "available" ? "Available to install"
                      : f.item.state === "needs-restart" ? "Waiting on a restart" : "Most capable";
        const h = document.createElement("h4");
        h.textContent = f.item.name;
        const d = document.createElement("p");
        d.textContent = f.item.description || f.item.tagline;
        hero.appendChild(k);
        hero.appendChild(h);
        hero.appendChild(d);

        const row = document.createElement("div");
        row.className = "row";
        const note = document.createElement("span");
        note.className = "mk-note";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = f.item.inProfile ? "rm" : "go";
        btn.textContent = f.item.inProfile ? "Remove" : "Install";
        btn.addEventListener("click", () => act(f.item, f.item.inProfile ? "remove" : "install", note, btn));
        const sc = document.createElement("span");
        sc.className = "mk-scopes";
        sc.innerHTML = "<b>Grants</b> " + ((f.item.permissions.grant || []).join(", ") || "nothing") +
                       " · <b>Refuses</b> " + ((f.item.permissions.deny || []).join(", ") || "nothing");
        row.appendChild(btn);
        row.appendChild(sc);
        row.appendChild(note);
        hero.appendChild(row);

        const why = document.createElement("p");
        why.className = "mk-why";
        why.textContent = "Featured because: " + f.why;
        hero.appendChild(why);
        grid.appendChild(hero);
      }
    }

    /* Rows by category, ordered so the shelf a person is most likely to act on
       sits first rather than wherever the alphabet put it. */
    /* Every category that actually ships. "Build" and "Connect" were missing,
       so API Studio, Workflow and Mail scored 99 and sorted after "Other" — a
       shelf ordering that put the empty catch-all above real apps. */
    const ORDER = ["Work with the agent", "Build", "Connect", "See what happened", "System", "Other"];
    const byCat = new Map();
    for (const i of shown) {
      if (!byCat.has(i.category)) byCat.set(i.category, []);
      byCat.get(i.category).push(i);
    }
    const cats = [...byCat.keys()].sort((a, b) => {
      const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });

    for (const cat of cats) {
      const list = byCat.get(cat).sort((a, b) => a.name.localeCompare(b.name));
      const head = document.createElement("div");
      head.className = "mk-shelf-h";
      const h5 = document.createElement("h5");
      h5.textContent = cat;
      const n = document.createElement("span");
      n.textContent = list.length + (list.length === 1 ? " app" : " apps");
      head.appendChild(h5);
      head.appendChild(n);
      grid.appendChild(head);

      const shelf = document.createElement("div");
      shelf.className = "mk-shelf";
      for (const i of list) shelf.appendChild(tile(i));
      grid.appendChild(shelf);
    }
  }

  /* ---- Skills ------------------------------------------------------------
     This tab is empty in this profile, and getting the empty state right is the
     entire job.

     It used to say: "No skills are registered. Skills come from the filesystem
     skill provider — add a SKILL.md under a skills directory the harness
     scans." Every clause of that is advice for a problem this deployment does
     not have. The registry IS mounted, discovery DOES run, and it finds nothing
     because `skill-filesystem` — the provider that reads SKILL.md off disk — is
     not composed here at all. So the file that sentence tells you to write
     would sit on disk with nothing looking at it, and you would be left
     debugging your own directory layout to explain a decision somebody made in
     the composition. Sending a reader after a phantom is worse than saying
     nothing.

     Three outcomes, three different things drawn:
       available && length  the catalogue
       available && empty   a composition choice, said in one sentence
       !available           the registry itself is not mounted
       error                a real failure, and it looks like one */
  async function renderSkills(grid) {
    const r = await host.invoke("skills");

    if (r.error) {
      explain(grid,
        "The skill catalogue could not be read.",
        "This is a failure rather than an absence — the registry is mounted and the read itself raised, so an empty tab here would be the error's shape and would say nothing about whether skills exist.",
        r.error, "broke");
      return;
    }

    if (!r.available) {
      explain(grid,
        "Skills are not part of this deployment.",
        "The skill registry is not composed in this profile at all, so there is no catalogue to be empty — nothing can register a skill and nothing can load one.",
        "ctx.skills · not mounted");
      return;
    }

    const skills = r.skills || [];
    if (!skills.length) {
      /* The sentence this whole tab exists for. */
      explain(grid,
        "No skills are configured.",
        "Skills come from a provider this profile does not compose — skill-filesystem, the one that reads SKILL.md files off disk — so the registry is mounted and discovery ran and found nothing, which is a choice about what this deployment loads rather than a fault to go and fix.",
        "@deepseek-ai/dsh-skill-filesystem · not in this composition");
      return;
    }

    const shown = skills.filter((s) => match(s.name, s.description, s.provider));
    setCount(skills.length + (skills.length === 1 ? " skill" : " skills"));
    if (!shown.length) { grid.appendChild(empty("No skills match that search.")); return; }
    for (const s of shown) {
      grid.appendChild(card({
        name: s.name,
        /* The provider, where the Apps tab puts the publisher. Which provider
           won a skill name is the first thing you need when two disagree — and
           it is the same field the empty state is about, so a populated tab and
           an empty one are talking about the same thing. No `meta` row: the
           name IS the id here, and printing it twice is not identification. */
        publisher: s.provider || "",
        description: s.description || "",
        status: "loaded",
        installed: true,
      }));
    }
  }

  /* ---- Agents ------------------------------------------------------------
     Providers, not children. `ctx.subagents` is a named-provider registry —
     several coexist, a delegation names one — so what belongs on a marketplace
     tab is the registered transports and what each supports, which is stable
     and tells you what the agent CAN do. The running children are a live list
     and Task Manager already owns it; showing them here would make the tab
     empty whenever nothing happened to be delegating, which reads as "you have
     no way to delegate" and is a different and false statement. */
  const CAPS = [
    ["outputSchema", "structured output"],
    ["depthLimit", "depth cap"],
    ["toolFilter", "tool scoping"],
    ["persona", "persona"],
  ];

  async function renderSubagents(grid) {
    const r = await host.invoke("subagents");

    if (r.error) {
      explain(grid,
        "The delegation providers could not be read.",
        "This is a failure rather than an absence — the seam is mounted and the read itself raised, so an empty list here would be the error's shape and not the registry's.",
        r.error, "broke");
      return;
    }

    if (!r.available) {
      explain(grid,
        "Delegation is not part of this deployment.",
        "The subagent seam is not composed in this profile, so the agent has no way to start a child at all and the subagent tools have nothing to dispatch to.",
        "ctx.subagents · not mounted");
      return;
    }

    const providers = r.providers || [];
    if (!providers.length) {
      explain(grid,
        "No delegation providers are registered.",
        "The seam is mounted but nothing has registered a transport under a name, and a provider is the thing that actually runs a child — so a subagent tool call would be accepted and then have nowhere to start one.",
        "ctx.subagents.list() · empty");
      return;
    }

    const shown = providers.filter((p) => match(p.name, p.inheritsParentContext ? "inherits history" : "fresh"));
    setCount(providers.length + (providers.length === 1 ? " provider" : " providers"));
    if (!shown.length) { grid.appendChild(empty("No providers match that search.")); return; }

    for (const p of shown) {
      const c = card({
        name: p.name,
        publisher: p.continuable ? "one-shot · continuable" : "one-shot only",
        meta: "subagent provider",
        /* Read straight off the provider rather than worded per-name: this flag
           is descriptive and the .d.ts is explicit that it says nothing about
           tools or inherited authority, so the copy must not imply more. */
        description: p.inheritsParentContext
          ? "A child starts with the parent's completed-turn history in front of it."
          : "A child starts fresh — none of the parent's conversation comes with it.",
        status: "registered",
        installed: true,
      });
      /* Capabilities are checked BEFORE dispatch: a request naming one the
         provider lacks is refused outright rather than quietly downgraded, so
         these chips are the difference between a delegation that runs and one
         that is rejected. Worth the row. */
      const caps = document.createElement("div");
      caps.className = "mk-caps";
      for (const [k, label] of CAPS) {
        const s = document.createElement("span");
        s.setAttribute("data-on", String(!!(p.capabilities || {})[k]));
        s.textContent = label;
        caps.appendChild(s);
      }
      c.appendChild(caps);
      grid.appendChild(c);
    }
  }

  async function renderModels(grid) {
    const v = await window.MVDsh.rpc("llm.models", {});
    const groups = v.groups || [];
    let n = 0;
    for (const g of groups) {
      const shown = (g.models || []).filter((m) => match(m.name || m.id, g.name || g.id));
      n += shown.length;
      for (const m of shown) {
        grid.appendChild(card({
          name: m.name || m.id,
          publisher: g.name || g.id,
          meta: m.id,
          description: g.id === "ollama" ? "Runs on this machine. Nothing leaves." : "Routed through " + (g.name || g.id) + ".",
          status: g.id === "ollama" ? "local" : "remote",
          installed: g.id === "ollama",
        }));
      }
    }
    setCount(n + " models");
    if (!n) grid.appendChild(empty("No models matched."));
  }

  async function renderAutomations(grid) {
    const r = await host.invoke("automations");
    setCount("");
    if (!r.available) {
      grid.appendChild(empty(
        "The scheduler is not mounted in this profile, so there are no automations to list — which is not the same as having none. " +
        "Adding @deepseek-ai/dsh-schedule to the composition gives the agent durable after / at / every-N reminders over the session log, " +
        "and this tab will list them.",
      ));
      return;
    }
    if (!(r.entries || []).length) grid.appendChild(empty("No automations scheduled yet."));
  }

  function setCount(t) { top.querySelector("#mkCount").textContent = t; }

  async function render() {
    body.innerHTML = "";
    const grid = document.createElement("div");
    grid.className = "mk-grid";   /* renderApps clears this; the shelf is not a grid */
    body.appendChild(grid);
    try {
      if (tab === "apps") await renderApps(grid);
      else if (tab === "skills") await renderSkills(grid);
      else if (tab === "agents") await renderSubagents(grid);
      else if (tab === "models") await renderModels(grid);
      else await renderAutomations(grid);
    } catch (e) {
      grid.appendChild(empty("Could not load: " + e.message));
    }
  }

  /* No session is minted here any more. Opening the marketplace used to call
     session.create purely so two tabs could pass a sessionId to RPCs that never
     wanted one — a live agent session created as a side effect of browsing a
     catalogue, which then showed up in Task Manager. Neither listing is
     session-scoped: the skill catalogue read with no `scope` is the global
     layer, and the provider registry is deployment-wide. */

  paintTabs();
  render();

  return function unmount() {};
}
