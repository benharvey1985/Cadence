---
phase: 11-deployment-hardening
fixed_at: 2026-12-03T15:35:00Z
review_path: .planning/phases/11-deployment-hardening/11-REVIEW.md
iteration: 1
findings_in_scope: 10
fixed: 10
skipped: 0
status: all_fixed
---

# Phase 11: Code Review Fix Report

**Fixed at:** 2026-12-03T15:35:00Z
**Source review:** `.planning/phases/11-deployment-hardening/11-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope: 10 (2 Critical, 8 Warning)
- Fixed: 10
- Skipped: 0

## Fixed Issues

### CR-02 / WR-03 / WR-04: `createBackup` shell injection, event-loop block, failed-dump residue

**Files modified:** `packages/backend/src/services/admin.service.ts`, `packages/backend/src/tests/admin-backup.test.ts`
**Commit:** `f44a8d4`
**Applied fix:** Replaced `execSync("pg_dump \"$DATABASE_URL\" > file 2>/dev/null")` with an async `spawn('pg_dump', ['--no-password', env.DATABASE_URL])` helper. The connection string is now an argv element, so `$`, `"`, and `$(...)` in a password can neither expand nor execute. stdout is piped to `<filename>.tmp`; the temp file is renamed to `cadence-backup-*.sql` only when `pg_dump` exits 0 and `unlink`ed on any failure, so `listBackups()` can no longer present a partial dump as restorable. stderr is captured (8 KB cap) and returned as `500 BACKUP_FAILED` with the connection string redacted; the endpoint now returns `{ jobId, filename }` only after a successful dump. Timeout is still bounded at 300 s. Added `admin-backup.test.ts` covering rename-on-success and temp-file cleanup + stderr surfacing on failure.

### CR-01 / WR-08: `.env.example` shipped working credentials; unencoded `DB_PASSWORD` in `DATABASE_URL`

**Files modified:** `.env.example`, `README.md`, `docs/GETTING-STARTED.md`, `docs/DEVELOPMENT.md`
**Commit:** `0859fd5`
**Applied fix:** `JWT_SECRET` was already empty (kept). `DB_PASSWORD=` is now empty, so Compose's `${DB_PASSWORD:?error}` fails closed. `DATABASE_URL` is commented out with a placeholder password, so a direct `npm run dev` fails Zod validation until the operator supplies it (Compose builds its own). Added `openssl rand -hex 24` guidance (hex needs no URL encoding, addressing WR-08) and updated every `cp .env.example .env` path to say the secrets must be generated first. Verified: `DB_PASSWORD= docker compose config` exits 1 with `required variable DB_PASSWORD is missing a value`.

### WR-01: Postgres published on every host interface

**Files modified:** `docker-compose.yml`
**Commit:** `5311ff8`
**Applied fix:** Port mapping is now `127.0.0.1:5432:5432` with a comment noting the backend uses the Compose network and the mapping can be removed entirely. Verified via `docker compose config --format json` that `host_ip` is `127.0.0.1`.

### WR-05: `BACKUP_DIR` accepted empty/relative paths

**Files modified:** `packages/backend/src/config/env.ts`
**Commit:** `24c449d`
**Applied fix:** `BACKUP_DIR` is validated with `.startsWith('/', 'BACKUP_DIR must be an absolute path')` before the default, so a relative or empty value exits startup instead of writing backups into the container layer.

### WR-02: Readiness hung on unreachable-but-not-refusing Postgres

**Files modified:** `packages/backend/src/db/index.ts`
**Commit:** `24c449d`
**Applied fix:** Added `connectionTimeoutMillis: 5000` to the pool, bounding connection acquisition so `/api/health` returns 503 instead of hanging on a blackholed or saturated database.

### WR-06: Cron example wrote to a host path that no longer exists

**Files modified:** `docs/DEPLOYMENT.md`
**Commit:** `ab69dcc`
**Applied fix:** Replaced the `/var/backups/cadence` host redirect with `mkdir -p ./backups` plus a `$POSTGRES_USER`/`$POSTGRES_DB` `pg_dump` redirected to `./backups/...`, and noted that `/var/backups/cadence` is now inside the named volume. Same commit corrects the backup-mechanics text for WR-03/WR-04 (async, temp+rename, error surfacing, `{jobId, filename}`) and the monitoring note that claimed a backup blocks the event loop.

### WR-07: CI compose contract did not assert the phase invariants

**Files modified:** `.github/workflows/ci.yml`
**Commit:** `3f28e74`
**Applied fix:** Resolved config now asserts `services.backend.volumes[cadence_backups].target === services.backend.environment.BACKUP_DIR`, and a second `docker compose config --services` (no profile) asserts `backend` is present and `web` is absent. Verified locally: contract passes (`target`/`BACKUP_DIR` both `/var/backups/cadence`), default services are exactly `db` and `backend`.

### Documentation alignment

**Files modified:** `docs/CONFIGURATION.md` (`398b1f2`), `docs/DEPLOYMENT.md` (`ab69dcc`)
**Applied fix:** Configuration reference updated for the loopback port, the 5 s connect timeout, absolute `BACKUP_DIR`, and the generate-your-own-secrets template. Deployment guide updated for generated quick-deploy secrets, the async/atomic backup mechanism, and the host-side cron path. These files carry doc text for several findings, so they land as two coherent doc commits rather than one commit per finding (the same file cannot be split across commits without partial staging).

## Skipped Issues

None.

## Verification

- `npm run typecheck` → exit 0
- `npm test` → exit 0 (32 files passed, 4 skipped; 520 tests passed, 49 skipped)
- `npx vitest run src/tests/admin-backup.test.ts src/tests/health.test.ts src/tests/db-pool.test.ts` → exit 0 (5 tests)
- `DB_PASSWORD= JWT_SECRET=<32 chars> docker compose config` → exit 1 (fail-closed placeholder)
- `docker compose --profile dev config --format json` + contract script → `compose contract ok`
- `docker compose config --services` → `db`, `backend` only

Preserved invariants: default stack is `db` + `backend` (web behind `dev`), `BACKUP_DIR` still equals the `cadence_backups` target, image still runs as UID 1001, `/api/health` still returns 200/503 with the same envelope.

**Note for human verification:** the `createBackup` change (CR-02/WR-03/WR-04) is a logic refactor. Tests cover the success and failure branches, but the spawn/pipeline/rename ordering should be eyeballed against a real `pg_dump` failure (e.g. bad password) before release.

---

_Fixed: 2026-12-03T15:35:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
