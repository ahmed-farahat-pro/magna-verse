#!/usr/bin/env bash
#
# Check a deployed MagnaVERSE instance, in the order things actually fail.
#
#   bash harness/scripts/check-deploy.sh https://your-app.vercel.app
#
# Each check reports what a failure MEANS rather than only that it happened —
# a red line that does not say which environment variable is missing sends
# someone to the logs to find out something the check already knew.
#
set -uo pipefail

BASE="${1:-}"
if [ -z "$BASE" ]; then
  echo "usage: bash harness/scripts/check-deploy.sh https://your-app.vercel.app"
  exit 2
fi
BASE="${BASE%/}"

pass=0; fail=0
ok()   { printf "  \033[32m✓\033[0m %s\n" "$1"; pass=$((pass+1)); }
bad()  { printf "  \033[31m✗\033[0m %s\n     → %s\n" "$1" "$2"; fail=$((fail+1)); }
note() { printf "    %s\n" "$1"; }

echo
echo "  $BASE"
echo "  ────────────────────────────────────────────────────────────"

# ── 1 · is anything there at all ────────────────────────────────────────────
code=$(curl -s -o /tmp/_mv_health -w '%{http_code}' --max-time 20 "$BASE/healthz" || echo 000)
if [ "$code" = "000" ]; then
  bad "healthz unreachable" "DNS or TLS failed — is the URL right, and has the deploy finished?"
elif [ "$code" != "200" ]; then
  if [ "$code" = "502" ]; then
    bad "healthz returned 502" "The platform cannot reach the app. On Railway this is almost always the DOMAIN PORT: it must be 8080, the backend. Port 3081 is dsh, which binds loopback only and is unreachable from outside by design. Settings → Networking → the domain → Port."
  else
    bad "healthz returned $code" "The app failed to start. Check the deploy logs for the [start] lines; on Vercel, api/index.py names any missing variable."
  fi
else
  ok "the function is running"

  # ── 2 · did the Supabase pair land ───────────────────────────────────────
  ident=$(python3 -c "import json;print(json.load(open('/tmp/_mv_health')).get('identity'))" 2>/dev/null)
  if [ "$ident" = "True" ]; then
    ok "Supabase auth configured (identity: true)"
  else
    bad "identity is $ident" "SUPABASE_URL or SUPABASE_ANON_KEY did not land. They must be set for the Production environment, and the deploy must be AFTER you added them."
  fi

  scope=$(python3 -c "import json;print(json.load(open('/tmp/_mv_health')).get('scopeTokens'))" 2>/dev/null)
  [ "$scope" = "True" ] && ok "scope tokens enabled" || note "scope tokens: $scope (optional)"

  harness=$(python3 -c "import json;print(json.load(open('/tmp/_mv_health')).get('harness'))" 2>/dev/null)
  case "$harness" in
    *127.0.0.1*|*localhost*)
      # Loopback used to mean "no agent plane". On the all-in-one image it means
      # the opposite — dsh is in this container, on this loopback, exactly where
      # it should be. Saying "chat stays dark" here was a check reporting a
      # correct deployment as broken.
      ok "harness → $harness (dsh in the same container)"
      note "whether it ANSWERED is in the deploy log: '[start] dsh is answering'" ;;
    "None"|"") note "harness unset — chat is off, which is correct for this stage." ;;
    *) ok "harness → $harness" ;;
  esac
fi

# ── 2b · can anyone actually sign in ────────────────────────────────────────
# Asked anonymously, because the interesting failure does not need an account:
# GoTrue owns `auth` and will accept a password even when every table this app
# owns is unreachable. That is the shape of "signup works, sign-in doesn't".
db=$(curl -s --max-time 20 "$BASE/healthz/database" || echo '{}')
prob=$(printf '%s' "$db" | python3 -c "import json,sys;print(json.load(sys.stdin).get('problem') or '')" 2>/dev/null)
det=$(printf '%s' "$db" | python3 -c "import json,sys;print(json.load(sys.stdin).get('detail') or '')" 2>/dev/null)
case "$prob" in
  "")               ok "the app schema is reachable — sign-in can complete" ;;
  schema-not-exposed) bad "the 'app' schema is not exposed" "$det" ;;
  not-migrated)     bad "the app schema is not migrated" "$det" ;;
  no-identity)      bad "no identity configured" "$det" ;;
  unreachable)      bad "Supabase unreachable from the container" "$det" ;;
  *)                bad "database preflight: $prob" "$det" ;;
esac

# ── 3 · the sign-in page ────────────────────────────────────────────────────
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -L "$BASE/desktop/console/" || echo 000)
case "$code" in
  200) ok "the Console loads" ;;
  404) bad "Console 404" "vercel.json rewrites did not apply. Confirm the deployed commit contains vercel.json at the repo root." ;;
  *)   bad "Console returned $code" "$([ "$code" = "502" ] && echo "Same cause as healthz above — check the domain port." || echo "Check the deploy logs for this path.")" ;;
esac

# ── 4 · signed out is a 401, not a 500 ─────────────────────────────────────
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$BASE/desktop/auth/me" || echo 000)
case "$code" in
  401) ok "auth/me returns 401 when signed out (correct)" ;;
  200) ok "auth/me returns 200 — a session cookie is being accepted" ;;
  500) bad "auth/me 500" "MAGNA_SESSION_SECRET is probably missing or under 32 characters." ;;
  *)   bad "auth/me returned $code" "Unexpected; check the function logs." ;;
esac

# ── 5 · statics off the CDN, not through Python ────────────────────────────
# Headers via GET, not HEAD. A FastAPI route registered for GET answers HEAD
# with 405, so a HEAD probe reports a broken asset that is actually fine —
# which is a check that lies, and worse than no check.
hdr=$(curl -s -D - -o /dev/null --max-time 20 "$BASE/desktop/vendor/graph/3d-force-graph.min.js" || true)
code=$(printf '%s' "$hdr" | grep -m1 "^HTTP/" | awk '{print $2}')
if [ "$code" = "200" ]; then
  if printf '%s' "$hdr" | grep -qi "cache-control.*immutable"; then
    ok "vendor served from the CDN with immutable caching"
  else
    note "vendor loads but without the immutable header — it may be going through the function"
  fi
else
  bad "vendor asset returned ${code:-000}" "$([ "$code" = "502" ] && echo "Same cause as healthz — the app is unreachable." || echo "Not being served; the 3D graph will not load.")"
fi

# ── 6 · cookie flags ────────────────────────────────────────────────────────
sc=$(curl -s -D - -o /dev/null --max-time 20 "$BASE/desktop/auth/me" | grep -i "^set-cookie" || true)
if [ -n "$sc" ]; then
  printf '%s' "$sc" | grep -qi "httponly" && ok "session cookie is HttpOnly" \
    || bad "session cookie is not HttpOnly" "Any script on the page could read it."
  printf '%s' "$sc" | grep -qi "secure" && ok "session cookie is Secure" \
    || bad "session cookie is not Secure" "It would be sent over plain HTTP."
else
  note "no cookie set on this route — normal when signed out"
fi

echo "  ────────────────────────────────────────────────────────────"
printf "  %d passed, %d failed\n\n" "$pass" "$fail"
[ "$fail" -eq 0 ]
