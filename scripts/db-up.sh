#!/usr/bin/env bash
# Bring the local database up and write .env from whatever ports it landed on.
#
# The stack is PostgreSQL plus GoTrue (auth), PostgREST, Storage and Studio, in
# containers. It is the same software Supabase runs in the cloud, so `auth.uid()`
# behaves identically here and there — which is what keeps one developer's local
# RLS policies and another's cloud policies the same policies.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

docker info >/dev/null 2>&1 || { echo "db-up: no docker daemon. Run 'colima start' first." >&2; exit 1; }

supabase start
supabase status -o json > /tmp/magna-db-status.json

node -e '
const fs=require("fs"), s=JSON.parse(fs.readFileSync("/tmp/magna-db-status.json","utf8"));
fs.writeFileSync(".env",[
 "SUPABASE_URL="+s.API_URL,
 "SUPABASE_ANON_KEY="+s.ANON_KEY,
 "SUPABASE_SERVICE_ROLE_KEY="+s.SERVICE_ROLE_KEY,
 "DATABASE_URL="+s.DB_URL,""].join("\n"));
console.log("  .env updated");
console.log("  Postgres : "+s.DB_URL);
console.log("  API      : "+s.API_URL);
console.log("  Studio   : "+s.STUDIO_URL);
'
