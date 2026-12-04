---
phase: 13-sync-correctness
plan: 04
subsystem: backend-sync
tags: [postgres, drizzle, watermelondb, sync, tombstones, ci, vitest]

requires:
  - phase: 13
    plan: 01
    provides: sync_tombstones table, timestamptz sync columns, insertTombstones/pruneTombstones
  - phase: 13
    plan: 03
    provides: real delta pull with tombstones assembled into deleted
provides:
  - Plan delete and schedule regeneration tombstone every removed child id before the FK cascade
  - Archive during single-active enforcement bumps updated_at so it crosses the cursor
  - Startup tombstone prune by age (90 days), never awaited and never per-request
  - CI migration matrix runs both sync integration suites with the no-skips gate
  - API docs state the four-table contract, 10 s overlap and 90-day retention
affects: [SYNC-01, mobile pull sync, operators reading docs/API.md]

actuals:
  tokens: 5343
  tasks: 3
  commits: 4
  plan_head_before: 96a9d4f
  plan_head_after: f46ded0

tech-stack:
  added: []
  patterns:
    - "Enumerate child ids inside the delete transaction, insertTombstones, then delete the parent"
    - "Read the plan before future-week work so tombstones know the owner"
    - "Archive sets updatedAt = sql`now()` so the row enters the next pull's updated bucket"
    - "Startup never awaits the prune: log the removed count, warn on failure"

key-files:
  created: []
  modified:
    - packages/backend/src/services/plan.service.ts
    - packages/backend/src/server.ts
    - packages/backend/src/tests/sync.integration.test.ts
    - packages/backend/src/tests/plan-service-delete.test.ts
    - packages/backend/src/tests/plan-service-update.test.ts
    - packages/backend/src/tests/sync-tombstones.integration.test.ts
    - .github/workflows/ci.yml
    - docs/API.md
    - packages/mobile/src/db/sync.ts

key-decisions:
  - "Schedule edits record a plan_revisions action of 'repeat' (stage unchanged) because the table's CHECK only admits progress/repeat/reduce"
  - "Tombstones are inserted inside the same transaction as the cascade delete, so a failed delete rolls back both"
  - "Regenerated weeks/workouts get new ids, so a tombstone for a removed id can never shadow a live replacement"
  - "The tombstone read proof bounds by the stored deleted_at + 1 ms because a JS Date truncates PostgreSQL microseconds"

patterns-established:
  - "Any write site that relies on an FK cascade must enumerate removed children first (T-13-13/T-13-14)"
  - "Cursor visibility requires an explicit updatedAt bump whenever a row changes only through a bulk status update"

requirements-completed: [SYNC-01]

coverage:
  - id: P1
    description: "Deleting a plan tombstones the plan, every week and every workout"
    requirement: SYNC-01
    verification:
      - kind: integration
        ref: "packages/backend/src/tests/sync.integration.test.ts#tombstones the plan, every week and every workout when a plan is deleted"
        status: pass
    human_judgment: false
  - id: P2
    description: "Regenerating a future schedule tombstones every removed week and workout"
    requirement: SYNC-01
    verification:
      - kind: integration
        ref: "packages/backend/src/tests/sync.integration.test.ts#tombstones removed weeks and workouts when an edit regenerates the future schedule"
        status: pass
    human_judgment: false
  - id: P3
    description: "Archiving during single-active enforcement reaches the next pull as updated"
    requirement: SYNC-01
    verification:
      - kind: integration
        ref: "packages/backend/src/tests/sync.integration.test.ts#bumps an archived plan past the cursor so the archive reaches the next pull"
        status: pass
    human_judgment: false
  - id: P4
    description: "Startup prunes tombstones older than 90 days by age only"
    requirement: SYNC-01
    verification:
      - kind: integration
        ref: "packages/backend/src/tests/sync-tombstones.integration.test.ts#prunes tombstones by age and keeps fresh ones"
        status: pass
      - kind: automated
        ref: "rg -q pruneTombstones packages/backend/src/server.ts"
        status: pass
    human_judgment: false
  - id: P5
    description: "CI runs both sync integration suites and fails on any skip; docs match"
    requirement: SYNC-01
    verification:
      - kind: automated
        ref: "ci.yml migration-matrix lists sync.integration.test.ts and sync-tombstones.integration.test.ts"
        status: pass
      - kind: automated
        ref: "rg -q '10 s' && rg -q '90 days' docs/API.md"
        status: pass
    human_judgment: true
    note: "The workflow only runs on GitHub; the file list and skip gate were verified by inspection, not by a CI run."

duration: 8min
completed: 2026-12-04
status: complete
---

# Phase 13 Plan 04: Cascade Tombstones, Retention and Contract Summary

**Plan deletion and schedule regeneration now tombstone every removed week and workout before the foreign-key cascade, archiving bumps `updated_at` so it reaches the next pull, and startup prunes tombstones older than 90 days.**

## Performance

- **Duration:** ~8 min
- **Started:** 2026-12-04T08:27:00Z
- **Completed:** 2026-12-04T08:35:30Z
- **Tasks:** 3
- **Files modified:** 9 (0 created)

## Accomplishments

- `PlanService.delete` selects the plan's week ids and every workout under them inside the existing transaction, writes the three sets of tombstones with `insertTombstones`, and only then deletes the plan, so the tombstones and the cascade commit or roll back together (T-13-13).
- `regenerateFutureSchedule` now reads the plan row before touching future weeks, tombstones the removed weeks and their workouts, then deletes and regenerates — replacements get new ids and cannot collide (T-13-14).
- Both single-active archive loops (update path and duplicate path) set `updatedAt = now()`, so an archived plan appears in `plans.updated` on the next pull (T-13-15).
- `server.ts` fires `pruneTombstones()` in the listen callback without awaiting it: info log with the removed count, warn on failure. Retention is the service constant, 90 days.
- CI's migration matrix now runs `sync.integration.test.ts` and `sync-tombstones.integration.test.ts` alongside migration and restore, and its skip gate names all three suites.
- `docs/API.md` describes the shipped contract: four real tables, `created` vs `updated` by server `created_at`, id-only `deleted`, 10 s cursor overlap, unpaginated pull, idempotent push, read-only plan tables and 90-day retention.
- Mobile `syncDatabase` logs the API error `code` and message explicitly before returning false, so a rejected push is diagnosable from device logs.

## Task Commits

Each task was committed atomically:

1. **Task 1: End-to-end plan delete tombstones the whole tree** — `17e7c7f` (feat)
2. **Task 2: Tombstone regenerated schedules and bump archived plans** — `cb021fa` (feat)
3. **Task 3: Startup prune, CI, mobile logging and the documented contract** — `36771e5` (feat)
4. **Test harness follow-up for the delete tombstone work** — `f46ded0` (test)

## Verification

| Command | Result |
|---------|--------|
| `RUN_DB_TESTS=1 npx vitest run src/tests/sync.integration.test.ts` | 12 passed, exit 0 |
| `RUN_DB_TESTS=1 npx vitest run src/tests/sync.integration.test.ts src/tests/migration.integration.test.ts src/tests/sync-tombstones.integration.test.ts src/tests/recommendation-apply.integration.test.ts` | 40 passed, exit 0 |
| `RUN_DB_TESTS=1 npx vitest run src/tests/workout-safety.integration.test.ts` | 22 passed, exit 0 |
| `npx vitest run` (full unit suite) | 615 passed / 68 skipped, exit 0 |
| `npx tsc --noEmit` | exit 0 |
| Task 3 grep gate (`pruneTombstones`, both sync file names, `10 s`, `90 days`, `error.code`) | all matched |
| `rg -n "MAX_PULL_RECORDS" packages/backend/src` | no match |

Real-PG suites ran from `packages/backend` with `DATABASE_URL=postgres://cadence:changeme@127.0.0.1:5432/cadence_test` (PostgreSQL 17.12, Docker).

## Files Created/Modified

- `packages/backend/src/services/plan.service.ts` — delete enumerates weeks/workouts and tombstones them; `regenerateFutureSchedule` reads the plan first and tombstones removed rows; both archive updates bump `updatedAt`; schedule-edit revision uses the `repeat` action.
- `packages/backend/src/server.ts` — non-blocking startup prune with info/warn logging.
- `packages/backend/src/tests/sync.integration.test.ts` — beginner template fixture plus plan-cascade, regeneration and archive tests.
- `packages/backend/src/tests/plan-service-delete.test.ts` — harness queues the child selects, awaits the `where()` builder and stubs `tx.insert`.
- `packages/backend/src/tests/plan-service-update.test.ts` — mock select order matches the earlier plan read.
- `packages/backend/src/tests/sync-tombstones.integration.test.ts` — read proof bounded by the stored `deleted_at`.
- `.github/workflows/ci.yml` — both sync suites in the no-skips migration matrix; message generalized.
- `docs/API.md` — Sync section rewritten to the shipped contract.
- `packages/mobile/src/db/sync.ts` — `hasErrorCode` helper and explicit code+message logging.

## Decisions Made

- A schedule edit writes a `plan_revisions` row with action `repeat` because the table's CHECK constraint only admits `progress`/`repeat`/`reduce`, and the stage is unchanged; the audit intent (`reasonCodes: ['schedule_edit']`) is preserved.
- Tombstones are written in the same transaction as the delete/regeneration so a rollback removes both the placements and the tombstones.
- The regeneration test creates a real beginner plan starting 14–20 days ago so `currentWeek > 1` and the regenerated future weeks are exercised through the real HTTP-less service path.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `plan_revisions` rejected the `schedule_edit` action**
- **Found during:** Task 2 (regeneration integration test failed with `plan_revisions_action_check`).
- **Issue:** `PlanService.update` wrote `action: 'schedule_edit'`, but the CHECK constraint and the stages CHECK only admit `progress`/`repeat`/`reduce`, so any schedule-relevant plan edit failed on real PostgreSQL (a latent 500 predating this plan).
- **Fix:** Record the edit as `repeat` (stage unchanged) and keep `reasonCodes: ['schedule_edit']`. No schema/migration change.
- **Files modified:** `packages/backend/src/services/plan.service.ts`, `packages/backend/src/tests/plan-service-update.test.ts`
- **Commit:** `cb021fa`

**2. [Rule 3 - Blocking] Mocked delete/update harnesses predated the new queries**
- **Found during:** Task 1/2 unit runs (`weeks.map is not a function`, then `tx.insert is not a function`).
- **Issue:** The transaction mocks returned a builder where the new code awaits rows, and had no `insert`.
- **Fix:** Make the delete harness builder thenable, queue the week/workout selects and stub `insert`; swap the update mock's first two selects to match the earlier plan read.
- **Files modified:** `packages/backend/src/tests/plan-service-delete.test.ts`, `packages/backend/src/tests/plan-service-update.test.ts`
- **Commits:** `cb021fa`, `f46ded0`

**3. [Rule 1 - Bug] Tombstone read proof bounded by a JS clock that lags PostgreSQL**
- **Found during:** Task 3 verification (`sync-tombstones.integration.test.ts` failed with an empty result).
- **Issue:** The test captured `new Date()` before the insert and compared against `deleted_at`, which is the DB clock and has microsecond precision; a JS `Date` truncates to milliseconds, so the fresh row was excluded.
- **Fix:** Read the stored `deleted_at` and bound at `deleted_at + 1 ms`.
- **Files modified:** `packages/backend/src/tests/sync-tombstones.integration.test.ts`
- **Commit:** `36771e5`

**4. Branch (execution constraint, not a code change)**
- The spawning session directed sequential execution on `main`, so the four task commits were made on `main` (same as 13-01..13-03).

## Issues Encountered

- Schedule edits on legacy/intermediate/advanced plans still write `currentStage` (null) into the `NOT NULL` revision columns; that pre-existing limitation is untouched because no plan in this phase uses those types. Logged as deferred.
- `pg` logs a "client.query() when the client is already executing" deprecation warning in DB suites; it predates this plan and does not affect results.
- No new dependency was installed (T-13-SC).

## Known Stubs

None.

## Threat Flags

None beyond the plan's register. T-13-13 and T-13-14 are proved by the cascade and regeneration tests; T-13-15 by the archive-through-cursor test; T-13-16 is accepted as an age-bounded, idempotent maintenance delete.

## Next Phase Readiness

- `SYNC-01` is complete: every write path that removes plan data now reports the removed ids.
- Remaining risk is operational only — a device offline for more than 90 days must re-download, which the API docs now state.
- Full unit suite: 615 passed / 68 skipped; DB suites proved on PG17.

---

*Phase: 13-sync-correctness*
*Completed: 2026-12-04*

## Self-Check

PASSED — all four commits (`17e7c7f`, `cb021fa`, `36771e5`, `f46ded0`) are ancestors of HEAD, every modified file exists, and the DB instrumentation suites pass (40/40 sync+migration+tombstones+recommendation, 22/22 workout-safety).
