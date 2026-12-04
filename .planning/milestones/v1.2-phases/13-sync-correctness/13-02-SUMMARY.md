---
phase: 13-sync-correctness
plan: 02
subsystem: backend-sync
tags: [postgres, drizzle, watermelondb, sync, tombstones, vitest]

requires:
  - phase: 13
    plan: 01
    provides: sync_tombstones table, insertTombstones, timestamptz sync columns and cursor indexes
provides:
  - WorkoutLogService.deleteInTransaction shared by HTTP delete and sync push
  - Tombstone written in the same transaction as the workout hard delete
  - Idempotent push that treats a repeated created id as an update
  - Push accepted workout_logs.deleted with missing/foreign ids ignored
affects: [13-03, 13-04, sync pull, mobile delete sync]

actuals:
  tokens: 4060
  tasks: 3
  commits: 3
  plan_head_before: f447ea3a95caf791807f66047adcc8de62fe5ec1
  plan_head_after: 4e5acd66778227398978bc712ffbb86962bb08ef

tech-stack:
  added: []
  patterns:
    - "Delete path split into delete() wrapper + deleteInTransaction(tx, id, userId, { ignoreMissing })"
    - "Tombstone insert sits between the FOR UPDATE confirmation and the hard delete, in one transaction"
    - "Push processes created, then updated, then deleted inside the single existing transaction"
    - "One UUID validator (parseRecordId) serves record ids and push delete ids"

key-files:
  created:
    - packages/backend/src/tests/sync.integration.test.ts
  modified:
    - packages/backend/src/services/workout-log.service.ts
    - packages/backend/src/services/sync.service.ts
    - packages/backend/src/tests/sync-lockdown.test.ts
    - packages/backend/src/tests/workout-safety.integration.test.ts

key-decisions:
  - "ignoreMissing=false preserves the HTTP 404 contract; true returns false for missing/foreign rows so push deletes are no-ops"
  - "A changed plan linkage still throws 409 WORKOUT_LOG_CHANGED even under ignoreMissing, because it signals a concurrent mutation, not an absent row"
  - "A repeated created id is re-parsed with updateWorkoutLogSchema and routed through updateInTransaction; foreign ids still return 400 WORKOUT_LOG_ID_NOT_OWNED"
  - "No tombstone is written when the owned row does not exist, so a foreign or random id leaves the table untouched"

patterns-established:
  - "Every push delete goes through deleteInTransaction with ignoreMissing; the ownership predicate is the only guard"
  - "Real-PG sync coverage lives in sync.integration.test.ts behind RUN_DB_TESTS=1"

requirements-completed: [SYNC-01]

coverage:
  - id: D1
    description: "HTTP workout delete tombstones and hard-deletes in one transaction"
    requirement: SYNC-01
    verification:
      - kind: integration
        ref: "packages/backend/src/tests/sync.integration.test.ts#writes one owner-correct tombstone"
        status: pass
    human_judgment: false
  - id: D2
    description: "Push treats a repeated created record as an update and accepts workout deletions"
    requirement: SYNC-01
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/sync-lockdown.test.ts"
        status: pass
      - kind: automated
        ref: "npx tsc --noEmit"
        status: pass
    human_judgment: false
  - id: D3
    description: "Real-PG proof of idempotent create, delete propagation, missing-id tolerance and cross-user safety"
    requirement: SYNC-01
    verification:
      - kind: integration
        ref: "packages/backend/src/tests/sync.integration.test.ts (5 tests)"
        status: pass
      - kind: integration
        ref: "packages/backend/src/tests/workout-safety.integration.test.ts (22 tests)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Plan tables remain push read-only"
    requirement: SYNC-01
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/sync-lockdown.test.ts#rejects every plans/plan_weeks/plan_workouts mutation type"
        status: pass
    human_judgment: false

duration: 3min
completed: 2026-12-04
status: complete
---

# Phase 13 Plan 02: Idempotent Push and Workout Delete Propagation Summary

**Workout deletes now write an owner-correct tombstone in the same transaction, a repeated created push updates instead of returning 409, and pushed workout deletions are accepted while plan tables stay read-only.**

## Performance

- **Duration:** ~3 min
- **Started:** 2026-12-04T08:15:32Z
- **Completed:** 2026-12-04T08:18:40Z
- **Tasks:** 3
- **Files modified:** 5

## Accomplishments

- Extracted `WorkoutLogService.deleteInTransaction(tx, id, userId, { ignoreMissing })`; `delete()` keeps its transaction wrapper, 404 mapping and `lock_timeout`, while sync push calls the same code with `ignoreMissing: true`.
- The workout hard delete now inserts a `('workout_logs', id)` tombstone after the `FOR UPDATE` confirmation and before `tx.delete`, so a rollback removes both.
- `assertPushAllowed` no longer rejects `workout_logs.deleted`; only `plans`, `plan_weeks` and `plan_workouts` remain write-locked with `PLAN_SYNC_READ_ONLY`.
- `SyncService.push` processes created → updated → deleted in one transaction: an owned duplicate created id is re-validated with `updateWorkoutLogSchema` and updated; a foreign id still returns `WORKOUT_LOG_ID_NOT_OWNED`; missing and foreign delete ids return `false` from the service and are ignored.
- Added `sync.integration.test.ts` proving all four delete/idempotency behaviours against PostgreSQL 17.12.

## Task Commits

Each task was committed atomically:

1. **Task 1: Tombstone workout deletes in the delete transaction** — `6866f7a` (feat)
2. **Task 2: Make push idempotent and accept workout deletes** — `9dbd6b1` (feat)
3. **Task 3: Prove push idempotency and delete semantics on PostgreSQL** — `4e5acd6` (test)

## Verification

| Command | Result |
|---------|--------|
| `RUN_DB_TESTS=1 npx vitest run src/tests/sync.integration.test.ts` | 5 passed, exit 0 |
| `npx vitest run src/tests/sync-lockdown.test.ts src/tests/sync.test.ts src/tests/sync-decimals.test.ts` | 25 passed, exit 0 |
| `npx tsc --noEmit` | exit 0 |
| `RUN_DB_TESTS=1 npx vitest run src/tests/workout-safety.integration.test.ts` | 22 passed, exit 0 |
| `npx vitest run` (full unit suite) | 605 passed / 61 skipped, exit 0 |

## Files Created/Modified

- `packages/backend/src/services/workout-log.service.ts` — shared `deleteInTransaction`, tombstone before delete, `ignoreMissing` semantics.
- `packages/backend/src/services/sync.service.ts` — workout delete unlock, `parseRecordId`, created-on-existing-id update, deleted-id processing.
- `packages/backend/src/tests/sync.integration.test.ts` — five real-PG tests for delete, duplicate create, missing delete and foreign delete.
- `packages/backend/src/tests/sync-lockdown.test.ts` — workout deletion now asserted allowed; plan-table matrix unchanged.
- `packages/backend/src/tests/workout-safety.integration.test.ts` — stale 403 assertion replaced with an accepted missing delete; decimal expectation aligned with `normalizePullChanges`.

## Decisions Made

- `ignoreMissing` only softens absent rows; a concurrent linkage change still fails with 409 so callers never silently lose a mutation.
- The tombstones insert is deliberately placed after the row lock, so only a row actually confirmed in this transaction gets a tombstone.
- No new id regex: `parseRecordId` is the single validator used by both record and delete ids.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Stale decimal assertion in the workout-safety integration test**
- **Found during:** Task 3 verification (running the suite affected by the Task 2 edit).
- **Issue:** `expect(pulled).toMatchObject({ distanceKm: '2.50' })` fails because `normalizePullChanges` has already coerced the decimal to the number `2.5`; this assertion could not pass on real PG and was unrelated to the 403/409 change.
- **Fix:** Expected `distanceKm: 2.5` (matching `normalizePullChanges` and `sync-decimals.test.ts`).
- **Files modified:** `packages/backend/src/tests/workout-safety.integration.test.ts`
- **Commit:** `4e5acd6`

**2. Branch protection (execution constraint, not a code change)**
- The generic commit protocol refuses commits on a protected branch and `main` is protected. The spawning session explicitly directed sequential commits on `main`, so all three task commits were made on `main` as instructed (same as plan 13-01).

## Issues Encountered

- Host `psql` is absent; real-PG tests were run from `packages/backend` with `DATABASE_URL=postgres://cadence:changeme@127.0.0.1:5432/cadence_test` (PostgreSQL 17.12, connection verified before running).
- No new dependency was installed.

## Known Stubs

None.

## Threat Flags

None. The changed surface is exactly T-13-05..T-13-07: ownership checks run before the update branch, deletes are user-scoped, and the tombstone shares the delete transaction.

## Next Phase Readiness

- Pull rewrite (13-03) can rely on `sync_tombstones` rows produced by both the HTTP delete and pushed deletes.
- The WatermelonDB push contract no longer has the 409/403 permanent-failure modes; plan tables remain read-only.
- Full unit suite stays at 605 passed with the new integration file skipped unless `RUN_DB_TESTS=1`.

---

*Phase: 13-sync-correctness*
*Completed: 2026-12-04*

## Self-Check: PASSED

All created files exist, the integration suite passes 5/5, and commits `6866f7a`, `9dbd6b1`, `4e5acd6` are ancestors of HEAD.
