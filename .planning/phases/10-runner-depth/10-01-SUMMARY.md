---
phase: 10-runner-depth
plan: 01
subsystem: database
tags: [postgres, drizzle, migration, projection, riegel, vitest]

# Dependency graph
requires:
  - phase: 09-plan-engine-v2
    provides: pacing.service primitives and intermediate/advanced plan templates
  - phase: 08-hardening
    provides: migration matrix (fresh/legacy/adoption/drift/no-op) and frozen schema manifest contract
provides:
  - additive migration 0004 (plans.target_race_time_seconds, shared_from_plan_id, shared_from_user_id)
  - milestone_celebrations table with UNIQUE(user_id, kind, milestone_key) and kind CHECK
  - frozen post-0004 public schema manifest
  - deterministic projection.service (parseDuration/formatDuration/projectFinishTime/compareProjection)
affects: [10-02, 10-03, 10-04, 10-05, phase-11]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Frozen post-migration schema snapshot generated from a throwaway PG17 database"
    - "Pure projection service with explicit asOfDate and insufficiency gates"
    - "Riegel T2 = T1 * (D2/D1)^1.06 with longest-run benchmark selection"

key-files:
  created:
    - packages/backend/src/db/schema/milestone-celebrations.ts
    - packages/backend/src/services/projection.service.ts
    - packages/backend/src/tests/projection.test.ts
    - packages/backend/migrations/0004_open_kid_colt.sql
    - packages/backend/migrations/meta/0004_snapshot.json
    - packages/backend/migrations/schema.post-0004.json
  modified:
    - packages/backend/src/db/schema/plans.ts
    - packages/backend/src/db/schema/index.ts
    - packages/backend/src/db/schema/relations.ts
    - packages/backend/src/tests/migration.integration.test.ts

key-decisions:
  - "Self-referencing plans.shared_from_plan_id uses an AnyPgColumn-typed reference callback to avoid implicit-any type widening"
  - "Partial index avoided; exactly-once uses a plain UNIQUE(user_id, kind, milestone_key) constraint"
  - "Projection benchmark is the longest eligible run (tie-break faster pace, then id) for deterministic output"
  - "schema.post-0004.json generated from a disposable database so the dev database is not polluted by snapshot tooling"

patterns-established:
  - "Snapshot generation: create temp DB from DATABASE_URL, runMigrations, inspectPublicSchema, write JSON, drop DB"
  - "Projection gates return a fully-populated ProjectionResult (reason + sampleSize + windowDays)"

requirements-completed: [RUN-01, RUN-02, RUN-03]

# Metrics
duration: 6min
completed: 2026-12-02
---

# Phase 10 Plan 01: Runner Depth Data Foundation Summary

**Additive 0004 migration with plan race-time/provenance columns plus a milestone-celebrations ledger and a deterministic Riegel projection service**

## Performance

- **Duration:** ~6 min
- **Started:** 2026-12-02T08:03:00Z
- **Completed:** 2026-12-02T08:08:00Z
- **Tasks:** 4
- **Files modified:** 10 (6 created, 4 modified)

## Accomplishments
- Migration 0004 adds `plans.target_race_time_seconds`, `shared_from_plan_id`, `shared_from_user_id` and the `milestone_celebrations` table with a unique `(user_id, kind, milestone_key)` constraint and a `kind IN ('personal_record','streak')` CHECK.
- Frozen post-0004 schema manifest captured from a migrated PostgreSQL 17 database; migration matrix updated to 16 tables, five ledger rows, and `POST_0004_SCHEMA` only.
- Migration 0004 applied to the live dev database; full migration integration matrix green (9/9) against live PG17.
- Pure projection service with strict duration parsing, three insufficiency gates, exact Riegel math, and a 60-second on-target comparison band (19 unit tests).

## Task Commits

Each task was committed atomically:

1. **Task 1: Add RUN-01/02/03 schema fields and milestone_celebrations table** - `bc70d03` (feat)
2. **Task 2: Generate migration 0004 and update migration bookkeeping/snapshot contract** - `9024197` (feat)
3. **Task 3: Apply migration 0004 to local DB and verify migration matrix** - `c752583` (test)
4. **Task 4: Implement projection.service.ts pure functions with Wave 0 tests** - `98028de` (feat)

**Plan metadata:** see final docs commit (docs: complete plan)

## Files Created/Modified
- `packages/backend/src/db/schema/milestone-celebrations.ts` - celebrations table, unique kind key, kind CHECK
- `packages/backend/src/db/schema/plans.ts` - three nullable additive columns, self-FK typed with `AnyPgColumn`
- `packages/backend/src/db/schema/index.ts` - barrel export for `milestone-celebrations`
- `packages/backend/src/db/schema/relations.ts` - `usersRelations` and `milestoneCelebrationsRelations`
- `packages/backend/migrations/0004_open_kid_colt.sql` - generated additive migration
- `packages/backend/migrations/meta/_journal.json` - entry idx 4
- `packages/backend/migrations/meta/0004_snapshot.json` - drizzle snapshot
- `packages/backend/migrations/schema.post-0004.json` - frozen public schema (16 tables)
- `packages/backend/src/tests/migration.integration.test.ts` - POST_0004_SCHEMA, 16 tables, 5 ledger rows, fresh assertions
- `packages/backend/src/services/projection.service.ts` - pure parse/format/project/compare functions
- `packages/backend/src/tests/projection.test.ts` - 19 unit tests for duration, gates, Riegel, comparison

## Decisions Made
- Kept `schema-manifest.ts`'s 13-table post-0001 baseline untouched, per research Pitfall 2.
- `plans.shared_from_plan_id` uses `references((): AnyPgColumn => plans.id, ...)`; the untyped self-reference widened `plans` to `any` and broke typecheck.
- Snapshot generated in a disposable database (`CREATE DATABASE ... TEMPLATE template0`) rather than against the dev database, keeping the dev schema clean.
- `db:migrate` requires an explicit `DATABASE_URL`; drizzle-kit does not auto-load the root `.env`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Self-referencing plans FK caused implicit-any type errors**
- **Found during:** Task 1 (schema fields)
- **Issue:** `references(() => plans.id)` inside the `plans` table initializer produced TS7022/TS7024 and cascaded `never`/`any` errors in `plan.service.ts`.
- **Fix:** Typed the reference callback as `(): AnyPgColumn => plans.id`.
- **Files modified:** `packages/backend/src/db/schema/plans.ts`
- **Verification:** `npx tsc --noEmit` exits 0.
- **Committed in:** `bc70d03`

**2. [Rule 1 - Bug] Stale seeded-template count in fresh migration test**
- **Found during:** Task 3 (migration matrix)
- **Issue:** Fresh test asserted 6 seeded templates, but `seedTemplates` has shipped 10 since phase 9, so the 0004 DB gate failed on a pre-existing stale assertion.
- **Fix:** Updated expectation to 10 (arrayContaining checks unchanged).
- **Files modified:** `packages/backend/src/tests/migration.integration.test.ts`
- **Verification:** `RUN_DB_TESTS=1 npx vitest run src/tests/migration.integration.test.ts` → 9/9 passed.
- **Committed in:** `c752583`

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 bug)
**Impact on plan:** Both were required for a green typecheck and DB gate; no scope creep.

## Issues Encountered
- `drizzle-kit migrate` reported `url: undefined` because it does not read the repo-root `.env`; reran with `DATABASE_URL` exported from the loaded env file (value never printed).

## User Setup Required

None - no external service configuration required.

## Threat Flags

None - no new network endpoints, auth paths, or trust boundaries; schema constraints are additive and match the plan's threat register.

## Known Stubs

None.

## Next Phase Readiness
- Schema and projection primitives are in place for Plans 02-04 (target time API, share, celebrations).
- Live dev DB is at migration 0004; migration matrix is green.
- Remaining Phase 10 plans can rely on `milestoneCelebrations`, `targetRaceTimeSeconds`, and `projection.service`.

## Self-Check: PASSED

- `packages/backend/src/db/schema/milestone-celebrations.ts` — FOUND
- `packages/backend/src/services/projection.service.ts` — FOUND
- `packages/backend/src/tests/projection.test.ts` — FOUND
- `packages/backend/migrations/0004_open_kid_colt.sql` — FOUND
- `packages/backend/migrations/schema.post-0004.json` — FOUND
- Commits `bc70d03`, `9024197`, `c752583`, `98028de` — FOUND

---
*Phase: 10-runner-depth*
*Completed: 2026-12-02*
