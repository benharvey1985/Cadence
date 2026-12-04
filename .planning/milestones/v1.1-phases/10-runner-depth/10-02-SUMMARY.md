---
phase: 10-runner-depth
plan: 02
subsystem: api
tags: [express, zod, drizzle, projection, riegel, vitest]

# Dependency graph
requires:
  - phase: 10-runner-depth
    plan: 01
    provides: target_race_time_seconds column and projection.service primitives
provides:
  - Validated targetRaceTime/targetRacePace at the Zod boundary
  - targetRaceTimeSeconds persistence on create/update/duplicate
  - Owner-scoped GET /api/plans/:id/projection with comparison payload
  - targetProjection attachment and effective-pace derivation on plan detail
affects: [10-05, phase-11]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Zod field factories (raceTimeField/racePaceField) shared by create and update schemas"
    - "Projection payload built once in PlanService.buildProjection and reused by detail + endpoint"
    - "Read-path derivation wrapped in try/catch so legacy malformed stored pace cannot 500"

key-files:
  created: []
  modified:
    - packages/backend/src/config/schemas.ts
    - packages/backend/src/services/plan.service.ts
    - packages/backend/src/controllers/plan.controller.ts
    - packages/backend/src/routes/plan.routes.ts
    - packages/backend/src/tests/plan.test.ts

key-decisions:
  - "Race-time/pace regexes bounded to real minute/second ranges so invalid values return 400 instead of throwing inside the service"
  - "Projection payload includes planId, asOfDate and targetDistanceKm so the UI can render benchmark and half-distance gate copy without a second lookup"
  - "GET /:id/projection registered before /:id so the literal segment wins"

requirements-completed: [RUN-01]

# Metrics
duration: 12min
completed: 2026-12-02
---

# Phase 10 Plan 02: Target Race Time and Projection API Summary

**Owner-scoped projection endpoint plus Zod-validated target race time persisted as integer seconds**

## Performance

- **Duration:** ~12 min
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments

- `createPlanSchema`/`updatePlanSchema` now validate `targetRaceTime` (`H:MM:SS` / `MM:SS`) and `targetRacePace` (`M:SS/km|mi`) with anchored, bounded regexes — the live 500-on-malformed-pace read path cannot be reached from new writes.
- `PlanService.create`/`update` map `targetRaceTime` to `targetRaceTimeSeconds` via `parseDuration`; target-time edits do not bump `scheduleVersion` and write no `plan_revisions` row.
- `GET /api/plans/:id/projection` returns the deterministic Riegel projection (reason/sufficient/projectedSeconds/benchmark/sampleSize/windowDays) plus target comparison, scoped by `planId + userId` with a 404 for foreign/missing plans.
- `GET /api/plans/:id` attaches `targetProjection` when a target time is set and derives effective pace from time ÷ distance only when `targetRacePace` is null; legacy malformed stored pace degrades to `raceDayPacing: null` instead of a 500.

## Task Commits

1. **Task 1: Validate targetRaceTime/targetRacePace and persist target seconds** — `623b153` (feat)
2. **Task 2: Owner-scoped projection endpoint and plan-detail attachment** — `2934a03` (feat)

## Files Created/Modified

- `packages/backend/src/config/schemas.ts` — `RACE_TIME_REGEX`, `PACE_REGEX`, `raceTimeField`, `racePaceField`; target fields on create/update
- `packages/backend/src/services/plan.service.ts` — parse/persist target time, `getProjection`, `buildProjection`, pacing/projection attach, duplicate copies target time
- `packages/backend/src/controllers/plan.controller.ts` — `PlanController.projection`
- `packages/backend/src/routes/plan.routes.ts` — `GET /:id/projection`
- `packages/backend/src/tests/plan.test.ts` — validation cases (POST/PUT) and projection endpoint cases (success, insufficiency, 404, 401)

## Decisions Made

- Bounded the regex quantifiers (`[0-5]?\d` minutes/seconds) rather than relying on `parseDuration` to throw after validation; plan literal regex was `(\d{1,2}):(\d{2})`, which admits `1:99:00`.
- Projection response carries `planId`, `asOfDate`, `targetDistanceKm`, `targetRaceTimeSeconds`, `targetRaceTime`, `projection`, `comparison` — enough for the UI-SPEC race-goal panel and its half-distance gate copy in one fetch.
- Plan detail reuses the same `buildProjection` helper as the endpoint, so detail and list-card payloads cannot drift.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Validation] Invalid minute/second values would have been a 500, not a 400**
- **Found during:** Task 1
- **Issue:** The plan's literal race-time regex `^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$` accepts `4:75:00`; `parseDuration` then throws a plain Error inside `PlanService.create`/`update`, surfacing as a 500.
- **Fix:** Bounded the quantifiers to `([0-5]?\d)` for minutes and `([0-5]\d)` for seconds, and applied the same seconds bound to `PACE_REGEX`. Anchored and linear-time, so T-10-INPUT-01 still holds.
- **Files modified:** `packages/backend/src/config/schemas.ts`
- **Verification:** `npx vitest run src/tests/plan.test.ts -t "target race|targetRacePace|targetRaceTime"` → 4 passed; PUT `99:99:99` → 400.
- **Committed in:** `623b153`

**2. [Rule 2 - Missing critical functionality] Duplicating a plan dropped its target time**
- **Found during:** Task 1
- **Issue:** `PlanService.duplicate` copies `targetRacePace` but would silently discard the newly persisted `targetRaceTimeSeconds`, so a duplicated goal plan loses its goal.
- **Fix:** Added `targetRaceTimeSeconds: source.targetRaceTimeSeconds` to the duplicate insert.
- **Files modified:** `packages/backend/src/services/plan.service.ts`
- **Verification:** `npx tsc --noEmit` exits 0; full backend suite green.
- **Committed in:** `623b153`

---

**Total deviations:** 2 auto-fixed (both validation/correctness)
**Impact on plan:** No scope creep; both are one-line-scale corrections inside declared files.

## Issues Encountered

None.

## User Setup Required

None.

## Threat Flags

None — no new trust boundary beyond the endpoints in the plan's threat register; T-10-IDOR-01 (owner-scoped lookup), T-10-INPUT-01 (bounded regex + guarded read path) and T-10-MASSASSIGN-01 (explicit column allowlists) are all implemented.

## Known Stubs

None.

## Next Phase Readiness

- RUN-01 backend is complete; plan 10-05 can render the race-goal panel from `targetProjection` and `GET /plans/:id/projection`.
- `targetRaceTime` is accepted for all tiers, including beginner plans, per RESEARCH decision 4.

## Self-Check: PASSED

- `packages/backend/src/config/schemas.ts` — FOUND
- `packages/backend/src/services/plan.service.ts` — FOUND
- `packages/backend/src/controllers/plan.controller.ts` — FOUND
- `packages/backend/src/routes/plan.routes.ts` — FOUND
- `packages/backend/src/tests/plan.test.ts` — FOUND
- Commits `623b153`, `2934a03` — FOUND
- Full backend suite: 486 passed | 49 skipped — PASSED

---
*Phase: 10-runner-depth*
*Completed: 2026-12-02*
