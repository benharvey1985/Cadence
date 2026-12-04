# Phase 10: Runner Depth - Pattern Map

**Mapped:** 2026-12-01
**Files analyzed:** 23 (14 backend, 8 web, 1 migration artifact set)
**Analogs found:** 20 / 23

Source of the file list: `10-RESEARCH.md` "Recommended Project Structure" (lines 155-185) + "Validation Architecture / Wave 0 Gaps" (lines 654-662) + `10-UI-SPEC.md` file:line citations. No CONTEXT.md exists.

---

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `packages/backend/src/services/projection.service.ts` **NEW** | service | transform (pure) | `services/pacing.service.ts` | exact |
| `packages/backend/src/services/celebration.service.ts` **NEW** | service | CRUD + idempotent write-on-read | `services/dashboard.service.ts` + `services/recommendation-apply.service.ts` | role-match (composite) |
| `packages/backend/src/controllers/celebration.controller.ts` **NEW** | controller | request-response | `controllers/plan.controller.ts` | exact |
| `packages/backend/src/routes/celebration.routes.ts` **NEW** | route | request-response | `routes/safety-lock.routes.ts` | exact |
| `packages/backend/src/db/schema/milestone-celebrations.ts` **NEW** | model (schema) | — | `db/schema/plan-safety-locks.ts` | exact |
| `packages/backend/migrations/0004_*.sql` + `meta/_journal.json` **NEW (generated)** | migration | — | `migrations/0003_plan_revisions.sql` | exact |
| `packages/backend/migrations/schema.post-0004.json` **NEW (generated)** | config (frozen artifact) | — | `migrations/schema.post-0003.json` | exact |
| `packages/backend/src/services/plan.service.ts` **EDIT** | service | CRUD + transaction | itself (`duplicate`, `getWithSchedule`) | exact |
| `packages/backend/src/controllers/plan.controller.ts` **EDIT** | controller | request-response | itself | exact |
| `packages/backend/src/routes/plan.routes.ts` **EDIT** | route | request-response | itself | exact |
| `packages/backend/src/routes/index.ts` **EDIT** | route | — | itself | exact |
| `packages/backend/src/config/schemas.ts` **EDIT** | config (validation) | — | itself (`createPlanSchema`, `applyRecommendationSchema`) | exact |
| `packages/backend/src/db/schema/plans.ts` **EDIT** | model (schema) | — | itself | exact |
| `packages/backend/src/db/schema/index.ts` + `relations.ts` **EDIT** | model (schema) | — | itself | exact |
| `packages/backend/src/services/dashboard.service.ts` **EDIT (optional)** | service | aggregate | itself (`getRunningStreak`) | exact |
| `packages/backend/src/tests/projection.test.ts` **NEW** | test | unit | `tests/pacing.test.ts` | exact |
| `packages/backend/src/tests/plan-share.test.ts` **NEW** | test | unit (mocked tx) | `tests/plan-service-delete.test.ts` | exact |
| `packages/backend/src/tests/plan-share-routes.test.ts` **NEW** | test | HTTP (mocked service) | `tests/plan.test.ts` | exact |
| `packages/backend/src/tests/celebration.test.ts` **NEW** | test | unit (mocked db) | `tests/dashboard-exclusions.test.ts` + `plan-service-delete.test.ts` | role-match |
| `packages/backend/src/tests/celebration-routes.test.ts` **NEW** | test | HTTP (mocked service) | `tests/dashboard.test.ts` | exact |
| `packages/backend/src/tests/migration.integration.test.ts` + `tests/plan.test.ts` **EDIT** | test | integration / HTTP | itself | exact |
| `packages/web/src/pages/Plans.tsx` **EDIT (large)** | page | CRUD + form | itself | exact |
| `packages/web/src/components/MilestoneCelebrationStack.tsx` **NEW** | component | event-driven (live region) | `components/SafetyLockBanner.tsx` | partial (banner → toast) |
| `packages/web/src/pages/Dashboard.tsx` **EDIT** | page | fetch + render | itself | exact |
| `packages/web/src/index.css` **EDIT** | config (tokens) | — | itself | exact |

---

## Pattern Assignments

### `packages/backend/src/services/projection.service.ts` (service, pure transform)

**Analog:** `packages/backend/src/services/pacing.service.ts` (149 lines — the codebase's only pure-math service)

This is the strongest analog in the repo: a dependency-free module exporting interface types + a strict-regex parser + a formatter + one pure calculator. Research's `projectFinishTime` is the same shape with different math.

**Imports / module shape** (pacing.service.ts:1-25):
```typescript
/**
 * Race-day pacing calculator.
 * Derives even splits, negative-split guidance, effort zones, and nutrition cues
 * from a target race pace and distance.
 */

export interface RacePacingGuidance { /* ... */ }

const KM_PER_MILE = 1.60934;
const PACE_REGEX = /^(\d+):(\d{2})\/(km|mi)$/;
```
Copy the convention: file-level doc comment, exported interfaces first, module-scope constants in SCREAMING_SNAKE, no imports at all.

**Strict parse/format pattern** (pacing.service.ts:27-60) — mirror exactly, including the ReDoS rationale comment and the `Math.round` + `padStart(2, '0')` formatting:
```typescript
/**
 * Parses a pace string (e.g., "5:00/km" or "8:03/mi") into seconds per kilometer.
 * Uses strict regex to prevent ReDoS (threat model T-09-02-01).
 *
 * @param paceStr - Pace string in format "M:SS/km" or "M:SS/mi"
 * @returns Seconds per kilometer (rounded)
 * @throws Error if format is invalid
 */
export function parsePace(paceStr: string): number {
  const trimmed = paceStr.trim();
  const match = PACE_REGEX.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid pace format: ${paceStr}. Expected format: "M:SS/km" or "M:SS/mi"`);
  }
  const minutes = parseInt(match[1], 10);
  const seconds = parseInt(match[2], 10);
  const unit = match[3];
  const totalSec = minutes * 60 + seconds;
  return unit === 'mi' ? Math.round(totalSec / KM_PER_MILE) : totalSec;
}

export function formatPace(secPerKm: number, unit: 'km' | 'mi' = 'km'): string {
  const sec = unit === 'mi' ? Math.round(secPerKm * KM_PER_MILE) : secPerKm;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}/${unit}`;
}
```

**Pure-calculator signature with nullable input + explicit early return** (pacing.service.ts:62-87):
```typescript
/**
 * Calculates race-day pacing guidance from target race pace and distance.
 *
 * @param targetRacePace - Target pace string (e.g., "5:00/km") or null for effort-only guidance
 * @param distanceKm - Race distance in kilometers
 * @returns Complete RacePacingGuidance object
 */
export function calculateRacePacing(
  targetRacePace: string | null,
  distanceKm: number,
): RacePacingGuidance {
  // Effort-only guidance when no target pace provided
  if (targetRacePace === null) {
    return { targetPacePerKm: '', /* ... */ };
  }
```
Executor note: `projectFinishTime` should keep the same signature contract — no `Date.now()` inside, `asOfDate: string` injected, and every gate returns a fully-populated `ProjectionResult` (never `undefined` fields). Research already supplies the body (10-RESEARCH.md:191-266); the pacing file supplies the *style*.

**Novel part (no analog):** the three sufficiency gates (`NO_RECENT_RUNS` / `INSUFFICIENT_RUNS` / `NO_LONG_ENOUGH_RUN`) and the Riegel exponent. Planner must specify these in full from RESEARCH.md §Pattern 1.

---

### `packages/backend/src/services/celebration.service.ts` (service, idempotent write-on-read)

Composite analog — no single file matches "read aggregates, then insert-once keyed rows". Take three specific pieces:

**(a) Eligibility predicate + aggregate query — `services/dashboard.service.ts:1-11` and `:151-196`**
```typescript
import { sql, eq, and, or, ne, isNull, gt, gte, lte, desc } from 'drizzle-orm';
import { db } from '../db';
import { workoutLogs } from '../db/schema/workout-logs';

function eligibleActivity(userId: string) {
  return and(
    eq(workoutLogs.userId, userId),
    or(isNull(workoutLogs.outcome), ne(workoutLogs.outcome, 'skipped')),
    gt(workoutLogs.distanceKm, '0'),
  )!;
}
```
PR bucket definition to reuse verbatim (dashboard.service.ts:151-182):
```typescript
const raceDistances = [5, 10, 21.1, 42.2];
const tolerance = 0.05;
// ...
const minKm = (targetKm * (1 - tolerance)).toFixed(2);
const maxKm = (targetKm * (1 + tolerance)).toFixed(2);

const [pr] = await db.select({
  distanceKm: workoutLogs.distanceKm,
  durationMinutes: workoutLogs.durationMinutes,
  pace: sql<number>`${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}::numeric, 0)`,
  date: workoutLogs.date,
})
  .from(workoutLogs)
  .where(
    and(
      eligibleActivity(userId),
      gte(workoutLogs.distanceKm, minKm),
      lte(workoutLogs.distanceKm, maxKm),
      sql`${workoutLogs.durationMinutes} IS NOT NULL`,
    ),
  )
  .orderBy(sql`${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}::numeric, 0)`)
  .limit(1);
```

**(b) Streak reuse, not reimplementation — `services/dashboard.service.ts:61-132`.** Celebration must call `DashboardService.getRunningStreak(userId, windowDays)` (add the optional second param per RESEARCH Pitfall 6) rather than duplicate the gaps-and-islands CTE. The CTE is at lines 69-93; grace-day constants at 100-131.

**(c) Idempotent insert — `services/recommendation-apply.service.ts:85-118` (transaction + lock + "already exists ⇒ return")** and the unique-key schema pattern below.
```typescript
return await db.transaction(async (tx) => {
  await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
  // ...
  const [existingRevision] = await tx.select()
    .from(planRevisions)
    .where(and(
      eq(planRevisions.planId, planId),
      eq(planRevisions.idempotencyKey, idempotencyKey),
    ))
    .limit(1);

  if (existingRevision) {
    if (existingRevision.requestHash !== requestHash) {
      throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency key was already used for a different request');
    }
    return existingRevision;
  }
```
For celebrations, replace the "select then insert" arbitration with `onConflictDoNothing` on the unique key (RESEARCH lines 357-370) — the constraint, not the select, is the arbiter.

**Error mapping helper to copy** (recommendation-apply.service.ts:47-63; identical shape in workout-log.service.ts:262-287):
```typescript
function databaseErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current && typeof current === 'object'; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

export function mapRecommendationApplyDbError(error: unknown): unknown {
  if (error instanceof AppError) return error;
  if (databaseErrorCode(error) === '55P03') {
    return new AppError(409, 'PLAN_BUSY', 'Plan is busy; retry the request');
  }
  return error;
}
```

**Novel part (no analog):** the "GET writes, lazily and idempotently" lifecycle and `seen_at` monotonicity. Planner must state: every insert uses `onConflictDoNothing`; the function returns only `seen_at IS NULL` rows; it never updates existing rows.

---

### `packages/backend/src/controllers/celebration.controller.ts` (controller, request-response)

**Analog:** `packages/backend/src/controllers/plan.controller.ts` (39 lines) — controller is a stateless class of `static async` methods, one line of service call, fixed envelope.

**Whole-file pattern** (plan.controller.ts:1-8, 30-38):
```typescript
import type { Request, Response } from 'express';
import { PlanService } from '../services/plan.service';

export class PlanController {
  static async create(req: Request, res: Response) {
    const plan = await PlanService.create(req.user!.id, req.body);
    res.status(201).json({ data: plan, error: null });
  }
  // ...
  static async remove(req: Request, res: Response) {
    await PlanService.delete(req.params.id as string, req.user!.id);
    res.json({ data: { message: 'Plan deleted' }, error: null });
  }
}
```
Conventions to preserve: `import type` for express types; `req.user!.id`; `req.params.id as string`; `res.status(201)` only for creates; envelope `{ data, error: null }`; **no try/catch in controllers** (errors propagate to `errorHandler`).

Add-param analog for a body field (safety-lock.controller.ts:10-19):
```typescript
static async clear(req: Request, res: Response) {
  const { lockId, note } = req.body as { lockId: string; note?: string };
  const result = await SafetyLockService.clear(
    req.params.id as string, lockId, req.user!.id, note,
  );
  res.json({ data: result, error: null });
}
```

---

### `packages/backend/src/routes/celebration.routes.ts` (route, request-response)

**Analog:** `packages/backend/src/routes/safety-lock.routes.ts` (13 lines) — smallest complete route module.

```typescript
import { Router } from 'express';
import { SafetyLockController } from '../controllers/safety-lock.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { clearSafetyLockSchema } from '../config/schemas';

const router = Router();

router.use(authenticate);
router.get('/:id/safety-lock', SafetyLockController.getActive);
router.post('/:id/safety-lock/clear', validate(clearSafetyLockSchema), SafetyLockController.clear);

export default router;
```
For `/celebrations` use `router.use(authenticate)` then `router.get('/', ...)` and `router.post('/:id/seen', ...)`. Default-export the router.

**Mounting** — `packages/backend/src/routes/index.ts:20-38`:
```typescript
const router = Router();

router.use('/health', healthRouter);
// ...
router.use('/plans', planRouter);
router.use('/plans', safetyLockRouter);
// ...
export default router;
```
Add `import celebrationRouter from './celebration.routes';` and `router.use('/celebrations', celebrationRouter);`.

---

### `packages/backend/src/db/schema/milestone-celebrations.ts` (model, schema)

**Analog:** `packages/backend/src/db/schema/plan-safety-locks.ts` (34 lines) — the repo's canonical "table with a partial/unique index plus paired CHECK constraints" and the closest match to "exactly-once per key".

```typescript
import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, timestamp, check, uniqueIndex } from 'drizzle-orm/pg-core';
import { plans } from './plans';
import { users } from './users';
import { workoutLogs } from './workout-logs';

export const planSafetyLocks = pgTable('plan_safety_locks', {
  id: uuid('id').defaultRandom().primaryKey(),
  planId: uuid('plan_id')
    .notNull()
    .references(() => plans.id, { onDelete: 'cascade' }),
  status: text('status').default('active').notNull(),
  reasonCode: text('reason_code').notNull(),
  // ...
}, (table) => [
  uniqueIndex('plan_safety_locks_one_active_per_plan')
    .on(table.planId)
    .where(sql`${table.status} = 'active'`),
  check('plan_safety_locks_status_check', sql`${table.status} IN ('active', 'cleared')`),
]);
```
Second analog for plain multi-column `unique(...)` + enum-style CHECKs: `db/schema/plan-revisions.ts:16-63` (e.g. `unique('plan_revisions_plan_id_idempotency_key_unique').on(table.planId, table.idempotencyKey)`).

`milestone_celebrations` needs: `id` uuid defaultRandom PK, `user_id` uuid NOT NULL → users `onDelete: 'cascade'`, `kind` text NOT NULL, `milestone_key` text NOT NULL, `achieved_on` date NOT NULL, `metadata` jsonb, `seen_at` timestamp nullable, `created_at` timestamp defaultNow NOT NULL, plus `unique('milestone_celebrations_user_kind_key_unique').on(userId, kind, milestoneKey)` and a `check(... kind IN ('personal_record','streak'))`. Follow the `(table) => [...]` array form (plan-safety-locks/plan-revisions), not the object form used by `plan-weeks.ts:17-19`.

**Registration** — `db/schema/index.ts:1-16` is a flat barrel; add `export * from './milestone-celebrations';` after `plan-safety-locks`. **Relations** — `db/schema/relations.ts:17-25, 60-73` shows the `relations()` style; add `milestoneCelebrationsRelations` with `user: one(users, ...)`.

**DDL artifact** — `migrations/0003_plan_revisions.sql:1-36` is the format `drizzle-kit generate` emits: `CREATE TABLE ... CONSTRAINT ... UNIQUE(...)`, `--> statement-breakpoint` separators, then `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY`. Do not hand-write; run `npm run db:generate -w packages/backend`.

---

### `packages/backend/src/services/plan.service.ts` **EDIT** (service, CRUD + transaction)

**Analog:** itself — three anchors.

**(a) `share()` = `duplicate()` (plan.service.ts:345-419) + recipient lookup.** Copy the structure verbatim; only these change: `userId: recipient.id`, `name: source.name` (no "(Copy)"), `status: 'paused'`, `sharedFromPlanId`/`sharedFromUserId`, and **delete the single-active archive block (lines 409-415)** because the recipient did not initiate the action.
```typescript
static async duplicate(planId: string, userId: string): Promise<string> {
  return db.transaction(async (tx) => {
    const [source] = await tx.select().from(plans)
      .where(and(eq(plans.id, planId), eq(plans.userId, userId))).limit(1);
    if (!source) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    const nextStartDate = getDefaultBeginnerStartDate();
    const nextRaceDate = addDaysUtc(nextStartDate, source.durationWeeks * 7 - 1);
    // ...
    // Duplicate weeks and workouts
    const sourceWeeks = await tx.select().from(planWeeks)
      .where(eq(planWeeks.planId, planId)).orderBy(planWeeks.weekNumber);
    const weekIdMap = new Map<string, string>();

    for (const srcWeek of sourceWeeks) {
      const [newWeek] = await tx.insert(planWeeks).values({
        planId: newPlan.id,
        weekNumber: srcWeek.weekNumber,
        phase: srcWeek.phase,
        totalMileage: srcWeek.totalMileage,
        isRecoveryWeek: srcWeek.isRecoveryWeek,
      }).returning();
      weekIdMap.set(srcWeek.id, newWeek.id);
    }

    const sourceWorkouts = await tx.select().from(planWorkouts)
      .where(inArray(planWorkouts.planWeekId, sourceWeeks.map(w => w.id)));
    for (const srcWorkout of sourceWorkouts) {
      const newWeekId = weekIdMap.get(srcWorkout.planWeekId);
      if (newWeekId) {
        await tx.insert(planWorkouts).values({
          planWeekId: newWeekId,
          dayIndex: srcWorkout.dayIndex,
          workoutType: srcWorkout.workoutType,
          description: srcWorkout.description,
          distanceKm: srcWorkout.distanceKm,
          durationMinutes: srcWorkout.durationMinutes,
          plannedDurationMinutes: srcWorkout.plannedDurationMinutes,
          paceTarget: srcWorkout.paceTarget,
          prescription: srcWorkout.prescription,
        });
      }
    }
    return newPlan.id;
  });
}
```
Note the explicit column list (omits `isCompleted`) — that is the progress-reset mechanism, do not "simplify" it to a spread.

Recipient lookup (users schema `users.ts:3-12` has `email` unique + `isActive`):
```typescript
const [recipient] = await tx.select({ id: users.id }).from(users)
  .where(and(sql`lower(${users.email}) = lower(${input.recipientEmail})`, eq(users.isActive, true)))
  .limit(1);
if (!recipient) throw new AppError(404, 'RECIPIENT_NOT_FOUND', 'Recipient not found');
if (recipient.id === userId) throw new AppError(400, 'CANNOT_SHARE_WITH_SELF', 'Cannot share a plan with yourself');
```
`users` is **not** currently imported in `plan.service.ts` — add `import { users } from '../db/schema/users';`.

FK/constraint mapping for share (RESEARCH Pitfall 9) — reuse the existing local predicate style (plan.service.ts:42-48, 56-62):
```typescript
function isDeletionConstraintError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === '23503' || code === '23514') return true;
  const cause = (error as { cause?: unknown }).cause;
  return cause !== error && isDeletionConstraintError(cause);
}
```

**(b) `targetRaceTime` on create/update** — the explicit allowlist is already the house style (plan.service.ts:111-127 insert values; `:214-225` update allowlist):
```typescript
const fieldsToUpdate: Record<string, unknown> = {};
if (input.name !== undefined) fieldsToUpdate.name = input.name;
if (input.status !== undefined) fieldsToUpdate.status = input.status;
// ...
if (input.targetRacePace !== undefined) fieldsToUpdate.targetRacePace = input.targetRacePace;
```
Add `if (input.targetRaceTime !== undefined) fieldsToUpdate.targetRaceTimeSeconds = parseDuration(input.targetRaceTime);`. **Do not** include it in `scheduleRelevantChanged` (plan.service.ts:234-243) — target time is not schedule-relevant, so no `scheduleVersion` bump and no `planRevisions` row.

**(c) Projection attach in `getWithSchedule`** — extend the existing pacing block exactly (plan.service.ts:144-174):
```typescript
const plan: any = await db.query.plans.findFirst({
  where: and(eq(plans.id, planId), eq(plans.userId, userId)),
  with: { template: true, weeks: { /* ... */ } },
});

if (!plan) {
  throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
}

// Attach race-day pacing guidance if targetRacePace is set
if (plan.targetRacePace && plan.template) {
  const distanceKm = Number(plan.template.distanceKm);
  if (distanceKm > 0) {
    plan.raceDayPacing = calculateRacePacing(plan.targetRacePace, distanceKm);
  }
}
```
Derive `effectivePace` from `targetRaceTimeSeconds / distanceKm` via `formatPace` **only when `targetRacePace` is null**; keep the two values independent (RESEARCH anti-pattern). Wrap `parsePace`/`calculateRacePacing` calls so a legacy malformed stored pace cannot 500 the read path (Pitfall 3) — or fix at write time per the schema work below.

---

### `packages/backend/src/config/schemas.ts` **EDIT** (config, validation)

**Analog:** itself. Three conventions:
- Plain `z.object` for plan schemas (schemas.ts:55-79) vs `.strict()` + `.refine()` where unknown keys or cross-field rules matter (schemas.ts:84-90, 273-309).
- Exported type via `z.infer<>` immediately after each schema (schemas.ts:81-82, 90).
- `.strict()` on new write schemas (schemas.ts:88, 320) — required by the phase's mass-assignment mitigation.

```typescript
export const applyRecommendationSchema = z.object({
  expectedScheduleVersion: z.number().int().min(1),
  previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/, 'Preview fingerprint must be 64 lowercase hex characters'),
  asOfDate: z.string().date(),
}).strict();

export type ApplyRecommendationInput = z.infer<typeof applyRecommendationSchema>;
```
Status enum to keep in lockstep with the web type (schemas.ts:68-79, note line 70):
```typescript
export const updatePlanSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  status: z.enum(['active', 'completed', 'archived', 'paused']).optional(),
  // ...
  targetRacePace: z.string().optional(),
});
```
Add (per RESEARCH lines 508-526): `RACE_TIME_REGEX`, `PACE_REGEX`, `raceTimeField`/`racePaceField` with `.trim().regex(...)`, use them for `targetRacePace` in **both** create and update (tightening the current unvalidated `z.string()`), add `targetRaceTime: raceTimeField.optional()`, and add `sharePlanSchema = z.object({ recipientEmail: z.string().email() }).strict()` + `export type SharePlanInput`.

---

### `packages/backend/src/db/schema/plans.ts` **EDIT**

**Analog:** itself (plans.ts:5-29). Additive columns only, all nullable so no backfill:
```typescript
export const plans = pgTable('plans', {
  // ...
  targetRacePace: text('target_race_pace'),
  status: text('status').default('active').notNull(),
  // ...
});
```
Add `targetRaceTimeSeconds: integer('target_race_time_seconds')`, `sharedFromPlanId: uuid('shared_from_plan_id')`, `sharedFromUserId: uuid('shared_from_user_id')` (FK targets: `plans.id` / `users.id`, `onDelete: 'set null'`). Then regenerate the migration.

---

### `packages/backend/src/tests/projection.test.ts` **NEW** (unit)

**Analog:** `packages/backend/src/tests/pacing.test.ts` — no DB, no mocks, import the functions and assert.

```typescript
import { describe, expect, it } from 'vitest';
import {
  parsePace,
  formatPace,
  calculateRacePacing,
  type RacePacingGuidance,
} from '../services/pacing.service';

const TARGET_PACE_KM = '5:00/km';
const DISTANCES = { '5k': 5, '10k': 10, half: 21.1, full: 42.2 };

describe('parsePace', () => {
  it('parses valid km pace to seconds per km', () => {
    expect(parsePace('5:00/km')).toBe(300);
  });
  it('throws on invalid format (missing unit)', () => {
    expect(() => parsePace('5:00')).toThrow('Invalid pace format');
  });
});
```
Copy the module-constant fixtures + one `describe` per exported function + `it('throws on ...')` negative cases. For Riegel, assert the exact arithmetic (`T1*(D2/D1)^1.06`) with a pinned `asOfDate` — no fake timers needed because the function takes `asOfDate` as a parameter.

---

### `packages/backend/src/tests/plan-share.test.ts` **NEW** (unit, mocked transaction)

**Analog:** `packages/backend/src/tests/plan-service-delete.test.ts` (141 lines) — the established "mock `db.transaction`, build a chainable fake `tx`, assert on calls" pattern.

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanService } from '../services/plan.service';

const { mockTransaction } = vi.hoisted(() => ({
  mockTransaction: vi.fn(),
}));

vi.mock('../db', () => ({
  db: { transaction: mockTransaction },
}));

function setupDeleteTransaction(options: { /* ... */ } = {}) {
  const selectQueue: unknown[] = [/* ... */];
  const tx = {
    execute: vi.fn(async () => []),
    select: vi.fn(() => {
      const result = selectQueue.shift();
      const forUpdate = vi.fn(async () => [result]);
      const builder = {
        from: () => builder,
        innerJoin: () => builder,
        where: () => builder,
        limit: async () => [result],
        for: forUpdate,
      };
      return builder;
    }),
    delete: vi.fn(() => ({ where: () => ({ returning: async () => [] }) })),
  };
  mockTransaction.mockImplementationOnce(
    async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx),
  );
  return { tx };
}

beforeEach(() => { mockTransaction.mockReset(); });

it('returns 404 without deleting when the plan is missing or not owned', async () => {
  const { tx } = setupDeleteTransaction({ ownedPlan: null });
  await expect(PlanService.delete('missing-plan', 'user-1'))
    .rejects.toMatchObject({ statusCode: 404, code: 'PLAN_NOT_FOUND' });
  expect(tx.delete).not.toHaveBeenCalled();
});
```
For share, the fake `tx` must also expose `insert(...).values(...).returning()` and `insert(...).values(...)` (no returning). Assertions the RESEARCH test map demands: zero `update` calls against `plans` with the source id (immutability), copied workouts carry no `isCompleted`, `scheduleVersion === 1`, recipient-resolution 404/400 cases.

---

### `packages/backend/src/tests/plan-share-routes.test.ts` **NEW** / `celebration-routes.test.ts` **NEW** (HTTP, mocked service)

**Analog:** `packages/backend/src/tests/plan.test.ts` (442 lines) — real Express app on an ephemeral port, service class mocked, JWT mocked.

```typescript
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

const { mockCreate, /* ... */ mockDuplicate } = vi.hoisted(() => ({
  mockCreate: vi.fn<(data: any) => any>(),
  mockDuplicate: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/plan.service', () => ({
  PlanService: { create: mockCreate, /* ... */ duplicate: mockDuplicate },
}));

const { mockVerifyAccessToken } = vi.hoisted(() => ({
  mockVerifyAccessToken: vi.fn<(token: string) => any>(),
}));

vi.mock('../lib/jwt', () => ({
  verifyAccessToken: mockVerifyAccessToken,
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
}));

let server: Server;
let port: number;
const baseUrl = (): string => `http://localhost:${port}`;

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => { port = (server.address() as AddressInfo).port; resolve(); });
  });
});
afterAll(() => { server?.close(); });

async function api(path: string, init?: RequestInit) {
  const res = await fetch(`${baseUrl()}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, body };
}

const authHeader = { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-token' };

beforeEach(() => {
  vi.clearAllMocks();
  mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
});
```
Per-case shape (plan.test.ts:375-421): mock resolves → assert `201` + `{ data, error: null }` + `toHaveBeenCalledWith`; mock rejects with `new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found')` (lazy `await import('../middleware/error.middleware')` — plan.test.ts:238) → assert exact error envelope; unauthenticated call omits `authHeader` → `401 UNAUTHORIZED`.

---

### `packages/backend/src/tests/celebration.test.ts` **NEW** (unit, mocked db)

**Analog:** `packages/backend/src/tests/dashboard-exclusions.test.ts` (71 lines) — mocks `db.select`/`db.execute` with a self-returning builder and inspects the emitted SQL with `PgDialect`.

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

const { mockSelect, mockExecute, mockWhere } = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockExecute: vi.fn(),
  mockWhere: vi.fn(),
}));

vi.mock('../db', () => ({ db: { select: mockSelect, execute: mockExecute } }));
import { DashboardService } from '../services/dashboard.service';

function queryBuilder() {
  const builder: Record<string, any> = {};
  for (const method of ['from', 'where', 'groupBy', 'orderBy', 'limit']) {
    builder[method] = vi.fn((condition?: unknown) => {
      if (method === 'where') mockWhere(condition);
      return builder;
    });
  }
  builder.then = (resolve: (value: unknown[]) => unknown) => Promise.resolve([]).then(resolve);
  return builder;
}
```
For celebration idempotency, combine with the transaction fake from `plan-service-delete.test.ts` and add `insert: vi.fn(() => ({ values: () => ({ onConflictDoNothing: async () => [] }) }))` (plus a `.returning()` variant). Assert: second `syncCelebrations` call issues an insert attempt with the **same** `milestoneKey` and reports zero pending; PR key format `pr:<bucket>:<logId>`; streak key `streak:<threshold>`.

---

### `packages/backend/src/tests/migration.integration.test.ts` **EDIT**

**Analog:** itself. The exact contract to update (migration.integration.test.ts:29-36, 92-102, 213-246):
```typescript
const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;
const MIGRATIONS_FOLDER = defaultMigrationsFolder();
const MIGRATIONS = loadMigrationFiles(MIGRATIONS_FOLDER);
const FROZEN_SCHEMA = loadCanonicalSchema(MIGRATIONS_FOLDER);
const POST_0003_SCHEMA = JSON.parse(
  readFileSync(`${MIGRATIONS_FOLDER}/schema.post-0003.json`, 'utf8'),
) as PublicSchemaManifest;

async function expectCanonicalLedger(client: Client): Promise<void> {
  const rows = await readLedger(client);
  expect(rows).not.toBeNull();
  expect(ledgerRowsMatch(rows!, MIGRATIONS)).toBe(true);
  expect(rows!.map(({ hash, createdAt }) => ({ hash, createdAt }))).toEqual([
    { hash: FROZEN_0000_HASH, createdAt: String(FROZEN_0000_WHEN) },
    { hash: FROZEN_0001_HASH, createdAt: String(FROZEN_0001_WHEN) },
    { hash: MIGRATIONS[2]!.hash, createdAt: String(MIGRATIONS[2]!.when) },
    { hash: MIGRATIONS[3]!.hash, createdAt: String(MIGRATIONS[3]!.when) },
  ]);
}
```
Required edits (RESEARCH Pitfall 1):
1. `POST_0003_SCHEMA` → `POST_0004_SCHEMA` reading `schema.post-0004.json`; update all 6 call sites (lines 220, 272, 368, 830 + the const).
2. Add a 5th ledger row `{ hash: MIGRATIONS[4]!.hash, createdAt: String(MIGRATIONS[4]!.when) }`.
3. Line 221 `toHaveLength(15)` → `16`.
4. Extend the "fresh" test (lines 213-246) to assert the new table + columns exist.

**Do not touch** `db/schema-manifest.ts:565-578` — its 13-table assertion validates the frozen **post-0001 adoption baseline** (Pitfall 2).

`migrations/schema.post-0004.json` is generated: run migrations against real PG17, then dump with the same manifest inspector used for `schema.post-0003.json` (`inspectPublicSchema`) and check the file in.

---

### `packages/web/src/pages/Plans.tsx` **EDIT** (page, CRUD + form)

**Analog:** itself. Four regions the executor must extend rather than reinvent.

**(a) Module-scope style map** (Plans.tsx:41-395). Reuse these exact objects; do not add inline object literals for reused styling:
```typescript
const styles: Record<string, React.CSSProperties> = {
  page: { display: 'flex', flexDirection: 'column', gap: '24px' },
  formPanel: {
    minWidth: 0, padding: '24px', background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)', borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-sm)',
  },
  field: { marginBottom: '18px' },
  label: {
    display: 'block', fontSize: '13px', lineHeight: 1.4, fontWeight: 600,
    color: 'var(--color-gray-800)', marginBottom: '7px',
  },
  input: {
    width: '100%', minWidth: 0, padding: '10px 12px',
    borderRadius: 'var(--radius-md)', color: 'var(--color-gray-900)',
    fontSize: '14px', lineHeight: 1.4,
  },
  inputInvalid: { borderColor: '#dc2626' },          // → var(--color-red) in scope
  fieldHelp: { marginTop: '6px', fontSize: '12px', lineHeight: 1.4, color: 'var(--color-gray-600)' },
  fieldError: { marginTop: '6px', fontSize: '12px', lineHeight: 1.4, fontWeight: 500, color: '#b91c1c' },
  submitError: {
    marginBottom: '18px', padding: '10px 12px', border: '1px solid #fecaca',
    borderRadius: 'var(--radius-md)', background: '#fef2f2', color: '#b91c1c',
    fontSize: '13px', lineHeight: 1.5,
  },
  primaryButton: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    width: '100%', minHeight: '42px', padding: '10px 16px',
    border: '1px solid var(--color-primary)', borderRadius: 'var(--radius-md)',
    background: 'var(--color-primary)', color: 'var(--color-white)',
    fontSize: '14px', lineHeight: 1.4, fontWeight: 600, cursor: 'pointer',
    transition: 'opacity 150ms ease',
  },
  activeCard: {
    padding: '28px', background: 'var(--color-white)',
    border: '1px solid var(--color-gray-200)', borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-sm)',
  },
  status: {
    display: 'inline-flex', alignItems: 'center', padding: '4px 9px',
    borderRadius: 'var(--radius-md)', background: 'rgba(37, 99, 235, 0.08)',
    color: 'var(--color-primary)', fontSize: '12px', lineHeight: 1.4, fontWeight: 600,
  },
  statePanel: { padding: '32px', background: 'var(--color-white)', border: '1px solid var(--color-gray-200)', borderRadius: 'var(--radius-lg)', textAlign: 'center' },
  secondaryButton: { /* minHeight 38, white bg, red border/text */ },
};
```
Race-goal panel = `formPanel` (24px padding), **not** `activeCard` (28px) — UI-SPEC §1.3. Share panel = `activeCard` (UI-SPEC §2.2). `status` is the badge geometry to clone for `Shared` and projection-state badges.

**(b) Field block markup** (Plans.tsx:1147-1177) — copy for `Target race time` and `Recipient email`:
```tsx
<div style={styles.field}>
  <label htmlFor="plan-name" style={styles.label}>
    Plan name <span style={styles.optional}>(optional)</span>
  </label>
  <input
    id="plan-name"
    className="cadence-plans-input"
    style={{
      ...styles.input,
      ...(errors.name ? styles.inputInvalid : {}),
      ...(submitting ? styles.inputDisabled : {}),
    }}
    type="text"
    value={name}
    onChange={(event) => { setName(event.target.value); clearError('name'); setSubmitError(null); }}
    maxLength={100}
    disabled={submitting}
    aria-invalid={Boolean(errors.name)}
    aria-describedby={errors.name ? 'plan-name-error' : undefined}
    placeholder="e.g. Spring 10K"
  />
  {errors.name && <p id="plan-name-error" style={styles.fieldError}>{errors.name}</p>}
</div>
```
Note: `id`, `className="cadence-plans-input"`, spread style merges, `aria-invalid`/`aria-describedby`, clear-error-on-keystroke. Target-time input uses `type="text" inputMode="numeric" maxLength={8}` (UI-SPEC §1.2 — never `type="time"`).

**(c) Action row** (Plans.tsx:919-1043) — the compact button, and the two defects to fix in place:
```tsx
<div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
  <button
    style={{
      minHeight: '32px', padding: '6px 12px',
      border: '1px solid var(--color-gray-300)', borderRadius: 'var(--radius-md)',
      background: 'var(--color-white)', color: 'var(--color-gray-700)',
      fontSize: '12px', fontWeight: 600, cursor: 'pointer',
    }}
    onClick={() => setEditPlanId(plan.id)}
  >
    Edit
  </button>
```
Required changes (UI-SPEC "Known Defects Fixed In Scope"): `Share` first in the row with this exact styling; remove the `Archive`-labelled branch (lines 990-1007 — it calls `setDeletePlanId`); render `Delete` for every status; narrow `status: string` → `'active' | 'completed' | 'archived' | 'paused'` (Plans.tsx:32).

**(d) API calls — drop the `/api` prefix** (Plans.tsx:609-633, 1354, 1496):
```typescript
const handlePlanAction = (planId: string, status: string) => {
  setPlanActionLoading(true);
  api.put<{ data: Plan; error: null }>(`/api/plans/${planId}`, { status })   // ← /plans/${planId}
    .then(() => { setPlanActionLoading(false); setReloadKey((k) => k + 1); })
    .catch(() => {
      setPlanActionLoading(false);
      setPlanActionError(status === 'active' ? 'Failed to resume plan' : 'Failed to pause plan');
    });
};
```
`packages/web/src/api/client.ts:1` is `const API_BASE = '/api'` and `request()` does `fetch(`${API_BASE}${path}`)` (client.ts:18) — so paths must be `/plans/...`. New share call: `api.post(`/plans/${planId}/share`, { recipientEmail })`. Replace the bare `'Failed to …'` strings with the contracted copy from UI-SPEC "Action row contract".

**(e) Early-return defect** (Plans.tsx:635-696) — line 659 `if (currentPlan) return;` skips `setAllPlans(...)` at 662, so no active-plan user ever sees the action row:
```typescript
const currentPlan = plansResult.value.data.find((plan) => plan.status === 'active') ?? null;
setActivePlan(currentPlan);

if (currentPlan) return;              // ← delete this

const plansFromServer = plansResult.value.data ?? [];
setAllPlans(plansFromServer);
```
Always populate `allPlans`; render the action row inside the active-plan card too.

**(f) Inline expanding panel** (edit 1343-1469, delete 1470-1526) — the Share panel is the same shape, placed below the list, and the three id states are mutually exclusive:
```tsx
{editPlanId && (
  <section style={styles.activeCard}>
    <h2 style={styles.activeName}>Edit plan</h2>
    <form className="cadence-plans-form" style={styles.formPanel} onSubmit={...} aria-busy={planActionLoading}>
      {/* fields */}
      {planActionError && <div style={styles.submitError} role="alert">{planActionError}</div>}
      <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
        <button type="submit" style={styles.primaryButton} disabled={planActionLoading}>
          {planActionLoading ? 'Saving...' : 'Save'}
        </button>
        <button type="button" style={styles.secondaryButton} onClick={() => setEditPlanId(null)} disabled={planActionLoading}>
          Cancel
        </button>
      </div>
    </form>
  </section>
)}
```

**(g) Page-local CSS + skeleton** — `responsiveStyles` template string (Plans.tsx:397-498) with `cadence-*` prefix, `@media (prefers-reduced-motion: reduce)` opt-out at 488-497; `LoadingState` with `aria-busy`, a visually-hidden `role="status"`, and `.cadence-plans-skeleton` bars (Plans.tsx:530-577). The race-goal panel's loading state reuses this exactly (UI-SPEC §1.6).

**Hex cleanup** in this file (UI-SPEC list): 215, 233, 243, 245, 246, 352, 353, 360, 367, 376, 379 → tokens; `#991b1b` → `var(--color-red)`.

---

### `packages/web/src/components/MilestoneCelebrationStack.tsx` **NEW** (component, event-driven live region)

**Analog:** `packages/web/src/components/SafetyLockBanner.tsx` — the closest existing "self-contained stateful notification-like surface" (props-driven, own `styles` map, own error/submit state, `aria-labelledby` section, dismiss/toggle button). It is **not** a fixed-position stack, so geometry is novel.

**(a) Component skeleton to copy** (SafetyLockBanner.tsx:1-11, 18-25, 147-180):
```typescript
import { useEffect, useId, useState, type CSSProperties, type FormEvent } from 'react';
import { api } from '../api/client';
import { getErrorMessage } from '../utils/training';

interface SafetyLockBannerProps {
  planId: string;
  lock: SafetyLock;
  onCleared: () => void | Promise<void>;
}

const styles: Record<string, CSSProperties> = {
  banner: {
    padding: '18px 20px',
    background: 'var(--color-red-light)',
    border: '1px solid var(--color-border-red)',
    borderRadius: 'var(--radius-lg)',
    color: 'var(--color-red)',
  },
};

export function SafetyLockBanner({ planId, lock, onCleared }: SafetyLockBannerProps) {
  const formId = useId();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // ...
  return (
    <section style={styles.banner} aria-labelledby={`${formId}-heading`}>
      <div style={styles.headingRow}>
        <h2 id={`${formId}-heading`} style={styles.heading}>Training paused for safety</h2>
        <span style={styles.badge}>Safety lock active</span>
      </div>
      {/* copy */}
      {error && <p style={styles.error} role="alert">{error}</p>}
    </section>
  );
}
```
Named export (not default), `useId()` for ids, `Record<string, CSSProperties>` at module scope, token-only colors.

**(b) Data-fetch effect to copy** — `Dashboard.tsx:195-226` (cancelled flag, `api.get`, `finally`):
```typescript
useEffect(() => {
  let cancelled = false;
  async function fetchDashboard() {
    try {
      const response = await api.get<RawDashboardData>('/dashboard');
      if (!cancelled) setData(normalizeDashboardData(response.data));
    } catch (err: unknown) {
      if (!cancelled) setError(/* message extraction */);
    } finally {
      if (!cancelled) setLoading(false);
    }
  }
  fetchDashboard();
  return () => { cancelled = true; };
}, []);
```
Celebrations differ: on failure render **nothing** (log only) — no error panel.

**(c) Card surface** — `DashboardMetrics.tsx:12-19` for the white/token card body (the toast uses `--radius-md` + `--shadow-md` + a 4px left border per UI-SPEC §3.2, so mix this with a text button pattern).

**(d) Motion / reduced-motion** — declare in the same per-page `<style>` block style as `Plans.tsx:461-497`:
```css
.cadence-plans-skeleton { animation: cadence-plans-pulse 1.4s ease-in-out infinite; }
@keyframes cadence-plans-pulse { 50% { opacity: 0.45; } }
@media (prefers-reduced-motion: reduce) {
  .cadence-plans-skeleton { animation: none; }
}
```

**Novel parts (no analog) — planner must specify fully:**
1. `position: fixed; right/bottom 24px; width 320px; z-index 900` stack, mobile full-bleed + `max-height: 60vh`.
2. `aria-live` region that mounts **empty** then populates on a later commit (`regionReady` flag in an effect) — UI-SPEC §3.6; no existing live region in the repo.
3. `role="region" aria-label aria-atomic="false"`, `<article>` per toast with a `<p>` title (no heading elements).
4. Optimistic dismiss + `POST /celebrations/:id/seen`, failure logs and does **not** restore.
5. 0/1/2–3/≥4 stacking rules and `Dismiss all`.

---

### `packages/web/src/pages/Dashboard.tsx` **EDIT**

**Analog:** itself. Two edits only:
1. Mount `<MilestoneCelebrationStack />` inside the page container (Dashboard.tsx:253-292) — children after the existing sections; mount in `Dashboard.tsx`, not `Layout.tsx` (UI-SPEC §3.1).
2. Error hex cleanup at Dashboard.tsx:118-125: `#dc2626` → `var(--color-red)`, `#fef2f2` → `var(--color-red-light)`.
Keep `normalizeDashboardData` (66-89) and the `NumericValue` coercion — server `numeric`/`decimal` columns arrive as strings.

---

### `packages/web/src/index.css` **EDIT**

**Analog:** itself (`:root` block, index.css:2-33). Add exactly one token, in numeric order between `--color-gray-600` (line 19) and `--color-gray-800` (line 20):
```css
  --color-gray-600: #4b5563;
  --color-gray-700: #374151;
  --color-gray-800: #1f2937;
```
Do **not** override the global focus ring (index.css:39-42) or the existing reduced-motion block (89-96). UI-SPEC flags this as a documented global text-color change across 8 other files — planner must carry that blast radius.

---

## Shared Patterns

### Authentication (backend, applies to every new route)
**Source:** `packages/backend/src/routes/plan.routes.ts:9` and `routes/safety-lock.routes.ts:9`
```typescript
router.use(authenticate); // All plan routes require auth
```
**Apply to:** `celebration.routes.ts`, new `plan.routes.ts` entries. Ownership is always a `WHERE` clause, never a post-fetch check: `and(eq(plans.id, planId), eq(plans.userId, userId))` (plan.service.ts:146-147, 177-179, 278, 314-315).

### Error handling (backend, applies to all services/controllers)
**Source:** `packages/backend/src/middleware/error.middleware.ts:3-42`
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
Controllers never catch. Services throw `AppError(status, SCREAMING_CODE, human message[, details])`. Driver errors are unwrapped through `cause` chains before mapping (see `databaseErrorCode`).

### Validation (backend, applies to all POST/PUT bodies)
**Source:** `packages/backend/src/middleware/validate.middleware.ts:5-19`
```typescript
export function validate(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request data', parsed.error.flatten().fieldErrors);
    }
    req.body = parsed.data;
    next();
  };
}
```
Wire as the second arg of the route: `router.post('/:id/share', validate(sharePlanSchema), PlanController.share)`.

### Response envelope (backend)
Every success response is `{ data, error: null }`; every error is `{ data: null, error: { code, message, details? } }` (plan.controller.ts passthrough + error.middleware.ts:21-30).

### Web API client (applies to every new frontend call)
**Source:** `packages/web/src/api/client.ts:1, 13-31, 70-79`
```typescript
const API_BASE = '/api';                    // paths must NOT start with /api
// api.get<T>(path) / api.post<T>(path, data) / api.put<T>(path, data) / api.delete<T>(path)
```
Errors are thrown as plain objects `{ code, message, status? }` — read them with the local `getErrorMessage` shape (Plans.tsx:511-522) or `getErrorMessage` from `utils/training.ts`.

### Error message extraction (web)
**Source:** `packages/web/src/pages/Plans.tsx:511-522` (a duplicate of the helper in `utils/training.ts`)
```typescript
function getErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && error.message.trim()) {
    return error.message;
  }
  return fallback;
}
```
Prefer importing from `../utils/training` in new files (SafetyLockBanner.tsx:4 does).

### UTC date arithmetic (backend, applies to projection window + share start/race dates)
**Source:** `packages/backend/src/services/plan.service.ts:50-54`
```typescript
function addDaysUtc(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
```
Companions: `getDefaultBeginnerStartDate`, `isSundayUtcDate` (`services/beginner-plan`), `getScheduledDate` (`services/plan-dates`), and web `getUtcDateString`/`addUtcDays` (`utils/training.ts:9-31`). Never local-time `Date` math.

### Styling contract (web, applies to every new/modified surface)
- Token-only colors/radii/shadows from `index.css:2-33`; no new hex.
- `const styles: Record<string, React.CSSProperties>` at module scope; spread-merge for variants.
- Responsive/pseudo-state rules in a per-file `<style>{responsiveStyles}</style>` with `cadence-*` classes and a `prefers-reduced-motion` block.
- Semantic HTML: `<section aria-labelledby>`, `<dl>/<dt>/<dd>`, `<fieldset>/<legend>`, `<time dateTime>`.
- `fontVariantNumeric: 'tabular-nums'` on any duration/pace numeric.
- Global `:focus-visible` ring (index.css:39-42) is never overridden.

### Test isolation convention (backend)
- Route tests mock the **service class** and `../lib/jwt`; unit tests mock `../db` with `vi.hoisted()` + `vi.mock`. Both use `beforeEach(() => vi.clearAllMocks())`.
- DB-touching tests are gated: `const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;` (migration.integration.test.ts:29).

---

## No Analog Found

Files/behaviours with no close match — the planner must specify these fully from RESEARCH.md / UI-SPEC.

| Item | Role | Data Flow | Reason |
|------|------|-----------|--------|
| Lazy idempotent `syncCelebrations` on `GET` | service behaviour | event-driven write-on-read | No existing endpoint writes during a GET; only `RecommendationApplyService` writes idempotently, and only on an explicit POST. |
| `onConflictDoNothing` usage | query pattern | CRUD | No current code uses it; existing exactly-once relies on unique constraints + a prior SELECT (recommendation-apply.service.ts:101-118). |
| Fixed-position toast stack with `aria-live` region | component | event-driven UI | `SafetyLockBanner` is in-flow; `admin/Users.tsx:128-152` is a modal dialog at `zIndex: 1000`. Nothing at `zIndex: 900` exists. |
| Riegel projection + sufficiency gates | service math | transform | `pacing.service.ts` supplies the *style* only; the formula and gate semantics are new. |
| Cross-user recipient lookup by email | service behaviour | CRUD | No non-admin user-directory query exists anywhere (`friend.service.ts` works from `friendships`, not `users`). |
| `POST /plans/:id/share` provenance columns | model | — | No existing table has self-referential provenance (`shared_from_*`). |

---

## Metadata

**Analog search scope:** `packages/backend/src/{services,controllers,routes,middleware,config,db/schema,tests}`, `packages/backend/migrations/`, `packages/web/src/{api,pages,components,utils,types}`, `packages/web/src/index.css`
**Files scanned:** 34 (18 read in full, 16 read in targeted ranges)
**Pattern extraction date:** 2026-12-01
**Stop condition:** reached after 3–5 strong analogs per classification bucket (pacing, dashboard/recommendation-apply, plan.service, plan.test/plan-service-delete/dashboard-exclusions, Plans/SafetyLockBanner/Dashboard)
