#!/usr/bin/env bash
# Fresh local test database (db-reset.sh) + pgTAP. Pass test files to run a subset.
set -euo pipefail
cd "$(dirname "$0")/.."
export PGHOST="${PGHOST:-/tmp}" PGPORT="${PGPORT:-54322}" PGUSER="${PGUSER:-postgres}"
DB="${TEST_DB:-gympulse_test}"
bash scripts/db-reset.sh "$DB" >/dev/null
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/shim/test_helpers.sql >/dev/null
shopt -s nullglob
tests=(supabase/tests/*.sql)
if [ ${#tests[@]} -eq 0 ]; then echo "db ready, no tests"; exit 0; fi
pg_prove -d "$DB" "${@:-${tests[@]}}"
