---
phase: 9
plan: 03
status: complete
completed: 2026-12-01T12:00:00.000Z
backfilled: 2026-12-02
commits:
  - 6555816: feat(09-03,09-04): add intermediate and advanced plan generators
---

# Plan 09-03 Summary: Intermediate Plan Generator

## Objective
Add the intermediate tier: config type and generator, dispatch from `PlanService.generateSchedule`, and level-aware generation tests.

## Tasks Completed

### Task 1: `intermediate-plan.ts`
- Added `generateIntermediateSchedule` and `isIntermediatePlanConfig` alongside the beginner generator.
- Intermediate prescriptions, weekly structure, and stage progression derive from the template config; generator version `intermediate-v1`.

### Task 2: Dispatch from `PlanService.generateSchedule`
- `plan.service.ts` now branches on `template.generatorVersion`; intermediate templates are guarded by `isIntermediatePlanConfig` and raise `422 INVALID_INTERMEDIATE_TEMPLATE` for a malformed config.
- Plan creation snapshots the intermediate rules into `rulesSnapshot` and generates the first stage.

### Task 3: Tests
- Level-aware generation is covered in `packages/backend/src/tests/plan-service-generation.test.ts` (intermediate 5K at 4 days/week, intermediate 10K at 5 days/week).
- Deviation from plan: the standalone `intermediate-plan.test.ts` was not created; coverage landed in the consolidated `plan-service-generation.test.ts` suite. No coverage was dropped.

## Verification
- `cd packages/backend && npx vitest run` → 459 passed / 49 skipped; intermediate generation cases green.
