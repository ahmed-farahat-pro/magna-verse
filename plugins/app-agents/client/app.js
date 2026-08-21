/* Task Manager — the browser half of @magna/app-agents.
 *
 * One table, one command, no state worth keeping. Every cell is a number the
 * host measured this second: the rows are the live agent registry and the
 * counts come off the token meter. There is no cost column because nothing
 * downstream of the meter knows what a token costs — see lib/index.js.
 *
 * The empty table is the interesting case. Most of the time no agent is
 * running, and this window says so in a full sentence rather than showing a
 * spinner or a stale row. "Nothing is running" is an answer.
 */

export const manifest = { id: "agents", name: "Task Manager" };

export function mount(host, root) {
  root.innerHTML = "";
  /* Never assign root.className: this element is the Console's own window
     body and its class is what positions it below the title bar. Assigning
     wipes it and the app draws over the titlebar. Styling is scoped by the
     data-mv-app attribute the OS stamps here, so no class is needed. */

  const style = document.createElement("style");
  /* Every colour carries a literal fallback. The theme variables come from the
     Console's theme stylesheets, which are undefined until a theme applies —
     var(--tx-2) alone renders as inherited-or-nothing during that window, and
     this app is often the first thing opened after a boot. */
  style.textContent = `
[data-mv-app="agents"]{height:100%;display:flex;flex-direction:column;font-size:13px;overflow:hidden}
[data-mv-app="agents"] .ag-bar{flex:none;display:flex;align-items:baseline;gap:10px;padding:9px 14px;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));color:var(--tx-3, #9aa1ad);font-size:11.5px}
[data-mv-app="agents"] .ag-bar b{color:var(--tx, #fff);font-size:12.5px;font-weight:650}
[data-mv-app="agents"] .ag-body{flex:1;overflow:auto}
[data-mv-app="agents"] table{border-collapse:collapse;width:100%;font-size:12.5px}
[data-mv-app="agents"] th{position:sticky;top:0;background:var(--glass-2, rgba(255,255,255,.06));
  color:var(--tx-4, #6d7480);font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;font-weight:650;
  text-align:left;padding:7px 12px;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11))}
[data-mv-app="agents"] th.n,[data-mv-app="agents"] td.n{text-align:right}
[data-mv-app="agents"] td{padding:7px 12px;border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));
  color:var(--tx-2, #c6cad2);white-space:nowrap}
[data-mv-app="agents"] td.id{font-family:var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);color:var(--tx, #fff)}
[data-mv-app="agents"] td.n{font-family:var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-variant-numeric:tabular-nums;color:var(--tx-3, #9aa1ad)}
[data-mv-app="agents"] td.n.total{color:var(--tx, #fff)}
[data-mv-app="agents"] td.none{color:var(--tx-4, #6d7480)}
[data-mv-app="agents"] .dot{display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:6px;
  background:var(--tx-4, #6d7480);vertical-align:middle}
[data-mv-app="agents"] .dot[data-s="running"]{background:var(--private, #3FCF95)}
[data-mv-app="agents"] .kind{font-size:10.5px;color:var(--tx-4, #6d7480)}
[data-mv-app="agents"] .ag-note{color:var(--tx-4, #6d7480);padding:26px 16px;max-width:56ch;line-height:1.7}
[data-mv-app="agents"] .ag-note b{display:block;color:var(--tx-2, #c6cad2);font-weight:600;margin-bottom:5px}
  `;
  root.appendChild(style);

  const bar = document.createElement("div");
  bar.className = "ag-bar";
  const body = document.createElement("div");
  body.className = "ag-body";
  root.appendChild(bar);
  root.appendChild(body);

  const num = (n) => Number(n || 0).toLocaleString();
  const clock = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  /* Session ids are long and their middle carries no information a person
     reads. Both ends are kept — the prefix says what kind of id it is, the
     suffix is what distinguishes two of them — and the full id stays on the
     cell's title so it can still be copied out. */
  const short = (id) => (String(id).length > 18 ? String(id).slice(0, 8) + "…" + String(id).slice(-6) : String(id));

  function paint(data) {
    const list = data.agents || [];
    bar.innerHTML = "";
    const b = document.createElement("b");
    b.textContent = list.length === 1 ? "1 agent" : list.length + " agents";
    const when = document.createElement("span");
    when.textContent = "measured " + clock(data.at);
    bar.appendChild(b);
    bar.appendChild(when);

    if (!list.length) {
      /* Not an error, not a loading state. Agents exist while a turn is in
         flight; between turns there are none, and that is the common case. */
      body.innerHTML = "";
      const p = document.createElement("p");
      p.className = "ag-note";
      const t = document.createElement("b");
      t.textContent = "No agents running.";
      p.appendChild(t);
      p.appendChild(document.createTextNode(
        "That is the usual state. An agent appears here while it is working on a turn " +
        "and leaves when the turn ends, so this table is empty far more often than not.",
      ));
      body.appendChild(p);
      return;
    }

    const table = document.createElement("table");
    const head = document.createElement("tr");
    for (const [label, cls] of [["Agent", ""], ["Status", ""], ["Kind", ""],
                                ["Input", "n"], ["Output", "n"], ["Cached", "n"], ["Tokens", "n"]]) {
      const th = document.createElement("th");
      if (cls) th.className = cls;
      th.textContent = label;
      head.appendChild(th);
    }
    table.appendChild(head);

    for (const a of list) {
      const tr = document.createElement("tr");

      const id = document.createElement("td");
      id.className = "id";
      id.textContent = short(a.id);
      id.title = a.id;
      tr.appendChild(id);

      const st = document.createElement("td");
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.setAttribute("data-s", a.status);
      st.appendChild(dot);
      st.appendChild(document.createTextNode(a.status));
      tr.appendChild(st);

      const kind = document.createElement("td");
      kind.className = "kind";
      /* root vs child is the one structural fact the registry gives us, and it
         is the difference between "the session you are talking to" and "a
         subagent something else spawned". Worth a column. */
      kind.textContent = a.root ? "root" : "child";
      tr.appendChild(kind);

      const cells = a.tokens
        ? [["n", num(a.tokens.input)], ["n", num(a.tokens.output)],
           ["n", num(a.tokens.cacheRead + a.tokens.cacheWrite)], ["n total", num(a.tokens.total)]]
        /* The meter could not resolve this session. An em dash, never a zero:
           unknown and none are different answers and only one of them is true. */
        : [["n none", "—"], ["n none", "—"], ["n none", "—"], ["n none", "—"]];
      for (const [cls, text] of cells) {
        const td = document.createElement("td");
        td.className = cls;
        td.textContent = text;
        if (a.unmeasured) td.title = "Not measured: " + a.unmeasured;
        tr.appendChild(td);
      }

      table.appendChild(tr);
    }

    body.innerHTML = "";
    body.appendChild(table);
  }

  function fail(message) {
    bar.textContent = "";
    body.innerHTML = "";
    const p = document.createElement("p");
    p.className = "ag-note";
    const t = document.createElement("b");
    /* Reserved for a real failure — the agents seam missing from the profile,
       or the command bus refusing. An empty table never lands here. */
    t.textContent = "Could not read what is running.";
    p.appendChild(t);
    p.appendChild(document.createTextNode(message));
    body.appendChild(p);
  }

  async function refresh() {
    paint(await host.invoke("list"));
  }

  /* Two seconds, matching Docs. `list` is declared readOnly on the host, so
     polling it costs nothing in the journal. The interval self-checks as well
     as being cleared on unmount: the check is what stops a window torn down by
     a route the OS did not call unmount for. */
  const timer = setInterval(() => {
    if (!document.body.contains(root)) { clearInterval(timer); return; }
    refresh().catch((e) => fail(e.message));
  }, 2000);

  refresh().catch((e) => fail(e.message));

  return function unmount() { clearInterval(timer); };
}
