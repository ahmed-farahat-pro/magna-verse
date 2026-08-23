/**
 * Give every plugin its shared harness modules, in a clean container.
 *
 * The problem this solves, from the deploy log:
 *   "link-harness: no module farm at /root/.dsh/profiles/node_modules/@deepseek-ai"
 *
 * On a developer's machine pnpm installs @deepseek-ai/dsh-base and dsh-web-app
 * into the profile, which drags cordis, dsh-tools and zod into a "module farm"
 * that link-harness.sh then symlinks into each plugin. In the container the
 * profile holds only `link:` references — nothing installs that farm — so
 * link-harness has nothing to copy, no plugin can resolve `@deepseek-ai/cordis`
 * or `zod`, and every one of them mounts to an empty window.
 *
 * The fix does not need the farm. Node resolves a bare import by walking
 * node_modules upward from the importing file, and every plugin and @magna/os
 * lives under /srv — so ONE /srv/node_modules with these three modules is on
 * the resolution path of all of them.
 *
 * They are symlinked to dsh's OWN copies, not freshly installed, and that is
 * the load-bearing detail: a second copy of cordis is a second Service base
 * class, and a service registered against one is invisible to the other. The
 * plugins must share the exact cordis dsh itself is running.
 */
import { execSync } from "node:child_process";
import { dirname, join } from "node:path";
import { mkdirSync, rmSync, symlinkSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";

const DEST = process.argv[2] || "/srv/node_modules";
const MODULES = ["@deepseek-ai/cordis", "@deepseek-ai/dsh-tools", "zod"];

// The dsh binary: MAGNA_DSH_BIN if set (local dev), else on PATH (the container).
let dshBinRaw = process.env.MAGNA_DSH_BIN;
if (!dshBinRaw) dshBinRaw = execSync("command -v dsh", { shell: "/bin/bash" }).toString().trim();
const dshBin = realpathSync(dshBinRaw);
const dshDir = dirname(dirname(dshBin));           // .../dsh/lib/bin.js -> .../dsh
const requireFromDsh = createRequire(join(dshDir, "package.json"));

mkdirSync(join(DEST, "@deepseek-ai"), { recursive: true });

let linked = 0;
for (const m of MODULES) {
  try {
    const src = dirname(requireFromDsh.resolve(m + "/package.json"));
    const dst = join(DEST, m);
    rmSync(dst, { recursive: true, force: true });
    symlinkSync(src, dst, "dir");
    console.log(`[link-modules] ${m} -> ${src}`);
    linked++;
  } catch (e) {
    console.log(`[link-modules] WARNING: could not resolve ${m}: ${e.message}`);
  }
}

if (linked === 0) {
  console.error("[link-modules] resolved nothing — plugins will not mount. Failing the build.");
  process.exit(1);
}
console.log(`[link-modules] ${linked}/${MODULES.length} modules linked into ${DEST}`);
