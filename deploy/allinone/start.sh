#!/usr/bin/env bash
#
# Start dsh, wait for it to actually answer, then start the front door.
#
# The order matters and so does the waiting. The backend proxies /api/* to dsh;
# if it comes up first, the desktop's very first request arrives while nothing
# is listening and the Console shows a dead agent that only a reload fixes. A
# person meeting that on their first visit concludes the deployment is broken,
# and they are not entirely wrong.
#
set -uo pipefail

PORT="${PORT:-8080}"
DSH_PORT="${DSH_PORT:-3081}"

say() { printf '[start] %s\n' "$1"; }

# ── shut both down together ─────────────────────────────────────────────────
# Without this, stopping the container kills whichever process the platform
# signalled and leaves the other running until the grace period expires — on
# every single deploy.
dsh_pid=""
api_pid=""
shutdown() {
  say "stopping"
  [ -n "$api_pid" ] && kill -TERM "$api_pid" 2>/dev/null
  [ -n "$dsh_pid" ] && kill -TERM "$dsh_pid" 2>/dev/null
  wait
  exit 0
}
trap shutdown TERM INT

# ── the front door, FIRST ───────────────────────────────────────────────────
# Order matters, and I had it backwards.
#
# The first version started dsh and waited up to 60s for it to answer before
# starting the backend — reasoning that a Console whose very first request
# finds no agent looks broken. But the platform health-checks /healthz every
# ~11 seconds from the moment the container starts, and /healthz is served by
# the backend. Waiting meant failing the first five or six probes on every
# deploy, and a health check that fails long enough is a deploy that never goes
# live. A cosmetic flicker was traded for the whole thing not starting.
#
# So the backend comes up immediately and dsh starts alongside it. The Console
# already reconnects its socket with backoff, which is precisely the case this
# creates and precisely what that code is for.
UVICORN="/opt/venv/bin/uvicorn"
[ -x "$UVICORN" ] || UVICORN="$(command -v uvicorn || true)"
if [ -z "$UVICORN" ]; then
  say "uvicorn is not installed — check that requirements.txt lists it"
  exit 1
fi

say "starting the backend on :${PORT} ($UVICORN)"
cd /srv/backend
"$UVICORN" app.main:app --host 0.0.0.0 --port "$PORT" --no-access-log &
api_pid=$!
cd /srv

# ── dsh, alongside ──────────────────────────────────────────────────────────
# Tell the harness-side data client where the backend actually is.
#
# The apps' host halves (Slides, Docs, Sheets, Tasks…) read and write through
# os.data, which fetches the FastAPI backend over loopback. Its default is
# :3080 — the LOCAL dev port — but here the backend binds $PORT (8080, or
# whatever the platform assigned). Without this every data app fails with "the
# backend is not reachable (fetch failed)", because it is knocking on a port
# nothing answers. Derived from $PORT rather than hardcoded so it stays correct
# if the platform overrides the port.
export MAGNA_API_URL="http://127.0.0.1:${PORT}"
say "harness data client → ${MAGNA_API_URL}"

# ── keep user data across redeploys, when a volume is mounted ────────────────
# dsh keeps API keys (.credentials.yaml), the settings document (settings.yaml,
# where "Add a model" writes a provider), agent sessions, per-app storages and
# attachments under $DSH_HOME. This container is REBUILT on every deploy, so all
# of that is erased — which is why an API key added through the UI vanishes on
# the next deploy.
#
# The fix is to move ONLY that user data onto a persistent disk. The profile
# (which plugins are installed) is baked into the image and must track it, so it
# is deliberately left behind — persisting it would pin an old plugin set over a
# new build.
#
# Add a Railway volume mounted at $MAGNA_DATA (default /data) and these paths
# live on it, seeded from whatever the image shipped. No volume mounted → this
# whole block is a no-op and behaviour is exactly as before.
DSH_HOME="${DSH_HOME:-/root/.dsh}"
DATA_DIR="${MAGNA_DATA:-/data}"
if [ -d "$DATA_DIR" ] && [ -w "$DATA_DIR" ]; then
  mkdir -p "$DSH_HOME" "$DATA_DIR/dsh"
  for item in .credentials.yaml settings.yaml sessions storages attachments magna; do
    src="$DSH_HOME/$item"; dst="$DATA_DIR/dsh/$item"
    # First boot with a volume: move whatever the image shipped onto it once.
    if [ ! -e "$dst" ] && [ -e "$src" ] && [ ! -L "$src" ]; then mv "$src" "$dst"; fi
    # Directories must exist to be a symlink target; files dsh creates on write.
    case "$item" in sessions|storages|attachments|magna) mkdir -p "$dst" ;; esac
    rm -rf "$src" 2>/dev/null || true
    ln -sfn "$dst" "$src"
  done
  say "persisting credentials, settings, sessions and storages on $DATA_DIR/dsh"
else
  say "no persistent volume at $DATA_DIR — credentials and settings reset each deploy"
  say "  (add a Railway volume mounted at $DATA_DIR to keep them)"
fi

say "starting dsh on :${DSH_PORT}"
dsh web --port "$DSH_PORT" &
dsh_pid=$!

# Report when it becomes ready, in the background so nothing waits on it.
(
  for i in $(seq 1 120); do
    if curl -sf -o /dev/null "http://127.0.0.1:${DSH_PORT}/desktop/" 2>/dev/null; then
      say "dsh is answering after ${i}s — the agent is live"
      exit 0
    fi
    kill -0 "$dsh_pid" 2>/dev/null || { say "dsh exited during startup; its error is above"; exit 1; }
    sleep 1
  done
  say "dsh has not answered after 120s; the desktop is serving without an agent"
) &

# The front door is what keeps the container alive; dsh is allowed to die.
#
# This was the other way round, and it was the wrong trade. Taking the whole
# container down when dsh exits turns a working sign-in page into a 502 with
# nothing behind it — no /healthz, no Console, no way to see WHY, and a restart
# loop that hides the original error in a wall of repeats. A desktop with a
# dead agent is diagnosable; a 502 is not.
#
# So: if dsh goes, say so loudly and keep serving. The Console already degrades
# to "service down" for the agent, which is the honest signal, and every other
# route still works.
#
# Polled rather than `wait -n`, which needs bash 4.3 — on an older shell that
# returns an error immediately and the container exits a second after starting.
while kill -0 "$api_pid" 2>/dev/null; do
  if [ -n "$dsh_pid" ] && ! kill -0 "$dsh_pid" 2>/dev/null; then
    say "WARNING: dsh has exited. Auth and documents still work; chat, tools"
    say "         and terminals will not until it is restarted."
    dsh_pid=""
  fi
  sleep 5
done

say "the backend exited"
shutdown
