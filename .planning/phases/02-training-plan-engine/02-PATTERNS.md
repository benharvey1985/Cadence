# Phase 2: Training Plan Engine - Pattern Map

**Mapped:** 2026-07-17
**Files analyzed:** 18 (10 new, 4 modify, 3 test new)
**Analogs found:** 15 / 18

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `packages/backend/src/db/schema/plan-templates.ts` | model | CRUD | `packages/backend/src/db/schema/users.ts` | exact |
| `packages/backend/src/db/schema/plans.ts` | model | CRUD | `packages/backend/src/db/schema/refresh-tokens.ts` | exact |
| `packages/backend/src/db/schema/plan-weeks.ts` | model | CRUD | `packages/backend/src/db/schema/refresh-tokens.ts` | exact |
| `packages/backend/src/db/schema/plan-workouts.ts` | model | CRUD | `packages/backend/src/db/schema/refresh-tokens.ts` | exact |
| `packages/backend/src/db/schema/index.ts` | model | — | existing `packages/backend/src/db/schema/index.ts` | modify |
| `packages/backend/src/db/seed.ts` | seed | batch | no direct analog (use RESEARCH.md) | — |
| `packages/backend/src/config/schemas.ts` | config | — | existing `packages/backend/src/config/schemas.ts` | modify |
| `packages/backend/src/controllers/template.controller.ts` | controller | request-response | `packages/backend/src/controllers/auth.controller.ts` | exact |
| `packages/backend/src/controllers/plan.controller.ts` | controller | request-response | `packages/backend/src/controllers/auth.controller.ts` | exact |
| `packages/backend/src/services/template.service.ts` | service | CRUD | `packages/backend/src/services/auth.service.ts` | role-match |
| `packages/backend/src/services/plan.service.ts` | service | CRUD | `packages/backend/src/services/auth.service.ts` | role-match |
| `packages/backend/src/routes/template.routes.ts` | route | request-response | `packages/backend/src/routes/auth.routes.ts` | exact |
| `packages/backend/src/routes/plan.routes.ts` | route | request-response | `packages/backend/src/routes/auth.routes.ts` | exact |
| `packages/backend/src/routes/index.ts` | route | — | existing `packages/backend/src/routes/index.ts` | modify |
| `packages/backend/package.json` | config | — | existing `packages/backend/package.json` | modify |
| `packages/backend/src/tests/template.test.ts` | test | request-response | `packages/backend/src/tests/auth.test.ts` | exact |
| `packages/backend/src/tests/plan.test.ts` | test | request-response | `packages/backend/src/tests/auth.test.ts` | exact |
| `packages/backend/src/tests/generation.test.ts` | test | transform | no direct analog (use RESEARCH.md) | — |

---

## Pattern Assignments

### `packages/backend/src/db/schema/plan-templates.ts` (model, CRUD)

**Analog:** `packages/backend/src/db/schema/users.ts` (lines 1-10)

**Imports pattern** (users.ts lines 1-3):
```typescript
import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
```

**Core table pattern** (users.ts lines 3-10) — use exact same structure, add `jsonb`, `decimal`, `integer`:
```typescript
export const planTemplates = pgTable('plan_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  distanceKm: decimal('distance_km', { precision: 6, scale: 2 }).notNull(),
  defaultDurationWeeks: integer('default_duration_weeks').notNull(),
  defaultDaysPerWeek: integer('default_days_per_week').notNull(),
  config: jsonb('config').$type<TemplateConfig>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
```

**Additional imports needed** (not in users.ts — add `decimal`, `integer`, `jsonb`):
```typescript
import { pgTable, uuid, text, timestamp, decimal, integer, jsonb } from 'drizzle-orm/pg-core';
```

**TypeScript type for JSONB config** (new pattern — define alongside schema):
```typescript
export type TemplateConfig = {
  phases: {
    base: { percentage: number; weeklyMileageIncrease: number };
    build: { percentage: number; weeklyMileageIncrease: number };
    peak: { percentage: number; weeklyMileageIncrease: number };
    taper: { percentage: number; weeklyMileageDecrease: number };
  };
  intensityZones: {
    easy: { paceBufferPerKm: string };
    tempo: { paceOffsetPerKm: string };
    interval: { paceOffsetPerKm: string; repetitions?: number[] };
    longRun: { paceBufferPerKm: string };
  };
  defaultDurationWeeks: number;
  defaultDaysPerWeek: number;
};
```

---

### `packages/backend/src/db/schema/plans.ts` (model, CRUD)

**Analog:** `packages/backend/src/db/schema/refresh-tokens.ts` (lines 1-13)

**FK reference pattern** (refresh-tokens.ts lines 6-8):
```typescript
import { users } from './users';
// ...
userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
```

**Imports pattern** — same as refresh-tokens with additional types:
```typescript
import { pgTable, uuid, text, timestamp, integer, decimal, date } from 'drizzle-orm/pg-core';
import { users } from './users';
import { planTemplates } from './plan-templates';
```

**Core table pattern** — follows refresh-tokens FK + timestamp structure:
```typescript
export const plans = pgTable('plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  templateId: uuid('template_id')
    .notNull()
    .references(() => planTemplates.id, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  raceDate: date('race_date').notNull(),
  daysPerWeek: integer('days_per_week').notNull(),
  durationWeeks: integer('duration_weeks').notNull(),
  experienceLevel: text('experience_level'),
  preferredLongRunDay: integer('preferred_long_run_day'),
  targetRacePace: text('target_race_pace'),
  status: text('status').default('active').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
```

---

### `packages/backend/src/db/schema/plan-weeks.ts` (model, CRUD)

**Analog:** `packages/backend/src/db/schema/refresh-tokens.ts` (lines 1-13)

**FK + unique constraint pattern** — follows same FK pattern, unique constraint is new:
```typescript
import { pgTable, uuid, text, timestamp, integer, decimal, boolean, jsonb, unique } from 'drizzle-orm/pg-core';
import { plans } from './plans';
```

**Core table pattern:**
```typescript
export const planWeeks = pgTable('plan_weeks', {
  id: uuid('id').defaultRandom().primaryKey(),
  planId: uuid('plan_id')
    .notNull()
    .references(() => plans.id, { onDelete: 'cascade' }),
  weekNumber: integer('week_number').notNull(),
  phase: text('phase').notNull(),
  totalMileage: decimal('total_mileage', { precision: 6, scale: 2 }),
  isRecoveryWeek: boolean('is_recovery_week').default(false).notNull(),
  isAdjusted: boolean('is_adjusted').default(false).notNull(),
  adjustmentMetadata: jsonb('adjustment_metadata'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  uniquePlanWeek: unique().on(table.planId, table.weekNumber),
}));
```

---

### `packages/backend/src/db/schema/plan-workouts.ts` (model, CRUD)

**Analog:** `packages/backend/src/db/schema/refresh-tokens.ts` (lines 1-13)

**FK + unique constraint + nullable columns:**
```typescript
import { pgTable, uuid, text, timestamp, integer, decimal, boolean, unique } from 'drizzle-orm/pg-core';
import { planWeeks } from './plan-weeks';
```

**Core table pattern:**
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

---

### `packages/backend/src/db/schema/index.ts` (model — MODIFY)

**Analog:** existing `packages/backend/src/db/schema/index.ts` (lines 1-2)

**Pattern — add export lines (line 3-6):**
```typescript
export * from './users';
export * from './refresh-tokens';
export * from './plan-templates';
export * from './plans';
export * from './plan-weeks';
export * from './plan-workouts';
```

---

### `packages/backend/src/db/seed.ts` (seed, batch)

**No direct analog in codebase.** Use RESEARCH.md lines 408-459 as the starting pattern.

**Core pattern** (RESEARCH.md lines 410-458):
```typescript
import 'dotenv/config';
import { db } from '../db';
import { planTemplates } from '../db/schema/plan-templates';

const fiveKConfig = {
  phases: {
    base: { percentage: 0.40, weeklyMileageIncrease: 0.10 },
    build: { percentage: 0.35, weeklyMileageIncrease: 0.08 },
    peak: { percentage: 0.15, weeklyMileageIncrease: 0.05 },
    taper: { percentage: 0.10, weeklyMileageDecrease: 0.20 },
  },
  intensityZones: {
    easy: { paceBufferPerKm: '+75s' },
    tempo: { paceOffsetPerKm: '-15s' },
    interval: { paceOffsetPerKm: '-30s', repetitions: [400, 800] },
    longRun: { paceBufferPerKm: '+60s' },
  },
  defaultDurationWeeks: 8,
  defaultDaysPerWeek: 3,
};

export async function seed() {
  const existing = await db.select({ id: planTemplates.id }).from(planTemplates).limit(1);
  if (existing.length > 0) {
    console.log('Templates already seeded — skipping');
    return;
  }

  await db.insert(planTemplates).values([
    {
      name: '5K Beginner',
      description: 'Build from couch to 5K in 8 weeks',
      distanceKm: '5.00',
      defaultDurationWeeks: 8,
      defaultDaysPerWeek: 3,
      config: fiveKConfig,
    },
    // ... 10K, Half Marathon, Marathon, Custom templates
  ]);

  console.log('Seed complete — templates inserted');
}

seed().catch((err: Error) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
```

---

### `packages/backend/src/config/schemas.ts` (config — MODIFY)

**Analog:** existing `packages/backend/src/config/schemas.ts` (lines 1-25)

**Pattern for adding plan/Template schemas** (append to end of file, lines 27+):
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

**Existing pattern to follow** (schemas.ts lines 1-7):
```typescript
import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().optional(),
});
```

---

### `packages/backend/src/controllers/template.controller.ts` (controller, request-response)

**Analog:** `packages/backend/src/controllers/auth.controller.ts` (lines 1-26)

**Imports pattern** (auth.controller.ts lines 1-2):
```typescript
import type { Request, Response } from 'express';
import { TemplateService } from '../services/template.service';
```

**Core pattern — static class with response envelope** (auth.controller.ts lines 4-26):
```typescript
export class TemplateController {
  static async list(req: Request, res: Response) {
    const templates = await TemplateService.listAll();
    res.json({ data: templates, error: null });
  }

  static async getById(req: Request, res: Response) {
    const template = await TemplateService.getById(req.params.id);
    res.json({ data: template, error: null });
  }
}
```

**Error handling pattern** — errors propagate to the centralized `errorHandler` in `app.ts` (error.middleware.ts lines 15-42). Controllers do NOT catch errors — they let them bubble up to Express error middleware.

---

### `packages/backend/src/controllers/plan.controller.ts` (controller, request-response)

**Analog:** `packages/backend/src/controllers/auth.controller.ts` (lines 1-26)

**Imports pattern** (auth.controller.ts lines 1-2):
```typescript
import type { Request, Response } from 'express';
import { PlanService } from '../services/plan.service';
```

**Core pattern** (follows auth.controller.ts pattern — auth lines 4-26 WITH req.user):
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
    const plan = await PlanService.getWithSchedule(req.params.id, req.user!.id);
    res.json({ data: plan, error: null });
  }

  static async progress(req: Request, res: Response) {
    const stats = await PlanService.getProgressStats(req.params.id, req.user!.id);
    res.json({ data: stats, error: null });
  }

  static async update(req: Request, res: Response) {
    const plan = await PlanService.update(req.params.id, req.user!.id, req.body);
    res.json({ data: plan, error: null });
  }

  static async remove(req: Request, res: Response) {
    await PlanService.delete(req.params.id, req.user!.id);
    res.json({ data: { message: 'Plan deleted' }, error: null });
  }
}
```

**Response status code pattern** (auth.controller.ts):
- `res.status(201).json(...)` for creation (line 7)
- `res.json(...)` (default 200) for success (line 12)
- `res.json({ data: { message: '...' }, error: null })` for deletion (line 24)

---

### `packages/backend/src/services/template.service.ts` (service, CRUD)

**Analog:** `packages/backend/src/services/auth.service.ts` (lines 1-139)

**Imports pattern** (auth.service.ts lines 1-8):
```typescript
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { planTemplates } from '../db/schema/plan-templates';
import { AppError } from '../middleware/error.middleware';
```

**Core CRUD pattern** (auth.service.ts static methods + db access pattern — lines 29-45):
```typescript
export class TemplateService {
  static async listAll() {
    return db.select({
      id: planTemplates.id,
      name: planTemplates.name,
      description: planTemplates.description,
      distanceKm: planTemplates.distanceKm,
      defaultDurationWeeks: planTemplates.defaultDurationWeeks,
      defaultDaysPerWeek: planTemplates.defaultDaysPerWeek,
    }).from(planTemplates);
  }

  static async getById(id: string) {
    const [template] = await db.select()
      .from(planTemplates)
      .where(eq(planTemplates.id, id))
      .limit(1);

    if (!template) {
      throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Template not found');
    }

    return template;
  }
}
```

**Error throwing pattern** (auth.service.ts lines 33, 50-51, 66):
```typescript
throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Template not found');
```

---

### `packages/backend/src/services/plan.service.ts` (service, CRUD)

**Analog:** `packages/backend/src/services/auth.service.ts` (lines 1-139)

**Imports pattern** — includes Drizzle relations query API:
```typescript
import { eq, and, sql, count } from 'drizzle-orm';
import { db } from '../db';
import { plans } from '../db/schema/plans';
import { planTemplates } from '../db/schema/plan-templates';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { AppError } from '../middleware/error.middleware';
```

**Core CRUD pattern** (follows auth.service.ts static method pattern):
```typescript
export class PlanService {
  static async create(userId: string, input: CreatePlanInput) {
    return db.transaction(async (tx) => {
      // 1. Insert plan
      const [plan] = await tx.insert(plans).values({
        userId,
        templateId: input.templateId,
        name: input.name ?? 'My Plan',
        raceDate: input.raceDate,
        daysPerWeek: input.daysPerWeek,
        durationWeeks: input.durationWeeks,
        experienceLevel: input.experienceLevel ?? null,
        preferredLongRunDay: input.preferredLongRunDay ?? null,
        targetRacePace: input.targetRacePace ?? null,
      }).returning();

      // 2. Generate schedule (call private method within transaction)
      await this.generateSchedule(tx, plan.id);

      // 3. Return full plan with schedule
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
    const plan = await db.query.plans.findFirst({
      where: and(eq(plans.id, planId), eq(plans.userId, userId)),
      with: {
        template: true,
        weeks: {
          orderBy: (weeks, { asc }) => [asc(weeks.weekNumber)],
          with: {
            workouts: {
              orderBy: (workouts, { asc }) => [asc(workouts.dayIndex)],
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

  static async delete(planId: string, userId: string) {
    const [plan] = await db.delete(plans)
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .returning();

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }
  }

  static async getProgressStats(planId: string, userId: string) {
    // ... progress stats computation (RESEARCH.md lines 801-856)
  }

  private static async generateSchedule(tx: any, planId: string) {
    // Generation logic — see RESEARCH.md lines 248-291 for full pattern
  }
}
```

**Transaction pattern** (RESEARCH.md lines 717-739 — use `db.transaction(async (tx) => { ... })`):
```typescript
return db.transaction(async (tx) => {
  const insertedWeeks = await tx.insert(planWeeks)
    .values(weeks.map((w) => ({ planId, ...w })))
    .returning();

  const weekIdMap = new Map(insertedWeeks.map((w) => [w.weekNumber, w.id]));

  const workoutRows = workouts.map((w) => ({
    planWeekId: weekIdMap.get(w.weekNumber)!,
    dayIndex: w.dayIndex,
    workoutType: w.workoutType,
    description: w.description,
    distanceKm: w.distanceKm,
    durationMinutes: w.durationMinutes,
    paceTarget: w.paceTarget,
  }));

  await tx.insert(planWorkouts).values(workoutRows);
});
```

**Drizzle Relations pattern for plan schema** (RESEARCH.md lines 750-797 — needed in plan.service.ts or separate relations file):
```typescript
// Can be placed in plan.service.ts or in a separate db/schema/relations.ts file
import { relations } from 'drizzle-orm';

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

---

### `packages/backend/src/routes/template.routes.ts` (route, request-response)

**Analog:** `packages/backend/src/routes/auth.routes.ts` (lines 1-13)

**Imports pattern** (auth.routes.ts lines 1-4) — NO auth on template routes:
```typescript
import { Router } from 'express';
import { TemplateController } from '../controllers/template.controller';
```

**Core route pattern** (auth.routes.ts lines 6-13):
```typescript
const router = Router();

router.get('/', TemplateController.list);
router.get('/:id', TemplateController.getById);

export default router;
```

---

### `packages/backend/src/routes/plan.routes.ts` (route, request-response)

**Analog:** `packages/backend/src/routes/auth.routes.ts` (lines 1-13)

**Imports pattern** — WITH auth and validate middleware:
```typescript
import { Router } from 'express';
import { PlanController } from '../controllers/plan.controller';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { createPlanSchema, updatePlanSchema } from '../config/schemas';
```

**Core route pattern** — authenticate all routes (pattern from auth.routes.ts):
```typescript
const router = Router();

router.use(authenticate); // All plan routes require auth
router.post('/', validate(createPlanSchema), PlanController.create);
router.get('/', PlanController.list);
router.get('/:id', PlanController.getById);
router.get('/:id/progress', PlanController.progress);
router.put('/:id', validate(updatePlanSchema), PlanController.update);
router.delete('/:id', PlanController.remove);

export default router;
```

---

### `packages/backend/src/routes/index.ts` (route — MODIFY)

**Analog:** existing `packages/backend/src/routes/index.ts` (lines 1-10)

**Pattern — add route registrations** (lines 2-3 insert, lines 9-10 append):
```typescript
import { Router } from 'express';
import healthRouter from './health.routes';
import authRouter from './auth.routes';
import templateRouter from './template.routes';
import planRouter from './plan.routes';

const router = Router();

router.use('/health', healthRouter);
router.use('/auth', authRouter);
router.use('/templates', templateRouter);
router.use('/plans', planRouter);

export default router;
```

---

### `packages/backend/package.json` (config — MODIFY)

**Analog:** existing `packages/backend/package.json` (lines 1-41)

**Pattern — add db:seed script** (line 16):
```json
"db:seed": "tsx src/db/seed.ts"
```

Place after `db:studio` on line 15:
```json
"db:studio": "drizzle-kit studio",
"db:seed": "tsx src/db/seed.ts"
```

---

### `packages/backend/src/tests/template.test.ts` (test, request-response)

**Analog:** `packages/backend/src/tests/auth.test.ts` (lines 1-363)

**Imports and mocking pattern** (auth.test.ts lines 1-39):
```typescript
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

// Mock TemplateService
const { mockListAll, mockGetById } = vi.hoisted(() => ({
  mockListAll: vi.fn<(data: any) => any>(),
  mockGetById: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/template.service', () => ({
  TemplateService: {
    listAll: mockListAll,
    getById: mockGetById,
  },
}));
```

**Test server setup pattern** (auth.test.ts lines 44-70):
```typescript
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
```

**Test pattern — success case** (auth.test.ts lines 84-103):
```typescript
it('returns 200 with template list', async () => {
  const mockTemplates = [
    { id: 'uuid-1', name: '5K Beginner' },
    { id: 'uuid-2', name: 'Marathon' },
  ];
  mockListAll.mockResolvedValueOnce(mockTemplates);

  const res = await api('/api/templates');

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ data: mockTemplates, error: null });
});
```

**Test pattern — error case** (auth.test.ts lines 106-122):
```typescript
it('returns 404 when template not found', async () => {
  const { AppError } = await import('../middleware/error.middleware');
  mockGetById.mockRejectedValueOnce(
    new AppError(404, 'TEMPLATE_NOT_FOUND', 'Template not found'),
  );

  const res = await api('/api/templates/nonexistent-id');

  expect(res.status).toBe(404);
  expect(res.body).toEqual({
    data: null,
    error: { code: 'TEMPLATE_NOT_FOUND', message: 'Template not found' },
  });
});
```

**Test pattern — 400 validation error** (auth.test.ts lines 125-136):
```typescript
it('returns 400 for invalid plan data', async () => {
  const res = await api('/api/plans', {
    method: 'POST',
    body: JSON.stringify({ invalid: 'data' }),
    headers: { Authorization: 'Bearer test-token' },
  });

  expect(res.status).toBe(400);
  expect(res.body).toMatchObject({
    data: null,
    error: { code: 'VALIDATION_ERROR' },
  });
});
```

---

### `packages/backend/src/tests/plan.test.ts` (test, request-response)

**Analog:** `packages/backend/src/tests/auth.test.ts` (lines 1-363)

**Same patterns as template.test.ts above**, but:
- Mock `PlanService` instead of `TemplateService`
- Mock `authenticate` middleware by setting `mockVerifyAccessToken` to return a valid user
- Test auth-gated endpoints with Bearer token header

**Auth middleware mocking** (auth.test.ts lines 30-39):
```typescript
const { mockVerifyAccessToken } = vi.hoisted(() => ({
  mockVerifyAccessToken: vi.fn<(token: string) => any>(),
}));

vi.mock('../lib/jwt', () => ({
  verifyAccessToken: mockVerifyAccessToken,
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
}));
```

**BeforeEach for auth-gated tests** (auth.test.ts lines 78-80):
```typescript
beforeEach(() => {
  vi.clearAllMocks();
  mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
});
```

---

### `packages/backend/src/tests/generation.test.ts` (test, transform)

**No direct analog in codebase.** This is a pure unit test for schedule generation logic (no HTTP server needed).

**Use pattern** (from test setup pattern in auth.test.ts and setup.test.ts):
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
// No HTTP server needed — tests import generation logic directly

describe('Schedule Generation', () => {
  // Phase computation tests
  it('splits total weeks into correct phase boundaries (40/35/15/10)', () => {
    const totalWeeks = 12;
    const config = {
      phases: {
        base: { percentage: 0.40 },
        build: { percentage: 0.35 },
        peak: { percentage: 0.15 },
        taper: { percentage: 0.10 },
      },
    };
    const phases = computePhases(totalWeeks, config.phases);
    expect(phases).toEqual([
      { name: 'base', weekStart: 1, weekEnd: 5 },
      { name: 'build', weekStart: 6, weekEnd: 9 },
      { name: 'peak', weekStart: 10, weekEnd: 10 },
      { name: 'taper', weekStart: 11, weekEnd: 12 },
    ]);
  });

  it('handles recovery week every 4th week', () => {
    // ...
  });

  it('distributes workouts correctly for 4-day/week plan', () => {
    // ...
  });

  it('rotates long run day across weeks', () => {
    // ...
  });
});
```

---

## Shared Patterns

### Authentication
**Source:** `packages/backend/src/middleware/auth.middleware.ts` (lines 1-23)
**Apply to:** All plan endpoints (`plan.routes.ts`)

```typescript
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

**Usage in routes:** `router.use(authenticate);` at the top of `plan.routes.ts`.

### Validation
**Source:** `packages/backend/src/middleware/validate.middleware.ts` (lines 1-19)
**Apply to:** `POST /api/plans`, `PUT /api/plans/:id`

```typescript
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

**Usage in routes:** `router.post('/', validate(createPlanSchema), PlanController.create);`

### Error Handling
**Source:** `packages/backend/src/middleware/error.middleware.ts` (lines 1-42)
**Apply to:** All controllers and services (passive — errors propagate up)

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
```

**Service throwing pattern:**
```typescript
throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
throw new AppError(409, 'PLAN_CONFLICT', 'Cannot modify completed plan');
```

### Response Envelope
**Source:** `packages/backend/src/controllers/auth.controller.ts` (lines 1-26)
**Apply to:** All controllers

```typescript
// Success
res.status(201).json({ data: result, error: null });
res.json({ data: result, error: null });

// Deletion
res.json({ data: { message: 'Plan deleted' }, error: null });
```

### Drizzle Relations Query Pattern (Plan Detail)
**Source:** `packages/backend/src/services/auth.service.ts` (direct select pattern) + RESEARCH.md (750-797)
**Apply to:** `plan.service.ts` `getWithSchedule()` method

```typescript
const plan = await db.query.plans.findFirst({
  where: and(eq(plans.id, planId), eq(plans.userId, userId)),
  with: {
    template: true,
    weeks: {
      orderBy: (weeks, { asc }) => [asc(weeks.weekNumber)],
      with: {
        workouts: {
          orderBy: (workouts, { asc }) => [asc(workouts.dayIndex)],
        },
      },
    },
  },
});
```

### Drizzle Batch Insert Pattern (Schedule Generation)
**Source:** RESEARCH.md lines 717-739
**Apply to:** `plan.service.ts` `generateSchedule()` method

```typescript
await tx.insert(planWeeks).values(weeks).returning();
await tx.insert(planWorkouts).values(workouts);
```

### UUID PK and Timestamps
**Source:** All existing schema files (users.ts, refresh-tokens.ts)
**Apply to:** All four new schema files

```typescript
id: uuid('id').defaultRandom().primaryKey(),
createdAt: timestamp('created_at').defaultNow().notNull(),
updatedAt: timestamp('updated_at').defaultNow().notNull(),
```

### Express Auth User Type
**Source:** `packages/backend/src/types/express.d.ts` (lines 1-8)
**Reuse** — no change needed. Controllers access via `req.user!.id`.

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

---

## No Analog Found

Files with no close match in the codebase (planner should use RESEARCH.md patterns instead):

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `packages/backend/src/db/seed.ts` | seed | batch | No existing seed script in codebase. Pattern entirely from RESEARCH.md (lines 408-459) |
| `packages/backend/src/db/schema/relations.ts` | model | — | No existing relations file. Pattern from RESEARCH.md (lines 750-797) — can be inlined into `plan.service.ts` or standalone |
| `packages/backend/src/tests/generation.test.ts` | test | transform | Unit test for pure business logic (schedule generation algorithm). Pattern from RESEARCH.md lines 558-605 + auth.test.ts test infrastructure |

---

## Metadata

**Analog search scope:** `packages/backend/src/**/*`
**Files scanned:** 20 (all existing source files)
**Pattern extraction date:** 2026-07-17
