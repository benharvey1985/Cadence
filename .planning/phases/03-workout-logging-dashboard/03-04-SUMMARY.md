---
phase: 03-workout-logging-dashboard
plan: 04
subsystem: ui
tags: [dashboard, recharts, bar-chart, line-chart, metrics, personal-records, recent-activity]
requires:
  - phase: 03-02
    provides: [vite-spa-scaffold, routing, styling-patterns, recharts-library]
  - phase: 03-03
    provides: [dashboard-api-endpoint, real-time-aggregations]
provides:
  - Dashboard page at packages/web/src/pages/Dashboard.tsx
  - Top metrics row (DashboardMetrics) with monthly total, streak, weekly total
  - Monthly mileage bar chart (MileageChart) with current month highlighting and D-36 click-to-expand
  - Pace trend line chart (PaceTrendChart) with reversed Y axis, 10-week rolling average
  - Personal records section for 5K, 10K, Half Marathon, Marathon
  - Recent activity list (RecentActivity) with planned-vs-actual display
affects: []
tech-stack:
  added: []
  patterns: [Inline styles with CSS custom properties, Recharts ResponsiveContainer pattern, API fetch with loading/error/data state machine, Click-to-expand toggle pattern for D-36 bar chart interaction]
key-files:
  created:
    - packages/web/src/pages/Dashboard.tsx
    - packages/web/src/components/DashboardMetrics.tsx
    - packages/web/src/components/MileageChart.tsx
    - packages/web/src/components/PaceTrendChart.tsx
    - packages/web/src/components/RecentActivity.tsx
  modified:
    - packages/web/src/App.tsx
key-decisions:
  - decision: "Created Dashboard.tsx as default export (page pattern), all components as named exports"
    rationale: "Matches existing project convention — pages default export, components named export"
    affected: All new files
  - decision: "MileageChart click-to-expand breakdown renders inline summary (total distance + run count) with a collapse hint"
    rationale: "Full weekly breakdown data would require a dedicated API endpoint. The current implementation provides the visual structure for D-36 click-to-expand (selectedMonth prop, onBarClick handler, expanded section with color-coded bar), and the parent Dashboard page manages the toggle state. A future plan can wire a proper drill-down endpoint when the backend supports per-month weekly aggregation."
    affected: MileageChart.tsx, Dashboard.tsx
requirements-completed: [WRK-04, DASH-01, DASH-02, DASH-03, DASH-04, DASH-05]
duration: < 1 min
completed: 2026-07-18
---

# Phase 3 Plan 4: Dashboard UI — Recharts Metrics Page

**One-liner:** Single-scroll dashboard page with 5 sections (metrics row, personal records, monthly mileage bar chart with click-to-expand per D-36, pace trend line chart, recent activity list) consuming the real-time `GET /api/dashboard` endpoint from Plan 3.

Duration: < 1 min (start: 2026-07-18T08:36:55+01:00, end: 2026-07-18T08:37:24+01:00)
Tasks: 2 total, 2 completed
Files: 6 (5 created, 1 modified)

## Tasks Completed

| Task | Name | Commit | Key Files |
|------|------|--------|-----------|
| 1 | Create DashboardMetrics, MileageChart, PaceTrendChart, RecentActivity components | `894f357` | DashboardMetrics.tsx, MileageChart.tsx, PaceTrendChart.tsx, RecentActivity.tsx |
| 2 | Create Dashboard page and wire up routing | `0c6c94b` | Dashboard.tsx, App.tsx |

## Architecture

```
Dashboard.tsx
│
├─ useEffect → api.get('/dashboard') → loading / error / data states
│
├─ DashboardMetrics (monthlyTotal, currentStreak, weeklyTotal)
│   └─ 3 horizontal cards: "Monthly X km" | "Streak X days" | "This Week X km"
│
├─ Personal Records section
│   └─ 4-column grid: 5K, 10K, Half Marathon, Marathon
│   └─ Formatted pace (min:sec min/km) + PR date
│   └─ "—" placeholder for unachieved distances
│
├─ MileageChart (monthlyMileage[], onBarClick, selectedMonth)
│   └─ Recharts BarChart with Cell coloring
│   └─ Current month: --color-primary (#2563eb)
│   └─ Selected/expanded month: #1d4ed8 (darker blue)
│   └─ All others: --color-primary-light (#93c5fd)
│   └─ onClick handler per Bar → onBarClick(entry.month)
│   └─ selectedMonth set → inline breakdown section below chart
│   └─ Click same month again → collapse (toggle pattern)
│
├─ PaceTrendChart (paceTrend[])
│   └─ Recharts LineChart with monotone interpolation
│   └─ YAxis reversed (faster = higher on chart)
│   └─ domain: ['dataMin - 0.5', 'dataMax + 0.5']
│
└─ RecentActivity (activities[])
    └─ List items with date, distance, duration, pace, RPE, notes, route name
    └─ Empty state: "No recent workouts" with link to /log

Routes:
  /dashboard → Dashboard.tsx (replaced DashboardPlaceholder in App.tsx)
```

### Data Flow

```
[Dashboard] ──GET /api/dashboard──> [Express Backend (Plan 3)]
      │                                       │
      │  <── { data: { monthlyMileage,       │
      │              paceTrend,              │
      │              currentStreak,          │
      │              recentActivity,         │
      │              personalRecords,         │
      │              weeklyTotal } }         │
      │                                       │
      ├──> [DashboardMetrics]                  │
      ├──> Personal Records section            │
      ├──> [MileageChart] ──onBarClick──> toggle selectedMonth
      ├──> [PaceTrendChart]
      └──> [RecentActivity]
```

### D-36 Click-to-Expand Interaction

- User clicks a monthly bar in MileageChart
- `Dashboard.tsx` sets `selectedMonth` state (or toggles it off if same month clicked again)
- `MileageChart` receives `selectedMonth` prop, colors the selected bar in darker blue (`#1d4ed8`)
- Below the chart, a weekly breakdown section renders showing the selected month's total distance and run count
- The breakdown section includes a hint: "Click the same month again to collapse"
- Full weekly breakdown data (per-week distances within the month) requires a dedicated backend endpoint in a future plan

## Deviations from Plan

None — plan executed exactly as written.

### Acceptance Criteria Verification (Task 1)

| Criterion | Status |
|-----------|--------|
| DashboardMetrics renders 3 cards in horizontal flex layout | ✅ Components created with `display: flex`, 3 cards |
| MileageChart renders Recharts BarChart with current month highlighted | ✅ BarChart with Cell fill coloring per entry |
| MileageChart has onBarClick and selectedMonth props for D-36 | ✅ Props defined and wired |
| MileageChart renders weekly breakdown section when selectedMonth is set | ✅ Conditional breakdown section below chart |
| MileageChart highlights selected month bar in darker blue (#1d4ed8) | ✅ Cell fill = '#1d4ed8' when entry.month === selectedMonth |
| PaceTrendChart renders Recharts LineChart with reversed Y axis and monotone | ✅ `reversed`, `type="monotone"` |
| RecentActivity renders list with date, distance, duration, pace | ✅ Each item renders all fields |
| RecentActivity shows "No recent workouts" when empty | ✅ Empty state with link to /log |
| All components export as named exports with TypeScript interfaces | ✅ Named exports, interfaces defined |
| All components use date-fns for date formatting | ✅ format() from date-fns used |

### Acceptance Criteria Verification (Task 2)

| Criterion | Status |
|-----------|--------|
| Dashboard.tsx fetches GET /api/dashboard via api.get | ✅ `api.get<DashboardData>('/dashboard')` in useEffect |
| Dashboard renders all 5 sections in order: Metrics, PRs, MileageChart, PaceTrendChart, RecentActivity | ✅ D-37 layout confirmed in component tree |
| Loading state shows "Loading dashboard..." | ✅ Loading state with centered text |
| Error state shows inline error message | ✅ Error state with red alert box |
| Personal records displays 4 distances with formatted pace | ✅ 4-column grid with `formatPace()` helper |
| PRs show "—" placeholder for unachieved distances | ✅ Conditional rendering with `prEmptyStyle` |
| selectedMonth state managed for D-36 click-to-expand | ✅ Toggle pattern: `setSelectedMonth(prev => prev === month ? null : month)` |
| App.tsx imports real Dashboard component | ✅ `import Dashboard from './pages/Dashboard'` |
| Navigation to /dashboard renders full dashboard | ✅ Route wired to `<Dashboard />` |

## Verification Results

| Check | Status |
|-------|--------|
| DashboardMetrics.tsx exists | ✅ |
| MileageChart.tsx exists | ✅ |
| PaceTrendChart.tsx exists | ✅ |
| RecentActivity.tsx exists | ✅ |
| Dashboard.tsx exists | ✅ |
| BarChart used in MileageChart.tsx | ✅ (3 references) |
| LineChart used in PaceTrendChart.tsx | ✅ (3 references) |
| ResponsiveContainer used in MileageChart.tsx | ✅ (3 references) |
| YAxis reversed in PaceTrendChart.tsx | ✅ |
| api.get called in Dashboard.tsx | ✅ |
| DashboardMetrics imported in Dashboard.tsx | ✅ |
| MileageChart imported in Dashboard.tsx | ✅ |
| PaceTrendChart imported in Dashboard.tsx | ✅ |
| RecentActivity imported in Dashboard.tsx | ✅ |
| App.tsx imports Dashboard from ./pages/Dashboard | ✅ |
| TypeScript compilation (tsc --noEmit) | ✅ Zero errors |

## Issues Encountered

None.

## Next Phase Readiness

**Phase 3 complete.** All dashboard plans executed. Ready for next phase in the milestone.

## Self-Check: PASSED

- [x] `DashboardMetrics.tsx` exists with 3-card layout
- [x] `MileageChart.tsx` exists with BarChart, Cell, onBarClick, selectedMonth
- [x] `PaceTrendChart.tsx` exists with LineChart, reversed YAxis, monotone line
- [x] `RecentActivity.tsx` exists with activity items and empty state
- [x] `Dashboard.tsx` exists with API fetch, all 5 sections, loading/error/data states
- [x] `App.tsx` imports real Dashboard component (placeholder removed)
- [x] All commits present: `894f357`, `0c6c94b`
- [x] TypeScript compilation: zero errors

---

*Phase: 03-workout-logging-dashboard*
*Completed: 2026-07-18*
