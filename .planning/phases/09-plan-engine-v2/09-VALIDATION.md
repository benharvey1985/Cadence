---
phase: 9
slug: plan-engine-v2
date: 2026-12-01
validation_version: 1
nyquist_enabled: true
---

# Phase 9 Validation Strategy

**Phase:** 9 — Plan Engine v2
**Goal:** Tiered templates (beginner/intermediate/advanced), adaptive progression for all tiers, race-day pacing guidance.

---

## Validation Architecture

### Dimension 1: Template Tier Correctness (ENG-01)

**Requirement:** Intermediate and advanced templates generate schedules reflecting their tier (mileage, quality sessions, long-run progression).

**Validation Tests:**
```bash
# 1. Template list returns all tiers
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/template.test.ts -t "intermediate"

# 2. Intermediate template creates plan with correct defaults
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/plan-service-generation.test.ts -t "intermediate"

# 3. Advanced template creates plan with correct defaults
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/plan-service-generation.test.ts -t "advanced"

# 4. Schedule reflects tier config: qualitySessionsPerWeek, maxWeeklyMileage, longRunProgression
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/intermediate-plan.test.ts
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/advanced-plan.test.ts
```

**Pass Criteria:**
- Template seed contains `5k-intermediate`, `10k-intermediate`, `half-marathon-advanced`, `marathon-advanced`
- Generator dispatch in `PlanService.generateSchedule` handles `intermediate-v1` / `advanced-v1`
- Generated weeks show tier-appropriate mileage caps and quality session counts

---

### Dimension 2: Adaptive Progression Without Auto-Advance (ENG-02)

**Requirement:** Missed workouts and injury signals adjust schedule without auto-advancing progression.

**Validation Tests:**
```bash
# 1. Missed workout (skipReason=fatigue) → recommendation 'hold' or 'repeat', not 'progress'
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/recommendation-intermediate.test.ts -t "missed"
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/recommendation-advanced.test.ts -t "missed"

# 2. Pain flag → safety lock created + recommendation 'stop'
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/workout-safety.integration.test.ts -t "pain"

# 3. Injury skip → safety lock + no auto-advance
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/workout-safety.integration.test.ts -t "injury"

# 4. Recommendation apply does not advance stage on amber/red
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/recommendation-apply.integration.test.ts -t "amber"

# 5. Cohort window per tier: beginner=3, intermediate=4, advanced=5 sessions
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/recommendation-intermediate.test.ts -t "cohort-window"
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/recommendation-advanced.test.ts -t "cohort-window"
```

**Pass Criteria:**
- `buildRecommendation` accepts non-beginner `generatorVersion` (no `UNSUPPORTED_PLAN`)
- Cohort window configurable per tier via template config
- `futureWorkoutDiff` applied via `regenerateFutureSchedule` preserves adaptation history
- Safety lock created for pain/illness/injury; recommendation returns `stop` action

---

### Dimension 3: Race-Day Pacing Guidance (ENG-03)

**Requirement:** Plans with `targetRacePace` include structured race-day pacing guidance.

**Validation Tests:**
```bash
# 1. Plan with targetRacePace includes raceDayPacing object
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/pacing.test.ts -t "includes"

# 2. Even splits match target pace ±1 sec/km
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/pacing.test.ts -t "splits"

# 3. Negative split guidance ~2-3% faster second half
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/pacing.test.ts -t "negative"

# 4. Effort zones and nutrition cues present
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/pacing.test.ts -t "effort|nutrition"

# 5. Plans without targetRacePace show effort-only guidance (no splits)
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/pacing.test.ts -t "no-target"
```

**Pass Criteria:**
- `pacing.service.ts` exports `calculateRacePacing(targetRacePace, distanceKm)`
- `RacePacingGuidance` contains: `evenSplits`, `negativeSplitGuidance`, `effortZones`, `nutritionCues`
- Beginner plans (no targetRacePace) show RPE zones only, no pace splits
- Pace parsing handles "X:YY/km" and "X:YY/mi" with strict regex (no ReDoS)

---

### Dimension 4: Regression Preservation (REG-01, REG-02)

**Requirement:** Existing beginner 5K generation and safety-lock behavior unchanged.

**Validation Tests:**
```bash
# 1. Beginner 5K generation unchanged
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/plan-service-generation.test.ts -t "beginner"

# 2. Safety lock behavior unchanged
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/safety-lock-routes.test.ts

# 3. Full backend suite passes
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend
```

**Pass Criteria:**
- All 467 existing tests pass
- Beginner 5K stages, prescriptions, run/walk ratios identical
- Safety lock activation/clearance workflow identical

---

### Dimension 5: Integration & Idempotency

**Requirement:** Schedule regeneration preserves adaptation history; recommendation fingerprinting prevents replay.

**Validation Tests:**
```bash
# 1. regenerateFutureSchedule preserves isAdjusted + adjustmentMetadata
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/plan-service-update.test.ts -t "regeneration-preserves"

# 2. Recommendation fingerprint prevents replay on same schedule version
npx vitest run --config packages/backend/vitest.config.ts --root packages/backend src/tests/recommendation.test.ts -t "fingerprint"
```

**Pass Criteria:**
- `planWeeks.isAdjusted` and `adjustmentMetadata` survive regeneration
- `previewFingerprint` / `evidenceFingerprint` in `planRevisions` prevent duplicate application

---

## Coverage Mapping

| Requirement | Validation Dimensions |
|-------------|----------------------|
| ENG-01 (templates) | 1, 4 |
| ENG-02 (adaptation) | 2, 4, 5 |
| ENG-03 (pacing) | 3 |
| REG-01 (beginner) | 4 |
| REG-02 (safety locks) | 2, 4 |

---

## CI Integration

Add to `.github/workflows/ci.yml` (lint-and-typecheck job):
```yaml
- run: cd packages/backend && npx vitest run
```

Run full suite before phase verification gate.

---

## Acceptance Thresholds

| Dimension | Threshold |
|-----------|-----------|
| Template tiers | All 4 new templates generate schedules |
| Adaptation | 100% of missed/injury cases produce correct action |
| Pacing | Splits ±1 sec/km, negative split 2-3% |
| Regression | 0 test regressions (467/467 pass) |
| Integration | History preserved, fingerprinting works |