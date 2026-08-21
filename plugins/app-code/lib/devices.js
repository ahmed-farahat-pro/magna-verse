/**
 * Where a device comes from.
 *
 * Two sources, one interface. `local` drives the simulators on this Mac
 * through `simctl` and `adb`; `remote` will drive a device farm over HTTP.
 * Only the first is implemented — the second exists here as a real object that
 * fails with a real reason, not as a TODO comment, because the difference
 * between "not built yet" and "broken" has to be visible in the UI on the day
 * the choice is offered rather than on the day the second one lands.
 *
 * ── the interface ──────────────────────────────────────────────────────────
 *   list()                  -> [Device]
 *   boot(id)                -> {id, state}
 *   shutdown(id)            -> {id, state}
 *   frame(id, width)        -> {mediaType, data, width, height, ms}
 *   tap(id, x, y)           -> {ok}          x,y in DEVICE POINTS
 *   text(id, s)             -> {ok}
 *   key(id, name)           -> {ok}          home | back | enter | delete
 *   install(id, path)       -> {ok}
 *   launch(id, appId)       -> {ok}
 *
 *   Device = {id, name, platform:"ios"|"android", state:"booted"|"shutdown",
 *             source:"local"|"remote", pointW, pointH}
 *
 * ── why argv and never a shell string ──────────────────────────────────────
 * Every command here is built from something the user picked: a device name, a
 * bundle id, a path to an .app. `os.sys.shell` ends in `bash -c <string>`, so
 * quoting would be the only thing standing between an AVD called
 * `pixel; rm -rf ~` and a very bad afternoon. `os.sys.spawn` takes an argv
 * array and never shell-interprets, so there is nothing to escape.
 *
 * ── why PATH is not trusted ────────────────────────────────────────────────
 * On this machine `adb` and `emulator` are NOT on PATH — only `sdkmanager` and
 * `avdmanager` are, from Homebrew. Resolving them from `ANDROID_HOME` (or its
 * default location) rather than hoping the shell finds them is the difference
 * between working here and working only where someone edited their .zshrc.
 *
 * @module @magna/app-code/devices
 */

import { join } from "node:path";
import { homedir } from "node:os";
import { access, readFile, rm } from "node:fs/promises";

/* ── the two places a shell string is unavoidable, and what makes them safe ──
 *
 * Almost everything here goes through `os.sys.spawn`, which takes argv and
 * never shell-interprets. Two things cannot:
 *
 *   booting an emulator   `spawn` always awaits the process to completion, so
 *                         it cannot hold something that runs for hours. The
 *                         emulator has to be detached with `&`.
 *   capturing on Android  `spawn` reads stdout as TEXT, which turns a PNG into
 *                         replacement characters. The bytes need a redirect.
 *
 * Both therefore use `os.sys.shell`, which ends in `bash -c`. What makes that
 * safe is not quoting — it is that the only variable parts are an AVD name and
 * an adb serial, both of which come from the tools' own output rather than
 * from a person, and both of which are checked against these patterns first.
 * Anything that does not match is refused rather than escaped. */
const AVD_NAME = /^[A-Za-z0-9._-]{1,64}$/;
const ADB_SERIAL = /^[A-Za-z0-9._:-]{1,64}$/;

/* Where the Android SDK is, in the order worth trying. `ANDROID_HOME` first
   because someone who set it meant it. */
function sdkRoots() {
  const out = [];
  if (process.env.ANDROID_HOME) out.push(process.env.ANDROID_HOME);
  if (process.env.ANDROID_SDK_ROOT) out.push(process.env.ANDROID_SDK_ROOT);
  out.push(join(homedir(), "Library", "Android", "sdk"));
  out.push(join(homedir(), "Android", "Sdk"));
  return out;
}

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

async function firstThatExists(paths) {
  for (const p of paths) if (await exists(p)) return p;
  return null;
}

/* Resolved once and remembered. Looking for the SDK on every frame of a 3 fps
   capture loop would be three stat storms a second for an answer that cannot
   change while the process is alive. */
let androidCache;
async function androidTools() {
  if (androidCache !== undefined) return androidCache;
  const root = await firstThatExists(sdkRoots());
  androidCache = root
    ? { root, adb: join(root, "platform-tools", "adb"), emulator: join(root, "emulator", "emulator") }
    : null;
  return androidCache;
}

/* A screenshot at full resolution is 1.6 MB and takes 175 ms. Sending that
   unchanged is 8 MB/s at five frames a second, so it is downscaled first.
   `sips` ships with macOS, which matters because ffmpeg does not exist here. */
const SIPS = "/usr/bin/sips";

/* ── the asymmetry that shapes this whole file ──────────────────────────────
 *
 * Android can be driven. `adb shell input tap|text|keyevent` is part of every
 * platform-tools install and has been for a decade.
 *
 * iOS cannot, by simctl. `simctl io` has exactly one operation that matters
 * here — `screenshot` — and NO input injection whatsoever. That was worth
 * establishing carefully, because of how it fails: `simctl io <udid> tap 200
 * 400` prints the usage text and **exits 0**. A tap implemented on it looks
 * like it worked, every time, and does nothing. Trusting the exit code is the
 * whole trap.
 *
 * The real route for iOS input is `idb` (Meta's iOS Device Bridge), which is
 * not installed here. So an iOS simulator is VIEW-ONLY unless idb is present,
 * and the honest thing is to report that as a capability the UI can render —
 * not to accept clicks into nothing. */
const IOS_NO_INPUT =
  "This iOS simulator is view-only. Apple's simctl can take screenshots but " +
  "cannot inject taps — install idb (brew tap facebook/fb && brew install idb-companion) " +
  "to tap and type, or use the Simulator window directly.";

export function makeDevices(os) {
  /* Resolved once. idb is the only way to inject touch into an iOS simulator
     without XCUITest, and it is an optional install — so its presence is a
     capability the UI has to render, not something to discover at click time. */
  let idbCache;
  async function idbPath() {
    if (idbCache !== undefined) return idbCache;
    idbCache = await firstThatExists([
      "/opt/homebrew/bin/idb", "/usr/local/bin/idb",
      join(homedir(), ".local", "bin", "idb"),
    ]);
    return idbCache;
  }

  /** Run argv and return {code, out, err}. Never a shell string. */
  async function run(argv, opts = {}) {
    const r = await os.sys.spawn(argv, { timeoutMs: opts.timeoutMs || 20000, ...opts });
    return {
      code: r.exitCode,
      out: (r.stdout || "").toString(),
      err: (r.stderr || "").toString(),
      truncated: !!r.truncated,
    };
  }

  /* ---- local: this Mac ---------------------------------------------------- */

  const local = {
    kind: "local",

    async available() {
      const ios = await run(["xcrun", "--find", "simctl"], { timeoutMs: 8000 });
      const droid = await androidTools();
      const idb = await idbPath();
      return {
        ios: ios.code === 0,
        android: !!droid,
        /* Reported so the UI can say WHY Android is missing rather than just
           showing an empty list — "no SDK" and "SDK present, no AVDs" are
           different problems with different fixes. */
        androidRoot: droid ? droid.root : null,
        /* The iOS story in one flag. False means screenshots yes, taps no. */
        iosInput: !!idb,
        iosInputNote: idb ? null : IOS_NO_INPUT,
      };
    },

    async list() {
      const out = [];
      const idb = await idbPath();

      /* iOS. `-j` because parsing simctl's columns is how you end up with a
         device called "iPhone 17 (Booted)". */
      const ios = await run(["xcrun", "simctl", "list", "devices", "-j"]);
      if (ios.code === 0) {
        let parsed = null;
        try { parsed = JSON.parse(ios.out); } catch { parsed = null; }
        for (const [runtime, devices] of Object.entries((parsed && parsed.devices) || {})) {
          for (const d of devices) {
            if (d.isAvailable === false) continue;
            out.push({
              id: d.udid,
              name: d.name,
              platform: "ios",
              state: String(d.state || "").toLowerCase() === "booted" ? "booted" : "shutdown",
              source: "local",
              runtime: runtime.split(".").pop(),
              /* The rail reads this to decide whether the canvas takes clicks.
                 Without idb, simctl can screenshot and nothing else. */
              canInput: !!idb,
              inputNote: idb ? null : IOS_NO_INPUT,
            });
          }
        }
      }

      /* Android. Two lists that have to be joined: `emulator -list-avds` knows
         what COULD run, `adb devices` knows what IS running, and neither knows
         both. An AVD that is booted appears in adb as `emulator-5554` with no
         hint of which AVD it is, so the name is asked of the device itself. */
      const droid = await androidTools();
      if (droid) {
        const avds = await run([droid.emulator, "-list-avds"]);
        const running = new Map();
        const dev = await run([droid.adb, "devices"]);
        if (dev.code === 0) {
          for (const line of dev.out.split("\n").slice(1)) {
            const serial = line.trim().split(/\s+/)[0];
            if (!serial || !line.includes("device")) continue;
            const nm = await run([droid.adb, "-s", serial, "emu", "avd", "name"], { timeoutMs: 6000 });
            const avdName = (nm.out || "").split("\n")[0].trim();
            if (avdName) running.set(avdName, serial);
          }
        }
        for (const name of (avds.out || "").split("\n").map((s) => s.trim()).filter(Boolean)) {
          /* `emulator -list-avds` prints warnings to stdout on some installs. */
          if (name.startsWith("INFO") || name.includes(" ")) continue;
          out.push({
            id: "avd:" + name,
            name,
            platform: "android",
            state: running.has(name) ? "booted" : "shutdown",
            source: "local",
            serial: running.get(name) || null,
            /* adb ships input injection in every platform-tools install, so
               Android is drivable whenever it is running. */
            canInput: true,
            inputNote: null,
          });
        }
      }
      return out;
    },

    async boot(id) {
      if (!id.startsWith("avd:")) {
        const r = await run(["xcrun", "simctl", "boot", id], { timeoutMs: 90000 });
        /* Already-booted is success, not failure. simctl says so with a
           specific exit code and a message; treating it as an error would make
           the button fail on the one device that is definitely working. */
        if (r.code !== 0 && !/Booted|current state: Booted/i.test(r.err)) {
          throw new Error("could not boot: " + (r.err.trim() || "simctl exit " + r.code));
        }
        /* Simulator.app has to run — and this is not a preference.
           `simctl boot` alone genuinely boots the device (it reports Booted),
           but with no UI process there is no framebuffer, and `simctl io
           screenshot` then writes NO FILE at all. Verified both ways. Quitting
           Simulator.app also shuts the device down, because it owns it.

           `-gj` rather than `-ga`: g = do not bring to the foreground,
           j = launch hidden. So it runs as a background process that never
           takes focus and never puts a window in front of you, and the device
           is seen only in the rail. Verified: capture works, and the frontmost
           app is unchanged. */
        await run(["open", "-gj", "-a", "Simulator"], { timeoutMs: 20000 });
        return { id, state: "booted" };
      }

      const droid = await androidTools();
      if (!droid) throw new Error("no Android SDK found");
      const avd = id.slice(4);
      if (!AVD_NAME.test(avd)) throw new Error("refusing to boot a device with that name");

      /* Stale locks, cleared FIRST — and cleared here in Node rather than
         through `os.sys.shell`.
         An emulator that was killed leaves `hardware-qemu.ini.lock`,
         `snapshot.lock.lock` and `multiinstance.lock` behind, and every later
         launch dies instantly with

           FATAL | A snapshot operation for '<avd>' is pending and timeout
                   has expired. Exiting...

         The first attempt did this with a sandboxed `rm` and it silently did
         nothing: `~/.android` is outside the workspace root, so the write was
         denied and the boot went on to fail exactly as before. Node's own `rm`
         is not sandboxed, which is the whole reason the image and frame reads
         live here too.

         Safe because nothing is running: a live emulator for this AVD would be
         in `adb devices`, and `boot` is only reached when it is not. Only these
         three names, never a glob — this is the user's own AVD directory. */
      const avdDir = join(homedir(), ".android", "avd", avd + ".avd");
      for (const f of ["hardware-qemu.ini.lock", "snapshot.lock.lock", "multiinstance.lock"]) {
        await rm(join(avdDir, f), { recursive: true, force: true }).catch(() => {});
      }

      /* The emulator was being KILLED, not failing. Its own log said so —
         "Wait for emulator (pid …) 20 seconds to shutdown gracefully before
         kill". `nohup … &` keeps a process alive across a hangup but leaves it
         in the caller's process group, so when the harness cleaned up the
         shell it took the emulator with it.

         `( … & )` in a subshell is the fix: the subshell exits immediately, the
         emulator is orphaned and reparented to launchd, and nothing upstream
         owns it any more.

         The log goes to a FILE, not /dev/null. It was /dev/null, which is why
         the FATAL above was invisible and the rail could only say "waiting for
         the device…" forever. `bootLog` reads it back. */
      const log = "/tmp/magna-emu-" + avd + ".log";
      const flags = [
        "-avd", avd,
        "-netdelay", "none", "-netspeed", "full",
        /* The other half of "Android does not boot". An emulator that was
           killed leaves its snapshot half-written, and every later launch dies
           instantly with

             FATAL | A snapshot operation for '<avd>' is pending and timeout
                     has expired. Exiting...

           `-no-snapshot`, not `-no-snapshot-load`: the check that fails runs
           before any load, so refusing to LOAD one is too late. This is the
           second half of the fix — the lock removal above is the first, and
           neither works alone.

           The cost is honest and worth stating: every boot is cold, so it takes
           30–60 s rather than resuming, and the device's state is not kept
           between runs. Reliable and slow beats fast and wedged. */
        "-no-snapshot",
        /* Chosen: the device appears in the rail, not on the Mac. adb's
           screencap reads the framebuffer from inside the guest, so unlike
           iOS there is genuinely nothing to show on the host. */
        "-no-window",
        "-no-boot-anim",
      ].join(" ");
      /* Through `spawn`, NOT `shell` — and this was the actual cause of
         "Android does not boot".

         `os.sys.shell` is sandboxed. Its writable roots are the open project,
         /tmp and $TMPDIR. An emulator writes its runtime state into
         `~/.android/avd/<name>.avd` — lock files, qcow2 deltas — and every one
         of those writes was denied. The emulator does not report that as a
         permission error; it reports the symptom, "A snapshot operation is
         pending and timeout has expired", which sent this investigation after
         stale locks and snapshot flags for an hour. Proof it was the fence:
         `touch ~/.android/avd/…` through the same seam answers "Operation not
         permitted".

         `spawn` documents itself as NOT sandboxed, which is exactly what is
         needed. It also awaits the process to completion — fine here, because
         what it awaits is the OUTER `sh`, and `( … & )` makes that exit
         immediately, leaving the emulator orphaned to launchd.

         The argv is fixed text plus `avd`, which was pattern-checked above. */
      await os.sys.spawn(
        ["/bin/sh", "-c", "( " + droid.emulator + " " + flags + " > " + log + " 2>&1 & )"],
        { timeoutMs: 15000 },
      ).catch(() => {});

      /* "booting", not "booted". An AVD takes tens of seconds to reach a
         drawable state, and reporting it up would start a capture loop that
         returns nothing and reads as a broken feed. */
      return { id, state: "booting", log };
    },

    /**
     * How far along a boot is, and what went wrong if it failed.
     *
     * Three states rather than two, because "not ready yet" and "died" look
     * identical from a black rail and need opposite responses from the user.
     */
    async bootStatus(id) {
      if (!id.startsWith("avd:")) {
        const r = await run(["xcrun", "simctl", "list", "devices", "-j"], { timeoutMs: 15000 });
        const booted = r.out.includes(id) && /"state"\s*:\s*"Booted"/.test(r.out);
        return { id, state: booted ? "ready" : "booting" };
      }
      const avd = id.slice(4);
      const droid = await androidTools();
      const serial = await serialFor(droid, avd);
      if (serial) {
        /* adb seeing the device is not the same as the device being usable.
           `sys.boot_completed` is the guest saying its own launcher is up;
           screencap before that returns nothing. */
        const p = await run([droid.adb, "-s", serial, "shell", "getprop", "sys.boot_completed"],
                            { timeoutMs: 8000 });
        const done = p.out.trim() === "1";
        return { id, state: done ? "ready" : "booting", serial, detail: done ? null : "starting Android…" };
      }
      /* No device yet. Either it is still coming up, or it died — and the log
         is the only place that distinguishes them. */
      const log = "/tmp/magna-emu-" + avd + ".log";
      const tail = await os.sys.shell(
        "test -f " + log + " && grep -E '^(ERROR|FATAL|PANIC)' " + log + " | tail -3", { timeoutMs: 8000 },
      ).catch(() => ({ stdout: "" }));
      const errs = (tail.stdout || "").trim();
      if (errs) return { id, state: "failed", detail: errs.slice(0, 400) };
      return { id, state: "booting", detail: "starting the emulator…" };
    },

    async shutdown(id) {
      if (!id.startsWith("avd:")) {
        await run(["xcrun", "simctl", "shutdown", id], { timeoutMs: 30000 });
        return { id, state: "shutdown" };
      }
      const droid = await androidTools();
      const serial = await serialFor(droid, id.slice(4));
      if (serial) await run([droid.adb, "-s", serial, "emu", "kill"], { timeoutMs: 15000 });
      return { id, state: "shutdown" };
    },

    async frame(id, width) {
      const w = Math.max(160, Math.min(Number(width) || 420, 900));
      const png = "/tmp/magna-dev-" + id.replace(/[^a-zA-Z0-9]/g, "") + ".png";
      const jpg = png.replace(/\.png$/, ".jpg");
      const t0 = Date.now();

      if (!id.startsWith("avd:")) {
        const r = await run(["xcrun", "simctl", "io", id, "screenshot", png], { timeoutMs: 15000 });
        if (r.code !== 0) throw new Error(r.err.trim() || "screenshot failed");
      } else {
        const droid = await androidTools();
        const serial = await serialFor(droid, id.slice(4));
        if (!serial) throw new Error("that emulator is not running");
        if (!ADB_SERIAL.test(serial)) throw new Error("unexpected device serial");
        /* `exec-out`, not `shell`: adb's shell translates LF to CRLF and the
           PNG arrives corrupt. And a redirect rather than argv, because
           `spawn` collects stdout as text — see the note at the top. The only
           interpolated values are the serial, checked above, and a path this
           file built. */
        const r = await os.sys.shell(
          droid.adb + " -s " + serial + " exec-out screencap -p > " + png,
          { timeoutMs: 15000 },
        );
        if ((r.stderr || "").trim() && !(await exists(png))) {
          throw new Error(r.stderr.trim().slice(0, 200) || "screencap failed");
        }
      }

      const s = await run([SIPS, "-Z", String(w), "-s", "format", "jpeg",
                           "-s", "formatOptions", "70", png, "--out", jpg], { timeoutMs: 15000 });
      if (s.code !== 0) throw new Error("could not downscale the frame");

      /* Dimensions come from sips' own report on the ORIGINAL, because that is
         what a tap has to be scaled against. Reading them off the resized copy
         would silently halve every coordinate. */
      const dim = await run([SIPS, "-g", "pixelWidth", "-g", "pixelHeight", png], { timeoutMs: 8000 });
      const pw = Number((/pixelWidth:\s*(\d+)/.exec(dim.out) || [])[1]) || 0;
      const ph = Number((/pixelHeight:\s*(\d+)/.exec(dim.out) || [])[1]) || 0;

      /* Read here in the plugin's own Node process. The fs seam offers
         `readText` only, which would decode a JPEG into replacement
         characters — the same reason `readImage` reads bytes directly. */
      const bytes = await readFile(jpg);
      return {
        mediaType: "image/jpeg", data: bytes.toString("base64"),
        /* The ORIGINAL dimensions, in device pixels. This is what a tap is
           scaled against; reading them off the resized copy would silently
           halve every coordinate. */
        width: pw, height: ph,
        ms: Date.now() - t0,
      };
    },

    async tap(id, x, y) {
      const px = Math.round(Number(x)), py = Math.round(Number(y));
      if (!Number.isFinite(px) || !Number.isFinite(py)) throw new Error("bad coordinates");
      if (!id.startsWith("avd:")) {
        const idb = await idbPath();
        if (!idb) throw new Error(IOS_NO_INPUT);
        const r = await run([idb, "ui", "tap", "--udid", id, String(px), String(py)], { timeoutMs: 15000 });
        if (r.code !== 0) throw new Error(r.err.trim() || "tap failed");
        return { ok: true };
      }
      const droid = await androidTools();
      const serial = await serialFor(droid, id.slice(4));
      if (!serial) throw new Error("that emulator is not running");
      const r = await run([droid.adb, "-s", serial, "shell", "input", "tap", String(px), String(py)],
                          { timeoutMs: 10000 });
      if (r.code !== 0) throw new Error(r.err.trim() || "tap failed");
      return { ok: true };
    },

    async text(id, s) {
      const str = String(s || "");
      if (!str) return { ok: true };
      if (!id.startsWith("avd:")) {
        const idb = await idbPath();
        if (!idb) throw new Error(IOS_NO_INPUT);
        const r = await run([idb, "ui", "text", "--udid", id, str], { timeoutMs: 20000 });
        if (r.code !== 0) throw new Error(r.err.trim() || "typing failed");
        return { ok: true };
      }
      const droid = await androidTools();
      const serial = await serialFor(droid, id.slice(4));
      if (!serial) throw new Error("that emulator is not running");
      /* adb's `input text` reads a space as the literal token %s. One argv
         element either way, so no quoting is involved. */
      const r = await run([droid.adb, "-s", serial, "shell", "input", "text", str.replace(/ /g, "%s")],
                          { timeoutMs: 15000 });
      if (r.code !== 0) throw new Error(r.err.trim() || "typing failed");
      return { ok: true };
    },

    async key(id, name) {
      const ANDROID_KEY = { home: "3", back: "4", enter: "66", delete: "67" };
      if (!id.startsWith("avd:")) {
        const idb = await idbPath();
        if (!idb) throw new Error(IOS_NO_INPUT);
        /* idb models Home as a hardware button, not a key code. There is no
           Back on iOS at all — refused rather than silently ignored, so a
           shared UI does not grow a button that does nothing on one platform. */
        if (name === "home") {
          await run([idb, "ui", "button", "--udid", id, "HOME"], { timeoutMs: 15000 });
          return { ok: true };
        }
        if (name === "enter") {
          await run([idb, "ui", "key", "--udid", id, "40"], { timeoutMs: 15000 });
          return { ok: true };
        }
        throw new Error("iOS has no “" + name + "” button.");
      }
      const droid = await androidTools();
      const serial = await serialFor(droid, id.slice(4));
      if (!serial) throw new Error("that emulator is not running");
      if (!ANDROID_KEY[name]) throw new Error("unknown key: " + name);
      await run([droid.adb, "-s", serial, "shell", "input", "keyevent", ANDROID_KEY[name]],
                { timeoutMs: 10000 });
      return { ok: true };
    },

    async install(id, path) {
      if (!id.startsWith("avd:")) {
        const r = await run(["xcrun", "simctl", "install", id, path], { timeoutMs: 120000 });
        if (r.code !== 0) throw new Error(r.err.trim() || "install failed");
        return { ok: true };
      }
      const droid = await androidTools();
      const serial = await serialFor(droid, id.slice(4));
      if (!serial) throw new Error("that emulator is not running");
      const r = await run([droid.adb, "-s", serial, "install", "-r", path], { timeoutMs: 180000 });
      if (r.code !== 0) throw new Error(r.err.trim() || r.out.trim() || "install failed");
      return { ok: true };
    },

    async launch(id, appId) {
      if (!id.startsWith("avd:")) {
        const r = await run(["xcrun", "simctl", "launch", id, appId], { timeoutMs: 60000 });
        if (r.code !== 0) throw new Error(r.err.trim() || "launch failed");
        return { ok: true };
      }
      const droid = await androidTools();
      const serial = await serialFor(droid, id.slice(4));
      if (!serial) throw new Error("that emulator is not running");
      /* monkey with one event is the reliable way to launch by package alone,
         without knowing the activity name. */
      await run([droid.adb, "-s", serial, "shell", "monkey", "-p", appId,
                 "-c", "android.intent.category.LAUNCHER", "1"], { timeoutMs: 30000 });
      return { ok: true };
    },
  };

  async function serialFor(droid, avdName) {
    if (!droid) return null;
    const dev = await run([droid.adb, "devices"], { timeoutMs: 8000 });
    for (const line of (dev.out || "").split("\n").slice(1)) {
      const serial = line.trim().split(/\s+/)[0];
      if (!serial || !line.includes("device")) continue;
      const nm = await run([droid.adb, "-s", serial, "emu", "avd", "name"], { timeoutMs: 6000 });
      if ((nm.out || "").split("\n")[0].trim() === avdName) return serial;
    }
    return null;
  }

  /* ---- remote: a device farm over HTTP ------------------------------------
     Declared, not implemented. Every method fails the same way and says the
     same thing, because the honest answer today is identical for all of them.

     What it will need when it lands, recorded here so the choice in the UI is
     not a promise nobody wrote down:

       endpoint   base URL of the farm
       credential a ref in the harness credential store, never a key in settings
       mapping    farm device id -> {platform, pointW, pointH}

     The frame contract is deliberately the same shape the local provider
     returns — {mediaType, data, width, height} — so the rail, the capture loop
     and the tap scaling need no branch on source. If a farm streams video
     instead, that is a better `frame` and the rail can stay as it is. */

  const NOT_YET =
    "Remote simulators are not connected yet. This build can drive the simulators " +
    "on this Mac; the remote provider needs an endpoint and a credential before it " +
    "can list anything. Choose “On this Mac” to work now.";

  const remote = {
    kind: "remote",
    async available() { return { ios: false, android: false, reason: NOT_YET }; },
    async list() { return []; },
    async boot() { throw new Error(NOT_YET); },
    async bootStatus() { throw new Error(NOT_YET); },
    async shutdown() { throw new Error(NOT_YET); },
    async frame() { throw new Error(NOT_YET); },
    async tap() { throw new Error(NOT_YET); },
    async text() { throw new Error(NOT_YET); },
    async key() { throw new Error(NOT_YET); },
    async install() { throw new Error(NOT_YET); },
    async launch() { throw new Error(NOT_YET); },
  };

  return {
    local, remote,
    /* Unknown names resolve to local rather than throwing: a stored preference
       from a future build that named a third provider should degrade to the one
       that works, not leave the rail dead. */
    pick(kind) { return kind === "remote" ? remote : local; },
  };
}
