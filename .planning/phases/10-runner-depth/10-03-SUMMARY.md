---
phase: 10-runner-depth
plan: 03
subsystem: api
tags: [express, zod, drizzle, plan-sharing, vitest]

# Dependency graph
requires:
  - phase: 10-runner-depth
    plan: 01
    provides: plans.shared_from_plan_id / shared_from_user_id provenance columns
  - phase: 10-runner-depth
    plan: 02
    provides: schema/service/controller/route layout for plan endpoints
provides:
  - POST /api/plans/:id/share creating an independent paused copy for another user
  - PlanService.share with recipient-by-email lookup and source immutability
  - sharePlanSchema (strict, trimmed email) validated at the route boundary
affects: [10-05, phase-11]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Share = duplicate copy loop + recipient ownership + provenance, with the single-active archive block removed"
    - "Cross-tenant read is ownership-scoped in the WHERE clause so non-owners get the same 404 as a missing plan"
    - "Recipient lookup by lower(email) + isActive, exact match, generic 404 (no enumeration)"

key-files:
  created:
    - packages/backend/src/tests/plan-share.test.ts
    - packages/backend/src/tests/plan-share-routes.test.ts
  modified:
    - packages/backend/src/config/schemas.ts
    - packages/backend/src/services/plan.service.ts
    - packages/backend/src/controllers/plan.controller.ts
    - packages/backend/src/routes/plan.routes.ts

key-decisions:
  - "Share copies structure only (weeks/workouts) and never logs, revisions, safety locks or progress flags"
  - "Shared copy is created status='paused' with scheduleVersion=1 and no archive of the recipient's active plan"
  - "Recipient email is trimmed and validated at the Zod boundary; lookup is exact and active-only"

patterns-established:
  - "Copy-on-share: provenance columns point at the source row while all mutable state starts fresh"
  - "Service-level share tests use a chainable thenable fake tx and assert table targets to prove immutability"

requirements-completed: [RUN-02]

# Metrics
duration: 9min
completed: 2026-12-02
---

# Phase 10 Plan 03: Plan Sharing Summary

**Cross-user plan sharing as an independent paused copy with provenance, validated recipient email, and a provably read-only source**

## Performance

- **Duration:** ~9 min
- **Tasks:** 2
- **Files modified:** 4 modified, 2 created

## Accomplishments

- `POST /api/plans/:id/share` creates a recipient-owned copy (`status: 'paused'`, `scheduleVersion: 1`, `sharedFromPlanId`/`sharedFromUserId`) without touching the source row or its children.
- Recipient resolution is an exact, case-insensitive, active-only `users.email` lookup: unknown/disabled → 404 `RECIPIENT_NOT_FOUND`, self → 400 `CANNOT_SHARE_WITH_SELF`, non-owner source → 404 `PLAN_NOT_FOUND`.
- Copy loop clones weeks and workouts with remapped ids; `isCompleted`, `isAdjusted`, `adjustmentMetadata`, logs, revisions and safety locks are not copied, and the recipient's active plan is not archived.
- `sharePlanSchema` is strict and trims the email; unknown fields or malformed emails return 400 `VALIDATION_ERROR` before the service is called.
- Vanished-template FK failures map to 409 `TEMPLATE_UNAVAILABLE` instead of a 500.

## Task Commits

1. **Task 1: Add share schema and PlanService.share with immutable copy semantics** — `ceb2c54` (feat)
2. **Task 2: Wire share controller, route, and HTTP tests** — `7c7f014` (feat)

## Files Created/Modified

- `packages/backend/src/config/schemas.ts` — `sharePlanSchema` / `SharePlanInput`
- `packages/backend/src/services/plan.service.ts` — `PlanService.share`, `users` import, FK→`TEMPLATE_UNAVAILABLE` mapping
- `packages/backend/src/controllers/plan.controller.ts` — `PlanController.share` (201 `{ newPlanId }`)
- `packages/backend/src/routes/plan.routes.ts` — `POST /:id/share` with `validate(sharePlanSchema)`
- `packages/backend/src/tests/plan-share.test.ts` — service unit tests with a mocked transaction
- `packages/backend/src/tests/plan-share-routes.test.ts` — HTTP auth/validation/error-mapping tests

## Decisions Made

- Used the existing `isDeletionConstraintError` predicate for the share catch, matching the codebase's copy/delete error style; it maps FK (and check) failures to the single `TEMPLATE_UNAVAILABLE` response rather than leaking driver details.
- Kept the recipient lookup inside the transaction and returned the same generic 404 whether the email is unknown or the account is inactive.
- Left `exchange`/acceptance flows out of scope per RESEARCH decision 1 (direct copy only).

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- One transient edit error while inserting `share` (accidentally dropped the `getProgressStats` signature); fixed immediately and verified by the typecheck and full suite.

## User Setup Required

None.

## Threat Flags

None — the route and service stay within the plan's threat register: T-10-IDOR-01 (owner-scoped source select), T-10-IMMUTABLE-01 (no updates; unit assertions on inserts/updates), T-10-SHARE-ABUSE-01 (exact active-email lookup, generic 404, no email echo), T-10-MASSASSIGN-01 (strict schema, server-set ownership fields), T-10-INPUT-01 (Zod email + parameterized query).

## Known Stubs

None.

## Next Phase Readiness

- RUN-02 backend complete; 10-05 can wire the Share panel to `api.post('/plans/:id/share', { recipientEmail })` and surface `newPlanId`.
- No source/log data crosses the tenant boundary; the recipient copy is safe to render in the plan list immediately.

## Self-Check: PASSED

- `packages/backend/src/config/schemas.ts` — FOUND
- `packages/backend/src/services/plan.service.ts` — FOUND
- `packages/backend/src/controllers/plan.controller.ts` — FOUND
- `packages/backend/src/routes/plan.routes.ts` — FOUND
- `packages/backend/src/tests/plan-share.test.ts` — FOUND
- `packages/backend/src/tests/plan-share-routes.test.ts` — FOUND
- Commits `ceb2c54`, `7c7f014` — FOUND
- Service tests 6 passed; route tests 7 passed; `plan.test.ts` 27 passed; full backend suite 510 passed / 49 skipped; `tsc --noEmit` exit 0

---
*Phase: 10-runner-depth*
*Completed: 2026-12-02*
