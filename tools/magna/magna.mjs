#!/usr/bin/env node
/**
 * `magna` — scaffold, check and package an app for MagnaVERSE.
 *
 *   node tools/magna/magna.mjs new <id> [dir]     scaffold a working app
 *   node tools/magna/magna.mjs check <dir>        every rule, nothing written
 *   node tools/magna/magna.mjs pack <dir>         check, then write <id>-<v>.magna
 *   node tools/magna/magna.mjs unpack <file>      inspect a bundle
 *
 * Or through the repo's scripts: `npm run app:new`, `app:check`, `app:pack`.
 *
 * Zero dependencies, by design. Someone who has cloned this repo can build an
 * app with the Node they already have — no install step, no lockfile, nothing
 * to keep in sync with the two runtimes this project already carries.
 *
 * The output format follows harness/scripts/check-deploy.sh: a line per check,
 * and every failure says what it MEANS rather than only that it happened. A red
 * line that does not name the cause sends someone to the logs to find out
 * something the check already knew.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, cpSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { readBundle, writeBundle, writeZip } from "./archive.mjs";
import { loadReserved, validate } from "./validate.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");

const C = process.stdout.isTTY
  ? { g: "\x1b[32m", r: "\x1b[31m", y: "\x1b[33m", d: "\x1b[2m", x: "\x1b[0m" }
  : { g: "", r: "", y: "", d: "", x: "" };

const rule = () => console.log("  " + "─".repeat(62));
const ok = (s) => console.log(`  ${C.g}✓${C.x} ${s}`);
const bad = (s, hint) => { console.log(`  ${C.r}✗${C.x} ${s}`); if (hint) console.log(`     ${C.d}→ ${hint}${C.x}`); };
const warn = (s, hint) => { console.log(`  ${C.y}⚠${C.x} ${s}`); if (hint) console.log(`     ${C.d}→ ${hint}${C.x}`); };

function report(dir) {
  const target = resolve(dir);
  console.log();
  console.log(`  ${target}`);
  rule();

  const { findings, pkg, files, report: probe } = validate(target);

  const fails = findings.filter((f) => f.level === "fail");
  const warns = findings.filter((f) => f.level === "warn");

  // The things that went right are worth printing too — a checker that only
  // ever speaks when it is unhappy tells you nothing about what it looked at.
  if (pkg) {
    ok(`package.json · ${pkg.name} ${pkg.version || "0.0.0"}` +
       (pkg.magna?.appId ? `, app id "${pkg.magna.appId}"` : ""));
  }
  if (probe) {
    const m = probe.manifest;
    ok(`lib/index.js loads and registers one app`);
    ok(`tile "${m.tile}" and icon "${m.icon}" both exist in the Console`);
    const c = m.contributes || {};
    ok(`${(c.commands || []).length} command(s), ${(c.readOnly || []).length} read-only`);
  }
  if (files.length) {
    const bytes = files.reduce((n, f) => n + f.size, 0);
    ok(`${files.length} file(s), ${(bytes / 1024).toFixed(0)} KB`);
  }

  for (const f of warns) warn(f.message, f.hint);
  for (const f of fails) bad(f.message, f.hint);

  rule();
  console.log(`  ${fails.length ? C.r : C.g}${fails.length} failed${C.x}, ${warns.length} warning(s).` +
              (fails.length ? "  Nothing written." : ""));
  console.log();
  return { fails, warns, pkg, files, probe };
}

function collect(dir, files) {
  return files.map((f) => ({ name: f.name, data: readFileSync(f.abs) }));
}

function cmdCheck(dir) {
  const { fails } = report(dir);
  process.exit(fails.length ? 1 : 0);
}

function cmdPack(dir, opts) {
  const { fails, pkg, files } = report(dir);
  if (fails.length) process.exit(1);

  const appId = pkg.magna.appId;
  const version = pkg.version || "0.0.0";
  const outName = `${appId}-${version}.magna`;
  const outPath = resolve(opts.out || process.cwd(), outName);

  if (existsSync(outPath) && !opts.force) {
    bad(`${outName} already exists.`, "Pass --force to overwrite it.");
    process.exit(1);
  }

  const payload = writeZip(collect(dir, files));
  const magna = pkg.magna;
  const bundle = writeBundle({
    appId,
    package: pkg.name,
    version,
    title: magna.title || appId,
    publisher: magna.publisher || "",
    tagline: magna.tagline || "",
    category: magna.category || "Other",
    glyph: magna.glyph || "",
    permissions: {
      grant: magna.permissions?.grant || [],
      deny: magna.permissions?.deny || [],
    },
  }, payload);

  writeFileSync(outPath, bundle);
  console.log(`  ${C.g}${outName}${C.x}`);
  console.log(`  ${(bundle.length / 1024).toFixed(1)} KB · sha256 ${createHash("sha256").update(bundle).digest("hex").slice(0, 16)}…`);
  console.log();
  console.log(`  Upload it: Marketplace → Apps → drop it on "Add an app".`);
  console.log();
}

function cmdUnpack(file) {
  const buf = readFileSync(resolve(file));
  const { manifest, payload } = readBundle(buf);
  console.log();
  console.log(JSON.stringify(manifest, null, 2));
  console.log();
  console.log(`  payload: ${(payload.length / 1024).toFixed(1)} KB`);
  console.log();
}

function cmdNew(id, dir) {
  if (!/^[a-z][a-z0-9-]{1,63}$/.test(id || "")) {
    bad(`"${id}" is not a usable app id.`, "Lower-case letters, digits and hyphens; it becomes a URL segment.");
    process.exit(1);
  }
  const reserved = loadReserved();
  if (reserved.appIds.includes(id)) {
    bad(`"${id}" is one of the ${reserved.appIds.length} app ids the Console already defines.`,
        "An app claiming it would install, run, and never appear on the desktop. Pick another.");
    process.exit(1);
  }
  const target = resolve(dir || join(process.cwd(), `app-${id}`));
  if (existsSync(target)) { bad(`${target} already exists.`); process.exit(1); }

  cpSync(join(HERE, "template"), target, { recursive: true });

  // The template is a working app with a placeholder id. Substituting rather
  // than templating with a syntax means every file in template/ is itself
  // valid, runnable code that `magna check` passes — so the scaffold cannot
  // rot without the test suite noticing.
  const Title = id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  for (const rel of ["package.json", "lib/index.js", "client/app.js", "README.md"]) {
    const p = join(target, rel);
    if (!existsSync(p)) continue;
    writeFileSync(p, readFileSync(p, "utf8").replaceAll("__APP_ID__", id).replaceAll("__APP_TITLE__", Title));
  }

  console.log();
  ok(`Created ${target}`);
  console.log();
  console.log(`  ${C.d}Next:${C.x}`);
  console.log(`    node tools/magna/magna.mjs check ${target}`);
  console.log(`    node tools/magna/magna.mjs pack  ${target}`);
  console.log();
  console.log(`  ${C.d}To develop it live, symlink or copy it into plugins/ and press`);
  console.log(`  Install in the Marketplace — no restart needed.${C.x}`);
  console.log();
}

// ── argv ─────────────────────────────────────────────────────────────────────
const [, , cmd, ...rest] = process.argv;
const args = rest.filter((a) => !a.startsWith("--"));
const opts = {
  force: rest.includes("--force"),
  out: (rest.find((a) => a.startsWith("--out=")) || "").slice(6) || null,
};

const usage = () => {
  console.log(`
  magna — build an app for MagnaVERSE

    new <id> [dir]     scaffold a working app
    check <dir>        run every rule, write nothing
    pack <dir>         check, then write <id>-<version>.magna
    unpack <file>      print a bundle's manifest
`);
};

try {
  if (cmd === "new") cmdNew(args[0], args[1]);
  else if (cmd === "check") cmdCheck(args[0] || ".");
  else if (cmd === "pack") cmdPack(args[0] || ".", opts);
  else if (cmd === "unpack") cmdUnpack(args[0]);
  else { usage(); process.exit(cmd ? 1 : 0); }
} catch (e) {
  console.error(`  ${C.r}✗${C.x} ${e.message}`);
  process.exit(1);
}
