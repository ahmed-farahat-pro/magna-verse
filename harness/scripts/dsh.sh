#!/usr/bin/env bash
#
# Start, stop and restart the harness — reliably.
#
# The obvious command does not work:
#
#     kill $(pgrep -f "dsh web" | head -1) && npx @deepseek-ai/dsh web
#
# `npx` leaves TWO processes. The wrapper (`npm exec @deepseek-ai/dsh web`) and
# the server it spawned (`node .../.bin/dsh web`). Both match the pattern, and
# `head -1` picks whichever the kernel lists first — usually the wrapper, which
# is not the one holding the port. npm forwards SIGTERM to its child only
# sometimes, so the kill appears to succeed, the shell moves straight on to the
# `&&`, and the new process dies on:
#
#     listen EADDRINUSE: address already in use 127.0.0.1:3080
#
# Two changes fix it for good:
#
#   1. Target the PORT, not a name pattern. The port is the resource actually in
#      contention, so it is the thing to ask about. `lsof -ti tcp:PORT` names
#      exactly the process that would cause EADDRINUSE and no others.
#
#   2. WAIT for the port to be free before starting. A signal is a request, not
#      an event; the process still has to unwind its listeners. Racing it is
#      what makes the failure intermittent rather than reliable, and an
#      intermittent failure gets blamed on the app.
#
# Usage:  bash scripts/dsh.sh start|stop|restart|status   [--port 3080]
#
set -euo pipefail

# 3081, not 3080. The FastAPI backend is the front door now and owns 3080; the
# harness sits behind it holding the agent plane alone. Two servers rather than
# one is the honest shape of the system: everything that touches Postgres is
# Python, and the agent runtime is a Node program we did not write.
PORT="${MAGNA_DSH_PORT:-3081}"
LOG="${MAGNA_DSH_LOG:-/tmp/magna-dsh.log}"
# One deeper than it looks: this script lives in harness/scripts/, so the repo
# root is two levels up. dsh is launched with the repo root as its cwd, and
# that cwd becomes consoleRoot — which is what finds web-os/apps, plugins/
# and .env. Getting it wrong starts a server that serves nothing.
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

# Take the action off the front FIRST, then parse flags. The earlier version
# looped on "$2" and used `shift 2`, which discarded the action along with the
# flag and left the port number sitting in $1 — so every `--port` invocation
# fell through to the usage message instead of doing anything.
ACTION="${1:-restart}"
[ $# -gt 0 ] && shift

while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="${2:?--port needs a number}"; shift 2 ;;
    --log)  LOG="${2:?--log needs a path}";     shift 2 ;;
    *) echo "unknown option: $1"; exit 2 ;;
  esac
done

# Every PID listening on the port. Empty output is success, not an error, so the
# `|| true` keeps `set -e` from treating "nothing is running" as a failure.
listeners() { lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null || true; }

# Only ever signal something that is actually the harness. Killing by port is
# precise about WHICH process, but says nothing about WHAT it is — and on a
# developer's machine a stray port match could be anything. This is the guard.
is_dsh() {
  ps -o command= -p "$1" 2>/dev/null | grep -qE 'dsh|deepseek'
}

stop_dsh() {
  local pids found=0 parents=""
  pids="$(listeners)"

  if [ -z "$pids" ]; then
    echo "  port $PORT is already free"
  else
    for pid in $pids; do
      if ! is_dsh "$pid"; then
        echo "  ✗ PID $pid holds port $PORT but is not dsh:"
        echo "      $(ps -o command= -p "$pid" | cut -c1-90)"
        echo "    Refusing to kill it. Stop it yourself, or use --port."
        exit 1
      fi
      found=1
      echo "  stopping $pid ($(ps -o command= -p "$pid" | cut -c1-56))"
      parents="$parents $(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' ')"
      kill "$pid" 2>/dev/null || true
    done
  fi

  [ "$found" = 0 ] && return 0

  # The npx wrapper does not hold the port, so it never appears in `listeners`
  # — but left alone it sits there as an orphan. Reap it via the PARENT of each
  # listener we just signalled, captured before the kill.
  #
  # An earlier version reaped by name instead: `pgrep -f "npm exec @deepseek-ai/dsh"`.
  # That matches every dsh wrapper on the machine, so `stop --port 3099` killed
  # the harness running on 3080. Scoping by parentage keeps one port's stop from
  # reaching another port's server.
  for ppid in $parents; do
    if ps -o command= -p "$ppid" 2>/dev/null | grep -q "npm exec @deepseek-ai/dsh"; then
      kill "$ppid" 2>/dev/null || true
    fi
  done

  # Wait for the port, not for the process. A dead process with an inherited
  # socket still blocks the bind, which is the exact failure being fixed here.
  for _ in $(seq 1 40); do
    [ -z "$(listeners)" ] && { echo "  port $PORT released"; return 0; }
    sleep 0.25
  done

  echo "  did not exit on SIGTERM after 10s — sending SIGKILL"
  for pid in $(listeners); do kill -9 "$pid" 2>/dev/null || true; done
  for _ in $(seq 1 20); do
    [ -z "$(listeners)" ] && { echo "  port $PORT released"; return 0; }
    sleep 0.25
  done

  echo "  ✗ port $PORT is still held by: $(listeners)"
  exit 1
}

start_dsh() {
  if [ -n "$(listeners)" ]; then
    # A healthy dsh already on the port is not a failure — it is the answer to
    # what the caller wanted. Saying "EADDRINUSE" here would repeat the exact
    # confusion this script exists to remove: the raw npx command reports a
    # crash when the truth is "it is already up".
    if curl -sf -o /dev/null "http://127.0.0.1:$PORT/desktop/console/" 2>/dev/null; then
      echo "  ✓ already running — http://127.0.0.1:$PORT/desktop/"
      echo "    (use \`restart\` to pick up code changes)"
      return 0
    fi
    echo "  ✗ port $PORT is held by PID $(listeners), but nothing answers on it."
    echo "    Run: bash scripts/dsh.sh restart"
    exit 1
  fi

  echo "  starting dsh on :$PORT  (log: $LOG)"
  # `cd` into the repo so the OS plugin finds `.env` through process.cwd() and
  # comes up with sign-in enabled rather than silently in single-user mode.
  # </dev/null matters as much as the log redirect. A backgrounded child
  # inherits the caller's stdin, so when this script is used in a pipeline
  #     bash scripts/dsh.sh restart | grep ...
  # the long-lived server keeps a descriptor on that pipe and `grep` never
  # sees EOF — the script finishes, the terminal hangs, and it looks like dsh
  # is the thing that is stuck.
  # `exec` the redirections onto the SUBSHELL before launching, rather than
  # onto the command alone. Redirecting just the command still leaves the
  # subshell — and every process npm spawns beneath it — holding whatever fd 1
  # the caller had. In a pipeline that fd is the pipe, so the long-lived server
  # keeps the write end open, the reader never sees EOF, and
  #     bash scripts/dsh.sh start | sed ...
  # hangs forever while dsh itself is perfectly healthy. Redirecting the
  # subshell first means nothing downstream can inherit the pipe at all.
  # PINNED, deliberately. `npx @deepseek-ai/dsh` resolves to whatever npm calls
  # latest, so an unrelated release upgrades the harness under a running
  # profile — which is exactly what happened when 0.1.1-rc.1 appeared: npx
  # stopped to download a new major-ish version while every @magna/* package was
  # linked against the 0.1.0-rc.7 module farm by scripts/link-harness.sh. The
  # server simply never came back, and the log said only "package not found and
  # will be installed".
  #
  # Upgrading is a decision with a migration behind it (re-run link-harness.sh,
  # re-check the composed rows), not something a restart should do on its own.
  # Set MAGNA_DSH_VERSION to move deliberately.
  # Prefer the binary already on disk over asking npm anything.
  #
  # `npx @deepseek-ai/dsh` resolves to whatever npm calls latest, so the release
  # of 0.1.1-rc.1 tried to upgrade the harness under a running profile whose
  # @magna/* packages are all linked against the 0.1.0-rc.7 module farm by
  # scripts/link-harness.sh. The server never came back and the log said only
  # "package not found and will be installed".
  #
  # Pinning the spec did not help either: npx keys its cache on the exact spec
  # STRING, so `@deepseek-ai/dsh@0.1.0-rc.7` is a different key from
  # `@deepseek-ai/dsh` and it wanted a fresh download of a version already
  # sitting on the disk.
  #
  # So: run the resolved binary directly when it is there, and fall back to npx
  # only for a first run. Upgrading is then a decision — install the version,
  # re-run link-harness.sh, restart — rather than something a restart does to
  # you at an inconvenient moment.
  DSH_BIN="${MAGNA_DSH_BIN:-}"
  if [ -z "$DSH_BIN" ]; then
    DSH_BIN=$(ls -1 "$HOME"/.npm/_npx/*/node_modules/.bin/dsh 2>/dev/null | head -1 || true)
  fi
  if [ -n "$DSH_BIN" ] && [ -x "$DSH_BIN" ]; then
    # Export it so the OS plugin, running INSIDE this dsh, spawns the same
    # binary when the Marketplace installs an app. Without this it falls back to
    # bare "dsh" (cordis.patch.yml's default), which is not on PATH here, and
    # every install fails with "spawn dsh ENOENT" — an upload that unpacks and
    # never mounts.
    export MAGNA_DSH_BIN="$DSH_BIN"
    ( cd "$REPO"; exec </dev/null >"$LOG" 2>&1; exec "$DSH_BIN" web --port "$PORT" ) &
  else
    ( cd "$REPO"; exec </dev/null >"$LOG" 2>&1; exec npx "@deepseek-ai/dsh@${MAGNA_DSH_VERSION:-0.1.0-rc.7}" web --port "$PORT" ) &
  fi
  disown 2>/dev/null || true

  # Report readiness from the server, not from a guess. A fixed sleep is either
  # too short (and reports a failure that has not happened) or too long.
  for _ in $(seq 1 120); do
    if curl -sf -o /dev/null "http://127.0.0.1:$PORT/desktop/console/" 2>/dev/null; then
      echo
      grep -E "^\[magna-os\]" "$LOG" | sed 's/^/  /' || true
      echo
      echo "  ✓ http://127.0.0.1:$PORT/desktop/"
      return 0
    fi
    # Boot failures are loud and immediate; surface one rather than waiting out
    # the whole timeout for a process that already died.
    if grep -qE "EADDRINUSE|failed to apply loader entry" "$LOG" 2>/dev/null; then
      echo "  ✗ dsh failed to start:"
      grep -E "EADDRINUSE|failed to apply loader entry" "$LOG" | head -3 | sed 's/^/      /'
      exit 1
    fi
    sleep 0.5
  done

  echo "  ✗ dsh did not answer within 60s. Last lines of $LOG:"
  tail -12 "$LOG" | sed 's/^/      /'
  exit 1
}

status_dsh() {
  local pids; pids="$(listeners)"
  if [ -z "$pids" ]; then
    echo "  dsh: not running (port $PORT free)"
    return 0
  fi
  echo "  dsh: listening on :$PORT"
  for pid in $pids; do echo "    $pid  $(ps -o command= -p "$pid" | cut -c1-84)"; done
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/desktop/console/" || echo 000)"
  echo "    /desktop/console/  → $code"
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/desktop/auth/me" || echo 000)"
  echo "    /desktop/auth/me   → $code   (401 signed out · 200 signed in · 503 no database)"
}

case "$ACTION" in
  start)   start_dsh ;;
  stop)    stop_dsh ;;
  restart) stop_dsh; start_dsh ;;
  status)  status_dsh ;;
  *) echo "usage: bash scripts/dsh.sh start|stop|restart|status [--port N]"; exit 2 ;;
esac
