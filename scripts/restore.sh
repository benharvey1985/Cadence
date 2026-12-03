#!/usr/bin/env bash
# Restore a backup into the live Cadence database — the only apply path (D-03).
#
# Safety order: validate inside the container -> mandatory pre-restore snapshot ->
# typed filename confirmation -> stop the backend -> terminate other backends ->
# one transaction that drops public+drizzle and replays the dump -> start the
# backend -> post-restore checks.
#
# Exit codes: 2 usage, 3 validation, 4 snapshot, 5 confirmation, 6 psql, 7 post-check.
set -euo pipefail

source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

# Resolve BACKUP_DIR/PORT exactly as Compose does (shell first, then .env), and
# stop forcing BACKUP_DIR with `-e`: the mounted volume target is what matters.
load_compose_env
BACKUP_DIR="${BACKUP_DIR:-/var/backups/cadence}"
PORT="${PORT:-3000}"
HEALTH_ATTEMPTS="${HEALTH_ATTEMPTS:-60}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-1}"
NEWEST_SQL="SELECT COALESCE(max(created_at)::text, 'none') || '|' || COALESCE(extract(epoch FROM max(created_at))::bigint, 0) FROM workout_logs"
COUNT_USERS_SQL='SELECT count(*) FROM users'
COUNT_LEDGER_SQL='SELECT count(*) FROM drizzle.__drizzle_migrations'

# Set once the backend has been stopped for the apply, so an interruption can
# bring it back (the database is one transaction and rolls itself back).
backend_stopped=0
restart_backend() {
  compose up -d --no-deps --no-build backend < /dev/null >/dev/null 2>&1
}

trap 'if [ "$backend_stopped" = 1 ]; then restart_backend || true; fi; printf "restore aborted — database unchanged\n" >&2; exit 130' INT TERM

# 1. Usage and filename shape (defence on top of the API's D-06 check).
if [ "$#" -ne 1 ]; then
  die 2 "usage: ./scripts/restore.sh <backup-filename>   (a file inside $BACKUP_DIR)"
fi
filename="$1"
case "$filename" in
  '' | . | ..) die 2 "invalid backup filename: '$filename'" ;;
  */*) die 2 "invalid backup filename: '$filename' (must not contain '/')" ;;
esac

require_docker
require_persistent_backup_dir

# 2. Re-validate where the backup volume is actually mounted. A header-only check
# cannot detect truncation, so the trailing completion sentinel is required too.
validate_status=0
validate_out=$(compose run --rm --no-deps -T --entrypoint sh backend -c '
  set -e
  file="$BACKUP_DIR/$1"
  test -f "$file" || { echo "backup not found: $1" >&2; exit 1; }
  test -s "$file" || { echo "backup is empty: $1" >&2; exit 1; }
  head -c 64 "$file" | grep -q "PostgreSQL database dump" || { echo "not a pg_dump plain-SQL dump: $1" >&2; exit 1; }
  tail -c 256 "$file" | grep -q "PostgreSQL database dump complete" || { echo "dump is truncated (no completion sentinel): $1" >&2; exit 1; }
' sh "$filename" < /dev/null 2>&1) || validate_status=$?
if [ "$validate_status" -ne 0 ]; then
  printf '%s\n' "$validate_out" | redact >&2
  die 3 "backup validation failed: $filename (database unchanged)"
fi

# Read the dump's own public.users row count now, before anything destructive, so
# a legitimately empty instance restores cleanly instead of failing the
# post-check after the schema has already been replayed (WR-06).
expected_users=$(compose run --rm --no-deps -T --entrypoint sh backend -c '
  awk '\''/^COPY public[.]users /{b=1;next} b && $0=="\\."{b=0} b{n++} END{print n+0}'\'' "$BACKUP_DIR/$1"
' sh "$filename" < /dev/null 2>/dev/null | tr -d '[:space:]') || true
case "$expected_users" in
  '' | *[!0-9]*) die 3 "could not read the users row count from $filename; database unchanged" ;;
esac

# 3. Mandatory pre-restore snapshot into BACKUP_DIR, before anything can drop a
# schema. `listBackups()` only shows cadence-backup-*.sql, so the name matches it.
snapshot_name="cadence-backup-prerestore-$(date -u +%Y%m%dT%H%M%SZ).sql"
dump_status=0
dump_out=$(compose run --rm --no-deps -T --entrypoint sh backend -c '
  umask 077
  exec pg_dump --no-password "$DATABASE_URL" > "$BACKUP_DIR/$1"
' sh "$snapshot_name" < /dev/null 2>&1) || dump_status=$?
if [ "$dump_status" -ne 0 ]; then
  printf '%s\n' "$dump_out" | redact >&2
  die 4 "pre-restore snapshot failed; database unchanged (snapshot: $snapshot_name)"
fi

snapshot_status=0
compose run --rm --no-deps -T --entrypoint sh backend -c 'test -s "$BACKUP_DIR/$1"' sh "$snapshot_name" < /dev/null >/dev/null 2>&1 || snapshot_status=$?
if [ "$snapshot_status" -ne 0 ]; then
  die 4 "pre-restore snapshot is empty; database unchanged (snapshot: $snapshot_name)"
fi

# 4. Show what is about to be replaced, and how stale the chosen backup is (D-08).
stats_status=0
stats_out=$(compose run --rm --no-deps -T --entrypoint sh backend -c '
  f="$BACKUP_DIR/$1"
  printf "size=%s\n" "$(stat -c %s "$f")"
  printf "mtime=%s\n" "$(stat -c %Y "$f")"
  psql "$DATABASE_URL" -X -tAc "$2"
' sh "$filename" "$NEWEST_SQL" < /dev/null 2>/dev/null) || stats_status=$?
if [ "$stats_status" -ne 0 ]; then
  die 4 "could not read backup metadata; database unchanged"
fi

backup_size=$(printf '%s\n' "$stats_out" | sed -n 's/^size=//p')
backup_mtime=$(printf '%s\n' "$stats_out" | sed -n 's/^mtime=//p')
newest_line=$(printf '%s\n' "$stats_out" | grep -v '^size=' | grep -v '^mtime=' | head -n 1)
newest_iso=${newest_line%%|*}
newest_epoch=${newest_line##*|}

echo "Backup:         $filename"
echo "Backup size:    ${backup_size:-unknown} bytes"
echo "Backup mtime:   ${backup_mtime:-unknown} (epoch seconds, UTC)"
echo "Newest workout: ${newest_iso:-unknown} (epoch ${newest_epoch:-unknown})"
if [ -n "$backup_mtime" ] && [ -n "$newest_epoch" ] && [ "$newest_epoch" -gt "$backup_mtime" ]; then
  echo "WARNING: the database has workouts newer than this backup; they will be lost." >&2
fi

# 5. Typed exact filename — no bypass flag (D-08).
echo
echo "This DROPS the public and drizzle schemas and replays $filename."
echo "The pre-restore snapshot is $snapshot_name."
printf 'Type the backup filename to continue: '
if ! IFS= read -r answer; then
  answer=""
fi
if [ "$answer" != "$filename" ]; then
  die 5 "confirmation did not match; database unchanged"
fi

# 6. Quiesce the backend, then apply. Maintenance blocks writes but every read
# reconnects through the pool: a single ACCESS SHARE inside the terminate -> DROP
# window makes DROP SCHEMA wait for lock_timeout and rolls the restore back
# (WR-04). Stopping the only client removes the race; the script starts it again
# whatever the outcome. The URL is expanded only inside the container, so it
# never reaches the host's argv or `ps`.
quiesce_status=0
compose stop backend < /dev/null >/dev/null 2>&1 || quiesce_status=$?
if [ "$quiesce_status" -ne 0 ]; then
  die 6 "could not stop the backend before applying; database unchanged"
fi
backend_stopped=1

apply_sql=$(cat "$ROOT/scripts/sql/restore-apply.sql")
terminate_sql=$(cat "$ROOT/scripts/sql/terminate-backends.sql")

apply_status=0
apply_out=$(compose run --rm --no-deps -T --entrypoint sh backend -c '
  set -e
  psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -c "$2"
  exec psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 --single-transaction \
    -c "SET lock_timeout = 30000" -c "$1" -f "$BACKUP_DIR/$3"
' sh "$apply_sql" "$terminate_sql" "$filename" < /dev/null 2>&1) || apply_status=$?
if [ "$apply_status" -ne 0 ]; then
  restart_backend || true
  backend_stopped=0
  printf '%s\n' "$apply_out" | redact >&2
  die 6 "restore failed and was rolled back; database unchanged"
fi

if ! restart_backend; then
  backend_stopped=0
  die 6 "restore applied but the backend could not be restarted; run: docker compose up -d --no-deps backend"
fi
backend_stopped=0

# 7. Post-restore checks: the data is there and the app answers. The backend was
# just recreated, so its readiness is polled rather than sampled once.
row_count=$(compose run --rm --no-deps -T --entrypoint sh backend -c 'psql "$DATABASE_URL" -X -tAc "$2"' sh "$filename" "$COUNT_USERS_SQL" < /dev/null 2>/dev/null | tr -d '[:space:]') || true
case "$row_count" in
  '' | *[!0-9]*) die 7 'post-restore check failed: could not count users' ;;
esac
# The dump's own count was read before the apply: fewer rows than that means the
# restore did not land, while a valid empty dump (0) passes.
if [ "$row_count" -lt "$expected_users" ]; then
  die 7 "post-restore check failed: users table has $row_count rows, the dump contains $expected_users"
fi

health_ok=0
for _ in $(seq 1 "$HEALTH_ATTEMPTS"); do
  if curl -fsS "http://localhost:$PORT/api/health" >/dev/null 2>&1; then
    health_ok=1
    break
  fi
  sleep "$HEALTH_INTERVAL"
done
if [ "$health_ok" -ne 1 ]; then
  die 7 "post-restore check failed: http://localhost:$PORT/api/health did not return 2xx"
fi

# A backup older than the running image needs a migration before it is consistent.
ledger_count=$(compose run --rm --no-deps -T --entrypoint sh backend -c 'psql "$DATABASE_URL" -X -tAc "$2"' sh "$filename" "$COUNT_LEDGER_SQL" < /dev/null 2>/dev/null | tr -d '[:space:]') || true
image_migrations=$(ls "$ROOT/packages/backend/migrations"/*.sql 2>/dev/null | wc -l | tr -d '[:space:]')
case "$ledger_count" in
  '' | *[!0-9]*) ;;
  *)
    if [ "$ledger_count" -lt "$image_migrations" ]; then
      echo
      echo "Restored ledger has $ledger_count migrations; this image ships $image_migrations."
      echo "Apply the remaining migrations before serving traffic:"
      echo "  docker compose run --rm --no-deps -T backend npm run db:migrate:prod -w packages/backend"
    fi
    ;;
esac

echo "Restore complete: $filename (pre-restore snapshot: $snapshot_name)"
