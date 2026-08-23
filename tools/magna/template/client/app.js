/**
 * __APP_TITLE__ — the browser half.
 *
 * Served straight from your package directory at
 * /desktop/plugins/__APP_ID__/app.js. Nothing bundles it, nothing transpiles
 * it: the file the desktop runs is the file you wrote. That is why there is no
 * build step, and why `import` here means a relative path or nothing.
 */

export const manifest = { id: "__APP_ID__", name: "__APP_TITLE__" };

/**
 * @param host  {appId, invoke, invokeApp, confirm, observe}
 * @param root  the window body. Do NOT set root.className — it belongs to the
 *              Console. Scope your CSS to [data-mv-app="__APP_ID__"], which the
 *              OS stamps on this element for exactly that reason.
 * @param win   the Console window object
 * @returns an unmount function, or nothing. Return one if you start anything —
 *          an interval that survives unmount is the most common defect in a
 *          browser half, and removing the app is the only way to notice.
 */
export function mount(host, root, win) {
  const style = document.createElement("style");
  style.textContent = `
    [data-mv-app="__APP_ID__"] .ex-wrap { padding: 18px; display: flex; flex-direction: column; gap: 12px;
      height: 100%; box-sizing: border-box; color: var(--tx, #E6E8EC); font-size: 13.5px; }
    [data-mv-app="__APP_ID__"] .ex-row { display: flex; gap: 8px; }
    [data-mv-app="__APP_ID__"] .ex-row input { flex: 1; height: 34px; padding: 0 10px; border-radius: 8px;
      background: var(--glass-3, rgba(255,255,255,.06)); color: inherit; font: inherit;
      border: 1px solid var(--glass-line-2, rgba(255,255,255,.09)); outline: none; }
    [data-mv-app="__APP_ID__"] .ex-row button { height: 34px; padding: 0 14px; border-radius: 8px;
      border: 1px solid var(--glass-line-2, rgba(255,255,255,.09));
      background: var(--glass-2, rgba(255,255,255,.04)); color: inherit; font: inherit;
      font-weight: 600; cursor: pointer; }
    [data-mv-app="__APP_ID__"] .ex-list { list-style: none; margin: 0; padding: 0; overflow: auto; flex: 1; }
    [data-mv-app="__APP_ID__"] .ex-list li { padding: 9px 11px; border-radius: 8px;
      background: var(--glass-2, rgba(255,255,255,.04)); margin-bottom: 6px; }
    [data-mv-app="__APP_ID__"] .ex-empty { color: var(--tx-3, #8A8F98); }
  `;
  root.appendChild(style);

  const wrap = document.createElement("div");
  wrap.className = "ex-wrap";
  wrap.innerHTML = `
    <div class="ex-row">
      <input type="text" placeholder="Type something and press Add" />
      <button type="button">Add</button>
    </div>
    <ul class="ex-list"><li class="ex-empty">Nothing yet.</li></ul>
  `;
  root.appendChild(wrap);

  const input = wrap.querySelector("input");
  const button = wrap.querySelector("button");
  const list = wrap.querySelector(".ex-list");

  async function render() {
    /* Same command the agent reaches with os_invoke. One handler, two callers. */
    const res = await host.invoke("list", {});
    const items = (res && res.items) || [];
    list.innerHTML = items.length
      ? items.map((i) => `<li>${escapeHtml(i.text)}</li>`).join("")
      : '<li class="ex-empty">Nothing yet.</li>';
  }

  async function add() {
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    await host.invoke("add", { text });
    /* Put it in the journal so the agent knows something happened. The appId is
       stamped by the OS from your registration — you cannot claim another. */
    host.observe({ verb: "create", target: text.slice(0, 60), summary: "added an item" });
    render();
  }

  button.addEventListener("click", add);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });

  render();

  /* Nothing long-running here, so nothing to clean up — but return the function
     anyway, so adding an interval later has somewhere obvious to be cleared. */
  return function unmount() {
    button.removeEventListener("click", add);
  };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
