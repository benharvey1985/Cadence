---
phase: 02-training-plan-engine
plan: 02
subsystem: api
tags: [express, drizzle, periodization, schedule-generation, rest-api]
requires:
  - phase: 02-01
    provides: Drizzle schema, relations, Zod schemas, seed templates
provides:
  - Template browsing API (GET /api/templates, GET /api/templates/:id)
  - Plan CRUD API (POST/GET/GET/:id/PUT/DELETE /api/plans)
  - Schedule generation engine with periodization algorithm
  - Progress stats endpoint (GET /api/plans/:id/progress)
  - All plan routes authenticated and ownership-enforced
affects: [02-03]
tech-stack:
  added: []
  patterns:
    - Drizzle transactions for atomic plan+schedule creation (db.transaction)
    - Drizzle relation queries for nested plan detail (db.query.plans.findFirst with)
    - Config-driven periodization (template JSONB config drives algorithm, not hardcoded)
    - Express 5 route/controller/service middleware chain
key-files:
  created:
    - packages/backend/src/services/template.service.ts
    - packages/backend/src/controllers/template.controller.ts
    - packages/backend/src/routes/template.routes.ts
    - packages/backend/src/services/plan.service.ts
    - packages/backend/src/controllers/plan.controller.ts
    - packages/backend/src/routes/plan.routes.ts
  modified:
    - packages/backend/src/routes/index.ts
key-decisions:
  - "Schedule generation runs in a Drizzle transaction — all weeks/workouts created atomically (D-18)"
  - "Phase boundaries computed via rounding with taper getting remainder"
  - "Workout day rotation: long run alternates between preferred day and opposite weekend day (D-21)"
  - "Progress stats computed in real-time from plan data — no materialized views needed for this phase"
patterns-established:
  - "Service layer: static methods with direct db access (matching auth.service.ts pattern)"
  - "Controller layer: delegates to service, formats response envelope { data, error: null }"
  - "Route layer: authenticate() + validate() middleware chain per endpoint"
  - "Ownership enforcement: all plan queries filter by AND(eq(plan.id), eq(plan.userId))"
requirements-completed: [PLAN-01, PLAN-02, PLAN-03, PLAN-04, PLAN-05]
duration: 10min
completed: 2026-07-17
---

# Plan 02-02: Template + Plan API (Services, Controllers, Routes)

**Template browsing API (PLAN-01), Plan CRUD with schedule generation engine (PLAN-02/03), nested schedule viewing (PLAN-04), and progress tracking (PLAN-05)**

## Performance

- **Duration:** 10 min
- **Started:** 2026-07-17T21:00:00Z
- **Completed:** 2026-07-17T21:10:00Z
- **Tasks:** 2
- **Files modified:** 7

## Accomplishments

- TemplateService with listAll (public metadata only) and getById (full config)
- TemplateController/TemplateRoutes for public browsing (no auth)
- PlanService with full CRUD: create (atomic schedule gen), listByUser, getWithSchedule (nested), update, delete, getProgressStats
- generateSchedule engine: computes phase boundaries (Base/Build/Peak/Taper), weekly mileage progression, workout type distribution, long run day rotation
- PlanController with 6 handlers: create, list, getById, progress, update, remove
- PlanRoutes with authenticate() middleware + validate() for POST/PUT
- All plan queries enforce ownership via AND(eq(id), eq(userId)) per T-02-01 mitigation
- Routes registered in index.ts at /templates and /plans

## Task Commits

1. **Task 1: Create TemplateService + TemplateController + TemplateRoutes + register in index.ts** — `0dd56c4` (feat)
2. **Task 2: Create PlanService + PlanController + PlanRoutes** — `0dd56c4` (feat, same commit)

## Files Created/Modified

- `packages/backend/src/services/template.service.ts` — TemplateService with listAll() and getById()
- `packages/backend/src/controllers/template.controller.ts` — TemplateController with list and getById handlers
- `packages/backend/src/routes/template.routes.ts` — GET / and GET /:id (no auth)
- `packages/backend/src/services/plan.service.ts` — PlanService: create (atomic), listByUser, getWithSchedule, update, delete, getProgressStats, generateSchedule
- `packages/backend/src/controllers/plan.controller.ts` — PlanController with 6 static handlers
- `packages/backend/src/routes/plan.routes.ts` — All plan routes with auth + validation middleware
- `packages/backend/src/routes/index.ts` — Registered templateRouter and planRouter

## Decisions Made

- **Atomic creation** — Plan creation wraps insert + schedule generation in a single Drizzle transaction (per D-18)
- **Phase rounding** — Base, Build, Peak computed via Math.round; Taper always gets remaining weeks
- **Long run rotation** — Odd weeks: preferredLongRunDay, even weeks: opposite weekend day (D-21)
- **Progress stats** — totalCompletedDistance returns null (Phase 3 fills this when workout logging exists)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Express 5 req.params typing**
- **Found during:** Task 1 (TemplateController)
- **Issue:** Express 5 @types/express v5 types params as `string | string[]`, causing type error when passing to service methods expecting `string`
- **Fix:** Added `as string` cast in all controller methods accessing `req.params.id`
- **Files modified:** template.controller.ts, plan.controller.ts
- **Verification:** `npm run typecheck` passes
- **Committed in:** 0dd56c4 (Task 1/2 commit)

**2. [Rule 3 - Blocking] Drizzle relation query orderBy callback type inference**
- **Found during:** Task 2 (PlanService getWithSchedule)
- **Issue:** Drizzle's relation query builder orderBy callback parameters not inferred with strict: true, causing noImplicitAny errors
- **Fix:** Added explicit type annotations for callback parameters using `Record<string, any>` and `{ asc: Function }`
- **Files modified:** plan.service.ts
- **Verification:** `npm run typecheck` passes
- **Committed in:** 0dd56c4 (Task 1/2 commit)

---

**Total deviations:** 2 auto-fixed (2 blocking)
**Impact on plan:** Both fixes necessary for TypeScript strict mode compliance. No scope creep.

## Issues Encountered

- Drizzle relation query orderBy callback type inference doesn't work with strict: true in this version — required explicit parameter typing
- Express 5 route param types differ from Express 4 (string|string[] union vs string)

## Next Phase Readiness

- Complete Template + Plan API ready for testing
- Schedule generation engine implemented with periodization algorithm
- All 5 PLAN requirements implemented
- Ready for Plan 02-03: Tests

---

*Plan: 02-02*
*Completed: 2026-07-17*
