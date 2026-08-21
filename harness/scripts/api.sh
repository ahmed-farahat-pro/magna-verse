#!/usr/bin/env bash
#
# Start, stop and restart the FastAPI backend.
#
# Deliberately the same shape as dsh.sh, and for the same reason: the port is
# the resource actually in contention, so it is the thing to ask about. `lsof
# -ti tcp:PORT` names exactly the process that would cause EADDRINUSE and no
# others, and waiting for the port to be free before starting is what turns an
# intermittent failure into no failure at all.
#
# Usage:  bash harness/scripts/api.sh start|stop|restart|status  [--port 3080]
#
set -euo pipefail

PORT="${MAGNA_PORT:-3080}"
LOG="${MAGNA_API_LOG:-/tmp/magna-api.log}"
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKEND="$REPO/backend"

ACTION="${1:-restart}"
[ $# -gt 0 ] && shift
while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="${2:?--port needs a number}"; shift 2 ;;
    --log)  LOG="${2:?--log needs a path}";     shift 2 ;;
    *) echo "unknown option: $1"; exit 2 ;;
  esac
done

# uv installs to ~/.local/bin, which a non-login shell may not have on PATH.
# Finding it here beats a "command not found" that reads like a missing project.
UV="$(command -v uv || echo "$HOME/.local/bin/uv")"
if [ ! -x "$UV" ]; then
  echo "  ✗ uv is not installed. Get it with:"
  echo "      curl -LsSf https://astral.sh/uv/install.sh | sh"
  exit 1
fi

listeners() { lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null || true; }

# Only ever signal something that is actually this backend. Killing by port is
# precise about WHICH process and says nothing about WHAT it is, and on a
# developer's machine a stray port match could be anything.
is_api() { ps -o command= -p "$1" 2>/dev/null | grep -qE 'uvicorn|magna-backend|app.main'; }

stop_api() {
  local pids; pids="$(listeners)"
  if [ -z "$pids" ]; then echo "  port $PORT is already free"; return 0; fi
  for pid in $pids; do
    if ! is_api "$pid"; then
      echo "  ✗ PID $pid holds port $PORT but is not the backend:"
      echo "      $(ps -o command= -p "$pid" | cut -c1-90)"
      echo "    Refusing to kill it. Stop it yourself, or use --port."
      exit 1
    fi
    echo "  stopping $pid"
    kill "$pid" 2>/dev/null || true
  done
  # Wait for the PORT, not the process: a dead process with an inherited socket
  # still blocks the bind, which is the exact failure being avoided here.
  for _ in $(seq 1 40); do
    [ -z "$(listeners)" ] && { echo "  port $PORT released"; return 0; }
    sleep 0.25
  done
  echo "  did not exit on SIGTERM after 10s — sending SIGKILL"
  for pid in $(listeners); do kill -9 "$pid" 2>/dev/null || true; done
  sleep 1
}

start_api() {
  if [ -n "$(listeners)" ]; then
    if curl -sf -o /dev/null "http://127.0.0.1:$PORT/healthz" 2>/dev/null; then
      echo "  ✓ already running — http://127.0.0.1:$PORT/desktop/"
      echo "    (use \`restart\` to pick up code changes)"
      return 0
    fi
    echo "  ✗ port $PORT is held by PID $(listeners), but nothing answers on it."
    exit 1
  fi

  echo "  syncing dependencies"
  (cd "$BACKEND" && "$UV" sync --quiet)

  echo "  starting the backend on :$PORT  (log: $LOG)"
  # </dev/null matters as much as the log redirect: a backgrounded child
  # inherits the caller's stdin, so in a pipeline the long-lived server keeps a
  # descriptor on the pipe and the reader never sees EOF — the script finishes,
  # the terminal hangs, and it looks like the server is stuck.
  ( cd "$BACKEND"; exec </dev/null >"$LOG" 2>&1; exec "$UV" run magna-backend ) &
  disown 2>/dev/null || true

  # Report readiness from the server, not from a guess.
  for _ in $(seq 1 120); do
    if curl -sf -o /dev/null "http://127.0.0.1:$PORT/healthz" 2>/dev/null; then
      echo
      grep -E "^\[magna-api\]" "$LOG" | sed 's/^/  /' || true
      echo
      echo "  ✓ http://127.0.0.1:$PORT/desktop/"
      return 0
    fi
    if grep -qE "Address already in use|Traceback" "$LOG" 2>/dev/null; then
      echo "  ✗ the backend failed to start:"
      tail -15 "$LOG" | sed 's/^/      /'
      exit 1
    fi
    sleep 0.5
  done
  echo "  ✗ no answer within 60s. Last lines of $LOG:"
  tail -15 "$LOG" | sed 's/^/      /'
  exit 1
}

status_api() {
  local pids; pids="$(listeners)"
  if [ -z "$pids" ]; then echo "  backend: not running (port $PORT free)"; return 0; fi
  echo "  backend: listening on :$PORT"
  for pid in $pids; do echo "    $pid  $(ps -o command= -p "$pid" | cut -c1-84)"; done
  echo "    /healthz           → $(curl -s "http://127.0.0.1:$PORT/healthz" || echo unreachable)"
  echo "    /desktop/auth/me   → $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/desktop/auth/me" || echo 000)   (401 signed out · 200 signed in)"
}

case "$ACTION" in
  start)   start_api ;;
  stop)    stop_api ;;
  restart) stop_api; start_api ;;
  status)  status_api ;;
  *) echo "usage: bash harness/scripts/api.sh start|stop|restart|status [--port N]"; exit 2 ;;
esac
