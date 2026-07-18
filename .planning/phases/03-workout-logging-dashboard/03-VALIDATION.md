---
phase: 3
slug: workout-logging-dashboard
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-07-18
---

# Phase 3 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ^4.x (existing backend) + @testing-library/react (new for web) |
| **Config file** | `packages/backend/vitest.config.ts` (existing) + `packages/web/vitest.config.ts` (new) |
| **Quick run command** | `npm test -w packages/backend` |
| **Full suite command** | `npm test` (runs all workspaces) |
| **Estimated runtime** | ~30 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm test -w packages/backend`
- **After every plan wave:** Run `npm test`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 03-01-01 | 01 | 1 | WRK-01 | T-3-01 | Workout log creation validates input via Zod | Integration | `npx vitest run --reporter verbose src/tests/workout-log.test.ts -t "creates workout log"` | ❌ W0 | ⬜ pending |
| 03-01-02 | 01 | 1 | WRK-02 | T-3-01 | Edit/delete filters by userId | Integration | `npx vitest run --reporter verbose src/tests/workout-log.test.ts -t "edits workout log"` | ❌ W0 | ⬜ pending |
| 03-01-03 | 01 | 1 | WRK-03 | T-3-01 | Planned vs actual join returns correct fields | Integration | `npx vitest run --reporter verbose src/tests/workout-log.test.ts -t "planned vs actual"` | ❌ W0 | ⬜ pending |
| 03-01-04 | 01 | 1 | WRK-04 | — | PR computation for standard distances within ±5% | Integration | `npx vitest run --reporter verbose src/tests/workout-log.test.ts -t "personal records"` | ❌ W0 | ⬜ pending |
| 03-01-05 | 01 | 1 | WEEK-01 | — | Weekly view returns 7 days with correct dayIndex | Integration | `npx vitest run --reporter verbose src/tests/workout-log.test.ts -t "weekly view"` | ❌ W0 | ⬜ pending |
| 03-01-06 | 01 | 1 | WEEK-02 | — | Mark done/skipped creates log with plan_workout_id | Integration | `npx vitest run --reporter verbose src/tests/workout-log.test.ts -t "mark done"` | ❌ W0 | ⬜ pending |
| 03-02-01 | 02 | 2 | DASH-01 | — | Monthly mileage grouped aggregation | Integration | `npx vitest run --reporter verbose src/tests/dashboard.test.ts -t "monthly mileage"` | ❌ W0 | ⬜ pending |
| 03-02-02 | 02 | 2 | DASH-02 | — | Rolling average pace trends | Integration | `npx vitest run --reporter verbose src/tests/dashboard.test.ts -t "pace trends"` | ❌ W0 | ⬜ pending |
| 03-02-03 | 02 | 2 | DASH-03 | — | Running streak with grace days | Integration | `npx vitest run --reporter verbose src/tests/dashboard.test.ts -t "running streak"` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/backend/src/tests/workout-log.test.ts` — stubs for WRK-01 through WRK-04, WEEK-01, WEEK-02
- [ ] `packages/backend/src/tests/dashboard.test.ts` — stubs for DASH-01 through DASH-03
- [ ] `packages/web/vitest.config.ts` — new Vitest config for frontend tests
- [ ] `packages/web/src/tests/setup.ts` — test setup for React Testing Library

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Weekly view calendar grid renders correctly | WEEK-01 | Visual layout and responsive behavior | Open weekly view in browser, verify 7 columns render, workout cards show planned info |
| Dashboard chart rendering | DASH-02 | Visual correctness of LineChart/BarChart | Open dashboard, verify mile bar chart and pace trend line chart render with data |
| Quick-mark UX flow | WRK-01 | Visual/interaction flow from plan to prefill | Tap planned workout in weekly view, verify form opens with prefilled values |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
