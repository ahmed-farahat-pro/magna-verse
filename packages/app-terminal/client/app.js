/* Terminal — one live shell, not one shell per command.
 *
 * The window this replaces asked an agent to run each command with its bash
 * tool and scraped the answer out of the session log. Every command therefore
 * got a fresh process: `cd` did nothing, `export` did nothing, and a program
 * that asked a question was talking to nobody. This one holds a PTY open
 * through ctx.terminals, so the shell on the other side is the same shell it
 * was a minute ago and remembers what you told it.
 *
 * The agent session here is an OWNER, not a correspondent. The terminals seam
 * scopes every PTY to an exact live Agent, so a session has to exist for one
 * to belong to — but nothing is ever prompted through it, so no tokens are
 * spent by opening this window. The session earns its keep twice over: its cwd
 * is what the sandbox uses as the workspace root, which is what decides where
 * this shell is allowed to write.
 */

export const manifest = { id: "terminal", name: "Terminal" };

export function mount(host, root, win) {
  root.innerHTML = "";
  /* Never assign root.className: this element is the Console's own window body
     and its class is what positions it below the title bar. Styling is scoped
     by the data-mv-app attribute the OS stamps here, so no class is needed. */

  const style = document.createElement("style");
  /* Every colour carries a literal fallback. Theme variables live in the theme
     stylesheets and are undefined until one applies — a terminal whose text is
     `var(--tx)` with no fallback is a black rectangle for the first frame. */
  style.textContent = `
[data-mv-app="terminal"]{display:flex;flex-direction:column;height:100%;min-height:0;
  font-family:var(--mono, ui-monospace, SFMono-Regular, Menlo, monospace);font-size:12.5px}
[data-mv-app="terminal"] .tm-bar{flex:none;display:flex;align-items:center;gap:8px;padding:7px 11px;
  border-bottom:1px solid var(--glass-line, rgba(255,255,255,.11));
  font-family:var(--sans, system-ui, sans-serif);font-size:11.5px;color:var(--tx-3, #9aa1ad)}
[data-mv-app="terminal"] .tm-cwd{color:var(--tx-2, #c6cad2);overflow:hidden;text-overflow:ellipsis;
  white-space:nowrap;direction:rtl;text-align:left;flex:1;min-width:60px}
[data-mv-app="terminal"] .tm-pill{flex:none;padding:1px 8px;border-radius:999px;
  border:1px solid var(--glass-line, rgba(255,255,255,.11));background:var(--glass-1, rgba(255,255,255,.04));
  color:var(--tx-3, #9aa1ad)}
[data-mv-app="terminal"] .tm-pill.run{color:var(--warn, #e8b339);border-color:var(--warn, #e8b339)}
[data-mv-app="terminal"] .tm-pill.dead{color:var(--fail, #f26d6d);border-color:var(--fail, #f26d6d)}
[data-mv-app="terminal"] .tm-btn{flex:none;padding:3px 9px;border-radius:7px;cursor:pointer;
  font-family:var(--sans, system-ui, sans-serif);font-size:11.5px;
  border:1px solid var(--glass-line, rgba(255,255,255,.11));background:var(--glass-2, rgba(255,255,255,.06));
  color:var(--tx-2, #c6cad2)}
[data-mv-app="terminal"] .tm-btn:hover{background:var(--glass-3, rgba(255,255,255,.09));color:var(--tx, #fff)}
[data-mv-app="terminal"] .tm-out{flex:1;min-height:0;overflow:auto;padding:10px 12px;
  white-space:pre-wrap;overflow-wrap:anywhere;color:var(--tx-2, #c6cad2);line-height:1.45}
[data-mv-app="terminal"] .tm-note{display:block;color:var(--tx-4, #6d7480);font-style:italic;margin:2px 0}
[data-mv-app="terminal"] .tm-err{display:block;color:var(--fail, #f26d6d);margin:2px 0}
[data-mv-app="terminal"] .tm-line{flex:none;display:flex;align-items:baseline;gap:7px;padding:8px 12px;
  border-top:1px solid var(--glass-line, rgba(255,255,255,.11));background:var(--glass-1, rgba(255,255,255,.04))}
[data-mv-app="terminal"] .tm-ps{flex:none;color:var(--accent, #3b82f6)}
[data-mv-app="terminal"] .tm-in{flex:1;min-width:0;font:inherit;border:0;outline:0;background:transparent;
  color:var(--tx, #fff);padding:2px 0}
[data-mv-app="terminal"] .tm-in:disabled{color:var(--tx-4, #6d7480)}
  `;
  root.appendChild(style);

  const bar = document.createElement("div");
  bar.className = "tm-bar";
  bar.innerHTML =
    '<span class="tm-pill" id="tmState">starting</span>' +
    '<span class="tm-cwd" id="tmCwd"></span>' +
    '<button class="tm-btn" id="tmClear" type="button">Clear</button>' +
    '<button class="tm-btn" id="tmRestart" type="button">Restart</button>';

  const out = document.createElement("div");
  out.className = "tm-out";

  const line = document.createElement("div");
  line.className = "tm-line";
  line.innerHTML = '<span class="tm-ps">&rsaquo;</span>' +
    '<input class="tm-in" id="tmIn" aria-label="Terminal input" autocomplete="off" ' +
    'autocapitalize="off" autocorrect="off" spellcheck="false" disabled>';

  root.appendChild(bar);
  root.appendChild(out);
  root.appendChild(line);

  const $ = (id) => root.querySelector("#" + id);
  const input = $("tmIn");

  /* ---- the screen -------------------------------------------------------
     Raw PTY text goes in as a text node, never as HTML: the shell's output is
     whatever a command printed, and one `<img onerror>` in a filename would
     otherwise be script running in the Console's own origin. */
  function atBottom() {
    return out.scrollHeight - out.scrollTop - out.clientHeight < 24;
  }
  function follow(wasDown) {
    if (wasDown) out.scrollTop = out.scrollHeight;
  }
  function write(text) {
    if (!text) return;
    const down = atBottom();
    out.appendChild(document.createTextNode(text));
    /* The buffer is capped on the host too; this caps the DOM, which is the
       thing that gets slow first. */
    while (out.childNodes.length > 3000) out.removeChild(out.firstChild);
    follow(down);
  }
  function note(text, cls) {
    const down = atBottom();
    const s = document.createElement("span");
    s.className = cls || "tm-note";
    s.textContent = text;
    out.appendChild(s);
    follow(down);
  }

  /* ---- state ------------------------------------------------------------ */
  const winKey = "terminal:" + (win && win.id != null ? win.id : "0");
  let sessionId = null;      /* the agent session that OWNS the pty */
  let ptyId = null;          /* the pty itself */
  let cwd = "";
  let offset = 0;            /* how much of the terminal's output we have shown */
  let running = false;
  let dead = false;          /* the window went away */
  let timer = null;

  const history = [];
  let histAt = 0;

  function setState(kind, label) {
    const pill = $("tmState");
    pill.className = "tm-pill" + (kind ? " " + kind : "");
    pill.textContent = label;
  }

  /* ---- the poll ---------------------------------------------------------
     Only while a send is live. A PTY with nothing running produces nothing,
     so polling an idle shell would be a request every quarter second for the
     rest of the window's life. */
  let reading = false;
  function pump() {
    if (timer || dead || !ptyId) return;
    timer = setInterval(async () => {
      /* One read at a time. A slow round-trip would otherwise overlap the next
         tick, and two polls racing on the same offset each get half the output
         and show it in whichever order they land. */
      if (dead || reading) return;
      reading = true;
      let r;
      try {
        r = await host.invoke("read", { sessionId, id: ptyId, offset });
      } catch (e) {
        stopPump();
        /* The shell may well be fine and the desktop's link may not be, so the
           line reopens: leaving it disabled would strand a live terminal
           behind one failed poll. */
        running = false;
        input.disabled = false;
        setState("", "ready");
        note(e.message, "tm-err");
        return;
      } finally {
        reading = false;
      }
      if (dead) return;
      if (r.dropped) note("[scrollback trimmed — earlier output was dropped]");
      write(r.text);
      offset = r.offset;
      if (r.error) note(r.error, "tm-err");
      if (r.status === "exited") {
        stopPump();
        running = false;
        input.disabled = true;
        setState("dead", "exited");
        note("The shell exited. Restart opens a new one.");
        return;
      }
      if (!r.running) {
        stopPump();
        running = false;
        input.disabled = false;
        setState("", "ready");
        /* Why the wait ended, when it ended for a reason worth knowing.
           `inferred_idle` and `timeout` both mean the command may still be in
           there: the backend returns control after its own bound, and output
           produced from then until the next command is kept in the PTY's own
           scrollback rather than in this window. Saying so beats a window that
           silently stops updating. */
        if (r.waitReason === "inferred_idle" || r.waitReason === "timeout") {
          note("[the shell went quiet and control came back" +
               (r.waitReason === "timeout" ? " at the send timeout" : "") +
               " — anything it prints from here on will not appear until you run something else]");
        }
        input.focus();
      }
    }, 220);
  }
  function stopPump() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  /* ---- open ------------------------------------------------------------- */
  async function open() {
    setState("", "starting");
    input.disabled = true;
    try {
      /* The folder comes from the host: this is where the shell opens AND the
         cwd the session is created with, and the two must be the same string
         or the sandbox fences a directory the shell is not standing in. */
      cwd = (await host.invoke("home", {})).cwd;
      $("tmCwd").textContent = cwd;

      /* `agentPreset` is named because the inherited default is `cordis`, the
         preset-authoring agent. Nothing is ever prompted here, but a session
         that exists should still be the one we meant to create. */
      sessionId = await window.MVDsh.session(winKey, { cwd, agentPreset: "standard" });

      const t = await host.invoke("open", { sessionId, cwd });
      ptyId = t.id;
      offset = t.offset;
      cwd = t.cwd || cwd;
      $("tmCwd").textContent = cwd;
      write(t.text);
      /* What is claimed here is exactly what is known: where the shell
         started, and that this folder is the root the sandbox resolves
         against. Whether that root is a fence depends on the deployment's
         sandbox MODE, which this window is not told — so it does not say. */
      note("[" + t.type + " · pid " + (t.pid == null ? "?" : t.pid) +
           " · started in " + cwd + ", the session's sandbox root]");
      setState("", "ready");
      input.disabled = false;
      input.focus();
    } catch (e) {
      setState("dead", "no shell");
      note("Could not open a terminal: " + e.message, "tm-err");
      note("Restart tries again.");
    }
  }

  /* ---- send ------------------------------------------------------------- */
  async function submit() {
    if (running || !ptyId) return;
    const text = input.value;
    input.value = "";
    if (text.trim()) {
      history.push(text);
      if (history.length > 200) history.shift();
    }
    histAt = history.length;

    /* Deliberately no local echo: the PTY echoes what is typed at it, exactly
       as a terminal does, and printing it here as well would double every
       command line on screen. */
    running = true;
    input.disabled = true;
    setState("run", "running");
    try {
      /* The offset in the reply is where the terminal's output stands right
         now, and it is deliberately ignored: ours is already there, and
         adopting a number from a second source is how a window starts
         skipping the first line of every command. */
      await host.invoke("send", { sessionId, id: ptyId, text, submit: true });
      pump();
    } catch (e) {
      running = false;
      input.disabled = false;
      setState("", "ready");
      note(e.message, "tm-err");
      input.focus();
    }
  }

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); submit(); return; }
    if (e.key === "ArrowUp") {
      if (!history.length) return;
      e.preventDefault();
      histAt = Math.max(0, histAt - 1);
      input.value = history[histAt] || "";
      return;
    }
    if (e.key === "ArrowDown") {
      if (!history.length) return;
      e.preventDefault();
      histAt = Math.min(history.length, histAt + 1);
      input.value = histAt === history.length ? "" : history[histAt];
      return;
    }
    if (e.key === "l" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      out.innerHTML = "";
      return;
    }
    if (e.key === "c" && e.ctrlKey) {
      /* A real Ctrl-C would signal the foreground process group. The terminals
         seam allows exactly one live send per PTY and offers the interrupt on
         the send operation itself, which is not reachable from a browser
         through the four commands this app has — so this clears the line, the
         way a shell does when nothing is running, and says so rather than
         pretending a signal was delivered. */
      e.preventDefault();
      if (running) { note("[Ctrl-C cannot be delivered while a command holds the terminal]"); return; }
      input.value = "";
    }
  });

  $("tmClear").addEventListener("click", () => { out.innerHTML = ""; input.focus(); });

  $("tmRestart").addEventListener("click", async () => {
    stopPump();
    running = false;
    const old = ptyId;
    ptyId = null;
    if (old) { try { await host.invoke("close", { sessionId, id: old }); } catch (e) { /* already gone */ } }
    out.innerHTML = "";
    note("[restarting the shell — nothing it remembered survives]");
    open();
  });

  out.addEventListener("click", () => {
    /* Clicking the screen focuses the line, the way clicking a terminal does.
       Not when text is being selected — that would fight the copy. */
    if (!input.disabled && String(window.getSelection() || "") === "") input.focus();
  });

  open();

  return function unmount() {
    dead = true;
    stopPump();
    /* The PTY outlives the window otherwise: the registry keeps it until its
       owner agent goes away, which for a desktop session is "never". */
    if (ptyId && sessionId) {
      host.invoke("close", { sessionId, id: ptyId }).catch(() => {});
    }
  };
}
