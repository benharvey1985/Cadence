#!/bin/sh
# Apply a backup from inside a one-off container (OPS-04, W9).
#
# This is the destructive half of the restore and the only place it runs: the
# host stops the backend first, then `docker compose run --rm --no-deps` starts
# this script with the database URL. It deliberately uses no docker, no compose,
# no curl and no TTY — none of them exist in a one-off container.
#
# Host-side prompts live in scripts/restore.sh; the prepared command emitted by
# the admin API calls this file directly at /app/scripts/restore-apply.sh.
#
# Exit codes: 2 usage, 3 validation, 4 snapshot, 5 confirmation, 6 psql, 7 post-check.
set -eu

SCRIPT_DIR=$(cd -- "$(dirname -- "$0")" && pwd)
BACKUP_DIR="${BACKUP_DIR:-/var/backups/cadence}"
APPLY_SQL="$SCRIPT_DIR/sql/restore-apply.sql"
TERMINATE_SQL="$SCRIPT_DIR/sql/terminate-backends.sql"
COUNT_USERS_SQL='SELECT count(*) FROM users'
LOCK_TIMEOUT_MS="${RESTORE_LOCK_TIMEOUT_MS:-30000}"

die() {
  code="$1"
  shift
  printf '%s\n' "$*" >&2
  exit "$code"
}

# 1. Exactly one plain filename. The admin API already rejects paths (D-06);
# this is the defence that holds even when the file is called by hand.
if [ "$#" -ne 1 ]; then
  die 2 "usage: restore-apply.sh <backup-filename>   (a file inside $BACKUP_DIR)"
fi
filename="$1"
case "$filename" in
  '' | . | ..) die 2 "invalid backup filename: '$filename'" ;;
  */*) die 2 "invalid backup filename: '$filename' (must not contain '/')" ;;
esac

# 2. Confirmation is an environment value compared exactly, never shell syntax
# (T-14-18). The host prompts the operator and passes the typed value through.
if [ "${RESTORE_CONFIRM:-}" != "$filename" ]; then
  die 5 "RESTORE_CONFIRM did not match '$filename'; database unchanged"
fi

file="$BACKUP_DIR/$filename"

# 3. Validate in place: a header-only check cannot detect truncation, so the
# trailing completion sentinel is required too.
[ -f "$file" ] || die 3 "backup not found: $filename (database unchanged)"
[ -s "$file" ] || die 3 "backup is empty: $filename (database unchanged)"
head -c 64 "$file" | grep -q 'PostgreSQL database dump' ||
  die 3 "not a pg_dump plain-SQL dump: $filename (database unchanged)"
tail -c 256 "$file" | grep -q 'PostgreSQL database dump complete' ||
  die 3 "dump is truncated (no completion sentinel): $filename (database unchanged)"

# Read the dump's own row count before anything destructive, so a legitimately
# empty instance restores cleanly instead of failing the post-check (WR-06).
expected_users=$(awk '/^COPY public[.]users /{b=1;next} b && $0=="\\."{b=0} b{n++} END{print n+0}' "$file") ||
  die 3 "could not read the users row count from $filename; database unchanged"
case "$expected_users" in
  '' | *[!0-9]*) die 3 "could not read the users row count from $filename; database unchanged" ;;
esac

# 4. Mandatory pre-restore snapshot into the mounted BACKUP_DIR. `listBackups()`
# only shows cadence-backup-*.sql, so the name matches it.
snapshot_name="cadence-backup-prerestore-$(date -u +%Y%m%dT%H%M%SZ).sql"
snapshot="$BACKUP_DIR/$snapshot_name"
if ! (umask 077 && pg_dump --no-password "$DATABASE_URL" > "$snapshot"); then
  die 4 "pre-restore snapshot failed; database unchanged (snapshot: $snapshot_name)"
fi
[ -s "$snapshot" ] || die 4 "pre-restore snapshot is empty; database unchanged (snapshot: $snapshot_name)"

# 5. Evict other client backends outside the transaction: DROP SCHEMA takes
# ACCESS EXCLUSIVE locks, so a reconnecting pool would otherwise block it.
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f "$TERMINATE_SQL" >/dev/null ||
  die 6 "could not terminate other backends; database unchanged"

# 6. One transaction: lock_timeout so a racing connection fails cleanly instead
# of hanging, then drop both schemas and replay the dump.
if ! psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 --single-transaction \
  -c "SET lock_timeout = $LOCK_TIMEOUT_MS" -f "$APPLY_SQL" -f "$file"; then
  die 6 "restore failed and was rolled back; database unchanged"
fi

# 7. Post-check against the dump's own count. A valid empty dump (0) passes.
row_count=$(psql "$DATABASE_URL" -X -tAc "$COUNT_USERS_SQL" 2>/dev/null) ||
  die 7 'post-restore check failed: could not count users'
row_count=$(printf '%s' "$row_count" | tr -d '[:space:]')
case "$row_count" in
  '' | *[!0-9]*) die 7 'post-restore check failed: could not count users' ;;
esac
if [ "$row_count" -lt "$expected_users" ]; then
  die 7 "post-restore check failed: users table has $row_count rows, the dump contains $expected_users"
fi

echo "Restore complete: $filename (pre-restore snapshot: $snapshot_name)"
