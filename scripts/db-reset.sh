#!/usr/bin/env bash
# Build a fresh local database: Supabase shim → migrations → seed. Usage: db-reset.sh [dbname]
# Needs Postgres 16+ (pgTAP only for tests). Defaults match the dev container; override with PG* env vars.
set -euo pipefail
cd "$(dirname "$0")/.."
export PGHOST="${PGHOST:-/tmp}" PGPORT="${PGPORT:-54322}" PGUSER="${PGUSER:-postgres}"
DB="${1:-${TEST_DB:-gympulse_test}}"
PSQL=(psql -X -q -v ON_ERROR_STOP=1 -d "$DB")

dropdb --if-exists --force "$DB" 2>/dev/null || true
createdb "$DB"
psql -X -q -d "$DB" -c "alter database \"$DB\" set search_path = \"\$user\", public, extensions" >/dev/null
"${PSQL[@]}" -f supabase/tests/shim/supabase_shim.sql >/dev/null
shopt -s nullglob
for f in supabase/migrations/*.sql; do "${PSQL[@]}" -f "$f" >/dev/null || { echo "migration failed: $f"; exit 1; }; done
[ -f supabase/seed.sql ] && { "${PSQL[@]}" -f supabase/seed.sql >/dev/null || { echo "seed failed"; exit 1; }; }
# Local demo data for the HQ console (DEMO=1; `pnpm db:reset` sets it). Never in the e2e or test databases.
if [ "${DEMO:-0}" = "1" ]; then "${PSQL[@]}" -f supabase/seed-demo.sql >/dev/null || { echo "demo seed failed"; exit 1; }; fi
echo "db ready: $DB"
