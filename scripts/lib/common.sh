#!/usr/bin/env bash
# Shared helpers for the host-side operator scripts. Source it, never execute it.
set -euo pipefail

COMMON_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# scripts/lib -> scripts -> repo root, which is also the Compose project directory.
ROOT="$(cd -- "$COMMON_DIR/../.." && pwd)"

die() {
  local code="$1"
  shift
  printf '%s\n' "$*" >&2
  exit "$code"
}

require_docker() {
  command -v docker >/dev/null 2>&1 ||
    die 2 'docker CLI not found on PATH; install Docker Engine with the Compose plugin'
}

compose() {
  docker compose -f "$ROOT/docker-compose.yml" "$@"
}

# The Compose file is the source of truth for these: BACKUP_DIR and LOG_DIR are
# both container env and volume mount targets, and PORT is the host port Compose
# publishes, so a shell-only value can silently diverge from what is mounted
# (CR-02). Load .env the way Compose does, with an already-exported value
# winning — Compose's own precedence.
load_compose_env() {
  local file="$ROOT/.env" line key value
  [ -f "$file" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in '' | '#'*) continue ;; esac
    case "$line" in *=*) ;; *) continue ;; esac
    key=${line%%=*}
    key=${key#"${key%%[![:space:]]*}"}
    key=${key#export }
    key=${key%"${key##*[![:space:]]}"}
    value=${line#*=}
    case "$value" in
      '"'*'"') value=${value#\"}; value=${value%\"} ;;
      "'"*"'") value=${value#\'}; value=${value%\'} ;;
    esac
    case "$key" in
      '' | [0-9]* | *[!A-Za-z0-9_]*) continue ;;
    esac
    if [ -z "${!key+x}" ]; then
      printf -v "$key" '%s' "$value"
      export "$key"
    fi
  done < "$file"
}

# A one-off `compose run --rm` container's filesystem is thrown away, so a
# snapshot is only a rollback path if it lands in the mounted volume. Writing to
# a plain directory that exists inside the image looks like success and is then
# deleted with the container. Prove persistence across two containers (CR-02).
require_persistent_backup_dir() {
  local probe=".cadence-backup-probe.$$"
  local seen
  compose run --rm --no-deps -T --entrypoint sh backend \
    -c 'touch "$BACKUP_DIR/$1"' sh "$probe" < /dev/null >/dev/null 2>&1 ||
    die 4 "cannot write BACKUP_DIR=${BACKUP_DIR:-<unset>} in a one-off container; database unchanged"
  seen=$(compose run --rm --no-deps -T --entrypoint sh backend \
    -c 'test -f "$BACKUP_DIR/$1" && echo yes' sh "$probe" < /dev/null 2>/dev/null) || true
  compose run --rm --no-deps -T --entrypoint sh backend \
    -c 'rm -f "$BACKUP_DIR/$1"' sh "$probe" < /dev/null >/dev/null 2>&1 || true
  [ "$seen" = "yes" ] ||
    die 4 "BACKUP_DIR=${BACKUP_DIR:-<unset>} is not a mounted volume: a snapshot there would be deleted with the --rm container (check BACKUP_DIR in .env); database unchanged"
}

# Replace any postgres:// or postgresql:// URL on stdin so captured stderr can be
# shown without leaking credentials (T-12-12).
redact() {
  sed -E 's#postgres(ql)?://[^[:space:]]+#[redacted-url]#g'
}
