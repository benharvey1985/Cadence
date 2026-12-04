---
phase: 03-workout-logging-dashboard
plan: 01
subsystem: backend
tags: [drizzle, express, api, workout-logging, weekly-view, validation, testing]
requires: [phase-02, 02-01, 02-02, 02-03]
provides: [workout-logs-schema, workout-logs-api, workout-logs-service, workout-logs-controller, workout-logs-routes, workout-logs-tests]
affects: [routes-index, app-ts, schemas, relations, db-index]
tech-stack:
  added: []
  patterns: [Drizzle pgTable, Zod validation, Express router, static controller->service, response envelope, TDD]
key-files:
  created:
    - packages/backend/src/db/schema/workout-logs.ts
    - packages/backend/src/services/workout-log.service.ts
    - packages/backend/src/controllers/workout-log.controller.ts
    - packages/backend/src/routes/workout-log.routes.ts
    - packages/backend/src/tests/workout-log.test.ts
  modified:
    - packages/backend/src/db/schema/index.ts
    - packages/backend/src/db/schema/relations.ts
    - packages/backend/src/config/schemas.ts
    - packages/backend/src/routes/index.ts
    - packages/backend/src/app.ts
key-decisions:
  - decision: "Free-form logs stored with null plan_workout_id per D-28"
    rationale: "Separates planned-log from free-form at DB level, no plan_workouts mutation"
    affected: workout-logs.ts, workout-log.service.ts
  - decision: "Weekly view computed at query time from planWeeks + workoutLogs"
    rationale: "No pre-computed aggregate tables — uses Drizzle relations and batch-fetching"
    affected: workout-log.service.ts
  - decision: "Pace computed client-side from distanceKm / durationMinutes"
    rationale: "Raw data stored; presentation layer computes derived fields"
    affected: workout-logs.ts (schema)
  - decision: "SPA serving added in Express production mode only"
    rationale: "Dev mode uses Vite dev server proxy; production serves static build"
    affected: app.ts
requirements-completed: [WRK-01, WRK-02, WRK-03, WEEK-01, WEEK-02, WEEK-03]
duration: 3 min
completed: 2026-07-18
---

# Phase 3 Plan 1: Workout Logging Backend Foundation

**One-liner:** Drizzle `workout_logs` table with full CRUD API, weekly planned-vs-actual view, Zod validation, ownership-filtered service layer, and 17 integration tests.

Duration: 3 min (start: 2026-07-18T07:23:00Z, end: 2026-07-18T07:26:50Z)
Tasks: 3 total, 3 completed
Files: 10 (5 created, 5 modified)

## Tasks Completed

| Task | Name | Commit | Key Files |
|------|------|--------|-----------|
| 1 | Create workout_logs Drizzle schema, relations, barrel export, and Zod schemas | `0a257c3` | workout-logs.ts, index.ts, relations.ts, schemas.ts |
| 2 | Create WorkoutLogService, Controller, routes, app.ts SPA serving, schema push | `fd59ba7` | workout-log.service.ts, controller.ts, routes.ts, app.ts, routes/index.ts |
| 3 | Create integration tests for workout log CRUD + weekly view | `a09a8dd` | workout-log.test.ts (17 tests) |

## TDD Gate Compliance

Task 3 uses `type: tdd`. The RED phase committed as `test(03-01)` (17 tests). The GREEN phase was implemented in Tasks 1 and 2 (`feat(03-01)` commits). All 17 tests pass. No refactor needed. Gate compliance: PASSED.

## Architecture

```
POST /api/workouts         → validate(createWorkoutLogSchema) → WorkoutLogService.create
GET  /api/workouts/weekly  → WorkoutLogService.getWeeklyView
GET  /api/workouts/:id     → WorkoutLogService.getById
PUT  /api/workouts/:id     → validate(updateWorkoutLogSchema) → WorkoutLogService.update
DELETE /api/workouts/:id   → WorkoutLogService.delete
```

- All routes behind `router.use(authenticate)` — JWT required
- All queries filter by `userId` from JWT — cross-user data access prevented
- `planWorkoutId` in create validated through plan chain ownership
- Response envelope: `{ data, error }` (create → 201, others → 200)

## Security & Threat Mitigation

| Threat | Mitigation | Status |
|--------|-----------|--------|
| T-3-01 Tampering (invalid input) | Zod validation on POST/PUT — positive distance, int duration, 1-10 effort | ✅ Mitigated |
| T-3-02 Information Disclosure | Ownership filtering via `userId` on every query | ✅ Mitigated |
| T-3-03 Elevation of Privilege | Plan chain ownership validation for planWorkoutId | ✅ Mitigated |
| T-3-04 Repudiation | `createdAt`/`updatedAt` timestamps (ASVS L1 acceptable) | ✅ Accepted |
| T-3-SC Package legitimacy | Audit completed — all packages ecosystem-approved | ✅ Mitigated |

## Deviations from Plan

None — plan executed exactly as written.

## Verification Results

| Check | Status |
|-------|--------|
| TypeScript compilation (`npx tsc --noEmit`) | ✅ Passed (zero errors) |
| Schema push (`npx drizzle-kit push`) | ✅ Passed (table exists) |
| Integration tests (`npx vitest run`) | ✅ Passed (17/17) |
| Table `workout_logs` in PostgreSQL | ✅ Confirmed with all D-29 columns |

## Key Files

### Created
- **`packages/backend/src/db/schema/workout-logs.ts`** — Drizzle `workout_logs` table with 17 columns (id, userId, planWorkoutId, date, distanceKm, durationMinutes, perceivedEffort, notes, heartRateAvg, heartRateMax, elevationGain, temperature, weatherConditions, routeName, shoes, createdAt, updatedAt)
- **`packages/backend/src/services/workout-log.service.ts`** — `WorkoutLogService` class with 5 static methods: create (with plan chain validation), update, delete, getById, getWeeklyView (planned+actual+freeForm)
- **`packages/backend/src/controllers/workout-log.controller.ts`** — `WorkoutLogController` class matching PlanController pattern
- **`packages/backend/src/routes/workout-log.routes.ts`** — Express router with auth + validation + 5 endpoints
- **`packages/backend/src/tests/workout-log.test.ts`** — 17 integration tests (create, update, delete, getById, weekly view, auth checks)

### Modified
- **`packages/backend/src/db/schema/index.ts`** — Added `export * from './workout-logs'`
- **`packages/backend/src/db/schema/relations.ts`** — Added `workoutLogsRelations`, extended `planWorkoutsRelations` with `logs: many(workoutLogs)`
- **`packages/backend/src/config/schemas.ts`** — Added `createWorkoutLogSchema`, `updateWorkoutLogSchema`, typed exports
- **`packages/backend/src/routes/index.ts`** — Registered `/workouts` route
- **`packages/backend/src/app.ts`** — Added production-mode SPA serving

## State After Completion

Phase 3 progress: Plan 1 of ~4 completed. Ready for Plan 2 (weekly view web UI).

## Self-Check: PASSED

- [x] All created files exist on disk
- [x] All committed: `0a257c3`, `fd59ba7`, `a09a8dd`
- [x] TypeScript compilation: zero errors
- [x] Schema push: successful, table exists
- [x] Integration tests: 17/17 passed
