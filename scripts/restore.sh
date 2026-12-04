#!/usr/bin/env bash
# Restore a backup into the live Cadence database — the host orchestrator (D-03).
#
# Applying a backup is destructive, so the host does the things a one-off
# container cannot: read the typed confirmation, stop the backend (the only
# client, and the one thing that could reconnect through the pool and hold an
# ACCESS SHARE lock through DROP), and restart it whatever the outcome. The
# destructive work itself runs in a separate container from scripts that ship in
# the production image: scripts/restore-apply.sh validates, snapshots, applies
# one transaction and post-checks. It is the same implementation the prepared
# admin command calls, so the two paths cannot drift.
#
# Exit codes: 2 usage, 3 validation, 4 snapshot, 5 confirmation, 6 psql/stop, 7 post-check.
# The delegated container's 3/4/5/6/7 are propagated unchanged.
set -euo pipefail

source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

# Resolve BACKUP_DIR/PORT exactly as Compose does (shell first, then .env), and
# stop forcing BACKUP_DIR with `-e`: the mounted volume target is what matters.
load_compose_env
BACKUP_DIR="${BACKUP_DIR:-/var/backups/cadence}"
PORT="${PORT:-3000}"
HEALTH_ATTEMPTS="${HEALTH_ATTEMPTS:-60}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-1}"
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

# 2. Typed exact filename — no bypass flag (D-08). The file itself is validated
# in the container, where the backup volume is actually mounted.
echo
echo "This DROPS the public and drizzle schemas and replays $filename."
echo "A pre-restore snapshot is written to $BACKUP_DIR first."
printf 'Type the backup filename to continue: '
if ! IFS= read -r answer; then
  answer=""
fi
if [ "$answer" != "$filename" ]; then
  die 5 "confirmation did not match; database unchanged"
fi

# 3. Quiesce the backend, then apply in a separate one-off container. The apply
# script owns validation, the snapshot, the transaction and the post-check, and
# gets the confirmation through the environment (never as shell syntax). Its
# output is captured so a failure is shown with the URL redacted.
quiesce_status=0
compose stop backend < /dev/null >/dev/null 2>&1 || quiesce_status=$?
if [ "$quiesce_status" -ne 0 ]; then
  die 6 "could not stop the backend before applying; database unchanged"
fi
backend_stopped=1

apply_status=0
apply_out=$(compose run --rm --no-deps -T \
  -e RESTORE_CONFIRM="$filename" \
  --entrypoint sh backend /app/scripts/restore-apply.sh "$filename" < /dev/null 2>&1) || apply_status=$?

# 4. Restart whatever happened: a rolled-back restore must not leave the
# instance down (WR-04), and the in-memory maintenance flag clears on restart.
if ! restart_backend; then
  backend_stopped=0
  printf '%s\n' "$apply_out" | redact >&2
  die 6 "restore finished but the backend could not be restarted; run: docker compose up -d --no-deps backend"
fi
backend_stopped=0

if [ "$apply_status" -ne 0 ]; then
  printf '%s\n' "$apply_out" | redact >&2
  exit "$apply_status"
fi

# 5. The apply proved the data landed; prove the app answers again. The backend
# was just recreated, so readiness is polled rather than sampled once.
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

echo "Restore complete: $filename (from $BACKUP_DIR, applied in a one-off container)"
