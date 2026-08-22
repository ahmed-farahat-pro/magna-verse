#!/usr/bin/env bash
#
# Start, stop and restart the Brain service — retrieval, embedding and the
# entity graph, in services/brain.
#
# The same shape as api.sh and dsh.sh, deliberately: the port is the resource in
# contention, so the port is the thing to ask about.
#
# It is a THIRD process rather than part of the backend because embedding is
# slow and bursty. A PDF that takes forty seconds to parse would hold a worker
# in the front door for forty seconds; here it holds a queue nobody is waiting
# on. It can also be stopped, upgraded or moved to a GPU box without taking the
# desktop down with it — the plugin already treats it as remote and degrades to
# "service down" rather than breaking.
#
# Usage:  bash harness/scripts/brain.sh start|stop|restart|status  [--port 3090]
#
set -euo pipefail

PORT="${BRAIN_PORT:-3090}"
LOG="${MAGNA_BRAIN_LOG:-/tmp/magna-brain.log}"
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SERVICE="$REPO/services/brain"

ACTION="${1:-restart}"
[ $# -gt 0 ] && shift
while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="${2:?--port needs a number}"; shift 2 ;;
    --log)  LOG="${2:?--log needs a path}";     shift 2 ;;
    *) echo "unknown option: $1"; exit 2 ;;
  esac
done

UV="$(command -v uv || echo "$HOME/.local/bin/uv")"
if [ ! -x "$UV" ]; then
  echo "  ✗ uv is not installed. Get it with:"
  echo "      curl -LsSf https://astral.sh/uv/install.sh | sh"
  exit 1
fi

listeners() { lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null || true; }

# Only ever signal something that is actually this service.
is_brain() { ps -o command= -p "$1" 2>/dev/null | grep -qE 'uvicorn|app\.main|magna-brain'; }

stop_brain() {
  local pids; pids="$(listeners)"
  if [ -z "$pids" ]; then echo "  port $PORT is already free"; return 0; fi
  for pid in $pids; do
    if ! is_brain "$pid"; then
      echo "  ✗ PID $pid holds port $PORT but is not the brain service:"
      echo "      $(ps -o command= -p "$pid" | cut -c1-90)"
      echo "    Refusing to kill it. Stop it yourself, or use --port."
      exit 1
    fi
    echo "  stopping $pid"
    kill "$pid" 2>/dev/null || true
  done
  for _ in $(seq 1 40); do
    [ -z "$(listeners)" ] && { echo "  port $PORT released"; return 0; }
    sleep 0.25
  done
  echo "  did not exit on SIGTERM after 10s — sending SIGKILL"
  for pid in $(listeners); do kill -9 "$pid" 2>/dev/null || true; done
  sleep 1
}

start_brain() {
  if [ -n "$(listeners)" ]; then
    if curl -sf -o /dev/null "http://127.0.0.1:$PORT/health" 2>/dev/null; then
      echo "  ✓ already running — http://127.0.0.1:$PORT/health"
      echo "    (use \`restart\` to pick up code changes)"
      return 0
    fi
    echo "  ✗ port $PORT is held by PID $(listeners), but nothing answers on it."
    exit 1
  fi

  # Sync WITHOUT dropping the parse extra if it is already there.
  #
  # A plain `uv sync` prunes anything outside the base dependency set, so on a
  # machine where someone had run `uv sync --extra parse` it silently
  # uninstalled docling and markitdown — and the only symptom is that PDFs and
  # Office files stop indexing, reported as "not installed" in a tab nobody was
  # looking at. Restarting a service must not remove a capability it had a
  # moment ago, so the choice is detected and preserved.
  echo "  syncing dependencies"
  if (cd "$SERVICE" && "$UV" run --no-sync python -c "import docling, markitdown" 2>/dev/null); then
    echo "    keeping the parse extra (docling, markitdown are installed)"
    (cd "$SERVICE" && "$UV" sync --quiet --extra parse)
  else
    (cd "$SERVICE" && "$UV" sync --quiet)
  fi

  echo "  starting the brain on :$PORT  (log: $LOG)"
  ( cd "$SERVICE"; exec </dev/null >"$LOG" 2>&1
    exec "$UV" run uvicorn app.main:app --host 127.0.0.1 --port "$PORT" ) &
  disown 2>/dev/null || true

  for _ in $(seq 1 120); do
    if curl -sf -o /dev/null "http://127.0.0.1:$PORT/health" 2>/dev/null; then
      echo
      # Report what it can actually DO, not merely that it answered. A brain
      # with no embedding model returns 200 and indexes nothing, and that is
      # precisely the failure worth naming at startup rather than discovering
      # later as an empty search.
      curl -s "http://127.0.0.1:$PORT/health" | "$UV" run --directory "$SERVICE" python -c '
import json, sys
h = json.load(sys.stdin)
e, p = h.get("embedding", {}), h.get("parsers", {})
print("  embedding : %s %s" % (e.get("model"), "ok" if e.get("ok") else "MISSING — nothing will index"))
if not e.get("ok") and e.get("reason"):
    print("              %s" % e["reason"])
print("  parsers   : markitdown=%s docling=%s" % (p.get("markitdown"), p.get("docling")))
if p.get("note"):
    print("              %s" % p["note"])
a = h.get("autoIngest", {})
print("  live index: %s" % ("on, %ss debounce" % a.get("debounceSeconds") if a.get("on") else "off"))
c = h.get("counts", {})
print("  indexed   : %s documents, %s chunks, %s entities" % (
    c.get("documents"), c.get("chunks"), c.get("entities")))
' 2>/dev/null || true
      echo
      echo "  ✓ http://127.0.0.1:$PORT/health"
      return 0
    fi
    if grep -qE "Address already in use|Traceback" "$LOG" 2>/dev/null; then
      echo "  ✗ the brain service failed to start:"
      tail -15 "$LOG" | sed 's/^/      /'
      exit 1
    fi
    sleep 0.5
  done
  echo "  ✗ no answer within 60s. Last lines of $LOG:"
  tail -15 "$LOG" | sed 's/^/      /'
  exit 1
}

status_brain() {
  local pids; pids="$(listeners)"
  if [ -z "$pids" ]; then
    echo "  brain: not running (port $PORT free)"
    echo "    the Brain app will show 'service down' until it is started"
    return 0
  fi
  echo "  brain: listening on :$PORT"
  for pid in $pids; do echo "    $pid  $(ps -o command= -p "$pid" | cut -c1-84)"; done
  echo "    /health            → $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/health" || echo 000)"
}

case "$ACTION" in
  start)   start_brain ;;
  stop)    stop_brain ;;
  restart) stop_brain; start_brain ;;
  status)  status_brain ;;
  *) echo "usage: bash harness/scripts/brain.sh start|stop|restart|status [--port N]"; exit 2 ;;
esac
