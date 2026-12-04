---
phase: 12-ops-observability
plan: 04
subsystem: infra
tags: [bash, postgres, psql, pg_dump, restore, docker-compose, vitest, maintenance]

requires:
  - phase: 11-deployment-hardening
    provides: single production image with postgresql-client, BACKUP_DIR volume, /api/health readiness contract
  - phase: 12-ops-observability
    provides: validateBackupForRestore and the maintenance flag (plan 01), so the script's post-check can rely on the health and maintenance contract
provides:
  - scripts/restore.sh — the single apply path with snapshot, typed confirmation, backend eviction and one transaction
  - scripts/lib/common.sh — shared root resolution, die(), require_docker, compose(), redact()
  - scripts/sql/restore-apply.sql and scripts/sql/terminate-backends.sql — the exact SQL the script and the integration test execute
  - spawn-based exit-code contract tests (fake docker + fake curl) and a RUN_DB_TESTS=1 integration suite
affects: [12-07 docs/DEPLOYMENT.md restore section, scripts/upgrade.sh reusing common.sh, CI upgrade job]

actuals:
  tokens: 9153
  tasks: 3
  commits: 4
  plan_head_before: 6add6105e9af4ca2f4f0bb6ec9b7b6e8b0d8db54
  plan_head_after: 2acad0221ca76104250d495671cb6738a5f4d234

tech-stack:
  added: []
  patterns:
    - "One `compose run --rm --no-deps -T --entrypoint sh backend -c` per phase, with the SQL passed as argv so the URL only ever expands inside the container"
    - "Every failure before the transaction exits from a documented code; the transaction is psql --single-transaction -c … -f <file>"
    - "Phase-scoped test clients: end a connection before the backend-termination step and open a new one afterwards"

key-files:
  created:
    - scripts/restore.sh
    - scripts/lib/common.sh
    - scripts/sql/restore-apply.sql
    - scripts/sql/terminate-backends.sql
    - packages/backend/src/tests/restore-script.test.ts
    - packages/backend/src/tests/restore.integration.test.ts
  modified: []

key-decisions:
  - "The dump is applied with `-f \"$BACKUP_DIR/$filename\"` inside the container, not stdin: `--single-transaction` is only honoured with -c/-f, and the file path is already validated there"
  - "Backend eviction runs outside the transaction and `SET lock_timeout = 30000` runs inside it, so a racing connection aborts with a rollback instead of hanging on ACCESS EXCLUSIVE"
  - "The pre-restore snapshot is `cadence-backup-prerestore-<UTC>.sql` so listBackups() and the restore picker see it"
  - "Every one-off container call gets `< /dev/null`, because real docker consumes the stdin it inherits and would otherwise eat the typed confirmation"
  - "The snapshot's mtime and the live newest workout are printed as epochs plus the workout's ISO text; comparing epochs avoids relying on host date(1) dialect"

patterns-established:
  - "Host scripts: usage checks (exit 2) before require_docker, then one documented exit code per phase"
  - "Container calls carry no host-expanded secrets; captured stderr is piped through redact() before display"
  - "Script tests use a fake docker + fake curl on PATH and assert the argv, never a real daemon"

requirements-completed: [OPS-01]

coverage:
  - id: D1
    description: "The happy path emits the documented apply argv: --single-transaction, ON_ERROR_STOP=1, SET lock_timeout, pg_terminate_backend, both DROP SCHEMA statements, -f and the filename"
    requirement: "OPS-01"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/restore-script.test.ts#applies the documented argv and takes a snapshot on the happy path"
        status: pass
    human_judgment: false
  - id: D2
    description: "Every failure is distinguishable and precedes the apply: 2 usage/traversal, 3 validation, 4 snapshot failed or empty, 5 confirmation mismatch, 6 psql failure with redacted stderr, 7 empty users or unhealthy probe"
    requirement: "OPS-01"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/restore-script.test.ts#exits 3 and never applies / exits 4 / exits 5 / exits 6 / exits 7"
        status: pass
    human_judgment: false
  - id: D3
    description: "A real plain dump restores over the live schema — public and drizzle dropped and recreated, the ledger kept, and public owned by the connecting role"
    requirement: "OPS-01"
    verification:
      - kind: integration
        ref: "RUN_DB_TESTS=1 npx vitest run src/tests/restore.integration.test.ts#restores a plain dump over the live schema, including the drizzle ledger"
        status: unknown
    human_judgment: true
    rationale: "The gated suite skips on this host (no psql/pg_dump on PATH) with a named reason. The same SQL files were exercised manually against postgres:17-alpine 17.12 and passed, but no automated run of this suite exists on this machine — verify in CI or cadence-backend:ci."
  - id: D4
    description: "A truncated dump rolls back completely: pre-existing rows, the marker row and the ledger are unchanged (SC4)"
    requirement: "OPS-01"
    verification:
      - kind: integration
        ref: "RUN_DB_TESTS=1 npx vitest run src/tests/restore.integration.test.ts#rolls back completely when the dump is truncated mid-file"
        status: unknown
    human_judgment: true
    rationale: "Same host-client gate as D3; the manual run against 17.12 exited psql with 3 and left every row in place."
  - id: D5
    description: "The app boots against the restored database and serves a seeded plan through GET /api/plans (SC1)"
    requirement: "OPS-01"
    verification:
      - kind: integration
        ref: "RUN_DB_TESTS=1 npx vitest run src/tests/restore.integration.test.ts#boots the app against the restored database and serves a seeded plan"
        status: unknown
    human_judgment: true
    rationale: "Same host-client gate; needs a real PG17 plus a compatible client to run (CI or cadence-backend:ci)."
  - id: D6
    description: "The script runs end-to-end against a real Compose stack: volume-mounted snapshot, typed confirmation, atomic apply, post-checks and exit 0"
    requirement: "OPS-01"
    verification:
      - kind: manual_procedural
        ref: "./scripts/restore.sh cadence-backup-manual-e2e.sql (real docker, PORT=3199) -> exit 0, health 200, users 22, ledger 5"
        status: pass
    human_judgment: false

# Metrics
duration: 10min
completed: 2026-12-03
status: complete
---

# Phase 12 Plan 04: Host restore script with snapshot, typed confirmation and atomic apply Summary

**`scripts/restore.sh` is the single apply path: it validates in-container, writes a mandatory pre-restore snapshot, requires the exact filename on stdin, evicts other backends, then drops `public` + `drizzle` and replays the dump inside one `psql --single-transaction … -f` transaction.**

## Performance

- **Duration:** 10 min
- **Started:** 2026-12-03T18:53:00Z
- **Completed:** 2026-12-03T19:04:30Z
- **Tasks:** 3
- **Files modified:** 6 (6 created)

## Accomplishments

- `scripts/restore.sh` implements the whole safety ladder with documented exit codes: 2 usage/traversal, 3 validation, 4 snapshot, 5 confirmation, 6 psql, 7 post-check. Nothing before step 6 can touch the live schema, and step 6 is a single transaction.
- Validation runs where the volume is mounted: `-f`, `-s`, the `PostgreSQL database dump` banner and the 256-byte `PostgreSQL database dump complete` tail sentinel, so a truncated dump is rejected before the snapshot.
- The snapshot is written as `cadence-backup-prerestore-<UTC>.sql` into `BACKUP_DIR`, so `listBackups()` sees the undo path that D-05 depends on, and a zero-byte snapshot aborts with 4 before psql runs.
- The apply call passes the SQL as argv and lets the container expand `$DATABASE_URL`, keeping the URL off host `ps`; captured stderr goes through `redact()`.
- `restore-script.test.ts` proves ten cases with a fake `docker` and fake `curl` on `PATH`: no daemon, no database, no network — including that no failure branch reaches the apply call.
- `restore.integration.test.ts` (gated by `RUN_DB_TESTS=1`) restores a real dump including the ledger, proves a truncated dump rolls back untouched, and boots the app against the restored database to serve a seeded plan through `GET /api/plans`.

## Task Commits

Each task was committed atomically:

1. **Task 1: restore.sh happy path with snapshot, confirmation, atomic apply** - `2a7f43b` (feat)
2. **Task 2: Exit-code contract via spawned script with a fake docker** - `96a3f64` (test)
3. **Task 3: Integration proof of restore, atomic failure, and app-served restored data** - `ee05361` (test)
4. **Fix: reserve stdin for the typed confirmation** - `2acad02` (fix)

**Plan metadata:** see the `docs(12-04)` commit that follows this file.

## Files Created/Modified

- `scripts/restore.sh` - the apply path: usage, validation, snapshot, stats, confirmation, terminate+apply, post-check, migration hint
- `scripts/lib/common.sh` - `ROOT`, `die`, `require_docker`, `compose`, `redact`
- `scripts/sql/restore-apply.sql` - `DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;`
- `scripts/sql/terminate-backends.sql` - `pg_terminate_backend` for other client backends on the current database
- `packages/backend/src/tests/restore-script.test.ts` - 10 spawn cases against fake docker/curl
- `packages/backend/src/tests/restore.integration.test.ts` - gated PG17 restore, rollback and app-served-data proofs

## Decisions Made

- The dump is applied with `-f "$BACKUP_DIR/$filename"` rather than `-f -` on stdin: `--single-transaction` is only honoured with `-c`/`-f`, and the path was already validated inside the container.
- `pg_terminate_backend` runs outside the transaction (a backend that connects after us cannot be evicted from inside it) and `SET lock_timeout = 30000` runs as the first `-c` inside it, so a racing connection becomes a rollout rather than a hang.
- Sizes/mtimes are printed as epoch seconds and the newest workout as ISO text from psql; comparing epochs avoids depending on `date -d` vs `date -r` between host OSes.
- The integration suite sets `application_name` per phase client, which makes a dead-connection failure name its phase instead of looking like a flake.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `common.sh` resolved `ROOT` one level too high**
- **Found during:** Task 2 (first spawn run; `cat scripts/scripts/sql/restore-apply.sql` failed)
- **Issue:** `ROOT` was computed as `dirname(common.sh)/..`, which is `scripts/`, not the repo root; every `$ROOT/scripts/...` path was doubled.
- **Fix:** `ROOT="$(cd -- "$COMMON_DIR/../.." && pwd)"`.
- **Files modified:** `scripts/lib/common.sh`
- **Verification:** happy-path spawn test exits 0 and the real script reads both SQL files.
- **Committed in:** `96a3f64` (Task 2 commit)

**2. [Rule 1 - Bug] `import.meta` is rejected by the backend's CommonJS tsconfig**
- **Found during:** Task 3 (`npm run typecheck` — TS1343 in both new test files)
- **Issue:** The research pattern `new URL('../../../../scripts/restore.sh', import.meta.url)` typechecks only under an ES module target; `packages/backend` compiles as CommonJS.
- **Fix:** Resolve the repo root from `defaultMigrationsFolder()` (`packages/backend/migrations` → `../..`), which works under vitest's `__dirname` shim and under `tsc`.
- **Files modified:** `packages/backend/src/tests/restore-script.test.ts`, `packages/backend/src/tests/restore.integration.test.ts`
- **Verification:** `npm run typecheck` exit 0; both suites still pass.
- **Committed in:** `ee05361` (Task 3 commit)

**3. [Rule 1 - Bug] Real `docker compose run` consumed the piped confirmation**
- **Found during:** the plan's manual end-to-end run — the script printed "confirmation did not match" and exited 5 on a correct filename
- **Issue:** `docker compose run -T` still inherits stdin, so the validation/dump/stats calls swallowed the piped filename before `read -r` ran. The fake docker did not consume stdin, so the spawn tests could not see it.
- **Fix:** every one-off container call now gets `< /dev/null`; the fake docker now drains stdin too, so removing the redirect fails four tests.
- **Files modified:** `scripts/restore.sh`, `packages/backend/src/tests/restore-script.test.ts`
- **Verification:** real end-to-end run exits 0; with the redirects removed the spawn suite fails 4/10.
- **Committed in:** `2acad02`

---

**Total deviations:** 3 auto-fixed (1 blocking, 2 bugs).
**Impact on plan:** No scope change. Deviation 3 was the difference between a script that works in tests and one that works against a real daemon.

## Issues Encountered

- This host has no `psql`/`pg_dump`, so the gated integration suite skips with the named reason `restore integration: psql not found on PATH — run this suite in cadence-backend:ci …` instead of failing with ENOENT. To keep the plan's proof real, the exact SQL files were exercised manually against the running `postgres:17-alpine` (17.12) container: a dump was replayed into a database that already had `drizzle` and a marker table — restore succeeded (`users=22`, `ledger=5`, marker gone, `public` owned by the connecting role), and a dump truncated inside the first `CREATE TABLE` made psql exit 3 with every row and the ledger unchanged.
- The manual end-to-end run needed a host port that was free: `3000` is occupied by another node process on this machine, so the Compose backend and the script used `PORT=3199`. The backend container started for the run was stopped afterwards and the fixture/snapshot files removed from `BACKUP_DIR`.
- `docker compose build backend` created the `cadence-backend` image for the end-to-end run; it is left in place for the next Compose invocation.

## Verification

| Command | Result |
|---|---|
| `bash -n scripts/restore.sh scripts/lib/common.sh` | exit 0 |
| `grep -v '^#' scripts/restore.sh \| grep -q -- '--single-transaction'` (and `ON_ERROR_STOP=1`, `DROP SCHEMA IF EXISTS drizzle CASCADE`) | all present |
| `cd packages/backend && npx vitest run src/tests/restore-script.test.ts` | 10 passed |
| `RUN_DB_TESTS=1 DATABASE_URL=… npx vitest run src/tests/restore.integration.test.ts` | 3 skipped, each with `psql not found on PATH — … cadence-backend:ci` |
| Manual PG17.12 proof: `docker exec … pg_dump --format=plain --restrict-key=cadencetest` → `psql -c <terminate> ` → `psql --single-transaction -c 'SET lock_timeout = 30000' -c <restore-apply> -f -` | exit 0; `users=22`, `ledger=5`, pre-created `drizzle` replaced, marker table dropped, `public` owned by `current_user` |
| Manual atomicity proof: same apply with a dump truncated inside `CREATE TABLE` | psql exit 3; `users=23` (marker still there), `ledger=5` |
| `PORT=3199 ./scripts/restore.sh cadence-backup-manual-e2e.sql` (real docker, piped filename) | exit 0; snapshot written; health 200; `users=22`, `ledger=5` |
| `cd packages/backend && npx vitest run` | 561 passed / 52 skipped (43 files) |
| `cd packages/backend && npm run typecheck` | exit 0 |

## Threat Surface Scan

- T-12-10 (filename → shell): filename is argv only, rejected on `/`, `.`, `..`, and never interpolated; the apply path uses `-f "$BACKUP_DIR/$3"` with `$3` already validated.
- T-12-11 (restore without undo): snapshot written and size-checked before psql; `--single-transaction` + `ON_ERROR_STOP=1` proven to roll back a truncated dump.
- T-12-12 (URL disclosure): the URL expands only inside the container; script output contains filename, size, mtime and epochs; captured stderr is redacted.
- T-12-13 (malicious/truncated dump): only files under `BACKUP_DIR`, header + tail sentinel, typed filename.
- T-12-SC: no dependency added — bash plus the image's `psql`/`pg_dump`.
- No new network endpoint, auth path or schema was introduced by this plan.

## User Setup Required

None - the script uses the Compose service's own environment and volume; no new configuration key.

## Next Phase Readiness

- `scripts/upgrade.sh` (a later plan) can source `scripts/lib/common.sh` for the same root/die/redact conventions.
- Plan 12-07 owns the docs: `docs/DEPLOYMENT.md` "Restoring a backup" must be replaced with `./scripts/restore.sh <filename>` (no second copy of the psql command), and should mention the narrow read-error window during the apply and the `cadence.log.1` access line.
- The integration suite is the CI-side proof of D3/D4/D5; it needs `cadence-backend:ci` (or any host with a 17.6+ client) to run.

---
*Phase: 12-ops-observability*
*Completed: 2026-12-03*

## Self-Check: PASSED

- All 6 created files exist on disk
- All 4 commits (2a7f43b, 96a3f64, ee05361, 2acad02) are ancestors of HEAD
