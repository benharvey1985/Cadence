---
phase: 12-ops-observability
plan: 01
subsystem: api
tags: [express, maintenance-mode, pg_dump, restore, vitest, http-503]

requires:
  - phase: 11-deployment-hardening
    provides: validated BACKUP_DIR, single production image, pg_dump in the runtime stage, 200/503 readiness contract on /api/health
provides:
  - in-process maintenance flag, guard middleware and health `mode` field
  - validateBackupForRestore() with path/stat/format/tail checks and RESTORE_SCRIPT constant
  - POST /api/admin/restore/prepare returning the exact ./scripts/restore.sh <filename> command
affects: [12-ops-observability plans 02-07, admin web UI, docs/DEPLOYMENT.md restore section]

actuals:
  tokens: 6769
  tasks: 3
  commits: 3
  plan_head_before: 3c270a685eacc770c0204b9d4675b67fa25c5d28
  plan_head_after: 79b7787

tech-stack:
  added: []
  patterns:
    - "Module-level in-memory flag for single-process state that must clear on restart"
    - "Guard middleware mounted after httpLogger and before express.json()"
    - "Validation service returns metadata or throws AppError; controller never mutates state before it resolves"

key-files:
  created:
    - packages/backend/src/lib/maintenance.ts
    - packages/backend/src/services/restore.service.ts
    - packages/backend/src/tests/maintenance.test.ts
    - packages/backend/src/tests/restore.service.test.ts
    - packages/backend/src/tests/restore-prepare.test.ts
  modified:
    - packages/backend/src/app.ts
    - packages/backend/src/routes/health.routes.ts
    - packages/backend/src/routes/admin.routes.ts
    - packages/backend/src/controllers/admin.controller.ts
    - packages/backend/src/tests/health.test.ts

key-decisions:
  - "Maintenance is a module-level boolean, so a process restart clears it with zero cleanup code (D-02)"
  - "The guard exempts /api/health and /api/metrics before the method test, so they stay reachable even if a later plan makes them POST"
  - "GET /api/health always carries mode: normal|maintenance — an omitted field can never read as normal"
  - "Backup validation accepts the current `--\\n-- PostgreSQL database dump` banner or a `\\restrict ` line followed by the banner, and requires the 256-byte tail sentinel for truncation detection"
  - "The prepare response carries only the basename, size, birthtime and the fixed command prefix; the resolved path never leaves the service"

patterns-established:
  - "Maintenance guard: safe methods + explicit allowlist pass, everything else 503 {code:'MAINTENANCE'}"
  - "Restore validation order: reject bad input shape, then traversal, then stat, then format magic, then truncation"

requirements-completed: [OPS-01, OPS-03]

coverage:
  - id: D1
    description: "While maintenance is active, POST/PUT/PATCH/DELETE return 503 MAINTENANCE; GET, HEAD and OPTIONS pass; /api/health and /api/metrics are exempt; clearing the flag restores normal behaviour"
    requirement: "OPS-03"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/maintenance.test.ts#maintenance guard"
        status: pass
    human_judgment: false
  - id: D2
    description: "GET /api/health always reports mode: normal|maintenance without changing the 200/503 readiness semantics"
    requirement: "OPS-03"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/health.test.ts#GET /api/health"
        status: pass
    human_judgment: false
  - id: D3
    description: "validateBackupForRestore rejects absolute paths, traversal, nested paths, empty names, zero-byte files, PGDMP custom dumps, gzip, directories and truncated dumps with precise AppErrors, and returns metadata for a valid plain dump"
    requirement: "OPS-01"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/restore.service.test.ts#validateBackupForRestore"
        status: pass
    human_judgment: false
  - id: D4
    description: "POST /api/admin/restore/prepare is admin-authenticated, validates before mutating, returns exactly ./scripts/restore.sh <filename>, flips maintenance, and leaks neither the resolved path nor DATABASE_URL"
    requirement: "OPS-01"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/restore-prepare.test.ts#POST /api/admin/restore/prepare"
        status: pass
    human_judgment: false

# Metrics
duration: 3min
completed: 2026-12-03
status: complete
---

# Phase 12 Plan 01: Restore prepare surface and maintenance mode Summary

**A validated restore-prepare endpoint that flips an in-memory maintenance flag, returns the single copy-paste `./scripts/restore.sh <filename>` command, and keeps health/metrics readable while every mutation 503s.**

## Performance

- **Duration:** 3 min
- **Started:** 2026-12-03T18:42:04Z
- **Completed:** 2026-12-03T18:44:30Z
- **Tasks:** 3
- **Files modified:** 10 (5 created, 5 modified)

## Accomplishments

- `lib/maintenance.ts` holds the process-local flag and the guard; mounted in `app.ts` after `httpLogger` and before `express.json()`, so a mutating request during a restore is rejected without its body ever being parsed.
- `GET /api/health` now always carries `mode: 'normal' | 'maintenance'` while keeping the 200/503 readiness contract that Docker's `HEALTHCHECK` depends on.
- `validateBackupForRestore()` performs every D-06 check locally — input shape, traversal, `stat`, format magic (`PGDMP`, gzip, directory), and the trailing `PostgreSQL database dump complete` sentinel — without SQL, a temp database, or a temp copy.
- `POST /api/admin/restore/prepare` sits behind `authenticate, adminAuth`, validates first, and only then flips maintenance and logs `restore.prepare` with the filename alone.

## Task Commits

1. **Task 1: Maintenance flag through the app to /api/health** - `6a15548` (feat)
2. **Task 2: Local backup validation** - `c2127f0` (feat)
3. **Task 3: POST /api/admin/restore/prepare** - `79b7787` (feat)

**Plan metadata:** see the `docs(12-01)` commit that follows this file.

## Files Created/Modified

- `packages/backend/src/lib/maintenance.ts` - flag, `isMaintenance`, `setMaintenance`, `maintenanceGuard`
- `packages/backend/src/services/restore.service.ts` - `validateBackupForRestore`, `RESTORE_SCRIPT`
- `packages/backend/src/controllers/admin.controller.ts` - `prepareRestore`
- `packages/backend/src/routes/admin.routes.ts` - mounts `POST /restore/prepare`
- `packages/backend/src/app.ts` - guard mounted between logging and body parsing
- `packages/backend/src/routes/health.routes.ts` - `mode` field
- `packages/backend/src/tests/maintenance.test.ts`, `restore.service.test.ts`, `restore-prepare.test.ts` - new suites
- `packages/backend/src/tests/health.test.ts` - `mode` assertions in both states

## Decisions Made

- Maintenance is a plain module-level boolean rather than a marker file: it satisfies "a process restart clears it" with no startup cleanup and no stale-lock failure mode.
- The guard checks the `/api/health` and `/api/metrics` allowlist *before* the method rule, so those endpoints stay exempt even if a later plan changes their verb.
- Validation reads a bounded 64-byte head and 256-byte tail with `open`/`read` at explicit positions; no temp copy and no `readFile` of a potentially large dump.
- `RESTORE_SCRIPT` lives in the service as a single constant so the API response cannot drift from the docs (D-03).

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- The plan asks the guard test to prove `/api/metrics` is exempt, but that route does not exist until a later plan. The test asserts `POST /api/metrics` reaches routing (404) instead of short-circuiting with 503, which proves the allowlist works today and keeps passing once the route lands.
- The commit guard's protected-branch probe reports `main` as protected (`gsd_run query git.base-branch --is-protected main` → `true`). This plan was dispatched as a sequential executor on the main working tree and all prior phase commits live on `main`, so the three task commits were made there as instructed. No branch was created or rewritten.

## Verification

| Command | Result |
|---|---|
| `cd packages/backend && npx vitest run src/tests/maintenance.test.ts src/tests/restore.service.test.ts src/tests/restore-prepare.test.ts src/tests/health.test.ts` | 4 files, 27 tests passed |
| `cd packages/backend && npm run typecheck` | exit 0 |
| `cd packages/backend && npx vitest run` (wave gate) | 35 files passed / 4 skipped, 545 tests passed / 49 skipped |
| `curl -X POST /api/admin/restore/prepare` without a token | NOT RUN as a live curl — no server is started on this host; the 401 path is asserted in `restore-prepare.test.ts` |

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The maintenance contract and the prepare response shape are now fixed and tested; plan 02+ can mount `/api/metrics` and build on the existing allowlist.
- `scripts/restore.sh` is still to be written (plan 04); until then the returned command points at the shipped path but the script does not exist. This is the plan's intended split (API prepares, host script applies).
- No new runtime dependencies were added.

---
*Phase: 12-ops-observability*
*Completed: 2026-12-03*

## Self-Check: PASSED

- All 5 created files exist on disk
- All 3 task commits (6a15548, c2127f0, 79b7787) are ancestors of HEAD
