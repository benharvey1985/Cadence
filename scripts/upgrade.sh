#!/usr/bin/env bash
# Automate a release cutover for a self-hosted Cadence instance (D-09..D-11).
#
# Order: verified pre-upgrade backup -> migrate from the supplied image in a
# one-off container -> recreate only the backend -> poll /api/health -> record
# .upgrade-state.json and print exact rollback steps.
#
# The script never pulls, builds, or changes the source tree (D-10): the operator
# supplies the new image. It never rolls back automatically; on failure it exits
# non-zero and names the pre-upgrade backup that restore.sh can replay.
#
# Exit codes: 2 usage/preconditions, 4 backup, 5 migrate, 6 backend recreate,
# 7 health timeout, 8 state file.
set -euo pipefail

source "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/lib/common.sh"

# Resolve BACKUP_DIR/PORT exactly as Compose does (shell first, then .env). The
# container reads BACKUP_DIR from the Compose environment, never from `-e`, so
# the value and the cadence_backups mount target cannot diverge.
load_compose_env
BACKUP_DIR="${BACKUP_DIR:-/var/backups/cadence}"
PORT="${PORT:-3000}"
HEALTH_ATTEMPTS="${HEALTH_ATTEMPTS:-60}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-1}"
# Overridable so the spawn tests never touch the real working tree.
STATE_FILE="${UPGRADE_STATE_FILE:-$ROOT/.upgrade-state.json}"

trap 'printf "upgrade aborted\n" >&2; exit 130' INT TERM

require_docker
require_persistent_backup_dir

backup_name="cadence-backup-preupgrade-$(date -u +%Y%m%dT%H%M%SZ).sql"

# 1. Mandatory pre-upgrade backup. A failure or an empty file aborts before
# anything can migrate the live database (T-12-14).
dump_status=0
dump_out=$(compose run --rm --no-deps -T --entrypoint sh backend -c '
  umask 077
  exec pg_dump --no-password "$DATABASE_URL" > "$BACKUP_DIR/$1"
' sh "$backup_name" < /dev/null 2>&1) || dump_status=$?
if [ "$dump_status" -ne 0 ]; then
  printf '%s\n' "$dump_out" | redact >&2
  die 4 "pre-upgrade backup failed; database unchanged (intended backup: $BACKUP_DIR/$backup_name)"
fi

size_status=0
compose run --rm --no-deps -T --entrypoint sh backend -c 'test -s "$BACKUP_DIR/$1"' sh "$backup_name" < /dev/null >/dev/null 2>&1 || size_status=$?
if [ "$size_status" -ne 0 ]; then
  die 4 "pre-upgrade backup is empty; aborting before migration (backup: $BACKUP_DIR/$backup_name)"
fi

# 2. Migrate from the new backend image, exactly the contract the release docs use.
migrate_status=0
migrate_out=$(compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend < /dev/null 2>&1) || migrate_status=$?
if [ "$migrate_status" -ne 0 ]; then
  printf '%s\n' "$migrate_out" | redact >&2
  die 5 "migration failed; the pre-upgrade backup is $BACKUP_DIR/$backup_name"
fi

# 3. Recreate only the backend. --no-build guarantees the operator's image is
# used and a dirty working tree is never compiled (D-10).
up_status=0
up_out=$(compose up -d --no-deps --no-build backend < /dev/null 2>&1) || up_status=$?
if [ "$up_status" -ne 0 ]; then
  printf '%s\n' "$up_out" | redact >&2
  die 6 "backend recreate failed; the pre-upgrade backup is $BACKUP_DIR/$backup_name"
fi

# 4. Poll readiness. The health body is dumped on timeout so the operator sees
# whether the database or the process is the problem.
health_url="http://localhost:$PORT/api/health"
last_body=""
health_ok=0
for _ in $(seq 1 "$HEALTH_ATTEMPTS"); do
  if last_body=$(curl -fsS "$health_url" 2>/dev/null); then
    health_ok=1
    break
  fi
  sleep "$HEALTH_INTERVAL"
done
if [ "$health_ok" -ne 1 ]; then
  printf 'last health body: %s\n' "${last_body:-<none>}" >&2
  die 7 "health check did not return 2xx at $health_url; the pre-upgrade backup is $BACKUP_DIR/$backup_name"
fi

# 5. Record the identity the operator needs to roll back (D-11). Only an image
# digest, a filename and a timestamp — never the connection URL (T-12-15).
# Ask the container that is actually running: `compose config --images` ignores
# the service filter and the Compose model has no image for a build-only service
# (T-14-17). `ps -q` is service-scoped; `docker inspect {{.Image}}` is the
# authoritative image id.
container_id=$(compose ps -q backend 2>/dev/null | head -n 1) || container_id=""
if [ -z "$container_id" ]; then
  die 8 "could not resolve the running backend container"
fi
image_id=$(docker inspect --format '{{.Image}}' "$container_id" 2>/dev/null) || image_id=""
image_id=$(docker image inspect --format '{{.Id}}' "$image_id" 2>/dev/null) || image_id="unknown"
timestamp=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

json_escape() {
  printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

if ! printf '{\n  "image": "%s",\n  "preUpgradeBackup": "%s",\n  "timestamp": "%s"\n}\n' \
  "$(json_escape "$image_id")" "$(json_escape "$backup_name")" "$(json_escape "$timestamp")" > "$STATE_FILE"; then
  die 8 "upgrade succeeded but $STATE_FILE could not be written; backup is $BACKUP_DIR/$backup_name"
fi

echo
echo "Upgrade complete. Health is 200 at $health_url."
echo "Pre-upgrade backup: $BACKUP_DIR/$backup_name"
echo "State: $STATE_FILE"
echo
echo "Rollback steps:"
echo "  1. Restore the pre-upgrade backup (runs from any directory with docker-compose.yml):"
echo "     docker compose stop backend"
echo "     docker compose run --rm --no-deps -T -e RESTORE_CONFIRM='$backup_name' \\"
echo "       --entrypoint sh backend /app/scripts/restore-apply.sh '$backup_name'"
echo "     docker compose up -d --no-deps backend"
echo "  2. Deploy the previous image (the upgrade installed $image_id)."
echo "  3. If that release expects an older schema, run its documented migration step."
