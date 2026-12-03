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

# Replace any postgres:// or postgresql:// URL on stdin so captured stderr can be
# shown without leaking credentials (T-12-12).
redact() {
  sed -E 's#postgres(ql)?://[^[:space:]]+#[redacted-url]#g'
}
