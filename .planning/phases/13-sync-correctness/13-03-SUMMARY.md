---
phase: 13-sync-correctness
plan: 03
subsystem: backend-sync
tags: [postgres, drizzle, watermelondb, sync, cursor, tombstones, vitest]

requires:
  - phase: 13
    plan: 01
    provides: sync_tombstones table, timestamptz sync columns and updated_at cursor indexes
  - phase: 13
    plan: 02
    provides: tombstones written by HTTP delete, push delete and idempotent push
provides:
  - Real delta pull with a database-clock cursor and a 10 s overlap
  - No LIMIT on pull; SQL user scoping for plan_weeks and plan_workouts
  - created/updated split on server created_at; tombstones assembled into deleted
  - Pure resolveCursor, splitChanges, buildDeletedIds and assemblePull exports
affects: [13-04, mobile pull sync, SYNC-01, SYNC-02, SYNC-03]

actuals:
  tokens: 7172
  tasks: 3
  commits: 3
  plan_head_before: 308be9684d83303222bafd4d655530c37cc9c744
  plan_head_after: 4d0eebc30ee44dcd880bb14572cc425bace2688e

tech-stack:
  added: []
  patterns:
    - "Cursor = clock_timestamp() - 10 s, upper bound = clock_timestamp() at pull time"
    - "Single SQL subquery rooted at plans.user_id scopes weeks and workouts (two hops)"
    - "assemblePull splits each table, collects live ids, then subtracts them from tombstones"
    - "Raw db.execute returns timestamptz as text, so the DB clock is read as epoch milliseconds"

key-files:
  created:
    - packages/backend/src/tests/sync-pull.test.ts
  modified:
    - packages/backend/src/services/sync.service.ts
    - packages/backend/src/tests/sync.integration.test.ts
    - packages/backend/src/tests/recommendation-apply.integration.test.ts

key-decisions:
  - "Read the DB clock as (extract(epoch FROM clock_timestamp()) * 1000)::double precision because drizzle raw execute hands timestamptz back as text"
  - "A cursor later than the DB clock is clamped to the DB clock; a non-date string is rejected with 400 INVALID_LAST_PULLED_AT"
  - "Live-id subtraction uses one set across all four tables; sync ids are UUIDs so per-table sets add nothing"
  - "The nested inArray subquery (plans -> weeks -> workouts) worked in drizzle 0.45, so no sequential-id fallback was needed"

patterns-established:
  - "Pull is one Promise.all of four flat selects plus tombstonesSince; no joins, no JS ownership filter"
  - "Classification is decided only by server created_at vs lastPulledAt; equal timestamps are updates"

requirements-completed: [SYNC-02, SYNC-03]

coverage:
  - id: P1
    description: "Pull cursor comes from PostgreSQL and lags it by 10 s"
    requirement: SYNC-02
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/sync-pull.test.ts#resolveCursor"
        status: pass
      - kind: integration
        ref: "packages/backend/src/tests/sync.integration.test.ts#re-pulls the same delta and adds only rows newer than the cursor"
        status: pass
    human_judgment: false
  - id: P2
    description: "Pull applies no LIMIT and scopes plan child tables in SQL"
    requirement: SYNC-02
    verification:
      - kind: integration
        ref: "packages/backend/src/tests/sync.integration.test.ts#returns the whole caller delta even when another user holds more than 500 rows"
        status: pass
      - kind: integration
        ref: "packages/backend/src/tests/sync.integration.test.ts#scopes every table to the caller in SQL"
        status: pass
      - kind: automated
        ref: "rg -n MAX_PULL_RECORDS packages/backend/src (no match)"
        status: pass
    human_judgment: false
  - id: P3
    description: "created/updated split follows created_at; idle re-pulls are stable"
    requirement: SYNC-03
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/sync-pull.test.ts#splitChanges"
        status: pass
      - kind: integration
        ref: "packages/backend/src/tests/sync.integration.test.ts#returns a log as created, then updated, then deleted across three pulls"
        status: pass
      - kind: integration
        ref: "packages/backend/src/tests/recommendation-apply.integration.test.ts#makes the plan and only changed future weeks/workouts visible to incremental sync"
        status: pass
    human_judgment: false
  - id: P4
    description: "Deleted ids are grouped per table and never duplicate a live id"
    requirement: SYNC-01
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/sync-pull.test.ts#buildDeletedIds and #assemblePull"
        status: pass
      - kind: integration
        ref: "packages/backend/src/tests/sync.integration.test.ts#returns a log as created, then updated, then deleted across three pulls"
        status: pass
    human_judgment: false

duration: 5min
completed: 2026-12-04
status: complete
---

# Phase 13 Plan 03: Real Delta Pull Summary

**Pull is now a database-cursored delta with a 10 s overlap, no LIMIT, SQL-scoped weeks/workouts and a tombstone-backed deleted list, so deletions arrive, records stop disappearing and WatermelonDB gets real created/updated buckets.**

## Performance

- **Duration:** ~5 min
- **Started:** 2026-12-04T08:21:13Z
- **Completed:** 2026-12-04T08:26:18Z
- **Tasks:** 3
- **Files modified:** 4 (1 created, 3 modified)

## Accomplishments

- `SyncService.pull` reads `clock_timestamp()` from PostgreSQL, clamps a future cursor, bounds every query with `(lastPulledAt, dbNow]`, and returns `timestamp = dbNow - 10 s`.
- All four tables are read in one `Promise.all` with no LIMIT. `plan_weeks` is scoped by `inArray(planWeeks.planId, userPlanIds)` and `plan_workouts` by a nested `inArray` through `planWeeks.id`; both are rooted at `plans.user_id`, so foreign rows never leave the database.
- Rows are split on server `created_at` against `lastPulledAt` (equal timestamps are `updated`; a null cursor makes everything `created`), and tombstones arrive through the existing `tombstonesSince` in the same batch.
- `assemblePull` collects the live ids from both buckets across all tables and subtracts them from the grouped tombstones, so no id is both live and deleted in one response.
- Added `sync-pull.test.ts` (pure helpers) and three real-PG tests: 520 foreign workouts cannot crowd out the caller, counts per table match only the caller's rows, and repeated pulls with one cursor are stable and duplicate-free.

## Task Commits

Each task was committed atomically:

1. **Task 1: End-to-end delta pull — cursor, scoping, split, deleted** — `e0ab671` (feat)
2. **Task 2: Lock the classification rules with pure unit tests** — `cda3015` (test)
3. **Task 3: Prove no truncation, SQL scoping and cursor idempotency on PG17** — `4d0eebc` (test)

## Verification

| Command | Result |
|---------|--------|
| `RUN_DB_TESTS=1 npx vitest run src/tests/sync.integration.test.ts` | 9 passed, exit 0 |
| `npx vitest run src/tests/sync-pull.test.ts src/tests/sync-decimals.test.ts src/tests/sync-lockdown.test.ts` | 19 passed, exit 0 |
| `npx tsc --noEmit` | exit 0 |
| `rg -n "MAX_PULL_RECORDS" packages/backend/src` | no match (exit 1) |
| `RUN_DB_TESTS=1 npx vitest run src/tests/recommendation-apply.integration.test.ts` | 16 passed, exit 0 |
| `RUN_DB_TESTS=1 npx vitest run src/tests/workout-safety.integration.test.ts` | 22 passed, exit 0 |
| `npx vitest run` (full unit suite) | 615 passed / 65 skipped, exit 0 |

## Files Created/Modified

- `packages/backend/src/services/sync.service.ts` — new `SYNC_CURSOR_OVERLAP_MS`, `resolveCursor`, `splitChanges`, `buildDeletedIds`, `assemblePull`; `pull` rewritten; `MAX_PULL_RECORDS` deleted.
- `packages/backend/src/tests/sync-pull.test.ts` — cursor arithmetic/monotonicity, split boundaries, tombstone grouping/subtraction, assembly invariants.
- `packages/backend/src/tests/sync.integration.test.ts` — created→updated→deleted cycle, no-truncation (520 foreign workouts), SQL scoping counts, cursor idempotency; fixture helpers for plans/weeks/workouts and seedTemplates in `beforeAll`.
- `packages/backend/src/tests/recommendation-apply.integration.test.ts` — stale created-vs-updated expectation corrected (see deviations).

## Decisions Made

- The DB clock is read as epoch milliseconds because drizzle's raw `execute` returns `clock_timestamp()` as text; `new Date(text)` would have depended on V8 parsing PG's non-ISO output.
- A malformed cursor throws `400 INVALID_LAST_PULLED_AT`; a future cursor is clamped to the DB clock so one bad client value cannot permanently hide changes.
- The nested `inArray` subquery was accepted by drizzle 0.45.2 and by PostgreSQL, so the planned sequential-id fallback was not needed.
- Duplicate tombstone rows cannot occur (`sync_tombstones` has a unique `(table_name, record_id)`), so `buildDeletedIds` does not de-duplicate within a table.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Raw `execute` returns `clock_timestamp()` as text**
- **Found during:** Task 1 verification (first integration run failed with `value.toISOString is not a function`).
- **Issue:** Binding the returned text into `lte(column, dbNow)` hit drizzle's `PgTimestamp.mapToDriverValue`, which calls `toISOString`.
- **Fix:** Query `(extract(epoch FROM clock_timestamp()) * 1000)::double precision AS now_ms` and build the `Date` with `new Date(Number(...))`.
- **Files modified:** `packages/backend/src/services/sync.service.ts`
- **Commit:** `e0ab671`

**2. [Rule 1 - Bug] Stale created-vs-updated expectation in recommendation-apply**
- **Found during:** Task 3 verification (running the DB-gated suites affected by the new split).
- **Issue:** The test fixtures stamp `created_at = 2026-10-20` and pull with a `2026-10-31` cursor, so the corrected protocol puts the changed plan/weeks/workouts in `updated`, not `created`; the old assertion encoded the previous "everything is created" behaviour.
- **Fix:** Assert `created` is empty and match the ids against `updated`.
- **Files modified:** `packages/backend/src/tests/recommendation-apply.integration.test.ts`
- **Commit:** `4d0eebc`

**3. Branch protection (execution constraint, not a code change)**
- The generic commit protocol refuses commits on a protected branch and `main` is protected. The spawning session directed sequential commits on `main`, so all three task commits were made on `main` (same as 13-01 and 13-02).

## Issues Encountered

- `pg` logs a "client.query() when the client is already executing" deprecation warning while the recommendation-apply suite runs; it predates this plan (the pull uses `Promise.all` over separate pool connections) and does not affect the result.
- Real-PG tests ran from `packages/backend` with `DATABASE_URL=postgres://cadence:changeme@127.0.0.1:5432/cadence_test` (PostgreSQL 17.12); host `psql` is absent.
- No new dependency was installed.

## Known Stubs

None.

## Threat Flags

None beyond the plan's register. T-13-09 is mitigated by the SQL-scoped `inArray` subqueries and proved by the cross-user scoping test; T-13-10 by the unchanged `user_id` filter in `tombstonesSince`; T-13-11 because classification reads only server `created_at`.

## Next Phase Readiness

- 13-04 can rely on `pull` returning real `updated`/`deleted` buckets and a database-clock `timestamp`.
- Pull volume is bounded only by the caller's own plan data; the `(user_id, updated_at)` / `(plan_id, updated_at)` indexes from 13-01 keep the scans cheap.
- Full unit suite is at 615 passed / 65 skipped; the DB-gated files stay skipped unless `RUN_DB_TESTS=1`.

---

*Phase: 13-sync-correctness*
*Completed: 2026-12-04*

## Self-Check

PASSED — all three commits (`e0ab671`, `cda3015`, `4d0eebc`) are ancestors of HEAD, the created file exists, and the integration suite passes 9/9.
