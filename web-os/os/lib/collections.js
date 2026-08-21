/**
 * The folder tree, reached through PostgREST as the signed-in user.
 *
 * Deliberately a `fetch` proxy rather than a database client. `@magna/os` has
 * no runtime dependencies at all — adding `pg` would make this the first, and
 * would open a second path to the database that nothing else in the project
 * audits. Everything here goes through PostgREST with the caller's own JWT, so
 * the row-level policies decide what comes back, exactly as they do for the
 * identity reads in `auth.js`.
 *
 * Two headers matter and only one of them was needed before:
 *
 *   Accept-Profile:  app   — which schema to READ from
 *   Content-Profile: app   — which schema to WRITE to
 *
 * `auth.js` only ever reads, so `Content-Profile` is new here. Omit it and a
 * write lands in `public`, where the table does not exist, and PostgREST
 * reports "Could not find table" for a table that plainly does.
 *
 * @module @magna/os/collections
 */

/**
 * @param opts {{supabaseUrl:string, anonKey:string}}
 */
export function createCollections(opts) {
  const { supabaseUrl, anonKey, scope } = opts;

  function headers(caller, write) {
    const h = {
      apikey: anonKey,
      Authorization: "Bearer " + caller.jwt,
      "Accept-Profile": "app",
      "Content-Type": "application/json",
    };
    if (write) {
      h["Content-Profile"] = "app";
      h.Prefer = "return=representation";
    }
    return h;
  }

  async function rest(path, init) {
    const r = await fetch(`${supabaseUrl}/rest/v1/${path}`, init);
    const text = await r.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = { message: text }; }
    return { ok: r.ok, status: r.status, body };
  }

  /**
   * Would making `id` a child of `parent` create a cycle?
   *
   * A CHECK can stop a folder being its own parent and nothing more: A→B→A
   * needs to walk the chain. It is worth the round trip because a cycle makes
   * every recursive walk of the tree hang rather than fail, and the person who
   * finds it will not connect it to a move they made a week earlier.
   */
  async function wouldCycle(caller, id, parent) {
    let at = parent;
    for (let hops = 0; at && hops < 64; hops++) {
      if (at === id) return true;
      const r = await rest(`collections?id=eq.${at}&select=parent_id`, { headers: headers(caller) });
      if (!r.ok || !Array.isArray(r.body) || !r.body.length) return false;
      at = r.body[0].parent_id;
    }
    return false;
  }

  /**
   * Mint a scope token for one or more folders.
   *
   * The check is not a lookup in a permissions table — it is a read of
   * `app.collections` as the caller, through PostgREST, under row-level
   * security. A folder they cannot see does not come back, so asking for it
   * lands in `missing` and the whole request is refused.
   *
   * Refused as a group, deliberately. Quietly dropping the folders someone
   * may not have and signing a token for the rest would give them a narrower
   * result than they asked for with no indication why, and "the search found
   * nothing" is the worst possible way to learn about a permission problem.
   */
  async function mintScope(req, res, readBody, sendJson, caller) {
    if (!scope || !scope.enabled) {
      sendJson(res, 503, { ok: false, error:
        "Scope tokens are not configured. Set MAGNA_SCOPE_SECRET (48+ random bytes) and restart." });
      return true;
    }
    if (req.method !== "POST") { res.writeHead(405, { allow: "POST" }); res.end(); return true; }
    if (!caller || !caller.jwt) { sendJson(res, 401, { ok: false, error: "not signed in" }); return true; }

    let body;
    try { body = JSON.parse(await readBody(req)); }
    catch { sendJson(res, 400, { ok: false, error: "invalid JSON" }); return true; }

    const wanted = body.collection_ids || (body.collection_id ? [body.collection_id] : []);
    if (!wanted.length) { sendJson(res, 400, { ok: false, error: "Name at least one folder." }); return true; }

    const mode = body.mode === "read_write" ? "read_write" : "read";

    /* Read the requested folders BY ID, as the caller.

       Doing it this way rather than listing an "active workspace" is what lets
       a service call this endpoint at all: a microservice holds a bearer token
       and no session, so it has no notion of which workspace is open. The
       folder row itself carries the tenant, and row-level security means the
       row only comes back if the caller is a member — so one read answers
       "may they?" and "whose is it?" together. */
    const ask = await rest(
      `collections?id=in.(${wanted.join(",")})&select=id,parent_id,workspace_id,name`,
      { headers: headers(caller) },
    );
    if (!ask.ok) {
      /* A rejected token comes back as PostgREST's own words — "No suitable key
         or wrong key type", "JWT expired". Passing those through tells a caller
         about the database's key handling and reads like an internal fault
         rather than a credential problem, which is what it is. */
      if (ask.status === 401) {
        sendJson(res, 401, { ok: false, error: "That login token is not valid or has expired." });
        return true;
      }
      sendJson(res, ask.status, { ok: false, error: ask.body?.message || "could not read folders" });
      return true;
    }

    const found = Array.isArray(ask.body) ? ask.body : [];
    const foundIds = new Set(found.map((c) => c.id));
    const missing = wanted.filter((id) => !foundIds.has(id));
    if (missing.length) {
      sendJson(res, 403, {
        ok: false,
        error: missing.length === 1
          ? "You do not have access to that folder."
          : "You do not have access to " + missing.length + " of those folders.",
        missing,
      });
      return true;
    }

    /* One token, one tenant. Roots spanning two workspaces would produce a
       token whose `tid` is a guess, and a service filtering on that `tid`
       would silently drop half the folders it was told it could reach. */
    const tenants = [...new Set(found.map((c) => c.workspace_id))];
    if (tenants.length > 1) {
      sendJson(res, 400, { ok: false, error: "Those folders are in different workspaces. Ask once per workspace." });
      return true;
    }
    const tid = tenants[0];

    const includeChildren = body.include_children !== false;
    /* Names come from the rows we just read as the caller — no extra query,
       and no name the caller could not already see. */
    const nameOf = {};
    for (const c of found) nameOf[c.id] = c.name;
    const minted = scope.mint({ userId: caller.userId, workspaceId: tid },
                              wanted, mode, includeChildren, nameOf);

    /* `reaches` is echoed, not carried: the token stays flat while the tree
       grows, and a caller can still see what one root covers right now. */
    let reaches = wanted;
    if (includeChildren) {
      const tree = await rest(
        `collections?workspace_id=eq.${tid}&select=id,parent_id`,
        { headers: headers(caller) },
      );
      if (tree.ok) reaches = scope.expand(tree.body, wanted, true);
    }

    sendJson(res, 200, {
      ok: true,
      token: minted.token,
      expires_in: minted.expires_in,
      scope: {
        tenant_id: tid,
        collection_roots: wanted,
        include_children: includeChildren,
        mode,
      },
      reaches,
    });
    return true;
  }

  /**
   * @param rel    the path with the mount and `__os/collections` stripped
   * @param caller `{userId, workspaceId, jwt}` from the session — never the body
   */
  async function handle(rel, req, res, readBody, sendJson, caller) {
    if (!caller || !caller.jwt) { sendJson(res, 401, { ok: false, error: "not signed in" }); return true; }
    if (!caller.workspaceId) { sendJson(res, 400, { ok: false, error: "no active workspace" }); return true; }

    const id = rel.replace(/^\/+/, "");   /* "" for the collection, else an id */

    if (req.method === "GET") {
      const r = await rest(
        `collections?workspace_id=eq.${caller.workspaceId}` +
        `&select=id,parent_id,name,created_at&order=name.asc`,
        { headers: headers(caller) },
      );
      sendJson(res, r.ok ? 200 : r.status, r.ok ? { ok: true, collections: r.body }
                                                : { ok: false, error: r.body?.message || "read failed" });
      return true;
    }

    let body = {};
    if (req.method === "POST" || req.method === "PATCH") {
      try { body = JSON.parse(await readBody(req)); }
      catch { sendJson(res, 400, { ok: false, error: "invalid JSON" }); return true; }
    }

    if (req.method === "POST") {
      const name = String(body.name || "").trim();
      if (!name) { sendJson(res, 400, { ok: false, error: "A folder needs a name." }); return true; }

      /* If a scope token is presented, it must permit writing HERE.

         The session alone already proves membership, so this is not the only
         thing standing between a caller and the folder — it is the same check
         the knowledge service makes before accepting an upload, performed the
         same way, so "can I add files to this folder" has one answer rather
         than two that can disagree. A read-only token is refused on the mode
         alone; otherwise every search token would double as an upload token. */
      const presented = req.headers["x-magna-scope"];
      if (presented) {
        if (!scope || !scope.enabled) {
          sendJson(res, 503, { ok: false, error: "Scope tokens are not configured." });
          return true;
        }
        const v = scope.verify(presented);
        if (!v.ok) { sendJson(res, 401, { ok: false, error: "Scope token " + v.error + "." }); return true; }
        if (v.claims.tid !== caller.workspaceId) {
          sendJson(res, 403, { ok: false, error: "That token is for a different workspace." });
          return true;
        }
        const tree = await rest(
          `collections?workspace_id=eq.${caller.workspaceId}&select=id,parent_id`,
          { headers: headers(caller) },
        );
        /* A folder at the root has no parent to be "inside", so a token that
           names specific folders cannot authorise creating one beside them. */
        const target = body.parent_id || null;
        if (!target) {
          sendJson(res, 403, { ok: false, error: "This token covers folders, not the workspace root." });
          return true;
        }
        const w = scope.mayWrite(v.claims, target, tree.ok ? tree.body : []);
        if (!w.ok) { sendJson(res, 403, { ok: false, error: w.error }); return true; }
      }
      /* workspace_id and created_by come from the session. A caller that could
         set either could file a folder into someone else's tree — and although
         RLS would refuse the write, refusing late is worse than not offering
         the field at all. */
      const r = await rest("collections", {
        method: "POST",
        headers: headers(caller, true),
        body: JSON.stringify({
          workspace_id: caller.workspaceId,
          parent_id: body.parent_id || null,
          name,
          created_by: caller.userId,
        }),
      });
      if (!r.ok) {
        /* 23505 is the unique violation on (workspace_id, parent_id, name) —
           a duplicate name in one folder, which is a user mistake, not a fault. */
        const dup = r.status === 409;
        sendJson(res, dup ? 409 : r.status, {
          ok: false,
          error: dup ? `There is already a folder called "${name}" here.`
                     : (r.body?.message || "could not create the folder"),
        });
        return true;
      }
      sendJson(res, 200, { ok: true, collection: Array.isArray(r.body) ? r.body[0] : r.body });
      return true;
    }

    if (req.method === "PATCH") {
      if (!id) { sendJson(res, 400, { ok: false, error: "which folder?" }); return true; }
      const patch = { updated_at: new Date().toISOString() };
      if (typeof body.name === "string") patch.name = body.name.trim();
      if ("parent_id" in body) {
        if (body.parent_id && await wouldCycle(caller, id, body.parent_id)) {
          sendJson(res, 400, { ok: false, error: "That would put the folder inside itself." });
          return true;
        }
        patch.parent_id = body.parent_id || null;
      }
      const r = await rest(
        `collections?id=eq.${id}&workspace_id=eq.${caller.workspaceId}`,
        { method: "PATCH", headers: headers(caller, true), body: JSON.stringify(patch) },
      );
      sendJson(res, r.ok ? 200 : r.status, r.ok ? { ok: true, collection: r.body?.[0] || null }
                                                : { ok: false, error: r.body?.message || "could not update" });
      return true;
    }

    if (req.method === "DELETE") {
      if (!id) { sendJson(res, 400, { ok: false, error: "which folder?" }); return true; }
      const r = await rest(
        `collections?id=eq.${id}&workspace_id=eq.${caller.workspaceId}`,
        { method: "DELETE", headers: headers(caller) },
      );
      sendJson(res, r.ok ? 200 : r.status, r.ok ? { ok: true }
                                                : { ok: false, error: r.body?.message || "could not delete" });
      return true;
    }

    res.writeHead(405, { allow: "GET, POST, PATCH, DELETE" });
    res.end();
    return true;
  }

  return { handle, mintScope };
}
