/**
 * What makes an app directory packageable.
 *
 * Every rule here exists because of something that went wrong, or would go
 * wrong silently. The point of running them at BUILD time is that the
 * alternative is discovering them at install time, where a failure arrives as
 * a laundered message two processes from its cause — or worse, does not arrive
 * at all and the app simply never appears.
 *
 * This deliberately overlaps very little with `backend/app/bundle.py`. The
 * server's job is SAFETY: containment, size caps, collisions — properties that
 * must hold even when the person who built the file was hostile. This file's
 * job is CORRECTNESS: does it mount, are these real field values, do the two
 * manifests agree. Splitting them that way means neither is a copy of the
 * other, so there is no second implementation to drift.
 *
 * @module tools/magna/validate
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync, lstatSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

export const APP_ID = /^[a-z][a-z0-9-]{1,63}$/;
export const PKG_NAME = /^(@[a-z0-9][a-z0-9-]*\/)?[a-z0-9][a-z0-9._-]*$/;

export const FORBIDDEN_NAMES = new Set([
  "package-lock.json", "pnpm-lock.yaml", "yarn.lock", ".env", ".npmrc",
]);
export const FORBIDDEN_DIRS = new Set([
  "node_modules", ".git", ".hg", ".svn", "__MACOSX", "dist", ".magna-staging",
]);

export const MAX_BUNDLE = 16 * 1024 * 1024;
export const WARN_BUNDLE = 4 * 1024 * 1024;

/** Bare specifiers an uploaded app may import. Deliberately empty. */
export const ALLOWED_BARE = new Set();
/** Resolvable in-repo, but NOT in an unpacked upload. Named so the message can say why. */
export const HARNESS_MODULES = new Set(["@deepseek-ai/cordis", "@deepseek-ai/dsh-tools", "zod"]);

export function loadReserved() {
  return JSON.parse(readFileSync(join(HERE, "reserved.json"), "utf8"));
}

/** A finding. `level` is "fail" or "warn"; `hint` says what to do about it. */
const F = (level, message, hint) => ({ level, message, hint });

// ── pass 1 · static ──────────────────────────────────────────────────────────

function walk(dir, root, out, findings) {
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    const rel = relative(root, abs).split(sep).join("/");

    let st;
    try { st = lstatSync(abs); } catch { continue; }

    if (st.isSymbolicLink()) {
      findings.push(F("fail", `${rel} is a symlink.`,
        "A bundle carries regular files. Whatever it points at will not exist on the machine that installs it."));
      continue;
    }
    if (st.isDirectory()) {
      if (FORBIDDEN_DIRS.has(name)) {
        if (name === "node_modules") {
          findings.push(F("fail", `${rel}/ would be packaged.`,
            "node_modules is machine-local — in this repo it is a farm of symlinks into ~/.dsh. Delete it or add it to package.json \"files\"."));
        }
        continue;
      }
      if (name.startsWith(".")) continue;
      walk(abs, root, out, findings);
      continue;
    }
    if (FORBIDDEN_NAMES.has(name)) {
      const why = name.endsWith("lock.json") || name.endsWith("lock.yaml") || name === "yarn.lock"
        ? "A lockfile inside a linked package makes pnpm re-resolve the whole profile and drop link: entries it cannot verify. Installing this would uninstall other people's apps."
        : "Credentials never travel in a bundle.";
      findings.push(F("fail", `${rel} would be packaged.`, why));
      continue;
    }
    if (name.startsWith(".")) continue;
    out.push({ name: rel, abs, size: st.size });
  }
}

/** Bare import specifiers in a JS source, with their line numbers. */
export function scanImports(source) {
  const found = [];
  const patterns = [
    /^[ \t]*import\s+(?:[\s\S]*?)\s+from\s*["']([^"']+)["']/gm,
    /^[ \t]*import\s*["']([^"']+)["']/gm,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /^[ \t]*export\s+(?:\*|\{[\s\S]*?\})\s+from\s*["']([^"']+)["']/gm,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(source))) {
      const spec = m[1];
      if (spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("node:")) continue;
      const line = source.slice(0, m.index).split("\n").length;
      found.push({ spec, line });
    }
  }
  return found;
}

export function staticPass(dir, findings) {
  const root = resolve(dir);
  const pkgPath = join(root, "package.json");
  if (!existsSync(pkgPath)) {
    findings.push(F("fail", "No package.json.", "An app is a package. Start from: npm run app:new <id>"));
    return null;
  }

  let pkg;
  try { pkg = JSON.parse(readFileSync(pkgPath, "utf8")); }
  catch (e) { findings.push(F("fail", `package.json is not valid JSON: ${e.message}`)); return null; }

  if (pkg.type !== "module") {
    findings.push(F("fail", 'package.json does not set "type": "module".',
      "The OS loads the host half with a dynamic import(). In a CommonJS package `export const name` is a syntax error."));
  }
  if (typeof pkg.name !== "string" || !PKG_NAME.test(pkg.name)) {
    findings.push(F("fail", `package.json "name" is not a usable package name (${JSON.stringify(pkg.name)}).`,
      "Remove is keyed by this name; Install by the directory. Both have to work."));
  }
  if (pkg.dsh && pkg.dsh.bundle) {
    findings.push(F("fail", 'package.json declares "dsh.bundle".',
      "That makes the harness load this as a profile LAYER as well as an app — two registerApp calls for one id, and the second throws."));
  }

  const magna = pkg.magna;
  if (!magna || typeof magna !== "object") {
    findings.push(F("fail", 'package.json has no "magna" block.',
      "The catalogue skips any package without magna.appId, so the Marketplace would never see this app at all."));
    return { pkg, files: [] };
  }
  if (typeof magna.appId !== "string" || !APP_ID.test(magna.appId)) {
    findings.push(F("fail", `magna.appId is not a usable id (${JSON.stringify(magna.appId)}).`,
      "Lower-case letters, digits and hyphens. It becomes a URL segment and a CSS attribute value."));
  } else {
    const reserved = loadReserved();
    if (reserved.appIds.includes(magna.appId)) {
      findings.push(F("fail", `The app id "${magna.appId}" is one the Console already defines.`,
        "An app claiming it installs, runs, and never appears: the desktop keeps its own entry and drops the plugin's without saying so. Choose another id."));
    }
  }

  for (const required of ["lib/index.js"]) {
    if (!existsSync(join(root, required))) {
      findings.push(F("fail", `No ${required}.`, "The OS imports this exact path — not src/, not dist/."));
    }
  }

  const files = [];
  walk(root, root, files, findings);

  const total = files.reduce((n, f) => n + f.size, 0);
  if (total > MAX_BUNDLE) {
    findings.push(F("fail", `The bundle would be ${(total / 1048576).toFixed(1)} MB.`,
      `The server refuses anything over ${MAX_BUNDLE / 1048576} MB.`));
  } else if (total > WARN_BUNDLE) {
    findings.push(F("warn", `The bundle is ${(total / 1048576).toFixed(1)} MB.`,
      "Large for an app that ships no dependencies. Check what is in it."));
  }

  // The import allowlist. This is the highest-value static check: an unpacked
  // upload has no node_modules anywhere above it, so a bare specifier throws
  // ERR_MODULE_NOT_FOUND inside mountLive and reaches the user as a generic
  // "could not start it live".
  for (const f of files) {
    if (!f.name.startsWith("lib/") || !f.name.endsWith(".js")) continue;
    for (const { spec, line } of scanImports(readFileSync(f.abs, "utf8"))) {
      if (ALLOWED_BARE.has(spec)) continue;
      const known = HARNESS_MODULES.has(spec) || [...HARNESS_MODULES].some((m) => spec.startsWith(m + "/"));
      findings.push(F("fail", `${f.name}:${line} imports "${spec}".`,
        known
          ? "That resolves in this repo only because link-harness.sh symlinks it into every plugin directory. An uploaded app gets no such treatment. `ctx.magnaOS` arrives by injection, not by import — you do not need it."
          : "An uploaded app has no node_modules. Use node: builtins and relative paths only."));
    }
  }

  return { pkg, files };
}

// ── pass 2 · parse ───────────────────────────────────────────────────────────

export function parsePass(dir, files, findings) {
  const tmp = mkdtempSync(join(tmpdir(), "magna-check-"));
  try {
    for (const f of files) {
      if (!f.name.endsWith(".js")) continue;
      // Copied to .mjs so --check parses it with the module goal. A file that
      // is valid CommonJS and invalid ESM would otherwise pass here and fail
      // at mount, which is the failure this pass exists to move earlier.
      const probe = join(tmp, "probe.mjs");
      writeFileSync(probe, readFileSync(f.abs));
      try {
        execFileSync(process.execPath, ["--check", probe], { stdio: ["ignore", "ignore", "pipe"] });
      } catch (e) {
        const msg = String(e.stderr || e.message).split("\n").filter(Boolean).slice(0, 4).join(" ");
        findings.push(F("fail", `${f.name} is not valid ES module syntax.`, msg));
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ── pass 3 · boot ────────────────────────────────────────────────────────────

export function bootPass(dir, pkg, findings) {
  const entry = join(resolve(dir), "lib", "index.js");
  if (!existsSync(entry)) return null;

  let out;
  try {
    out = execFileSync(process.execPath, [join(HERE, "probe.mjs"), entry], {
      encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (e) {
    if (e.killed) {
      findings.push(F("fail", "lib/index.js did not finish loading within 10 seconds.",
        "apply(ctx) must return. The OS awaits it before the app is considered mounted, so a hang here is a desktop that never finishes booting."));
    } else {
      findings.push(F("fail", "Could not load lib/index.js.", String(e.stderr || e.message).slice(0, 400)));
    }
    return null;
  }

  let report;
  try { report = JSON.parse(out.trim().split("\n").pop()); }
  catch { findings.push(F("fail", "The load probe returned nothing usable.", out.slice(0, 300))); return null; }

  if (!report.ok) {
    findings.push(F("fail", `lib/index.js failed at ${report.stage}.`, report.message));
    return null;
  }

  const m = report.manifest;
  const reserved = loadReserved();
  const magna = pkg.magna || {};

  if (!m.id) findings.push(F("fail", "registerApp was called without an id.", "It is required and throws in the real OS."));
  if (!m.name) findings.push(F("fail", "registerApp was called without a name.", "It is required and throws in the real OS."));

  if (m.id && magna.appId && m.id !== magna.appId) {
    findings.push(F("fail", `registerApp id is "${m.id}" and magna.appId is "${magna.appId}".`,
      "The Marketplace reads one and the desktop reads the other. Nothing makes them agree, so they must be written to agree."));
  }
  if (m.name && magna.title && m.name !== magna.title) {
    findings.push(F("warn", `registerApp name is "${m.name}" and magna.title is "${magna.title}".`,
      "The shelf card and the installed app would describe different software."));
  }
  if (m.version && pkg.version && m.version !== pkg.version) {
    findings.push(F("fail", `registerApp version is "${m.version}" and package.json says "${pkg.version}".`,
      "The Shelf reads package.json and the desktop reads registerApp — one app would show two versions."));
  }

  // The two defaults that render nothing. registry.js falls back to "g-default"
  // and "i-app", and the Console defines neither, so omitting these fields is
  // an unstyled tile with a blank icon and no error anywhere.
  if (!m.tile) {
    findings.push(F("fail", "The manifest sets no `tile`.",
      'The default is "g-default", which is not one of the Console\'s tile classes — your app would render unstyled. Pick one from Appendix A.'));
  } else if (!reserved.tiles.includes(m.tile)) {
    findings.push(F("fail", `tile "${m.tile}" is not a class the Console defines.`,
      `Real ones include: ${reserved.tiles.slice(0, 8).join(", ")}…`));
  }
  if (!m.icon) {
    findings.push(F("fail", "The manifest sets no `icon`.",
      'The default is "i-app", which is not in the Console\'s icon sprite — your app would render with no icon at all.'));
  } else if (!reserved.icons.includes(m.icon)) {
    findings.push(F("fail", `icon "${m.icon}" is not a symbol the Console defines.`,
      `Real ones include: ${reserved.icons.slice(0, 8).join(", ")}…`));
  }

  if (!m.pkg) {
    findings.push(F("warn", "The manifest sets no `pkg`.",
      "It feeds pkgToApp, which is how Remove maps a package back to an app id. Without it removal cannot find your app."));
  } else if (pkg.name && m.pkg !== pkg.name) {
    findings.push(F("fail", `manifest pkg is "${m.pkg}" and package.json name is "${pkg.name}".`));
  }

  const c = m.contributes || {};
  const commands = c.commands || [];
  for (const ro of c.readOnly || []) {
    if (!commands.includes(ro)) {
      findings.push(F("fail", `readOnly names "${ro}", which is not in contributes.commands.`));
    }
  }
  if (commands.length && !(c.readOnly || []).length) {
    const readish = commands.filter((x) => /^(list|read|get|search|catalogue|fetch)$/.test(x));
    if (readish.length) {
      findings.push(F("warn", `No readOnly commands declared, but ${readish.join(", ")} look like reads.`,
        "Every invoke is journalled unless it is declared read-only. The Brain app once filled 492 of 500 journal entries with the fact that it polls."));
    }
  }
  if ((c.tools || []).length) {
    findings.push(F("fail", "The manifest contributes agent tools.",
      "defineTool comes from @deepseek-ai/dsh-tools, which does not resolve in an uploaded app. Tools are not available to a .magna in this version."));
  }
  if (c.ingress) {
    findings.push(F("warn", "contributes.ingress is true.",
      `/desktop/hook/${m.id}/* is reachable WITHOUT a session. Your app authenticates it or nothing does.`));
  }

  const extra = (report.inject || []).filter((x) => x !== "magnaOS");
  if (extra.length) {
    findings.push(F("warn", `lib/index.js injects ${extra.join(", ")} as well as magnaOS.`,
      "An app is meant to reach the OS and nothing else — an app plugin that could reach ctx.tools or ctx.webServer would not be an app, it would be a second OS. Nothing enforces this today."));
  }

  // The browser half cannot be imported here (it is a browser module), so this
  // is the one place a regex is the right tool.
  const clientEntry = m.clientEntry || "app.js";
  const clientFile = join(resolve(dir), "client", clientEntry);
  if (!existsSync(clientFile)) {
    findings.push(F("fail", `No client/${clientEntry}.`,
      "An app needs a browser half. The Console imports it from /desktop/plugins/<id>/."));
  } else {
    const src = readFileSync(clientFile, "utf8");
    if (!/export\s+(function\s+mount|const\s+mount|\{[^}]*\bmount\b)/.test(src)) {
      findings.push(F("fail", `client/${clientEntry} does not export mount().`,
        "The Console calls mount(host, root, win) and there is nothing else it can call."));
    }
    if (!/export\s+(const\s+manifest|\{[^}]*\bmanifest\b)/.test(src)) {
      findings.push(F("warn", `client/${clientEntry} does not export a manifest.`,
        "Not load-bearing — the desktop keys off the registry — but every other app has one."));
    }
  }

  return report;
}

export function validate(dir) {
  const findings = [];
  const stat0 = staticPass(dir, findings);
  if (!stat0) return { findings, pkg: null, files: [], report: null };
  parsePass(dir, stat0.files, findings);
  const report = findings.some((f) => f.level === "fail")
    ? null                                  // do not boot code that failed to parse
    : bootPass(dir, stat0.pkg, findings);
  return { findings, pkg: stat0.pkg, files: stat0.files, report };
}
