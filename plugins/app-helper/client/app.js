/* "What can I do?" — the browser half of @magna/app-helper.
 *
 * Type a goal in your own words; get the app that does it, with a button that
 * opens it or installs it.
 *
 * The one rule that shapes this file: the model's answer is never drawn
 * directly. It is parsed for app ids, those ids are sent back to the host to be
 * matched against the real catalogue, and only what survives becomes a card. A
 * button that fails when pressed is worse than no suggestion at all.
 */

export const manifest = { id: "helper", name: "What can I do?" };

export function mount(host, root, win) {
  root.innerHTML = "";

  const style = document.createElement("style");
  /* Scoped under the attribute the OS stamps; every colour has a literal
     fallback because theme variables are undefined until a theme applies. */
  style.textContent = `
[data-mv-app="helper"]{display:flex;flex-direction:column;height:100%;min-height:0;font-size:14px}
[data-mv-app="helper"] .hl-head{flex:none;padding:18px 20px 14px;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="helper"] .hl-head h2{margin:0 0 5px;font-size:17px;font-weight:650;
  color:var(--tx, #fff);letter-spacing:-.01em}
[data-mv-app="helper"] .hl-head p{margin:0;font-size:12.5px;line-height:1.5;color:var(--tx-3, #9aa1ad)}
[data-mv-app="helper"] .hl-ask{flex:none;display:flex;gap:7px;padding:14px 20px}
[data-mv-app="helper"] .hl-ask input{flex:1;font:inherit;font-size:13.5px;padding:9px 12px;
  border-radius:9px;background:var(--glass-1, rgba(255,255,255,.04));color:var(--tx, #fff);
  border:1px solid var(--glass-line-2, rgba(255,255,255,.14))}
[data-mv-app="helper"] .hl-ask input:focus{outline:0;border-color:var(--accent, #3b82f6)}
[data-mv-app="helper"] button{min-height:34px;padding:0 14px;font:inherit;font-size:12.5px;
  border-radius:9px;cursor:pointer;border:1px solid var(--glass-line-2, rgba(255,255,255,.14));
  background:var(--glass-2, rgba(255,255,255,.06));color:var(--tx-2, #c6cad2)}
[data-mv-app="helper"] button:hover:not(:disabled){color:var(--tx, #fff);
  background:var(--glass-3, rgba(255,255,255,.10))}
[data-mv-app="helper"] button:disabled{opacity:.45;cursor:default}
[data-mv-app="helper"] button.primary{background:var(--accent, #3b82f6);border-color:transparent;color:#fff}
[data-mv-app="helper"] .hl-body{flex:1;overflow-y:auto;padding:4px 20px 20px;min-height:0}
[data-mv-app="helper"] .hl-lab{font-size:11px;text-transform:uppercase;letter-spacing:.08em;
  color:var(--tx-4, #6d7480);margin:14px 0 8px}
[data-mv-app="helper"] .hl-starters{display:flex;flex-wrap:wrap;gap:6px}
[data-mv-app="helper"] .hl-starters button{min-height:29px;padding:0 11px;font-size:12px;border-radius:20px}
[data-mv-app="helper"] .hl-card{display:flex;align-items:flex-start;gap:12px;padding:13px 14px;
  border-radius:11px;margin-bottom:8px;border:1px solid var(--glass-line, rgba(255,255,255,.11));
  background:var(--glass-1, rgba(255,255,255,.03))}
[data-mv-app="helper"] .hl-card .g{font-size:19px;line-height:1;padding-top:2px;
  color:var(--accent, #3b82f6);flex:none}
[data-mv-app="helper"] .hl-card .t{flex:1;min-width:0}
[data-mv-app="helper"] .hl-card b{display:block;font-size:13.5px;font-weight:650;
  color:var(--tx, #fff);margin-bottom:2px}
[data-mv-app="helper"] .hl-card span{font-size:12.5px;line-height:1.5;color:var(--tx-3, #9aa1ad)}
[data-mv-app="helper"] .hl-card .why{display:block;margin-top:6px;font-size:12px;
  color:var(--tx-2, #c6cad2);font-style:italic}
[data-mv-app="helper"] .hl-note{font-size:12.5px;line-height:1.55;color:var(--tx-3, #9aa1ad);
  padding:12px 14px;border-radius:10px;background:var(--glass-1, rgba(255,255,255,.03));
  border:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="helper"] .hl-tag{font-size:10px;padding:2px 7px;border-radius:20px;flex:none;
  background:var(--glass-3, rgba(255,255,255,.09));color:var(--tx-3, #9aa1ad);letter-spacing:.03em}
  `;
  root.appendChild(style);

  const head = document.createElement("div");
  head.className = "hl-head";
  const h = document.createElement("h2");
  h.textContent = "What are you trying to do?";
  const sub = document.createElement("p");
  sub.textContent = "Say it in your own words. You will get the app for it — and only apps that " +
    "actually exist here.";
  head.append(h, sub);

  const ask = document.createElement("div");
  ask.className = "hl-ask";
  const input = document.createElement("input");
  input.placeholder = "e.g. get the action items out of yesterday's meeting";
  input.setAttribute("aria-label", "What are you trying to do?");
  const go = document.createElement("button");
  go.type = "button";
  go.className = "primary";
  go.textContent = "Find it";
  ask.append(input, go);

  const body = document.createElement("div");
  body.className = "hl-body";
  root.append(head, ask, body);

  let cat = { installed: [], available: [], starters: [] };
  let busy = false;

  const el = (t, c, txt) => {
    const n = document.createElement(t);
    if (c) n.className = c;
    if (txt != null) n.textContent = txt;
    return n;
  };

  function lab(t) { body.appendChild(el("div", "hl-lab", t)); }

  /* ---- the cards --------------------------------------------------------- */

  function card(s) {
    const box = el("div", "hl-card");
    box.append(el("div", "g", s.action === "open" ? "▸" : "＋"));
    const t = el("div", "t");
    t.appendChild(el("b", null, s.name));
    t.appendChild(el("span", null, s.tagline || ""));
    if (s.why) t.appendChild(el("span", "why", s.why));
    box.appendChild(t);

    if (s.action === "open") {
      const b = el("button", "primary", "Open");
      b.type = "button";
      b.addEventListener("click", () => {
        /* The Console owns windows; the helper only asks for one. */
        if (window.MVHost && window.MVHost.open) window.MVHost.open(s.id);
        else if (host.open) host.open(s.id);
        host.observe({ verb: "open", target: s.id, summary: "opened " + s.name + " from the helper" });
      });
      box.appendChild(b);
    } else if (s.action === "install") {
      const b = el("button", null, "Install");
      b.type = "button";
      b.addEventListener("click", async () => {
        b.disabled = true;
        b.textContent = "Installing…";
        try {
          await host.invokeApp("market", "install", { target: s.target || s.pkg });
          /* Installing adds a row to the profile; the running process keeps the
             tree it booted with. Saying "Installed" here would send someone
             looking for an icon that is not there until the next boot. */
          b.remove();
          box.appendChild(el("span", "hl-tag", "restart to load"));
          host.observe({ verb: "install", target: s.id, summary: "installed " + s.name + " from the helper" });
        } catch (e) {
          b.disabled = false;
          b.textContent = "Install";
          t.appendChild(el("span", "why", e.message));
        }
      });
      box.appendChild(b);
    } else {
      /* Installed in the profile but not yet mounted. Saying "install" here
         would be a second install that changes nothing. */
      box.appendChild(el("span", "hl-tag", "restart to load"));
    }
    return box;
  }

  /* ---- the model ---------------------------------------------------------
     It is given the real catalogue and asked for ids from it. Everything it
     returns goes back to the host to be matched; anything unmatched is dropped
     rather than drawn. */

  function promptFor(goal) {
    const list = [
      ...cat.installed.map((a) => `${a.id} — ${a.name}: ${a.tagline}`),
      ...cat.available.map((a) => `${a.id} — ${a.name}: ${a.tagline} (not installed)`),
    ].join("\n");
    return (
      "A person using a desktop says they want to: \"" + goal + "\"\n\n" +
      "These are the ONLY apps that exist on this desktop:\n" + list + "\n\n" +
      "Reply with JSON and nothing else:\n" +
      '{"picks":[{"id":"<an id from the list above>","why":"<one short sentence, addressed to them>"}]}\n\n' +
      "Rules: at most three picks, best first. Use ONLY ids from the list. " +
      "If nothing on the list fits, reply {\"picks\":[]} — do not invent an app."
    );
  }

  /**
   * Pull `picks` out of whatever came back.
   *
   * Small local models wrap JSON in prose or a code fence, so the fence is
   * tried first and a bare object second — the same reading the Code app needs
   * for the same reason.
   */
  function parsePicks(text) {
    const blocks = [];
    const fence = /```(?:json)?\s*([\s\S]*?)```/g;
    let m;
    while ((m = fence.exec(text))) blocks.push(m[1]);
    if (!blocks.length) {
      const a = text.indexOf("{"), b = text.lastIndexOf("}");
      if (a >= 0 && b > a) blocks.push(text.slice(a, b + 1));
    }
    for (const raw of blocks) {
      try {
        const o = JSON.parse(raw.trim());
        if (Array.isArray(o.picks)) return o.picks;
      } catch { /* try the next block */ }
    }
    return null;
  }

  async function findIt(goal) {
    if (!goal.trim() || busy) return;
    busy = true;
    go.disabled = true;
    body.innerHTML = "";
    lab("Looking");
    const thinking = el("div", "hl-note", "Asking " +
      ((window.MVDsh && MVDsh.model && MVDsh.model.label) || "the model") + "…");
    body.appendChild(thinking);

    /* Keyword fallback first, so there is always an answer even if the model
       is unreachable, out of credits, or returns prose. */
    const fallback = matchStarters(goal);

    if (!window.MVDsh || !window.MVDsh.send) { showFallback(fallback, "No model is connected."); return; }

    const sink = document.createElement("div");
    try {
      await MVDsh.send("helper:" + (win && win.id ? win.id : 0), promptFor(goal), sink, async (reason) => {
        if (reason && reason.kind === "error") {
          showFallback(fallback, (reason.error && reason.error.message) || "The model could not be reached.");
          return;
        }
        const picks = parsePicks(sink.textContent || "");
        if (!picks) { showFallback(fallback, "The model did not answer in a usable shape."); return; }
        if (!picks.length) { showFallback(fallback, "The model found nothing on this desktop for that."); return; }
        let resolved = [];
        try {
          const r = await host.invoke("resolve", { ids: picks.map((p) => p.id) });
          resolved = r.suggestions || [];
        } catch { /* fall through to the fallback */ }
        const why = new Map(picks.map((p) => [String(p.id), p.why]));
        for (const s of resolved) s.why = why.get(s.id) || "";
        if (!resolved.length) { showFallback(fallback, "The model named apps that are not on this desktop."); return; }
        render(resolved, null);
      }, null, {
        /* `minimal` composes two tools; `standard` composes a few dozen. This
           question needs none of them — it wants one JSON object back. A small
           local model handed the full catalogue routinely answers with a tool
           call and no text, which reads here as "the helper is broken". */
        agentPreset: "minimal",
      });
    } catch (e) {
      showFallback(fallback, e.message);
    }
  }

  function showFallback(list, why) {
    render(list, why);
  }

  function render(list, note) {
    busy = false;
    go.disabled = false;
    body.innerHTML = "";
    if (note) {
      lab("Best guess");
      const n = el("div", "hl-note", note + " These are matched on the words you used instead.");
      body.appendChild(n);
    } else {
      lab("Try this");
    }
    if (!list.length) {
      body.appendChild(el("div", "hl-note",
        "Nothing here does that yet. The Marketplace lists everything that can be installed."));
      drawStarters();
      return;
    }
    for (const s of list) body.appendChild(card(s));
    drawStarters();
  }

  /** Word overlap against the starter goals. Crude, and never wrong about
      whether an app exists — which is the property that matters. */
  function matchStarters(goal) {
    const words = goal.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
    const scored = (cat.starters || []).map((s) => {
      const hay = s.say.toLowerCase();
      return { s, n: words.filter((w) => hay.indexOf(w) >= 0).length };
    }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3);
    const byId = new Map(cat.installed.map((a) => [a.id, a]));
    return scored.map((x) => {
      const a = byId.get(x.s.app);
      return a
        ? { id: a.id, name: a.name, tagline: a.tagline || "", action: "open", why: x.s.say }
        : null;
    }).filter(Boolean);
  }

  function drawStarters() {
    lab("Or start with one of these");
    const wrap = el("div", "hl-starters");
    const byId = new Map(cat.installed.map((a) => [a.id, a]));
    for (const s of (cat.starters || [])) {
      if (!byId.has(s.app)) continue;      /* never offer what is not installed */
      const b = el("button", null, s.say);
      b.type = "button";
      b.addEventListener("click", () => { input.value = s.say; findIt(s.say); });
      wrap.appendChild(b);
    }
    body.appendChild(wrap);
  }

  go.addEventListener("click", () => findIt(input.value));
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") findIt(input.value); });

  host.invoke("catalogue").then((c) => {
    cat = c;
    body.innerHTML = "";
    const n = el("div", "hl-note",
      cat.installed.length + " apps are installed here" +
      (cat.available.length ? ", and " + cat.available.length + " more can be installed." : "."));
    lab("This desktop");
    body.appendChild(n);
    drawStarters();
  }).catch((e) => {
    body.appendChild(el("div", "hl-note", "Could not read the app list: " + e.message));
  });

  return function unmount() { /* no timers, no listeners outside root */ };
}
