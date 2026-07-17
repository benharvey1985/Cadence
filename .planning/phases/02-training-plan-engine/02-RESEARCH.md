# Phase 2: Training Plan Engine - Research

**Researched:** 2026-07-17
**Domain:** Training plan periodization, Drizzle ORM schema design, Express 5 REST patterns, schedule generation algorithms
**Confidence:** HIGH

## Summary

Phase 2 delivers the complete training plan backend: pre-built templates (5K, 10K, Half Marathon, Marathon, Custom), user plan creation with customization, rule-based periodized schedule generation, and plan viewing with progress tracking. The system stores templates as seed data in PostgreSQL, generates all weeks upfront when a plan is finalized (D-18), and models progression rules as JSON configuration per template rather than hardcoded functions (D-17).

The schema requires four new tables: `plan_templates` (seed data with JSON config), `plans` (user-specific plan instances), `plan_weeks` (generated weeks with adjustment tracking), and `plan_workouts` (daily workout slots). The schedule generation engine follows standard running periodization: Base (~40% of duration) builds aerobic capacity, Build (~35%) adds intensity, Peak (~15%) sharpens race-specific work, and Taper (~10%) reduces volume for freshness.

**Primary recommendation:** Use a config-driven generation engine where each template defines phase percentages, weekly progression multipliers, and workout type pace zones as JSONB. The generation service consumes the template config and user parameters to produce all weeks/ workouts in a single deterministic pass. Build the schema for future adjustment support (Phase 3+) by including `is_adjusted` and `adjustment_metadata` columns on `plan_weeks`, but don't implement the adjustment logic yet.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| PLAN-01 | User can browse pre-built training plan templates (5K, 10K, Half Marathon, Marathon, Custom) | GET /api/templates endpoint; plan_templates table seeded with Drizzle seed script; response envelope with template metadata |
| PLAN-02 | User can create a plan with customization (race date, training days per week, duration) | POST /api/plans endpoint with Zod validation; plans table stores parameters; authenticate() middleware required |
| PLAN-03 | System generates a rule-based training schedule with proper periodization (base, build, peak, taper) | PlanService.generateSchedule() reads template JSON config, applies phase splits, produces plan_weeks + plan_workouts in one pass; all weeks created at plan finalization |
| PLAN-04 | User can view their active plan's schedule and weekly breakdown | GET /api/plans/:id returns nested plan_weeks + plan_workouts; optional week_number filter for single-week view |
| PLAN-05 | User can track overall progress against their plan | GET /api/plans/:id/progress returns completed workouts vs planned; leverages plan_workouts data structure (Phase 3 fills in actual completion data) |

</phase_requirements>

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Template browsing | API / Backend | — | Templates are seed data served via REST; no client-side logic needed |
| Plan customization (race date, days/week, duration) | API / Backend | — | User submits parameters via REST; validation + persistence in backend |
| Schedule generation (periodization) | API / Backend | — | Pure backend concern: reads template config + user params, produces weeks/workouts |
| Plan viewing (weekly schedule, progress) | API / Backend | — | REST endpoints return plan data + computed progress metrics |
| Template data storage | Database / Storage | — | Templates stored as seed data in PostgreSQL per D-12 |
| User plan storage | Database / Storage | — | Plans, weeks, workouts stored in PostgreSQL; generated upfront per D-18 |
| Future plan adjustment metadata | Database / Storage | — | Schema columns exist (is_adjusted, adjustment_metadata) but logic deferred to Phase 3 |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Drizzle ORM | ^0.45.2 | Database schema, queries, migrations | Already established in Phase 1; supports jsonb, pgEnum, uuid PKs |
| Express 5 | ^5.2.1 | HTTP routing and middleware | Phase 1 foundation; authenticate() + validate() middleware reusable |
| Zod | ^4.4.3 | Request validation + TypeScript type inference | Phase 1 pattern in config/schemas.ts |
| pino | ^10.3.1 | Structured logging | Phase 1 across services |

### Drizzle Kit (dev dependency)
| Command | Purpose |
|---------|---------|
| `drizzle-kit generate` | Generate SQL migrations from schema changes |
| `drizzle-kit migrate` | Apply pending migrations to database |
| `drizzle-kit push` | Push schema directly (dev only) |
| `tsx src/db/seed.ts` | Run seed script for template data |

**No additional npm packages required.** Seed scripts use `tsx` (already a dev dependency) and direct Drizzle `db.insert()` calls — no seed library needed.

**Installation confirmed** — `npm view drizzle-orm version` → 0.45.2, `npm view drizzle-kit version` → 0.31.10, `npm view zod version` → 4.4.3. All already in package.json.

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| JSONB config per template | Hardcoded constants (TypeScript objects) | Hardcoded requires code changes + redeployment for new templates; JSONB enables DB-driven template additions (D-17) |
| On-demand week generation | Generate all upfront | On-demand simpler to implement but breaks the "plan is a fixed schedule" mental model; upfront generation supports offline sync in Phase 5 |
| Single table for all plan data | Separate weeks + workouts tables | Single table makes per-week queries (PLAN-04) complex; separate tables map naturally to the domain |

## Package Legitimacy Audit

> All packages are already installed in Phase 1. No new external packages are introduced in this phase.

| Package | Registry | Age | Downloads | Source Repo | slopcheck | Disposition |
|---------|----------|-----|-----------|-------------|-----------|-------------|
| drizzle-orm | npm | 4+ yrs | 10.5M/wk | github.com/drizzle-team/drizzle-orm | [OK] | Already installed |
| drizzle-kit | npm | 4+ yrs | 1.2M/wk | github.com/drizzle-team/drizzle-orm | [OK] | Already installed (dev) |
| express | npm | 14+ yrs | 30M/wk | github.com/expressjs/express | [OK] | Already installed |
| zod | npm | 5+ yrs | 25M/wk | github.com/colinhacks/zod | [OK] | Already installed |
| pino | npm | 8+ yrs | 5M/wk | github.com/pinojs/pino | [OK] | Already installed |

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### System Architecture Diagram

```
┌──────────────────────────────────────────────────────────────────┐
│                        EXPRESS 5 SERVER                          │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │                    ROUTES LAYER                           │   │
│  │  GET /api/templates       → templateRouter               │   │
│  │  GET /api/templates/:id   → templateRouter               │   │
│  │  POST /api/plans          → planRouter  [authenticate]   │   │
│  │  GET /api/plans           → planRouter  [authenticate]   │   │
│  │  GET /api/plans/:id       → planRouter  [authenticate]   │   │
│  │  PUT /api/plans/:id       → planRouter  [authenticate]   │   │
│  │  DELETE /api/plans/:id    → planRouter  [authenticate]   │   │
│  │  GET /api/plans/:id/progress → planRouter [authenticate] │   │
│  └──────────────────────┬───────────────────────────────────┘   │
│                         │                                        │
│                         ▼                                        │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │                 CONTROLLERS LAYER                         │   │
│  │  TemplateController (static methods)                     │   │
│  │  PlanController (static methods)                         │   │
│  │  - Delegates to services, formats response envelope      │   │
│  └──────────────────────┬───────────────────────────────────┘   │
│                         │                                        │
│                         ▼                                        │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │                  SERVICES LAYER                           │   │
│  │  TemplateService — read-only queries to plan_templates   │   │
│  │  PlanService — CRUD + generateSchedule()                 │   │
│  │    │                                                     │   │
│  │    ├─ generateSchedule()                                 │   │
│  │    │  ├─ 1. Load template config (jsonb)                 │   │
│  │    │  ├─ 2. Compute phase assignment per week            │   │
│  │    │  ├─ 3. Apply progression rules per phase            │   │
│  │    │  ├─ 4. Distribute workouts across week              │   │
│  │    │  └─ 5. Batch insert all plan_weeks + plan_workouts  │   │
│  │    └─ progressStats() — aggregate completion data        │   │
│  └──────────────────────┬───────────────────────────────────┘   │
│                         │                                        │
│                         ▼                                        │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │                  DATABASE LAYER                           │   │
│  │  plan_templates  ◄── plans  ◄── plan_weeks  ◄── plan_workouts│
│  │  (seed data)    FK:template_id  FK:plan_id  FK:plan_week_id  │
│  └──────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────┘

Flow for PLAN-02 → PLAN-03 (Create Plan + Generate Schedule):
  POST /api/plans { template_id, race_date, days_per_week, duration_weeks, ... }
  → validate() Zod schema
  → authenticate() middleware (all plan CRUD requires auth)
  → PlanController.create()
  → PlanService.createPlan()
     → INSERT plan row
     → PlanService.generateSchedule()
        → Read template JSON config
        → Compute phase boundaries (Base/Build/Peak/Taper)
        → Generate plan_weeks rows
        → Generate plan_workouts for each day of each week
     → Return full plan with nested schedule
```

### Recommended Project Structure

```
packages/backend/src/
├── config/
│   ├── env.ts                          # (existing) env validation
│   └── schemas.ts                      # ← ADD plan/template Zod schemas here
├── controllers/
│   ├── auth.controller.ts              # (existing)
│   ├── template.controller.ts          # NEW — template browsing
│   └── plan.controller.ts              # NEW — plan CRUD + generation
├── services/
│   ├── auth.service.ts                 # (existing)
│   ├── template.service.ts             # NEW — template queries
│   └── plan.service.ts                 # NEW — plan CRUD + schedule generation
├── routes/
│   ├── index.ts                        # (existing) ← register template + plan routers
│   ├── auth.routes.ts                  # (existing)
│   ├── template.routes.ts              # NEW — GET templates
│   └── plan.routes.ts                  # NEW — POST/GET/PUT/DELETE plans
├── middleware/
│   ├── auth.middleware.ts              # (existing) authenticate()
│   ├── validate.middleware.ts          # (existing) validate()
│   └── error.middleware.ts             # (existing) AppError class
├── db/
│   ├── index.ts                        # (existing) drizzle client
│   ├── schema/
│   │   ├── index.ts                    # ← ADD new schema exports
│   │   ├── users.ts                    # (existing)
│   │   ├── refresh-tokens.ts           # (existing)
│   │   ├── plan-templates.ts           # NEW
│   │   ├── plans.ts                    # NEW
│   │   ├── plan-weeks.ts              # NEW
│   │   └── plan-workouts.ts           # NEW
│   └── seed.ts                        # NEW — Drizzle seed script for templates
├── lib/
│   ├── logger.ts                       # (existing)
│   └── jwt.ts                          # (existing)
├── types/
│   └── express.d.ts                    # (existing)
├── tests/
│   ├── setup.ts                        # (existing)
│   ├── template.test.ts                # NEW
│   ├── plan.test.ts                    # NEW
│   └── generation.test.ts              # NEW — unit test schedule generation logic
└── app.ts                              # (existing)
```

### Pattern 1: Template Config as JSONB
**What:** Each template stores its periodization rules, progression rates, and pace zones as a JSONB column in PostgreSQL. The generation engine reads this config at plan creation time.

**When to use:** Every template record. Seed templates with pre-defined config. Custom template has its config programmatically generated from user parameters.

**Example schema pattern:**
```typescript
// Source: Drizzle ORM docs — orm.drizzle.team/docs/column-types (jsonb)

import { pgTable, uuid, text, integer, decimal, jsonb } from 'drizzle-orm/pg-core';

// TypeScript type for the JSONB config
export type TemplateConfig = {
  phases: {
    base: { percentage: number; weeklyMileageIncrease: number };
    build: { percentage: number; weeklyMileageIncrease: number };
    peak: { percentage: number; weeklyMileageIncrease: number };
    taper: { percentage: number; weeklyMileageDecrease: number };
  };
  intensityZones: {
    easy: { paceBufferPerKm: string }; // e.g., "+60s" relative to goal pace
    tempo: { paceOffsetPerKm: string };
    interval: { paceOffsetPerKm: string; repetitions: number[] };
    longRun: { paceBufferPerKm: string };
  };
  defaultDurationWeeks: number;
  defaultDaysPerWeek: number;
  // ... other config keys
};

export const planTemplates = pgTable('plan_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  distanceKm: decimal('distance_km', { precision: 6, scale: 2 }).notNull(),
  defaultDurationWeeks: integer('default_duration_weeks').notNull(),
  config: jsonb('config').$type<TemplateConfig>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
```

### Pattern 2: Upfront Schedule Generation
**What:** Generate all plan_weeks and plan_workouts in a single database transaction when the plan is finalized (D-18). The generation service reads template config, computes phase boundaries, applies progression rules, distributes workouts across days, and batch-inserts everything.

**When to use:** Always — this is the D-18 locked decision. Every plan creates all rows upfront.

**Example flow:**
```typescript
// Source: Drizzle ORM insert returning — orm.drizzle.team/docs/insert

// In PlanService.generateSchedule():
async function generateSchedule(planId: string) {
  const plan = await db.select().from(plans).where(eq(plans.id, planId)).limit(1);
  const template = await db.select().from(planTemplates).where(eq(planTemplates.id, plan.templateId)).limit(1);
  const config = template.config as TemplateConfig;

  // 1. Compute phase boundaries
  const totalWeeks = plan.durationWeeks;
  const phases = computePhases(totalWeeks, config.phases);
  // → returns [{ weekStart: 1, weekEnd: 8, phase: 'base' }, ...]

  // 2. Generate weeks
  const weekInserts = [];
  for (const phase of phases) {
    for (let w = phase.weekStart; w <= phase.weekEnd; w++) {
      const mileage = computeMileage(w, phase, config, plan);
      weekInserts.push({
        planId,
        weekNumber: w,
        phase: phase.name,
        totalMileage: mileage,
        isRecoveryWeek: (w % 4 === 0), // recovery every 4th week
      });
    }
  }
  const insertedWeeks = await db.insert(planWeeks).values(weekInserts).returning();

  // 3. Generate workouts per week
  const workoutInserts = [];
  for (const week of insertedWeeks) {
    const days = distributeWorkouts(week, config, plan.daysPerWeek);
    for (const day of days) {
      workoutInserts.push({
        planWeekId: week.id,
        dayIndex: day.dayIndex,
        workoutType: day.type,
        description: day.description,
        distanceKm: day.distance,
        durationMinutes: day.duration,
        paceTarget: day.pace,
      });
    }
  }
  await db.insert(planWorkouts).values(workoutInserts);
}
```

### Anti-Patterns to Avoid
- **Fixed day-of-week assignments (D-21 violation):** Don't hardcode "Long Run on Saturday" — the template config should specify a pattern (e.g., "spread long runs across weekend days") and the generator rotates assignments for variety.
- **Computing schedule on-the-fly (D-18 violation):** Don't compute next week's workouts when the user views it. Generate all weeks at creation so the plan is a fixed, viewable document.
- **Hardcoding progression rules in service code (D-17 violation):** Every multiplier, zone mapping, and percentage split should live in the template JSON config, not in TypeScript constants or if/else chains.
- **Single template for all distances:** Each distance (5K, 10K, HM, Marathon) has fundamentally different progression structures. Each gets its own template record with a dedicated config.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Migration management | Custom migration scripts | `drizzle-kit generate` + `drizzle-kit migrate` | Already established in Phase 1; auto-generates SQL from schema changes |
| Request validation | Manual field checking | Zod schemas + `validate()` middleware | Phase 1 pattern; type-safe, self-documenting |
| Seed data execution | Separate seed framework | `tsx src/db/seed.ts` with Drizzle inserts | tsx already a dev dependency; no extra tools needed |
| UUID generation | Custom UUID logic | `uuid('id').defaultRandom()` | Drizzle's built-in `gen_random_uuid()` via PostgreSQL |
| Transaction management | Manual BEGIN/COMMIT | Drizzle transactions via `db.transaction(async (tx) => { ... })` | Ensures all plan + week + workout rows are created atomically; prevents partial plans |

**Key insight:** This phase touches schema, Drizzle ORM, seed scripts, and Express routing — all of which already have established patterns from Phase 1. The only genuinely novel code is the schedule generation algorithm (periodization logic), which is pure business logic, not an integration problem.

## Database Schema Design

### Schema Overview — Four New Tables

```
plan_templates (seed data)
├── id: uuid PK
├── name: text (e.g., "5K Beginner", "Marathon Intermediate")
├── description: text
├── distance_km: decimal(6,2)
├── default_duration_weeks: integer
├── default_days_per_week: integer
├── config: jsonb  ← TemplateConfig (phase %, progression rates, intensity zones)
├── created_at: timestamp
└── updated_at: timestamp

plans (user's plan instance)
├── id: uuid PK
├── user_id: uuid FK → users.id (cascade delete)
├── template_id: uuid FK → plan_templates.id (restrict delete)
├── name: text (user-facing label)
├── race_date: date
├── days_per_week: integer (2-7)
├── duration_weeks: integer (min 4, max 52)
├── experience_level: text enum (beginner / intermediate / advanced)
├── preferred_long_run_day: integer (0=Sun .. 6=Sat, nullable)
├── target_race_pace: text nullable (e.g., "4:30/km")
├── status: text enum (active / completed / archived)
├── created_at: timestamp
└── updated_at: timestamp

plan_weeks (one row per generated week)
├── id: uuid PK
├── plan_id: uuid FK → plans.id (cascade delete)
├── week_number: integer (1-based)
├── phase: text (base / build / peak / taper)
├── total_mileage: decimal(6,2)
├── is_recovery_week: boolean default false
├── is_adjusted: boolean default false  ← Phase 3+ affordance
├── adjustment_metadata: jsonb nullable  ← Phase 3+ affordance
├── created_at: timestamp
└── UNIQUE(plan_id, week_number)

plan_workouts (one row per planned workout day)
├── id: uuid PK
├── plan_week_id: uuid FK → plan_weeks.id (cascade delete)
├── day_index: integer (0=Sunday .. 6=Saturday, ISO-compatible)
├── workout_type: text (easy_run / tempo / interval / long_run / rest)
├── description: text (e.g., "5K easy run with strides")
├── distance_km: decimal(6,2) nullable (null for rest days)
├── duration_minutes: integer nullable
├── pace_target: text nullable (e.g., "5:20/km")
├── is_completed: boolean default false  ← Phase 3 populates this
├── created_at: timestamp
└── UNIQUE(plan_week_id, day_index)
```

### Column Type Decisions

| Data | Drizzle Type | Rationale |
|------|--------------|-----------|
| UUID PKs | `uuid('id').defaultRandom()` | Phase 1 pattern; uses PostgreSQL gen_random_uuid() |
| Distance values | `decimal('col', { precision: 6, scale: 2 })` | Supports 0.5K increments, up to 9999.99K |
| Pace values | `text('col')` | Store as "5:20/km" — formatting handled in UI layer |
| Config/rules | `jsonb('col').$type<T>()` | Type-safe at compile time; flexible at runtime |
| Enums | `text('col')` with app-level const enum | Avoids PostgreSQL enum migration pain; type safety via Zod |
| Timestamps | `timestamp('col').defaultNow().notNull()` | Phase 1 pattern |
| Week numbers | `integer('col')` | 1-based, simple range check in Zod |

### Adjustment Metadata Schema (Phase 3+ Affordance)

The `adjustment_metadata` JSONB column on `plan_weeks` stores future adjustment events:

```typescript
type AdjustmentMetadata = {
  adjustedAt: string;           // ISO date
  reason: 'user_override' | 'auto_progression' | 'missed_workout';
  previousMileage: number;
  newMileage: number;
  adjustedBy?: 'system' | 'user';
} | null;
```

This is defined but never populated in Phase 2. The column exists so Phase 3's adjustment logic has a place to write.

### Seed Data Pattern

Create `packages/backend/src/db/seed.ts` — a standalone script run via `tsx`:

```json
// package.json — add to scripts
{
  "db:seed": "tsx src/db/seed.ts"
}
```

```typescript
// src/db/seed.ts
import 'dotenv/config';
import { db } from './db';
import { planTemplates } from './db/schema/plan-templates';

// 5K Beginner Template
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
    interval: { paceOffsetPerKm: '-30s', /* ... */ },
    longRun: { paceBufferPerKm: '+60s' },
  },
  defaultDurationWeeks: 8,
  defaultDaysPerWeek: 4,
};

export async function seed() {
  // Upsert pattern — skip if already seeded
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

**Seed idempotency:** Check for existing rows at the start. If data exists, skip. This makes `npm run db:seed` safe to run on deployed instances.

## API Design Patterns

### Endpoint Summary

| Method | Path | Auth | Purpose | Request Body | Response |
|--------|------|------|---------|-------------|----------|
| GET | /api/templates | No | List all templates | — | `{ data: TemplateMeta[], error: null }` |
| GET | /api/templates/:id | No | Get single template with config | — | `{ data: TemplateDetail, error: null }` |
| POST | /api/plans | Yes | Create plan + generate schedule | PlanCreateInput | `{ data: PlanWithSchedule, error: null }` |
| GET | /api/plans | Yes | List user's plans | — | `{ data: PlanSummary[], error: null, meta: { total, active } }` |
| GET | /api/plans/:id | Yes | Get plan with weeks and workouts | — | `{ data: PlanWithSchedule, error: null }` |
| GET | /api/plans/:id/progress | Yes | Get plan progress stats | — | `{ data: ProgressStats, error: null }` |
| PUT | /api/plans/:id | Yes | Update plan parameters | PlanUpdateInput | `{ data: Plan, error: null }` |
| DELETE | /api/plans/:id | Yes | Delete plan (cascade to weeks) | — | `{ data: { message }, error: null }` |

### Zod Validation Schemas

Following the Phase 1 pattern in `config/schemas.ts`:

```typescript
// src/config/schemas.ts — ADD to existing file

export const createPlanSchema = z.object({
  templateId: z.string().uuid(),
  name: z.string().min(1).max(100).optional(),
  raceDate: z.string().date(),  // YYYY-MM-DD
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

### Response Nested Structure (PLAN-04)

```typescript
type PlanWithSchedule = {
  id: string;
  name: string;
  raceDate: string;
  daysPerWeek: number;
  durationWeeks: number;
  status: 'active' | 'completed' | 'archived';
  template: {
    id: string;
    name: string;
    distanceKm: string;
  };
  weeks: Array<{
    id: string;
    weekNumber: number;
    phase: 'base' | 'build' | 'peak' | 'taper';
    totalMileage: string;
    isRecoveryWeek: boolean;
    workouts: Array<{
      id: string;
      dayIndex: number;
      workoutType: 'easy_run' | 'tempo' | 'interval' | 'long_run' | 'rest';
      description: string;
      distanceKm: string | null;
      durationMinutes: number | null;
      paceTarget: string | null;
      isCompleted: boolean;
    }>;
  }>;
  createdAt: string;
};
```

### Progress Stats Shape (PLAN-05)

```typescript
type ProgressStats = {
  totalPlannedWorkouts: number;
  completedWorkouts: number;
  completionPercentage: number;          // 0-100
  totalPlannedDistance: number;
  totalCompletedDistance: number | null; // null until Phase 3
  weeksRemaining: number;
  currentPhase: 'base' | 'build' | 'peak' | 'taper' | 'completed';
  daysUntilRace: number;
};
```

Progress tracking in Phase 2 is **read-only computed from plan data** — it returns planned vs. completed workout counts. Actual distance/duration logging is Phase 3 work, but the progress endpoint's schema is designed so Phase 3 only needs to fill in `totalCompletedDistance`.

## Periodization Model (Schedule Generation)

### Phase Duration Computation

Given user-specified `durationWeeks`, split into periods using template config percentages:

```typescript
function computePhases(totalWeeks: number, config: TemplateConfig): PhaseBoundary[] {
  const baseWeeks = Math.round(totalWeeks * config.phases.base.percentage);
  const buildWeeks = Math.round(totalWeeks * config.phases.build.percentage);
  const peakWeeks = Math.round(totalWeeks * config.phases.peak.percentage);
  // Taper gets remaining weeks (handles rounding)
  const taperWeeks = totalWeeks - baseWeeks - buildWeeks - peakWeeks;

  return [
    { name: 'base', weekStart: 1, weekEnd: baseWeeks },
    { name: 'build', weekStart: baseWeeks + 1, weekEnd: baseWeeks + buildWeeks },
    { name: 'peak', weekStart: baseWeeks + buildWeeks + 1, weekEnd: baseWeeks + buildWeeks + peakWeeks },
    { name: 'taper', weekStart: totalWeeks - taperWeeks + 1, weekEnd: totalWeeks },
  ];
}
```

### Mileage Progression Model

Each phase has a progression rate defined in the template config. Weekly mileage follows a linear ramp within each phase, with recovery weeks every 4th week (reduce by 20-25%):

```
Week:  1   2   3   4   5   6   7   8   9  10  11  12
Phase: [---- BASE ----] [--- BUILD ---] [PK] [TAPER]
Miles: 10  11  12  [9] 13  14  15 [12] 14  [11]  7   4
       ↑ ramp 10%    ↑ recovery    ↑ ramp 8%    ↓ taper -20%/wk
```

### Workout Type Distribution

For a 4-day/week plan, the distribution pattern might be:

| Week Mix | Day 1 | Day 2 | Day 3 | Day 4 |
|----------|-------|-------|-------|-------|
| Base phase | Easy Run | Easy Run | Long Run | Rest |
| Build phase | Interval | Easy Run | Tempo Run | Long Run |
| Peak phase | Interval | Tempo Run | Easy Run | Long Run |
| Taper phase | Easy Run | Easy Run | Easy Run | Long Run (reduced) |

Day index rotation (D-21): The long run day rotates between Saturday and Sunday across weeks. The specific day assignment is computed from `weekNumber + preferredLongRunDay` modulo 7.

### Recovery Week Pattern

Every 4th week is a recovery week: mileage drops 20-25%, intensity stays the same or slightly lower, no new workouts introduced. This is a standard training practice documented across all periodization sources [CITED: marathonhandbook.com, correrjuntos.com, hashiri.ai].

### Race Distance Specifics

| Distance | Typical Duration | Base Focus | Key Workout Types |
|----------|-----------------|------------|-------------------|
| 5K | 8-12 weeks | Build aerobic base, strides | Intervals (400m-800m), tempo runs |
| 10K | 10-14 weeks | Aerobic endurance | Cruise intervals (1K-2K), threshold tempo |
| Half Marathon | 12-18 weeks | Endurance base | Tempo runs, marathon-pace long runs |
| Marathon | 16-24 weeks | Max aerobic development | Long runs (20-22 mi), marathon pace runs |
| Custom | User-defined | Proportional split | Varies by user goals |

*Source: Multiple periodization guides [CITED: runnersworld.com, marathonhandbook.com, trainingplan.dev]*

## Common Pitfalls

### Pitfall 1: Week Number / Day Index Off-by-One Errors
**What goes wrong:** Schedule generation produces weeks numbered from 0 instead of 1, or day indices don't align with the ISO weekday standard (0=Sunday vs 0=Monday).
**Why it happens:** Date math in JavaScript is error-prone; `getDay()` returns 0=Sunday but many teams assume Monday=0.
**How to avoid:** Define a clear convention upfront: `dayIndex` 0=Sunday (matches JavaScript `Date.getDay()`), `week_number` starts at 1. Document in comments. Use a constant map for day names.
**Warning signs:** Plan shows "Rest day" on Monday when user chose "Long run on Monday."

### Pitfall 2: Mileage Sums Don't Add Up
**What goes wrong:** The sum of individual workout distances in a week doesn't equal the planned `total_mileage` for that week.
**Why it happens:** Rounding errors from decimal multiplication, especially when distributing mileage across 3-6 workouts and long runs that don't divide evenly.
**How to avoid:** Compute long run distance first (a fixed percentage of weekly mileage), then distribute remaining mileage among other workouts. Store all mileage as `decimal(6,2)` in PostgreSQL and do rounding at the TypeScript level using `Math.round(value * 100) / 100`.
**Warning signs:** Spot-check: for a 40K week with 20K long run, the 4 easy runs should sum to ~20K.

### Pitfall 3: PostgreSQL Enum Migration Pain
**What goes wrong:** Using Drizzle `pgEnum()` for workout_types or phases, then needing to add a value later requires a complex ALTER TYPE migration.
**Why it happens:** PostgreSQL enums cannot be dropped while in use; adding values requires `ALTER TYPE ... ADD VALUE` (which can't run inside a transaction block).
**How to avoid:** Use `text('col')` columns with application-level validation (Zod enums). This matches the Phase 1 pattern (no pgEnum usage in existing schema) and avoids migration complexity. If a strict database constraint is needed later, a CHECK constraint is easier to modify than an enum.
**Warning signs:** Existing schema uses `text()` not `pgEnum()` for all columns — follow this pattern.

### Pitfall 4: Generating Schedules That Don't Fit the Calendar
**What goes wrong:** A plan created on July 15 with a 12-week duration should end on October 7, but the week boundaries don't align with calendar weeks.
**Why it happens:** The generation logic uses pure week numbers (Week 1, Week 2) without anchoring to actual dates.
**How to avoid:** Compute `race_date - (duration_weeks * 7)` to get the plan start date. Store week's start date as a computed field or compute it from `raceDate - ((totalWeeks - weekNumber + 1) * 7)` when returning plan view. This is a presentation concern, not a storage concern — the frontend computes calendar dates from the stored week number and plan's race_date.

### Pitfall 5: Over-Engineering the Config JSON Schema
**What goes wrong:** Spending too much time designing a "future-proof" template config schema that supports every possible training methodology, when Phase 2 only needs 5 fixed templates.
**Why it happens:** Engineers naturally optimize for generality before solving the concrete problem.
**How to avoid:** Start with the minimum config structure needed for the 5 pre-built templates, using a TypeScript interface that can be extended later. The JSONB column means schema changes don't require database migrations — just add a new key. KISS principle: the config schema in this phase is "just enough" for the 5 templates.

### Pitfall 6: Eagerly Loading All Plan Data When Only Metadata Is Needed
**What goes wrong:** `GET /api/plans` (list endpoint) loads all weeks and workouts for every plan, causing N+1 queries and large response payloads.
**Why it happens:** The plan detail view (PLAN-04) needs nested weeks+workouts, and it's tempting to reuse the same query for the list view.
**How to avoid:** Two separate queries: list view returns only `plans` table columns + template name; detail view (`GET /api/plans/:id`) joins weeks and workouts. Use Drizzle's relational query API or separate select statements.

## Code Examples

### Example 1: Route + Controller + Service Chain (Plan Creation)

```typescript
// src/routes/plan.routes.ts
import { Router } from 'express';
import { PlanController } from '../controllers/plan.controller';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { createPlanSchema } from '../config/schemas';

const router = Router();

router.use(authenticate); // All plan routes require auth
router.post('/', validate(createPlanSchema), PlanController.create);
router.get('/', PlanController.list);
router.get('/:id', PlanController.getById);
router.delete('/:id', PlanController.remove);

export default router;
```

```typescript
// src/controllers/plan.controller.ts
import type { Request, Response } from 'express';
import { PlanService } from '../services/plan.service';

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

  static async remove(req: Request, res: Response) {
    await PlanService.delete(req.params.id, req.user!.id);
    res.json({ data: { message: 'Plan deleted' }, error: null });
  }
}
```

### Example 2: Batch Insert All Weeks in One Transaction

```typescript
// Source: Drizzle ORM transaction docs — orm.drizzle.team/docs/transactions

import { db } from '../db';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';

async function generateScheduleAtomic(planId: string, weeks: WeekInput[], workouts: WorkoutInput[]) {
  return db.transaction(async (tx) => {
    const insertedWeeks = await tx.insert(planWeeks)
      .values(weeks.map((w) => ({ planId, ...w })))
      .returning();

    // Map week_number → inserted id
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

    return insertedWeeks;
  });
}
```

### Example 3: Drizzle Relation Queries for Plan Detail (PLAN-04)

```typescript
// Source: Drizzle ORM relations docs — orm.drizzle.team/docs/rqb

import { relations } from 'drizzle-orm';
// ... schema imports

// Define relations for relational query API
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

// In PlanService:
async function getWithSchedule(planId: string, userId: string) {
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
```

### Example 4: Progress Stats Query (PLAN-05)

```typescript
import { sql, eq, and, count } from 'drizzle-orm';
// ... schema imports

async function getProgressStats(planId: string, userId: string): Promise<ProgressStats> {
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
  });

  const totalWorkouts = weeks.reduce((sum, w) => sum + w.workouts.length, 0);
  const completedWorkouts = weeks.reduce(
    (sum, w) => sum + w.workouts.filter((wo) => wo.isCompleted).length,
    0,
  );
  const totalPlannedDistance = weeks.reduce(
    (sum, w) => sum + Number(w.totalMileage),
    0,
  );

  // Compute days until race
  const today = new Date();
  const raceDate = new Date(plan.raceDate);
  const daysUntilRace = Math.ceil((raceDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  // Find current week
  const weeksElapsed = Math.floor(
    (today.getTime() - new Date(plan.createdAt).getTime()) / (7 * 24 * 60 * 60 * 1000),
  );
  const currentWeek = weeks.find((w) => w.weekNumber === weeksElapsed + 1);
  const currentPhase = currentWeek?.phase ?? 'completed';

  return {
    totalPlannedWorkouts: totalWorkouts,
    completedWorkouts,
    completionPercentage: totalWorkouts > 0
      ? Math.round((completedWorkouts / totalWorkouts) * 100)
      : 0,
    totalPlannedDistance,
    totalCompletedDistance: null, // Phase 3 fills this
    weeksRemaining: plan.durationWeeks - weeksElapsed,
    currentPhase: weeksElapsed >= plan.durationWeeks ? 'completed' : currentPhase,
    daysUntilRace: Math.max(0, daysUntilRace),
  };
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Hardcoded template rules in service code | JSONB config-driven templates (D-17) | This phase | Adding new templates = INSERT not code change |
| Compute plan week-by-week on demand | Generate all weeks upfront (D-18) | This phase | Simplifies queries, supports offline sync |
| Single big table for all plan data | Separate tables: plans → weeks → workouts | This phase | Enables per-week updates, partial loading, adjustment tracking |
| No adjustment tracking | is_adjusted + adjustment_metadata columns | This phase | Schema affordance for Phase 3+ adjustment logic |

**Deprecated/outdated:**
- Fixed day-of-week template patterns (D-21): Rotating day assignments are the new standard for variety.
- Singleton "one plan per user" assumption: The schema supports multiple plans per user so users can have concurrent plans (e.g., a current training plan + a future race plan).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Drizzle ORM v0.45.2 supports all features needed (jsonb, uuid PK, transactions, relations) | Standard Stack | Minor — all features confirmed in Drizzle docs but not explicitly tested with this version |
| A2 | The standard periodization percentages (40/35/15/10) work for all 5 race distances | Periodization Model | Low — these are widely cited benchmarks but individual runners may need different splits. Config-driven approach makes this trivially adjustable per template |
| A3 | Recovery week every 4th week is appropriate for all experience levels | Periodization Model | Low — advanced runners may use 3:1 or 5:1 patterns. Config-driven, so templates can override |
| A4 | `drizzle-kit generate` + migrate is the correct migration workflow for this phase | Architecture | Low — Phase 1 already established this pattern with `db:generate` and `db:migrate` scripts |
| A5 | Seed script pattern (standalone tsx file) is the right approach for template data | Seed Data | Medium — Drizzle doesn't have a built-in seed command. Alternative: use `drizzle-kit`'s `push` with migrations. The standalone script pattern is more transparent |

## Open Questions

1. **Should plan creation immediately generate the schedule, or should there be a separate "finalize" step?**
   - What we know: D-18 says generate all weeks upfront when plan is finalized. D-23 lets users set optional preferences.
   - What's unclear: Is plan creation = finalization? Or should the user create an empty plan, then confirm preferences, then click "Generate Schedule"?
   - Recommendation: **Make creation also generate.** POST /api/plans immediately runs generation and returns `PlanWithSchedule`. This is simpler and matches the MVP scope. The "draft then generate" pattern can be added later if users want to save incomplete plans.

2. **How detailed should the template config JSON be for Custom plans?**
   - What we know: Custom templates generate a generic periodized schedule from user parameters (D-13). The user then fine-tunes individual weeks.
   - What's unclear: What default config values should the Custom template use? (e.g., 5K-like progression for short races, marathon-like for long)
   - Recommendation: Use a **generic config** with mid-range values (40/35/15/10 splits, moderate progression). The template's config generator should scale based on user's `durationWeeks` — longer plans get more gradual progression.

3. **Should we include a `planWorkouts` `is_rest_day` column or just use `workout_type = 'rest'`?**
   - What we know: Five workout types defined in D-19, including Rest Day.
   - What's unclear: Whether rest days need special handling (e.g., always excluded from progress stats, always shown as "Rest" in UI).
   - Recommendation: **Use `workout_type = 'rest'`** — no separate column needed. Frontend can filter `workout_type !== 'rest'` for progress calculations. This keeps the schema simpler.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Backend runtime | ✓ | 22+ (from Dockerfile) | — |
| PostgreSQL 17 | Database | ✓ | 17 (Docker compose) | — |
| npm | Package management | ✓ | (from Docker) | — |

**Missing dependencies with no fallback:** none
**Missing dependencies with fallback:** none — all tools confirmed in Phase 1

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest ^4.1.10 |
| Config file | (embedded in package.json scripts) |
| Quick run command | `npm test` |
| Full suite command | `npm test` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| PLAN-01 | GET /api/templates returns template list | integration | `npx vitest run src/tests/template.test.ts` | ❌ Wave 0 |
| PLAN-02 | POST /api/plans with valid data creates plan | integration | `npx vitest run src/tests/plan.test.ts` | ❌ Wave 0 |
| PLAN-03 | generateSchedule produces correct phase distribution | unit | `npx vitest run src/tests/generation.test.ts` | ❌ Wave 0 |
| PLAN-04 | GET /api/plans/:id returns weeks + workouts | integration | `npx vitest run src/tests/plan.test.ts` | ❌ Wave 0 |
| PLAN-05 | GET /api/plans/:id/progress returns correct stats | unit | `npx vitest run src/tests/plan.test.ts` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `npm test`
- **Per wave merge:** `npm test`
- **Phase gate:** Full suite green before `/gsd-verify-work`

### Wave 0 Gaps
- [ ] `src/tests/template.test.ts` — covers PLAN-01
- [ ] `src/tests/plan.test.ts` — covers PLAN-02, PLAN-04, PLAN-05
- [ ] `src/tests/generation.test.ts` — covers PLAN-03 (unit test, no HTTP server needed)
- [ ] `src/tests/conftest.mocks.ts` or equivalent — shared mock factories for templates, plans, weeks, workouts

## Security Domain

> `security_enforcement` is true (absent from config.json — defaults to enabled).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | Yes | authenticate() middleware (Phase 1) — all plan mutation endpoints require auth |
| V3 Session Management | Yes | JWT access + refresh token rotation (Phase 1) — plan list filtered to req.user.id |
| V4 Access Control | Yes | Every plan query includes `userId` filter — users cannot see others' plans |
| V5 Input Validation | Yes | Zod schemas validate all plan creation/update inputs |
| V6 Cryptography | No | Plan data is not encrypted at this layer (database-level TDE if needed later) |

### Known Threat Patterns for Express 5 + PostgreSQL Stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Plan data access by another user | Information Disclosure | All plan queries filter by `req.user.id` AND `plan.id` |
| Plan deletion by unauthorized user | Tampering | DELETE endpoint checks plan ownership via `userId` |
| Invalid plan parameters (e.g., 100 weeks) | Tampering | Zod validation limits `durationWeeks` to 4-52 |
| SQL injection through user input | Injection | Drizzle ORM provides parameterized queries; Zod string schemas limit input |
| Excessive plan creation (spam) | Denial of Service | Rate limiting deferred to Phase 7; acceptable risk for MVP |

## Sources

### Primary (HIGH confidence)
- Drizzle ORM official docs — orm.drizzle.team/docs/column-types (jsonb, uuid, pgTable)
- Drizzle ORM official docs — orm.drizzle.team/docs/insert (batch insert + returning)
- Drizzle ORM official docs — orm.drizzle.team/docs/transactions (atomic create)
- Phase 1 established patterns in packages/backend/ (route/controller/service chain, response envelope, Zod validation, authenticate middleware, UUID PKs)

### Secondary (MEDIUM confidence)
- RunnersWorld training phases guide — runnersworld.com/training/a64165969/training-phases [CITED]
- Marathon Handbook periodization guide — marathonhandbook.com/periodization-training [CITED]
- Training Plan phases guide — trainingplan.dev/blog/posts/training-plan-phases [CITED]
- Running periodization guide — correrjuntos.com/blog/en/running-training-periodization [CITED]
- Drizzle seed best practices — dev.to/anasrin/seeding-database-with-drizzle-orm-fga [CITED]

### Tertiary (LOW confidence)
- — (All claims are either verified via codebase patterns, official Drizzle docs, or widely-cited training periodization sources)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — Express 5, Drizzle ORM, Zod, pino all confirmed in Phase 1 codebase
- Architecture: HIGH — D-12 through D-24 decisions from CONTEXT.md provide clear constraints
- Pitfalls: HIGH — Based on established patterns from Phase 1 + training domain research
- Periodization model: MEDIUM — Config-driven approach is sound; specific percentage splits are widely cited but individual results may vary

**Research date:** 2026-07-17
**Valid until:** 2026-08-17 (stable — framework versions won't change significantly)
