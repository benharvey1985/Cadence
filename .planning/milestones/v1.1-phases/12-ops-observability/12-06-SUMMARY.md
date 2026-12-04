---
phase: 12-ops-observability
plan: 06
subsystem: ui
tags: [react, admin, restore, maintenance-mode, vitest, clipboard, view-model]

requires:
  - phase: 12-ops-observability
    provides: POST /api/admin/restore/prepare returning {command, filename, backup, mode} and the maintenance-mode contract
provides:
  - Pure preparedView/prepareErrorNotice view model for the prepared-restore panel
  - Per-row Prepare restore action with a verbatim command panel and Copy command control
  - Maintenance banner for an active prepare and for a 503 MAINTENANCE rejection
affects: [12-07 docs, admin backups UI, /gsd-verify-work manual clipboard check]

actuals:
  tokens: 3021
  tasks: 2
  commits: 2
  plan_head_before: e1ac00a8a4c12a1e6f0b40e18d7b732ebb00f32a
  plan_head_after: a6003907d245c2aff2ac6720aba10aaf1fbeb1e8

tech-stack:
  added: []
  patterns:
    - "React-free view-model module exported from the page folder, unit-tested in the default node environment"
    - "Panel renders only fields derived from the raw API payload so the component cannot rebuild the command"
    - "API error codes mapped to a banner kind in the view model, not in JSX"

key-files:
  created:
    - packages/web/src/pages/admin/restore-panel.ts
    - packages/web/src/pages/admin/restore-panel.test.ts
  modified:
    - packages/web/src/pages/admin/Backups.tsx

key-decisions:
  - "The panel and clipboard read preparedView(prepared).command / .copyText, both assigned straight from prepared.command; a sentinel command passes through unchanged (D-04, T-12-18)"
  - "The script path lives only in the API response, never in the web bundle (grep confirms restore-panel.ts has no scripts/restore literal)"
  - "formatSize moved from Backups.tsx into restore-panel.ts so the table and the panel share one formatter"
  - "A 503 MAINTENANCE is rendered as the maintenance banner with the restart path; every other code keeps the API message verbatim"
  - "Create Backup stays visible but disabled while prepared is set, because it is a mutation guaranteed to 503"

patterns-established:
  - "Operator state that must survive a refresh-less session lives in the page as the raw API payload; derived text comes from a pure function"
  - "Clipboard write failures degrade to an inline error, never an unhandled rejection"

requirements-completed: [OPS-01]

coverage:
  - id: D1
    description: "preparedView returns the API command byte-for-byte as both command and copyText, including a sentinel string that proves nothing is assembled client-side"
    requirement: "OPS-01"
    verification:
      - kind: unit
        ref: "packages/web/src/pages/admin/restore-panel.test.ts#preparedView"
        status: pass
    human_judgment: false
  - id: D2
    description: "prepareErrorNotice maps MAINTENANCE to a maintenance banner mentioning restart and keeps other API messages verbatim"
    requirement: "OPS-01"
    verification:
      - kind: unit
        ref: "packages/web/src/pages/admin/restore-panel.test.ts#prepareErrorNotice"
        status: pass
    human_judgment: false
  - id: D3
    description: "Each backup row has a Prepare restore action that POSTs the filename, shows the returned command with metadata, and offers Copy command with a 2 s Copied state"
    requirement: "OPS-01"
    verification: []
    human_judgment: true
    rationale: "The web package has no DOM/component test setup; the click-to-POST and clipboard interaction need a running backend and browser"
  - id: D4
    description: "Preparing shows the maintenance banner, keeps the backup list usable, and disables Create Backup while writes return 503"
    requirement: "OPS-01"
    verification: []
    human_judgment: true
    rationale: "Banner layout and the disabled mutation state are visual; only the notice/error mapping is unit-tested"

# Metrics
duration: 2min
completed: 2026-12-03
status: complete
---

# Phase 12 Plan 06: Admin Prepared-Restore Panel Summary

**A pure restore-panel view model plus a per-row Prepare restore action that shows and copies the server's `restore.sh` command verbatim, with a maintenance banner and a 503-safe rejection path.**

## Performance

- **Duration:** 2 min
- **Started:** 2026-12-03T19:13:08Z
- **Completed:** 2026-12-03T19:15:28Z
- **Tasks:** 2
- **Files modified:** 3 (2 created, 1 modified)

## Accomplishments

- `restore-panel.ts` is React-free and DOM-free: `preparedView()` copies `prepared.command` into both `command` and `copyText`, so the rendered and copied text cannot be rebuilt by the component.
- The module contains no `scripts/restore` literal; the only command text in the app is the API's string (T-12-18). A grep in verification confirms it.
- `Backups.tsx` gained a per-row **Prepare restore** button (disabled only for the row in flight), a command panel above the table, a **Copy command** control with a 2 s "Copied" state, and keeps the list intact when a prepare fails.
- `prepareErrorNotice()` maps `MAINTENANCE` to a distinct maintenance banner that names the restart path; every other code renders the API message unchanged.
- While `prepared` is set, the maintenance notice explains the 503 window and exact-filename typing, and **Create Backup** stays visible but disabled.

## Task Commits

1. **Task 1: Pure prepared-restore view model, verbatim command panel** - `9964bce` (feat)
2. **Task 2: Maintenance banner and rejection handling** - `a600390` (fix)

**Plan metadata:** see the `docs(12-06)` commit that follows this file.

## Files Created/Modified

- `packages/web/src/pages/admin/restore-panel.ts` - `PrepareRestoreResponse`, `PreparedView`, `PrepareErrorNotice`, `formatSize`, `maintenanceNotice`, `preparedView`, `prepareErrorNotice`
- `packages/web/src/pages/admin/restore-panel.test.ts` - 8 tests: verbatim command, sentinel passthrough, size summary, notice content, error mapping
- `packages/web/src/pages/admin/Backups.tsx` - prepare state, per-row action, command panel, copy feedback, maintenance/error banners, disabled Create Backup

## Decisions Made

- `formatSize` lives in `restore-panel.ts` now; the table and the panel share it instead of duplicating the formatter.
- `preparing` is a single filename (only one prepare can be in flight — a second POST 503s by design), which still disables only the clicked row.
- Copy failures set the inline error rather than throwing, since `navigator.clipboard` is unavailable on insecure origins.

## Deviations from Plan

None - plan executed exactly as written.

## Verification

| Command | Result |
|---|---|
| `cd packages/web && npx vitest run src/pages/admin/restore-panel.test.ts` | 1 file, 8 tests passed |
| `cd packages/web && npx tsc -b` | exit 0 (real typecheck; `npm run typecheck` is a no-op on the solution tsconfig) |
| `npm run typecheck -w packages/web` | exit 0 |
| `npm run build -w packages/web` | exit 0 (`tsc -b && vite build`, 927 modules) |
| `grep -n "scripts/restore" packages/web/src/pages/admin/restore-panel.ts` | no match |
| `cd packages/backend && npx vitest run` | 40 files passed / 5 skipped, 579 tests passed / 52 skipped — baseline unchanged |
| Manual: prepare a backup against a running backend and compare the copied text to the API response | NOT RUN — no server/browser started on this host; the clipboard source is the unit-tested `copyText` |

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The admin half of D-04 is complete; 12-07 docs should describe the same `./scripts/restore.sh <filename>` command and the maintenance window.
- Remaining Phase 12 work: 12-05 upgrade script/fixture/CI job, 12-07 docs.
- No new dependency; the Clipboard API is the platform feature already available in the admin browser.

---

*Phase: 12-ops-observability*
*Completed: 2026-12-03*

## Self-Check: PASSED

- `restore-panel.ts`, `restore-panel.test.ts`, `Backups.tsx` exist on disk
- Commits `9964bce` and `a600390` are ancestors of HEAD
- Unit tests, `tsc -b`, web build, and the backend full suite all pass
