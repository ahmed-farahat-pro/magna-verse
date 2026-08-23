# __APP_TITLE__

An app for MagnaVERSE. Three files, two halves:

| | |
|---|---|
| `package.json` | who this app is. The `magna` block is what the Marketplace reads *before* your code has ever run. |
| `lib/index.js` | the host half — Node, inside the harness. Registers the app and answers commands. |
| `client/app.js` | the browser half — served as written, no build step. |

## Change these three things

1. `magna.tagline` in `package.json` — one sentence, in the user's words.
2. The `invoke` switch in `lib/index.js` — your commands. Add each name to `contributes.commands`, and to `contributes.readOnly` if it only reads.
3. `mount()` in `client/app.js` — your interface.

## Run it

```bash
node tools/magna/magna.mjs check .
```

To see it live, copy or symlink this directory into the repo's `plugins/` and press **Install** in the Marketplace. No restart — the OS imports the host half on the spot.

After a re-install, hard-reload the Console before believing the browser half changed.

## Package it

```bash
node tools/magna/magna.mjs pack .
```

Then Marketplace → Apps → drop the `.magna` on **Add an app**.

Full guide: `docs/building-apps.md`.
