#!/usr/bin/env bash
# Regenerate ci/fixtures/previous-release.sql — the frozen previous release dump
# the upgrade-from-fixture CI job migrates forward.
#
# Usage (from anywhere):
#   ./ci/fixtures/generate-previous-release.sh
#
# Needs only Docker. Starts a throwaway postgres:17-alpine on an ephemeral host
# port, seeds 0000 + 0001 plus one user/plan/workout, then dumps it with a fixed
# --restrict-key so regeneration is byte-stable (RESEARCH §7, Pitfall 8). The
# dump is written only after a successful pg_dump; a failure leaves the previous
# fixture untouched.
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
MIGRATIONS_FOLDER="$ROOT/packages/backend/migrations"
OUT="$ROOT/ci/fixtures/previous-release.sql"
PG_USER=cadence_fixture
PG_PASSWORD=cadence_fixture
PG_DB=cadence_fixture

command -v docker >/dev/null 2>&1 || {
  echo "docker CLI not found on PATH" >&2
  exit 2
}

container="cadence-fixture-$$-$RANDOM"
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Docker picks a free host port; we read it back instead of guessing one.
docker run -d --name "$container" \
  -e POSTGRES_USER="$PG_USER" \
  -e POSTGRES_PASSWORD="$PG_PASSWORD" \
  -e POSTGRES_DB="$PG_DB" \
  -p 127.0.0.1::5432 \
  postgres:17-alpine >/dev/null

port=""
for _ in $(seq 1 30); do
  port=$(docker port "$container" 5432/tcp 2>/dev/null | head -n 1 | sed 's/.*://') || port=""
  [ -n "$port" ] && break
  sleep 1
done
[ -n "$port" ] || {
  echo "could not resolve the fixture container's host port" >&2
  exit 1
}

ready=0
for _ in $(seq 1 60); do
  if docker exec "$container" pg_isready -U "$PG_USER" -d "$PG_DB" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
[ "$ready" -eq 1 ] || {
  echo "postgres did not become ready" >&2
  exit 1
}

DATABASE_URL="postgres://$PG_USER:$PG_PASSWORD@127.0.0.1:$port/$PG_DB" \
  MIGRATIONS_FOLDER="$MIGRATIONS_FOLDER" \
  npx tsx "$ROOT/ci/fixtures/generate-previous-release.ts"

# pg_dump defaults to 17.x here, so pass the fixed restrict key explicitly.
docker exec "$container" pg_dump \
  --format=plain \
  --restrict-key=cadencefixture \
  --no-owner \
  --no-privileges \
  -U "$PG_USER" \
  -d "$PG_DB" > "$OUT.tmp"

test -s "$OUT.tmp" || {
  echo "pg_dump produced an empty fixture" >&2
  rm -f "$OUT.tmp"
  exit 1
}
mv "$OUT.tmp" "$OUT"

echo "wrote $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)"
