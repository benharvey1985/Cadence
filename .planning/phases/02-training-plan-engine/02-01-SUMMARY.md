---
phase: 02-training-plan-engine
plan: 01
subsystem: database
tags: [drizzle, postgres, zod, jsonb, seed-data]
requires: []
provides:
  - Drizzle schema with 4 new tables (plan_templates, plans, plan_weeks, plan_workouts)
  - Drizzle relations for nested plan→weeks→workouts queries
  - Zod validation schemas for plan creation/update
  - Idempotent seed script populating 5 templates
  - db:seed npm script
  - Schema pushed and 5 templates seeded to PostgreSQL
affects: [02-02, 02-03]
tech-stack:
  added: []
  patterns:
    - JSONB config column pattern for template periodization rules
    - Drizzle relations for nested query joins
    - Drizzle transactions for atomic plan+schedule creation
    - Idempotent seed script pattern
key-files:
  created:
    - packages/backend/src/db/schema/plan-templates.ts
    - packages/backend/src/db/schema/plans.ts
    - packages/backend/src/db/schema/plan-weeks.ts
    - packages/backend/src/db/schema/plan-workouts.ts
    - packages/backend/src/db/schema/relations.ts
    - packages/backend/src/db/seed.ts
  modified:
    - packages/backend/src/db/schema/index.ts
    - packages/backend/src/config/schemas.ts
    - packages/backend/package.json
key-decisions:
  - "Template periodization config stored as JSONB, not hardcoded — enables DB-driven template additions (D-17)"
  - "plan-weeks and plan-workouts omit updatedAt (generated data not updated in this phase)"
  - "Seed scripts use idempotent skip-if-exists pattern for safe re-runs"
  - "Drizzle relations file separate from schema files for clean organization"
patterns-established:
  - "Schema tables: uuid PKs, snake_case column names, timestamps, text() instead of pgEnum"
  - "Drizzle relations: relations() from drizzle-orm with one/many for nested queries"
  - "Validation: Zod schemas in config/schemas.ts with z.infer type exports"
requirements-completed: [PLAN-01, PLAN-02, PLAN-03]
duration: 12min
completed: 2026-07-17
---

# Plan 02-01: Database Schema + Config + Relations + Seed Infrastructure

**Four new Drizzle schema tables (plan_templates, plans, plan_weeks, plan_workouts) with Drizzle relations, Zod validation, and idempotent seed data for 5 pre-built templates**

## Performance

- **Duration:** 12 min
- **Started:** 2026-07-17T20:48:00Z
- **Completed:** 2026-07-17T21:00:00Z
- **Tasks:** 3
- **Files modified:** 9

## Accomplishments

- Four new Drizzle schema files with FKs, unique constraints, and JSONB config
- Drizzle relations for plan→weeks→workouts nested queries
- Zod schemas (createPlanSchema, updatePlanSchema) with TypeScript types
- Idempotent seed script with 5 template configs (5K, 10K, Half Marathon, Marathon, Custom)
- `db:seed` npm script added to package.json
- Schema pushed to PostgreSQL via drizzle-kit push
- 5 templates seeded and verified — re-running is idempotent

## Task Commits

1. **Task 1: Create four Drizzle schema files + update schema exports** — `48d85c9` (feat)
2. **Task 2: Create Drizzle relations + Zod schemas + seed script + package.json script** — `c733d28` (feat)
3. **Task 3: Schema push + seed execution** — auto-approved (DB operations, no file changes)

## Files Created/Modified

- `packages/backend/src/db/schema/plan-templates.ts` — Template model with TemplateConfig JSONB column
- `packages/backend/src/db/schema/plans.ts` — Plan model with FK to users and planTemplates
- `packages/backend/src/db/schema/plan-weeks.ts` — Week model with is_adjusted + adjustment_metadata (Phase 3+ affordance)
- `packages/backend/src/db/schema/plan-workouts.ts` — Workout slot model with unique(planWeekId, dayIndex)
- `packages/backend/src/db/schema/relations.ts` — Drizzle relations for nested queries
- `packages/backend/src/db/schema/index.ts` — Exports all four new tables
- `packages/backend/src/config/schemas.ts` — createPlanSchema, updatePlanSchema, CreatePlanInput, UpdatePlanInput
- `packages/backend/src/db/seed.ts` — Idempotent seed script with 5 template configs
- `packages/backend/package.json` — Added db:seed script

## Decisions Made

- **Separate relations file** — Created dedicated relations.ts rather than inlining relations into services (cleaner organization, reusable import)
- **plan-weeks no updatedAt** — Generated schedule data is not user-editable in this phase, so updatedAt omitted per research guidance
- **Template seed data uses mid-range generic config for Custom template** — Default 40/35/15/10 splits with moderate progression

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered

- PostgreSQL Docker container needed to be started — was not running at phase start. Started via `docker compose up -d db`.
- Seed script required DATABASE_URL and JWT_SECRET environment variables — supplied inline.

## Next Phase Readiness

- Schema foundation complete and pushed to database
- 5 templates seeded and queryable
- Ready for Plan 02-02: Template + Plan API services, controllers, routes
- Ready for Plan 02-03: Tests

---

*Plan: 02-01*
*Completed: 2026-07-17*
