/* MVDsh — the Console's bridge to the DeepSeek Harness.
 *
 * Loaded as a separate script BEFORE the Console's IIFE, so the Console needs
 * exactly one edit — the canned setTimeout in MOUNT.chat becomes a call to
 * MVDsh.send. The 976 KB file stays otherwise untouched, which matters: it has
 * no build step and no tests, so every line not edited is a line that cannot
 * regress.
 *
 * Shapes verified against a live harness, not read from a document:
 *   - a mux frame is a `server-request` envelope; the kind is in `.method`
 *   - `session.prompt` returns a receipt, not a completion
 *   - `session.create` ignores a `model` field; use `session.selectModel`
 *   - a token is `chunk.text`, not `chunk.delta`
 */
(function () {
  "use strict";

  var seq = 0;

  function rpc(method, payload) {
    return fetch("/api/" + method, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "client-request",
        rpcId: "mv-" + (++seq) + "-" + Date.now().toString(36),
        method: method,
        payload: payload || {},
      }),
    }).then(function (r) {
      if (!r.ok) throw new Error(method + " -> HTTP " + r.status);
      return r.json();
    }).then(function (body) {
      var res = body.result;
      if (!res || !res.ok) throw new Error((res && res.error && res.error.message) || (method + " failed"));
      return res.value;
    });
  }

  /* One socket for the whole desktop. Several Chat windows can be open, and
     reconnect has to outlive any one of them. */
  var handlers = [];
  var backoff = 500;
  var linkState = "connecting";

  function connect() {
    var proto = location.protocol === "https:" ? "wss:" : "ws:";
    var ws = new WebSocket(proto + "//" + location.host + "/api/events.mux");
    ws.addEventListener("open", function () {
      backoff = 500;
      setLink("live");
    });
    ws.addEventListener("message", function (ev) {
      var f;
      try { f = JSON.parse(ev.data); } catch (e) { return; }
      var kind = f.method || f.type;
      for (var i = 0; i < handlers.length; i++) {
        try { handlers[i](kind, f.payload || {}, f); } catch (e) { /* one bad handler must not stop the rest */ }
      }
    });
    var retry = function () {
      setLink("reconnecting");
      setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, 10000);
    };
    ws.addEventListener("close", retry);
    ws.addEventListener("error", function () { try { ws.close(); } catch (e) {} });
  }

  function setLink(s) {
    linkState = s;
    try {
      document.dispatchEvent(new CustomEvent("mv:link", { detail: s }));
    } catch (e) {}
  }

  /* Per-window session state, keyed by the Chat window's own id. One dsh
     session per window: sharing one would interleave the mux frames and both
     windows would render both threads. */
  var sessions = {};

  var MVDsh = {
    model: { provider: null, model: null, label: "" },
    ready: false,

    link: function () { return linkState; },

    on: function (fn) {
      handlers.push(fn);
      return function () {
        var i = handlers.indexOf(fn);
        if (i >= 0) handlers.splice(i, 1);
      };
    },

    rpc: rpc,

    /** Load the model catalogue and pick a sensible default. */
    init: function () {
      return rpc("llm.models").then(function (v) {
        var groups = v.groups || [];
        MVDsh.groups = groups;
        var pick = null;
        /* Prefer a local model — a sovereign deployment should answer without
           leaving the machine unless the user asks it to. Fall back to the
           deployment default otherwise. */
        for (var i = 0; i < groups.length && !pick; i++) {
          if (groups[i].id !== "ollama") continue;
          for (var j = 0; j < groups[i].models.length; j++) {
            var m = groups[i].models[j];
            if (m.id.indexOf("14b") >= 0) { pick = { provider: "ollama", model: m.id, label: m.name || m.id }; break; }
          }
          if (!pick && groups[i].models[0]) {
            pick = { provider: "ollama", model: groups[i].models[0].id, label: groups[i].models[0].name };
          }
        }
        if (!pick && groups[0] && groups[0].models[0]) {
          pick = { provider: groups[0].id, model: groups[0].models[0].id, label: groups[0].models[0].name };
        }
        if (pick) MVDsh.model = pick;
        MVDsh.ready = true;
        document.dispatchEvent(new CustomEvent("mv:models", { detail: groups }));
        return groups;
      });
    },

    /* ---- adding your own providers ---------------------------------------
       The harness keeps these in two places on purpose, and the split is the
       whole reason this is safe to drive from a browser:

         credentials.set {ref, value}   the SECRET, held by the harness
         settings.mutate llm-pi-ai      the CONFIG, which names the ref

       No API key is ever written into the settings document, so nothing that
       reads or exports settings can leak one. `apiKeyEnv` is a REFERENCE — the
       name under which the harness stored the value — not the key itself, and
       not an environment variable the user has to set by hand.

       Both apply live. Verified against the running harness: register a
       provider, and `llm.models` returns it on the very next call with no
       restart, which is what makes this a feature rather than a form that
       writes a config file and asks you to reboot. */
    providers: {
      /** Every provider the user has configured, from the settings document. */
      list: function () {
        return rpc("settings.describe", {}).then(function (v) {
          var ns = (v.namespaces || []).filter(function (n) { return n.ns === "llm-pi-ai"; })[0];
          var map = (ns && ns.value && ns.value.providers) || {};
          return Object.keys(map).map(function (id) {
            var p = map[id];
            return {
              id: id,
              displayName: p.displayName || id,
              api: p.api || "openai-completions",
              baseURL: p.baseURL || "",
              apiKeyRef: p.apiKeyEnv || "",
              models: p.models || [],
              /* The three the harness ships with. Removing one is legitimate
                 but it is not the same act as removing one you added, and the
                 UI should not present them identically. */
              builtIn: ["openai", "openrouter", "ollama"].indexOf(id) >= 0,
            };
          });
        });
      },

      /**
       * Add or replace one provider.
       *
       * @param p {{id,displayName,api,baseURL,apiKey?,apiKeyRef?,models:[{id,name}]}}
       *
       * The key is stored FIRST. If the credential write fails, the provider is
       * never registered — which is better than the reverse order, where a
       * visible provider that cannot authenticate looks like a broken model
       * rather than a missing key.
       */
      add: function (p) {
        var id = String(p.id || "").trim();
        if (!/^[a-z0-9][a-z0-9-]{1,38}$/.test(id)) {
          return Promise.reject(new Error(
            "The id must be lower-case letters, digits and dashes — it becomes the group heading in this list."));
        }
        /* Derive the ref from the id rather than asking for it. One less field
           on a form nobody wants to fill in, and it cannot collide with a
           credential belonging to a different provider. */
        var ref = p.apiKeyRef || (id.toUpperCase().replace(/-/g, "_") + "_API_KEY");
        var models = (p.models || []).filter(function (m) { return m && m.id; })
          .map(function (m) { return { id: String(m.id).trim(), name: String(m.name || m.id).trim() }; });
        if (!models.length) {
          return Promise.reject(new Error("Name at least one model, or the provider appears with nothing under it."));
        }

        var value = {
          displayName: p.displayName || id,
          api: p.api || "openai-completions",
          models: models,
          apiKeyEnv: ref,
        };
        /* Only send baseURL when there is one: the built-in providers resolve
           their own, and writing an empty string overrides that with nothing. */
        if (p.baseURL) value.baseURL = String(p.baseURL).trim().replace(/\/+$/, "");

        var first = p.apiKey
          ? rpc("credentials.set", { ref: ref, value: String(p.apiKey) })
          : Promise.resolve();

        return first.then(function () {
          return rpc("settings.mutate", {
            ns: "llm-pi-ai",
            ops: [{ op: "set", path: ["providers", id], value: value }],
          });
        }).then(function () { return MVDsh.providers.refresh(); })
          .then(function () { return { id: id, ref: ref, models: models.length }; });
      },

      /**
       * Update only the key for a provider that already exists.
       *
       * `ref` is the credential's NAME and `value` is the secret. They are easy
       * to transpose — doing so stores the key itself as a reference, under
       * which nothing then resolves, and the provider fails as if unconfigured.
       * This took the long way round once already; hence the guard.
       */
      setKey: function (ref, apiKey) {
        ref = String(ref || "").trim();
        var value = String(apiKey || "");
        if (!ref) return Promise.reject(new Error("This provider has no credential reference to write to."));
        if (/^sk-|^sk-or-/.test(ref)) {
          return Promise.reject(new Error("That looks like the key itself, not the reference to store it under."));
        }
        if (!value) return Promise.reject(new Error("The key is empty."));
        return rpc("credentials.set", { ref: ref, value: value });
      },

      /**
       * Whether each ref has a value, and whether we are allowed to change it.
       *
       * Never returns a key — the harness redacts secrets on every RPC, which is
       * the correct behaviour and the reason this reports a state rather than a
       * value. `writable:false` means the value comes from the environment, so
       * a Change-key button would fail; the UI disables it instead of trying.
       */
      keyStatus: function (refs) {
        var want = (refs || []).filter(Boolean);
        if (!want.length) return Promise.resolve({});
        return rpc("credentials.describe", { refs: want })
          .then(function (v) { return (v && v.credentials) || {}; })
          .catch(function () { return {}; });
      },

      remove: function (id) {
        return rpc("settings.mutate", {
          ns: "llm-pi-ai",
          ops: [{ op: "unset", path: ["providers", String(id)] }],
        }).then(function () { return MVDsh.providers.refresh(); });
      },

      /** Re-read the catalogue and tell the desktop, so the picker redraws. */
      refresh: function () {
        return rpc("llm.models").then(function (v) {
          MVDsh.groups = v.groups || [];
          document.dispatchEvent(new CustomEvent("mv:models", { detail: MVDsh.groups }));
          return MVDsh.groups;
        });
      },

      /**
       * What Ollama has on this machine, asked of Ollama.
       *
       * Deliberately not inferred from the harness's catalogue: that lists what
       * the harness is CONFIGURED to offer, which is not the same as what is
       * pulled and ready. The difference is the whole point of the local tab —
       * a model you have and a model you could have need different buttons.
       */
      ollama: function (baseURL) {
        /* Asked server-side rather than with a direct fetch. Ollama and the
           desktop are on different ports, so a browser call is cross-origin and
           succeeds only if the user's OLLAMA_ORIGINS happens to allow it —
           which is a feature that works on one machine and not the next. The
           backend has no such problem. */
        var q = baseURL ? "?base=" + encodeURIComponent(baseURL) : "";
        return fetch("/desktop/__os/local-models" + q)
          .then(function (r) { return r.json(); })
          .then(function (b) {
            if (!b.ok) throw new Error(b.error || "could not reach Ollama");
            return b.models || [];
          });
      },
    },

    /**
     * Does the CURRENTLY selected model read images?
     *
     * Resolves true / false / null, and the null is the point: the harness
     * distinguishes "declares no image support" from "declares nothing", and a
     * caller that collapses those two will either refuse an attachment that
     * would have worked or accept one that silently will not.
     *
     * Callers should refuse on `false` and allow-with-a-warning on `null`.
     */
    readsImages: function () {
      var key = MVDsh.model.provider + "/" + MVDsh.model.model;
      return visionMap().then(function (map) {
        var v = map[key];
        return v === true ? true : (v === false ? false : null);
      }).catch(function () { return null; });
    },

    setModel: function (provider, model, label) {
      MVDsh.model = { provider: provider, model: model, label: label || model };
      /* Re-point every open session, so switching applies to the conversation
         already on screen rather than only to the next one. */
      var ids = Object.keys(sessions);
      return Promise.all(ids.map(function (k) {
        return rpc("session.selectModel", {
          sessionId: sessions[k].id, provider: provider, model: model,
        }).catch(function () {});
      })).then(function () {
        document.dispatchEvent(new CustomEvent("mv:model", { detail: MVDsh.model }));
      });
    },

    /**
     * @param winKey  stable key for the calling window
     * @param opts    optional {cwd, agentPreset}
     *
     * `cwd` is not a convenience. It becomes SessionHeader.cwd, which becomes
     * the sandbox's workspaceRoot, which is what bash / read / write / edit /
     * glob / grep resolve paths against — so "the agent cannot leave this
     * folder" is enforced by the harness rather than by us filtering strings.
     *
     * `agentPreset` is named explicitly because the inherited default is
     * `cordis`, the preset-AUTHORING agent. A session created without naming
     * one gets that, which is not what any app here wants.
     */
    session: function (winKey, opts) {
      if (sessions[winKey] && sessions[winKey].id) return Promise.resolve(sessions[winKey].id);
      sessions[winKey] = sessions[winKey] || {};
      if (sessions[winKey].pending) return sessions[winKey].pending;
      var header = {};
      if (opts && opts.cwd) header.cwd = opts.cwd;
      /* `standard` unless a caller asks for something else.

         Naming it is not a preference, it is a bug fix. The deployment default
         is `cordis` — the preset for AUTHORING presets — and on this profile it
         does not even mount:

           preset "cordis" failed to mount: failed to apply loader entry
           tool-cordis: Host Cordis inspect provider "Service" is already
           registered

         because `dsh-tool-cordis` is already composed at the host plane and the
         preset tries to compose it again inside the agent realm. Every window
         that did not name a preset inherited that, so Chat could not send at
         all. `standard` composes no tool-cordis and is the full coding and
         reasoning agent — which is what someone opening a chat wants anyway.

         Left overridable: app-code passes `standard` explicitly and something
         later may legitimately want `minimal`. */
      header.agentPreset = (opts && opts.agentPreset) || "standard";
      var p = rpc("session.create", header).then(function (v) {
        sessions[winKey].id = v.sessionId;
        /* create ignores a model field, so select explicitly or the session
           quietly runs on the deployment default. */
        return rpc("session.selectModel", {
          sessionId: v.sessionId,
          provider: MVDsh.model.provider,
          model: MVDsh.model.model,
        }).then(function () { return v.sessionId; });
      });
      sessions[winKey].pending = p;
      return p;
    },

    cancel: function (winKey) {
      var s = sessions[winKey];
      if (!s || !s.id) return Promise.resolve();
      return rpc("session.cancel", { sessionId: s.id }).catch(function () {});
    },

    /**
     * Stream one turn into `node`.
     *
     * @param winKey  stable key for the calling window
     * @param text    the prompt. A STRING is the ordinary case and becomes one
     *                text block. An ARRAY is passed through as content blocks —
     *                `{type:'text', text}` and `{type:'image', mediaType, data}`
     *                where `data` is base64 with no data: prefix. The host
     *                promotes each image to a durable ref before the turn, so
     *                the session log stores a reference and never the bytes.
     * @param node    element to stream into; its .think child is removed on the
     *                first token
     * @param onDone  called with (reason, ms)
     * @param onTick  called after each token, for scroll-following
     *
     * This took a string only, and hardcoded a single text block, until the
     * Code app needed to attach a screenshot. Widening it here rather than in
     * each caller keeps one place that knows the wire shape.
     */
    send: function (winKey, text, node, onDone, onTick, opts) {
      var t0 = Date.now();
      var out = document.createElement("div");
      out.className = "mv-stream";
      out.setAttribute("dir", "auto");
      node.appendChild(out);

      var off = MVDsh.on(function (kind, p) {
        if (kind !== "session/event") return;
        var s = sessions[winKey];
        if (!s || p.sessionId !== s.id) return;
        var e = p.event;
        if (!e) return;

        if (e.type === "assistant/chunk") {
          var c = (e.data || {}).chunk || {};
          if (c.type === "text-delta" && c.text) {
            var think = node.querySelector(".think");
            if (think) think.parentNode.removeChild(think);
            /* Append a text node per token. Re-setting innerHTML per chunk
               would rebuild the subtree every time, destroying selection and
               scroll anchoring and turning one answer into thousands of
               reparses. */
            out.appendChild(document.createTextNode(c.text));
            if (onTick) onTick();
          }
        }

        if (e.type === "turn/end") {
          off();
          var reason = (e.data || {}).reason || {};
          var think2 = node.querySelector(".think");
          if (think2) think2.parentNode.removeChild(think2);
          if (reason.kind === "error") {
            var msg = (reason.error && reason.error.message) || "the turn failed";
            var err = document.createElement("div");
            err.className = "mv-err";
            err.textContent = msg;
            node.appendChild(err);
          } else if (!out.textContent) {
            /* A completed turn with no text is not success. Small local models
               with a large tool catalogue do this — say so rather than leaving
               an empty bubble that looks like the UI broke. */
            var empty = document.createElement("div");
            empty.className = "mv-err";
            empty.textContent =
              "The model returned no text. " + MVDsh.model.label +
              " may be too small for this tool catalogue — try a larger or cloud model.";
            node.appendChild(empty);
          }
          if (onDone) onDone(reason, Date.now() - t0);
        }
      });

      return MVDsh.session(winKey, opts).then(function (sid) {
        /* Resolves on acceptance, not completion. Everything arrives on the
           mux above. */
        return rpc("session.prompt", {
          sessionId: sid, mode: "queue",
          content: Array.isArray(text) ? text : [{ type: "text", text: text }],
        });
      }).catch(function (e) {
        off();
        var err = document.createElement("div");
        err.className = "mv-err";
        err.textContent = "Could not send: " + e.message;
        node.appendChild(err);
        if (onDone) onDone({ kind: "error" }, Date.now() - t0);
      });
    },
  };

  /* ---- which models read pictures -----------------------------------------
     Asked once per page and cached. 276 of this deployment's OpenRouter models
     alone need answering, and the answer does not change while the page is
     open — a provider's declared modalities are static.

     The picker needs this because `llm.models` strips `inputModalities` on the
     wire, so a menu of 320 rows gave no way to tell which of them could read a
     screenshot. On this deployment 158 of 276 OpenRouter models can and 118
     cannot, and that is not guessable from the name. */
  var visionCache = null;

  function visionMap() {
    if (visionCache) return visionCache;
    var pairs = [];
    (MVDsh.groups || []).forEach(function (g) {
      (g.models || []).forEach(function (m) { pairs.push({ provider: g.id, model: m.id }); });
    });
    if (!pairs.length) return Promise.resolve({});
    visionCache = fetch("/desktop/__os/modalities", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ models: pairs }),
    }).then(function (r) { return r.ok ? r.json() : { models: [] }; })
      .then(function (v) {
        var map = {};
        (v.models || []).forEach(function (m) { map[m.provider + "/" + m.model] = m.image; });
        return map;
      })
      /* A failure here must not break the picker. Unbadged rows are the
         pre-existing behaviour; an exception would empty the menu. */
      .catch(function () { return {}; });
    return visionCache;
  }

  function paintVision(pop) {
    visionMap().then(function (map) {
      var marks = pop.querySelectorAll(".eye[data-key]");
      for (var i = 0; i < marks.length; i++) {
        /* Strictly true. `null` is unknown and stays unbadged — the harness
           distinguishes "declares no image support" from "declares nothing",
           and so must anything rendering it. */
        marks[i].hidden = map[marks[i].getAttribute("data-key")] !== true;
      }
    });
  }

  /* ---- the model picker --------------------------------------------------
     Injected into the Console's own menubar rather than shipped inside the
     976 KB file, so the Console keeps its single chat edit and the harness
     surface stays with the harness bridge. It styles itself from the active
     theme's own custom properties, so it follows every theme without knowing
     any of them. */
  /* ---- the model picker ---------------------------------------------------
     A native <select> was the first version and it was the wrong control here.
     It could not show which models run on your own hardware and which leave the
     machine — the one fact this product exists to make legible — because an
     <option> renders as plain text with no room for a badge. So the residency
     of the CURRENT model sat in a separate pill beside the select, and the
     residency of every OTHER model was invisible until you had already picked
     it. You had to change model to find out where it would run.

     This is a popover instead: every row carries its own residency, so the
     choice is informed before it is made rather than after.
  ------------------------------------------------------------------------ */
  var pickerStyled = false;

  function pickerCss() {
    if (pickerStyled) return;
    pickerStyled = true;
    var css = document.createElement("style");
    css.textContent =
      "#mvModelWrap{position:relative;display:inline-flex;align-items:center;margin:0 6px}" +

      "#mvModelBtn{display:inline-flex;align-items:center;gap:7px;height:24px;padding:0 9px;" +
        "border-radius:7px;border:1px solid transparent;background:transparent;color:var(--tx-2,#A8AEBA);" +
        "font:inherit;font-size:11.5px;font-weight:560;cursor:pointer;max-width:230px;" +
        "transition:background 140ms,color 140ms,border-color 140ms}" +
      "#mvModelBtn:hover{background:var(--glass-2,rgba(255,255,255,.05));color:var(--tx,#EAEDF2)}" +
      "#mvModelBtn[aria-expanded='true']{background:var(--glass-2,rgba(255,255,255,.06));" +
        "border-color:var(--glass-line-2,rgba(255,255,255,.17));color:var(--tx,#EAEDF2)}" +
      "#mvModelName{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      "#mvModelBtn .chev{width:8px;height:8px;flex:none;opacity:.5}" +

      /* The link dot doubles as the residency light: green when the answer",
         stays on this machine, amber when it does not. One mark, two facts,",
         and they are the two facts that belong together. */
      "#mvLink{width:7px;height:7px;border-radius:50%;flex:none;background:var(--tx-4,#888);" +
        "box-shadow:0 0 0 0 transparent;transition:background 200ms,box-shadow 200ms}" +
      "#mvLink[data-s='live'][data-local='true']{background:var(--private,#3FCF95);" +
        "box-shadow:0 0 0 2.5px rgba(63,207,149,.18)}" +
      "#mvLink[data-s='live'][data-local='false']{background:var(--public,#E0A33C);" +
        "box-shadow:0 0 0 2.5px rgba(224,163,60,.18)}" +
      "#mvLink[data-s='reconnecting']{background:var(--public,#E0A33C)}" +
      "#mvLink[data-s='down']{background:var(--fail,#FF5A52)}" +

      /* min-width has to yield on a narrow window or the popover runs off the
         right edge — the menu bar starts near x=0, so there is nowhere to slide
         it back to. */
      "#mvPop{position:absolute;top:30px;left:0;z-index:600;" +
        "width:max-content;min-width:min(290px,calc(100vw - 24px));max-width:min(340px,calc(100vw - 24px));" +
        "max-height:min(62vh,460px);overflow-y:auto;overscroll-behavior:contain;padding:6px;" +
        "border-radius:12px;" +
        "background:linear-gradient(var(--glass,rgba(19,23,33,.96)),var(--glass,rgba(19,23,33,.96)))," +
          "var(--bg,#0B0E12);" +
        "border:1px solid var(--glass-line-2,rgba(255,255,255,.17));" +
        "box-shadow:var(--shadow-pop,0 14px 34px rgba(0,0,0,.6));" +
        "backdrop-filter:var(--blur,saturate(1.05) blur(14px))}" +
      "#mvPop[hidden]{display:none}" +
      /* The filter is sticky, so rows scroll UNDER it — it needs the same
         opaque composite or the list shows through the search box. */
      "#mvFind{position:sticky;top:-6px;z-index:1;margin:-6px -6px 4px;padding:9px 10px;" +
        "background:linear-gradient(var(--glass,rgba(19,23,33,.96)),var(--glass,rgba(19,23,33,.96)))," +
          "var(--bg,#0B0E12);" +
        "border-bottom:1px solid var(--glass-line,rgba(255,255,255,.085))}" +
      "#mvFind input{width:100%;height:29px;padding:0 9px;border-radius:7px;font:inherit;font-size:12px;" +
        "color:var(--tx,#EAEDF2);background:var(--glass-3,rgba(255,255,255,.06));" +
        "border:1px solid var(--glass-line-2,rgba(255,255,255,.17));outline:none}" +
      "#mvFind input:focus{border-color:var(--cyan,#4C86FF)}" +
      "#mvPop .none{padding:14px 10px;font-size:12px;color:var(--tx-4,#75757d)}" +
      "#mvPop .g{padding:9px 10px 5px;font-size:9.5px;font-weight:700;letter-spacing:.13em;" +
        "text-transform:uppercase;color:var(--tx-4,#75757d)}" +
      "#mvPop .r{display:flex;align-items:center;gap:9px;width:100%;padding:7px 9px;border:0;" +
        "border-radius:8px;background:transparent;color:var(--tx-2,#A8AEBA);font:inherit;" +
        "font-size:12.5px;text-align:left;cursor:pointer}" +
      "#mvPop .r:hover{background:var(--glass-3,rgba(255,255,255,.07));color:var(--tx,#EAEDF2)}" +
      "#mvPop .r[aria-checked='true']{color:var(--tx,#EAEDF2)}" +
      "#mvPop .r .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      "#mvPop .r .tick{width:12px;flex:none;opacity:0;font-size:11px}" +
      "#mvPop .r[aria-checked='true'] .tick{opacity:1}" +
      "#mvPop .res{font-size:9.5px;letter-spacing:.02em;padding:2px 7px;border-radius:999px;" +
        "border:1px solid currentColor;white-space:nowrap;flex:none}" +
      "#mvPop .res[data-local='true']{color:var(--private,#3FCF95)}" +
      "#mvPop .res[data-local='false']{color:var(--public,#E0A33C)}" +
      /* Quieter than residency deliberately. Where a prompt goes is the fact
         this product exists to make legible; whether a model reads pictures is
         a capability, and should not compete with it. */
      "#mvPop .eye{font-size:9.5px;letter-spacing:.02em;padding:2px 6px;border-radius:999px;" +
        "white-space:nowrap;flex:none;color:var(--tx-3,#8B93A1);" +
        "background:var(--glass-3,rgba(255,255,255,.07))}" +
      "#mvPop .eye[hidden]{display:none}" +
      "#mvPop .foot{padding:8px 10px 6px;margin-top:4px;font-size:10.5px;line-height:1.5;" +
        "color:var(--tx-4,#75757d);border-top:1px solid var(--glass-line,rgba(255,255,255,.085))}" +
      /* Pinned to the bottom, for the same reason the filter is pinned to the
         top: with 319 models in the list, anything appended after the rows is
         319 rows down and might as well not exist. It was — the button existed,
         rendered correctly, and nobody could reach it.

         Sticky rather than moved to the top, because the common act is choosing
         from what is already here, and a list whose first row is "add something
         else" reads as a list that does not have what you want.

         The same opaque composite as #mvFind: rows scroll UNDER this, and a
         translucent footer shows the list through the button. */
      "#mvAdd{position:sticky;bottom:-6px;z-index:1;margin:4px -6px -6px;padding:8px 10px 6px;" +
        "background:linear-gradient(var(--glass,rgba(19,23,33,.96)),var(--glass,rgba(19,23,33,.96)))," +
          "var(--bg,#0B0E12);" +
        "border-top:1px solid var(--glass-line,rgba(255,255,255,.085))}" +
      "#mvPop .add{display:flex;align-items:center;gap:8px;width:100%;padding:8px 9px;" +
        "border:1px dashed var(--glass-line-2,rgba(255,255,255,.17));border-radius:8px;" +
        "background:transparent;color:var(--tx-2,#A8AEBA);font:inherit;font-size:11.5px;" +
        "cursor:pointer;text-align:left}" +
      "#mvPop .add:hover{color:var(--tx,#EAEDF2);border-style:solid;border-color:var(--cyan,#4C86FF);" +
        "background:var(--glass-3,rgba(255,255,255,.07))}" +
      "#mvPop .add .plus{font-size:15px;line-height:1;width:13px;flex:none;text-align:center;" +
        "color:var(--cyan,#4C86FF)}" +
      "#mvPop .add .lbl{display:flex;flex-direction:column;gap:1px;min-width:0;text-align:left}" +
      "#mvPop .add .lbl b{font-weight:600;font-size:12px;color:var(--tx-2,#A8AEBA)}" +
      "#mvPop .add:hover .lbl b{color:var(--tx,#EAEDF2)}" +
      "#mvPop .add .lbl i{font-style:normal;font-size:10.5px;color:var(--tx-4,#75757d);line-height:1.35}" +
      "#mvAdd .foot{padding:6px 2px 0;margin:0;border-top:0}" +

      /* ---- the add-a-model sheet ------------------------------------------
         Its own overlay rather than a wider popover: it has two tabs, eight
         fields and a list, and growing the picker to hold that would make
         choosing a model — the thing it exists for — worse. */
      "#mvSheet{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;" +
        "justify-content:center;padding:20px;background:rgba(0,0,0,.5);" +
        "backdrop-filter:blur(3px)}" +
      "#mvSheet[hidden]{display:none}" +
      "#mvSheet .card{width:min(520px,100%);max-height:min(86vh,720px);display:flex;flex-direction:column;" +
        "border-radius:var(--r-lg,14px);background:var(--glass-2,#181D25);color:var(--tx,#EAEDF2);" +
        "border:1px solid var(--glass-line-2,rgba(255,255,255,.17));" +
        "box-shadow:var(--shadow-pop,0 24px 60px rgba(0,0,0,.6));overflow:hidden}" +
      "#mvSheet h2{margin:0;font-size:15px;font-weight:650}" +
      "#mvSheet .hd{display:flex;align-items:center;gap:10px;padding:15px 18px;flex:none;" +
        "border-bottom:1px solid var(--glass-line,rgba(255,255,255,.09))}" +
      "#mvSheet .hd p{margin:3px 0 0;font-size:11.5px;line-height:1.45;color:var(--tx-3,#8B93A1)}" +
      "#mvSheet .x{margin-left:auto;width:28px;height:28px;flex:none;border-radius:8px;border:0;" +
        "background:transparent;color:var(--tx-3,#8B93A1);font-size:16px;cursor:pointer}" +
      "#mvSheet .x:hover{background:var(--glass-3,rgba(255,255,255,.08));color:var(--tx,#fff)}" +
      "#mvSheet .tabs{display:flex;gap:4px;padding:10px 16px 0;flex:none}" +
      "#mvSheet .tabs button{padding:7px 13px;border:0;border-radius:8px 8px 0 0;background:transparent;" +
        "color:var(--tx-3,#8B93A1);font:inherit;font-size:12px;cursor:pointer;border-bottom:2px solid transparent}" +
      "#mvSheet .tabs button[aria-selected='true']{color:var(--tx,#EAEDF2);" +
        "border-bottom-color:var(--accent,#4C86FF)}" +
      "#mvSheet .body{padding:16px 18px 18px;overflow-y:auto;flex:1;min-height:0}" +
      "#mvSheet label{display:block;font-size:11px;letter-spacing:.04em;text-transform:uppercase;" +
        "color:var(--tx-3,#8B93A1);margin:0 0 5px}" +
      "#mvSheet .f{margin-bottom:13px}" +
      "#mvSheet .f .hint{font-size:11px;line-height:1.45;color:var(--tx-4,#6D7480);margin:5px 0 0}" +
      "#mvSheet input,#mvSheet select,#mvSheet textarea{width:100%;font:inherit;font-size:12.5px;" +
        "padding:8px 10px;border-radius:8px;background:var(--glass,rgba(0,0,0,.22));" +
        "color:var(--tx,#EAEDF2);border:1px solid var(--glass-line-2,rgba(255,255,255,.17))}" +
      "#mvSheet input:focus,#mvSheet select:focus,#mvSheet textarea:focus{outline:0;" +
        "border-color:var(--accent,#4C86FF)}" +
      "#mvSheet textarea{min-height:64px;resize:vertical;font-family:ui-monospace,Menlo,monospace;font-size:12px}" +
      "#mvSheet .row{display:grid;grid-template-columns:1fr 1fr;gap:11px}" +
      "#mvSheet .chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}" +
      "#mvSheet .chips button{padding:5px 11px;border-radius:99px;font:inherit;font-size:11.5px;" +
        "cursor:pointer;border:1px solid var(--glass-line-2,rgba(255,255,255,.17));" +
        "background:var(--glass,rgba(0,0,0,.2));color:var(--tx-2,#A8AEBA)}" +
      "#mvSheet .chips button:hover{color:var(--tx,#fff);border-color:var(--accent,#4C86FF)}" +
      "#mvSheet .chips button[aria-pressed='true']{color:var(--tx,#fff);" +
        "border-color:var(--accent,#4C86FF);background:var(--accent-dim,rgba(76,134,255,.16))}" +
      "#mvSheet .ft{display:flex;align-items:center;gap:9px;padding:13px 18px;flex:none;" +
        "border-top:1px solid var(--glass-line,rgba(255,255,255,.09))}" +
      "#mvSheet .ft .msg{flex:1;font-size:11.5px;line-height:1.4;min-width:0}" +
      "#mvSheet .ft .msg[data-kind='err']{color:var(--fail,#FF5A52)}" +
      "#mvSheet .ft .msg[data-kind='ok']{color:var(--private,#3FCF95)}" +
      "#mvSheet .ft button{padding:8px 15px;border-radius:9px;font:inherit;font-size:12.5px;cursor:pointer;" +
        "border:1px solid var(--glass-line-2,rgba(255,255,255,.17));background:transparent;color:var(--tx-2,#A8AEBA)}" +
      "#mvSheet .ft button.go{background:var(--accent,#4C86FF);border-color:transparent;color:#fff;font-weight:560}" +
      "#mvSheet .ft button:disabled{opacity:.5;cursor:default}" +
      "#mvSheet .list{display:flex;flex-direction:column;gap:7px}" +
      "#mvSheet .item{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:9px;" +
        "border:1px solid var(--glass-line,rgba(255,255,255,.09));background:var(--glass,rgba(0,0,0,.18))}" +
      "#mvSheet .item .t{flex:1;min-width:0}" +
      "#mvSheet .item b{display:block;font-size:12.5px;font-weight:600}" +
      "#mvSheet .item span{font-size:11px;color:var(--tx-3,#8B93A1)}" +
      "#mvSheet .item button{padding:5px 10px;border-radius:7px;font-size:11px;flex:none;" +
        "border:1px solid var(--glass-line-2,rgba(255,255,255,.17));background:transparent;" +
        "color:var(--tx-3,#8B93A1);font-family:inherit;cursor:pointer}" +
      "#mvSheet .item button:hover{color:var(--fail,#FF5A52);border-color:var(--fail,#FF5A52)}" +
      "#mvSheet .empty{padding:20px 4px;font-size:12px;line-height:1.55;color:var(--tx-3,#8B93A1)}" +
      "@media (prefers-reduced-motion: reduce){#mvModelBtn,#mvLink{transition:none}}";
    document.head.appendChild(css);
  }

  /* ---- provider presets ---------------------------------------------------
     Base URLs people should not have to look up, and would get subtly wrong if
     they did. `api` matters as much as the URL: Anthropic's wire format is not
     OpenAI's, and choosing the wrong one produces a provider that connects and
     then fails on the first message. */
  var PRESETS = [
    { id: "openai-custom", label: "OpenAI",     base: "https://api.openai.com/v1",       api: "openai-completions",
      models: "gpt-4o, gpt-4o-mini" },
    { id: "anthropic",     label: "Anthropic",  base: "https://api.anthropic.com/v1",    api: "anthropic-messages",
      models: "claude-sonnet-4-5, claude-opus-4-1" },
    { id: "groq",          label: "Groq",       base: "https://api.groq.com/openai/v1",  api: "openai-completions",
      models: "llama-3.3-70b-versatile" },
    { id: "mistral",       label: "Mistral",    base: "https://api.mistral.ai/v1",       api: "openai-completions",
      models: "mistral-large-latest" },
    { id: "together",      label: "Together",   base: "https://api.together.xyz/v1",     api: "openai-completions",
      models: "meta-llama/Llama-3.3-70B-Instruct-Turbo" },
    { id: "deepseek-api",  label: "DeepSeek",   base: "https://api.deepseek.com/v1",     api: "openai-completions",
      models: "deepseek-chat, deepseek-reasoner" },
    { id: "custom",        label: "Something else", base: "", api: "openai-completions", models: "" },
  ];

  /**
   * The add-a-model sheet.
   *
   * Two tabs because there are genuinely two different jobs here, with
   * different inputs and different consequences:
   *
   *   Cloud    a key, a base URL, model ids — and your prompts leave the machine
   *   Local    nothing to type; it lists what Ollama already has
   *
   * The third tab is the one people need second: what have I already added, and
   * how do I take it away again. A UI that can only add is a UI that accumulates
   * mistakes.
   */
  function openAddModel(onDone) {
    /* The sheet's styles live in the picker's stylesheet, which until now was
       only injected when the PICKER was built. Opened any other way — from the
       Models app, or before the catalogue has loaded — the sheet rendered with
       no CSS at all: `position:fixed` never applied, so it laid out as a plain
       block below the fold and looked like nothing had happened.
       pickerCss() is idempotent, so calling it here costs nothing. */
    pickerCss();

    var el = document.getElementById("mvSheet");
    if (el) el.remove();

    var sheet = document.createElement("div");
    sheet.id = "mvSheet";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-label", "Add a model");

    var tab = "cloud";
    var preset = PRESETS[0];

    function esc(s) {
      return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
      });
    }
    function say(text, kind) {
      var m = sheet.querySelector(".msg");
      if (!m) return;
      m.textContent = text || "";
      m.setAttribute("data-kind", kind || "");
    }

    function shell() {
      sheet.innerHTML =
        '<div class="card">' +
          '<div class="hd"><div><h2>Add a model</h2>' +
            '<p>Applies straight away &mdash; nothing here needs a restart.</p></div>' +
            '<button class="x" data-close aria-label="Close">&times;</button></div>' +
          '<div class="tabs" role="tablist">' +
            '<button role="tab" data-tab="cloud" aria-selected="' + (tab === "cloud") + '">A provider</button>' +
            '<button role="tab" data-tab="local" aria-selected="' + (tab === "local") + '">On this machine</button>' +
            /* Was "Already added", back when it listed only providers you had
               added. It now lists every provider and is where you change a key,
               which is the job people actually come here to do. */
            '<button role="tab" data-tab="mine"  aria-selected="' + (tab === "mine")  + '">Keys</button>' +
          '</div>' +
          '<div class="body"></div>' +
          '<div class="ft"><span class="msg"></span>' +
            '<button data-close>Close</button>' +
            '<button class="go" data-go hidden>Add it</button></div>' +
        '</div>';
    }

    function drawCloud() {
      var body = sheet.querySelector(".body");
      body.innerHTML =
        '<div class="chips">' +
          PRESETS.map(function (p) {
            return '<button type="button" data-preset="' + p.id + '" aria-pressed="' +
                   (p.id === preset.id) + '">' + esc(p.label) + '</button>';
          }).join("") +
        '</div>' +
        '<div class="f"><label for="mvpKey">API key</label>' +
          '<input id="mvpKey" type="password" autocomplete="off" spellcheck="false" placeholder="sk-&hellip;">' +
          '<p class="hint">Held by the harness under a reference. It is never written into the settings ' +
          'document, so nothing that reads or exports settings can leak it.</p></div>' +
        '<div class="row">' +
          '<div class="f"><label for="mvpName">Shown as</label>' +
            '<input id="mvpName" value="' + esc(preset.id === "custom" ? "" : preset.label) + '" placeholder="Groq"></div>' +
          '<div class="f"><label for="mvpApi">Wire format</label><select id="mvpApi">' +
            '<option value="openai-completions">OpenAI-compatible</option>' +
            '<option value="openai-responses">OpenAI Responses</option>' +
            '<option value="anthropic-messages">Anthropic Messages</option>' +
          '</select></div>' +
        '</div>' +
        '<div class="f"><label for="mvpBase">Base URL</label>' +
          '<input id="mvpBase" value="' + esc(preset.base) + '" placeholder="https://api.example.com/v1" ' +
          'spellcheck="false"></div>' +
        '<div class="f"><label for="mvpModels">Models</label>' +
          '<textarea id="mvpModels" spellcheck="false" placeholder="gpt-4o&#10;gpt-4o-mini">' +
          esc(preset.models.split(/,\s*/).filter(Boolean).join("\n")) + '</textarea>' +
          '<p class="hint">One id per line, exactly as the provider spells it. ' +
          'These are the names that will appear in the picker.</p></div>';
      body.querySelector("#mvpApi").value = preset.api;
      sheet.querySelector("[data-go]").hidden = false;
      sheet.querySelector("[data-go]").textContent = "Add it";
    }

    function drawLocal() {
      var body = sheet.querySelector(".body");
      body.innerHTML = '<p class="empty">Looking for a local model server&hellip;</p>';
      sheet.querySelector("[data-go]").hidden = true;
      MVDsh.providers.ollama().then(function (models) {
        if (!models.length) {
          body.innerHTML = '<p class="empty">Ollama is running but has no models pulled yet. ' +
            'Pull one first &mdash; <code>ollama pull qwen2.5-coder:14b</code> &mdash; then reopen this.</p>';
          return;
        }
        body.innerHTML =
          '<p class="empty" style="padding:0 0 14px">These are already on this machine. ' +
          'Anything you pull with <code>ollama pull</code> shows up here too.</p>' +
          '<div class="list">' + models.map(function (m) {
            var gb = m.size ? (m.size / 1073741824).toFixed(1) + " GB" : "";
            return '<div class="item"><div class="t"><b>' + esc(m.name) + '</b>' +
                   '<span>runs on this machine' + (gb ? " &middot; " + gb : "") + '</span></div>' +
                   '<button data-use="' + esc(m.id) + '">Use</button></div>';
          }).join("") + '</div>';
      }).catch(function (e) {
        body.innerHTML = '<p class="empty">' + esc(e.message) + '</p>';
      });
    }

    /**
     * Every provider, with the two things you actually come here to do.
     *
     * This used to list ONLY providers you had added, on the reasoning that
     * removing a built-in is a different act from removing one you made. That
     * reasoning still holds for REMOVING — and it produced a tab that could not
     * do the most common job there is: change an expired key on a provider that
     * already exists. Re-keying OpenRouter meant either a terminal or adding a
     * duplicate provider that pinned the model list to whatever you typed.
     *
     * So: every provider is listed and every one can be re-keyed. Only the ones
     * you added can be removed.
     */
    function drawMine() {
      var body = sheet.querySelector(".body");
      body.innerHTML = '<p class="empty">Reading&hellip;</p>';
      sheet.querySelector("[data-go]").hidden = true;
      MVDsh.providers.list().then(function (list) {
        if (!list.length) {
          body.innerHTML = '<p class="empty">No providers configured.</p>';
          return;
        }
        return MVDsh.providers.keyStatus(list.map(function (p) { return p.apiKeyRef; }))
          .then(function (creds) {
            body.innerHTML =
              '<p class="empty" style="padding:0 0 14px">A key is stored under a reference and never ' +
              'written into settings, so nothing that reads settings can leak one. That also means no key ' +
              'can be shown back to you &mdash; only whether one is set. Changing one applies to your next ' +
              'message, with no restart.</p>' +
              '<div class="list">' + list.map(function (p) {
                var c = creds[p.apiKeyRef] || {};
                var models = p.models.length
                  ? p.models.length + " model" + (p.models.length === 1 ? "" : "s")
                  /* An empty list is not "no models" — it means the adapter
                     discovers them from the provider, which is why OpenRouter
                     offers hundreds. "0 models" would be actively wrong. */
                  : "all models the provider offers";
                var key = !p.apiKeyRef ? "no key needed"
                  : c.configured ? "key set"
                  : "no key set";
                var canWrite = p.apiKeyRef && c.writable !== false;
                return '<div class="item"><div class="t"><b>' + esc(p.displayName) +
                       (p.builtIn ? ' <span class="hint" style="font-size:10px">built in</span>' : "") + '</b>' +
                       '<span>' + models + ' &middot; ' + key +
                       (p.apiKeyRef ? " (" + esc(p.apiKeyRef) + ")" : "") + '</span></div>' +
                       (canWrite
                         ? '<button data-rekey="' + esc(p.id) + '" data-ref="' + esc(p.apiKeyRef) + '">' +
                           (c.configured ? "Change key" : "Set key") + '</button>'
                         /* Set in the environment: writing here would be
                            accepted and then overridden. Say so instead. */
                         : '<button disabled title="This key comes from the environment, not from here">' +
                           'From the environment</button>') +
                       (p.builtIn ? "" : '<button data-remove="' + esc(p.id) + '">Remove</button>') +
                       '</div>';
              }).join("") + '</div>';
          });
      }).catch(function (e) {
        body.innerHTML = '<p class="empty">' + esc(e.message) + '</p>';
      });
    }

    /** Swap one provider's key in place, leaving its model list alone. */
    function rekey(id, ref) {
      var row = sheet.querySelector('[data-rekey="' + id + '"]');
      if (!row || row.dataset.editing) return;
      row.dataset.editing = "1";
      var item = row.closest(".item");
      var field = document.createElement("div");
      field.style.cssText = "flex-basis:100%;display:flex;gap:7px;margin-top:9px";
      field.innerHTML =
        '<input type="password" autocomplete="off" spellcheck="false" placeholder="paste the new key" ' +
        'style="flex:1" data-newkey>' +
        '<button data-savekey="' + esc(id) + '" data-ref="' + esc(ref) + '">Save</button>';
      item.style.flexWrap = "wrap";
      item.appendChild(field);
      field.querySelector("input").focus();
    }

    function draw() {
      sheet.querySelectorAll("[data-tab]").forEach(function (b) {
        b.setAttribute("aria-selected", String(b.getAttribute("data-tab") === tab));
      });
      say("");
      if (tab === "cloud") drawCloud();
      else if (tab === "local") drawLocal();
      else drawMine();
    }

    function close() {
      document.removeEventListener("keydown", onKey, true);
      sheet.remove();
    }
    function onKey(e) { if (e.key === "Escape") close(); }

    function submit() {
      var go = sheet.querySelector("[data-go]");
      var name = (sheet.querySelector("#mvpName") || {}).value || "";
      var base = (sheet.querySelector("#mvpBase") || {}).value || "";
      var key = (sheet.querySelector("#mvpKey") || {}).value || "";
      var api = (sheet.querySelector("#mvpApi") || {}).value || "openai-completions";
      var models = ((sheet.querySelector("#mvpModels") || {}).value || "")
        .split(/[\n,]/).map(function (s) { return s.trim(); }).filter(Boolean)
        .map(function (s) { return { id: s, name: s }; });

      if (!name.trim()) return say("Give it a name — it becomes the heading in the model list.", "err");
      if (!models.length) return say("Name at least one model.", "err");
      if (!key && preset.id !== "custom") {
        return say("That provider needs an API key.", "err");
      }
      /* An id derived from the name, not asked for. Two fields that must agree
         is two chances to disagree. */
      var id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 38);
      if (id.length < 2) return say("That name has no letters or digits in it.", "err");

      go.disabled = true;
      say("Adding…", "");
      MVDsh.providers.add({
        id: id, displayName: name.trim(), api: api, baseURL: base.trim(),
        apiKey: key, models: models,
      }).then(function (r) {
        say(r.models + " model" + (r.models === 1 ? "" : "s") + " added under “" + name.trim() + "”.", "ok");
        if (onDone) onDone();
        setTimeout(close, 900);
      }).catch(function (e) {
        go.disabled = false;
        say(e.message, "err");
      });
    }

    sheet.addEventListener("click", function (e) {
      var t;
      if (e.target === sheet) return close();
      if (e.target.closest("[data-close]")) return close();
      if ((t = e.target.closest("[data-tab]"))) { tab = t.getAttribute("data-tab"); return draw(); }
      if ((t = e.target.closest("[data-preset]"))) {
        var id = t.getAttribute("data-preset");
        preset = PRESETS.filter(function (p) { return p.id === id; })[0] || PRESETS[0];
        return drawCloud();
      }
      if (e.target.closest("[data-go]")) return submit();
      if ((t = e.target.closest("[data-use]"))) {
        var mid = t.getAttribute("data-use");
        return MVDsh.setModel("ollama", mid, mid).then(function () {
          say("Now using " + mid + ".", "ok");
          if (onDone) onDone();
          setTimeout(close, 700);
        });
      }
      if ((t = e.target.closest("[data-rekey]"))) {
        return rekey(t.getAttribute("data-rekey"), t.getAttribute("data-ref"));
      }
      if ((t = e.target.closest("[data-savekey]"))) {
        var kref = t.getAttribute("data-ref");
        var kin = t.parentNode.querySelector("[data-newkey]");
        var kval = (kin && kin.value || "").trim();
        if (!kval) { say("Paste a key first.", "err"); return; }
        t.disabled = true;
        return MVDsh.providers.setKey(kref, kval).then(function () {
          /* Clear it from the DOM the moment it is stored. The sheet stays
             open, and a password field still holds the value in memory. */
          kin.value = "";
          say("Key updated for " + kref + ". It applies to the next message.", "ok");
          if (onDone) onDone();
          setTimeout(drawMine, 900);
        }).catch(function (err) { t.disabled = false; say(err.message, "err"); });
      }
      if ((t = e.target.closest("[data-remove]"))) {
        var pid = t.getAttribute("data-remove");
        t.disabled = true;
        return MVDsh.providers.remove(pid).then(function () {
          if (onDone) onDone();
          drawMine();
        }).catch(function (err) { t.disabled = false; say(err.message, "err"); });
      }
    });

    /* Enter in the re-key field saves, so the flow does not require a mouse. */
    sheet.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" || !e.target.matches("[data-newkey]")) return;
      e.preventDefault();
      var b = e.target.parentNode.querySelector("[data-savekey]");
      if (b) b.click();
    });

    shell();
    draw();
    document.body.appendChild(sheet);
    document.addEventListener("keydown", onKey, true);
    var first = sheet.querySelector("#mvpKey");
    if (first) first.focus();
  }
  MVDsh.openAddModel = openAddModel;

  /** Is this provider's inference on the user's own hardware? */
  function isLocal(providerId) {
    return providerId === "ollama" || providerId === "llamacpp" || providerId === "vllm";
  }

  function injectPicker(groups) {
    var bar = document.getElementById("menubar");
    if (!bar) return false;

    /* Re-injectable: signing in re-runs this, and a stale picker built from an
       empty model list has to give way to the real one. */
    var old = document.getElementById("mvModelWrap");
    if (old) old.remove();
    if (!groups || !groups.length) return false;

    pickerCss();

    var wrap = document.createElement("span");
    wrap.id = "mvModelWrap";

    var dot = document.createElement("i");
    dot.id = "mvLink";
    dot.setAttribute("data-s", linkState);

    var btn = document.createElement("button");
    btn.id = "mvModelBtn";
    btn.type = "button";
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    var nameEl = document.createElement("span");
    nameEl.id = "mvModelName";
    btn.appendChild(dot);
    btn.appendChild(nameEl);
    btn.insertAdjacentHTML("beforeend",
      '<svg class="chev" viewBox="0 0 10 6" aria-hidden="true">' +
      '<path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round"/></svg>');

    var pop = document.createElement("div");
    pop.id = "mvPop";
    pop.hidden = true;
    pop.setAttribute("role", "listbox");
    pop.setAttribute("aria-label", "Model");

    var localCount = 0, total = 0;

    /* Local providers first. The whole product claim is that inference can
       stay on your hardware; burying the two models that make that true under
       three hundred that do not is an ordering that argues against itself. */
    var ordered = groups.slice().sort(function (a, b) {
      return (isLocal(b.id) ? 1 : 0) - (isLocal(a.id) ? 1 : 0);
    });

    ordered.forEach(function (g) {
      var head = document.createElement("div");
      head.className = "g";
      /* Some providers report a display name, some only an id. Left alone the
         headings read "DeepSeek, openrouter, openai" — a list that looks
         half-finished because it is. */
      var gname = g.name || g.id;
      if (gname === gname.toLowerCase()) gname = gname.charAt(0).toUpperCase() + gname.slice(1);
      head.textContent = gname + (isLocal(g.id) ? "" : "");
      pop.appendChild(head);

      (g.models || []).forEach(function (m) {
        total++;
        var local = isLocal(g.id);
        if (local) localCount++;
        var row = document.createElement("button");
        row.type = "button";
        row.className = "r";
        row.setAttribute("role", "option");
        row.dataset.provider = g.id;
        row.dataset.model = m.id;
        row.dataset.label = m.name || m.id;

        var tick = document.createElement("span");
        tick.className = "tick";
        tick.textContent = "\u2713";
        var nm = document.createElement("span");
        nm.className = "nm";
        nm.textContent = m.name || m.id;
        var res = document.createElement("span");
        res.className = "res";
        res.setAttribute("data-local", String(local));
        res.textContent = local ? "this machine" : "leaves machine";

        /* Vision. Filled in asynchronously by `paintVision()` once
           `__os/modalities` answers, because 320 models is one round trip and
           blocking the picker on it would make opening the menu feel broken.
           Only models that DO read images are marked: badging 118 rows "text
           only" is noise, and unknown must not read as a refusal. */
        var eye = document.createElement("span");
        eye.className = "eye";
        eye.setAttribute("data-key", g.id + "/" + m.id);
        eye.hidden = true;
        eye.title = "Reads images as well as text";
        eye.textContent = "sees";

        row.appendChild(tick); row.appendChild(nm); row.appendChild(eye); row.appendChild(res);
        row.addEventListener("click", function () {
          MVDsh.setModel(row.dataset.provider, row.dataset.model, row.dataset.label)
            .then(function () { paint(); close(); });
        });
        pop.appendChild(row);
      });
      paintVision(pop);
    });

    /* A filter, but only past the point where scanning stops working. Below
       that it is a control asking to be used for no reason. */
    var find = null;
    if (total > 12) {
      find = document.createElement("div");
      find.id = "mvFind";
      var inp = document.createElement("input");
      inp.type = "search";
      inp.placeholder = "Filter " + total + " models…";
      inp.setAttribute("aria-label", "Filter models");
      find.appendChild(inp);
      pop.insertBefore(find, pop.firstChild);

      var none = document.createElement("p");
      none.className = "none";
      none.hidden = true;
      none.textContent = "No model matches that.";

      inp.addEventListener("input", function () {
        var q = inp.value.trim().toLowerCase();
        var shown = 0;
        pop.querySelectorAll(".r").forEach(function (r) {
          var hit = !q || (r.dataset.label + " " + r.dataset.provider).toLowerCase().indexOf(q) >= 0;
          r.hidden = !hit;
          if (hit) shown++;
        });
        /* Hide a group heading whose every row is filtered out, or the list
           reads as a column of headings with nothing under them. */
        pop.querySelectorAll(".g").forEach(function (h) {
          var any = false;
          for (var n = h.nextElementSibling; n && !n.classList.contains("g"); n = n.nextElementSibling) {
            if (n.classList.contains("r") && !n.hidden) { any = true; break; }
          }
          h.hidden = !any;
        });
        none.hidden = shown > 0;
      });
      /* Stop Escape-to-clear from also closing the popover. */
      inp.addEventListener("keydown", function (e) { if (e.key === "Escape" && inp.value) e.stopPropagation(); });
    }

    /* Bring your own, and the residency line, in one bar pinned to the bottom.
       Both were plain children before, which put them below 319 rows of models
       — present, correct, and unreachable.

       NOT named `bar`. This function already has `var bar = getElementById(
       "menubar")` at the top, and `var` is function-scoped — so calling this
       one `bar` reassigned the menubar reference, and the last lines of this
       function then inserted the whole picker INTO this footer, inside its own
       hidden popover. The picker disappeared from the menu bar entirely. */
    var addBar = document.createElement("div");
    addBar.id = "mvAdd";

    var add = document.createElement("button");
    add.type = "button";
    add.className = "add";
    /* Two lines rather than one: the popover is 340px at its widest, and the
       whole sentence on one line wraps mid-phrase into something that reads
       like a mistake. */
    add.innerHTML = '<span class="plus">+</span><span class="lbl"><b>Add a model</b>' +
                    '<i>a provider key, or one on this machine</i></span>';
    add.addEventListener("click", function () {
      close();
      openAddModel(function () { injectPicker(MVDsh.groups); });
    });
    addBar.appendChild(add);

    var foot = document.createElement("p");
    foot.className = "foot";
    foot.textContent = localCount === total
      ? "All " + total + " models run on this machine. Nothing leaves."
      : localCount + " of " + total + " run on this machine; the rest send your prompt to a vendor.";
    addBar.appendChild(foot);
    pop.appendChild(addBar);

    function paint() {
      var local = isLocal(MVDsh.model.provider);
      nameEl.textContent = MVDsh.model.label || MVDsh.model.model || "Pick a model";
      dot.setAttribute("data-local", String(local));
      btn.title = (MVDsh.model.label || MVDsh.model.model) +
        (local ? " — runs on this machine" : " — sends your prompt off this machine");
      var rows = pop.querySelectorAll(".r");
      for (var i = 0; i < rows.length; i++) {
        rows[i].setAttribute("aria-checked",
          String(rows[i].dataset.provider === MVDsh.model.provider &&
                 rows[i].dataset.model === MVDsh.model.model));
      }
    }

    function open() {
      pop.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      var cur = pop.querySelector('.r[aria-checked="true"]');
      if (cur) cur.scrollIntoView({ block: "nearest" });
      var fi = pop.querySelector("#mvFind input");
      if (fi) fi.focus();
      /* Nudge back on-screen if the button sits far enough right that even a
         clamped popover would overflow. CSS alone cannot know the offset. */
      pop.style.left = "0px";
      var over = pop.getBoundingClientRect().right - (window.innerWidth - 8);
      if (over > 0) pop.style.left = (-over) + "px";
      document.addEventListener("mousedown", onOutside, true);
      document.addEventListener("keydown", onKey, true);
    }
    function close() {
      pop.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("mousedown", onOutside, true);
      document.removeEventListener("keydown", onKey, true);
    }
    function onOutside(e) { if (!wrap.contains(e.target)) close(); }
    function onKey(e) { if (e.key === "Escape") { close(); btn.focus(); } }

    btn.addEventListener("click", function () { pop.hidden ? open() : close(); });

    wrap.appendChild(btn);
    wrap.appendChild(pop);

    /* Before the spacer, so it sits with the app name rather than crowding the
       clock and sovereignty pill on the right. */
    var sp = bar.querySelector(".sp");
    if (sp) bar.insertBefore(wrap, sp); else bar.appendChild(wrap);
    paint();

    document.addEventListener("mv:link", function (e) { dot.setAttribute("data-s", e.detail); });
    document.addEventListener("mv:model", paint);
    return true;
  }

  /* ---- MVApps: layer-3 apps inside Console windows ------------------------
     The Console calls MVApps.mount(appId, body, w) before its own MOUNT table.
     Returning true means a plugin owns this window; returning false lets the
     built-in demo render, so an app is replaced only once a real plugin for it
     is installed. */
  var installed = [];
  var catalogue = [];
  var mods = {};
  /* Bumped on every refresh so a reinstalled app's module is re-fetched rather
     than served from the browser's module cache. */
  var gen = 0;
  var live = {};                       /* console window id -> unmount fn */

  var MVApps = {
    list: function () { return installed; },

    refresh: function () {
      gen++;
      mods = {};
      return fetch("/desktop/__os/apps", { cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          installed = j.apps || [];
          /* Give the Console an icon for anything it does not already know
             about. A plugin that loads correctly but has nowhere to appear
             looks exactly like a plugin that failed to load. */
          if (window.MVHost) {
            var added = false;
            for (var i = 0; i < installed.length; i++) {
              if (window.MVHost.addApp(installed[i])) added = true;
            }
            if (added) window.MVHost.refresh();
          }
          document.dispatchEvent(new CustomEvent("mv:apps", { detail: installed }));
          /* The catalogue is what makes "not installed" answerable rather than
             just empty: an app the workspace ships but the user removed should
             offer to come back, not fall through to a stale built-in. */
          fetch("/desktop/__os/market", { cache: "no-store" })
            .then(function (r) { return r.json(); })
            .then(function (j) { catalogue = j.items || []; })
            .catch(function () {});
          return installed;
        })
        .catch(function () { return []; });
    },

    has: function (appId) {
      for (var i = 0; i < installed.length; i++) if (installed[i].id === appId) return true;
      return false;
    },

    hostFor: function (appId) {
      return {
        appId: appId,
        invoke: function (command, args) {
          return fetch("/desktop/__os/invoke", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ appId: appId, command: command, args: args || {} }),
          }).then(function (r) { return r.json(); }).then(function (b) {
            if (!b.ok) throw new Error(b.error || "invoke failed");
            return b.result;
          });
        },
        /* Cross-app calls. An app may drive another app, but only through the
           OS — never by reaching into its DOM or its store. The OS stamps the
           CALLER's id on the resulting action, so "Brain read a document" is
           attributable even though Docs owns the document. */
        invokeApp: function (otherAppId, command, args) {
          return fetch("/desktop/__os/invoke", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ appId: otherAppId, command: command, args: args || {} }),
          }).then(function (r) { return r.json(); }).then(function (b) {
            if (!b.ok) throw new Error(b.error || "invoke failed");
            return b.result;
          });
        },
        confirm: function (o) { return confirmSheet(o); },
        observe: function (action) {
          /* appId comes from the closure, and the OS stamps it again server
             side. An app cannot log activity in another app's name. */
          return fetch("/desktop/__os/invoke", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ appId: appId, command: "__observe", args: action || {} }),
          }).catch(function () {});
        },
      };
    },

    mount: function (appId, body, w) {
      if (!MVApps.has(appId)) {
        /* Known to the workspace but not installed: claim the window and offer
           to install it. Falling through to a built-in demo here would show
           fake data for an app the user deliberately removed. */
        var pkgItem = null;
        for (var q = 0; q < catalogue.length; q++) {
          if (catalogue[q].appId === appId) pkgItem = catalogue[q];
        }
        if (!pkgItem) return false;
        MVApps.renderMissing(body, pkgItem);
        return true;
      }
      var app = null;
      for (var i = 0; i < installed.length; i++) if (installed[i].id === appId) app = installed[i];
      /* `?v=` is not cosmetic and not an HTTP concern — serve_from already sends
         cache-control: no-store. The browser keeps its OWN ES-module registry,
         keyed on the resolved URL, for the life of the page. Without a changing
         query the second install of an app re-runs the first install's code, and
         the developer concludes their fix did nothing. */
      var url = "/desktop/plugins/" + appId + "/" + (app.clientEntry || "app.js")
              + "?v=" + gen;

      /* Every plugin gets a unique attribute on its mount root so its CSS can
         be scoped to it. Plugin styles otherwise land in the same global sheet
         as the Console's, and a shared prefix silently wins or loses depending
         on load order — the Brain plugin's layout collapsed exactly this way
         because the Console already owns .br-canvas and .br-main. */
      body.setAttribute("data-mv-app", appId);
      body.innerHTML = '<div class="empty-msg">Loading ' + appId + '…</div>';
      var p = mods[url] || (mods[url] = import(url));
      p.then(function (mod) {
        body.innerHTML = "";
        /* The window object an app is handed carries its id and title, but
           interactive apps reach for win.addEventListener expecting a window —
           and without it they throw "win.addEventListener is not a function" and
           never mount. Give it one, delegating to the real window, and TRACK
           every listener so closing the app removes them all. Bound to `w` once
           and idempotently: two mounts of a multi-window app share the shim, and
           each window's listeners are cleaned when that window closes. */
        var tracked = [];
        if (typeof w.addEventListener !== "function") {
          w.addEventListener = function (type, fn, opts) {
            window.addEventListener(type, fn, opts); tracked.push([type, fn, opts]);
          };
          w.removeEventListener = function (type, fn, opts) {
            window.removeEventListener(type, fn, opts);
          };
        }
        var un = mod.mount(MVApps.hostFor(appId), body, w);
        /* Always store an unmounter, even if the app returned none, so the
           tracked global listeners are removed when the window closes. */
        live[w.id] = function () {
          try { if (typeof un === "function") un(); }
          finally { tracked.forEach(function (t) { window.removeEventListener(t[0], t[1], t[2]); }); tracked.length = 0; }
        };
      }).catch(function (e) {
        body.innerHTML = '<div class="empty-msg">' + appId + " could not load: " + e.message + "</div>";
      });
      return true;                     /* claimed, even while still loading */
    },

    /* The "this needs installing" panel. */
    renderMissing: function (body, item) {
      body.setAttribute("data-mv-app", "missing");
      body.innerHTML = "";
      var wrap = document.createElement("div");
      wrap.className = "mv-missing";
      var h = document.createElement("h3");
      h.textContent = item.name + " is not installed";
      var p = document.createElement("p");
      p.textContent = item.state === "needs-restart"
        ? "It is installed but the harness has not loaded it yet. Restart the harness and it will open here."
        : (item.description || "This app is available in your workspace.");
      wrap.appendChild(h);
      wrap.appendChild(p);

      var scopes = document.createElement("p");
      scopes.className = "sc";
      scopes.textContent = "Grants " + ((item.permissions.grant || []).join(", ") || "nothing") +
                           " · Refuses " + ((item.permissions.deny || []).join(", ") || "nothing");
      wrap.appendChild(scopes);

      if (item.state !== "needs-restart") {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "mv-missing-go";
        btn.textContent = "Install " + item.name;
        var note = document.createElement("span");
        note.className = "mv-missing-note";
        btn.addEventListener("click", function () {
          MVApps.confirm({
            title: "Install " + item.name + "?",
            detail: "This links the package into your profile and adds it to the composition.",
            rows: [
              { k: "Package", v: item.pkg + " " + item.version },
              { k: "Publisher", v: item.publisher },
              { k: "Grants", v: (item.permissions.grant || []).join(", ") || "nothing", tone: "grant" },
              { k: "Refuses", v: (item.permissions.deny || []).join(", ") || "nothing", tone: "deny" },
            ],
            confirm: "Install",
          }).then(function (ok) {
            if (!ok) return;
            btn.disabled = true;
            note.textContent = "Installing…";
            marketCall("install", item.dir).then(function (res) {
              note.textContent = res.message || (res.ok ? "Installed." : "Failed.");
              if (!res.ok) btn.disabled = false;
              return MVApps.refresh();
            }).catch(function (e) { note.textContent = e.message; btn.disabled = false; });
          });
        });
        var row = document.createElement("div");
        row.className = "mv-missing-row";
        row.appendChild(btn);
        row.appendChild(note);
        wrap.appendChild(row);
      }
      body.appendChild(wrap);
    },

    unmount: function (w) {
      var un = live[w.id];
      if (!un) return;
      delete live[w.id];
      try { un(); } catch (e) {}
    },
  };

  /**
   * Call one of the marketplace's mutating endpoints, and fail in words.
   *
   * A bare `fetch` rejects with TypeError("Failed to fetch") for every
   * network-level failure — the harness restarting, the port closing, the
   * process dying mid-install — and the UI printed that verbatim. It names the
   * API that failed rather than the thing that went wrong, which is the least
   * useful sentence available at exactly the moment someone needs to know
   * whether to retry.
   *
   * Installing genuinely does restart parts of the composition, so a single
   * retry after a short pause is the right behaviour rather than a workaround.
   */
  function marketCall(action, target) {
    var url = "/desktop/__os/market/" + action;
    function once() {
      return fetch(url, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ target: target }),
      }).then(function (r) {
        if (!r.ok && r.status >= 500) throw new Error("The harness returned " + r.status + ".");
        return r.json();
      });
    }
    return once().catch(function (first) {
      /* Only a network-level failure is worth retrying; a JSON error response
         already arrived and means something definite. */
      if (!(first instanceof TypeError)) throw first;
      return new Promise(function (r) { setTimeout(r, 1200); }).then(once).catch(function () {
        throw new Error(
          "Could not reach the harness. It may be restarting — wait a moment and try again. " +
          "If it keeps failing, check the terminal running 'dsh web'.",
        );
      });
    });
  }

  /* ---- the OS confirm sheet ----------------------------------------------
     window.confirm draws Chrome's own dialog: wrong typeface, wrong colours,
     the origin printed as a header, and no room for the detail that makes a
     permission decision informed. It also blocks the whole page. This is the
     same decision rendered in the OS's own language, with the scopes readable
     before the button rather than after it. */
  function confirmSheet(opts) {
    return new Promise(function (resolve) {
      var prev = document.activeElement;
      var back = document.createElement("div");
      back.className = "mv-sheet-back";
      back.setAttribute("role", "dialog");
      back.setAttribute("aria-modal", "true");
      back.setAttribute("aria-label", opts.title || "Confirm");

      var card = document.createElement("div");
      card.className = "mv-sheet";

      var h = document.createElement("h3");
      h.textContent = opts.title || "Are you sure?";
      card.appendChild(h);

      if (opts.detail) {
        var p = document.createElement("p");
        p.className = "mv-sheet-d";
        p.textContent = opts.detail;
        card.appendChild(p);
      }

      (opts.rows || []).forEach(function (r) {
        var row = document.createElement("div");
        row.className = "mv-sheet-row";
        var k = document.createElement("span");
        k.className = "k";
        k.textContent = r.k;
        var v = document.createElement("span");
        v.className = "v";
        if (r.tone) v.setAttribute("data-tone", r.tone);
        v.textContent = r.v;
        row.appendChild(k);
        row.appendChild(v);
        card.appendChild(row);
      });

      var acts = document.createElement("div");
      acts.className = "mv-sheet-acts";
      var cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "mv-sheet-cancel";
      cancel.textContent = opts.cancel || "Cancel";
      var ok = document.createElement("button");
      ok.type = "button";
      ok.className = "mv-sheet-ok";
      if (opts.danger) ok.setAttribute("data-danger", "true");
      ok.textContent = opts.confirm || "Confirm";
      acts.appendChild(cancel);
      acts.appendChild(ok);
      card.appendChild(acts);
      back.appendChild(card);
      document.body.appendChild(back);

      function close(v) {
        document.removeEventListener("keydown", onKey, true);
        back.remove();
        if (prev && prev.focus) prev.focus();
        resolve(v);
      }
      function onKey(e) {
        if (e.key === "Escape") { e.preventDefault(); close(false); }
        if (e.key === "Tab") {
          /* Keep focus inside: a permission dialog you can tab out of is a
             permission dialog you can answer by accident. */
          var f = [cancel, ok];
          var i = f.indexOf(document.activeElement);
          e.preventDefault();
          f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
        }
      }
      cancel.addEventListener("click", function () { close(false); });
      ok.addEventListener("click", function () { close(true); });
      back.addEventListener("click", function (e) { if (e.target === back) close(false); });
      document.addEventListener("keydown", onKey, true);
      /* Cancel takes focus, not Confirm — a stray Enter should decline. */
      cancel.focus();
    });
  }

  var sheetCss = document.createElement("style");
  sheetCss.textContent =
    ".mv-sheet-back{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.5);" +
      "backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:20px}" +
    ".mv-sheet{width:min(460px,94vw);background:var(--glass, #111);color:var(--tx,#fff);" +
      "border:1px solid var(--glass-line, rgba(255,255,255,.14));border-radius:16px;padding:20px 22px;" +
      "box-shadow:0 24px 70px rgba(0,0,0,.55);font-size:13.5px}" +
    ".mv-sheet h3{margin:0 0 7px;font-size:16px;letter-spacing:-.01em}" +
    ".mv-sheet-d{margin:0 0 14px;color:var(--tx-3,#9a9aa2);font-size:13px;line-height:1.55}" +
    ".mv-sheet-row{display:flex;gap:12px;padding:6px 0;border-top:1px solid var(--glass-line, rgba(255,255,255,.09))}" +
    ".mv-sheet-row .k{color:var(--tx-4,#75757d);font-size:11.5px;min-width:82px;padding-top:1px}" +
    ".mv-sheet-row .v{flex:1;font-family:var(--mono,monospace);font-size:12px;color:var(--tx-2,#c7c7cc);" +
      "word-break:break-word}" +
    ".mv-sheet-row .v[data-tone='grant']{color:var(--private,#3FCF95)}" +
    ".mv-sheet-row .v[data-tone='deny']{color:var(--public,#E0A33C)}" +
    ".mv-sheet-acts{display:flex;gap:9px;justify-content:flex-end;margin-top:18px}" +
    ".mv-sheet-acts button{min-height:38px;padding:0 18px;border-radius:10px;font:inherit;font-size:13px;" +
      "cursor:pointer;border:1px solid var(--glass-line-2, rgba(255,255,255,.22));background:var(--glass-2, #1a1a1e);" +
      "color:var(--tx,#fff)}" +
    ".mv-sheet-acts button:hover{border-color:var(--tx-4,#75757d)}" +
    ".mv-sheet-ok{border-color:var(--private,#3FCF95)!important;color:var(--private,#3FCF95)!important}" +
    ".mv-sheet-ok[data-danger='true']{border-color:var(--accent,#FF5A60)!important;color:var(--accent,#FF5A60)!important}" +
    ".mv-sheet-acts button:focus-visible{outline:2px solid var(--signal,#8B7CFF);outline-offset:2px}" +
    ".mv-missing{padding:30px 32px;max-width:52ch}" +
    ".mv-missing h3{margin:0 0 8px;font-size:16px}" +
    ".mv-missing p{margin:0 0 12px;color:var(--tx-3,#9a9aa2);font-size:13.5px;line-height:1.6}" +
    ".mv-missing .sc{font-family:var(--mono,monospace);font-size:11.5px;color:var(--tx-4,#75757d)}" +
    ".mv-missing-row{display:flex;gap:11px;align-items:center;margin-top:16px;flex-wrap:wrap}" +
    ".mv-missing-go{min-height:36px;padding:0 16px;border-radius:9px;font:inherit;font-size:13px;cursor:pointer;" +
      "background:transparent;color:var(--private,#3FCF95);border:1px solid currentColor}" +
    ".mv-missing-note{font-size:12.5px;color:var(--tx-3,#9a9aa2)}";
  document.head.appendChild(sheetCss);

  MVApps.confirm = confirmSheet;
  window.MVConfirm = confirmSheet;

  /* ---- questions the agent asks -----------------------------------------
     `ask_user_question` works, and has all along. What was missing is a
     listener.

     The provider slot on `ctx.userQuestions` is already claimed — by the
     api-gateway (`dsh-host-apiproxy`), which registers unconditionally at
     startup. Registering our own would throw DUPLICATE_PROVIDER, so the
     instinct to "add a provider" is exactly wrong here. That provider pushes a
     `question/requested` envelope onto the SAME mux this file already
     subscribes to, then waits.

     So the frames were arriving all along and nothing was listening — the same
     shape as the tool/call diffs the Code app used to discard, and the same
     shape as the approval bar in `app.js`, a working implementation the Console
     never script-tags. The agent could always ask; nobody was in the room.

     Answering is a `client-response` posted back with the frame's own rpcId. */
  var Questions = {
    live: {},                     /* rpcId -> node, for replay de-duplication */
    claims: {},                   /* sessionId -> claim count */

    /* An app that renders questions inline claims its session so this overlay
       stands down for it. Returns the release, so a claim is unmount-safe. */
    claim: function (sessionId) {
      if (!sessionId) return function () {};
      Questions.claims[sessionId] = (Questions.claims[sessionId] || 0) + 1;
      var released = false;
      return function () {
        if (released) return;
        released = true;
        var left = (Questions.claims[sessionId] || 1) - 1;
        if (left > 0) Questions.claims[sessionId] = left;
        else delete Questions.claims[sessionId];
      };
    },

    css: function () {
      if (document.getElementById("mvq-css")) return;
      var s = document.createElement("style");
      s.id = "mvq-css";
      /* Literal fallbacks on every colour: this can appear before a theme
         stylesheet has applied, and a bare var() would render invisible. */
      s.textContent =
        ".mvq{position:fixed;inset:0;z-index:420;display:flex;align-items:center;" +
        "justify-content:center;padding:20px;background:rgba(6,8,11,.55)}" +
        ".mvq-box{width:min(520px,100%);max-height:100%;overflow-y:auto;border-radius:13px;" +
        "padding:18px 20px;background:var(--bg-2,#14171c);color:var(--tx,#fff);" +
        "border:1px solid var(--glass-line-2,rgba(255,255,255,.14));box-shadow:0 18px 50px rgba(0,0,0,.5)}" +
        ".mvq-h{font-size:11px;text-transform:uppercase;letter-spacing:.09em;" +
        "color:var(--tx-4,#6d7480);margin-bottom:12px}" +
        ".mvq-q{font-size:14.5px;font-weight:600;line-height:1.45;margin:0 0 4px}" +
        ".mvq-d{font-size:12.5px;line-height:1.55;color:var(--tx-3,#9aa1ad);margin:0 0 10px}" +
        ".mvq-opts{display:flex;flex-direction:column;gap:6px;margin-bottom:14px}" +
        ".mvq-opt{display:flex;gap:9px;align-items:flex-start;padding:9px 11px;border-radius:9px;" +
        "cursor:pointer;border:1px solid var(--glass-line,rgba(255,255,255,.11));" +
        "background:var(--glass-1,rgba(255,255,255,.03))}" +
        ".mvq-opt:hover{background:var(--glass-3,rgba(255,255,255,.09))}" +
        ".mvq-opt[aria-checked=true]{border-color:var(--accent,#3b82f6)}" +
        ".mvq-opt b{font-size:13px;font-weight:600;display:block}" +
        ".mvq-opt span{font-size:12px;color:var(--tx-3,#9aa1ad);line-height:1.45}" +
        ".mvq-other{width:100%;font:inherit;font-size:13px;padding:8px 10px;border-radius:8px;" +
        "background:var(--glass-1,rgba(255,255,255,.04));color:var(--tx,#fff);" +
        "border:1px solid var(--glass-line-2,rgba(255,255,255,.14));margin-bottom:14px}" +
        ".mvq-foot{display:flex;gap:8px;justify-content:flex-end}" +
        ".mvq-foot button{min-height:32px;padding:0 15px;font:inherit;font-size:12.5px;" +
        "border-radius:8px;cursor:pointer;border:1px solid var(--glass-line-2,rgba(255,255,255,.14));" +
        "background:var(--glass-2,rgba(255,255,255,.06));color:var(--tx-2,#c6cad2)}" +
        ".mvq-foot button.p{background:var(--accent,#3b82f6);border-color:transparent;color:#fff}";
      document.head.appendChild(s);
    },

    show: function (rpcId, p) {
      if (Questions.live[rpcId]) return;            /* the host replays on reconnect */
      if (p && p.sessionId && Questions.claims[p.sessionId]) return;
      Questions.css();
      var questions = p.questions || [];
      if (!questions.length) return;

      var wrap = document.createElement("div");
      wrap.className = "mvq";
      wrap.setAttribute("role", "dialog");
      wrap.setAttribute("aria-modal", "true");
      var box = document.createElement("div");
      box.className = "mvq-box";
      var h = document.createElement("div");
      h.className = "mvq-h";
      h.textContent = "The agent is asking";
      box.appendChild(h);

      /* One answer object per question, built as the user picks. `selected`
         holds option LABELS, not indices — the harness matches on the label. */
      var state = questions.map(function (q) { return { id: q.id, selected: [], custom: "" }; });

      questions.forEach(function (q, qi) {
        var qt = document.createElement("p");
        qt.className = "mvq-q";
        qt.textContent = q.question || "";
        box.appendChild(qt);
        if (q.detail) {
          var d = document.createElement("p");
          d.className = "mvq-d";
          d.textContent = q.detail;
          box.appendChild(d);
        }
        var opts = document.createElement("div");
        opts.className = "mvq-opts";
        (q.options || []).forEach(function (o) {
          var b = document.createElement("div");
          b.className = "mvq-opt";
          b.setAttribute("role", q.multiSelect ? "checkbox" : "radio");
          b.setAttribute("aria-checked", "false");
          b.setAttribute("tabindex", "0");
          var lab = document.createElement("b");
          lab.textContent = o.label;
          b.appendChild(lab);
          if (o.description) {
            var ds = document.createElement("span");
            ds.textContent = o.description;
            b.appendChild(ds);
          }
          var pick = function () {
            var s = state[qi];
            if (q.multiSelect) {
              var at = s.selected.indexOf(o.label);
              if (at >= 0) s.selected.splice(at, 1); else s.selected.push(o.label);
            } else {
              s.selected = [o.label];
              /* Single-select: clear the siblings so the radio reads true. */
              for (var n = 0; n < opts.children.length; n++) {
                opts.children[n].setAttribute("aria-checked", "false");
              }
            }
            b.setAttribute("aria-checked", String(s.selected.indexOf(o.label) >= 0));
          };
          b.addEventListener("click", pick);
          b.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
          });
          opts.appendChild(b);
        });
        box.appendChild(opts);

        /* Free text is always offered. A question with no options is free-text
           only, and even with options the harness supports `custom` — refusing
           to offer it would make some questions unanswerable. */
        var other = document.createElement("input");
        other.className = "mvq-other";
        other.placeholder = (q.options || []).length ? "Or answer in your own words…" : "Your answer…";
        other.setAttribute("aria-label", q.question || "Answer");
        other.addEventListener("input", function () { state[qi].custom = other.value; });
        box.appendChild(other);
      });

      var foot = document.createElement("div");
      foot.className = "mvq-foot";
      var skip = document.createElement("button");
      skip.type = "button";
      skip.textContent = "Skip";
      var send = document.createElement("button");
      send.type = "button";
      send.className = "p";
      send.textContent = "Answer";
      foot.appendChild(skip);
      foot.appendChild(send);
      box.appendChild(foot);
      wrap.appendChild(box);
      document.body.appendChild(wrap);
      Questions.live[rpcId] = wrap;

      var reply = function (answers) {
        send.disabled = skip.disabled = true;
        fetch("/api/respond", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            type: "client-response",
            rpcId: rpcId,
            result: { ok: true, value: { sessionId: p.sessionId, answer: { answers: answers } } },
          }),
        }).catch(function () { /* the resolved frame, or a retry, settles this */ })
          .then(function () { Questions.close(rpcId); });
      };

      send.addEventListener("click", function () {
        reply(state.map(function (s) {
          var a = { id: s.id, selected: s.selected };
          /* Single-select with free text: `custom` stands in for the choice,
             which is why it is only sent when it has content. */
          if (s.custom) a.custom = s.custom;
          return a;
        }));
      });
      /* A skipped question is preserved as {id, selected: []} rather than
         dropped — the harness expects one answer item per question. */
      skip.addEventListener("click", function () {
        reply(state.map(function (s) { return { id: s.id, selected: [] }; }));
      });
    },

    close: function (rpcId) {
      var n = Questions.live[rpcId];
      if (n) { n.remove(); delete Questions.live[rpcId]; }
    },
  };

  MVDsh.on(function (kind, p, frame) {
    if (kind === "question/requested") Questions.show(frame && frame.rpcId, p);
    /* The host emits this when the question is answered, cancelled, or claimed
       elsewhere — including by another tab. Close on it rather than only on our
       own reply, or a question answered in one window lingers in another. */
    if (kind === "question/resolved") {
      Object.keys(Questions.live).forEach(function (id) { Questions.close(id); });
    }
  });

  window.MVQuestions = Questions;
  window.MVApps = MVApps;
  window.MVDsh = MVDsh;
  connect();
  MVApps.refresh();
  /* MVHost is defined inside the Console closure, which runs after this file.
     Re-scan once it exists so newly installed apps get their icons. */
  (function waitForHost() {
    var tries = 0;
    var t = setInterval(function () {
      if (window.MVHost) { clearInterval(t); MVApps.refresh(); }
      else if (++tries > 100) clearInterval(t);
    }, 200);
  })();
  /* ---- bringing the picker up ---------------------------------------------
     This used to be a single init() at page load, and that was the bug behind
     "the models are missing until I refresh".

     The desktop no longer starts at page load — it starts when someone signs
     in, without navigating. So one attempt at load runs while the boot screen
     is still up, and if it fails or returns nothing there is no second chance:
     signing in changes no URL, fires no load event, and re-fetches nothing.

     So: try at load (harmless, and right when a session cookie is already
     present), and expose a retry the Console calls after sign-in.
  ------------------------------------------------------------------------ */
  var modelsReady = false;

  function bringUpPicker() {
    return MVDsh.init().then(function (groups) {
      /* Restore the global model picker in the menu bar, WITH its "Add a
         model" section (injectPicker wires openAddModel). The Assistant's own
         composer picker is separate — it lives in the plugin and is untouched
         — so the two coexist: the header sets the OS-wide default, the composer
         overrides it per conversation. An earlier merge removed this header
         picker on the reasoning that model choice belongs only to the composer;
         keeping both is the asked-for behaviour, and it is what also brings the
         "add a model" flow back. */
      modelsReady = injectPicker(groups);
      return modelsReady;
    }).catch(function (e) {
      /* Signed out this is expected, so it is not an error the user should see.
         It becomes one only if it still fails after sign-in. */
      console.debug("MVDsh.init deferred:", e.message);
      return false;
    });
  }

  /** Called by the Console once a session exists. Safe to call repeatedly. */
  MVDsh.refresh = function () {
    /* The app list has the SAME problem the picker had, and fixing only the
       picker left it in place: `MVApps.refresh()` runs at load, while the boot
       screen is still up, so `/desktop/__os/apps` answers 401, the catch
       swallows it, and `installed` stays empty for the rest of the session.
       Every plugin then failed `MVApps.has()`, every window fell through to the
       Console's built-in demo mount, and all thirteen apps silently showed
       mock data — the marketplace's invented listings were this bug.

       So re-scan here too. Unconditional, unlike the picker's `modelsReady`
       short-circuit: apps can be installed and removed while signed in, and
       this is also the path the marketplace calls after an install. */
    var apps = MVApps.refresh().then(function (list) {
      /* A window opened before the list arrived is showing the built-in. It
         cannot fix itself — content mounts exactly once — so remount it now
         that the plugin is known. */
      if (window.MVHost && window.MVHost.remount) window.MVHost.remount();
      return list;
    });
    if (modelsReady) return apps.then(function () { return true; });
    return apps.then(bringUpPicker);
  };

  bringUpPicker();
})();
