/**
 * Who is calling — relayed from the front door.
 *
 * This module used to be identity itself: GoTrue, an in-memory session store,
 * an opaque cookie, token refresh with rotation handling, and the
 * `<mount>/auth/*` routes. All of that is `backend/app/sessions.py` and
 * `backend/app/routers/auth.py` now.
 *
 * What is left is the seam. The harness sits behind the FastAPI front door and
 * never sees a browser cookie; it is handed the caller explicitly, on every
 * request the front door proxies. This turns those headers into the `caller`
 * object that `os.invoke` passes to twenty plugin host halves — a shape none of
 * them had to change.
 *
 * ── Why the headers can be trusted, exactly ─────────────────────────────────
 * Two conditions, both required, and neither is decoration:
 *
 *   - The peer must be loopback. These headers are an ASSERTION, and an
 *     assertion is only worth something from a process that could not have been
 *     reached from outside. dsh binds 127.0.0.1 today; this refuses to trust
 *     them anyway when the peer is anything else, so a future bind to 0.0.0.0
 *     cannot silently turn a header into an authentication bypass.
 *
 *   - The JWT must still be a JWT. It is deliberately NOT verified here: its
 *     only use is as a credential to PostgREST, which checks it against the
 *     database's own key on every single request. A forged one therefore buys
 *     nothing, and a second verifier in this process would be a second thing to
 *     keep correct — and the first one to go stale.
 *
 * The one honest consequence of the split, stated rather than glossed: dsh's
 * own `/api` is a sibling route this plugin cannot wrap, so it stays gated by
 * loopback exactly as the harness ships it. Keep dsh on loopback. Do not
 * publish the port.
 *
 * @module @magna/os/auth
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Read `SUPABASE_URL` / `SUPABASE_ANON_KEY`, falling back to the repo's `.env`.
 *
 * Still needed even though nothing here signs anyone in: `enabled` is what the
 * rest of the OS branches on to tell "there is a database, so guard things"
 * from single-user mode, and losing that distinction would open the command bus
 * on any machine without Postgres.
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
  } catch { /* no .env: the OS runs without a login, and says so at boot */ }
  return env;
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/**
 * @param opts {{repoRoot?: string}}
 */
export function createAuth(opts = {}) {
  const { url: SUPABASE_URL, key: SUPABASE_ANON_KEY } = loadConfig(opts.repoRoot);
  const enabled = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

  function forwardedOf(req) {
    const peer = req.socket ? req.socket.remoteAddress : null;
    if (!peer || !LOOPBACK.has(peer)) return null;
    const jwt = req.headers["x-magna-jwt"];
    /* A guest: present, loopback-asserted, and holding nothing.
       Returned WITHOUT a jwt on purpose. The command bus and the app registry
       only need to know someone is there, so they open; anything that reads a
       tenant's rows goes through data.js, which refuses a caller with no `jwt`
       one line into every call. So this widens who may talk to the harness and
       not what they may read — and it cannot be forged from off-box, because
       the loopback check above still governs. */
    if (String(req.headers["x-magna-guest"] || "") === "1"
        && (!jwt || String(jwt).split(".").length !== 3)) {
      return { userId: null, email: null, workspaceId: null, jwt: null, guest: true };
    }
    if (!jwt || String(jwt).split(".").length !== 3) return null;
    return {
      userId: req.headers["x-magna-user"] || null,
      email: req.headers["x-magna-email"] || null,
      workspaceId: req.headers["x-magna-workspace"] || null,
      jwt: String(jwt),
      guest: false,
    };
  }

  return {
    enabled,
    supabaseUrl: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    forwardedOf,

    /** What `os.invoke` is told about the caller. Async to keep the signature
     *  every call site already awaits — the refresh it used to do lives in the
     *  front door now, so a token arriving here is already fresh. */
    async tenantOf(req) { return forwardedOf(req); },

    /** The same, for callers that must stay synchronous. */
    tenantOfSync(req) { return forwardedOf(req); },

    /** Kept so the guard in http.js reads the way it always did. There is no
     *  session in this process any more, so there is nothing else it could
     *  mean. */
    sessionOf(req) { return forwardedOf(req); },
  };
}
