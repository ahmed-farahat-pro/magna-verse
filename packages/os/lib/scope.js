import { createHmac, timingSafeEqual, randomUUID, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Scope tokens: short-lived capabilities naming exact folders.
 *
 * The desktop's own credential is an opaque session cookie, and the knowledge
 * service cannot use that — a cookie means nothing outside the process that
 * issued it. So before a search, the browser asks for a token that says
 * "this person, this tenant, these folders, read-only, for the next five
 * minutes", and that token is what crosses the wire.
 *
 * ── What this is and is not ─────────────────────────────────────────────────
 * The token is a CAPABILITY, not an identity. It is minted only after the OS
 * has confirmed, against the database and under row-level security, that the
 * caller can actually see the folders being asked for. The knowledge service
 * therefore never decides access — it enforces a decision already made, and
 * the fully-resolved folder list is written into the token so it has nothing
 * to look up and no tree to reason about.
 *
 * Row-level security still applies underneath. This is a narrowing, not a
 * replacement: a token naming a folder the database would refuse still returns
 * nothing. Two independent walls, which is the point.
 *
 * ── Its own key, deliberately ───────────────────────────────────────────────
 * Signed with `MAGNA_SCOPE_SECRET`, not with the login token's key. Two
 * different questions — "who are you" and "what may you touch right now" —
 * should not be answerable by the same signature, or a bug that leaks one
 * leaks both. Distinct `aud` on top of that, so a login token can never be
 * replayed where a scope token is expected.
 *
 * HS256 with a shared secret is the local-first choice: no key distribution,
 * one env var on each side. It does mean the verifier can also mint, so when
 * this leaves one machine the swap is to RS256 and a JWKS endpoint — which is
 * a change to `sign()` and nothing else.
 *
 * @module @magna/os/scope
 */

const TTL_SECONDS = 300;               /* five minutes. Long enough for a chat turn. */
const AUDIENCE = "magna-knowledge-service";
const ISSUER = "magna-os";

const b64 = (buf) => Buffer.from(buf).toString("base64url");
const unb64 = (s) => Buffer.from(s, "base64url").toString("utf8");

/**
 * Read the secret from the environment, falling back to the repo's `.env` —
 * the same fallback `auth.js` uses, and for the same reason: dsh is started by
 * a command that knows nothing about this project, so requiring an exported
 * variable would mean the documented one-line start silently comes up without
 * the feature.
 */
function loadSecret(repoRoot) {
  if (process.env.MAGNA_SCOPE_SECRET) return process.env.MAGNA_SCOPE_SECRET;
  if (!repoRoot) return "";
  try {
    const text = readFileSync(join(repoRoot, ".env"), "utf8");
    for (const line of text.split("\n")) {
      const m = /^\s*(?:export\s+)?MAGNA_SCOPE_SECRET\s*=\s*(.*)$/.exec(line);
      if (m) return m[1].trim().replace(/^["']|["']$/g, "");
    }
  } catch { /* no .env: scope tokens stay off, and the endpoint says so */ }
  return "";
}

/**
 * @param opts {{secret?: string, repoRoot?: string, ttlSeconds?: number}}
 */
export function createScope(opts = {}) {
  const secret = opts.secret || loadSecret(opts.repoRoot);
  const ttl = opts.ttlSeconds || TTL_SECONDS;
  const enabled = secret.length >= 32;

  function sign(payload) {
    const header = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const body = b64(JSON.stringify(payload));
    const mac = createHmac("sha256", secret).update(header + "." + body).digest("base64url");
    return `${header}.${body}.${mac}`;
  }

  /**
   * Verify one. Not used by the OS — the knowledge service does this — but
   * shipped alongside `sign` so the two can never drift apart, and so the
   * self-test below can prove a forged token is rejected.
   */
  function verify(token) {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) return { ok: false, error: "malformed" };
    const [header, body, mac] = parts;

    const want = createHmac("sha256", secret).update(header + "." + body).digest();
    const got = Buffer.from(mac, "base64url");
    /* Length check first: timingSafeEqual throws on a mismatch rather than
       returning false, and a thrown error is a timing signal of its own. */
    if (got.length !== want.length || !timingSafeEqual(got, want)) {
      return { ok: false, error: "bad signature" };
    }

    let claims;
    try { claims = JSON.parse(unb64(body)); } catch { return { ok: false, error: "malformed" }; }
    const now = Math.floor(Date.now() / 1000);
    if (claims.exp <= now) return { ok: false, error: "expired" };
    if (claims.aud !== AUDIENCE) return { ok: false, error: "wrong audience" };
    return { ok: true, claims };
  }

  /**
   * Index a flat collection list by parent, for walking.
   */
  function index(visible) {
    const byParent = new Map();
    const known = new Set();
    for (const c of visible) {
      known.add(c.id);
      const key = c.parent_id || "";
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key).push(c.id);
    }
    return { byParent, known };
  }

  /**
   * Can this caller reach every root they asked for?
   *
   * This is the access decision, and the only one. `visible` comes from a read
   * of `app.collections` as the caller under row-level security, so a folder
   * they cannot see is simply not in it.
   *
   * Refused as a group rather than quietly narrowed: signing a token for the
   * subset they do have would give a smaller result with no indication why,
   * and "the search found nothing" is the worst way to learn about a
   * permission problem.
   *
   * @param visible  every collection row the caller can read
   * @param roots    the ids they asked for
   */
  function checkRoots(visible, roots) {
    const { known } = index(visible);
    const missing = roots.filter((id) => !known.has(id));
    return missing.length ? { ok: false, missing } : { ok: true, roots };
  }

  /**
   * Expand roots into the folders a query may actually touch.
   *
   * The knowledge service calls this, not the OS. The token carries ROOTS, not
   * a flat list, for two reasons: a deep tree would bloat a token sent on every
   * request, and walking down from an already-authorised folder is a
   * data-structure traversal rather than a fresh access decision.
   *
   * The consequence is worth stating: a subfolder created AFTER the token was
   * minted is included. That is correct for cascading grants and wrong the day
   * you need "grant the parent, block one child" — at which point the token
   * carries an explicit exclude list and the size trade-off comes back.
   */
  function expand(visible, roots, includeChildren) {
    if (!includeChildren) return roots.slice();
    const { byParent } = index(visible);
    const out = new Set();
    const walk = (id) => {
      if (out.has(id)) return;          /* also the cycle guard */
      out.add(id);
      for (const child of byParent.get(id) || []) walk(child);
    };
    roots.forEach(walk);
    return [...out];
  }

  /**
   * May this token write into this folder?
   *
   * Two questions, both required: is the mode `read_write`, and is the folder
   * inside the granted subtree. A read token that reaches an upload endpoint
   * must be refused on the mode alone — otherwise every search token doubles
   * as an upload token.
   */
  function mayWrite(claims, collectionId, visible) {
    if (!claims || !claims.scope) return { ok: false, error: "no scope" };
    if (claims.scope.mode !== "read_write") {
      return { ok: false, error: "This token is read-only." };
    }
    const reach = expand(visible, claims.scope.collection_roots || [], claims.scope.include_children);
    if (!reach.includes(collectionId)) {
      return { ok: false, error: "That folder is not in this token's scope." };
    }
    return { ok: true };
  }

  return {
    enabled,
    ttl,
    audience: AUDIENCE,
    verify,

    /**
     * @param caller  `{userId, email, workspaceId}` from the session
     * @param roots   the folders granted — NOT their descendants
     * @param mode    "read" or "read_write"
     */
    /**
     * @param names  optional {id: name} for the granted roots
     *
     * Names travel alongside the ids, never instead of them. The id is what is
     * enforced — a name is not unique, is renameable, and two folders in
     * different parents may share one, so authorising on a name would be
     * authorising on something the user can change from the UI.
     *
     * They are carried because the service receiving this token has a legitimate
     * use for them that has nothing to do with access: telling the user WHICH
     * folder was searched. "Nothing found in Board Packs" is a useful sentence;
     * "nothing found in 7f3a-…" is not, and making the service do a lookup to
     * write it means a second round trip for a string we already had.
     *
     * A stale name in a five-minute token is acceptable for that purpose and
     * would not be acceptable for access — which is the whole reason the two
     * are kept apart.
     */
    mint(caller, roots, mode, includeChildren = true, names = {}) {
      const now = Math.floor(Date.now() / 1000);
      return {
        token: sign({
          iss: ISSUER,
          aud: AUDIENCE,
          sub: caller.userId,
          tid: caller.workspaceId,
          scope: {
            collection_roots: roots,
            /* Display only. Enforcement reads collection_roots. */
            collection_names: roots.map((id) => names[id] || null),
            include_children: includeChildren,
            mode,
          },
          jti: randomUUID(),
          iat: now,
          exp: now + ttl,
        }),
        expires_in: ttl,
      };
    },

    checkRoots,
    expand,
    mayWrite,
  };
}

/** A secret for `MAGNA_SCOPE_SECRET`. Used by scripts, never at runtime. */
export const suggestSecret = () => randomBytes(48).toString("base64url");
