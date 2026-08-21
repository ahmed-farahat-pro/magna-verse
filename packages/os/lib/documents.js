/**
 * Documents in the knowledge base — the CRUD half of the split.
 *
 * The division of labour, so it is written down somewhere both sides can read:
 *
 *   THIS SIDE owns identity, placement and access. A document row is created
 *   here, filed into a folder here, listed and deleted here, and every one of
 *   those goes through PostgREST as the signed-in user so row-level security
 *   decides what is visible.
 *
 *   THE KNOWLEDGE SERVICE owns meaning. Chunking, embedding, entity extraction
 *   and search live there. It never creates a document row and never invents a
 *   collection: it is handed a document that already exists and asked to
 *   process it.
 *
 * `status` is the handoff, and it is deliberately a column rather than a
 * message. A row is created `queued`. The service moves it to `processing`,
 * then to `ready` or `failed`. Anyone can read where a document has got to by
 * looking at the table, which is what makes a stuck queue visible instead of
 * being something you learn from a user.
 *
 *   queued → processing → ready
 *                      ↘ pending_review → ready | failed
 *                      ↘ failed
 *
 * ── What this file does NOT do ──────────────────────────────────────────────
 * It does not upload bytes. A document row records `source_name`, `mime_type`,
 * `byte_size` and `sha256` — a description of a file, not the file. Where the
 * bytes live is the ingestion endpoint's business, and keeping that out of here
 * is what lets the storage decision change without touching this layer.
 *
 * `sha256` is required for exactly one reason: re-uploading the same file
 * should be recognised rather than silently duplicated, and only the caller
 * that read the bytes can compute it.
 *
 * @module @magna/os/documents
 */

const STATUS = ["queued", "processing", "pending_review", "ready", "failed"];
const REVIEW = ["approved", "pending", "rejected"];

export function createDocuments(opts) {
  const { supabaseUrl, anonKey } = opts;

  function headers(caller, write) {
    const h = {
      apikey: anonKey,
      Authorization: "Bearer " + caller.jwt,
      /* `rag`, not `app` — the two schemas are separate and PostgREST needs to
         be told which one, on every single call. */
      "Accept-Profile": "rag",
      "Content-Type": "application/json",
    };
    if (write) {
      h["Content-Profile"] = "rag";
      h.Prefer = "return=representation";
    }
    return h;
  }

  async function rest(path, init) {
    const r = await fetch(`${supabaseUrl}/rest/v1/${path}`, init);
    const text = await r.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = { message: text }; }
    return { ok: r.ok, status: r.status, body, headers: r.headers };
  }

  /**
   * Every route here needs a signed-in caller with a workspace.
   *
   * Both come from the session cookie, never from the request body. A caller
   * able to name its own workspace is a caller able to file a document into
   * someone else's — RLS would refuse the write, but refusing late is worse
   * than not offering the field.
   */
  function must(caller) {
    if (!caller || !caller.jwt) throw new Error("not signed in");
    if (!caller.workspaceId) throw new Error("no active workspace");
    return caller;
  }

  /**
   * Confirm the folder exists and this caller can see it.
   *
   * Read BY ID, as the caller, so one read answers both "may they?" and
   * "whose is it?" — the same trick `mintScope` uses. A folder they cannot see
   * simply does not come back.
   */
  async function folderOf(caller, collectionId) {
    const r = await rest(
      `collections?id=eq.${collectionId}&select=id,workspace_id,name`,
      { headers: { ...headers(caller), "Accept-Profile": "app" } },
    );
    const row = r.ok && Array.isArray(r.body) ? r.body[0] : null;
    if (!row) throw new Error("That folder does not exist, or you do not have access to it.");
    return row;
  }

  async function handle(rel, req, res, readBody, sendJson, caller) {
    try { must(caller); }
    catch (e) { sendJson(res, 401, { ok: false, error: e.message }); return true; }

    const id = rel.replace(/^\/+/, "");
    const url = new URL(req.url, "http://localhost");

    /* ---- list ------------------------------------------------------------
       Filtered by folder and status, because those are the two questions asked
       of a document list: what is in this folder, and what is still queued. */
    if (req.method === "GET" && !id) {
      let q = `documents?workspace_id=eq.${caller.workspaceId}` +
              `&select=id,collection_id,title,source_name,mime_type,byte_size,sha256,` +
              `status,review_status,summary,error_code,created_at,updated_at` +
              `&order=created_at.desc&limit=200`;
      const col = url.searchParams.get("collection_id");
      const st = url.searchParams.get("status");
      if (col) q += `&collection_id=eq.${encodeURIComponent(col)}`;
      if (st) q += `&status=eq.${encodeURIComponent(st)}`;
      const r = await rest(q, { headers: headers(caller) });
      sendJson(res, r.ok ? 200 : r.status,
        r.ok ? { ok: true, documents: r.body } : { ok: false, error: r.body?.message || "read failed" });
      return true;
    }

    if (req.method === "GET" && id) {
      const r = await rest(`documents?id=eq.${id}&select=*`, { headers: headers(caller) });
      const doc = r.ok && Array.isArray(r.body) ? r.body[0] : null;
      /* "Not found" and "not yours" are the same answer on purpose: RLS already
         returns nothing for another workspace's row, and distinguishing them
         would make the id an existence oracle. */
      if (!doc) { sendJson(res, 404, { ok: false, error: "No such document." }); return true; }
      sendJson(res, 200, { ok: true, document: doc });
      return true;
    }

    let body = {};
    if (req.method === "POST" || req.method === "PATCH") {
      try { body = JSON.parse(await readBody(req)); }
      catch { sendJson(res, 400, { ok: false, error: "invalid JSON" }); return true; }
    }

    /* ---- create ----------------------------------------------------------
       Registers a document and leaves it `queued`. Creating it is deliberately
       separate from processing it: the row exists, and is visible as queued,
       from the moment the upload is accepted — so a file that never gets
       processed is a visible stuck row rather than a silent nothing. */
    if (req.method === "POST" && !id) {
      const collectionId = String(body.collection_id || "").trim();
      if (!collectionId) { sendJson(res, 400, { ok: false, error: "collection_id is required." }); return true; }
      const folder = await folderOf(caller, collectionId).catch((e) => ({ error: e.message }));
      if (folder.error) { sendJson(res, 403, { ok: false, error: folder.error }); return true; }

      const sha = String(body.sha256 || "").trim().toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(sha)) {
        sendJson(res, 400, { ok: false,
          error: "sha256 must be the 64-character hex digest of the file. " +
                 "It is what makes re-uploading the same file recognisable instead of duplicated." });
        return true;
      }

      /* Same digest, same folder, already here — return the existing row rather
         than making a second one. Idempotent by content, which is what an
         ingestion pipeline needs when a retry happens. */
      const dupe = await rest(
        `documents?workspace_id=eq.${caller.workspaceId}` +
        `&collection_id=eq.${collectionId}&sha256=eq.${sha}&select=id,title,status&limit=1`,
        { headers: headers(caller) },
      );
      if (dupe.ok && Array.isArray(dupe.body) && dupe.body.length) {
        sendJson(res, 200, { ok: true, document: dupe.body[0], existing: true });
        return true;
      }

      const r = await rest("documents", {
        method: "POST",
        headers: headers(caller, true),
        body: JSON.stringify({
          workspace_id: caller.workspaceId,      /* from the session, never the body */
          created_by: caller.userId,
          collection_id: collectionId,
          title: String(body.title || body.source_name || "Untitled").slice(0, 500),
          source_name: String(body.source_name || "").slice(0, 500),
          mime_type: String(body.mime_type || "application/octet-stream").slice(0, 200),
          byte_size: Number(body.byte_size) || 0,
          sha256: sha,
          status: "queued",
          review_status: "pending",
          summary: "",
          error_code: "",
        }),
      });
      if (!r.ok) {
        sendJson(res, r.status, { ok: false, error: r.body?.message || "could not create the document" });
        return true;
      }
      sendJson(res, 200, { ok: true, document: Array.isArray(r.body) ? r.body[0] : r.body });
      return true;
    }

    /* ---- update ----------------------------------------------------------
       This is the route the knowledge service calls as it works. Only the
       fields it owns are accepted: it may move a document through the pipeline
       and write a summary, and it may NOT move a document between folders or
       into another workspace. Placement is this side's business. */
    if (req.method === "PATCH" && id) {
      const patch = {};
      if (typeof body.title === "string") patch.title = body.title.slice(0, 500);
      if (typeof body.summary === "string") patch.summary = body.summary;
      if (typeof body.error_code === "string") patch.error_code = body.error_code.slice(0, 200);
      if (typeof body.status === "string") {
        if (STATUS.indexOf(body.status) < 0) {
          sendJson(res, 400, { ok: false, error: "status must be one of: " + STATUS.join(", ") });
          return true;
        }
        patch.status = body.status;
      }
      if (typeof body.review_status === "string") {
        if (REVIEW.indexOf(body.review_status) < 0) {
          sendJson(res, 400, { ok: false, error: "review_status must be one of: " + REVIEW.join(", ") });
          return true;
        }
        patch.review_status = body.review_status;
      }
      if (!Object.keys(patch).length) { sendJson(res, 400, { ok: false, error: "nothing to update" }); return true; }
      patch.updated_at = new Date().toISOString();

      const r = await rest(
        `documents?id=eq.${id}&workspace_id=eq.${caller.workspaceId}`,
        { method: "PATCH", headers: headers(caller, true), body: JSON.stringify(patch) },
      );
      const row = r.ok && Array.isArray(r.body) ? r.body[0] : null;
      if (!row) { sendJson(res, 404, { ok: false, error: "No such document." }); return true; }
      sendJson(res, 200, { ok: true, document: row });
      return true;
    }

    /* ---- delete ----------------------------------------------------------
       A real delete, and the chunks go with it by cascade. A knowledge base
       that keeps answering from a document you deleted is the worst kind of
       leak, so this is deliberately not a soft delete. */
    if (req.method === "DELETE" && id) {
      const r = await rest(
        `documents?id=eq.${id}&workspace_id=eq.${caller.workspaceId}`,
        { method: "DELETE", headers: headers(caller) },
      );
      sendJson(res, r.ok ? 200 : r.status,
        r.ok ? { ok: true, deleted: id } : { ok: false, error: r.body?.message || "could not delete" });
      return true;
    }

    res.writeHead(405, { allow: "GET, POST, PATCH, DELETE" });
    res.end();
    return true;
  }

  return { handle };
}
