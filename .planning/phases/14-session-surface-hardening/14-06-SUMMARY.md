---
phase: 14-session-surface-hardening
plan: 06
subsystem: plans, social
tags: [lean, pacing, messaging, clubs, docs]
status: complete
requires:
  - 14-02
  - 14-03
  - 14-04
provides:
  - raceDayPacing on GET /plans/:id/projection
  - message mark-read wiring
  - club self-leave
affects:
  - packages/backend/src/services/plan.service.ts
  - packages/web/src/pages/Plans.tsx
tech-stack:
  added: []
  patterns:
    - shared private helper for pace derivation
key-files:
  created: []
  modified:
    - packages/backend/src/routes/plan.routes.ts
    - packages/backend/src/controllers/plan.controller.ts
    - packages/backend/src/services/plan.service.ts
    - packages/backend/src/services/club.service.ts
    - packages/backend/src/tests/plan.test.ts
    - packages/backend/src/tests/plan-service-generation.test.ts
    - packages/backend/src/tests/visibility.integration.test.ts
    - packages/web/src/pages/Plans.tsx
    - packages/web/src/pages/MessageThread.tsx
    - packages/web/src/pages/ClubDetail.tsx
    - e2e/specs/social.spec.ts
    - docs/API.md
    - .planning/milestones/v1.1-phases/10-runner-depth/10-VERIFICATION.md
decisions:
  - Removed the orphan progress endpoint outright instead of fixing totalCompletedDistance/weeksElapsed for a caller that does not exist.
  - Self-removal skips only the admin check; the last-admin guard stays on the delete path.
  - Pacing shipped as a compact panel inside RaceGoalPanel, not a full split table.
  - The audit's GET /plans/:id/revisions finding is stale: no route ever existed, so nothing was added.
metrics:
  duration: ~8m
  completed: 2026-12-04
  tasks: 3
  commits: 3
  files: 13
actuals:
  tokens: 7373
  tasks: 3
  commits: 3
plan_head_before: 0592745
plan_head_after: 268161a
---

# Phase 14 Plan 06: Session Surface Hardening (LEAN) Summary

Removed the orphan plan-progress endpoint, wired message mark-read and club self-leave, exposed race-day pacing on the projection with a compact panel, and corrected the Phase 10 verification body.

## Tasks

1. **Remove the orphan plan progress endpoint and fix the W10 report body** — dropped the route, controller handler, `getProgressStats`, the mocked tests and the docs section; replaced the tests with a 404 regression case; Phase 10 body now says `passed`. Commit `a5ca571`.
2. **Wire mark-read and self-leave** — `removeMember` skips `requireAdmin` only when the caller removes themselves (last-admin guard intact); `MessageThread` marks inbound unread messages read on open (one PUT per message, StrictMode-safe); `ClubDetail` shows Join only to non-members and Leave to members. DB cases plus two Playwright assertions. Commit `0ccdae9`.
3. **Race-day pacing on the projection** — extracted `deriveRaceDayPacing` shared by `getWithSchedule` and `buildProjection`; `raceDayPacing` added to the projection payload and documented; `RaceGoalPanel` renders target pace, negative-split guidance and the finish split. Commit `268161a`.

## Verification

| Command | Result |
|---------|--------|
| `npx vitest run src/tests/plan.test.ts` (backend) | 27 passed |
| `RUN_DB_TESTS=1 DATABASE_URL=...cadence_test npx vitest run src/tests/visibility.integration.test.ts` | 15 passed |
| `npx vitest run src/tests/plan-service-generation.test.ts` | 11 passed |
| `npx vitest run` (backend, full) | 639 passed, 85 skipped |
| `npx vitest run packages/web` | 11 passed |
| `npx tsc --noEmit` (backend) | exit 0 |
| `npx tsc -b` (web) | exit 0 |
| `npx playwright test e2e/specs/social.spec.ts` | 15 passed |

Backend count moved 640 → 639: two progress tests removed, one 404 regression added. No new dependency.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical documentation] Documented the projection endpoint from scratch**
- **Found during:** Task 3
- **Issue:** `docs/API.md` had no `GET /plans/:id/projection` section, so there was no example to extend with `raceDayPacing`.
- **Fix:** Added the endpoint section with a `raceDayPacing` example and the null case.
- **Files modified:** `docs/API.md`
- **Commit:** `268161a`

**2. [Rule 2 - Missing critical docs] Updated the member-removal docs for self-leave**
- **Found during:** Task 2
- **Issue:** `DELETE /clubs/:id/members/:userId` was documented as admin-only, which the new permission rule contradicts.
- **Fix:** Documented self-leave and the `400 LAST_ADMIN` guard.
- **Files modified:** `docs/API.md`
- **Commit:** `0ccdae9` (task 2; `docs/API.md` sat in task 1's file list, but the edit belongs to this behaviour change)

**3. [Rule 1 - Bug] De-duplicated the mark-read PUTs**
- **Found during:** Task 2 Playwright run
- **Issue:** React StrictMode double-invokes effects in dev, firing the read PUT twice and failing the "exactly one" assertion.
- **Fix:** A `Set` ref records messages already marked, so each message gets one PUT.
- **Files modified:** `packages/web/src/pages/MessageThread.tsx`
- **Commit:** `0ccdae9`

**4. [Rule 3 - Blocking] Adjusted the existing join-button e2e mock**
- **Found during:** Task 2
- **Issue:** The default club mock lists `user-1` as a member, so "Join Club" no longer renders for the current user; the old test would fail.
- **Fix:** The join test now fulfils a mock with `user-1` filtered out of `members`.
- **Files modified:** `e2e/specs/social.spec.ts`
- **Commit:** `0ccdae9`

## Notes

- The audit's `GET /plans/:id/revisions` finding (W8) is stale: no route or handler ever existed. No code was added.
- Admin-only `PUT /clubs/:id` and `DELETE /clubs/:id` were kept and remain documented as admin-only, per the plan's recommendation.
- `getWithSchedule` now always sets `raceDayPacing` (null when no pace/distance) instead of leaving the key absent; the web client only reads the projection copy.
- The plan's Task 1 `<verify>` runs `rg` against `.planning/...` after `cd packages/backend`, which cannot resolve from there; the regex check was run from the repo root instead and passed.

## Known Stubs

None.

## Self-Check: PASSED

- `packages/backend/src/services/plan.service.ts` exists and contains `deriveRaceDayPacing`.
- Commits `a5ca571`, `0ccdae9`, `268161a` are ancestors of HEAD.
