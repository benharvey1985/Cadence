---
phase: 10-runner-depth
plan: 05
subsystem: ui
tags: [react, vite, plans, projection, sharing, celebrations, accessibility]

# Dependency graph
requires:
  - phase: 10-runner-depth
    plan: 01
    provides: target_race_time_seconds column and plans.shared_from_* provenance columns
  - phase: 10-runner-depth
    plan: 02
    provides: targetRaceTime persistence and owner-scoped GET /plans/:id/projection
  - phase: 10-runner-depth
    plan: 03
    provides: POST /plans/:id/share creating a paused recipient copy
  - phase: 10-runner-depth
    plan: 04
    provides: GET /celebrations and POST /celebrations/:id/seen
provides:
  - Plans page action row contract for active/paused/archived/completed with working API paths
  - Target race time create/edit fields and the Race goal projection panel
  - Share plan inline panel with contracted success/field/submit states
  - MilestoneCelebrationStack toast stack mounted on the dashboard
  - --color-gray-700 token and tokenized red error colors in Plans/Dashboard
affects: [phase-11, verify-phase-10]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Race goal panel is a local component that refetches on plan id or target-time change"
    - "Row actions rendered by one renderPlanActions helper shared by the active card and list rows"
    - "Celebration live region mounts empty, fills on a later commit via requestAnimationFrame"
    - "Optimistic celebration dismiss never restores on ack failure (backend ledger stays source of truth)"

key-files:
  created:
    - packages/web/src/components/MilestoneCelebrationStack.tsx
  modified:
    - packages/web/src/index.css
    - packages/web/src/pages/Plans.tsx
    - packages/web/src/pages/Dashboard.tsx

key-decisions:
  - "Projection panel data comes from GET /plans/:id/projection and re-runs when targetRaceTimeSeconds changes, so edits refresh without a page reload"
  - "Server-formatted duration strings render verbatim; only projected/delta values are formatted client-side because the API returns seconds"
  - "Share panel state keeps field-level errors separate from submit-level errors to match the UI-SPEC error map"
  - "Celebration stack keeps the full pending list and slices the 3 newest, so dismissing one admits the next without a refetch"

requirements-completed: [RUN-01, RUN-02, RUN-03]

# Metrics
duration: 35min
completed: 2026-12-02
---

# Phase 10 Plan 05: Runner Depth Web UI Summary

**Target race time with Riegel projection panel, cross-user plan sharing, and a politely-announced milestone celebration toast stack — plus a repaired plan action row**

## Performance

- **Duration:** ~35 min
- **Started:** 2026-12-02T08:02:00Z
- **Completed:** 2026-12-02T08:37:00Z
- **Tasks:** 3
- **Files modified:** 4 (1 created, 3 modified)

## Accomplishments

- Fixed all four double-`/api` plan action calls, populated `allPlans` even when an active plan exists, narrowed `Plan.status`, and replaced the mislabelled `Archive` with the contracted per-status action row (`Share` first, `Delete` for every status).
- Added `Target race time` create/edit fields (submit-only validation, `H:MM:SS` / `MM:SS`) and a `Race goal` panel that renders target, Display-sized projected finish time, ahead/on-target/behind badge, benchmark sentence, and the three sufficiency-gate states with no raw reason codes in the DOM.
- Added the inline `Share plan` panel with the UI-SPEC result matrix (404/400/409/network) and recipient provenance (`Shared` badge + `Shared with you` fallback), never rendering a sharer email.
- Added `MilestoneCelebrationStack`: fixed bottom-right stack, 0/1/2–3/≥4 handling, optimistic dismiss plus `Dismiss all`, explicit-only dismissal, empty-first polite live region, and reduced-motion compliance.
- Defined the missing `--color-gray-700` token and tokenized the in-scope red hex drift in `Plans.tsx` and `Dashboard.tsx`.

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix Plans.tsx defects, action row contract, and add share/target form plumbing** - `9ee2148` (feat)
2. **Task 2: Add Race goal projection panel and recipient provenance rendering** - `7aad660` (feat)
3. **Task 3: Add MilestoneCelebrationStack and mount in Dashboard** - `589932a` (feat)

**Plan metadata:** `docs(10-05): complete runner depth UI plan` (this file)

## Files Created/Modified

- `packages/web/src/components/MilestoneCelebrationStack.tsx` - Celebration toast stack with polite live region, dismiss/ack, reduced-motion CSS
- `packages/web/src/index.css` - `--color-gray-700: #374151` between gray-600 and gray-800
- `packages/web/src/pages/Plans.tsx` - action row contract, fixed API paths, share panel, target-time fields, race goal panel, shared provenance, tokenized colors
- `packages/web/src/pages/Dashboard.tsx` - mounts the celebration stack; error colors use `--color-red`/`--color-red-light`

## Decisions Made

- Kept the race-goal fetch local to its panel so a projection failure degrades one panel instead of the page; retry is panel-scoped.
- Used `comparison.deltaSeconds` with a local formatter for delta copy and the absolute value only — the direction lives in the word ("Ahead by"), per UI-SPEC.
- Rendered `Shared with you` as the contracted fallback because the plan-list endpoint returns raw plan rows without the sharer relation (see Issues Encountered).
- Kept the existing create/edit field layout and appended the target field after the race-date block, reusing the existing input/help/error styles rather than inventing new ones.
- Changed the create submit label from `Create Plan` to `Save plan` to match the copywriting contract's primary button copy (checker sign-off flag).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical functionality] Row-action failures were invisible**
- **Found during:** Task 1 (action row contract)
- **Issue:** `planActionError` was only rendered inside the edit and delete panels, so Pause / Resume / Restore / Duplicate failures set state that never reached the screen.
- **Fix:** Added a page-level `role="alert"` submit-error strip shown whenever an action error exists and no edit/delete panel is open.
- **Files modified:** `packages/web/src/pages/Plans.tsx`
- **Verification:** Web typecheck + build exit 0; strip renders for row actions outside panels.
- **Committed in:** `9ee2148`

**2. [Rule 1 - Bug] Success message would have echoed an untrimmed email**
- **Found during:** Task 1 (share panel)
- **Issue:** The submitted email is trimmed for the API call; echoing `shareEmail` directly in `Plan shared with {email}.` could show leading/trailing spaces.
- **Fix:** Store the trimmed address in `shareSuccessEmail` and render that value.
- **Files modified:** `packages/web/src/pages/Plans.tsx`
- **Verification:** Typecheck/build exit 0; success block renders the submitted (trimmed) address only.
- **Committed in:** `9ee2148`

---

**Total deviations:** 2 auto-fixed (1 missing critical functionality, 1 bug)
**Impact on plan:** Both are correctness fixes inside declared files; no scope creep and no new dependencies.

## Issues Encountered

- **Sharer name is unavailable from the plan list.** `PlanService.listByUser` returns raw `plans` rows with no sharer relation, so `sharedFromUser.name` is absent on the client. The UI renders the contracted `Shared with you` fallback and still shows the `Shared` badge; no sharer email is ever rendered. Wiring `Shared by {name}` needs a backend join and was out of this plan's file scope. Tracked for verify-phase.
- **`tsc --noEmit` on the web solution config is a no-op** (it uses project references with `files: []`); verification therefore relied on `npm run build -w packages/web` (`tsc -b`) plus `npx tsc -b --force` to force a full project check.

## User Setup Required

None - no external service configuration required.

## Threat Flags

None — all new surface uses the plan's threat register: owner-scoped `/plans/:id/projection`, `/plans/:id/share` and `/celebrations`; celebration copy renders as React text nodes; share errors use only contracted generic copy and never echo the recipient beyond the success confirmation.

## Known Stubs

None. The `Shared with you` provenance fallback is the UI-SPEC-contracted degradation, not a placeholder.

## Next Phase Readiness

- Phase 10 UI is complete and all three RUN requirements have a visible surface; RUN-01/02/03 backend APIs are consumed without modification.
- Verify-phase backstop rows to capture explicitly: plan action row at 360px (5 buttons wrap and stay tab-reachable), a 90-character toast title, and a 64-character plan name in the share panel.
- Follow-up candidate for Phase 11: join the sharer's name into `GET /plans` so provenance can render `Shared by {name}`.

## Self-Check: PASSED

- `packages/web/src/components/MilestoneCelebrationStack.tsx` — FOUND
- `packages/web/src/index.css` contains `--color-gray-700: #374151;` — FOUND
- `packages/web/src/pages/Plans.tsx` contains no `/api/plans/` literals — FOUND
- `packages/web/src/pages/Dashboard.tsx` mounts `MilestoneCelebrationStack` — FOUND
- Commits `9ee2148`, `7aad660`, `589932a` — FOUND
- `npm run typecheck -w packages/web` — exit 0
- `npm run build -w packages/web` — exit 0
- `npx tsc -b --force` (packages/web) — exit 0
- Backend suite: 510 passed / 49 skipped — PASSED (baseline maintained)

---
*Phase: 10-runner-depth*
*Completed: 2026-12-02*
