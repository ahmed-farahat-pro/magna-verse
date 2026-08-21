/**
 * Shell, filesystem and web, borrowed from the harness rather than rebuilt.
 *
 * `app-workflow` used to carry 254 lines of `child_process.spawn`,
 * `fs/promises` and `fetch`, on the reasoning that the harness's own `bash`,
 * `read` and `web_fetch` TOOLS are `disabled: true` at the host plane and live
 * inside an agent preset's realm. That part was true. The conclusion drawn from
 * it was not.
 *
 * What is disabled is the tool — the model-facing wrapper. The SEAM underneath
 * is mounted at the root plane and injectable: `ctx.fs`, `ctx.shell`,
 * `ctx.web`. Probing the live context from this exact plugin returns 26 of 28
 * services, those three among them. The tools are in a realm we are not in; the
 * capabilities never were.
 *
 * Borrowing them is not merely less code. It is:
 *
 *   · **Confinement.** `ctx.shell.resolve()` stamps the sandbox policy onto
 *     every spec, and the backend refuses to run without one. The hand-written
 *     version spawned `/bin/sh` with the harness's own environment and no
 *     confinement of any kind.
 *   · **Containment.** `ctx.fs` takes an `FsTarget` minted by `resolve()`, and
 *     a target you did not resolve is a target you were not allowed to reach.
 *     The hand-written version took a string and called `writeFile`.
 *   · **Portability.** `dsh-shell` has POSIX and PowerShell backends chosen at
 *     compose time. The hand-written version branched on `process.platform`
 *     inline, in one function, forever.
 *
 * ── Why this lives in the OS and not in the app ─────────────────────────────
 * An app plugin reaches the OS and nothing else. That boundary is what makes
 * apps replaceable and their activity attributable, and it would be odd to
 * defend it against `ctx.tools` and then let thirteen plugins each hold a live
 * shell. So the OS injects the three seams and hands apps a narrow, attributed
 * surface: every call is stamped with the calling app and journalled by the
 * same path a click takes.
 *
 * ── Optional by construction ────────────────────────────────────────────────
 * Injected through `ctx.inject(names, cb)` rather than the module's `inject`
 * export. Cordis holds a plugin inactive until every declared injection
 * resolves, so naming `shell` at module level would mean the whole desktop
 * refuses to start on a profile that composes the harness differently. Here a
 * missing seam costs exactly the nodes that need it, and says so.
 *
 * @module @magna/os/sys
 */

/** Cap borrowed output the same way the old implementation did. */
const MAX_OUT = 256 * 1024;

const clip = (s) => {
  const text = typeof s === "string" ? s : String(s ?? "");
  return text.length > MAX_OUT ? text.slice(0, MAX_OUT) : text;
};

/**
 * Build the OS's system surface.
 *
 * @param ctx  the OS plugin's own context
 * @returns {{available(): string[], missing(): string[], shell, read, write, list, http}}
 */
export function createSys(ctx) {
  /* Held here as they arrive. `ctx.inject` fires its callback once the named
     services exist and disposes it if they go away, so these are live handles
     rather than a snapshot taken at boot. */
  const seam = {
    fs: null, shell: null, web: null, subprocess: null,
    /* `agents` first, because several seams below authorize by Agent OBJECT
       IDENTITY rather than by id string, and none of them can be reached
       without resolving the live one. */
    agents: null, terminals: null, tokenMeter: null, sessions: null,
    sessionProjections: null, settings: null, skills: null, subagents: null,
    attachments: null,
  };

  /* Announced as they land, because some land after anyone has looked.
     `dsh-settings-file` is the only one of these thirteen with an
     `async *[Service.init]` — a file read plus a chokidar watcher — so it is
     not in the container on the next macrotask, and neither `seam.settings` nor
     `ctx.get("settings")` finds it there. Any probe taken at boot therefore
     reports it absent and is simply early.
     This is what lets the boot line correct itself instead of standing as a
     permanent, confident, wrong claim — which is what it did for months. */
  let onArrive = null;
  const arrive = (name, svc) => { seam[name] = svc; if (onArrive) onArrive(name); };

  ctx.inject(["fs"], (scope) => arrive("fs", scope.fs));
  ctx.inject(["shell"], (scope) => arrive("shell", scope.shell));
  ctx.inject(["web"], (scope) => arrive("web", scope.web));
  /* Injected HERE rather than in the plugin's module-level `inject` array,
     which is the whole point of this file: a profile that does not compose
     `subprocess` costs the steps that need it, not the desktop. */
  ctx.inject(["subprocess"], (scope) => arrive("subprocess", scope.subprocess));

  /* One call per seam, deliberately. `ctx.inject(["a","b"], cb)` holds the
     callback until BOTH exist, so a single grouped call would mean one absent
     service silently costs every feature in the group. Nine calls is the price
     of nine independent failure modes — which is what available() and missing()
     exist to report. */
  ctx.inject(["agents"], (scope) => arrive("agents", scope.agents));
  ctx.inject(["terminals"], (scope) => arrive("terminals", scope.terminals));
  ctx.inject(["tokenMeter"], (scope) => arrive("tokenMeter", scope.tokenMeter));
  ctx.inject(["sessions"], (scope) => arrive("sessions", scope.sessions));
  ctx.inject(["sessionProjections"], (scope) => arrive("sessionProjections", scope.sessionProjections));
  ctx.inject(["settings"], (scope) => arrive("settings", scope.settings));
  ctx.inject(["skills"], (scope) => arrive("skills", scope.skills));
  ctx.inject(["subagents"], (scope) => arrive("subagents", scope.subagents));
  ctx.inject(["attachments"], (scope) => arrive("attachments", scope.attachments));

  /** Does the container have this service, whether or not we hold a handle?

      Wrapped because `ctx.get` throws for a name the container has never heard
      of, and "never heard of" and "not composed" are the same answer here. */
  function resolves(name) {
    try { return ctx.get(name) !== undefined; } catch { return false; }
  }

  /** Fail with the reason, not with `undefined is not a function`.

      Falls back to `ctx.get` for the same reason `available()` does: a seam
      whose init is asynchronous is reachable before its injection callback has
      fired, and refusing it in that window produced the most confidently wrong
      sentence in this file — "this profile does not compose ctx.settings" —
      about a seam the profile composes and the harness's own RPC uses. */
  function need(name) {
    const s = seam[name] || (resolves(name) ? ctx.get(name) : null);
    if (!s) {
      throw new Error(
        'This step needs ctx.' + name + ', which this profile does not compose. ' +
        'Check GET /desktop/__os/capabilities.',
      );
    }
    return s;
  }

  /**
   * The namespaces a person may change from the desktop.
   *
   * An allow-list, not a deny-list, and the polarity is the point: a plugin
   * that registers a new namespace tomorrow is read-only here until somebody
   * decides otherwise, rather than editable by default because nobody thought
   * to exclude it.
   *
   * What is on it, and why each one earned a place:
   *
   *   permission        which of the three presets new sessions start on. The
   *                     deployment currently defaults to `danger-full-access`,
   *                     the most permissive of the three, and until now there
   *                     was no way to see that from the desktop, let alone
   *                     change it.
   *   agent-presets     the default agent preset. Set to `cordis` here, which
   *                     fails to mount on this profile — mv-dsh.js works around
   *                     it per-session with a paragraph of explanation. This is
   *                     where the actual fix lives.
   *   llm-pi-ai         model providers. Already written from the browser by
   *                     the Add-a-model sheet; named here so the in-process
   *                     path agrees with the RPC path.
   *   agent-default-model  which model a new session starts on.
   *   ui-theme          light/dark/system, so the OS and the harness agree.
   *
   * Deliberately absent: `shell`, `permission`-adjacent internals, and anything
   * a plugin registered for itself. Those have owners.
   */
  const SETTABLE = new Set([
    "permission", "agent-presets", "llm-pi-ai", "agent-default-model", "ui-theme",
  ]);

  /** Cap a list the way clip() caps a string: a browser table is not a dump. */
  const MAX_ROWS = 500;
  const rows = (a) => (Array.isArray(a) ? a.slice(0, MAX_ROWS) : []);

  /* ---- live PTY state, held here because it cannot be held anywhere else --
     `terminals.startSend()` hands back a TerminalSendOperation: a live object
     carrying a promise and a reader. Every method below is reached from a
     browser round-trip, so that object can never be the thing that crosses —
     which is why the four terminal methods look like a device driver rather
     than like the seam. The operation stays in this Map and the browser polls
     terminalRead() against an offset instead.

     Keyed by the PTY id the registry minted, NOT by the agent session id: one
     agent may own several terminals. The two are both opaque strings and the
     spawn result calls the PTY one `sessionId`, which is the single easiest
     thing to confuse here. */
  const ptys = new Map();

  /** Scrollback kept per terminal. A window shows a screen, not a dump. */
  const PTY_BUF = 512 * 1024;

  function ptyState(id) {
    let st = ptys.get(id);
    if (!st) {
      st = {
        base: 0,          /* chars dropped off the front, so offsets stay absolute */
        buf: "",
        op: null,         /* the live send, or null when nothing is running */
        waitReason: null,
        status: "running",
        truncated: false,
        error: null,
      };
      ptys.set(id, st);
    }
    return st;
  }

  function ptyAppend(st, text) {
    if (!text) return;
    st.buf += text;
    /* Drop from the FRONT and count what was dropped. The browser holds an
       offset across polls; discarding silently would leave it pointing at the
       wrong place and the window would replay old output as new. */
    if (st.buf.length > PTY_BUF) {
      const cut = st.buf.length - PTY_BUF;
      st.buf = st.buf.slice(cut);
      st.base += cut;
      st.truncated = true;
    }
  }

  /**
   * Consume whatever the live send has produced since the last poll.
   *
   * Only while `op` is set, and that guard is the whole subtlety: `done`
   * settles with a `viewport` that is a SNAPSHOT of the operation's buffer
   * where `readOutput()` is a CONSUME of it. Draining after settlement would
   * therefore append the tail of the command's output a second time — the
   * classic double-echo that looks like the shell repeating itself.
   */
  function ptyDrain(st) {
    if (!st.op) return;
    const r = st.op.readOutput();
    ptyAppend(st, r.delta);
    if (r.truncated) st.truncated = true;
  }

  /**
   * The exact live Agent for a session.
   *
   * Several seams authorize by OBJECT IDENTITY, not by id string — `terminals`
   * tests `agents.get(owner.id) === owner`, and `userQuestions` does the same
   * and then demands a runtime root. So a cached Agent from a session that has
   * since been replaced fails as OWNER_NOT_LIVE, which reads like an
   * authorization bug and is really a staleness bug. Resolve fresh every call
   * and never hold one.
   */
  function agentOf(sessionId) {
    const a = need("agents").get(sessionId);
    if (!a) throw new Error("This needs a live agent session; " + sessionId + " is not running.");
    return a;
  }

  return {
    /* Two sources, and the second one exists because the first lies at boot.
       `seam[k]` is filled by a `ctx.inject` callback, which fires when the
       service becomes injectable. `dsh-settings-file` is the ONLY one of these
       thirteen with an `async *[Service.init]` — it reads a file and builds a
       chokidar watcher before it publishes — so a probe taken on the next
       macrotask finds every other seam and misses that one.

       That is not hypothetical: it printed `seams absent (1): settings` for
       months, an audit read the line, and "Settings needs a real seam" went
       into a worklist as blocked. The seam was fine; the instrument was early.

       `ctx.get(name)` asks the container directly and does not care whether we
       have been handed a reference yet, so it answers correctly at any moment.
       The cached handle is still preferred when present — it is what every
       wrapper here actually calls — and `ctx.get` is the fallback that stops a
       not-yet-injected seam being reported as a missing one. */
    available: () => Object.keys(seam).filter((k) => seam[k] || resolves(k)),
    missing: () => Object.keys(seam).filter((k) => !seam[k] && !resolves(k)),

    /** Called with a seam's name each time one lands. One listener, which is
        all the boot report needs; a second caller should take a disposer. */
    onSeam: (fn) => { onArrive = fn; },

    /* ---- who is running right now -------------------------------------
       For a Task Manager that reports rather than invents. Returns plain
       fields only: an Agent is a live object with methods, and handing one to
       a browser over the command bus would serialise to noise. */
    agents() {
      const svc = need("agents");
      const roots = new Set(svc.roots().map((a) => a.id));
      return rows(svc.list()).map((a) => ({
        id: a.id,
        status: a.status,                    /* 'idle' | 'running' */
        root: roots.has(a.id),               /* false means it is a child of another agent */
      }));
    },

    /* ---- what a session has actually cost -----------------------------
       `measure` needs the Session object, not its id, so this resolves one
       and returns counts a table can render. Note what is NOT here: money.
       The meter counts tokens; converting to a currency needs a price list
       the harness does not hold, so inventing one here would recreate the
       hardcoded figures this is meant to replace. */
    tokens(sessionId) {
      const store = need("sessions");
      const session = store.get ? store.get(sessionId) : null;
      if (!session) throw new Error("No session " + sessionId + ".");

      /* The per-bucket counts come from the PROJECTION, not from the meter.
         `tokenMeter.measure()` returns {logRevision, baseline, surfaceTokens,
         surfaceDeltaTokens, totalTokens, nodes} — a context-occupancy surface.
         The four buckets below are `TokenUsageProjection`, reachable only as
         sessionProjections.snapshot(session).values.tokenUsage.

         The first version of this method read the bucket names straight off
         measure(). None of them exist there, so every field came back
         `undefined ?? 0` and the table rendered zeros for every session — worse
         than the invented figures this work exists to delete, because a zero
         looks like a measurement. Reading fields off the wrong object, with no
         error, is the single most repeated failure in this codebase. */
      const snap = need("sessionProjections").snapshot(session);
      const u = (snap && snap.values && snap.values.tokenUsage) || null;
      if (!u) {
        /* No projection yet means no turn has been taken. Say so rather than
           reporting zeros, which a caller cannot tell from a measured nothing. */
        return { sessionId, measured: false };
      }
      const input = u.uncachedInputTokens || 0;
      const output = u.outputTokens || 0;
      const cacheRead = u.cacheReadTokens || 0;
      const cacheWrite = u.cacheWriteTokens || 0;
      const out = {
        sessionId, measured: true,
        input, output, cacheRead, cacheWrite,
        total: input + output + cacheRead + cacheWrite,
      };

      /* Context pressure, when the projection carries it: the one number a
         person actually acts on, because it says how close this session is to
         needing compaction. */
      const p = snap.values.contextPressure;
      if (p && p.contextWindow) {
        out.contextWindow = p.contextWindow;
        out.contextUsed = p.projectedTokens ?? p.pressureTokens ?? null;
      }
      return out;
    },

    /* ---- the deployment's own settings --------------------------------
       `describe()` reports every registered namespace with its current value
       and whether a change applies live or needs a restart.

       Reads are unrestricted; writes are NOT, and the allow-list below is the
       reason. The original comment here said writing "goes through a namespace
       scope that the owning plugin holds, so a blanket setter from an app would
       be a way to corrupt another plugin's config with no schema behind it" —
       correct about the danger, wrong about the remedy, because it concluded
       the wrapper should be read-only and then nothing called it at all.

       The seam does validate against each namespace's registered schema, so a
       malformed write is rejected. What it cannot judge is whether a desktop
       app has any business touching a given namespace. That is a decision, and
       it is made here, once, by name. */
    settings(opts = {}) {
      const svc = need("settings");
      return rows(svc.describe({ redactSecrets: opts.redactSecrets !== false })).map((d) => ({
        ns: d.ns,
        value: d.value,
        applies: d.applies,                  /* 'live' | 'restart' */
        revision: d.revision,
        /* Present but never the value — `set` says whether a secret exists. */
        secrets: (d.secrets || []).map((s) => ({ path: s.path, set: !!s.set })),
        /* So a UI can grey out what it must not offer, rather than offering it
           and discovering the refusal on submit. */
        writable: SETTABLE.has(d.ns),
      }));
    },

    /**
     * Change one namespace.
     *
     * `expectedRevision` is passed through and not optional in practice: two
     * desktops open on the same deployment is the ordinary case, not the
     * exotic one, and without it the second write silently wins over a value
     * the first person is still looking at.
     *
     * @param ns    a namespace from SETTABLE
     * @param ops   [{op:'set'|'unset', path:[...], value?}]
     * @param rev   the revision `settings()` reported for that namespace
     */
    async settingsWrite(ns, ops, rev) {
      const svc = need("settings");
      if (!SETTABLE.has(ns)) {
        throw new Error(
          'The desktop does not change "' + ns + '". It may change: ' +
          [...SETTABLE].join(", ") + ".",
        );
      }
      if (!Array.isArray(ops) || !ops.length) throw new Error("Nothing to change.");
      for (const op of ops) {
        if (op.op !== "set" && op.op !== "unset") throw new Error('Each op must be "set" or "unset".');
        if (!Array.isArray(op.path) || !op.path.length) throw new Error("Each op needs a path.");
      }
      /* `mutate(ns, ops, expectedRevision)` — three positional arguments on the
         provider. Not `scope(ns).mutate({...})`: `register()` returns a scope
         and only its OWNER holds one, which a desktop app is not.

         `mutate` rather than `update` is the right path for exactly our case,
         and the .d.ts says why: ops "are applied to the section as it stands
         when the write reaches the front of the queue, so a caller never has to
         restate fields it did not touch — and, crucially, cannot delete fields
         it never saw. This is the write path for any caller holding a redacted
         view." Every caller here holds a redacted view, because secrets are
         always redacted on the way out. */
      try {
        await svc.mutate(ns, ops, rev);
      } catch (e) {
        /* SETTINGS_CONFLICT means somebody else changed this while the form was
           open. Say that, rather than the seam's revision arithmetic. */
        if (e && e.code === "SETTINGS_CONFLICT") {
          throw new Error("Someone changed this setting while you had it open. Reopen it and try again.");
        }
        throw e;
      }
      return { ns, ops: ops.length };
    },

    /* ---- which models can read a picture --------------------------------
       The one fact the desktop cannot get any other way.

       `llm.models` over the wire returns {id, name, description, reasoning} and
       nothing else — the schema in dsh-host-apiproxy drops `inputModalities`
       before it leaves the process. So the model picker, which badges every
       model with where it runs, has no way to badge whether it can see. The
       consequence is not cosmetic: the default pick is a local coder model that
       is text-only, so the first time anyone drops a screenshot the harness
       answers MODEL_DOES_NOT_SUPPORT_IMAGES and the feature reads as broken.

       `resolveModelInfo` has it in-process. Note what the harness means by
       absence, from its own docstring: "absent means unknown, while an explicit
       omission is negative capability" — so `undefined` is NOT "no". A model
       whose adapter declares nothing is unknown, and a UI that renders unknown
       as "cannot see" would hide working models. Three states, kept as three. */
    async modalities(pairs) {
      const svc = need("llm");
      const want = rows(Array.isArray(pairs) ? pairs : []);
      const out = [];
      for (const p of want) {
        const provider = String((p && p.provider) || "");
        const model = String((p && p.model) || "");
        if (!provider || !model) continue;
        try {
          const info = await svc.resolveModelInfo(provider, model);
          const modes = info && info.inputModalities;
          out.push({
            provider, model,
            /* true / false / null — and null is honest rather than pessimistic. */
            image: modes === undefined || modes === null ? null : modes.includes("image"),
            contextWindow: (info && info.contextWindow) || null,
          });
        } catch (e) {
          /* A route with no credential throws here. That is not "cannot see" —
             it is "cannot ask", and the difference matters to the caller. */
          out.push({ provider, model, image: null, unknown: e.message });
        }
      }
      return { models: out };
    },

    /* ---- what a session is allowed to do -------------------------------
       Asked of the seam rather than hardcoded. The three presets in this
       deployment come from a table in the profile patch, and a fourth added
       there tomorrow should appear here without anyone editing a list in a
       browser — which is exactly the mistake the invented marketplace
       catalogue made.

       `sandbox` and `approval` are the whole of a preset: what the filesystem
       fence is, and whether a person is asked before a tool runs. Two knobs,
       and worth showing both, because "danger-full-access" names the first and
       says nothing about the second — it is the one that also turns the asking
       off. */
    permissionPresets() {
      const svc = need("permissionPresets");
      const names = svc.names || [];
      return {
        current: svc.defaultPreset,
        presets: names.map((name) => {
          let spec = {};
          try { spec = svc.resolve(name) || {}; } catch { spec = {}; }
          return {
            name,
            label: spec.name || name,
            description: spec.description || "",
            sandbox: spec.sandbox || null,
            approval: spec.approval || null,
          };
        }),
      };
    },

    /* ---- skills the agent could use ------------------------------------
       Silence rather than an error is the expected outcome here: the registry
       is composed but `skill-filesystem` — the provider that reads them off
       disk — is disabled in the web profile, so this legitimately returns an
       empty list. The caller should say "none configured", not "failed".

       Which is exactly what the previous body could never do. It iterated
       `svc.collect()` with `for await`, and `collect` is the registry's PRIVATE
       method: it requires an options object and returns a Promise of a Map, so
       the call threw `Cannot read properties of undefined (reading 'cwd')`
       before an empty catalogue could ever be reported. The one outcome this
       seam exists to explain was the one outcome it turned into a failure.
       `list()` is the public read (SkillRegistry.list -> SkillSummary[]).

       No `scope` is passed, deliberately: omitting it reads the global layer
       alone, which is the desktop-wide catalogue rather than one agent's view. */
    async skills() {
      const svc = need("skills");
      return rows(await svc.list({})).map((s) => ({
        /* SkillSummary carries no id — the kebab-case `name` IS the address you
           pass to `get()`. Both fields are kept so a browser has a stable key. */
        id: s.name,
        name: s.name,
        description: s.description ?? "",
        /* Which provider produced it. Empty here forever in this profile, but
           it is the field that turns "no skills" into a statement about
           composition rather than about the user's disk. */
        provider: s.provider ?? "",
      }));
    },

    /* ---- who the agent can delegate TO ----------------------------------
       Not "which children are running" — that is agents() above. This is the
       PROVIDER REGISTRY: the named transports a delegation can be started on.
       Unlike the single-executor seams, several providers coexist here (the
       shape mirrors the LLM adapter registry), and `list()` returns their names
       in registration order.

       Read-only on purpose. `registerProvider` is one line away and this
       profile already composes providers, so calling it would throw
       DUPLICATE_PROVIDER — the registry is somebody else's to fill and ours to
       report. */
    subagents() {
      const svc = need("subagents");
      return rows(svc.list()).map((name) => {
        const p = svc.getProvider(name);
        const caps = (p && p.capabilities) || {};
        return {
          name,
          /* Descriptive, not a start-time capability the service validates: it
             says whether the child sees the parent's completed-turn prefix and
             nothing about tools, services or inherited authority. */
          inheritsParentContext: !!(p && p.inheritsParentContext),
          /* Method presence IS the capability for continuable children — a
             provider without `prepareContinuable` is rejected before the
             manager reserves anything, so testing for the function is the
             contract rather than a guess at one. */
          continuable: !!(p && typeof p.prepareContinuable === "function"),
          capabilities: {
            outputSchema: !!caps.outputSchema,
            depthLimit: !!caps.depthLimit,
            toolFilter: !!caps.toolFilter,
            persona: !!caps.persona,
          },
        };
      });
    },

    /* ---- a persistent terminal ------------------------------------------
       What this is NOT is shell() above. `shell()` runs one command line in a
       fresh process: `cd /tmp` there changes the working directory of a
       process that has already exited by the time the answer comes back, so
       every command starts from the same place forever. A PTY is one live bash
       holding one live process group — `cd` sticks, `export` sticks, a
       half-typed heredoc sticks, and a program that asks a question gets to
       receive the answer. That difference is the entire reason the terminals
       seam exists next to the shell seam.

       Four methods, matching the four things a terminal surface can do over
       HTTP: open one, write to it, read what it has said since an offset,
       close it. Everything else the seam offers (scrollback paging, signal
       delivery, per-owner listing) is deliberately not here — see the note on
       terminalSend about what that costs.

       WHERE THE CONFINEMENT COMES FROM, since it is not from here: the bash
       backend resolves the sandbox policy from `owner.session`, so the PTY
       inherits the workspaceRoot of the AGENT SESSION that owns it, and the
       `cwd` below only says where it starts. A caller that wants writes to
       land in a particular folder must create the session with that folder as
       its cwd — exactly as app-code does — because passing cwd here alone
       gives a shell that opens in the right place and is refused every write. */
    async terminalOpen(sessionId, opts = {}) {
      const svc = need("terminals");
      /* Resolved fresh, never cached: the registry authorizes by testing
         `agents.get(owner.id) === owner`, so yesterday's Agent for this same
         session id fails as OWNER_NOT_LIVE. */
      const owner = agentOf(sessionId);

      /* Asked rather than hardcoded to "shell". The backend type is a config
         field on dsh-terminal-bash, and a profile that renames it or composes
         a different backend should still get a terminal rather than
         NO_BACKEND. An empty registry is its own, clearer failure. */
      const backends = svc.listBackends();
      const type = opts.type || backends[0];
      if (!type) {
        throw new Error(
          "ctx.terminals has no backend registered, so there is nothing to spawn. " +
          "Compose @deepseek-ai/dsh-terminal-bash next to the seam.",
        );
      }

      const r = await svc.spawn(owner, {
        type,
        ...(opts.name ? { name: opts.name } : {}),
        ...(opts.cwd ? { cwd: opts.cwd } : {}),
      });

      /* The registry calls the PTY's own id `sessionId` too. Renamed to `id`
         on the way out so a caller holding both cannot pass one for the
         other — the two are different opaque strings and the failure if you
         swap them is a confusing NO_SESSION. */
      const id = String(r.sessionId);
      const st = ptyState(id);
      /* The MOTD is the shell's startup output including its first prompt,
         captured before publication. It is the terminal's first screenful. */
      ptyAppend(st, r.motd || "");
      return {
        id,
        type: r.type,
        name: r.name ?? null,
        pid: r.pid ?? null,
        status: r.status ? r.status.kind : "running",
        backends,
        text: st.buf,
        offset: st.base + st.buf.length,
      };
    },

    /**
     * Write to a terminal: a command line, or bare keystrokes.
     *
     * `submit: false` writes the text without the Enter sequence, which is how
     * an answer to a prompt or a control character reaches the shell.
     *
     * Returns as soon as the send has STARTED. The wait happens on the
     * operation's `done`, which is settled by the backend when the shell goes
     * idle, asks for stdin, exits, or hits its own send bound — and none of
     * those is a thing an HTTP handler should block on. So this returns the
     * offset to poll from and terminalRead() reports the rest.
     *
     * One send at a time is the seam's rule (SEND_ACTIVE), not ours, and it is
     * why there is no Ctrl-C here: interrupting a running command needs the
     * live operation's `cancel()` or `terminals.signal()`, and both would mean
     * a fifth method. A caller that needs it should add one rather than
     * pretend a Ctrl-C keystroke will get through while a send holds the
     * session: it is refused, not delivered.
     */
    terminalSend(sessionId, id, text, opts = {}) {
      const svc = need("terminals");
      const owner = agentOf(sessionId);
      const key = String(id);
      const st = ptyState(key);
      if (st.op) throw new Error("That terminal is still running something. Wait for it to finish.");

      st.error = null;
      st.waitReason = null;
      const op = svc.startSend(owner, id, {
        text: String(text ?? ""),
        submit: opts.submit !== false,
      });
      st.op = op;

      op.done.then(
        (r) => {
          /* `op` is cleared BEFORE the viewport is appended, so a poll landing
             in the same tick cannot consume the residual we are about to add.
             See ptyDrain: settlement snapshots, it does not consume. */
          st.op = null;
          ptyAppend(st, r.viewport || "");
          st.waitReason = r.waitReason;
          st.status = r.sessionStatus ? r.sessionStatus.kind : "running";
          if (r.truncated) st.truncated = true;
        },
        (e) => {
          /* A rejected send loses its viewport, so salvage whatever the
             operation buffered before the transport failed — a terminal that
             dies mid-command should still show what it managed to say. */
          ptyDrain(st);
          st.op = null;
          st.error = e && e.message ? e.message : String(e);
        },
      );

      return { id: key, running: true, offset: st.base + st.buf.length };
    },

    /**
     * Everything the terminal has said since `offset`.
     *
     * Cheap and side-effect-free by design: this is the call a browser makes
     * every few hundred milliseconds while a command runs, so it must stay out
     * of the journal and must never start work of its own.
     */
    terminalRead(sessionId, id, offset = 0) {
      /* Not needed to read the buffer — asked for so a profile that never
         composed the seam says THAT rather than "no terminal is open". */
      need("terminals");
      const st = ptys.get(String(id));
      if (!st) throw new Error("No terminal " + id + " is open here.");
      ptyDrain(st);

      const from = Number(offset) || 0;
      const start = Math.max(from, st.base);
      return {
        id: String(id),
        text: st.buf.slice(Math.min(start - st.base, st.buf.length)),
        offset: st.base + st.buf.length,
        /* True when the caller's offset pointed at output we have already
           dropped. The window has a gap and should say so. */
        dropped: from < st.base,
        running: !!st.op,
        /* 'stdin_read' | 'inferred_idle' | 'timeout' | 'session_exit' — why
           the last send returned control. 'timeout' does NOT mean the command
           was killed; it means the wait bound elapsed and the child is still
           in there. */
        waitReason: st.waitReason,
        status: st.status,
        truncated: st.truncated,
        error: st.error,
      };
    },

    async terminalClose(sessionId, id, reason = "closed from the desktop") {
      const svc = need("terminals");
      const owner = agentOf(sessionId);
      const closed = await svc.kill(owner, id, reason);
      /* Dropped whichever way kill went: false means the same close was
         already in flight, and holding the scrollback for a session that is
         going away only leaks it. */
      ptys.delete(String(id));
      return { id: String(id), closed: !!closed };
    },

    /**
     * Run a command line under the harness's sandbox.
     *
     * `resolve()` — not `spawnSpec()` — is the call that folds the session's
     * `sandbox/mode` events over the deployment default and stamps the result
     * onto the spec. Skip it and `run()` fails deep inside the backend with
     * `Cannot destructure property 'mode' of 'policy'`, which reads like a bug
     * in the harness and is not.
     */
    /**
     * Run a program from an ARGV ARRAY, with no shell anywhere in the path.
     *
     * This exists because `shell()` above cannot do it. `ctx.shell` has no argv
     * field at all — its backend ends in `runArgv(spec, ["bash","-c",command])`
     * — so every command it runs is parsed by bash, and any user-supplied
     * fragment inside it is an injection surface that quoting can only ever
     * mitigate. `ctx.subprocess` takes the argv straight through, and its own
     * contract says the words: "Never shell-interpreted here."
     *
     * The trade, stated plainly: this seam is NOT sandboxed. Confinement in the
     * harness happens because `dsh-bash-sandbox` chooses to call
     * `ctx.sandbox.confine()` before spawning; going to `subprocess` directly
     * skips that. So a caller here owns the whole argv and must not build any
     * part of it from unvalidated input. Use `shell()` for anything where a
     * sandbox is the thing protecting you.
     *
     * `env` REPLACES rather than extends for secrets: the parent environment is
     * scrubbed of every name matching /KEY|PASSWORD|SECRET|TOKEN/i before the
     * merge, so a credential cannot arrive by ambient inheritance — passing it
     * here is the explicit opt-in.
     *
     * @param argv  program plus arguments; argv[0] is the program
     * @param opts  {cwd, env, timeoutMs, onExit}
     */
    async spawn(argv, opts = {}) {
      const sp = need("subprocess");
      if (!Array.isArray(argv) || !argv.length) throw new Error("spawn: argv must be a non-empty array");
      for (const a of argv) {
        if (typeof a !== "string") throw new Error("spawn: every argv element must be a string");
      }
      const started = Date.now();
      const ac = new AbortController();
      const ms = opts.timeoutMs || 300000;
      const timer = setTimeout(() => ac.abort(), ms);
      try {
        /* This seam applies NO defaults — every disposition and limit is
           required, deliberately, so the caller's config decides them rather
           than a hidden service default. `collect` rather than `pipe` because
           collected output stays readable after exit and caps itself; piped
           streams would be ours to drain, and a child that outlives the read
           would hang the await. */
        const collect = { maxBytes: MAX_OUT };
        const handle = await sp.spawn({
          argv,
          cwd: opts.cwd || process.cwd(),
          stdio: { stdin: "ignore", stdout: collect, stderr: collect },
          /* SIGTERM, then this long, then SIGKILL. */
          graceMs: 5000,
          signal: ac.signal,
          ...(opts.env ? { env: opts.env } : {}),
        });
        const outcome = await handle.done;
        const readAll = (r) => {
          try { return r ? r.readFrom(0).text || "" : ""; } catch { return ""; }
        };
        return {
          /* null when the process died from a signal, which is not an exit
             code — reporting 0 there would call a killed clone a success. */
          exitCode: outcome && outcome.exitCode != null ? outcome.exitCode : -1,
          signal: outcome ? outcome.signal : null,
          stdout: clip(readAll(handle.collected && handle.collected.stdout)),
          stderr: clip(readAll(handle.collected && handle.collected.stderr)),
          timedOut: ac.signal.aborted,
          ms: Date.now() - started,
        };
      } finally {
        clearTimeout(timer);
      }
    },

    async shell(command, opts = {}) {
      const sh = need("shell");
      const spec = await sh.resolve({
        command,
        workdir: opts.cwd || process.cwd(),
        timeoutMs: opts.timeoutMs || 120000,
        stdoutMaxBytes: MAX_OUT,
        /* `env` is a first-class field on ShellExecRequest and the backend
           forwards it verbatim; this wrapper simply never passed it on, so a
           caller needing GIT_TERMINAL_PROMPT or a proxy setting had no way to
           supply one. Conditional, so absent stays absent. */
        ...(opts.env ? { env: opts.env } : {}),
        /* Same story as os.sys.write: without a policy the command is confined
           to the directory dsh was started in, so `mkdir` in the folder the
           USER opened is denied. `workdir` alone does not do this — it says
           where to run, not where writes are permitted, and the two are
           separate settings that must agree. */
        ...(opts.workspaceRoot
          ? { sandboxPolicy: { mode: "workspace-write", workspaceRoot: opts.workspaceRoot } }
          : {}),
      });
      const started = Date.now();
      const r = await sh.run(spec);
      return {
        exitCode: r.exitCode ?? -1,
        stdout: clip(r.stdout?.text ?? r.stdout),
        stderr: clip(r.stderr?.text ?? r.stderr),
        ms: Date.now() - started,
        /* The old shape had no equivalent. Reporting the mode, and whether the
           sandbox denied something, is the whole point of borrowing the seam —
           a step that was silently confined should say so. */
        sandbox: r.sandbox ? { mode: r.sandbox.mode, denied: !!r.sandbox.denied } : null,
        truncated: (r.stdout?.text ?? "").length >= MAX_OUT,
      };
    },

    async read(path) {
      const fs = need("fs");
      const target = await fs.resolve(path);
      return clip(await fs.readText(target));
    },

    /**
     * @param mode  "overwrite" | "append" | "fail" — the three the palette offers.
     * @param opts  {workspaceRoot} — the folder this write is allowed to land in.
     *
     * Why `workspaceRoot` matters, and why omitting it silently breaks things:
     * the composed backend is `dsh-fs-sandbox`, which fences `writeText` against
     * a policy. With no policy passed it falls back to the deployment default,
     * whose writable roots are `[<the directory dsh was started in>, /tmp,
     * $TMPDIR]`. So an app writing into a folder the USER opened — anywhere
     * else on their disk — got:
     *
     *     cannot write "…": file access denied under workspace-write mode
     *
     * which reads like a bug in the app and is the sandbox doing its job. The
     * fifth argument to `writeText` is a per-call policy, and passing the open
     * project as the root is how an app says "this is my workspace for this
     * call". The app must still validate the path itself — this widens the
     * fence, it does not remove it, and `workspace-write` still refuses
     * anything outside the root it is given.
     */
    async write(path, content, mode = "fail", opts = {}) {
      const fs = need("fs");
      const target = await fs.resolve(path);

      let existing = null;
      try { existing = await fs.readText(target); } catch { existing = null; }

      if (existing !== null && mode === "fail") {
        throw new Error(path + " already exists. Choose overwrite or append.");
      }
      const next = mode === "append" && existing !== null ? existing + content : content;
      const policy = opts.workspaceRoot
        ? { mode: "workspace-write", workspaceRoot: opts.workspaceRoot }
        : undefined;
      /* Positional: (target, content, expected, signal, sandboxPolicy). The two
         undefined slots are the version guard and the abort signal, neither of
         which this wrapper offers. */
      const outcome = await fs.writeText(target, next, undefined, undefined, policy);
      return { path: target.path ?? path, bytes: Buffer.byteLength(next), mode, outcome: outcome ?? null };
    },

    /**
     * List a directory.
     *
     * The discriminator is `type`, and getting that wrong is silent: this used
     * to test `e.isDirectory || e.kind === "directory"`, neither of which the
     * seam has ever produced, so EVERY entry fell through to "file". Nothing
     * threw — the Code app's tree simply drew every folder as a leaf and no
     * folder could be opened. Guessing at a shape you have not read is how that
     * happens; the contract is FsDirEntry in dsh-fs/lib/types/types.d.ts:93.
     *
     * `path` is passed through because the seam resolves each child for us and
     * a picker needs the absolute path. `displayPath` rather than `targetKey`:
     * targetKey is realpath'd, so a symlinked folder would show the user a
     * location they did not click on.
     *
     * Three types, not two. A broken symlink, a fifo or a socket is "other",
     * and calling those files means a picker offers to open something that
     * cannot be read.
     */
    async list(path) {
      const fs = need("fs");
      const target = await fs.resolve(path);
      const entries = await fs.listDir(target);
      return entries.map((e) => {
        const type = e.type || (e.isDirectory ? "directory" : e.kind === "directory" ? "dir" : "file");
        const dir = type === "directory" || type === "dir";
        return {
          name: e.name ?? String(e),
          type: dir ? "directory" : type === "other" ? "other" : "file",
          dir,
          /* Kept so existing callers that read `kind` keep working. */
          kind: dir ? "dir" : "file",
          path: (e.target && e.target.displayPath) || null,
          ...(e.size !== undefined ? { size: e.size } : {}),
        };
      });
    },

    /**
     * Fetch through the harness rather than global `fetch`, so the request is
     * subject to whatever the deployment's web provider enforces — and so the
     * Sovereignty widget's claim about egress has one place to be true.
     */
    async http(url, opts = {}) {
      const web = need("web");
      const r = await web.fetch({
        url,
        method: opts.method || "GET",
        headers: opts.headers || {},
        body: opts.body,
      });
      return {
        status: r.status ?? 0,
        headers: r.headers ?? {},
        body: clip(r.text ?? r.body ?? ""),
      };
    },
  };
}
