import { readFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

/**
 * Identity for MagnaVERSE, inside the OS plugin.
 *
 * This used to be a separate process sitting in front of dsh. It is here now
 * because the OS is what actually owns the thing being protected: the command
 * bus, the app registry, the journal. A guard in a different process has to
 * reconstruct who the caller is from headers it invents and trusts; a guard in
 * the same module as `os.invoke` just knows.
 *
 * Moving it here also deletes a whole class of bug. The gateway had to rewrite
 * `Host`, `Origin` and `Referer` on every proxied request to satisfy dsh's
 * trust fence, and getting that wrong showed up as a blanket 403 on `/api`.
 * Served from inside dsh, the desktop is already same-origin with `/api`, so
 * the fence is satisfied by construction and there is nothing to rewrite.
 *
 * ── What this does NOT protect ───────────────────────────────────────────────
 * dsh's own `/api` is a sibling route on the same server, not something this
 * plugin can wrap — the harness has no middleware seam (`register`,
 * `registerUpgrade`, `registerFallback`, `tapIndex`, and nothing else). So
 * `/api` remains gated only by loopback, exactly as the harness ships it, and
 * anyone who can reach the port still has full harness privilege.
 *
 * That is a real reduction against the reverse-proxy design, and it is stated
 * here rather than glossed: what this module guards is the DESKTOP — the OS
 * command bus, the app client halves, the journal and the marketplace. Keep
 * dsh on loopback. Do not publish the port.
 *
 * @module @magna/os/auth
 */

const COOKIE = "mv_session";
const TTL_SECONDS = 12 * 60 * 60;

/**
 * Load `SUPABASE_URL` / `SUPABASE_ANON_KEY`, falling back to the repo's `.env`.
 *
 * The fallback exists so that `npx @deepseek-ai/dsh web` works on its own. The
 * harness is started by a command that knows nothing about this project, so
 * requiring the caller to export two variables first would mean the documented
 * one-line start is the one that silently comes up without a login.
 */
function loadConfig(repoRoot) {
  const env = {
    url: process.env.SUPABASE_URL || "",
    key: process.env.SUPABASE_ANON_KEY || "",
  };
  if (env.url && env.key) return env;
  if (!repoRoot) return env;

  try {
    const text = readFileSync(join(repoRoot, ".env"), "utf8");
    for (const line of text.split("\n")) {
      const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (!m) continue;
      const value = m[2].trim().replace(/^["']|["']$/g, "");
      if (m[1] === "SUPABASE_URL" && !env.url) env.url = value;
      if (m[1] === "SUPABASE_ANON_KEY" && !env.key) env.key = value;
    }
  } catch { /* no .env: the OS runs without a login, and says so below */ }
  return env;
}

/**
 * Build the auth surface.
 *
 * @param opts {{repoRoot?: string, secure?: boolean}}
 */
export function createAuth(opts = {}) {
  const { url: SUPABASE_URL, key: SUPABASE_ANON_KEY } = loadConfig(opts.repoRoot);
  const enabled = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

  /* ---- sessions ----------------------------------------------------------
     An opaque id in the cookie, with the tokens held here — rather than the
     JWT itself in the cookie. The browser never holds a bearer token that an
     XSS in any of thirteen plugins could read, and signing out can actually
     revoke, which a self-contained JWT cannot.

     In memory means restarting dsh signs everyone out. Right for now, wrong
     later; it moves to a `sessions` table when there is more than one process.
  ------------------------------------------------------------------------ */
  const sessions = new Map();

  function setCookie(res, value, maxAge) {
    const bits = [`${COOKIE}=${value}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAge}`];
    /* Secure would break plain-http local development, so it is conditional
       rather than absent — production must set MAGNA_SECURE_COOKIE=1. */
    if (opts.secure || process.env.MAGNA_SECURE_COOKIE === "1") bits.push("Secure");
    res.setHeader("Set-Cookie", bits.join("; "));
  }

  function readCookie(req) {
    for (const part of (req.headers.cookie || "").split(";")) {
      const [k, ...v] = part.trim().split("=");
      if (k === COOKIE) return v.join("=");
    }
    return null;
  }

  function sessionOf(req) {
    const id = readCookie(req);
    if (!id) return null;
    const s = sessions.get(id);
    if (!s) return null;
    if (s.expiresAt < Date.now()) { sessions.delete(id); return null; }
    return s;
  }

  /* ---- Supabase Auth (GoTrue) -------------------------------------------- */

  async function gotrue(path, body) {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
      method: "POST",
      headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  }

  /* A failed identity read used to become an empty array, so a broken policy,
     a wrong schema header and a genuinely new account all looked identical —
     and the desktop simply showed no workspaces with nothing in the log to
     explain it. Now the failure says what it was. */
  async function get(url, headers, what, attempt = 0) {
    try {
      const r = await fetch(url, { headers });
      const body = await r.json();
      if (!r.ok) {
        /* "JWT issued at future" is not an auth failure — it is a race. We call
           PostgREST within milliseconds of GoTrue minting the token, and
           PostgREST allows no leeway on `iat`, so a sub-second difference
           between two containers' clocks is enough. It surfaced as a display
           name silently falling back to the email address.

           One retry, once, and only for this. Retrying a genuine 401 would
           turn a clear refusal into a slow one. */
        const raced = r.status === 401 && /issued at future/i.test(JSON.stringify(body));
        if (raced && attempt === 0) {
          await new Promise((ok) => setTimeout(ok, 900));
          return get(url, headers, what, 1);
        }
        console.error(`[magna-os] auth ${what}: ${r.status} ${body.message || JSON.stringify(body)}`);
        return [];
      }
      return body;
    } catch (e) {
      console.error(`[magna-os] auth ${what}: unreachable — ${e.message}`);
      return [];
    }
  }

  /** Everything the desktop needs to know about who is signed in. */
  async function loadIdentity(accessToken) {
    const headers = {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      "Accept-Profile": "app",     /* the app schema, not public — PostgREST needs this named */
    };
    /* Read the membership rather than the workspace table: the workspace's
       name is reachable through the join, and the ROLE only exists here.
       Selecting workspaces directly returns a list with no role at all, which
       is how the Console once rendered "Personal (undefined)". */
    const [profile, memberships] = await Promise.all([
      get(`${SUPABASE_URL}/rest/v1/profiles?select=id,email,display_name`, headers, "profiles"),
      get(`${SUPABASE_URL}/rest/v1/memberships?select=role,workspaces(id,name)`, headers, "memberships"),
    ]);
    return {
      profile: Array.isArray(profile) ? profile[0] : null,
      workspaces: (Array.isArray(memberships) ? memberships : [])
        .filter((m) => m.workspaces)
        .map((m) => ({ id: m.workspaces.id, name: m.workspaces.name, role: m.role })),
    };
  }

  /* ---- keeping the access token alive ------------------------------------
     `refreshToken` was stored at signup and read by nothing — there was no
     refresh path in the package at all. That went unnoticed because the only
     consumer, `loadIdentity`, runs seconds after login while the token is
     new.

     It stops being harmless the moment we hand this token to something that
     checks `exp`: every call after minute 60 is a 401 while the Console still
     shows the person signed in — an expiry that looks like a bug because the
     thing that expired is invisible.
  ------------------------------------------------------------------------ */
  const REFRESH_SKEW_MS = 60 * 1000;

  /* One in-flight refresh per session. Refresh-token rotation is on
     (`refresh_token_reuse_interval = 10`), so two parallel callers that each
     refresh would race: the second presents a token the first already rotated
     away, and loses the session. Sharing the promise makes the second caller
     await the first rather than compete with it. */
  const refreshing = new Map();

  async function ensureFresh(session) {
    if (!session || !session.refreshToken) return session;
    if (Date.now() < (session.accessExpiresAt || 0) - REFRESH_SKEW_MS) return session;

    const key = session.userId + ":" + session.refreshToken.slice(0, 12);
    let inFlight = refreshing.get(key);
    if (!inFlight) {
      inFlight = (async () => {
        const r = await gotrue("token?grant_type=refresh_token", {
          refresh_token: session.refreshToken,
        });
        if (r.status >= 400 || !r.body.access_token) {
          /* The refresh token is spent or revoked. Say so once; the caller
             still gets the old token and whatever it is worth. */
          console.error("[magna-os] auth refresh: " + r.status + " " +
            (r.body.msg || r.body.error_description || "refused"));
          return session;
        }
        session.accessToken = r.body.access_token;
        if (r.body.refresh_token) session.refreshToken = r.body.refresh_token;
        session.accessExpiresAt = Date.now() + (Number(r.body.expires_in) || 3600) * 1000;
        return session;
      })().finally(() => refreshing.delete(key));
      refreshing.set(key, inFlight);
    }
    return inFlight;
  }

  async function startSession(res, tokens) {
    const identity = await loadIdentity(tokens.access_token);
    const id = randomUUID();
    const ws = identity.workspaces;
    const session = {
      userId: tokens.user?.id,
      email: tokens.user?.email,
      /* Three sources, best first. The token carries the name GoTrue was given
         at signup, so even a failed profile read still shows a person their own
         name rather than their email address. */
      name: identity.profile?.display_name
         || tokens.user?.user_metadata?.display_name
         || tokens.user?.email,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      /* The ACCESS TOKEN's own expiry, which is not the session's. GoTrue is
         configured with jwt_expiry = 3600 while this session lives 12 hours,
         so the token inside it dies eleven hours early. Recording it is what
         makes refreshing possible at all. */
      accessExpiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000,
      workspaces: ws,
      workspaceId: ws[0]?.id || null,
      expiresAt: Date.now() + TTL_SECONDS * 1000,
    };
    sessions.set(id, session);
    setCookie(res, id, TTL_SECONDS);
    return {
      ok: true,
      user: { id: session.userId, email: session.email, name: session.name },
      workspaces: ws,
    };
  }

  /* ---- the routes --------------------------------------------------------
     Mounted under the OS's own prefix as `<mount>/auth/*`, so they belong to
     this plugin's namespace and disappear with it — the same rule every other
     OS route follows.
  ------------------------------------------------------------------------ */
  async function handle(rel, req, res, readBody, sendJson) {
    if (!rel.startsWith("auth/")) return false;
    const action = rel.slice("auth/".length);

    if (!enabled) {
      /* No database configured — single-user mode. `me` answers 200 so the
         desktop can tell "there is no login here" apart from "you are signed
         out", which look identical if both are 401 and lead to opposite
         behaviour: one should open the desktop, the other must not.

         Anything that would actually authenticate says why it cannot, rather
         than returning 401 and letting someone conclude their password is
         wrong when the truth is that no database was ever started. */
      if (action === "me") {
        sendJson(res, 200, { unconfigured: true, user: null, workspaces: [] });
      } else {
        sendJson(res, 503, {
          error: "No authentication service is configured. Run scripts/db-up.sh, then restart dsh.",
          unconfigured: true,
        });
      }
      return true;
    }

    if (action === "me") {
      const s = sessionOf(req);
      if (!s) { sendJson(res, 401, { error: "not signed in" }); return true; }
      sendJson(res, 200, {
        user: { id: s.userId, email: s.email, name: s.name },
        workspaces: s.workspaces,
        workspaceId: s.workspaceId,
      });
      return true;
    }

    if (action === "logout") {
      const id = readCookie(req);
      if (id) sessions.delete(id);
      setCookie(res, "", 0);
      sendJson(res, 200, { ok: true });
      return true;
    }

    if (req.method !== "POST") { res.writeHead(405, { allow: "POST" }); res.end(); return true; }

    let body;
    try { body = JSON.parse(await readBody(req)); }
    catch { sendJson(res, 400, { error: "invalid JSON" }); return true; }

    if (action === "signup") {
      const { email, password, name } = body;
      if (!email || !password) { sendJson(res, 400, { error: "Email and password are both required." }); return true; }
      if (String(password).length < 8) { sendJson(res, 400, { error: "Use at least 8 characters." }); return true; }

      const r = await gotrue("signup", { email, password, data: { display_name: name || "" } });
      if (r.status >= 400) {
        sendJson(res, r.status, { error: r.body.msg || r.body.error_description || "Could not create the account." });
        return true;
      }
      /* GoTrue returns a session immediately when email confirmation is off,
         and only a user when it is on. Say which happened rather than guessing. */
      if (!r.body.access_token) { sendJson(res, 200, { ok: true, confirmRequired: true }); return true; }
      sendJson(res, 200, await startSession(res, r.body));
      return true;
    }

    if (action === "login") {
      const r = await gotrue("token?grant_type=password", { email: body.email, password: body.password });
      if (r.status >= 400 || !r.body.access_token) {
        /* Deliberately one message for "no such account" and "wrong password":
           telling them apart tells an attacker which addresses are registered. */
        sendJson(res, 401, { error: "That email and password do not match." });
        return true;
      }
      sendJson(res, 200, await startSession(res, r.body));
      return true;
    }

    if (action === "workspace") {
      const s = sessionOf(req);
      if (!s) { sendJson(res, 401, { error: "not signed in" }); return true; }
      /* The requested workspace is checked against the ones this session
         actually belongs to. Trusting the body here would make every workspace
         reachable by anyone who can type. */
      const found = s.workspaces.find((w) => w.id === body.workspaceId);
      if (!found) { sendJson(res, 403, { error: "You are not a member of that workspace." }); return true; }
      s.workspaceId = found.id;
      sendJson(res, 200, { ok: true, workspaceId: found.id, name: found.name });
      return true;
    }

    sendJson(res, 404, { error: "no such auth route" });
    return true;
  }

  /* ---- identity forwarded from the FastAPI front door --------------------
     Identity moved to `backend/` (Python). The browser's session cookie now
     belongs to THAT process, so this one never sees one — it is handed the
     caller explicitly instead, on `<mount>/__os/invoke` and its siblings.

     Two conditions, both required, and neither is decoration:

       - the peer must be loopback. These headers are an assertion, and an
         assertion is only worth anything from something that could not have
         been reached from outside. dsh is bound to 127.0.0.1; this refuses to
         trust the headers even so, because a future bind to 0.0.0.0 must not
         silently turn a header into an authentication bypass.

       - the JWT must still be a JWT. It is not verified here, deliberately:
         its only use is as a credential to PostgREST, which checks it against
         the database's own key on every request. A forged one therefore buys
         nothing, and a second verifier here would be a second thing to keep
         correct. The shape check only stops obvious junk reaching the wire.
  ------------------------------------------------------------------------ */
  const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

  function forwardedOf(req) {
    const peer = req.socket ? req.socket.remoteAddress : null;
    if (!peer || !LOOPBACK.has(peer)) return null;
    const jwt = req.headers["x-magna-jwt"];
    if (!jwt || String(jwt).split(".").length !== 3) return null;
    return {
      userId: req.headers["x-magna-user"] || null,
      email: req.headers["x-magna-email"] || null,
      workspaceId: req.headers["x-magna-workspace"] || null,
      jwt: String(jwt),
    };
  }

  return {
    enabled,
    supabaseUrl: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    handle,
    sessionOf,
    forwardedOf,
    /** What `os.invoke` should be told about the caller. Derived from the
        session and never from anything the caller could set.

        Async because the access token may need refreshing first. A caller
        that forwards `jwt` to a service which validates `exp` must not be
        handed one that expired an hour ago. */
    async tenantOf(req) {
      const s = sessionOf(req);
      /* No cookie here any more in the normal case — the front door holds it.
         Fall through to the forwarded caller rather than returning null, which
         is what every app plugin would see as "not signed in". */
      if (!s) return forwardedOf(req);
      await ensureFresh(s);
      return { userId: s.userId, email: s.email, workspaceId: s.workspaceId, jwt: s.accessToken };
    },

    /**
     * The caller of a machine-to-machine request, from an Authorization header.
     *
     * A service has no cookie — it holds the user's login token because the
     * user's own client gave it one. So this accepts a bearer token and returns
     * a caller shaped like `tenantOf`'s, minus the workspace: which workspace is
     * "active" is a desktop idea and means nothing here.
     *
     * The signature is NOT checked in this process, deliberately. The token's
     * only use is as a credential to PostgREST, which verifies it against the
     * database's own key on every request — so a forged one buys nothing, and a
     * second verifier here would be a second thing to keep correct. `sub` is
     * read for logging only; nothing trusts it.
     */
    bearerOf(req) {
      const h = req.headers.authorization || "";
      if (!/^Bearer\s+/i.test(h)) return null;
      const jwt = h.replace(/^Bearer\s+/i, "").trim();
      if (jwt.split(".").length !== 3) return null;
      let userId = null;
      try { userId = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).sub || null; }
      catch { userId = null; }
      return { userId, email: null, workspaceId: null, jwt };
    },

    /** The same, without refreshing — for callers that only need identity and
        must stay synchronous. Never hand this `jwt` to anything remote. */
    tenantOfSync(req) {
      const s = sessionOf(req);
      return s ? { userId: s.userId, email: s.email, workspaceId: s.workspaceId } : null;
    },
  };
}
