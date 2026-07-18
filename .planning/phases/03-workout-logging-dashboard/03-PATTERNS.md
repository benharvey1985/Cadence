# Phase 3: Workout Logging + Dashboard - Pattern Map

**Mapped:** 2026-07-18
**Files analyzed:** 30 (16 new backend + frontend, 5 backend modifications, 9 frontend new)
**Analogs found:** 11 / 11 backend files with exact/role-match analogs; 9 frontend files use RESEARCH.md patterns

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `packages/backend/src/db/schema/workout-logs.ts` | model (schema) | CRUD | `packages/backend/src/db/schema/plan-workouts.ts` | exact |
| `packages/backend/src/db/schema/index.ts` | config (barrel) | — | `packages/backend/src/db/schema/index.ts` (existing) | exact |
| `packages/backend/src/db/schema/relations.ts` | model (relations) | — | `packages/backend/src/db/schema/relations.ts` (existing) | exact |
| `packages/backend/src/services/workout.service.ts` | service | CRUD | `packages/backend/src/services/plan.service.ts` | role-match |
| `packages/backend/src/services/dashboard.service.ts` | service | CRUD (aggregation) | `packages/backend/src/services/plan.service.ts` | role-match |
| `packages/backend/src/controllers/workout.controller.ts` | controller | request-response | `packages/backend/src/controllers/plan.controller.ts` | exact |
| `packages/backend/src/controllers/dashboard.controller.ts` | controller | request-response | `packages/backend/src/controllers/plan.controller.ts` | exact |
| `packages/backend/src/routes/workout.routes.ts` | route | request-response | `packages/backend/src/routes/plan.routes.ts` | exact |
| `packages/backend/src/routes/dashboard.routes.ts` | route | request-response | `packages/backend/src/routes/plan.routes.ts` | exact |
| `packages/backend/src/routes/index.ts` | route (index) | — | `packages/backend/src/routes/index.ts` (existing) | exact |
| `packages/backend/src/config/schemas.ts` | config (validation) | — | `packages/backend/src/config/schemas.ts` (existing) | exact |
| `packages/backend/src/app.ts` | config (app) | — | `packages/backend/src/app.ts` (existing) | exact |
| `packages/backend/src/tests/workout-log.test.ts` | test | CRUD | `packages/backend/src/tests/plan.test.ts` | exact |
| `packages/backend/src/tests/dashboard.test.ts` | test | CRUD (aggregation) | `packages/backend/src/tests/plan.test.ts` | role-match |
| `packages/web/package.json` | config | — | *new (no analog)* | — |
| `packages/web/vite.config.ts` | config | — | *new (no analog)* | — |
| `packages/web/tsconfig.json` | config | — | `packages/backend/tsconfig.json` | partial (different role) |
| `packages/web/index.html` | utility | — | *new (no analog)* | — |
| `packages/web/src/main.tsx` | component | — | *new (no analog)* | — |
| `packages/web/src/App.tsx` | component | — | *new (no analog)* | — |
| `packages/web/src/api/client.ts` | utility | request-response | *new (no analog)* | — |
| `packages/web/src/pages/*.tsx` | component | request-response | *new (no analog)* | — |
| `packages/web/src/components/*.tsx` | component | request-response | *new (no analog)* | — |

## Pattern Assignments

### `packages/backend/src/db/schema/workout-logs.ts` (model, CRUD)

**Analog:** `packages/backend/src/db/schema/plan-workouts.ts` (lines 1-19)

**Imports pattern** (lines 1-2):
```typescript
import { pgTable, uuid, text, timestamp, integer, decimal, boolean, unique } from 'drizzle-orm/pg-core';
import { planWeeks } from './plan-weeks';
```

**Core Drizzle table pattern** (lines 4-19):
```typescript
export const planWorkouts = pgTable('plan_workouts', {
  id: uuid('id').defaultRandom().primaryKey(),
  planWeekId: uuid('plan_week_id')
    .notNull()
    .references(() => planWeeks.id, { onDelete: 'cascade' }),
  dayIndex: integer('day_index').notNull(),
  workoutType: text('workout_type').notNull(),
  description: text('description'),
  distanceKm: decimal('distance_km', { precision: 6, scale: 2 }),
  durationMinutes: integer('duration_minutes'),
  paceTarget: text('pace_target'),
  isCompleted: boolean('is_completed').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  uniquePlanWeekDay: unique().on(table.planWeekId, table.dayIndex),
}));
```

**Key patterns to replicate:**
- UUID primary key: `uuid('id').defaultRandom().primaryKey()`
- Optional FK with nullable reference: `uuid('plan_workout_id').references(() => planWorkouts.id, { onDelete: 'set null' })`
- Decimal with precision: `decimal('distance_km', { precision: 6, scale: 2 })`
- Timestamps with defaults: `timestamp('created_at').defaultNow().notNull()`
- Nullable fields use TypeScript optional (no `.notNull()`)
- No user-defined `updatedAt` — configured as DB trigger in migration or omitted for log-only tables

---

### `packages/backend/src/db/schema/index.ts` (config, barrel)

**Analog:** `packages/backend/src/db/schema/index.ts` (existing, lines 1-6)

**Export additions pattern** (full file):
```typescript
export * from './users';
export * from './refresh-tokens';
export * from './plan-templates';
export * from './plans';
export * from './plan-weeks';
export * from './plan-workouts';
// ADD:
export * from './workout-logs';
```

---

### `packages/backend/src/db/schema/relations.ts` (model, relations)

**Analog:** `packages/backend/src/db/schema/relations.ts` (existing, lines 1-28)

**Existing relations chain** (lines 1-28):
```typescript
import { relations } from 'drizzle-orm';
import { planTemplates } from './plan-templates';
import { plans } from './plans';
import { planWeeks } from './plan-weeks';
import { planWorkouts } from './plan-workouts';

export const plansRelations = relations(plans, ({ one, many }) => ({
  template: one(planTemplates, {
    fields: [plans.templateId],
    references: [planTemplates.id],
  }),
  weeks: many(planWeeks),
}));

export const planWeeksRelations = relations(planWeeks, ({ one, many }) => ({
  plan: one(plans, {
    fields: [planWeeks.planId],
    references: [plans.id],
  }),
  workouts: many(planWorkouts),
}));

export const planWorkoutsRelations = relations(planWorkouts, ({ one }) => ({
  week: one(planWeeks, {
    fields: [planWorkouts.planWeekId],
    references: [planWeeks.id],
  }),
}));
```

**Additions to make:**
1. Import `workoutLogs` from `./workout-logs`
2. Add `workoutLogsRelations` with `one` to `users` and `one` to `planWorkouts`
3. Extend `planWorkoutsRelations` with `many(workoutLogs)` for reverse lookup

---

### `packages/backend/src/services/workout.service.ts` (service, CRUD)

**Analog:** `packages/backend/src/services/plan.service.ts` (lines 1-87)

**Imports pattern** (lines 1-9):
```typescript
import { eq, and } from 'drizzle-orm';
import { db } from '../db';
import { plans } from '../db/schema/plans';
import { planTemplates } from '../db/schema/plan-templates';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { AppError } from '../middleware/error.middleware';
import type { CreatePlanInput, UpdatePlanInput } from '../config/schemas';
import type { TemplateConfig } from '../db/schema/plan-templates';
```

**Static service class pattern** (lines 11-87):
```typescript
export class PlanService {
  static async create(userId: string, input: CreatePlanInput) {
    return db.transaction(async (tx) => {
      const [plan] = await tx.insert(plans).values({
        userId,
        templateId: input.templateId,
        // ...
      }).returning();
      // ...
      return this.getWithSchedule(plan.id, userId);
    });
  }

  static async listByUser(userId: string) {
    return db.select()
      .from(plans)
      .where(eq(plans.userId, userId))
      .orderBy(plans.createdAt);
  }

  static async getWithSchedule(planId: string, userId: string) {
    const plan: any = await db.query.plans.findFirst({
      where: and(eq(plans.id, planId), eq(plans.userId, userId)),
      with: {
        template: true,
        weeks: {
          orderBy: (w, { asc }) => [asc(w.weekNumber)],
          with: {
            workouts: {
              orderBy: (wo, { asc }) => [asc(wo.dayIndex)],
            },
          },
        },
      },
    });

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    return plan;
  }

  static async update(planId: string, userId: string, input: UpdatePlanInput) {
    const [plan] = await db.update(plans)
      .set({
        ...(input.name !== undefined && { name: input.name }),
        ...(input.status !== undefined && { status: input.status }),
      })
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .returning();

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    return plan;
  }

  static async delete(planId: string, userId: string) {
    const [plan] = await db.delete(plans)
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .returning();

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }
  }
}
```

**Key patterns to replicate:**
- Static methods on service class: `static async methodName(params)`
- Ownership check via `userId` filter in every query: `and(eq(table.userId, userId), ...)`
- `db.insert().values().returning()` for creates
- `db.update().set().where(and(...)).returning()` for updates
- `db.delete().where(and(...)).returning()` for deletes
- `AppError(404, 'RESOURCE_NOT_FOUND', '...')` for missing resources
- `db.query.table.findFirst({ where: ..., with: { ... } })` for nested queries
- `db.select().from().where().orderBy()` for list queries

---

### `packages/backend/src/services/dashboard.service.ts` (service, aggregation CRUD)

**Analog:** `packages/backend/src/services/plan.service.ts` (partial — the `getProgressStats` method at lines 89-142)

**Progress stats aggregation pattern** (lines 89-108):
```typescript
static async getProgressStats(planId: string, userId: string) {
    const plan = await db.query.plans.findFirst({
      where: and(eq(plans.id, planId), eq(plans.userId, userId)),
    });

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    const weeks = await db.query.planWeeks.findMany({
      where: eq(planWeeks.planId, planId),
      with: {
        workouts: true,
      },
    }) as any;
```

**Key aggregation pattern from RESEARCH.md Pattern 2** (lines 326-341):
```typescript
import { sql, sum, eq, and, gte, lte } from 'drizzle-orm';
import { db } from '../db';
import { workoutLogs } from '../db/schema/workout-logs';

// Monthly mileage totals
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
```

**Key patterns:**
- Drizzle `sql` template literal for PostgreSQL date functions (`to_char`, `date_trunc`)
- `COALESCE(SUM(...), 0)` for safe aggregation
- `NULLIF(distance_km, 0)` in pace calculations to avoid division by zero
- Gaps-and-islands SQL for running streak (see RESEARCH.md Pattern 3)
- `Promise.all()` for running multiple dashboard queries in parallel

---

### `packages/backend/src/controllers/workout.controller.ts` (controller, request-response)

**Analog:** `packages/backend/src/controllers/plan.controller.ts` (lines 1-34)

**Imports pattern** (lines 1-2):
```typescript
import type { Request, Response } from 'express';
import { PlanService } from '../services/plan.service';
```

**Static controller class pattern** (lines 4-34):
```typescript
export class PlanController {
  static async create(req: Request, res: Response) {
    const plan = await PlanService.create(req.user!.id, req.body);
    res.status(201).json({ data: plan, error: null });
  }

  static async list(req: Request, res: Response) {
    const plans = await PlanService.listByUser(req.user!.id);
    res.json({ data: plans, error: null });
  }

  static async getById(req: Request, res: Response) {
    const plan = await PlanService.getWithSchedule(req.params.id as string, req.user!.id);
    res.json({ data: plan, error: null });
  }

  static async update(req: Request, res: Response) {
    const plan = await PlanService.update(req.params.id as string, req.user!.id, req.body);
    res.json({ data: plan, error: null });
  }

  static async remove(req: Request, res: Response) {
    await PlanService.delete(req.params.id as string, req.user!.id);
    res.json({ data: { message: 'Plan deleted' }, error: null });
  }
}
```

**Key patterns to replicate:**
- Static class methods with `(req: Request, res: Response)` signature
- `req.user!.id` for authenticated user ID (non-null assertion — auth middleware runs before controller)
- `req.params.id as string` for URL params
- Response envelope: `{ data: ..., error: null }` (on success)
- Status 201 for creates, 200 for everything else
- Controllers are thin — they delegate to service methods and format responses only

---

### `packages/backend/src/controllers/dashboard.controller.ts` (controller, request-response)

**Analog:** `packages/backend/src/controllers/plan.controller.ts` (lines 1-34)

Same pattern as `workout.controller.ts` above, but with aggregated response:
```typescript
static async getDashboard(req: Request, res: Response) {
    const dashboard = await DashboardService.getDashboardData(req.user!.id);
    res.json({ data: dashboard, error: null });
}
```

---

### `packages/backend/src/routes/workout.routes.ts` (route, request-response)

**Analog:** `packages/backend/src/routes/plan.routes.ts` (lines 1-17)

**Complete route pattern** (lines 1-17):
```typescript
import { Router } from 'express';
import { PlanController } from '../controllers/plan.controller';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { createPlanSchema, updatePlanSchema } from '../config/schemas';

const router = Router();

router.use(authenticate); // All plan routes require auth
router.post('/', validate(createPlanSchema), PlanController.create);
router.get('/', PlanController.list);
router.get('/:id/progress', PlanController.progress);
router.get('/:id', PlanController.getById);
router.put('/:id', validate(updatePlanSchema), PlanController.update);
router.delete('/:id', PlanController.remove);

export default router;
```

**Key patterns to replicate:**
- `router.use(authenticate)` at the top for all-routes auth
- `validate(Schema)` middleware applied inline on POST/PUT routes
- GET/DELETE routes have no validation middleware (params only)
- Controller methods referenced directly (no `()`, not called inline)
- `export default router` as the default export

---

### `packages/backend/src/routes/dashboard.routes.ts` (route, request-response)

**Analog:** `packages/backend/src/routes/plan.routes.ts` (lines 1-17)

Same pattern but with dashboard-specific endpoints:
```typescript
router.use(authenticate);
router.get('/', DashboardController.getDashboard);
// No POST/PUT — dashboard is read-only aggregation
```

---

### `packages/backend/src/routes/index.ts` (route, index)

**Analog:** `packages/backend/src/routes/index.ts` (existing, lines 1-14)

**Additions pattern:**
```typescript
import { Router } from 'express';
import healthRouter from './health.routes';
import authRouter from './auth.routes';
import templateRouter from './template.routes';
import planRouter from './plan.routes';
// ADD:
import workoutRouter from './workout.routes';
import dashboardRouter from './dashboard.routes';

const router = Router();

router.use('/health', healthRouter);
router.use('/auth', authRouter);
router.use('/templates', templateRouter);
router.use('/plans', planRouter);
// ADD:
router.use('/workouts', workoutRouter);
router.use('/dashboard', dashboardRouter);

export default router;
```

---

### `packages/backend/src/config/schemas.ts` (config, validation)

**Analog:** `packages/backend/src/config/schemas.ts` (existing, lines 27-45)

**Existing plan Zod schema pattern** (lines 27-45):
```typescript
// Plan & Template schemas
export const createPlanSchema = z.object({
  templateId: z.string().uuid(),
  name: z.string().min(1).max(100).optional(),
  raceDate: z.string().date(),
  daysPerWeek: z.number().int().min(2).max(7),
  durationWeeks: z.number().int().min(4).max(52),
  experienceLevel: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  preferredLongRunDay: z.number().int().min(0).max(6).optional(),
  targetRacePace: z.string().optional(),
});

export const updatePlanSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  status: z.enum(['active', 'completed', 'archived']).optional(),
});

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
```

**Key patterns to replicate for workout log schemas:**
- `z.string().uuid()` for optional FK planWorkoutId
- `z.string().date()` for ISO date strings
- `z.number().positive()` for distance
- `z.number().int().positive()` for duration
- `z.number().int().min(1).max(10).optional().nullable()` for effort
- `z.string().max(1000).optional().nullable()` for notes
- Exported type: `z.infer<typeof schema>`
- Update schema uses `.partial()` on create schema: `updateWorkoutLogSchema = createWorkoutLogSchema.partial()`

---

### `packages/backend/src/app.ts` (config, app setup)

**Analog:** `packages/backend/src/app.ts` (existing, lines 1-29)

**Add SPA serving pattern** — if Express serves the built SPA in production:
```typescript
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import path from 'node:path';
import { httpLogger } from './lib/logger';
import { env } from './config/env';
import routes from './routes';
import { errorHandler } from './middleware/error.middleware';

const app = express();

// Security headers
app.use(helmet());

// CORS
app.use(cors({ origin: env.CORS_ORIGIN }));

// Request logging
app.use(httpLogger);

// JSON body parsing
app.use(express.json());

// Routes
app.use('/api', routes);

// Serve SPA in production
if (env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../../web/dist')));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(__dirname, '../../web/dist/index.html'));
  });
}

// Error handler — MUST be last
app.use(errorHandler);

export { app };
```

---

### `packages/backend/src/tests/workout-log.test.ts` (test, CRUD)

**Analog:** `packages/backend/src/tests/plan.test.ts` (lines 1-371)

**Complete test pattern** (lines 1-83, representative excerpts):

```typescript
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

// ---------------------------------------------------------------------------
// Mock WorkoutLogService
// ---------------------------------------------------------------------------
const { mockCreate, mockListByUser, mockGetWithSchedule, mockGetProgressStats, mockUpdate, mockDelete } = vi.hoisted(() => ({
  mockCreate: vi.fn<(data: any) => any>(),
  mockListByUser: vi.fn<(data: any) => any>(),
  mockGetWithSchedule: vi.fn<(data: any) => any>(),
  mockGetProgressStats: vi.fn<(data: any) => any>(),
  mockUpdate: vi.fn<(data: any) => any>(),
  mockDelete: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/workout.service', () => ({
  WorkoutLogService: {
    create: mockCreate,
    getWeeklyView: mockGetWithSchedule,
    getById: mockGetWithSchedule,
    update: mockUpdate,
    delete: mockDelete,
  },
}));

// ---------------------------------------------------------------------------
// Mock JWT (for authenticate middleware)
// ---------------------------------------------------------------------------
const { mockVerifyAccessToken } = vi.hoisted(() => ({
  mockVerifyAccessToken: vi.fn<(token: string) => any>(),
}));

vi.mock('../lib/jwt', () => ({
  verifyAccessToken: mockVerifyAccessToken,
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Test server setup
// ---------------------------------------------------------------------------
let server: Server;
let port: number;

const baseUrl = (): string => `http://localhost:${port}`;

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => {
      port = (server.address() as AddressInfo).port;
      resolve();
    });
  });
});

afterAll(() => {
  server?.close();
});

async function api(path: string, init?: RequestInit) {
  const res = await fetch(`${baseUrl()}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, body };
}

const authHeader = { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-token' };

// ---------------------------------------------------------------------------
// Workout log tests
// ---------------------------------------------------------------------------
describe('Workout Log Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
  });

  // --- WRK-01: Create workout log ---
  describe('POST /api/workouts', () => {
    const validPayload = {
      date: '2026-07-20',
      distanceKm: 10.5,
      durationMinutes: 55,
      perceivedEffort: 7,
      notes: 'Felt strong',
    };

    it('creates workout log and returns 201', async () => { /* ... */ });
    it('returns 400 for missing required fields', async () => { /* ... */ });
    it('returns 401 without auth token', async () => { /* ... */ });
  });

  // --- WRK-03: Weekly view ---
  describe('GET /api/workouts/weekly', () => {
    it('returns 200 with planned + actual data', async () => { /* ... */ });
  });

  // --- WRK-02: Update ---
  describe('PUT /api/workouts/:id', () => { /* ... */ });

  // --- WRK-02: Delete ---
  describe('DELETE /api/workouts/:id', () => { /* ... */ });
});
```

**Key test patterns:**
- `vi.hoisted()` for mock functions to avoid hoisting issues
- `vi.mock('../services/...')` for service mocks
- `vi.mock('../lib/jwt')` for auth mock
- `createServer(app)` with random port for integration test server
- `beforeEach` with `vi.clearAllMocks()` and `mockVerifyAccessToken.mockResolvedValue()`
- `api()` helper function wrapping `fetch()` for HTTP requests
- `authHeader` constant for authenticated requests
- Test assertions: status code, response envelope `{ data, error }`, service call args

---

### `packages/backend/src/tests/dashboard.test.ts` (test, aggregation CRUD)

**Analog:** `packages/backend/src/tests/plan.test.ts` (lines 1-83)

Same test scaffolding as `workout-log.test.ts`, but instead of testing CRUD, tests the dashboard aggregation endpoint:
```typescript
describe('Dashboard Routes', () => {
  describe('GET /api/dashboard', () => {
    it('returns 200 with all dashboard metrics', async () => { /* ... */ });
    it('returns 401 without auth', async () => { /* ... */ });
  });
});
```

---

### Frontend files (new — no codebase analogs)

The frontend is the first UI in this project. No existing React/Vite analogs exist in the codebase. Patterns come from RESEARCH.md examples and standard conventions:

#### `packages/web/package.json` (config)
- Name: `@cadence/web`
- Private: true
- Type: `module`
- Scripts: `dev`, `build`, `preview`, `test`
- Dependencies: `react`, `react-dom`, `react-router`, `recharts`, `date-fns`, `clsx`
- Dev Dependencies: `@vitejs/plugin-react`, `vite`, `typescript`, `@types/react`, `@types/react-dom`, `vitest`, `@testing-library/react`, `jsdom`

#### `packages/web/vite.config.ts` (config)

**Source:** RESEARCH.md Example 3 (lines 611-632)
```typescript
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

#### `packages/web/tsconfig.json` (config)
- Extends root `tsconfig.json` (or standalone config with `jsx: "react-jsx"`)
- Include: `src`
- References for `tsconfig.app.json` and `tsconfig.node.json` (optional, Vite template style)

#### `packages/web/src/main.tsx` (component, entry)
```typescript
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
```

#### `packages/web/src/App.tsx` (component, root)
```typescript
import { Routes, Route, Navigate } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import WeeklyView from './pages/WeeklyView';
import LogWorkout from './pages/LogWorkout';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/week" element={<WeeklyView />} />
      <Route path="/log" element={<LogWorkout />} />
      <Route path="/log/:planWorkoutId" element={<LogWorkout />} />
    </Routes>
  );
}
```

#### `packages/web/src/api/client.ts` (utility, request-response)

**Source:** RESEARCH.md § Don't Hand-Roll / API fetch layer
```typescript
const API_BASE = '/api';

interface ApiResponse<T> {
  data: T;
  error: { code: string; message: string; details?: unknown } | null;
  meta?: Record<string, unknown>;
}

async function request<T>(path: string, options?: RequestInit): Promise<ApiResponse<T>> {
  const token = localStorage.getItem('accessToken'); // or from auth context
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
    ...options,
  });
  const body = await res.json();
  if (!res.ok) throw body.error;
  return body;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, data: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(data) }),
  put: <T>(path: string, data: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(data) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
```

---

## Shared Patterns

### Authentication
**Source:** `packages/backend/src/middleware/auth.middleware.ts` (lines 1-23)
**Apply to:** All route files (workout.routes.ts, dashboard.routes.ts)

```typescript
import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../lib/jwt';
import { AppError } from './error.middleware';

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid authorization header');
  }

  try {
    const token = authHeader.slice(7);
    const payload = await verifyAccessToken(token);
    req.user = { id: payload.sub, email: payload.email };
    next();
  } catch {
    throw new AppError(401, 'TOKEN_EXPIRED', 'Access token expired or invalid');
  }
}
```

**Usage in routes:** `router.use(authenticate);` — applied at router level, before all handlers.

### Express Type Augmentation
**Source:** `packages/backend/src/types/express.d.ts` (lines 1-8)
**Apply to:** All controllers (req.user type)

```typescript
declare namespace Express {
  interface Request {
    user?: {
      id: string;
      email: string;
    };
  }
}
```

### Validation
**Source:** `packages/backend/src/middleware/validate.middleware.ts` (lines 1-19)
**Apply to:** All POST/PUT routes

```typescript
import type { Request, Response, NextFunction } from 'express';
import type { ZodSchema } from 'zod';
import { AppError } from './error.middleware';

export function validate(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid request data',
        parsed.error.flatten().fieldErrors,
      );
    }
    req.body = parsed.data;
    next();
  };
}
```

**Usage in routes:** `router.post('/', validate(createWorkoutLogSchema), WorkoutLogController.create);`

### Error Handling
**Source:** `packages/backend/src/middleware/error.middleware.ts` (lines 1-42)
**Apply to:** All services and controllers

```typescript
export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      data: null,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  // Unexpected error — log and return generic 500
  console.error('Unhandled error:', err);
  res.status(500).json({
    data: null,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    },
  });
}
```

**Service usage pattern:** `throw new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found');`

### Response Envelope
**Pattern applied consistently across all controllers:**
```typescript
// Success (create)
res.status(201).json({ data: result, error: null });

// Success (read/update/delete)
res.json({ data: result, error: null });

// Success (delete — no content to return)
res.json({ data: { message: 'Workout log deleted' }, error: null });

// Success (with meta)
res.json({ data: result, error: null, meta: { weekStart: date } });

// Error — handled by errorHandler middleware (never manually in controllers)
```

### Database Access
**Source:** `packages/backend/src/db/index.ts` (lines 1-14)
**Apply to:** All services

```typescript
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import { env } from '../config/env';

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
});

export const db = drizzle({ client: pool, schema });
```

### Drizzle SQL Aggregation Pattern
**Source:** RESEARCH.md Pattern 2
**Apply to:** Dashboard service (monthly mileage, pace trends, PRs, streak)

```typescript
import { sql, sum, eq, and, gte, lte } from 'drizzle-orm';

// Drizzle `sql` template literal for:
// - to_char(date, 'YYYY-MM')  — date truncation to month
// - COALESCE(SUM(col), 0)      — safe sum aggregation
// - AVG(col) / NULLIF(col, 0)  — safe division
// - CURRENT_DATE - INTERVAL    — date range filters
// - Window functions           — rolling averages
```

### Test Server Setup Pattern
**Source:** `packages/backend/src/tests/plan.test.ts` (lines 1-83)
**Apply to:** Both `workout-log.test.ts` and `dashboard.test.ts`

```typescript
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

// 1. Define mock functions with vi.hoisted()
// 2. vi.mock() the service and jwt modules
// 3. beforeAll/afterAll: create/close test server on random port
// 4. api() helper: wraps fetch with base URL + JSON headers
// 5. beforeEach: vi.clearAllMocks() + auth setup
// 6. describe/it: test each endpoint with status code, body, and call assertions
```

## No Analog Found

Files with no close match in the codebase (planner should use RESEARCH.md patterns instead):

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `packages/web/src/main.tsx` | component | — | First React SPA in the project |
| `packages/web/src/App.tsx` | component | — | First React SPA in the project |
| `packages/web/src/api/client.ts` | utility | request-response | No existing API client wrapper |
| `packages/web/src/pages/*.tsx` | component | request-response | First React pages in the project |
| `packages/web/src/components/*.tsx` | component | request-response | First React components in the project |
| `packages/web/vite.config.ts` | config | — | No existing Vite config |
| `packages/web/package.json` | config | — | No existing web package |
| `packages/web/index.html` | utility | — | No existing HTML entry |
| `packages/web/tsconfig.json` | config | — | No existing web TypeScript config |
| `packages/backend/src/services/dashboard.service.ts` | service | CRUD (aggregation) | Aggregation-only service with no CRUD mutations — unique in the project |

For all frontend files, use the standard React + Vite + Recharts patterns documented in RESEARCH.md Examples 3, 4, and 5 as primary reference.

## Metadata

**Analog search scope:** `packages/backend/src/` (db/schema, services, controllers, routes, config, types, middleware, tests)
**Files scanned:** 18 (schema: 5, services: 1, controllers: 2, routes: 3, config: 2, types: 1, middleware: 3, tests: 2, db: 1)
**Pattern extraction date:** 2026-07-18
