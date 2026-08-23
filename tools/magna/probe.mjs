/**
 * Load an app's host half the way the OS does, and report what it registered.
 *
 * This is the pass that earns the whole tool. Everything else checks that a
 * bundle *looks* right; this checks that it mounts — by performing exactly the
 * operation `mountLive` performs (`await import()`, then `apply(ctx)`), against
 * a `ctx` that records instead of doing.
 *
 * Two things only this can catch:
 *   - an import that will not resolve. Inside the real OS that surfaces as
 *     `Installed, but could not start it live (…)`, a message laundered through
 *     two layers and arriving after the upload.
 *   - the manifest the app ACTUALLY registers, which is a different object from
 *     the `magna` block in package.json and drifts from it freely.
 *
 * Runs as its own process so a plugin that throws — or hangs — at import cannot
 * take the CLI down with it. Output is one line of JSON on stdout.
 *
 * Usage: node probe.mjs <abs path to lib/index.js>
 */

const entry = process.argv[2];

function fail(stage, message) {
  process.stdout.write(JSON.stringify({ ok: false, stage, message }) + "\n");
  process.exit(0);   // a finding, not a crash — the CLI reads the JSON
}

let mod;
try {
  mod = await import(entry);
} catch (e) {
  const hint = e.code === "ERR_MODULE_NOT_FOUND"
    ? " — an uploaded app has no node_modules, so bare imports do not resolve. " +
      "Use node: builtins and relative paths only."
    : "";
  fail("import", (e.message || String(e)) + hint);
}

if (typeof mod.apply !== "function") fail("exports", "lib/index.js does not export apply(ctx).");
if (typeof mod.name !== "string" || !mod.name) fail("exports", "lib/index.js does not export a name string.");
if (mod.inject !== undefined && !Array.isArray(mod.inject)) {
  fail("exports", "`inject` must be an array of service names.");
}

/* The stub. Permissive on purpose: an app is allowed to touch parts of ctx this
   tool has never heard of, and throwing on an unknown property would make the
   probe report a defect in the app that is really a gap in the stub. */
let captured = null;
let registerCalls = 0;

const noop = () => {};
const disposer = () => {};
disposer.scope = { appId: "(probe)", observe: noop, invoke: noop, apps: () => [], sys: {} };

const magnaOS = {
  registerApp(manifest) {
    registerCalls += 1;
    captured = manifest;
    return disposer;
  },
  unregisterApp: noop,
  observe: noop,
  invoke: async () => ({}),
  apps: () => [],
  appIdForPackage: () => null,
  snapshot: () => ({}),
  watch: () => noop,
  sys: new Proxy({}, { get: () => async () => ({}) }),
  data: new Proxy({}, { get: () => async () => ({}) }),
  market: { list: async () => [], mutate: async () => ({}) },
  capabilities: async () => [],
};

const ctx = new Proxy(
  {
    magnaOS,
    effect: (fn) => { try { const d = fn && fn(); return typeof d === "function" ? d : noop; } catch { return noop; } },
    on: () => noop,
    plugin: () => ({ dispose: noop }),
    get: () => undefined,
    inject: (_names, cb) => { try { cb && cb(ctx); } catch { /* the app's own guard */ } },
    logger: new Proxy({}, { get: () => noop }),
  },
  { get: (target, prop) => (prop in target ? target[prop] : undefined) },
);

try {
  await mod.apply(ctx);
} catch (e) {
  fail("apply", e.message || String(e));
}

if (registerCalls === 0) {
  fail("register", "apply(ctx) ran but never called os.registerApp — the app would load and never appear.");
}
if (registerCalls > 1) {
  fail("register", `apply(ctx) registered ${registerCalls} apps. One bundle is one app.`);
}

process.stdout.write(JSON.stringify({
  ok: true,
  name: mod.name,
  inject: mod.inject || [],
  manifest: {
    id: captured.id, name: captured.name, publisher: captured.publisher,
    version: captured.version, icon: captured.icon, tile: captured.tile,
    pkg: captured.pkg,
    window: captured.window || null,
    placement: captured.placement || null,
    contributes: captured.contributes || null,
    clientRoot: captured.clientRoot || null,
    clientEntry: captured.clientEntry || null,
  },
}) + "\n");
