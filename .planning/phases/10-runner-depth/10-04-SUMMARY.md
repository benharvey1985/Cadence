---
phase: 10-runner-depth
plan: 04
subsystem: api
tags: [express, drizzle, postgres, celebrations, idempotency, vitest]

# Dependency graph
requires:
  - phase: 10-runner-depth
    plan: 01
    provides: milestone_celebrations table with unique (user_id, kind, milestone_key) and kind check
provides:
  - CelebrationService with lazy idempotent PR/streak sync, pending list, and owner-scoped ack
  - getRunningStreak(userId, windowDays) supporting long-streak lookback (400 days)
  - GET /api/celebrations and POST /api/celebrations/:id/seen behind authenticate
affects: [10-05]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Write-on-read sync: every insert is onConflictDoNothing on the unique milestone key"
    - "PR milestones are improvement-only and keyed by the winning workout log id"
    - "Streak milestones use stable streak:<threshold> keys and a static threshold list"
    - "Ack is a single UPDATE ... WHERE id AND user_id AND seen_at IS NULL, 404 on zero rows"

key-files:
  created:
    - packages/backend/src/services/celebration.service.ts
    - packages/backend/src/controllers/celebration.controller.ts
    - packages/backend/src/routes/celebration.routes.ts
    - packages/backend/src/tests/celebration.test.ts
    - packages/backend/src/tests/celebration-routes.test.ts
  modified:
    - packages/backend/src/services/dashboard.service.ts
    - packages/backend/src/routes/index.ts

key-decisions:
  - "PR buckets reuse the dashboard's [5,10,21.1,42.2] ±5% definition so celebrations and the PR panel agree"
  - "PR celebration requires at least two eligible logs in the bucket (improvement only; a first-ever record is not celebrated)"
  - "Streak thresholds [3,7,14,30,60,100,365] run against a 400-day window while the dashboard keeps its 120-day default"
  - "Detail strings are computed server-side to the UI-SPEC contract (interpunct, no parentheses) and rendered verbatim by the client"

requirements-completed: [RUN-03]

# Metrics
duration: 6min
completed: 2026-12-02
---

# Phase 10 Plan 04: Milestone Celebrations Summary

**Exactly-once PR and streak celebration ledger with owner-scoped read/ack endpoints and a 400-day streak window**

## Performance

- **Duration:** ~6 min
- **Started:** 2026-12-02T08:17:24Z
- **Completed:** 2026-12-02T08:23:24Z
- **Tasks:** 2
- **Files modified:** 7

## Accomplishments

- `CelebrationService.syncCelebrations` detects PR improvement and streak thresholds, inserting via `onConflictDoNothing` on `(user_id, kind, milestone_key)` so repeat or concurrent syncs cannot duplicate rows.
- PR rows are keyed `pr:<bucket>:<winningLogId>` and require a second eligible log in the bucket — a first-ever bucket record does not fire.
- Streak rows use stable `streak:<threshold>` keys for `[3,7,14,30,60,100,365]` and call `getRunningStreak(userId, 400)`, so long streaks exceed the dashboard's 120-day default without regressing it.
- Muscle-memory copy matches UI-SPEC: `New 5K personal record` / `24:12 · 4:50/km`; the 7-day streak detail is `Seven days in a row. Keep it going.`, other thresholds use `Keep it going.`.
- `GET /api/celebrations` returns `{ pending }` and `POST /api/celebrations/:id/seen` marks only the caller's unseen row; foreign or missing ids return `404 CELEBRATION_NOT_FOUND`.

## Task Commits

1. **Task 1: Extend streak window and implement CelebrationService sync/list/ack** — `fb9a3ce` (feat)
2. **Task 2: Wire celebration routes/controller and HTTP tests** — `9933b7a` (feat)

## Files Created/Modified

- `packages/backend/src/services/celebration.service.ts` — PR/streak detection, idempotent inserts, pending list, owner-scoped ack
- `packages/backend/src/services/dashboard.service.ts` — `getRunningStreak(userId, windowDays = 120)` with parameterized interval
- `packages/backend/src/controllers/celebration.controller.ts` — `list` / `markSeen` envelope responses
- `packages/backend/src/routes/celebration.routes.ts` — `authenticate`-gated GET `/` and POST `/:id/seen`
- `packages/backend/src/routes/index.ts` — mount `/celebrations`
- `packages/backend/src/tests/celebration.test.ts` — improvement-only, stable-key repeat, streak thresholds, ack ownership
- `packages/backend/src/tests/celebration-routes.test.ts` — 401, list, ack, and 404 ownership cases

## Decisions Made

- Reused the dashboard's bucket/tolerance definition verbatim rather than re-deriving it, so the celebration and the existing PR panel can never disagree.
- Chose the presence of two eligible bucket logs as the "improvement" signal; it is the cheapest query that guarantees a prior record exists and keeps the key tied to the winning log.
- Kept `syncCelebrations` selecting the pending list after writing so a freshly logged run is visible on the same request (lazy write-on-read lifecycle).

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None. Full backend suite: 497 passed / 49 skipped across 27 files; `npx tsc --noEmit` clean.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- RUN-03 backend is ready for the 10-05 UI stack (`MilestoneCelebrationStack`), which renders `title`/`detail` verbatim and posts acks.
- No blockers. 10-03 (plan sharing) remains independent and untouched.

## Self-Check: PASSED

- `packages/backend/src/services/celebration.service.ts` exists
- `packages/backend/src/tests/celebration.test.ts` exists
- `packages/backend/src/tests/celebration-routes.test.ts` exists
- Commits `fb9a3ce` and `9933b7a` exist in git log

---
*Phase: 10-runner-depth*
*Completed: 2026-12-02*
