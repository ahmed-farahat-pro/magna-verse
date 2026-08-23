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

# ── dsh ─────────────────────────────────────────────────────────────────────
say "starting dsh on :${DSH_PORT}"
dsh web --port "$DSH_PORT" &
dsh_pid=$!

# Wait for it to ANSWER, not merely to have been started. dsh composes 22
# plugins before it listens, which takes seconds — and "the process exists" is
# not the same claim as "the port is serving".
for i in $(seq 1 60); do
  if curl -sf -o /dev/null "http://127.0.0.1:${DSH_PORT}/desktop/" 2>/dev/null; then
    say "dsh is answering after ${i}s"
    break
  fi
  # If dsh died, say so now rather than timing out in silence 60 seconds later.
  if ! kill -0 "$dsh_pid" 2>/dev/null; then
    say "dsh exited during startup — its output is above this line."
    say "Continuing without it: the desktop will serve, the agent will not."
    dsh_pid=""
    break
  fi
  sleep 1
  [ "$i" = 60 ] && say "dsh did not answer within 60s; starting the front door anyway"
done

# ── the front door ──────────────────────────────────────────────────────────
# Resolve the server explicitly. The venv is on PATH via ENV, but a start
# command run through a platform's own shell does not always inherit it — and
# "uvicorn: command not found" after a two-minute health-check window is a poor
# way to discover that.
UVICORN="/opt/venv/bin/uvicorn"
if [ ! -x "$UVICORN" ]; then
  UVICORN="$(command -v uvicorn || true)"
fi
if [ -z "$UVICORN" ]; then
  say "uvicorn is not installed — check that requirements.txt lists it"
  exit 1
fi

say "starting the backend on :${PORT} ($UVICORN)"
cd /srv/backend
# Backgrounded, not exec'd: this shell has to stay alive to hold the trap
# and to notice which process dies first.
"$UVICORN" app.main:app --host 0.0.0.0 --port "$PORT" --no-access-log &
api_pid=$!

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
