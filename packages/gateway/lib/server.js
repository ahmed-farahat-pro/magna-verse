import { createServer, request as httpRequest } from "node:http";
import { randomUUID } from "node:crypto";

/**
 * The MagnaVERSE gateway.
 *
 * Authentication sits here rather than inside the harness because the harness
 * has no seam for it: its web server offers `register`, `registerUpgrade`,
 * `registerFallback` and `tapIndex`, and nothing else — no `use()`, no
 * interceptor chain, no per-request context. There is nowhere to put a guard.
 *
 * The harness is also emphatic that it is not a network service:
 *
 *     dsh-web-app/lib/startup.js:39
 *     --host 0.0.0.0 is intentionally not supported yet for safety:
 *     it would expose remote code execution to the network
 *
 * Which makes this process the whole security boundary. dsh behind it has no
 * authentication of any kind — anything that reaches its port has full
 * privilege, including `credentials.set` and `host.openPath`. So dsh stays on
 * loopback, is never published, and every request to it passes through here
 * first.
 *
 * @module @magna/gateway
 */

const PORT = Number(process.env.GATEWAY_PORT || 4000);
const DSH_HOST = process.env.DSH_HOST || "127.0.0.1";
const DSH_PORT = Number(process.env.DSH_PORT || 3080);
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error("gateway: SUPABASE_URL and SUPABASE_ANON_KEY are required. Run scripts/db-up.sh first.");
  process.exit(1);
}

const COOKIE = "mv_session";

/* ---------------------------------------------------------------------------
   Sessions.

   An opaque id in the cookie, with the tokens held here in memory — rather
   than putting the JWT itself in the cookie. Two reasons: the browser never
   holds a bearer token that an XSS in any of thirteen plugins could read, and
   signing out can actually revoke, which a self-contained JWT cannot.

   In memory means a gateway restart signs everyone out. That is the right
   trade for now and the wrong one later; it moves to a `sessions` table when
   there is more than one gateway process.
--------------------------------------------------------------------------- */
const sessions = new Map();

function setCookie(res, value, maxAgeSeconds) {
  const bits = [
    `${COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",                       /* unreadable from JavaScript */
    "SameSite=Lax",                   /* survives a normal top-level navigation */
    `Max-Age=${maxAgeSeconds}`,
  ];
  /* Secure would break plain-http local development, so it is conditional
     rather than absent — production must set GATEWAY_SECURE=1. */
  if (process.env.GATEWAY_SECURE === "1") bits.push("Secure");
  res.setHeader("Set-Cookie", bits.join("; "));
}

function readCookie(req) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return v.join("=");
  }
  return null;
}

const sessionOf = (req) => {
  const id = readCookie(req);
  if (!id) return null;
  const s = sessions.get(id);
  if (!s) return null;
  if (s.expiresAt < Date.now()) { sessions.delete(id); return null; }
  return s;
};

/* ---- Supabase Auth (GoTrue) ---------------------------------------------- */

async function gotrue(path, body) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

/** Everything the desktop needs to know about who is signed in. */
async function loadIdentity(accessToken) {
  const headers = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${accessToken}`,
    "Accept-Profile": "app",          /* the app schema, not public — PostgREST needs this named */
  };
  /* Read the membership rather than the workspace table: the workspace's name
     is reachable through the join, and the ROLE only exists here. Selecting
     workspaces directly returns a list with no role at all, which is how the
     Console ended up rendering "Personal (undefined)". */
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

/* A failed identity read used to become an empty array, so a broken policy, a
   wrong schema header and a genuinely new account all looked identical — and
   the desktop simply showed no workspaces with nothing in the log to explain
   it. Now the failure says what it was. */
async function get(url, headers, what) {
  try {
    const r = await fetch(url, { headers });
    const body = await r.json();
    if (!r.ok) {
      console.error(`[gateway] ${what}: ${r.status} ${body.message || JSON.stringify(body)}`);
      return [];
    }
    return body;
  } catch (e) {
    console.error(`[gateway] ${what}: unreachable — ${e.message}`);
    return [];
  }
}

const json = (res, status, value) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(value));
};

function readBody(req, limit = 64 * 1024) {
  return new Promise((ok, fail) => {
    let size = 0;
    const parts = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { fail(new Error("body too large")); req.destroy(); return; }
      parts.push(c);
    });
    req.on("end", () => ok(Buffer.concat(parts).toString("utf8")));
    req.on("error", fail);
  });
}

/* ---- the proxy ------------------------------------------------------------
   Every authenticated request is replayed to dsh on loopback.

   The Origin rewrite is the part that must be right. dsh's `/api` fence
   compares Origin against Host and refuses a mismatch — a request arriving
   with `Origin: http://127.0.0.1:4000` is answered 403, verified against the
   running harness. So the request is re-presented as same-origin to dsh: both
   Host and Origin become dsh's own authority.

   That is safe here precisely because nothing reaches this function until it
   has passed `sessionOf()`.
--------------------------------------------------------------------------- */
/* A signed-out visitor still has to be *someone* to the proxy, because proxy()
   stamps identity headers unconditionally. This is that someone: no user id, no
   workspace, so the OS sees an anonymous request and the header-forgery rule
   holds — the identity headers are still written by us, never by the caller. */
const ANON = { userId: "", email: "", workspaceId: null };

function proxy(req, res, session) {
  const headers = { ...req.headers };
  /* Strip any inbound copy first. Without this, a caller could send its own
     x-magna-workspace and — on the anonymous path, where we set nothing —
     it would survive untouched all the way to the OS. */
  for (const k of Object.keys(headers)) if (k.toLowerCase().startsWith("x-magna-")) delete headers[k];
  const authority = `${DSH_HOST}:${DSH_PORT}`;
  headers.host = authority;
  if (headers.origin) headers.origin = `http://${authority}`;
  if (headers.referer) headers.referer = headers.referer.replace(/^https?:\/\/[^/]+/, `http://${authority}`);
  delete headers["accept-encoding"];   /* let the origin choose; we do not re-encode */

  /* Identity travels to the OS out of band. It comes from the session, never
     from anything the caller could set — a workspace id taken from a request
     body is a workspace id a caller can forge. */
  headers["x-magna-user"] = session.userId || "";
  headers["x-magna-email"] = session.email || "";
  if (session.workspaceId) headers["x-magna-workspace"] = session.workspaceId;
  delete headers.cookie;               /* dsh has no use for our session cookie */

  const upstream = httpRequest(
    { host: DSH_HOST, port: DSH_PORT, method: req.method, path: req.url, headers },
    (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    },
  );
  upstream.on("error", (e) => {
    if (res.headersSent) { res.destroy(); return; }
    json(res, 502, { error: "The desktop is not reachable: " + e.message });
  });
  req.pipe(upstream);
}

/* ---- routes ---------------------------------------------------------------- */

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const path = url.pathname;

  /* --- public ---------------------------------------------------------------
     There is no separate login page any more. The Console's own boot screen is
     the sign-in surface, so the Console itself — and only the Console: its
     markup, its vendored code and its images — is reachable signed out.

     Everything that can *do* something stays behind the session: the command
     bus at /desktop/__os/*, the app client halves under /desktop/plugins/*,
     and the whole of dsh's own /api. Serving the shell is not serving the
     system; a visitor who has not signed in gets a form and nothing behind it.
     -------------------------------------------------------------------------- */
  const PUBLIC_DESKTOP = ["/desktop/", "/desktop", "/desktop/console", "/desktop/console/"];
  const isPublicDesktop =
    PUBLIC_DESKTOP.includes(path) ||
    path.startsWith("/desktop/console/") ||
    path.startsWith("/desktop/vendor/") ||
    path.startsWith("/desktop/assets/");

  /* The old /login and /signup URLs still exist so a bookmark is not a dead
     end — they land on the desktop, whose boot screen opens on that tab. */
  if (path === "/login" || path === "/signup") {
    res.writeHead(302, { location: "/desktop/console/", "cache-control": "no-store" });
    return res.end();
  }

  if (path === "/auth/signup" && req.method === "POST") {
    let body;
    try { body = JSON.parse(await readBody(req)); } catch { return json(res, 400, { error: "invalid JSON" }); }
    const { email, password, name } = body;
    if (!email || !password) return json(res, 400, { error: "Email and password are both required." });
    if (String(password).length < 8) return json(res, 400, { error: "Use at least 8 characters." });

    const r = await gotrue("signup", { email, password, data: { display_name: name || "" } });
    if (r.status >= 400) {
      return json(res, r.status, { error: r.body.msg || r.body.error_description || "Could not create the account." });
    }
    /* GoTrue returns a session immediately when email confirmation is off, and
       only a user when it is on. Say which happened rather than guessing. */
    if (!r.body.access_token) return json(res, 200, { ok: true, confirmRequired: true });
    return startSession(res, r.body);
  }

  if (path === "/auth/login" && req.method === "POST") {
    let body;
    try { body = JSON.parse(await readBody(req)); } catch { return json(res, 400, { error: "invalid JSON" }); }
    const r = await gotrue("token?grant_type=password", { email: body.email, password: body.password });
    if (r.status >= 400 || !r.body.access_token) {
      /* Deliberately one message for "no such account" and "wrong password":
         telling them apart tells an attacker which addresses are registered. */
      return json(res, 401, { error: "That email and password do not match." });
    }
    return startSession(res, r.body);
  }

  if (path === "/auth/logout") {
    const id = readCookie(req);
    if (id) sessions.delete(id);
    setCookie(res, "", 0);
    return json(res, 200, { ok: true });
  }

  /* --- everything below needs a session --- */
  const session = sessionOf(req);

  if (path === "/auth/me") {
    if (!session) return json(res, 401, { error: "not signed in" });
    return json(res, 200, {
      user: { id: session.userId, email: session.email, name: session.name },
      workspaces: session.workspaces,
      workspaceId: session.workspaceId,
    });
  }

  if (path === "/auth/workspace" && req.method === "POST") {
    if (!session) return json(res, 401, { error: "not signed in" });
    let body;
    try { body = JSON.parse(await readBody(req)); } catch { return json(res, 400, { error: "invalid JSON" }); }
    /* The requested workspace is checked against the ones this session actually
       belongs to. Trusting the body here would make every workspace reachable
       by anyone who can type. */
    const found = session.workspaces.find((w) => w.id === body.workspaceId);
    if (!found) return json(res, 403, { error: "You are not a member of that workspace." });
    session.workspaceId = found.id;
    return json(res, 200, { ok: true, workspaceId: found.id, name: found.name });
  }

  if (path === "/") {
    res.writeHead(302, { location: "/desktop/console/", "cache-control": "no-store" });
    return res.end();
  }

  /* The Console is served to anyone. Signed out it shows its boot form; the
     page then calls /auth/me, and every other route below refuses. */
  if (!session && isPublicDesktop) return proxy(req, res, ANON);

  if (!session) {
    /* An API call gets a status it can act on; a navigation gets the desktop,
       which is where the sign-in form lives. */
    const wantsHtml = (req.headers.accept || "").includes("text/html");
    if (!wantsHtml) return json(res, 401, { error: "not signed in" });
    res.writeHead(302, { location: "/desktop/console/", "cache-control": "no-store" });
    return res.end();
  }

  return proxy(req, res, session);
});

async function startSession(res, tokens) {
  const identity = await loadIdentity(tokens.access_token);
  const id = randomUUID();
  const ws = identity.workspaces;
  sessions.set(id, {
    userId: tokens.user?.id,
    email: tokens.user?.email,
    name: identity.profile?.display_name || tokens.user?.email,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    workspaces: ws,
    workspaceId: ws[0]?.id || null,
    expiresAt: Date.now() + 12 * 60 * 60 * 1000,
  });
  setCookie(res, id, 12 * 60 * 60);
  return json(res, 200, {
    ok: true,
    user: { id: tokens.user?.id, email: tokens.user?.email, name: identity.profile?.display_name },
    workspaces: ws,
  });
}

/* WebSockets: the Console's event stream is `/api/events.mux`, which answers
   426 Upgrade Required over plain HTTP. Without this the desktop loads and then
   sits there with no live events. */
server.on("upgrade", (req, socket, head) => {
  const session = sessionOf(req);
  if (!session) { socket.destroy(); return; }

  const headers = { ...req.headers };
  const authority = `${DSH_HOST}:${DSH_PORT}`;
  headers.host = authority;
  if (headers.origin) headers.origin = `http://${authority}`;
  delete headers.cookie;

  const up = httpRequest({ host: DSH_HOST, port: DSH_PORT, path: req.url, headers });
  up.end();
  up.on("upgrade", (upRes, upSocket, upHead) => {
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
      Object.entries(upRes.headers).map(([k, v]) => `${k}: ${v}`).join("\r\n") +
      "\r\n\r\n",
    );
    if (upHead?.length) socket.unshift(upHead);
    upSocket.pipe(socket);
    socket.pipe(upSocket);
  });
  up.on("error", () => socket.destroy());
  if (head?.length) socket.unshift(head);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[gateway] http://127.0.0.1:${PORT}  →  dsh ${DSH_HOST}:${DSH_PORT}`);
  console.log(`[gateway] auth: ${SUPABASE_URL}`);
});
