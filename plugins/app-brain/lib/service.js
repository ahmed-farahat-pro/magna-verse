/**
 * The client half of the plugin↔service seam.
 *
 * Deliberately the only file in the plugin that knows the service exists. Every
 * command is a forward through here, so the whole of "what happens if the
 * service is down" is decided once, in one place, rather than being rediscovered
 * at each call site.
 *
 * @module @magna/app-brain/service
 */

const DEFAULT_BASE = "http://127.0.0.1:3090";

/**
 * What a caller sees when the service is not answering.
 *
 * NOT an empty result. An empty graph and a dead service look identical on
 * screen, and the difference is the whole of whether a user should keep
 * working or go and start something. So the error is stated, and it names the
 * fix rather than the symptom.
 */
class BrainDown extends Error {
  constructor(base, cause) {
    super(
      "The brain service is not answering at " + base + ". " +
      "Nothing has been indexed or lost — retrieval is simply unavailable until it is back. " +
      "Start it with:  cd services/brain && uv run uvicorn app.main:app --port 3090" +
      (cause ? "  (" + cause + ")" : ""),
    );
    this.name = "BrainDown";
    this.down = true;
  }
}

export function makeService(base = process.env.BRAIN_URL || DEFAULT_BASE) {
  async function call(method, path, body, opts = {}) {
    /* A timeout on every call. Ingest of a large folder returns immediately —
       it only enqueues — so nothing here legitimately takes minutes, and a
       request that hangs would hang the desktop's command bus with it. */
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), opts.timeoutMs || 30000);
    let res;
    try {
      res = await fetch(base + path, {
        method,
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: ac.signal,
      });
    } catch (e) {
      throw new BrainDown(base, e.name === "AbortError" ? "timed out" : e.message);
    } finally {
      clearTimeout(t);
    }

    if (!res.ok) {
      let detail = "";
      try { detail = (await res.json()).detail || ""; } catch { /* not json */ }
      throw new Error("brain: " + (detail || res.status + " " + res.statusText));
    }
    return res.json();
  }

  return {
    base,
    get:  (p, q) => call("GET", p + (q ? "?" + new URLSearchParams(q) : "")),
    post: (p, b, o) => call("POST", p, b, o),

    /** Cheap liveness, used by `health` and by the tap before it posts. */
    async up() {
      try { await call("GET", "/health", null, { timeoutMs: 4000 }); return true; }
      catch { return false; }
    },
  };
}

export { BrainDown };
