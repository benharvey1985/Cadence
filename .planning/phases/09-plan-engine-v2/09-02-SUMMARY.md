---
phase: 09-plan-engine-v2
plan: 02
subsystem: pacing
tags:
  - pacing
  - race-day-guidance
  - tdd
  - pure-functions
dependency_graph:
  requires: []
  provides:
    - calculateRacePacing(targetRacePace, distanceKm)
    - parsePace(paceStr)
    - formatPace(secPerKm, unit)
    - RacePacingGuidance type
  affects:
    - packages/backend/src/services/plan.service.ts (future integration)
tech_stack:
  added: []
  patterns:
    - "Pure functions with no side effects"
    - "Strict regex validation (ReDoS prevention per threat model T-09-02-01)"
    - "Km/mi conversion using 1.60934 factor"
    - "TDD with vitest: 34 tests covering all behaviors"
key_files:
  created:
    - packages/backend/src/services/pacing.service.ts
    - packages/backend/src/tests/pacing.test.ts
  modified: []
decisions:
  - "Negative split differential set to ~5% total (first half +2.5%, second half -2.5%) per RESEARCH.md"
  - "Nutrition cues every 5km for half marathon+, every 3km for 10K and shorter"
  - "Effort zones static: start RPE 4-5, middle RPE 6-7, finish RPE 8-9"
  - "Null targetRacePace returns effort-only guidance (no pace splits) per ENG-03"
  - "Strict regex ^\\d+:\\d{2}/(km|mi)$ prevents ReDoS (T-09-02-01 mitigation)"
metrics:
  duration_seconds: 420
  completed_date: "2026-12-01"
  files_created: 2
  files_modified: 0
  tests_added: 34
  tests_passing: 452
---

# Phase 09 Plan 02: Race-Day Pacing Service Summary

**One-liner:** Implemented pure-function pacing service with parsePace/formatPace/calculateRacePacing, strict regex validation, km/mi conversion, negative-split guidance, effort zones, and nutrition cues — 34 TDD tests passing.

## Overview

Created `pacing.service.ts` implementing the race-day pacing calculator per ENG-03 requirements. The service derives structured pacing guidance from a plan's `targetRacePace` and race distance, including even splits, negative-split strategy, effort zones (RPE-based), and timed nutrition cues. All functions are pure with no side effects, enabling easy testing and reuse.

## Implementation Details

### `packages/backend/src/services/pacing.service.ts`

Exports four public APIs:

1. **`parsePace(paceStr: string): number`**
   - Strict regex `/^(\d+):(\d{2})\/(km|mi)$/` prevents ReDoS (threat model T-09-02-01)
   - Returns seconds per km (converts mi → km using 1.60934 factor)
   - Throws descriptive `Error` on invalid format

2. **`formatPace(secPerKm: number, unit: 'km' | 'mi' = 'km'): string`**
   - Converts sec/km to "M:SS/km" or "M:SS/mi" (mi = sec/km × 1.60934)
   - Zero-pads seconds

3. **`calculateRacePacing(targetRacePace: string | null, distanceKm: number): RacePacingGuidance`**
   - If `targetRacePace` is null: returns effort-only guidance (RPE zones only, empty splits/cues)
   - Even splits: one per km (ceil distance), each at target pace, cumulative time tracked
   - Negative split: first half ~2.5% slower (×1.025), second half ~2.5% faster (×0.975) → ~5% total differential
   - Effort zones: static strings per RESEARCH.md (start RPE 4-5, middle RPE 6-7, finish RPE 8-9)
   - Nutrition cues: every 5km (half marathon+), every 3km (10K and shorter), rotating gel/water/electrolyte

4. **`RacePacingGuidance` interface** — matches RESEARCH.md exactly:
   ```typescript
   {
     targetPacePerKm: string;
     targetPacePerMile: string;
     evenSplits: [{ km, split, cumulative }];
     negativeSplitGuidance: { firstHalfPace, secondHalfPace, rationale } | null;
     effortZones: { start, middle, finish };
     nutritionCues: [{ km, cue }];
   }
   ```

### `packages/backend/src/tests/pacing.test.ts`

34 comprehensive unit tests covering:

| Suite | Tests | Coverage |
|-------|-------|----------|
| `parsePace` | 9 | Valid km/mi, edge cases (0:00, 59:59), invalid formats, whitespace trimming |
| `formatPace` | 7 | km/mi output, zero-padding, round-trip with parsePace, default unit |
| `calculateRacePacing - with targetRacePace` | 14 | 5K/10K/half/marathon distances, splits accuracy ±1 sec/km, negative split ~2-3%, effort zones, nutrition cues intervals & text |
| `calculateRacePacing - without targetRacePace` | 4 | Effort-only guidance, empty splits/cues, null negativeSplitGuidance |

All tests use `expect().toBe()` for exact values and `expect().toBeCloseTo()` for pace comparisons (±1 sec tolerance).

## Verification Results

- ✅ All 34 pacing tests pass
- ✅ Full backend suite: 452 tests pass (34 new + 418 existing), 0 regressions
- ✅ TypeScript compiles cleanly (`npm run typecheck`)
- ✅ Splits accuracy: even splits within ±1 sec/km of target pace
- ✅ Negative split: second half 2-3% faster than first half (~5% total differential)
- ✅ Null `targetRacePace` returns effort zones only, no pace splits
- ✅ Strict regex prevents ReDoS (T-09-02-01 mitigation)
- ✅ No new dependencies (uses only `node:crypto` built-in for other services; pacing uses zero deps)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Case-sensitive test assertion for rationale string**
- **Found during:** Test execution (1 test failed)
- **Issue:** Test expected `'negative split'` (lowercase) but rationale string starts with `'Negative split'` (capitalized)
- **Fix:** Changed test to use `.toLowerCase()` for case-insensitive check
- **Files modified:** `packages/backend/src/tests/pacing.test.ts` (line 191)
- **Commit:** 45b050f

## Threat Flags

| Flag | File | Description |
|------|------|-------------|
| threat_flag: pace_parsing | packages/backend/src/services/pacing.service.ts | Strict regex prevents ReDoS; input validation throws on malformed pace strings |

## Next Steps

Per 09-RESEARCH.md key links, `PlanService.generateSchedule` (later plan) will attach pacing to plan output via `calculateRacePacing`. The service is ready for integration.

## Self-Check: PASSED

- Created files exist: pacing.service.ts, pacing.test.ts, 09-02-SUMMARY.md
- Commits verified: 45b050f (test), 9963aa7 (docs)
- All 452 backend tests pass
- TypeScript compiles cleanly