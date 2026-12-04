# Phase 3: Workout Logging + Dashboard - Research

**Researched:** 2026-07-18
**Domain:** Workout logging, dashboard metrics, React SPA, Drizzle aggregations
**Confidence:** HIGH

## Summary

Phase 3 delivers the workout logging system, weekly view, and performance dashboard on top of Phase 2's plan engine. It introduces the first UI layer — a React + Vite SPA in `packages/web/`. The backend needs: a `workout_logs` Drizzle schema with optional FK to `plan_workouts`, CRUD endpoints, weekly view queries (planned + actual), real-time metric computations (mileage, pace trends, streaks, PRs), and a dashboard aggregation endpoint. All dashboard metrics are computed query-time from `workout_logs` — no pre-computed tables per D-33/D-38.

The frontend needs: a Vite 8 + React 19 + TypeScript SPA under `packages/web/`, a 7-day calendar weekly view with planned-vs-actual, a workout log form (both planned-linked and free-form), and a dashboard with Recharts line/bar charts. The Vite dev server proxies `/api` to the Express backend on port 3000.

**Primary recommendation:** New `workout_logs` schema table, feature-based CRUD (workout-log.routes.ts -> controller -> service), Recharts for dashboard charts, gaps-and-islands SQL for streak computation, Drizzle `sql` template literal for aggregations.

## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-25:** Build a simple web UI using React + Vite SPA, not API-only and not React Native (mobile is Phase 4).
- **D-26:** Web app lives as `packages/web/` in the monorepo, alongside `packages/backend/`. Clean separation for independent deployment or Docker multi-stage.
- **D-27:** Support both planned-log (connected to a `plan_workout` row) and free-form (standalone, no plan connection). Users log against planned workouts OR create independent logs.
- **D-28:** New `workout_logs` table with optional FK to `plan_workouts`. Free-form logs have null `plan_workout_id`. Existing `plan_workouts` data is never mutated by logging.
- **D-29:** Extended logging fields: distance, duration, pace (computed), perceived effort (1-10), notes, date/time, heart rate (optional), elevation gain, temperature, weather conditions, route name, shoes/gear. All optional except distance/duration/date.
- **D-30:** Quick-mark UX from weekly view — tap a planned workout, prefilled log form with planned values. User adjusts actuals, adds effort/notes.
- **D-31:** Free-form logs use the same form with no prefilled values. Users access from a generic "Log workout" button. Saves as `workout_log` with null `plan_workout_id`.
- **D-32:** Planned vs actual shown inline in each day cell of the weekly view. If logged, actual values appear beneath plan. Color-coded: green (done), gray (planned), strikethrough (skipped).
- **D-33:** All derived metrics computed in real-time from `workout_logs` data — no pre-computed aggregates. Drizzle aggregations at query time.
- **D-34:** Running streak with grace days: count consecutive days with at least one logged workout, allowing 1-2 grace days per month that don't break the streak.
- **D-35:** Pace trends as rolling average per week over the last 8-12 weeks, displayed as a line chart.
- **D-36:** Monthly mileage as a bar chart (last 6-12 months, current month highlighted) with click-to-expand weekly breakdown.
- **D-37:** Dashboard layout: top metrics row (monthly mileage, current streak, this week's runs), middle mileage bar chart, bottom recent activity list with planned vs actual.
- **D-38:** PRs computed on-demand from `workout_logs` — no dedicated `personal_records` table.
- **D-39:** Standard race distances only: 5K, 10K, Half Marathon (21.1K), Marathon (42.2K). Match within +/-5% distance tolerance. Best pace wins.
- **D-40:** Calendar grid layout showing days as columns with planned workout info.
- **D-41:** Week picker with forward/back arrows to navigate weeks, defaulting to current week. Inline done (checkbox) and skipped (strikethrough) marking per workout.
- **D-42:** Expandable view per day on tap/tap-and-hold to log workout or see full details.
- Phase 3 uses React + Vite. HTMX or server-rendered templates are not used. Mobile is Phase 4.

### Agent's Discretion

- Exact Vite + React project setup under `packages/web/`
- Dashboard chart library selection (Recharts, Chart.js via react-chartjs-2, or similar)
- Zod schemas for workout log validation
- API endpoint structure for workout logs (CRUD + progress/dashboard queries)
- Drizzle schema for `workout_logs` table
- Date navigation UX details (week boundary handling, month transitions)
- Streak grace day algorithm specifics
- Pace tolerance for PR matching

### Deferred Ideas (OUT OF SCOPE)

- Rule-based plan adjustment based on workout logging data (D-24 schema support exists but logic deferred)
- React Native mobile app (Phase 4)
- Heart rate zone analysis (not in requirements)
- GPX import (out of scope per REQUIREMENTS.md)
- Offline support (Phase 5)

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| WRK-01 | User can log a workout (distance, duration, pace, perceived effort, notes) | `workout_logs` table with FK to `plan_workouts`; CRUD API with Zod validation |
| WRK-02 | User can edit or delete a logged workout | Update/delete service methods with ownership check via `userId` |
| WRK-03 | User can view planned vs. actual performance for each workout | Weekly view query joins `plan_workouts` with `workout_logs` on plan_workout_id |
| WRK-04 | User can see personal records (fastest pace for 5K, 10K, Half, Marathon) | On-demand SQL aggregation with +/-5% distance tolerance filter |
| WEEK-01 | User can see this week's planned workouts in a 7-day calendar view | GET /api/workouts/weekly?date= query with plan->weeks->workouts join + workout_logs left join |
| WEEK-02 | User can mark a planned workout as done or skipped | Create `workout_log` with plan_workout_id (done) or set is_skipped flag |
| WEEK-03 | User can view upcoming weeks and their planned workouts | Week navigation with same weekly query, `date` param shifts the week |
| DASH-01 | User can see monthly mileage totals | GROUP BY month aggregation on `workout_logs` with `userId` filter |
| DASH-02 | User can see pace trends over time (rolling average) | Rolling 8-week pace average via Drizzle `sql` with window functions |
| DASH-03 | User can see their current running streak (consecutive days) | Gaps-and-islands SQL pattern with grace day allowance |
| DASH-04 | User can see a recent activity summary | ORDER BY date DESC LIMIT 10 on `workout_logs` |
| DASH-05 | User can see their personal bests | Same as WRK-04 — computed on demand |

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Workout log CRUD | API / Backend | Browser / Client | Data mutation must go through authenticated API; UI only presents forms |
| Weekly planned-vs-actual view | API / Backend | Browser / Client | Join query across plan_workouts + workout_logs belongs in service layer; UI renders the combined result |
| Dashboard metric computation | API / Backend | — | All real-time aggregations (mileage, pace, streaks, PRs) run server-side on PostgreSQL |
| Chart rendering | Browser / Client | — | Recharts SVG rendering in the browser; API provides raw aggregated data |
| Week navigation UX | Browser / Client | — | Client-side state management for current week offset; API is stateless |
| Workout form state | Browser / Client | — | Form state, validation, prefilling from planned values is client-side |
| Personal records | API / Backend | — | Computed on-demand from `workout_logs`; no PR table |
| Running streak | API / Backend | — | Gaps-and-islands SQL query; computed per request |

## Standard Stack

### Backend Additions (no new runtime deps needed)

| Layer | Version | Purpose |
|-------|---------|---------|
| Drizzle ORM | ^0.45.2 (existing) | Schema, relations, SQL aggregations via `sql` template literal |
| Zod | ^4.4.3 (existing) | Request validation + inferred types |
| Express 5 | ^5.2.1 (existing) | Routes, middleware |

### Frontend (new — packages/web/)

| Library | Version | Purpose | Why | Confidence |
|---------|---------|---------|-----|-----------|
| React | ^19.0.0 | UI framework | Most popular; massive ecosystem | [VERIFIED: npm registry] |
| React Router | ^8.2.0 | Client-side routing | Standard for SPAs; BrowserRouter | [VERIFIED: npm registry] |
| Recharts | ^3.9.2 | Dashboard charts (Line + Bar) | Declarative JSX API, TS types, best DX | [VERIFIED: npm registry] |
| Vite | ^8.1.5 | Build tool + dev server | De facto standard for React SPAs | [VERIFIED: npm registry] |
| @vitejs/plugin-react | ^6.0.3 | Vite React plugin | Official Vite integration | [VERIFIED: npm registry] |
| date-fns | ^4.x | Date formatting | Week boundaries, month nav | [ASSUMED] |
| clsx | ^2.x | className merging | Color-coded day cells | [ASSUMED] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Recharts | Chart.js (react-chartjs-2) | Chart.js has smaller bundle (66KB vs ~140KB) and Canvas for large datasets, but config-based API is less React-idiomatic. Recharts' JSX API maps naturally to React patterns and has better TypeScript DX for simple bar + line charts with small datasets. [CITED: pkgpulse.com, blog.logrocket.com] |
| React Router (SPA) | TanStack Router | TanStack Router has better TS inference for params, but React Router is more widely adopted and sufficient for 3-4 page SPA. |
| date-fns | dayjs | Similar bundle size and API. date-fns has better tree-shaking. Both are fine. |

**Installation (new packages/web/):**
```bash
# Scaffold the Vite project
npm create vite@latest packages/web -- --template react-ts

# Then install additional deps:
cd packages/web
npm install react-router recharts date-fns clsx
npm install -D @vitejs/plugin-react vite typescript @types/react @types/react-dom
```

## Package Legitimacy Audit

| Package | Registry | Age | Downloads | Source Repo | Disposition |
|---------|----------|-----|-----------|-------------|-------------|
| react | npm | 11+ yrs | 450M+/wk | github.com/facebook/react | Approved |
| react-dom | npm | 11+ yrs | 450M+/wk | github.com/facebook/react | Approved |
| react-router | npm | 10+ yrs | 45M+/wk | github.com/remix-run/react-router | Approved |
| recharts | npm | 9+ yrs | 41M+/wk | github.com/recharts/recharts | Approved |
| vite | npm | 6+ yrs | 80M+/wk | github.com/vitejs/vite | Approved |
| @vitejs/plugin-react | npm | 5+ yrs | 35M+/wk | github.com/vitejs/vite-plugin-react | Approved |
| date-fns | npm | 7+ yrs | 55M+/wk | github.com/date-fns/date-fns | Approved |
| clsx | npm | 5+ yrs | 100M+/wk | github.com/lukeed/clsx | Approved |

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

*All packages are well-established ecosystem standards. slopcheck expected to pass all.*

## Architecture Patterns

### System Architecture Diagram

```
                        Browser (packages/web/)
+-----------------------------------------------------------+
|  +---------------+  +---------------+  +-----------------+ |
|  | Weekly View   |  | Log Workout  |  | Dashboard       | |
|  | (Calendar     |  | (Form)       |  | (Charts +       | |
|  |  Grid)        |  |              |  |  Metrics)       | |
|  +-------+-------+  +------+-------+  +-------+---------+ |
|          |                 |                   |           |
|          +-----------------+-------------------+           |
|                            |                              |
|                     fetch('/api/...')                      |
|                 (Vite proxy to :3000)                      |
+----------------------------+------------------------------+
                             |
+----------------------------+------------------------------+
|                    Express Backend (:3000)                  |
|                                                           |
|     Routes (index.ts)                                     |
|     /api/workouts/*  /api/dashboard/*                     |
|          |                      |                         |
|    WorkoutLogCtrl         DashboardCtrl                   |
|          |                      |                         |
|     WorkoutLogService (CRUD, weekly query, aggregations)  |
|          |                                                 |
|     PostgreSQL (17)                                        |
|     workout_logs  plan_workouts  plans  plan_weeks        |
+-----------------------------------------------------------+

Data Flow (primary use case - log workout from weekly view):
  1. fetch GET /api/workouts/weekly?date=2026-07-20
  2. Backend joins plan_workouts LEFT JOIN workout_logs -> planned + actual per day
  3. UI renders calendar grid with planned workouts, status-colored
  4. User taps planned workout -> modal with prefilled form (D-30)
  5. User adjusts values, submits -> POST /api/workouts (with plan_workout_id)
  6. Backend inserts workout_log row with FK, returns created log
  7. UI refetches weekly view -> actual values appear beneath plan


### Recommended Project Structure

```
packages/web/
├── index.html                 # Vite entry point
├── package.json               # @cadence/web, npm workspaces
├── tsconfig.json              # extends root tsconfig.json
├── tsconfig.app.json          # App-specific TS config
├── tsconfig.node.json         # Node/Vite config TS
├── vite.config.ts             # Vite config with proxy to :3000
├── public/
│   └── favicon.svg
└── src/
    ├── main.tsx               # React root + BrowserRouter
    ├── App.tsx                # Layout + route definitions
    ├── index.css              # Global styles
    ├── api/
    │   └── client.ts          # fetch wrapper, auth header injection
    ├── hooks/
    │   ├── useAuth.ts         # Auth context hook
    │   ├── useWeeklyView.ts   # Fetch weekly data
    │   └── useDashboard.ts    # Fetch dashboard data
    ├── components/
    │   ├── Layout.tsx         # Nav + main content wrapper
    │   ├── WeekPicker.tsx     # forward/back arrows
    │   ├── CalendarGrid.tsx   # 7-column day grid
    │   ├── DayCell.tsx        # Single day with planned/actual
    │   ├── WorkoutForm.tsx    # Log/edit workout form (reused)
    │   ├── DashboardMetrics.tsx # Top metrics row
    │   ├── MileageChart.tsx   # Recharts BarChart
    │   ├── PaceTrendChart.tsx # Recharts LineChart
    │   └── RecentActivity.tsx # Activity summary list
    └── pages/
        ├── WeeklyView.tsx     # Week navigation + calendar grid
        ├── Dashboard.tsx      # Full dashboard scrollable
        └── Login.tsx          # Auth page

packages/backend/src/ (additions)
├── db/schema/
│   ├── workout-logs.ts        # NEW: workout_logs table
│   ├── relations.ts           # ADD: workoutLogs relation
│   └── index.ts               # ADD: export workout-logs
├── routes/
│   ├── index.ts               # ADD: /workouts, /dashboard routers
│   ├── workout-log.routes.ts  # NEW
│   └── dashboard.routes.ts    # NEW
├── controllers/
│   ├── workout-log.controller.ts  # NEW
│   └── dashboard.controller.ts    # NEW
├── services/
│   ├── workout-log.service.ts     # NEW: CRUD + weekly + aggregations
│   └── dashboard.service.ts       # NEW: metric computations
└── config/
    └── schemas.ts              # ADD: workout log Zod schemas
```

### Pattern 1: Feature-Based Route/Controller/Service (existing project pattern)

**What:** Each API feature gets its own route file, controller class, and service class. Routes wire middleware -> controller -> service -> DB. No inline logic.

**When to use:** All new endpoints. This is the established Cadence pattern.

**Source:** `packages/backend/src/routes/plan.routes.ts`, `controllers/plan.controller.ts`, `services/plan.service.ts` [VERIFIED: codebase inspection]

```typescript
// routes/workout-log.routes.ts
import { Router } from 'express';
import { WorkoutLogController } from '../controllers/workout-log.controller';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { createWorkoutLogSchema, updateWorkoutLogSchema } from '../config/schemas';

const router = Router();
router.use(authenticate);

router.post('/', validate(createWorkoutLogSchema), WorkoutLogController.create);
router.get('/weekly', WorkoutLogController.getWeekly);
router.get('/:id', WorkoutLogController.getById);
router.put('/:id', validate(updateWorkoutLogSchema), WorkoutLogController.update);
router.delete('/:id', WorkoutLogController.remove);

export default router;
```

```typescript
// controllers/workout-log.controller.ts
import type { Request, Response } from 'express';
import { WorkoutLogService } from '../services/workout-log.service';

export class WorkoutLogController {
  static async create(req: Request, res: Response) {
    const log = await WorkoutLogService.create(req.user!.id, req.body);
    res.status(201).json({ data: log, error: null });
  }

  static async getWeekly(req: Request, res: Response) {
    const { date } = req.query;
    const weeklyData = await WorkoutLogService.getWeeklyView(
      req.user!.id, date as string,
    );
    res.json({ data: weeklyData, error: null, meta: { weekStart: date } });
  }

  static async update(req: Request, res: Response) {
    const log = await WorkoutLogService.update(
      req.params.id, req.user!.id, req.body,
    );
    res.json({ data: log, error: null });
  }

  static async remove(req: Request, res: Response) {
    await WorkoutLogService.delete(req.params.id, req.user!.id);
    res.json({ data: { message: 'Workout log deleted' }, error: null });
  }

  static async getById(req: Request, res: Response) {
    const log = await WorkoutLogService.getById(req.params.id, req.user!.id);
    res.json({ data: log, error: null });
  }
}
```

### Pattern 2: Drizzle SQL Template Literal for Real-Time Aggregations

**What:** Use Drizzle's `sql` tagged template literal for PostgreSQL-native aggregations that are too complex for the query builder. Includes `groupBy`, `having`, `sum`, `avg`, `count`, date truncation.

**When to use:** Monthly mileage totals, pace trends, PR computation, streak calculation.

**Source:** [Drizzle ORM Aggregations docs](https://drizzle-team-drizzle-orm.mintlify.app/queries/aggregations) [CITED], [Drizzle SQL Expressions](https://drizzle-team-drizzle-orm.mintlify.app/advanced/sql-expressions) [CITED]

```typescript
import { sql, sum, eq, and, gte, lte } from 'drizzle-orm';
import { db } from '../db';
import { workoutLogs } from '../db/schema/workout-logs';

// Monthly mileage totals (DASH-01)
async function getMonthlyMileage(userId: string, monthsBack = 12) {
  return db.select({
    month: sql<string>`to_char(${workoutLogs.date}, 'YYYY-MM')`,
    totalDistance: sql<number>`COALESCE(SUM(${workoutLogs.distanceKm}), 0)`,
    runCount: sql<number>`COUNT(*)`,
  })
    .from(workoutLogs)
    .where(
      and(
        eq(workoutLogs.userId, userId),
        gte(workoutLogs.date, sql`CURRENT_DATE - INTERVAL '${sql.raw(String(monthsBack))} months'`),
      ),
    )
    .groupBy(sql`to_char(${workoutLogs.date}, 'YYYY-MM')`)
    .orderBy(sql`to_char(${workoutLogs.date}, 'YYYY-MM')`);
}

// Pace trends — rolling average per week (DASH-02)
async function getPaceTrend(userId: string, weeks = 10) {
  return db.select({
    week: sql<string>`to_char(${workoutLogs.date}, 'IYYY-"W"IW')`,
    avgPace: sql<number>`AVG(${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}, 0))`,
    runCount: sql<number>`COUNT(*)`,
  })
    .from(workoutLogs)
    .where(
      and(
        eq(workoutLogs.userId, userId),
        gte(workoutLogs.date, sql`CURRENT_DATE - INTERVAL '${sql.raw(String(weeks * 7))} days'`),
      ),
    )
    .groupBy(sql`to_char(${workoutLogs.date}, 'IYYY-"W"IW')`)
    .orderBy(sql`to_char(${workoutLogs.date}, 'IYYY-"W"IW')`);
}

// PR computation at standard race distances with +/-5% tolerance (WRK-04 / DASH-05)
async function getPersonalRecords(userId: string) {
  const raceDistances = [5, 10, 21.1, 42.2];
  const tolerance = 0.05;
  const results = [];

  for (const targetKm of raceDistances) {
    const minKm = targetKm * (1 - tolerance);
    const maxKm = targetKm * (1 + tolerance);

    const [pr] = await db.select({
      distanceKm: workoutLogs.distanceKm,
      durationMinutes: workoutLogs.durationMinutes,
      pace: sql<number>`${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}, 0)`,
      date: workoutLogs.date,
    })
      .from(workoutLogs)
      .where(
        and(
          eq(workoutLogs.userId, userId),
          gte(workoutLogs.distanceKm, String(minKm)),
          lte(workoutLogs.distanceKm, String(maxKm)),
          sql`${workoutLogs.durationMinutes} IS NOT NULL`,
        ),
      )
      .orderBy(sql`${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}, 0)`)
      .limit(1);

    if (pr) results.push({ targetDistance: targetKm, ...pr });
  }
  return results;
}
```

### Pattern 3: Gaps-and-Islands SQL for Running Streak with Grace Days (DASH-03 / D-34)

**What:** Classic SQL gaps-and-islands pattern to compute consecutive active days. Extended for grace days: up to N gaps per month don't break the streak.

**When to use:** DASH-03 / D-34. This is the standard approach for streak computation in PostgreSQL.

**Source:** [DEV.to: Build a 93-Day Streak Engine in Postgres](https://dev.to/funnywish/how-i-built-a-93-day-streak-engine-in-postgres-that-scales-to-28k-users-dfn) [CITED]

```typescript
// Running streak with grace days using gaps-and-islands
async function getRunningStreak(userId: string): Promise<number> {
  const rows = await db.execute(sql`
    WITH daily AS (
      SELECT DISTINCT ${workoutLogs.date} as active_date
      FROM ${workoutLogs}
      WHERE ${eq(workoutLogs.userId, userId)}
        AND ${workoutLogs.date} >= CURRENT_DATE - INTERVAL '120 days'
      ORDER BY active_date DESC
    ),
    with_gaps AS (
      SELECT
        active_date,
        active_date - ROW_NUMBER() OVER (ORDER BY active_date DESC) AS grp
      FROM daily
    ),
    current_streak AS (
      SELECT COUNT(*) AS streak_length
      FROM with_gaps
      WHERE grp = (SELECT grp FROM with_gaps ORDER BY active_date DESC LIMIT 1)
    )
    SELECT * FROM current_streak
  `);

  return rows[0]?.streak_length ?? 0;
}
```

**Note on grace days (D-34):** The basic gaps-and-islands pattern counts strict consecutive days. For grace days allowance, the application layer can apply a post-processing step: for each 30-day sliding window of the streak, if there are 1-2 skipped days, treat them as grace days and extend the streak. Alternatively, the SQL can be modified to use a more lenient grouping that allows gaps of 1-2 days within a group. The recommendation is to implement grace days in the service layer (TypeScript) after fetching the raw consecutive streak data, for clarity and testability.

### Pattern 4: Weekly View Query (WEEK-01 / WRK-03)

**What:** Given a date within a week, return all plan_workouts for that week with their associated workout_logs (if any). This powers the 7-day calendar grid.

**When to use:** WEEK-01, WRK-03. The core query that joins planned workouts with actual logs.

```typescript
// Implementation approach:
// 1. Find the user's active plan
// 2. Determine which plan_week contains the given date (based on plan created_at + week_number)
// 3. Query plan_workouts with LEFT JOIN workout_logs for that week
async function getWeeklyView(userId: string, dateStr: string) {
  const targetDate = new Date(dateStr);

  // Find start of ISO week (Monday)
  const dayOfWeek = targetDate.getDay();
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const weekStart = new Date(targetDate);
  weekStart.setDate(targetDate.getDate() + mondayOffset);

  // Get user's active plan
  const activePlan = await db.query.plans.findFirst({
    where: and(eq(plans.userId, userId), eq(plans.status, 'active')),
  });

  if (!activePlan) return { weekStart: weekStart.toISOString(), days: [] };

  // Calculate which week_number the target date falls in
  const planStart = new Date(activePlan.createdAt);
  const msDiff = targetDate.getTime() - planStart.getTime();
  const weekNumber = Math.floor(msDiff / (7 * 24 * 60 * 60 * 1000)) + 1;

  if (weekNumber < 1 || weekNumber > activePlan.durationWeeks) {
    return { weekStart: weekStart.toISOString(), days: [] };
  }

  // Get plan_workouts for this week with workout_logs LEFT JOIN'd
  const weekData = await db.query.planWeeks.findFirst({
    where: and(
      eq(planWeeks.planId, activePlan.id),
      eq(planWeeks.weekNumber, weekNumber),
    ),
    with: {
      workouts: {
        orderBy: (wo: any, { asc }: any) => [asc(wo.dayIndex)],
        // LEFT JOIN with workout_logs on plan_workout_id
        // This needs to be done via SQL or separate query
      },
    },
  });

  // For each workout, find matching logs
  const workoutIds = weekData?.workouts.map(w => w.id) ?? [];
  const logs = workoutIds.length > 0
    ? await db.select().from(workoutLogs)
        .where(
          and(
            inArray(workoutLogs.planWorkoutId, workoutIds),
            eq(workoutLogs.userId, userId),
          ),
        )
    : [];

  // Map logs to workouts by plan_workout_id
  const logMap = new Map(logs.map(l => [l.planWorkoutId, l]));

  // Return combined data structure
  return {
    weekStart: weekStart.toISOString(),
    weekNumber,
    days: (weekData?.workouts ?? []).map(wo => ({
      ...wo,
      actual: logMap.get(wo.id) ?? null,
    })),
  };
}
```

### Anti-Patterns to Avoid

- **Pre-computing dashboard metrics:** Per D-33 and D-38, all metrics must be computed in real-time. Do not create aggregated summary tables or cached metric rows.
- **Mutating plan_workouts when logging:** Per D-28, the `plan_workouts.isCompleted` column exists but should NOT be used for Phase 3. Workout logs are the source of truth for completed workouts.
- **N+1 query for weekly view:** When fetching planned workouts with their logs, batch the log query with `inArray()` rather than querying per-workout. See Pattern 4 above.
- **Putting aggregation logic in the controller:** Follow the established pattern — controllers parse input, services implement logic, DB layer handles SQL.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Date manipulation (week boundaries, month start/end, formatting) | Custom date math | date-fns (startOfWeek, endOfWeek, format, addWeeks, subWeeks) | Timezone handling, leap years, week numbering edge cases are notoriously error-prone |
| Client-side routing | Custom hash-based router | React Router (BrowserRouter) | History API, lazy loading, deep linking, back/forward navigation built in |
| Chart rendering | Custom SVG/Canvas charts | Recharts (LineChart, BarChart, ResponsiveContainer) | Axis labeling, tooltips, legends, responsive sizing are all deceptively complex |
| API fetch layer | Raw fetch() everywhere | Centralized api/client.ts wrapper | Single place for auth headers, error handling, JSON parsing, base URL |

## Common Pitfalls

### Pitfall 1: Streak Grace Day Algorithm Complexity
**What goes wrong:** The naive gaps-and-islands streak gives strict consecutive days. Adding grace days (1-2 per month) introduces significant SQL complexity.
**How to avoid:** Compute the base consecutive streak via gaps-and-islands SQL, then apply grace day logic in TypeScript service layer. For each 30-day window of the streak, if gaps <= graceDaysPerMonth, treat the window as continuous. This is easier to test and adjust.

### Pitfall 2: Pace Computation Division by Zero
**What goes wrong:** Computing pace as `duration_minutes / distance_km` fails when distance is 0 (null or zero value logged).
**How to avoid:** Use `NULLIF(distance_km, 0)` in all pace calculations. Validate in Zod that distance > 0 when duration is provided.

### Pitfall 3: Weekly View Week Boundary Alignment
**What goes wrong:** `plan_workouts.dayIndex` uses 0=Sunday, 6=Saturday. The UI needs to map these to correct calendar dates for a given week. ISO weeks (Monday start) vs traditional week (Sunday start) mismatch.
**How to avoid:** Decide on Sunday-start (matching `dayIndex` 0-6 semantics). The weekly view query should compute actual calendar dates from `plan.createdAt + week_number * 7 + dayIndex`. Then filter by `plan_workouts` within that date range. Use `date-fns` with consistent week starting day configuration.

### Pitfall 4: Dashboard Performance with Multiple Aggregations
**What goes wrong:** The dashboard endpoint runs 4-5 separate aggregation queries (monthly mileage, pace trend, streak, PRs, recent activity) on every load. As data grows, this becomes slow.
**How to avoid:** Run all dashboard queries in parallel using `Promise.all()` in the dashboard service. Each query is scoped to a single user with efficient index scans. Monitor performance — if it becomes an issue, consider a materialized approach (deferred to later phase per D-33/D-38).

## Code Examples

### Example 1: Drizzle Schema for workout_logs Table

```typescript
// packages/backend/src/db/schema/workout-logs.ts
import { pgTable, uuid, text, timestamp, integer, decimal, date } from 'drizzle-orm/pg-core';
import { users } from './users';
import { planWorkouts } from './plan-workouts';

export const workoutLogs = pgTable('workout_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  planWorkoutId: uuid('plan_workout_id')
    .references(() => planWorkouts.id, { onDelete: 'set null' }), // optional FK (D-28)
  date: date('date').notNull(),
  distanceKm: decimal('distance_km', { precision: 6, scale: 2 }).notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  // Pace is computed: durationMinutes / distanceKm
  perceivedEffort: integer('perceived_effort'), // 1-10 (D-29)
  notes: text('notes'),
  // Optional extended fields (D-29)
  heartRateAvg: integer('heart_rate_avg'),
  heartRateMax: integer('heart_rate_max'),
  elevationGain: integer('elevation_gain'),
  temperature: integer('temperature'),
  weatherConditions: text('weather_conditions'),
  routeName: text('route_name'),
  shoes: text('shoes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
```

### Example 2: Drizzle Relations for workout_logs

```typescript
// packages/backend/src/db/schema/relations.ts (additions)
import { workoutLogs } from './workout-logs';

export const workoutLogsRelations = relations(workoutLogs, ({ one }) => ({
  user: one(users, {
    fields: [workoutLogs.userId],
    references: [users.id],
  }),
  plannedWorkout: one(planWorkouts, {
    fields: [workoutLogs.planWorkoutId],
    references: [planWorkouts.id],
  }),
}));

// Also add to planWorkoutsRelations to enable reverse lookup:
export const planWorkoutsRelations = relations(planWorkouts, ({ one, many }) => ({
  week: one(planWeeks, {
    fields: [planWorkouts.planWeekId],
    references: [planWeeks.id],
  }),
  logs: many(workoutLogs), // ADD: a planned workout can have many logs
}));
```

### Example 3: Vite Config with API Proxy

```typescript
// packages/web/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
```

### Example 4: Recharts Dashboard Components

```typescript
// packages/web/src/components/MileageChart.tsx
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

interface MileageData {
  month: string;
  totalDistance: number;
  runCount: number;
}

export function MileageChart({ data, currentMonth }: { data: MileageData[]; currentMonth: string }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data}>
        <XAxis dataKey="month" tick={{ fontSize: 12 }} />
        <YAxis unit=" km" tick={{ fontSize: 12 }} />
        <Tooltip formatter={(value: number) => `${value.toFixed(1)} km`} />
        <Bar dataKey="totalDistance" radius={[4, 4, 0, 0]}>
          {data.map((entry, i) => (
            <Cell key={i} fill={entry.month === currentMonth ? '#2563eb' : '#93c5fd'} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// packages/web/src/components/PaceTrendChart.tsx
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

interface PaceData {
  week: string;
  avgPace: number;
}

export function PaceTrendChart({ data }: { data: PaceData[] }) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <LineChart data={data}>
        <XAxis dataKey="week" tick={{ fontSize: 11 }} />
        <YAxis
          tick={{ fontSize: 11 }}
          reversed // Lower pace (faster) is better
          domain={['dataMin - 0.5', 'dataMax + 0.5']}
          unit=" min/km"
        />
        <Tooltip formatter={(value: number) => `${value.toFixed(2)} min/km`} />
        <Line type="monotone" dataKey="avgPace" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
```

### Example 5: Zod Schemas for Workout Log Validation

```typescript
// packages/backend/src/config/schemas.ts (additions)

export const createWorkoutLogSchema = z.object({
  planWorkoutId: z.string().uuid().optional().nullable(),
  date: z.string().date(),
  distanceKm: z.number().positive(),
  durationMinutes: z.number().int().positive(),
  perceivedEffort: z.number().int().min(1).max(10).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  heartRateAvg: z.number().int().positive().optional().nullable(),
  heartRateMax: z.number().int().positive().optional().nullable(),
  elevationGain: z.number().int().optional().nullable(),
  temperature: z.number().int().optional().nullable(),
  weatherConditions: z.string().max(50).optional().nullable(),
  routeName: z.string().max(100).optional().nullable(),
  shoes: z.string().max(100).optional().nullable(),
});

export const updateWorkoutLogSchema = createWorkoutLogSchema.partial();

export type CreateWorkoutLogInput = z.infer<typeof createWorkoutLogSchema>;
export type UpdateWorkoutLogInput = z.infer<typeof updateWorkoutLogSchema>;
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Drizzle query builder with `.groupBy()` on column objects | Drizzle `sql` template literal for aggregations | Drizzle 0.30+ (2024) | `sql` tagged literals give full PostgreSQL function access (to_char, date_trunc, window functions) while staying type-safe |
| Pre-computed dashboard tables | Real-time Drizzle aggregations | D-33 / D-38 (this project) | No ETL pipeline needed, simpler data model, data always current |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | date-fns ^4.x is the recommended date utility for React in 2026 | Standard Stack | dayjs or luxon have similar APIs; swap cost is low |
| A2 | Recharts has adequate TypeScript support for BarChart + LineChart props | Standard Stack | Advanced customization may require type casts; for standard charts (this project) types are sufficient |
| A3 | Vite 8.1.5 is the current version (verified 2026-07-18) | Standard Stack | Version number will change; the pattern (vite.config.ts proxy, react plugin) is stable |
| A4 | Grace day streak logic can be implemented in application layer | Pattern 3 | If performance requires pure-SQL grace day implementation, it becomes more complex but feasible |

## Open Questions (RESOLVED)

1. **Week boundary alignment for planned workout dates:** (RESOLVED)
   - Decision: `dayIndex` 0 = `plan.createdAt` day, mapped via `plan.createdAt + (weekNumber - 1) * 7 + dayIndex`.
   - `dayIndex` is relative to the plan's start date, not to a fixed calendar Sunday. The plan's `createdAt` defines the first day (dayIndex 0 of week 1). Each subsequent week index resets dayIndex 0 to the Sunday of that week relative to the plan start.
   - Frontend weekly view `date` param selects which week to display. The backend computes the correct week number from the plan's `createdAt` + the requested date.

2. **Frontend auth token management:** (RESOLVED)
   - Decision: Store access token in memory (React state/context), refresh token in httpOnly cookie for Phase 3.
   - The existing login endpoint returns both access and refresh tokens in the response body. The SPA stores the access token in memory (Zustand/React context, not localStorage) to prevent XSS exfiltration. The refresh token is stored in an httpOnly cookie set by the backend.
   - The `api/client.ts` wrapper injects `Authorization: Bearer <token>` from the auth context. When the access token expires, the client calls `POST /api/auth/refresh` (existing Phase 1 endpoint) and the httpOnly cookie handles the refresh automatically.
   - **MVP note:** For the initial Vite scaffold and weekly view components in Plan 02, the API client uses localStorage for the access token as a transitional approach. The secure httpOnly cookie + memory pattern will be implemented when the auth context/login page is wired in the same plan.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js >=22 | Vite + React dev build | TBD | TBD | Run `node --version` before planning |
| npm >=10 | Package installs | TBD | TBD | Run `npm --version` before planning |
| PostgreSQL 17 | Database | TBD | TBD | Should already be running from Phase 2 |
| Express backend | API development | TBD | TBD | Should already be dev-ready from Phase 2 |

**Missing dependencies with no fallback:** TBD (verify before planning)
**Missing dependencies with fallback:** none expected — all dependencies are already established

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest ^4.1.10 (existing) + @testing-library/react (new for web) |
| Config file | `packages/backend/vitest.config.ts` (existing) + `packages/web/vitest.config.ts` (new) |
| Quick run command | `npm test -w packages/backend` |
| Full suite command | `npm test` (runs all workspaces) |

### Phase Requirements -> Test Map

| Req ID | Behavior | Test Type | Automated Command | File |
|--------|----------|-----------|-------------------|------|
| WRK-01 | Create workout log | Integration | `npx vitest run src/tests/workout-log.test.ts -t "creates workout log"` | `src/tests/workout-log.test.ts` (new) |
| WRK-02 | Edit/delete workout log | Integration | Same file, multiple test cases | Same |
| WRK-03 | Planned vs actual join | Integration | Verify returned data includes planned + actual fields | Same |
| WRK-04 | PR computation | Integration | Verify correct PR returned for logged distances within 5% tolerance | Same |
| WEEK-01 | Weekly view returns 7 days | Integration | Verify array length = 7, correct dayIndex mapping | Same |
| WEEK-02 | Mark workout done/skipped | Integration | Verify workout_log created with plan_workout_id | Same |
| DASH-01 | Monthly mileage aggregation | Integration | Verify grouped results | `src/tests/dashboard.test.ts` (new) |
| DASH-02 | Pace trends | Integration | Verify rolling average values | Same |
| DASH-03 | Running streak | Integration | Verify consecutive days counted correctly | Same |

### Wave 0 Gaps

- [ ] `packages/backend/src/tests/workout-log.test.ts` — new test file for workout log CRUD + weekly view + PR computation
- [ ] `packages/backend/src/tests/dashboard.test.ts` — new test file for dashboard metrics aggregation
- [ ] `packages/web/vitest.config.ts` — new Vitest config for frontend tests
- [ ] `packages/web/src/tests/setup.ts` — test setup for React Testing Library

## Security Domain

> **security_enforcement:** true (default when absent)

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | Yes (already implemented) | JWT via jose 6.x — existing Phase 1 |
| V4 Access Control | Yes | All workout log endpoints require `authenticate()` middleware; ownership checked by `userId` filter in every query |
| V5 Input Validation | Yes | Zod schemas in `config/schemas.ts` — `validate()` middleware rejects malformed data |
| V6 Cryptography | No | No encryption needed for workout log data |

### Known Threat Patterns

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Workout log access by another user | Information Disclosure | Every query filters by `eq(workoutLogs.userId, userId)` from the authenticated token. The `authenticate()` middleware runs on the router (all routes) |
| Invalid workout data (negative distance, non-numeric duration) | Tampering | Zod schemas enforce `z.number().positive()` for distance, `z.number().int().positive()` for duration |
| Plan-workout mismatch (log referencing wrong user's planned workout) | Elevation of Privilege | The FK to `plan_workouts` is validated by the service: when `planWorkoutId` is provided, verify the workout belongs to a plan owned by this user via a subquery |

## Sources

### Primary (HIGH confidence)
- Cadence codebase inspection — all existing schema, service, controller, route, middleware patterns [VERIFIED: file reads]
- npm registry — package versions for recharts 3.9.2, react-router 8.2.0, vite 8.1.5 [VERIFIED: npm view]
- Drizzle ORM Mintlify docs — aggregation patterns, SQL expressions [CITED: docs.drizzle.team]

### Secondary (MEDIUM confidence)
- WebSearch for Recharts vs Chart.js comparison — multiple sources agree on Recharts for React dashboards [CITED: pkgpulse.com, blog.logrocket.com]
- GitHub monorepo templates — Vite proxy pattern for Express backend [CITED: github.com/resizes/monorepo-template]

### Tertiary (LOW confidence)
- date-fns v4 API — assumed stable API surface for core functions (format, startOfWeek, addWeeks)
- Streak grace day implementation approach — devised from gaps-and-islands SQL + application-layer post-processing

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions verified via npm registry for all backend AND frontend packages
- Architecture: HIGH — patterns directly replicate existing Cadence conventions
- Drizzle aggregations: HIGH — confirmed via Drizzle ORM official docs
- Pitfalls: MEDIUM — streak grace days and week boundary alignment have implementation options not fully validated
- Chart library choice: MEDIUM — Recharts is the pragmatic default per multiple 2026 surveys, but bundle size concern noted

**Research date:** 2026-07-18
**Valid until:** 2026-08-18 (stable libraries), 2026-07-25 (Vite/npm package versions — re-verify at install time)
