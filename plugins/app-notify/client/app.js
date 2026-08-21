/* Notifications — the browser half.
 *
 * Two headings, and the split between them is the point:
 *
 *   Waiting on you   something is BLOCKED until you press a button. An agent is
 *                    holding a promise open; a workflow step is paused.
 *   Recent           something happened, or is true, and you may want to know.
 *
 * Nothing lands in the first heading unless pressing the button actually
 * resolves something. That rule is what the panel this replaces broke, and once
 * broken the heading is worthless — people learn that "waiting on you" means
 * "decorative" and then miss the one that was real.
 *
 * Live errors arrive on the session socket rather than by polling, because a
 * failed turn IS an event and has a moment. Everything else is a state and is
 * polled — see the module comment in lib/index.js.
 */

export const manifest = { id: "notify", name: "Notifications" };

export function mount(host, root, win) {
  root.innerHTML = "";

  const style = document.createElement("style");
  /* Scoped under the OS's own attribute, and every colour carries a literal
     fallback — theme variables are undefined until a theme applies, and this
     panel can be open across a theme change. */
  style.textContent = `
[data-mv-app="notify"]{display:flex;flex-direction:column;height:100%;min-height:0;font-size:14px}
[data-mv-app="notify"] .nf-head{flex:none;display:flex;align-items:center;gap:10px;padding:13px 16px;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="notify"] .nf-head b{font-size:14px;font-weight:650;color:var(--tx, #fff)}
[data-mv-app="notify"] .nf-head .n{font-size:11px;font-family:ui-monospace,Menlo,monospace;
  padding:2px 7px;border-radius:20px;background:var(--accent, #3b82f6);color:#fff}
[data-mv-app="notify"] .nf-head .sp{margin-left:auto}
[data-mv-app="notify"] .nf-head button{min-height:26px;padding:0 10px;font:inherit;font-size:11.5px;
  border-radius:7px;cursor:pointer;border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  background:transparent;color:var(--tx-3, #9aa1ad)}
[data-mv-app="notify"] .nf-head button:hover{color:var(--tx, #fff);background:var(--glass-2, rgba(255,255,255,.06))}
[data-mv-app="notify"] .nf-body{flex:1;overflow-y:auto;padding:4px 0 16px;min-height:0}
[data-mv-app="notify"] .nf-sec{font-size:10px;text-transform:uppercase;letter-spacing:.1em;
  color:var(--tx-4, #6d7480);padding:14px 16px 7px}
[data-mv-app="notify"] .nf-card{margin:0 12px 8px;padding:12px 14px;border-radius:11px;
  border:1px solid var(--glass-line, rgba(255,255,255,.11));background:var(--glass-1, rgba(255,255,255,.03))}
[data-mv-app="notify"] .nf-card.wait{border-left:3px solid var(--public, #E0A33C)}
[data-mv-app="notify"] .nf-card.fail{border-left:3px solid var(--fail, #FF5A52)}
[data-mv-app="notify"] .nf-card.late{border-left:3px solid var(--fail, #FF5A52)}
[data-mv-app="notify"] .nf-card.due{border-left:3px solid var(--public, #E0A33C)}
[data-mv-app="notify"] .nf-card b{display:block;font-size:13px;font-weight:640;color:var(--tx, #fff);
  margin-bottom:3px;line-height:1.35}
[data-mv-app="notify"] .nf-card p{margin:0;font-size:12.5px;line-height:1.5;color:var(--tx-3, #9aa1ad);
  overflow-wrap:anywhere}
[data-mv-app="notify"] .nf-card .meta{display:flex;align-items:center;gap:7px;margin-top:7px;
  font-size:10.5px;color:var(--tx-4, #6d7480)}
[data-mv-app="notify"] .nf-card .meta .src{font-family:ui-monospace,Menlo,monospace}
[data-mv-app="notify"] .nf-acts{display:flex;gap:7px;margin-top:10px}
[data-mv-app="notify"] .nf-acts button{min-height:30px;padding:0 13px;font:inherit;font-size:12px;
  border-radius:8px;cursor:pointer;border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  background:transparent;color:var(--tx-2, #c6cad2)}
[data-mv-app="notify"] .nf-acts button.go{background:var(--accent, #3b82f6);border-color:transparent;color:#fff}
[data-mv-app="notify"] .nf-acts button:hover:not(:disabled){filter:brightness(1.12)}
[data-mv-app="notify"] .nf-acts button:disabled{opacity:.5;cursor:default}
[data-mv-app="notify"] .nf-empty{padding:26px 18px;font-size:13px;line-height:1.6;color:var(--tx-3, #9aa1ad)}
[data-mv-app="notify"] .nf-src{padding:12px 16px 0;margin-top:8px;
  border-top:1px solid var(--glass-line, rgba(255,255,255,.09))}
[data-mv-app="notify"] .nf-src ul{list-style:none;margin:7px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:5px}
[data-mv-app="notify"] .nf-src li{font-size:10.5px;font-family:ui-monospace,Menlo,monospace;
  padding:2px 8px;border-radius:20px;border:1px solid var(--glass-line, rgba(255,255,255,.1));
  color:var(--tx-4, #6d7480)}
[data-mv-app="notify"] .nf-src li[data-s="error"]{color:var(--fail, #FF5A52);border-color:currentColor}
[data-mv-app="notify"] .nf-src li[data-s="off"]{color:var(--tx-4, #6d7480)}
[data-mv-app="notify"] .nf-src li[data-s="ok"]{color:var(--private, #3FCF95);border-color:currentColor}
  `;
  root.appendChild(style);

  const head = document.createElement("div");
  head.className = "nf-head";
  head.innerHTML = '<b>Notifications</b><span class="n" hidden></span><span class="sp"></span>' +
                   '<button data-refresh>Refresh</button>';
  const body = document.createElement("div");
  body.className = "nf-body";
  body.innerHTML = '<p class="nf-empty">Reading&hellip;</p>';
  root.append(head, body);

  /* Errors seen on the session socket. Kept here rather than sent to the host:
     a failed turn is a fact about THIS browser's session, and the next tab over
     has no business seeing it. */
  const liveErrors = [];
  let feed = null;
  let timer = null;
  let stopped = false;

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function ago(t) {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return s + "s ago";
    if (s < 3600) return Math.round(s / 60) + "m ago";
    if (s < 86400) return Math.round(s / 3600) + "h ago";
    return Math.round(s / 86400) + "d ago";
  }

  function card(n, waiting) {
    const acts = waiting
      ? '<div class="nf-acts">' +
          '<button class="go" data-yes="' + esc(n.id) + '">' + esc(n.yes || "Approve") + '</button>' +
          '<button data-no="' + esc(n.id) + '">' + esc(n.no || "Reject") + '</button>' +
        '</div>'
      : (n.open ? '<div class="nf-acts"><button data-open="' + esc(n.open) + '">Open</button></div>' : "");
    return '<div class="nf-card ' + (waiting ? "wait" : esc(n.kind || "")) + '">' +
      '<b>' + esc(n.title) + '</b>' +
      (n.body ? '<p>' + esc(n.body) + '</p>' : "") +
      '<div class="meta"><span class="src">' + esc(n.source || "") + '</span><span>&middot;</span>' +
      '<span>' + ago(n.at || Date.now()) + '</span></div>' + acts +
    '</div>';
  }

  function render() {
    if (!feed) return;
    const waiting = feed.waiting || [];
    const notes = [...liveErrors, ...(feed.notes || [])].sort((a, b) => b.at - a.at);

    const badge = head.querySelector(".n");
    badge.hidden = !waiting.length;
    badge.textContent = waiting.length;

    let html = "";
    if (waiting.length) {
      html += '<div class="nf-sec">Waiting on you</div>' + waiting.map((w) => card(w, true)).join("");
    }
    html += '<div class="nf-sec">Recent</div>';
    html += notes.length
      ? notes.map((n) => card(n, false)).join("")
      : '<p class="nf-empty">' +
        (waiting.length
          ? "Nothing else to report."
          : "Nothing is waiting on you, and nothing has gone wrong. " +
            "This panel fills from the apps below as they have something to say.") +
        '</p>';

    /* Which sources answered. Without this, an empty panel is ambiguous between
       "all clear" and "four things are broken and silent". */
    if (feed.sources && feed.sources.length) {
      html += '<div class="nf-src"><div class="nf-sec" style="padding:0">Sources</div><ul>' +
        feed.sources.map((s) =>
          '<li data-s="' + esc(s.status) + '" title="' + esc(s.detail || s.status) + '">' +
          esc(s.label) + (s.status === "off" ? " · off" : s.status === "error" ? " · error" : "") +
          '</li>').join("") + '</ul></div>';
    }
    body.innerHTML = html;
  }

  async function load() {
    try {
      feed = await host.invoke("feed");
      render();
    } catch (e) {
      body.innerHTML = '<p class="nf-empty">Could not read notifications: ' + esc(e.message) + '</p>';
    }
  }

  async function decide(id, allow) {
    const item = (feed.waiting || []).find((w) => w.id === id);
    if (!item || !item.act) return;
    body.querySelectorAll("[data-yes], [data-no]").forEach((b) => { b.disabled = true; });
    try {
      await host.invoke("act", {
        appId: item.act.appId,
        command: item.act.command,
        args: allow ? item.act.yes : item.act.no,
      });
      host.observe({
        verb: "run", target: item.act.appId,
        summary: (allow ? "approved" : "rejected") + " " + item.title.toLowerCase(),
      });
    } catch (e) {
      /* A decision that failed must not vanish from the list — the thing is
         still blocked, and silently dropping it is how something waits forever. */
      body.insertAdjacentHTML("afterbegin",
        '<p class="nf-empty" style="color:var(--fail,#FF5A52)">' + esc(e.message) + '</p>');
    }
    await load();
  }

  body.addEventListener("click", (e) => {
    const yes = e.target.closest("[data-yes]");
    if (yes) return decide(yes.getAttribute("data-yes"), true);
    const no = e.target.closest("[data-no]");
    if (no) return decide(no.getAttribute("data-no"), false);
    const open = e.target.closest("[data-open]");
    if (open) {
      const id = open.getAttribute("data-open");
      if (window.MVHost && MVHost.open) MVHost.open(id);
    }
  });
  head.querySelector("[data-refresh]").addEventListener("click", load);

  /* ---- the push half ------------------------------------------------------
     A turn that failed has a moment, so it arrives as an event rather than
     being discovered by a poll thirty seconds later. */
  let offSocket = null;
  if (window.MVDsh && MVDsh.on) {
    offSocket = MVDsh.on((kind, p) => {
      if (kind !== "session/event" || !p.event) return;
      const e = p.event;
      if (e.type === "turn/end") {
        const r = (e.data || {}).reason || {};
        if (r.kind !== "error") return;
        liveErrors.unshift({
          id: "err:" + Date.now(), kind: "fail", source: "Agent",
          title: "A turn failed",
          body: (r.error && r.error.message) || "the turn ended in an error",
          at: Date.now(),
        });
        liveErrors.length = Math.min(liveErrors.length, 20);
        render();
      }
    });
  }

  load();
  /* Ten seconds: fast enough that a pending write does not sit unnoticed, slow
     enough that seven upstream reads per tick is not a load pattern. Paused
     while the tab is hidden, because polling a panel nobody is looking at is
     the definition of waste. */
  function tick() {
    if (stopped) return;
    if (!document.hidden) load();
    timer = setTimeout(tick, 10000);
  }
  timer = setTimeout(tick, 10000);

  return function unmount() {
    stopped = true;
    clearTimeout(timer);
    if (offSocket) offSocket();
  };
}
