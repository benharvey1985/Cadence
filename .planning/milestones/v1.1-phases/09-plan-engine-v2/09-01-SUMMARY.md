---
phase: 09-plan-engine-v2
plan: 01
subsystem: plan-engine
tags: [types, seed, validation, templates, intermediate, advanced]
dependency_graph:
  requires: []
  provides: [IntermediatePlanConfig, AdvancedPlanConfig, createIntermediateConfig, createAdvancedConfig, intermediatePlanConfigSchema, advancedPlanConfigSchema, tieredPlanConfigSchema, 5k-intermediate, 10k-intermediate, half-marathon-advanced, marathon-advanced]
  affects: [plan-templates.ts, seed.ts, schemas.ts]
tech_stack:
  added: []
  patterns: [factory-functions, type-guards, discriminated-union-validation, seed-idempotency]
key_files:
  created: []
  modified:
    - packages/backend/src/db/schema/plan-templates.ts
    - packages/backend/src/db/seed.ts
    - packages/backend/src/config/schemas.ts
decisions:
  - Used factory functions (createIntermediateConfig, createAdvancedConfig) as single source of truth for tier configs, avoiding config drift between seed and generators (Pitfall 4 from RESEARCH.md)
  - Intermediate tier: 2 quality sessions/week, moderate long-run progression, max 55-65km/week, cohort window of 4 sessions
  - Advanced tier: 3 quality sessions/week, aggressive progression, max 85-120km/week, includesDoubleDays, cohort window of 5 sessions
  - Template slugs follow {distance}-{tier} pattern: 5k-intermediate, 10k-intermediate, half-marathon-advanced, marathon-advanced
  - generatorVersion values: 'intermediate-v1' and 'advanced-v1' for dispatch in PlanService
  - Zod discriminated union (tieredPlanConfigSchema) enables runtime validation of any template config by tier field
metrics:
  duration_seconds: 1200
  completed_date: "2026-12-01"
  tasks_completed: 3
  files_modified: 3
  lines_added: 236
  lines_removed: 4
---

# Phase 09 Plan 01: Intermediate/Advanced Template Types, Seed Data, and Validation Schemas Summary

**One-liner:** Established three-tier template type system with factory functions, seeded four new intermediate/advanced templates, and added Zod discriminated-union validation for all template configs.

## Changes Made

### Task 1: Type Definitions and Factory Functions (`plan-templates.ts`)
- Added `IntermediatePlanConfig` type extending `TemplateConfig` with:
  - `tier: 'intermediate'`
  - `qualitySessionsPerWeek: 2`
  - `longRunProgression: 'moderate' | 'aggressive'`
  - `maxWeeklyMileage: number`
  - `cohortWindowSessions: 4`
- Added `AdvancedPlanConfig` type extending `TemplateConfig` with:
  - `tier: 'advanced'`
  - `qualitySessionsPerWeek: 3`
  - `longRunProgression: 'aggressive'`
  - `maxWeeklyMileage: number`
  - `includesDoubleDays: boolean`
  - `cohortWindowSessions: 5`
- Exported factory functions `createIntermediateConfig(baseConfig, overrides)` and `createAdvancedConfig(baseConfig, overrides)` for single source of truth
- Exported type guards `isIntermediatePlanConfig()` and `isAdvancedPlanConfig()` checking `tier` field and required properties
- Updated `planTemplates` table `config` column type to include new config types

### Task 2: Seed Data (`seed.ts`)
- Imported factory functions from `plan-templates.ts`
- Added four new template entries using factories with tier-appropriate overrides:
  - `5k-intermediate` (intermediate-v1, 10 weeks, 4 days/week, max 55km/week)
  - `10k-intermediate` (intermediate-v1, 12 weeks, 5 days/week, max 65km/week)
  - `half-marathon-advanced` (advanced-v1, 16 weeks, 6 days/week, max 85km/week, includesDoubleDays: true)
  - `marathon-advanced` (advanced-v1, 20 weeks, 6 days/week, max 120km/week, includesDoubleDays: true)
- Each template uses factory with intensity zone overrides (tighter buffers than legacy for intermediate, tighter still for advanced)
- `db:seed` runs idempotently via `onConflictDoNothing`

### Task 3: Zod Validation Schemas (`schemas.ts`)
- Created `baseTemplateConfigSchema` for shared TemplateConfig shape (phases, intensityZones, duration, days/week)
- Created `beginnerPlanConfigSchema` for beginner-5k-v1 config validation
- Created `legacyTemplateConfigSchema` for legacy generator configs (passthrough for flexibility)
- Created `intermediatePlanConfigSchema` with strict tier-specific constraints:
  - `tier: 'intermediate'`, `qualitySessionsPerWeek: 2`, `longRunProgression: enum['moderate','aggressive']`, `maxWeeklyMileage: ≤100`, `cohortWindowSessions: 4`
- Created `advancedPlanConfigSchema` with strict tier-specific constraints:
  - `tier: 'advanced'`, `qualitySessionsPerWeek: 3`, `longRunProgression: 'aggressive'`, `maxWeeklyMileage: ≤150`, `includesDoubleDays: boolean`, `cohortWindowSessions: 5`
- Exported `tieredPlanConfigSchema` discriminated union on `tier` field covering all four tiers
- Exported inferred TypeScript types for each schema

## Verification Results

- **TypeScript compilation**: Clean (no errors) across all three modified files
- **Test suite**: 452 tests pass, 49 skipped (no regressions)
- **db:seed**: Completes successfully, inserts four new templates idempotently
- **Acceptance criteria met**: All 11 criteria from plan satisfied

## Deviations from Plan

None — plan executed exactly as written.

## Threat Flags

None — no new security surface introduced beyond validated JSONB configs.

## Commits

| Hash | Message |
|------|---------|
| 4a8534a | feat(09-plan-engine-v2-01): add IntermediatePlanConfig and AdvancedPlanConfig types with factories and type guards |
| 7aee85f | feat(09-plan-engine-v2-01): add four intermediate/advanced templates to seed using factory functions |
| 4cbcd12 | feat(09-plan-engine-v2-01): add Zod validation schemas for intermediate/advanced template configs |

## Self-Check: PASSED

All created/modified files exist, all commits verified, TypeScript compiles, tests pass.