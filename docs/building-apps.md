# Building an app for MagnaVERSE

You write three files, run one command, and get a `.magna` someone can drop into
their desktop. This document is what to write, and — more usefully — the eight
or nine things that will go wrong if nobody tells you about them first.

```bash
npm run app:new my-app     # scaffold something that already works
npm run app:check ./app-my-app
npm run app:pack  ./app-my-app     # → my-app-0.1.0.magna
```

---

## 1 · What an app is

### 1.1 Three files, two halves

```
app-my-app/
  package.json      who this app is
  lib/index.js      the HOST half — Node, inside the harness
  client/app.js     the BROWSER half — served to the page as written
```

The two halves run in different processes and never import each other. They talk
through the command bus (§4), which is also how the agent talks to your app —
one path, not two.

Nothing bundles, transpiles or minifies any of this. The file the desktop runs
is the file you wrote. That is why there is no build step, and why `import` in
either half means a relative path or a `node:` builtin.

### 1.2 The layer rule

Your host half injects exactly one thing:

```js
export const inject = ["magnaOS"];
```

Everything reaches you through that: `os.sys` for files, shell and HTTP,
`os.data` for per-workspace documents, `os.invoke` to call another app,
`os.observe` to record what happened. The registry says why in one line — *an
app plugin that could reach `ctx.tools` or `ctx.webServer` directly would not be
an app, it would be a second OS.*

Nothing currently enforces this. Read §7 before deciding what that means.

### 1.3 Why a click and a tool call are the same call

A button in your browser half and `os_invoke` from the model both arrive at the
same function with the same arguments. There is no second code path for the
agent, which means an app cannot be half-built for one of them — and it means
"make it work for the model too" is not a project, it is already done.

---

## 2 · Hello, desktop

```bash
npm run app:new notepad
```

That writes a working app: a list, an input, one read command and one write
command. Read it — it is about 200 lines across the two halves and it is the
whole vocabulary.

To see it live, copy or symlink the directory into this repo's `plugins/` and
press **Install** in the Marketplace. No restart: the OS imports your host half
on the spot.

Then change three things: the `tagline` in `package.json`, the `invoke` switch
in `lib/index.js`, and `mount()` in `client/app.js`.

---

## 3 · The manifest, field by field

### 3.1 There are two manifests and nothing makes them agree

| | Read by | When |
|---|---|---|
| the `magna` block in `package.json` | the Marketplace catalogue | **before** your code has ever run |
| the object you pass to `os.registerApp()` | the desktop | **after** it runs |

They overlap — id, name, publisher, version, permissions — and they drift
freely, because no code compares them. `npm run app:check` does, which is most
of what it is for.

Some fields exist in only one of them. `tagline`, `category` and `glyph` live in
`package.json` and are **dropped** by `registerApp`; `icon`, `tile`, `window`
and `placement` live in `registerApp` and mean nothing in `package.json`.

### 3.2 Defaults that render nothing

Two of `registerApp`'s defaults name things that do not exist:

| field | default | reality |
|---|---|---|
| `icon` | `"i-app"` | **not in the Console's icon sprite.** Your app draws no icon at all. |
| `tile` | `"g-default"` | **not in the Console's stylesheet.** Your tile renders unstyled. |

Nothing logs a warning. Set both explicitly, from the lists in Appendix A.
`app:check` fails the build if you don't, because this is otherwise a
twenty-minute mystery.

### 3.3 Choosing an id

The Console hardcodes 25 app ids. If you claim one, your app installs, runs, and
**never appears** — the desktop keeps its own entry and discards yours without
saying so. The upload endpoint refuses these outright, and so does `app:new`.
The list is in Appendix A.

---

## 4 · The command bus

```
  your button                          the model
       │                                    │
  host.invoke(cmd, args)          os_invoke {appId, command, args}
       │                                    │
       └────► POST /desktop/__os/invoke ◄───┘
                        │
                  os.invoke()
                        │
              your invoke(command, args, caller)
```

```js
async function invoke(command, args, caller) {
  switch (command) {
    case "list": return { items };
    case "add":  return { ok: true, item: add(args.text) };
    default: throw new Error('my-app: unknown command "' + command + '"');
  }
}
```

**`caller`** is `{userId, email, workspaceId, jwt, guest}`, derived from the
session and never from the request body. It is the only honest way to be
workspace-aware. A caller that could name its own workspace is a caller that
could file a document into someone else's.

**Throw, don't return an error shape.** The message is what a person reads.

**`contributes.commands`** is what the model learns your app can do. A command
missing from it still works from your own UI and is invisible to the agent — so
the click works, the tool call does not, and the app is half-built.

**`contributes.readOnly`** names the commands that only read. Everything else is
journalled. Get this wrong on a polling read and the journal fills with the fact
that you poll: the Brain app once produced 492 of 500 entries that way, median
141 ms apart, and the model learned that the user refreshes a lot.

---

## 5 · The browser half

```js
export const manifest = { id: "my-app", name: "My App" };

export function mount(host, root, win) {
  // ...
  return function unmount() { /* clear anything you started */ };
}
```

- **Never assign `root.className`.** That element is the Console's `win-body`
  and its class is what positions it below the titlebar. Assigning wipes it and
  your app draws over the window chrome.
- **Scope every CSS rule** to `[data-mv-app="your-id"]`. The OS stamps that
  attribute on `root` for exactly this reason: plugin styles land in the same
  global sheet as the Console's, and a shared class name silently wins or loses
  by load order.
- **Give custom properties a literal fallback** — `var(--tx, #E6E8EC)`. An
  undefined custom property invalidates the whole declaration, and one wrong
  name once erased every border across nine plugins.
- **Return your unmount.** An interval that survives unmount is the most common
  defect in a browser half, and the only way to notice is to remove the app and
  watch the console.

Available on `host`: `invoke`, `invokeApp`, `confirm`, `observe`. Available on
`window`: `MVHost.open(appId)`, `MVDsh`, `MVConfirm`.

---

## 6 · What `os.sys` can and cannot do

`read` · `write` · `list` · `shell` · `spawn` · `http` · `terminals` · `agents` ·
`tokens` · `settings` · `skills` · `subagents`.

Two things to know:

**Writes are sandboxed.** With no policy the writable roots are dsh's start
directory, `/tmp` and `$TMPDIR`. Writing into a folder the user opened needs
`{ workspaceRoot }` on the call — and that widens the fence, it does not remove
it. You still validate the path yourself.

**A seam that is not composed is not a seam you have.** `os.sys.missing()` tells
you which are absent on this deployment. "Does not compose" is not "you have
none" — check rather than assume.

`os.data` gives you per-workspace documents and tasks with row-level security
already applied. Prefer it to writing files.

---

## 7 · The sandbox reality — read this one

**`permissions.grant` and `permissions.deny` are enforced nowhere.** They are
stored on the registry entry, rendered on the Marketplace card and in the
install confirm sheet, and consulted by no decision anywhere in the system.

**`inject` is written by you.** Declaring `inject: ["magnaOS", "tools",
"webServer"]` gets you those services. Nothing stops it.

**Your host half runs inside the harness process**, with `ctx.fs`, `ctx.shell`,
`ctx.subprocess` and `ctx.terminals` one injection away, and `node:*` fully
available.

So: a `.magna` is trusted code. There is no review gate in this version, and the
upload confirm sheet says so in those words rather than showing grants as
though they were a fence. Install what you trust; publish honestly.

What we ask of you now — declare what you use, keep `inject` to `magnaOS`, and
do not reach around `os.sys`. What will be enforced later is that same list.

`contributes.ingress: true` is the one thing that opens a door from outside:
`/desktop/hook/<your-id>/*` sits **outside** the session guard. Your app
authenticates it or nothing does.

---

## 8 · Developing locally

The loop:

1. Put your directory in `plugins/`.
2. Marketplace → **Install**. The host half mounts immediately.
3. Change code. Press Install again — the host half re-imports.

**The browser half is cached by the page.** After a re-install, hard-reload the
Console before believing the browser half changed. The module cache is keyed on
the URL and the page keeps its own ES-module registry; the host half is your new
code and the client half can be your old one. This is the single most common
"my fix did nothing" in this system.

Reading what happened:

```bash
npm run logs:harness              # [magna-os] <pkg> failed to mount: …
curl -s .../desktop/__os/apps     # is it actually registered?
curl -s .../desktop/__os/state    # the journal
```

---

## 9 · Packaging

```bash
npm run app:check ./app-my-app    # every rule, writes nothing
npm run app:pack  ./app-my-app    # → my-app-0.1.0.magna
```

`check` runs three passes. The third one **loads your host half** with a stub
`ctx` and reads back the manifest you actually registered — the same operation
the OS performs, so an import that will fail on install fails here instead, with
the real error rather than a laundered one.

**Bare imports are refused.** An uploaded app has no `node_modules` anywhere
above it, so `import { z } from "zod"` throws `ERR_MODULE_NOT_FOUND` inside the
mount and reaches the user as a generic "could not start it live". Use `node:`
builtins and relative paths. You do not need anything else: `ctx.magnaOS`
arrives by injection, not by import.

Also refused, each for its own reason: `node_modules/`, `package-lock.json` (a
lockfile in a linked package makes pnpm drop `link:` entries it cannot verify —
installing one would uninstall other people's apps), `.env`, symlinks, and
`dsh.bundle` in `package.json`.

### The container

```
MAGNA/1 <byte-length>\n
{ "format":1, "appId":…, "package":…, "permissions":{…}, "sha256":… }
<zip payload>
```

The header is plain text so the browser can show you what you are about to
install before the file leaves your machine. It is a convenience and never an
authority: the server re-derives every field from `package.json` inside the
payload and refuses on any disagreement.

---

## 10 · Uploading

Marketplace → **Apps** → drop the `.magna` on *Add an app*.

You will see a confirm sheet with the manifest, the declared grants, and a plain
statement that nothing reviewed it. Then one of four outcomes:

| | means |
|---|---|
| **Installed and running** | done. Open it. |
| **Updated and reloaded** | you replaced a running app. Close and reopen its window — an open window keeps the old browser half. |
| **Unpacked, but not running** | the bytes are on disk and the agent runtime refused or was down. The shelf lists it as available; press Install. |
| **Refused, with a reason** | `npm run app:check` would have caught it. |

---

## 11 · Proving it works before you upload

1. **`app:check` is clean.** Proves the package is well-formed, not that the app works.
2. **It mounts.** Install it, then `GET /desktop/__os/apps` and find your id. **If it is
   absent, `apply()` threw** and the reason is in `npm run logs:harness`. This is the
   check people skip and the one that catches every module-resolution failure.
3. **The window draws**, and the icon appears. If there is no icon, your id collides —
   `window.MVHost.open("your-id")` returning `false` proves it.
4. **Both callers reach one handler.** `POST /desktop/__os/invoke` by curl, then ask the
   model to run `os_invoke` with the same command. If the click works and the tool call
   does not, `contributes.commands` does not name it.
5. **The journal is right.** A write shows in `__os/state` with `actor: "human"` for a
   click and `"agent"` for a tool call; a read-only command shows **not at all**.
6. **It unmounts clean.** Remove it: window and icon go immediately, and the browser
   console stays quiet for thirty seconds. Then install it again — a re-install after a
   remove must work.

---

## 12 · Traps, in the order you will hit them

| Symptom | Cause |
|---|---|
| The app is not in the Marketplace | no `magna.appId` in `package.json` — the catalogue skips the package entirely |
| Installed, no icon, no window | your id is one of the Console's 25 |
| Icon area is blank | `icon` omitted; the default `i-app` is not in the sprite |
| Tile is grey and unstyled | `tile` omitted; the default `g-default` is not in the CSS |
| "could not start it live" | a bare import. Run `app:check` |
| Your CSS broke the Console | a rule not scoped to `[data-mv-app="…"]`, or `root.className` assigned |
| Your fix did nothing | the browser half is cached — hard-reload |
| The model never uses your app | the command is missing from `contributes.commands` |
| The journal is full of your app | a polling read missing from `contributes.readOnly` |
| Removing it left tools behind | you were mounted by the loader, not the OS. Install through the Marketplace |

---

## Appendix A · Reserved names

**App ids you cannot use** (25): `agents` `api` `approvals` `autos` `brain`
`browser` `chat` `code` `conn` `db` `docs` `files` `gantt` `ledger` `mail`
`market` `memory` `models` `settings` `sheets` `slides` `tasks` `terminal`
`trash` `workflow`

**Tile classes that exist** (32): `g-agents` `g-api` `g-auto` `g-brain`
`g-browser` `g-chat` `g-code` `g-conn` `g-db` `g-devices` `g-docs` `g-docs2`
`g-files` `g-flow` `g-gantt` `g-help` `g-mail` `g-market` `g-mcp` `g-monitor`
`g-notify` `g-ppt` `g-project` `g-set` `g-sheets` `g-skill` `g-slides` `g-task`
`g-terminal` `g-trash` `g-vault` `g-word`

**Icon symbols that exist** (64): `i-agent` `i-api` `i-approve` `i-bell`
`i-bolt` `i-brain` `i-chart` `i-chat` `i-check` `i-chev-d` `i-chev-l` `i-chev-r`
`i-clock` `i-code` `i-copy` `i-cube` `i-db` `i-doc` `i-download` `i-embed`
`i-ext` `i-eye` `i-file` `i-flow` `i-folder` `i-gear` `i-git` `i-globe`
`i-grid` `i-help` `i-ingest` `i-knowledge` `i-layers` `i-magna` `i-mail`
`i-market` `i-mcp` `i-model` `i-monitor` `i-moon` `i-phone` `i-play` `i-plug`
`i-plus` `i-power` `i-project` `i-rag` `i-reload` `i-search` `i-send` `i-shield`
`i-skill` `i-sliders` `i-slides` `i-spark` `i-sun` `i-task` `i-term` `i-user`
`i-vault` `i-vector` `i-warn` `i-x` `i-zip`

Regenerate after a Console change: `npm run app:reserved`.

---

## Appendix B · A complete manifest

**`package.json`** — read before your code has run:

```jsonc
{
  "name": "@acme/app-notepad",   // the PACKAGE name. Remove is keyed by this,
                                 // Install by the DIRECTORY. Both must work.
  "version": "0.2.0",            // the shelf reads THIS. registerApp reads its own.
  "type": "module",              // not optional — the OS does `await import()`.
  "main": "lib/index.js",        // hard-coded path. Not src/, not dist/.
  "files": ["lib", "client"],
  "magna": {
    "appId": "notepad",          // must equal registerApp's `id`
    "title": "Notepad",          // must equal registerApp's `name`
    "publisher": "Acme",
    "permissions": {
      "grant": ["notes:read"],   // a DECLARATION. Enforced nowhere. See §7.
      "deny":  ["net:egress"]
    },
    "category": "Work with the agent",
    "tagline": "One sentence, in the user's words.",
    "glyph": "✎"                 // shelf tile only — not the desktop icon
  }
}
```

**`lib/index.js`** — read once you are running:

```js
os.registerApp({
  id: "notepad",                 // REQUIRED. Throws if absent or duplicated.
  name: "Notepad",               // REQUIRED.
  publisher: "Acme",             // default "Magna" — which would claim we wrote it
  version: "0.2.0",              // default "0.0.0". Match package.json.
  pkg: "@acme/app-notepad",      // feeds pkgToApp — how Remove finds your fiber

  icon: "i-doc",                 // MUST be a real symbol. See §3.2.
  tile: "g-docs2",               // MUST be a real class. See §3.2.

  window:    { w: 900, h: 660, minW: 500, minH: 400, multi: true },
  placement: { dock: false, desktop: true, order: 30 },
  aliases:   ["note", "jot"],    // Spotlight. First writer wins per alias.

  permissions: { grant: ["notes:read"], deny: ["net:egress"] },

  contributes: {
    tools: [],                   // not available to a .magna in this version
    commands: ["list", "create", "update", "remove"],
    readOnly: ["list"],          // everything else is journalled
    ingress: false,              // true = a route OUTSIDE the session guard
    commandParams: {             // so callers get a form, not a JSON blob
      create: { title: { type: "string", label: "Title" } }
    }
  },

  clientRoot:  resolve(HERE, "..", "client"),  // absolute. __dirname is not ESM.
  clientEntry: "app.js",
}, invoke);
```
