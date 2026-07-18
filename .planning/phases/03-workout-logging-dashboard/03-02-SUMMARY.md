---
phase: 03-workout-logging-dashboard
plan: 02
subsystem: ui
tags: [vite, react, typescript, spa, weekly-view, workout-logging, calendar]
requires:
  - phase: 03-01
    provides: [workout-logs-api, weekly-view-endpoint, zod-schemas]
provides:
  - Vite + React 19 SPA scaffold at packages/web/
  - API client with Bearer token injection
  - Weekly calendar view with 7-column grid and planned-vs-actual display
  - Week picker with forward/back navigation
  - Inline Done checkbox and Skip action per planned workout (D-41)
  - Expandable day detail view for full workout info (D-42)
  - Reusable workout log form with client-side validation
  - Planned-linked prefilled log form and free-form log mode
affects: [03-dashboard, 05-auth-web]
tech-stack:
  added: [Vite 8, React 19, react-router-dom 7, date-fns 4, recharts 3, clsx 2]
  patterns: [Inline styles over CSS modules for MVP simplicity, Vite proxy for dev API routing, Controlled form with useState, Named export for reusable components, Default export for pages]
key-files:
  created:
    - packages/web/package.json
    - packages/web/vite.config.ts
    - packages/web/tsconfig.json
    - packages/web/tsconfig.app.json
    - packages/web/tsconfig.node.json
    - packages/web/index.html
    - packages/web/src/vite-env.d.ts
    - packages/web/src/main.tsx
    - packages/web/src/App.tsx
    - packages/web/src/index.css
    - packages/web/src/api/client.ts
    - packages/web/src/components/Layout.tsx
    - packages/web/src/components/WeekPicker.tsx
    - packages/web/src/components/CalendarGrid.tsx
    - packages/web/src/components/DayCell.tsx
    - packages/web/src/components/WorkoutForm.tsx
    - packages/web/src/pages/WeeklyView.tsx
    - packages/web/src/pages/LogWorkout.tsx
  modified:
    - tsconfig.json (added packages/web reference)
    - .gitignore (added *.tsbuildinfo)
key-decisions:
  - decision: "Used inline styles instead of CSS modules for MVP"
    rationale: "Simpler setup, no additional tooling, sufficient for initial UI"
    affected: All components
  - decision: "Prefill planned workouts from weekly endpoint (no dedicated endpoint)"
    rationale: "Weekly endpoint already returns all planned workouts; find by id on client side"
    affected: LogWorkout.tsx
  - decision: "composite: true added to tsconfig.app.json and tsconfig.node.json"
    rationale: "Required for tsc -b project references; matches Vite scaffold standard"
    affected: tsconfig.app.json, tsconfig.node.json
requirements-completed: [WRK-01, WRK-02, WRK-03, WEEK-01, WEEK-02, WEEK-03]
duration: 10 min
completed: 2026-07-18
---

# Phase 3 Plan 2: Weekly View Web UI

**One-liner:** Vite 8 + React 19 SPA with 7-day calendar grid, inline Done/Skip actions (D-41), expandable day details (D-42), and prefilled workout log form — consuming the weekly view API from Plan 1.

Duration: 10 min (start: 2026-07-18T07:28:00Z, end: 2026-07-18T07:38:00Z)
Tasks: 3 total, 3 completed
Files: 18 created, 4 modified

## Tasks Completed

| Task | Name | Commit | Key Files |
|------|------|--------|-----------|
| 1 | Scaffold Vite + React SPA under packages/web/ with API client | `5020bbb` | package.json, vite.config.ts, tsconfigs, index.html, main.tsx, App.tsx, index.css, api/client.ts |
| 2 | Build weekly view page with week picker, calendar grid, and day cells | `bcee426` | Layout.tsx, WeekPicker.tsx, CalendarGrid.tsx, DayCell.tsx, WeeklyView.tsx |
| 3 | Build workout log form + LogWorkout page with planned prefill support | `e1a1255` | WorkoutForm.tsx, LogWorkout.tsx |

### Fix-up Commits

| Type | Commit | Description |
|------|--------|-------------|
| `fix` | `fdf1466` | Remove unused types, fix string/number comparison, add composite: true |
| `chore` | `20f9561` | Add *.tsbuildinfo to gitignore |

## Architecture

```
packages/web/
├── package.json              # @cadence/web — React 19, Vite 8, react-router-dom 7
├── vite.config.ts             # /api proxy -> localhost:3000
├── tsconfig.json              # Project references to app + node
├── tsconfig.app.json          # App config (JSX, strict, DOM libs)
├── tsconfig.node.json         # Node config (vite.config.ts)
├── index.html                 # SPA entry point
└── src/
    ├── main.tsx               # React root + BrowserRouter
    ├── App.tsx                # Routes: /, /dashboard, /week, /log, /log/:planWorkoutId
    ├── index.css              # CSS custom properties (Cadence brand colors)
    ├── vite-env.d.ts          # Vite type reference
    ├── api/
    │   └── client.ts          # api.get/post/put/delete with Bearer token
    ├── components/
    │   ├── Layout.tsx         # Nav bar (Dashboard, Week, Log Workout)
    │   ├── WeekPicker.tsx     # Prev/next arrows + date-fns formatted label
    │   ├── CalendarGrid.tsx   # 7-column CSS grid layout
    │   ├── DayCell.tsx        # Workout display, inline Done/Skip, expandable detail
    │   └── WorkoutForm.tsx    # Reusable form with validation + advanced fields
    └── pages/
        ├── WeeklyView.tsx     # Fetches weekly data, renders picker + grid
        └── LogWorkout.tsx     # Planned-linked or free-form log submission
```

### Data Flow

```
[WeeklyView]  ──GET /api/workouts/weekly?date=──>  [Express backend]
       │                                                    │
       │  <── { data: { days, freeFormDays } } ────────────┘
       │
       ├──> [WeekPicker]       ← weekStart, onPrevWeek, onNextWeek
       └──> [CalendarGrid]
              └──> [DayCell] × 7
                     ├── Done checkbox ──POST /api/workouts──> refetch parent
                     ├── Skip button   ──POST /api/workouts──> refetch parent
                     └── Expandable detail (D-42)

[LogWorkout] ──POST /api/workouts──> [Express backend] ──navigate /week──>
```

## Security & Threat Mitigation

| Threat | Mitigation | Status |
|--------|-----------|--------|
| T-3-05 Info Disclosure (localStorage token) | Same-origin only; Vite proxy prevents cross-origin. Phase 5 improves storage | ✅ Accepted |
| T-3-06 Tampering (form validation) | Client validation is UX-only. Backend Zod validation is security boundary | ✅ Accepted |
| T-3-07 Spoofing (XSS via notes/routeName) | React auto-escapes string output via JSX | ✅ Mitigated |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] react-router-dom version 8.x not available**
- **Found during:** Task 1 (npm install)
- **Issue:** Plan specified `react-router-dom@^8.2.0` but the latest available version is 7.18.1
- **Fix:** Updated to `react-router-dom@^7.0.0`
- **Files modified:** `packages/web/package.json`
- **Verification:** `npm install` succeeded
- **Committed in:** `5020bbb` (Task 1 commit)

**2. [Rule 1 - Bug] Unused imports and type comparison causing TypeScript errors**
- **Found during:** Plan-level verification (post-Task 3)
- **Issue:** Unused types (`FreeFormDay`, `WeeklyResponse`) triggered `noUnusedLocals` errors; string/number comparison in skipped workout detection triggered TS2367; missing `composite: true` broke `tsc -b`
- **Fix:** Removed unused types, fixed comparison to use `'0'` instead of `0`, added `composite: true` to app/node tsconfigs
- **Files modified:** DayCell.tsx, LogWorkout.tsx, WeeklyView.tsx, tsconfig.app.json, tsconfig.node.json
- **Verification:** `tsc --noEmit -p tsconfig.app.json` and `tsconfig.node.json` both pass with zero errors
- **Committed in:** `fdf1466`, `20f9561`

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 bug)
**Impact on plan:** Minor — corrects version mismatch and TypeScript type errors. No scope creep.

## Known Stubs

| File | Line | Reason |
|------|------|--------|
| `src/App.tsx` | `DashboardPlaceholder` | Returns `<div>Dashboard</div>`. Intentional per plan — Dashboard will be built in a future plan within this phase. |

## Verification Results

| Check | Status |
|-------|--------|
| All 18 files created on disk | ✅ Passed |
| `npm install` succeeds (root workspace) | ✅ Passed |
| `tsc --noEmit -p packages/web/tsconfig.app.json` | ✅ Passed (zero errors) |
| `tsc --noEmit -p packages/web/tsconfig.node.json` | ✅ Passed (zero errors) |
| Vite config has `/api` proxy to `localhost:3000` | ✅ Passed |
| `api/client.ts` has `get`, `post`, `put`, `delete` methods | ✅ Passed |
| Bearer token injection from localStorage | ✅ Passed |
| `WeekPicker` has prev/next arrow buttons | ✅ Passed |
| `DayCell` has inline Done checkbox and Skip button (D-41) | ✅ Passed |
| `DayCell` has expandable detail view (D-42) | ✅ Passed |
| `CalendarGrid` renders 7 columns with `DayCell` | ✅ Passed |
| `WeeklyView` fetches from `/api/workouts/weekly` | ✅ Passed |
| `WeeklyView` handles loading and error states | ✅ Passed |
| Workout form validates client-side (distance > 0, duration > 0, effort 1-10) | ✅ Passed |
| LogWorkout reads `planWorkoutId` from useParams | ✅ Passed |
| Successful submission navigates to `/week` | ✅ Passed |

## Issues Encountered

- `react-router-dom@^8.2.0` did not exist — resolved by using `^7.0.0` (latest available)
- TypeScript caught unused type declarations and a string/number comparison — fixed during plan verification

## Next Phase Readiness

Ready for Phase 3 Plan 3 (Dashboard metrics view) or Plan 4 (auth integration for web). The SPA scaffold, weekly view, and workout logging are fully functional against the API. Dashboard page has a placeholder ready for the next plan.

## Self-Check: PASSED

- [x] All 18 created files exist on disk
- [x] Root tsconfig.json references packages/web
- [x] npm install succeeds (workspace resolved)
- [x] TypeScript app config: zero errors
- [x] TypeScript node config: zero errors
- [x] All commits present: `5020bbb`, `bcee426`, `e1a1255`, `fdf1466`, `20f9561`

---

*Phase: 03-workout-logging-dashboard*
*Completed: 2026-07-18*
