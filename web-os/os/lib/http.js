import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".ico": "image/x-icon",
};

function sendJson(res, status, value) {
  res.writeHead(status, { "content-type": MIME[".json"], "cache-control": "no-store" });
  res.end(JSON.stringify(value, null, 2));
}

function readBody(req, limit = 1 << 20) {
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

/** Serve one file from a root, refusing anything that escapes it. */
async function serveFrom(root, rel, req, res) {
  const target = resolve(normalize(join(root, rel)));
  if (target !== root && !target.startsWith(root + sep)) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const body = await readFile(target);
    res.writeHead(200, {
      "content-type": MIME[extname(target)] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("not found");
  }
}

/**
 * Does this route need a signed-in caller?

 * Written as a deny-by-default list of what is PUBLIC rather than a list of
 * what is protected. A new route added next month is guarded automatically;
 * with the polarity the other way it would be exposed automatically, and
 * nothing would say so.
 */
/* The shell's own static files. Not a list of what is safe to leak — these
   carry no data at all — but a list of what the sign-in page needs in order to
   BE a sign-in page.

   mv-dsh.js is on it because leaving it off broke the desktop in a way that
   looked like an application bug: the Console pulls it in with a plain
   <script src>, a 401 leaves window.MVDsh undefined, and since signing in does
   not reload the page, the model picker never appeared until someone pressed
   refresh. Guarding a static script guards nothing — every call it makes is
   guarded on its own. */
const SHELL_FILES = ["mv-dsh.js", "app.js"];

/* Reached with an Authorization header instead of a cookie, by services that
   have no session. They are not unguarded — the handler requires a bearer token
   and proves it against the database — but the cookie guard must not refuse
   them before they get there. */
const BEARER_ROUTES = ["__os/scope-token"];

function needsSession(rel) {
  if (rel === "" || rel === "console") return false;              /* redirects to the shell */
  if (rel.startsWith("console/")) return false;                    /* the shell: it holds the form */
  if (rel.startsWith("vendor/") || rel.startsWith("assets/")) return false;
  if (SHELL_FILES.indexOf(rel) >= 0) return false;                 /* the bridge the shell script-tags in */
  if (rel.startsWith("hook/")) return false;                       /* app ingress: the app authenticates it */
  if (BEARER_ROUTES.indexOf(rel) >= 0) return false;               /* guarded by the bearer token instead */
  return true;
}

/**
 * Build the `/desktop` request handler.
 *
 * Serving the desktop from inside dsh is the entire architectural move: the
 * page ends up on the same origin as `/api`, so the trust fence that returns a
 * hard 403 to a cross-origin caller is satisfied by construction rather than
 * worked around. `/api` is itself just a registered prefix route, so this one
 * is exactly as legitimate.
 *
 * @param opts {{root:string, mount:string, os:object, auth?:object}}
 */
export function createDesktopHandler(opts) {
  const root = resolve(opts.root);
  const mount = opts.mount;
  const os = opts.os;
  /* Identity, when a database is configured. Null means single-user mode:
     the desktop opens straight away, exactly as it did before there was a
     login at all. That is a deliberate mode, not a fallback that happens to
     work — a developer with no Postgres should get a working desktop, and a
     deployment with Postgres should get a locked one. */
  const auth = opts.auth || null;
  /* Folders, knowledge-base documents and scope tokens are gone from here.
     They are `backend/` now — FastAPI, Python, same PostgREST calls, same
     row-level security, same wire format for the scope token so the knowledge
     service needed no change. What is left in this process is what only this
     process can do: the app registry, the command bus into twenty plugin host
     halves, and the harness seams underneath them. */
  /* The MagnaVERSE Console lives in the repo, not in this package. Serving it
     under `<mount>/console/` is not cosmetic: the file references its sibling
     apps relatively ("app-docs.html") and Monaco as "../vendor/monaco/". At
     that exact depth both resolve correctly — to <mount>/console/app-docs.html
     and <mount>/vendor/monaco — so the 976 KB file is served byte-for-byte
     with no edits at all. One level up or down and both break. */
  const consoleRoot = opts.consoleRoot ? resolve(opts.consoleRoot) : null;

  return async function handle(req, res) {
    const url = new URL(req.url ?? "/", "http://localhost");

    /* Decode BEFORE the containment check, not after. Serving the raw encoded
       string happens to be safe — "%2e%2e%2f" is not a real directory, so it
       just 404s — but it is safe by accident, and it breaks any legitimate file
       whose name contains a space or a non-ASCII character. Decoding first
       means the guard below sees the same path the filesystem will. */
    let rel;
    try {
      rel = decodeURIComponent(url.pathname).slice(mount.length);
    } catch {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("bad request");
      return;
    }
    if (rel.startsWith("/")) rel = rel.slice(1);

    /* A decoded NUL truncates the path in some syscalls; refuse outright. */
    if (rel.includes("\0")) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("bad request");
      return;
    }

     /* `<mount>/auth/*` is normally answered by FastAPI. Direct dsh access is
       still a supported single-user development mode, so expose the one fact
       the Console needs to distinguish it from a signed-out deployment. */
     if (auth && !auth.enabled && rel === "auth/me") {
      sendJson(res, 200, { unconfigured: true });
      return;
     }

    /* `__os/scope-token`, `__os/documents` and `__os/collections` used to be
       answered here. They are served by the FastAPI front door now and never
       reach this process — it does not hold the session that would authorise
       them. */

    /* ---- the guard -------------------------------------------------------
       Everything that can DO something needs a session: the command bus, the
       marketplace, the journal, and the app client halves. The Console's own
       markup and assets deliberately do not — the desktop's boot screen IS
       the sign-in form, so withholding it would leave nowhere to sign in.

       Serving the shell is not serving the system. A signed-out visitor gets
       a page with a form and nothing behind it. */
    /* A cookie OR an identity forwarded from the front door. The desktop is
       served by `backend/` now, which holds the session and has already checked
       it before anything reaches this process; `forwardedOf` accepts that only
       from a loopback peer. Checking the cookie alone here would 401 every
       request the front door proxies, which is every request there is. */
    if (auth && auth.enabled && needsSession(rel) &&
        !auth.sessionOf(req) && !auth.forwardedOf(req)) {
      sendJson(res, 401, { ok: false, error: "not signed in" });
      return;
    }

    /* ---- the command bus ------------------------------------------------
       The browser's route into an installed app. Deliberately the same
       `magnaOS.invoke` the `os_invoke` agent tool calls: a click and a model
       both travel one path, which is what keeps them equally observable and
       stops the two drifting apart. */
    /* Install and removal change what the next boot composes. Kept POST-only
       and separate from the command bus so it can never be reached by an app
       pretending to be a command. */
    /* ---- app ingress ------------------------------------------------------
       `/desktop/hook/<appId>/<rest>` reaches an app that declared
       `contributes.ingress`. It exists so an app can accept an INBOUND call —
       a webhook firing a workflow, a mail provider pushing a notification —
       without every such app having to reach `ctx.webServer` itself, which is
       the layer-1 boundary apps are not supposed to cross.

       Deliberately NOT behind the same-origin fence the rest of `/desktop`
       relies on: a webhook that only accepted same-origin requests could only
       ever be called by the desktop itself, which is not a webhook. The
       authority here is the app's own secret, checked by the app — so an app
       that declares ingress owns its own authentication and the OS does not
       pretend to provide any. */
    if (rel.startsWith("hook/")) {
      const parts = rel.slice(5).split("/");
      const appId = parts.shift();
      const entry = os.apps().find((a) => a.id === appId);
      if (!entry || !entry.contributes.ingress) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("not found");
        return;
      }
      let body = "";
      try { body = await readBody(req); }
      catch { sendJson(res, 413, { ok: false, error: "body too large" }); return; }
      let parsed = null;
      try { parsed = body ? JSON.parse(body) : null; } catch { parsed = null; }
      try {
        const r = await os.invoke(appId, "__ingress", {
          path: parts.join("/"),
          method: req.method,
          query: Object.fromEntries(url.searchParams),
          headers: req.headers,
          body: parsed === null ? body : parsed,
          /* The socket's own view of the peer. Not taken from a header — an
             X-Forwarded-For a caller can set is not an identity. */
          remote: req.socket ? req.socket.remoteAddress : null,
        }, { actor: "system" });
        sendJson(res, (r && r.status) || 200, (r && r.body) !== undefined ? r.body : { ok: true });
      } catch (e) {
        sendJson(res, 400, { ok: false, error: e.message });
      }
      return;
    }

    if (rel === "__os/market/install" || rel === "__os/market/remove") {
      if (req.method !== "POST") { res.writeHead(405, { allow: "POST" }); res.end(); return; }
      let body;
      try { body = JSON.parse(await readBody(req)); }
      catch (e) { sendJson(res, 400, { ok: false, error: "invalid JSON" }); return; }
      const action = rel.endsWith("install") ? "add" : "remove";
      try {
        /* `reload` is how the .magna upload says "this app is already running
           and I have just replaced its files on disk". Without it mountLive
           short-circuits on the live fiber and reports success for code that
           never loaded. Only ever set by the upload route; the Install button
           does not send it, because installing something already installed is
           a different intention from updating it. */
        const r = await os.market.mutate(action, body.target, { reload: Boolean(body.reload) });
        os.observe({
          appId: "market", verb: action === "add" ? "install" : "delete",
          target: body.target, summary: (action === "add" ? "installed " : "removed ") + body.target,
        });
        sendJson(res, r.ok ? 200 : 400, r);
      } catch (e) { sendJson(res, 400, { ok: false, message: e.message }); }
      return;
    }

    if (rel === "__os/invoke") {
      if (req.method !== "POST") {
        res.writeHead(405, { allow: "POST" });
        res.end();
        return;
      }
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch (e) {
        sendJson(res, 400, { ok: false, error: "invalid JSON: " + e.message });
        return;
      }
      try {
        /* The fourth argument is the caller, derived from the session cookie
           and never from the request body — a workspace id taken from a body
           is a workspace id a caller can forge. The OS already learned this
           once: `scopeFor` stamps appId from the registration rather than
           from whoever is calling, for exactly this reason. */
        /* Awaited: tenantOf may refresh an expired access token first, so a
           plugin that forwards `caller.jwt` to a service is never handed a
           token that died an hour ago. */
        const caller = auth ? await auth.tenantOf(req) : null;
        const result = await os.invoke(body.appId, body.command, body.args || {}, caller);
        sendJson(res, 200, { ok: true, result: result === undefined ? null : result });
      } catch (e) {
        sendJson(res, 400, { ok: false, error: e.message });
      }
      return;
    }

    /* ---- which models can read a picture --------------------------------
       Served HERE rather than by the front door, unlike `__os/local-models`,
       because the answer only exists in this process: `llm.models` strips
       `inputModalities` before it leaves, and `resolveModelInfo` is an
       in-process call on the composed seam. FastAPI cannot reach it at all.

       POST, and therefore ABOVE the GET-only guard below — the request is a
       list of provider/model pairs, 276 of them for OpenRouter alone, which is
       well past what belongs in a query string. Placed after that guard, as it
       first was, every call answered 405. */
    if (rel === "__os/modalities") {
      if (req.method !== "POST") { res.writeHead(405, { allow: "POST" }); res.end(); return; }
      let body;
      try { body = JSON.parse(await readBody(req)); }
      catch { sendJson(res, 400, { error: "invalid JSON" }); return; }
      try { sendJson(res, 200, await os.sys.modalities(body.models || [])); }
      catch (e) { sendJson(res, 400, { error: e.message }); }
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { allow: "GET, HEAD" });
      res.end();
      return;
    }

    /* The health surface. Deliberately under the mount rather than at the
       server root: a plugin owns its own namespace and nothing outside it. */
    if (rel === "__os/state") { sendJson(res, 200, os.snapshot()); return; }
    if (rel === "__os/market") {
      try { sendJson(res, 200, { items: await os.market.list() }); }
      catch (e) { sendJson(res, 500, { items: [], error: e.message }); }
      return;
    }
    if (rel === "__os/apps") { sendJson(res, 200, { apps: os.apps() }); return; }

    /* ---- what the harness is actually offering us ----------------------
       Which layer-1 services are reachable from where the OS sits. This is
       not documentation — documentation about a plugin tree drifts the first
       time somebody edits a bundle. It asks the live context.

       It exists because the question "can an app just use ctx.fs?" was
       answered wrongly once, and a 254-line in-plugin reimplementation of
       shell, fs and http was written on the strength of that answer. */
    if (rel === "__os/capabilities") { sendJson(res, 200, os.capabilities()); return; }

    /* ---- layer 3 assets -------------------------------------------------
       Each installed app serves its browser half from its own package
       directory, under its own id. The OS never copies or bundles those files;
       it just knows where they are, so uninstalling the plugin takes the route
       away with everything else. */
    if (rel.startsWith("plugins/")) {
      const rest = rel.slice("plugins/".length);
      const slash = rest.indexOf("/");
      const appId = slash === -1 ? rest : rest.slice(0, slash);
      const file = slash === -1 ? "" : rest.slice(slash + 1);
      const clientRoot = os.clientRootFor(appId);
      if (!clientRoot || !file) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("not found");
        return;
      }
      await serveFrom(resolve(clientRoot), file, req, res);
      return;
    }

    /* ---- the Console ----------------------------------------------------
       `/desktop` redirects rather than serving, because a page served at a
       path with no trailing slash resolves its relative URLs against the
       parent — every "app-docs.html" would become "/app-docs.html" and fall
       through to the harness SPA fallback as HTML. */
    if (consoleRoot) {
      if (rel === "" || rel === "console") {
        res.writeHead(302, { location: mount + "/console/" });
        res.end();
        return;
      }
      if (rel === "console/" || rel === "console/index.html") {
        await serveFrom(join(consoleRoot, "web-os", "apps"), "app-7-console.html", req, res);
        return;
      }
      if (rel.startsWith("console/")) {
        await serveFrom(join(consoleRoot, "web-os", "apps"), rel.slice("console/".length), req, res);
        return;
      }
      if (rel.startsWith("vendor/")) {
        await serveFrom(join(consoleRoot, "web-os", "vendor"), rel.slice("vendor/".length), req, res);
        return;
      }
        /* The `assets/` route went with the folder. It served the design
           prototypes, nothing in the Console ever requested it, and a route
           pointing at a directory that no longer exists is worse than none:
           it answers 404 in a way that reads like a missing file rather than
           a removed feature. `needsSession()` still lists `assets/` as public,
           which is deliberately left — that list is deny-by-default, so a
           stale ALLOW for a path nothing serves grants nothing.            */
    }

    if (rel === "" || rel === "index.html") rel = "index.html";
    if (rel === "shell" || rel === "shell/") rel = "index.html";
    await serveFrom(root, rel, req, res);
  };
}
