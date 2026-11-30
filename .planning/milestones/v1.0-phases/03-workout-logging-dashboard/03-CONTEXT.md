# Phase 3: Workout Logging + Dashboard - Context

**Gathered:** 2026-07-17
**Status:** Ready for planning

<domain>
## Phase Boundary

Build the workout logging system, weekly view, and dashboard on top of Phase 2's plan engine. This phase delivers the data model, API endpoints, and a web UI for logging workouts (against planned workouts or free-form), viewing weekly schedules with planned-vs-actual tracking, and a dashboard with mileage trends, pace trends, streaks, activity summary, and personal records. This is the first phase with a UI — introduces a React + Vite SPA as `packages/web/`.

**Requirements:** WRK-01, WRK-02, WRK-03, WRK-04, WEEK-01, WEEK-02, WEEK-03, DASH-01, DASH-02, DASH-03, DASH-04, DASH-05
</domain>

<decisions>
## Implementation Decisions

### UI Approach
- **D-25:** Build a simple web UI using React + Vite SPA, not API-only and not React Native (mobile is Phase 4).
- **D-26:** Web app lives as `packages/web/` in the monorepo, alongside `packages/backend/`. Clean separation for independent deployment or Docker multi-stage.

### Workout Logging Model
- **D-27:** Support both planned-log (connected to a `plan_workout` row) and free-form (standalone, no plan connection). Users log against planned workouts OR create independent logs.
- **D-28:** New `workout_logs` table with optional FK to `plan_workouts`. Free-form logs have null `plan_workout_id`. Existing `plan_workouts` data is never mutated by logging.
- **D-29:** Extended logging fields: distance, duration, pace (computed), perceived effort (1-10), notes, date/time, heart rate (optional), elevation gain, temperature, weather conditions, route name, shoes/gear. All optional except distance/duration/date.
- **D-30:** Quick-mark UX from weekly view — tap a planned workout → prefilled log form with planned values. User adjusts actual data, adds effort/notes.
- **D-31:** Free-form logs use the same form with no prefilled values. Users access it from a generic "Log workout" button/action. Saves as `workout_log` with null `plan_workout_id`.

### Planned vs Actual Display
- **D-32:** Planned vs actual shown inline in each day cell of the weekly view. If logged, actual values appear beneath plan. Color-coded: green (done), gray (planned), strikethrough (skipped).

### Dashboard Metrics
- **D-33:** All derived metrics computed in real-time from `workout_logs` data — no pre-computed aggregates. Drizzle aggregations at query time.
- **D-34:** Running streak with grace days: count consecutive days with at least one logged workout, allowing 1-2 grace days per month that don't break the streak.
- **D-35:** Pace trends as rolling average per week over the last 8-12 weeks, displayed as a line chart.
- **D-36:** Monthly mileage as a bar chart (last 6-12 months, current month highlighted) with click-to-expand weekly breakdown.
- **D-37:** Dashboard layout: top metrics row (monthly mileage, current streak, this week's runs), middle mileage bar chart, bottom recent activity list with planned vs actual.

### Personal Records
- **D-38:** PRs computed on-demand from `workout_logs` — no dedicated `personal_records` table.
- **D-39:** Standard race distances only: 5K, 10K, Half Marathon (21.1K), Marathon (42.2K). Match within ±5% distance tolerance. Best pace wins.

### Weekly 7-Day View
- **D-40:** Calendar grid layout showing days as columns with planned workout info.
- **D-41:** Week picker with forward/back arrows to navigate weeks, defaulting to current week. Inline done (checkbox) and skipped (strikethrough) marking per workout.
- **D-42:** Expandable view per day on tap/tap-and-hold to log workout or see full details.

### No additional frontend framework in this phase
- Phase 3 uses React + Vite. HTMX or server-rendered templates are not used. Mobile remains Phase 4 reserved.

### the agent's Discretion
- Exact Vite + React project setup under `packages/web/`
- Dashboard chart library selection (Recharts, Chart.js via react-chartjs-2, or similar)
- Zod schemas for workout log validation
- API endpoint structure for workout logs (CRUD + progress/dashboard queries)
- Drizzle schema for `workout_logs` table
- Date navigation UX details (week boundary handling, month start/end transitions)
- Streak grace day algorithm specifics
- Pace tolerance for PR matching
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & Roadmap
- `.planning/ROADMAP.md` § Phase 3 — Phase goal, success criteria, dependency info
- `.planning/REQUIREMENTS.md` § Workout Logging, Weekly View, Dashboard — WRK-01 through WRK-04, WEEK-01 through WEEK-03, DASH-01 through DASH-05 definitions

### Phase 2 Context & Patterns (MUST follow)
- `.planning/phases/02-training-plan-engine/02-CONTEXT.md` — D-12 through D-24 decisions, especially D-19 (workout types), D-24 (adjustment metadata)
- `.planning/phases/01-backend-foundation-auth/01-CONTEXT.md` — D-01 through D-11 patterns (response envelope, error handling, UUID PKs, feature-based structure)

### Existing Code (Phase 2 deliverables Phase 3 builds on)
- `packages/backend/src/db/schema/plan-workouts.ts` — Existing planned workout table, `isCompleted` column
- `packages/backend/src/db/schema/plans.ts` — Plan model with FK to template, user, and parameters
- `packages/backend/src/db/schema/relations.ts` — Existing relations between plans, weeks, workouts
- `packages/backend/src/services/plan.service.ts` — Plan service pattern for adding stats/progress methods
- `packages/backend/src/routes/plan.routes.ts` — Existing plan routes for adding progress endpoint
- `packages/backend/src/config/schemas.ts` — Zod schema patterns for adding workout log schemas

### Project Level
- `.planning/STATE.md` § Active Decisions — Locked tech choices (Express 5, Drizzle, PostgreSQL 17, React Native deferred)
- `.planning/PROJECT.md` — Core value, constraints, key decisions

### Tech Stack
- Existing `packages/backend/package.json` — Dependencies for backend
- New `packages/web/package.json` — Will be created with React + Vite

### No external specs
— Requirements fully captured in decisions and documents above.
</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `packages/backend/src/middleware/auth.middleware.ts` — authenticate() middleware for all workout log endpoints (all require auth)
- `packages/backend/src/middleware/validate.middleware.ts` — validate() middleware for Zod request body validation
- `packages/backend/src/middleware/error.middleware.ts` — AppError class for consistent error responses
- `packages/backend/src/config/schemas.ts` — Zod schema patterns; existing `createPlanSchema`, `updatePlanSchema`
- `packages/backend/src/db/schema/plan-workouts.ts` — Existing `isCompleted` boolean, workout type, planned distance/duration/pace
- `packages/backend/src/services/plan.service.ts` — Existing progress tracking service method
- `packages/backend/src/db/schema/relations.ts` — Existing relations enabline plan→weeks→workouts nested queries

### Established Patterns
- Routes → validate() → Controller → Service → DB (existing auth, template, plan patterns)
- Static controller classes delegating to service methods
- Response envelope: `{ data, error, meta }`
- UUID primary keys: `uuid('id').defaultRandom()`
- Zod schemas in `config/schemas.ts` with `z.infer<>` type exports
- Services: `static async` with `db.insert().returning()`, `db.select().from().where()`

### Integration Points
- `packages/backend/src/routes/index.ts` — Register workout log routes with `router.use('/workouts', workoutRouter)` and dashboard routes with `router.use('/dashboard', dashboardRouter)`
- `packages/backend/src/db/schema/index.ts` — Export new `workout_logs` table
- `packages/backend/src/db/schema/relations.ts` — Add `workoutLogs` relation to the existing plan→weeks→workouts chain
- `packages/backend/src/app.ts` — Serve SPA static files or proxy in development
- New `packages/web/` — Full frontend project added to monorepo workspaces
</code_context>

<specifics>
## Specific Ideas

- Quick-mark logging from weekly view should feel like a run-tracking app — tap planned workout, adjust data, submit
- Calendar grid for weekly view, not list or timeline
- Dashboard should show key numbers and charts on one scrollable page, no tab switching
- PRs computed with ±5% distance tolerance for standard race distances
- Streak allows grace days like Strava/Garmin (not strict consecutive)
</specifics>

<deferred>
## Deferred Ideas

- Rule-based plan adjustment based on workout logging data (D-24 schema support exists, but logic is deferred). If this phase's workout data is structured well, the adjustment logic could be a small follow-up.
- React Native mobile app — Phase 4
- Heart rate zone analysis — not in requirements
- GPX import for automatic workout logging — out of scope per REQUIREMENTS.md
- Offline support — Phase 5

None — discussion stayed within phase scope.
</deferred>

---

*Phase: 03-workout-logging-dashboard*
*Context gathered: 2026-07-17*
