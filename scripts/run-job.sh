#!/usr/bin/env bash
# Run a scheduled job by hand (local stand-in for pg_cron). Usage: scripts/run-job.sh statuses|absence|birthdays|announcements|review [db]
set -euo pipefail
export PGHOST="${PGHOST:-/tmp}" PGPORT="${PGPORT:-54322}" PGUSER="${PGUSER:-postgres}"
case "${1:-}" in
  statuses) fn=refresh_statuses ;; absence) fn=run_absence_nudges ;; birthdays) fn=run_birthdays ;;
  announcements) fn=send_due_announcements ;; review) fn=run_review_requests ;;
  *) echo "usage: $0 statuses|absence|birthdays|announcements|review [db]" >&2; exit 2 ;;
esac
psql -X -v ON_ERROR_STOP=1 -Atc "select public.$fn()" "${2:-gympulse}"
