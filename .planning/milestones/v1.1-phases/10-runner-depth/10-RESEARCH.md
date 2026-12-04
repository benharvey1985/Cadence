# Phase 10: Runner Depth - Research

**Researched:** 2026-12-01
**Domain:** Deterministic race-time projection, cross-user plan sharing (deep copy), milestone celebration state machine, Drizzle/Postgres migration discipline
**Confidence:** HIGH (codebase patterns verified by reading source), MEDIUM (projection heuristics and sharing UX are design choices, not established practice)

## Summary

Phase 10 adds three independent-but-adjacent capabilities on top of the existing plan engine: (1) a target race **time** plus a deterministic projected finish time, (2) sharing a plan to another user as an independent deep copy, and (3) exactly-once in-app celebrations for personal records and streak milestones.

The codebase already supplies most of the raw material. `pacing.service.ts` has strict `parsePace`/`formatPace` primitives; `DashboardService` already computes `getPersonalRecords` (best pace per 5K/10K/Half/Marathon bucket with ±5% tolerance) and `getRunningStreak` (gaps-and-islands SQL with grace days); `PlanService.duplicate` is a working transactional deep copy that can be generalized for sharing; `workoutLogs` already has an `eligibleActivity` predicate used consistently by the dashboard. Nothing here requires ML, new npm packages, or external calls.

The two non-obvious constraints are **migration bookkeeping** and **UI wiring**. The migration integration test freezes the post-0003 public schema (`migrations/schema.post-0003.json`) and asserts exact equality, a 15-table count, and a 4-row migration ledger — any Phase 10 migration must add `schema.post-0004.json` and update those assertions, or CI's migration matrix fails. Separately, `packages/web/src/pages/Plans.tsx` already calls `api.put('/api/plans/...')` and `api.post('/api/plans/.../duplicate')` while the API client prepends `/api`, producing `/api/api/plans/...` (broken Pause/Resume/Duplicate). Phase 10 touches this exact file for Share and target-time UI, so the defect must be fixed rather than replicated.

**Primary recommendation:** Add one additive migration (0004) with `plans.target_race_time_seconds`, `plans.shared_from_plan_id`, `plans.shared_from_user_id`, and a `milestone_celebrations` table; implement projection as a pure function in a new `projection.service.ts` using Riegel with explicit data-sufficiency gates; implement sharing as a single `PlanService.share` transaction that reuses the `duplicate` copy loop plus provenance and resets progress; implement celebrations as a lazy, idempotent `syncCelebrations(userId)` backed by a unique `(user_id, kind, milestone_key)` constraint.

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
(No CONTEXT.md exists for Phase 10. All architectural choices are at the agent's discretion.)

### the agent's Discretion
All implementation choices for RUN-01, RUN-02, RUN-03 are at the agent's discretion. Research recommends concrete approaches below.

### Deferred Ideas (OUT OF SCOPE)
- External push/email notifications (violates zero-external-calls privacy constraint) — celebrations are in-app only
- ML-based plan optimization (PLAT-02)
- Smartwatch integration (PLAT-01)
- Mobile feature parity is not required by the success criteria; web is the UI target for the phase's "UI hint"
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| RUN-01 | User can set a target race time and see projected finish time compared with the target | Standard Stack (no new deps), Architecture Patterns (projection service + `getWithSchedule` attachment), Code Examples (`projectFinishTime`), schema change `plans.target_race_time_seconds` |
| RUN-02 | User can share a training plan with another user as a copy | Architecture Patterns (share transaction reusing `duplicate` copy loop), Code Examples (`PlanService.share`), schema change `shared_from_plan_id`/`shared_from_user_id` |
| RUN-03 | User sees in-app celebrations when a personal record or running streak milestone is reached | Architecture Patterns (lazy idempotent sync + unique constraint), Don't Hand-Roll (reuse `getPersonalRecords`/`getRunningStreak` semantics), schema change `milestone_celebrations` |
</phase_requirements>

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Target race time storage & validation | API / Backend | Browser / Client (input formatting) | Server is source of truth; format validated once at write time so read paths never throw |
| Finish-time projection | API / Backend | — | Pure computation over `workout_logs`; must be deterministic and identical for web/mobile |
| Projection vs target comparison | API / Backend | Browser / Client (display) | Delta/status computed server-side; client renders |
| Plan share authorization & recipient lookup | API / Backend | — | Requires `users` table access; never trust a client-supplied user id without verification |
| Deep copy of plan/weeks/workouts | API / Backend (DB transaction) | — | Multi-table atomic copy; must be all-or-nothing |
| Source plan immutability | API / Backend | — | Guaranteed by never writing to the source row/FKs |
| PR & streak computation | API / Backend | — | Aggregates over `workout_logs`; SQL already exists in `DashboardService` |
| Celebration "fired once" state | Database / Storage | API / Backend | Unique constraint is the only reliable exactly-once mechanism under concurrency |
| Celebration display | Browser / Client | — | Banner/modal; no persistence beyond `seen_at` |

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `drizzle-orm` | ^0.45.2 (installed) | Schema + queries + transactions | Already the project's ORM; `db.transaction` is used by `PlanService.duplicate` and `RecommendationApplyService` |
| `drizzle-kit` | ^0.31.10 (dev) | Migration generation (`npm run db:generate`) | Generates `migrations/0004_*.sql` + journal entry from schema diffs |
| `zod` | ^4.4.3 (installed) | Request validation | All schemas live in `packages/backend/src/config/schemas.ts` |
| `express` | ^5.2.1 (installed) | Routing | Route → controller → service layering is uniform |
| `vitest` | ^4.1.10 (dev) | Tests | Single runner for unit + HTTP-mocked route tests |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `pg` | ^8.22.0 (installed) | Raw SQL for gaps-and-islands streak query | Reuse `db.execute(sql\`...\`)` exactly as `DashboardService.getRunningStreak` does |
| `date-fns` | ^4.0.0 (web only) | Date display | Already used in `Dashboard.tsx` / `Plans.tsx` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Integer seconds column | `text` "H:MM:SS" | Text requires parsing on every read and makes ordering/comparison awkward; integers are exact and trivially comparable. Keep text only at the API edge. |
| Direct copy on share | Invite/accept with `plan_shares` table | Acceptance flow is more spam-resistant and avoids surprising the recipient, but adds a table, a second endpoint, and a pending-state UI. RUN-02's wording ("share ... as a copy") is satisfied by direct copy; note the alternative in Open Questions. |
| Riegel projection | Linear pace extrapolation | Linear projection ignores distance-related fatigue and overstates long-race performance. Riegel is one exponent and is the de-facto standard. |
| New HTTP endpoint for projection | Embed projection in `GET /api/plans/:id` only | List UI would need N+1 fetches. Do both: attach on detail, expose `GET /api/plans/:id/projection` for list cards. |

**Installation:**
```bash
# No new packages. All work uses existing dependencies.
```

**Version verification:** No new packages are introduced, so registry verification is not applicable. Existing versions were read from `packages/backend/package.json` and `packages/web/package.json` in this session.

> **Repo fact check:** the monorepo is **npm workspaces** (`package.json` → `"workspaces": ["packages/*"]`, `package-lock.json` present), not pnpm. Commands are `npm run <script> -w packages/backend`.

## Package Legitimacy Audit

**No external packages are installed in this phase.** All three requirements are implemented with existing dependencies (`drizzle-orm`, `zod`, `express`, `pg`, `vitest`).

| Package | Registry | Age | Downloads | Source Repo | slopcheck | Disposition |
|---------|----------|-----|-----------|-------------|-----------|-------------|
| — (none added) | — | — | — | — | — | Approved |

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

---

## Architecture Patterns

### System Architecture Diagram

```
                        ┌──────────────────────────────────────────┐
                        │  Browser (Vite/React)                    │
                        │  Plans.tsx · WeeklyView.tsx · Dashboard  │
                        └───────┬───────────────────────┬──────────┘
                                │ PUT/POST (JSON)       │ GET
                                ▼                       ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ Express app  /api                                                         │
│  plan.routes ──► PlanController ──► PlanService                           │
│                                     ├─ create/update  ──► validate target │
│                                     │                     race time       │
│                                     ├─ getWithSchedule ──► projection ──┐ │
│                                     ├─ duplicate                            │
│                                     └─ share ──► users lookup             │ │
│  celebration.routes ──► CelebrationController ──► CelebrationService      │ │
│                                     ├─ syncCelebrations (lazy, idempotent)│ │
│                                     ├─ listPending                        │ │
│                                     └─ markSeen                          │ │
└───────────────┬───────────────────────────────────────────┬───────────────┘
                │                                           │
                ▼                                           ▼
     ┌────────────────────┐                    ┌──────────────────────────────┐
     │ workout_logs       │                    │ plans / plan_weeks /         │
     │ (distance, duration│                    │ plan_workouts                │
     │  date, outcome)    │                    │ + target_race_time_seconds   │
     └─────────┬──────────┘                    │ + shared_from_* provenance   │
               │                               └──────────────────────────────┘
               │ aggregates                                    │
               ▼                                               ▼
     ┌─────────────────────────────┐              ┌──────────────────────────┐
     │ projection.service          │              │ milestone_celebrations   │
     │ eligibleActivity → Riegel   │              │ UNIQUE(user_id, kind,    │
     │ → projected vs target       │              │        milestone_key)    │
     └─────────────────────────────┘              └──────────────────────────┘
```

Data flow for the three requirements:

1. **RUN-01:** client PUTs `targetRaceTime` → server parses to seconds, stores → `GET /plans/:id` loads user's recent `workout_logs` → `projectFinishTime` → attaches `{ target, projected, delta, status }`.
2. **RUN-02:** client POSTs `{ recipientEmail }` → server resolves recipient → transaction inserts new plan (recipient-owned, provenance, reset progress) → copies weeks/workouts with remapped ids → returns new plan id. Source is only read.
3. **RUN-03:** client GETs `/celebrations` → server scans logs, inserts missing milestone rows `ON CONFLICT DO NOTHING`, returns unseen → client shows banner → client POSTs `/celebrations/:id/seen` → row is never returned again.

### Recommended Project Structure
```
packages/backend/src/
├── services/
│   ├── projection.service.ts      # NEW: parseDuration/formatDuration/projectFinishTime/compare
│   ├── celebration.service.ts     # NEW: syncCelebrations/listPending/markSeen
│   ├── plan.service.ts            # EDIT: targetRaceTime on create/update; share(); projection attach
│   └── dashboard.service.ts       # EDIT (optional): expose windowDays on getRunningStreak
├── controllers/
│   ├── plan.controller.ts         # EDIT: share()
│   └── celebration.controller.ts  # NEW
├── routes/
│   ├── plan.routes.ts             # EDIT: POST /:id/share, GET /:id/projection
│   ├── celebration.routes.ts      # NEW
│   └── index.ts                   # EDIT: mount /celebrations
├── config/schemas.ts              # EDIT: targetRaceTime, sharePlanSchema
├── db/schema/
│   ├── plans.ts                   # EDIT: 3 columns
│   ├── milestone-celebrations.ts  # NEW
│   └── index.ts / relations.ts    # EDIT: export + relations
└── tests/
    ├── projection.test.ts         # NEW
    ├── plan-share.test.ts         # NEW (service, mocked db)
    ├── plan-share-routes.test.ts  # NEW (HTTP, mocked service)
    ├── celebration.test.ts        # NEW (service, mocked db)
    └── celebration-routes.test.ts # NEW (HTTP, mocked service)
migrations/
├── 0004_*.sql                     # NEW (generated)
├── meta/_journal.json             # EDIT (generated)
└── schema.post-0004.json          # NEW (frozen snapshot)
```

### Pattern 1: Deterministic projection as a pure function
**What:** All math lives in a pure function that takes logs + target distance + an explicit `asOfDate`. No `Date.now()` inside.
**When to use:** Any projection/derived metric that tests must pin.
**Example:**
```typescript
// packages/backend/src/services/projection.service.ts
export interface ProjectionLog {
  id: string;
  date: string;            // YYYY-MM-DD
  distanceKm: number;
  durationMinutes: number;
}

export type ProjectionReason =
  | 'NO_RECENT_RUNS'
  | 'INSUFFICIENT_RUNS'
  | 'NO_LONG_ENOUGH_RUN';

export interface ProjectionResult {
  method: 'riegel';
  sufficient: boolean;
  reason: ProjectionReason | null;
  projectedSeconds: number | null;
  benchmark: { logId: string; date: string; distanceKm: number; durationSeconds: number } | null;
  sampleSize: number;
  windowDays: number;
}

const RIEGEL_EXPONENT = 1.06;

export function projectFinishTime(
  logs: ProjectionLog[],
  targetDistanceKm: number,
  asOfDate: string,
  options: { windowDays?: number; minRuns?: number; minCoverageRatio?: number } = {},
): ProjectionResult {
  const windowDays = options.windowDays ?? 56;
  const minRuns = options.minRuns ?? 2;
  const minCoverageRatio = options.minCoverageRatio ?? 0.5;

  const cutoff = shiftUtcDate(asOfDate, -windowDays);
  const eligible = logs
    .filter((l) => l.date >= cutoff && l.date <= asOfDate)
    .filter((l) => Number.isFinite(l.distanceKm) && l.distanceKm > 0)
    .filter((l) => Number.isFinite(l.durationMinutes) && l.durationMinutes > 0);

  if (eligible.length === 0) {
    return { method: 'riegel', sufficient: false, reason: 'NO_RECENT_RUNS',
      projectedSeconds: null, benchmark: null, sampleSize: 0, windowDays };
  }
  if (eligible.length < minRuns) {
    return { method: 'riegel', sufficient: false, reason: 'INSUFFICIENT_RUNS',
      projectedSeconds: null, benchmark: null, sampleSize: eligible.length, windowDays };
  }

  // Longest run is the most defensible Riegel anchor; tie-break on faster pace, then id.
  const benchmark = [...eligible].sort((a, b) => {
    if (b.distanceKm !== a.distanceKm) return b.distanceKm - a.distanceKm;
    const paceA = a.durationMinutes / a.distanceKm;
    const paceB = b.durationMinutes / b.distanceKm;
    if (paceA !== paceB) return paceA - paceB;
    return a.id.localeCompare(b.id);
  })[0]!;

  if (benchmark.distanceKm < targetDistanceKm * minCoverageRatio) {
    return { method: 'riegel', sufficient: false, reason: 'NO_LONG_ENOUGH_RUN',
      projectedSeconds: null,
      benchmark: { logId: benchmark.id, date: benchmark.date, distanceKm: benchmark.distanceKm,
        durationSeconds: Math.round(benchmark.durationMinutes * 60) },
      sampleSize: eligible.length, windowDays };
  }

  const t1 = benchmark.durationMinutes * 60;
  const projectedSeconds = Math.round(t1 * Math.pow(targetDistanceKm / benchmark.distanceKm, RIEGEL_EXPONENT));

  return { method: 'riegel', sufficient: true, reason: null, projectedSeconds,
    benchmark: { logId: benchmark.id, date: benchmark.date, distanceKm: benchmark.distanceKm,
      durationSeconds: Math.round(t1) },
    sampleSize: eligible.length, windowDays };
}
```

### Pattern 2: Share = copy loop + provenance + progress reset (never touch the source)
**What:** One transaction, source read once, all writes target the new plan.
**When to use:** RUN-02, and anywhere a user-owned aggregate must be cloned.
**Example:**
```typescript
// packages/backend/src/services/plan.service.ts
static async share(planId: string, userId: string, input: SharePlanInput): Promise<string> {
  return db.transaction(async (tx) => {
    // Ownership is part of the WHERE clause — a non-owner gets the same 404 as a missing plan.
    const [source] = await tx.select().from(plans)
      .where(and(eq(plans.id, planId), eq(plans.userId, userId))).limit(1);
    if (!source) throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');

    const [recipient] = await tx.select({ id: users.id })
      .from(users)
      .where(and(sql`lower(${users.email}) = lower(${input.recipientEmail})`, eq(users.isActive, true)))
      .limit(1);
    if (!recipient) throw new AppError(404, 'RECIPIENT_NOT_FOUND', 'Recipient not found');
    if (recipient.id === userId) throw new AppError(400, 'CANNOT_SHARE_WITH_SELF', 'Cannot share a plan with yourself');

    const nextStartDate = getDefaultBeginnerStartDate();
    const nextRaceDate = addDaysUtc(nextStartDate, source.durationWeeks * 7 - 1);

    const [newPlan] = await tx.insert(plans).values({
      userId: recipient.id,                 // recipient owns the copy
      templateId: source.templateId,
      name: source.name,                    // no "(Copy)" suffix — it is the recipient's plan
      raceDate: nextRaceDate,
      startDate: nextStartDate,
      daysPerWeek: source.daysPerWeek,
      durationWeeks: source.durationWeeks,
      experienceLevel: source.experienceLevel,
      preferredLongRunDay: source.preferredLongRunDay,
      targetRacePace: source.targetRacePace,
      targetRaceTimeSeconds: source.targetRaceTimeSeconds,
      status: 'paused',                     // never silently archive the recipient's active plan
      scheduleVersion: 1,                   // fresh schedule lineage
      generatorVersion: source.generatorVersion,
      rulesSnapshot: source.rulesSnapshot,
      currentStage: isBeginnerPlanConfig(source.rulesSnapshot)
        ? source.rulesSnapshot.initialStage : source.currentStage,
      timeZone: source.timeZone,
      sharedFromPlanId: source.id,
      sharedFromUserId: source.userId,
    }).returning();

    // Reuse the duplicate copy loop verbatim (week id remap, isCompleted omitted => default false)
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
        // isAdjusted/adjustmentMetadata intentionally NOT copied
      }).returning();
      weekIdMap.set(srcWeek.id, newWeek.id);
    }
    const sourceWorkouts = await tx.select().from(planWorkouts)
      .where(inArray(planWorkouts.planWeekId, sourceWeeks.map((w) => w.id)));
    for (const srcWorkout of sourceWorkouts) {
      const newWeekId = weekIdMap.get(srcWorkout.planWeekId);
      if (!newWeekId) continue;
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
        // isCompleted omitted => false
      });
    }
    return newPlan.id;
  });
}
```

### Pattern 3: Exactly-once milestones via unique key + `ON CONFLICT DO NOTHING`
**What:** Compute candidate milestones from immutable history; insert with a deterministic key; the unique constraint is the arbiter.
**When to use:** RUN-03 (and any future "notify once" feature).
**Example:**
```typescript
// packages/backend/src/services/celebration.service.ts
await tx.insert(milestoneCelebrations).values({
  userId,
  kind: 'streak',
  milestoneKey: `streak:${threshold}`,   // stable per threshold => fires once, ever
  achievedOn: asOfDate,
  metadata: { streakDays: currentStreak },
}).onConflictDoNothing({
  target: [milestoneCelebrations.userId, milestoneCelebrations.kind, milestoneCelebrations.milestoneKey],
});

// PRs key on the winning log so each new record fires once, and edits to the same log never refire
milestoneKey: `pr:${bucket}:${log.id}`
```

### Anti-Patterns to Avoid
- **Copying `isCompleted` or linking to source workouts/logs.** A shared plan must carry zero progress and zero references to the source's logs; otherwise the recipient's dashboard/PRs inherit another user's data.
- **Writing anything to the source plan row.** No `updatedAt` bump, no `shareCount`, no status change. Immutability is proven by "the source is never in an UPDATE/INSERT target".
- **Archiving the recipient's active plan on share.** `duplicate` does this; a share must not, because the recipient did not initiate the action.
- **`GET /celebrations` returning rows it did not create.** Always `syncCelebrations` first, so a freshly logged run is reflected without a write-path hook.
- **Storing `targetRacePace` derived from `targetRaceTime`.** Keep the two independent; derive effective pace at read time so a later target-time edit doesn't silently rewrite a user-entered pace.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Streak computation | New gaps-and-islands SQL | `DashboardService.getRunningStreak` (add optional `windowDays`) | Already handles grace days (`GRACE_DAYS_PER_MONTH = 2`) and UTC date semantics; duplicating it guarantees drift |
| PR detection | New tolerance/aggregation logic | Same bucket definition as `DashboardService.getPersonalRecords` (`[5, 10, 21.1, 42.2]`, ±5%) | Dashboard already shows PRs; celebrations must agree with what the user sees |
| Eligibility filter | Ad-hoc `outcome <> 'skipped'` checks | The `eligibleActivity(userId)` predicate pattern from `dashboard.service.ts` | Keeps skipped/null/zero-distance logs out of every metric identically |
| Plan deep copy | New recursive copier | `PlanService.duplicate`'s week/workout copy loop | Proven in Phase 8 HTTP tests; preserves prescription JSON and unique constraints |
| Date arithmetic | Local-time `Date` math | `addDaysUtc` (plan.service), `getDefaultBeginnerStartDate`, `shiftUtcDate` helpers | The codebase is UTC-calendar throughout; local-time math causes DST/off-by-one bugs |
| Exactly-once state | "check then insert" | Unique index + `onConflictDoNothing` | Check-then-insert races under concurrent requests; the constraint is atomic |
| Idempotent mutation pattern | Custom retry logic | `RecommendationApplyService` idempotency-key pattern (if a share retry is needed) | Established in the codebase with request-hash mismatch handling |

## Runtime State Inventory

> This phase performs an additive database migration and changes what existing rows mean for new columns. Categories below are answered explicitly.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | `plans` rows (existing, all users) have no `target_race_time_seconds` / `shared_from_*`; `milestone_celebrations` is empty. No backfill is required because all new columns are nullable and celebrations are computed lazily from `workout_logs`. | Code edit only (no data migration). New columns default NULL. |
| Live service config | None. No external services, no n8n/Datadog/etc. Self-hosted Postgres only. | None — verified by reading `docker-compose.yml` (db/backend/web only). |
| OS-registered state | None. No schedulers, pm2, launchd, or systemd units in repo. | None — verified by repo scan. |
| Secrets/env vars | No new env vars. Existing `DATABASE_URL`, `JWT_SECRET` unchanged. | None. |
| Build artifacts / installed packages | No new packages. `packages/backend/dist` must be rebuilt for production images (`npm run build`); `migrations/schema.post-0004.json` is a checked-in artifact that must be regenerated from a real migrated PG17 database. | Rebuild dist; create new frozen schema snapshot; update `migration.integration.test.ts`. |
| Client-local state (mobile) | WatermelonDB `plans` table lacks the new columns. Official WatermelonDB sync docs: extra fields not present in the local schema "will be safely ignored". | No mobile schema bump required. Verify with a sync smoke check; add columns later only if mobile UI needs them. |

**Canonical question — after every file is updated, what runtime systems still hold stale state?** Nothing structural: the only runtime artifact is the production `dist/` build and the frozen schema snapshot, both regenerated during the phase.

## Common Pitfalls

### Pitfall 1: Migration manifest drift breaks CI's migration matrix
**What goes wrong:** `src/tests/migration.integration.test.ts` asserts `schemaDifferences(actual, POST_0003_SCHEMA) === []`, `Object.keys(actual.tables)).toHaveLength(15)`, and a 4-row ledger (`expectCanonicalLedger`). Adding migration 0004 changes all three.
**Why it happens:** The frozen snapshot is the contract for "fresh migrate produces exactly this shape".
**How to avoid:** In the same plan that adds 0004: (a) generate `migrations/schema.post-0004.json` from a real PG17 database after `db:migrate`, (b) rename the constant to `POST_0004_SCHEMA` and point it at the new file, (c) bump the table-count assertion to 16, (d) add `MIGRATIONS[4]` to `expectCanonicalLedger`.
**Warning signs:** `does not match frozen post-0003 schema` or `expected 15, received 16` in CI.

### Pitfall 2: `loadCanonicalSchema` hard-asserts 13 tables — do not "fix" it
**What goes wrong:** A tempting refactor is to update `schema-manifest.ts`'s 13-table assertion when tables are added.
**Why it happens:** The number looks like a stale count.
**How to avoid:** Leave it. It validates the **frozen post-0001 adoption baseline**, which must remain exactly 13 tables. New tables belong to migrations after 0001 and are covered by `schema.post-0004.json`.
**Warning signs:** `Frozen schema manifest must describe exactly 13 public tables` during `db:adopt`.

### Pitfall 3: `targetRacePace` is unvalidated and can 500 the read path
**What goes wrong:** `createPlanSchema`/`updatePlanSchema` accept `targetRacePace: z.string()` with no format check. `getWithSchedule` calls `calculateRacePacing`, which calls `parsePace`, which **throws** on a non-`M:SS/km` string. The throw is not an `AppError`, so the client gets a 500 on `GET /api/plans/:id`.
**Why it happens:** Validation was never tightened; docs even show `"5:00 /km"` (with a space) while the regex rejects it.
**How to avoid:** While adding `targetRaceTime`, validate both formats at write time with a zod `.refine()` using the same strict regex; normalize or reject with `400 VALIDATION_ERROR`. Never let a stored value be unparseable.
**Warning signs:** A plan that saves fine but cannot be opened.

### Pitfall 4: Web API client double-prefix (`/api/api/...`)
**What goes wrong:** `packages/web/src/api/client.ts` prepends `/api`; `Plans.tsx` lines ~611 and ~624 pass `/api/plans/...`. Pause/Resume/Duplicate/Restore currently 404.
**Why it happens:** Two conventions coexisted; most call sites use `/plans`, these two use `/api/plans`.
**How to avoid:** New Share/target-time calls must use `api.post(\`/plans/${id}/share\`, ...)`. Fix the two existing call sites in the same change (they are in the same component and directly adjacent to the new UI).
**Warning signs:** Network tab shows `/api/api/plans/...`.

### Pitfall 5: Sharing copies progress or cross-links the source
**What goes wrong:** Copying `isCompleted`, `isAdjusted`, `adjustmentMetadata`, `currentStage` (for beginner), `scheduleVersion`, or reusing week/workout ids makes the copy share state with the source or appear pre-completed.
**Why it happens:** A naive `insert ... select` copies every column.
**How to avoid:** Explicit column lists (as in Pattern 2). Assert in a test that the copy has zero completed workouts and `scheduleVersion = 1`, and that the source row + child counts are byte-identical before/after.

### Pitfall 6: Streak milestones beyond the 120-day window are invisible
**What goes wrong:** `getRunningStreak` filters `date >= CURRENT_DATE - INTERVAL '120 days'`. A 365-day milestone can never be detected.
**Why it happens:** The dashboard only needs a recent streak.
**How to avoid:** Add an optional `windowDays` parameter (default 120 to preserve dashboard behavior) and call with `400` from `celebration.service.ts`, or cap the milestone threshold list at ≤ 90 days. Document the choice.
**Warning signs:** A user with a 200-day streak never receives the 100-day celebration.

### Pitfall 7: `GET` that writes
**What goes wrong:** `syncCelebrations` inserts rows during a GET. If it is not idempotent, concurrent GETs duplicate rows or inflate counts.
**Why it happens:** Lazy computation is the simplest way to cover both HTTP and sync-created logs.
**How to avoid:** All inserts use `onConflictDoNothing` on the unique key; the function returns only rows with `seen_at IS NULL`; it never updates existing rows. Alternatively compute in `WorkoutLogService.createInTransaction`/`updateInTransaction` — but then sync and legacy backfill still need the lazy path, so lazy is preferred.

### Pitfall 8: PR tolerance buckets produce surprising "records"
**What goes wrong:** The ±5% tolerance means a 9.6 km run counts as a 10K PR, and the celebration claims a "10K record".
**Why it happens:** `getPersonalRecords` already uses tolerance to be forgiving.
**How to avoid:** Reuse the bucket definition for consistency but label celebrations with the bucket ("10K distance") rather than the exact run distance, and include the actual distance in metadata.

### Pitfall 9: Copying plans that reference a deleted template
**What goes wrong:** `plans.templateId` has `ON DELETE RESTRICT`; a share insert fails with a FK error if the template vanished.
**Why it happens:** Unlikely in practice (templates are seeded), but the failure surfaces as a 500.
**How to avoid:** Map `23503` to `409 TEMPLATE_UNAVAILABLE` in the share error path, mirroring `mapWorkoutLogDbError`'s approach.

## Code Examples

Verified patterns from the codebase (read in this session).

### Effective pace from target time (reuse `calculateRacePacing`)
```typescript
// packages/backend/src/services/plan.service.ts (getWithSchedule)
const distanceKm = Number(plan.template?.distanceKm ?? 0);
const effectivePace = plan.targetRacePace
  ?? (plan.targetRaceTimeSeconds && distanceKm > 0
      ? formatPace(Math.round(plan.targetRaceTimeSeconds / distanceKm), 'km')
      : null);

if (effectivePace && distanceKm > 0) {
  plan.raceDayPacing = calculateRacePacing(effectivePace, distanceKm);
}
plan.targetProjection = plan.targetRaceTimeSeconds
  ? compareProjection(projection.projectedSeconds, plan.targetRaceTimeSeconds)
  : null;
```
Source: existing `getWithSchedule` (plan.service.ts:165-171) + `calculateRacePacing` (pacing.service.ts:69).

### Strict duration parse/format (mirror `parsePace` discipline)
```typescript
// packages/backend/src/services/projection.service.ts
const DURATION_REGEX = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/; // [H:]M:SS

export function parseDuration(value: string): number {
  const match = DURATION_REGEX.exec(value.trim());
  if (!match) throw new Error(`Invalid duration: ${value}. Expected "H:MM:SS" or "MM:SS"`);
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (minutes > 59 || seconds > 59) throw new Error(`Invalid duration: ${value}`);
  return hours * 3600 + minutes * 60 + seconds;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}
```
Source: pattern mirrors `parsePace`/`formatPace` (pacing.service.ts:35-60), which uses a strict regex explicitly to avoid ReDoS (threat T-09-02-01).

### Zod schema additions
```typescript
// packages/backend/src/config/schemas.ts
const RACE_TIME_REGEX = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/;
const PACE_REGEX = /^\d+:\d{2}\/(km|mi)$/;

const raceTimeField = z.string().trim().regex(RACE_TIME_REGEX, 'Use H:MM:SS or MM:SS');
const racePaceField = z.string().trim().regex(PACE_REGEX, 'Use M:SS/km or M:SS/mi');

export const createPlanSchema = z.object({
  // ...existing fields
  targetRacePace: racePaceField.optional(),
  targetRaceTime: raceTimeField.optional(),
});

export const sharePlanSchema = z.object({
  recipientEmail: z.string().email(),
}).strict();
```

### Celebration response contract
```typescript
// GET /api/celebrations
{
  "data": {
    "pending": [
      { "id": "uuid", "kind": "personal_record", "milestoneKey": "pr:5k:<logId>",
        "achievedOn": "2026-12-01",
        "title": "New 5K personal record",
        "detail": "24:12 (4:50/km)",
        "metadata": { "bucket": 5, "distanceKm": 5.02, "durationSeconds": 1452 } },
      { "id": "uuid", "kind": "streak", "milestoneKey": "streak:7",
        "achievedOn": "2026-12-01",
        "title": "7-day running streak",
        "detail": "Keep it going", "metadata": { "streakDays": 7 } }
    ]
  },
  "error": null
}
```
`POST /api/celebrations/:id/seen` → `{ "data": { "id": "...", "seenAt": "..." }, "error": null }`, `404 CELEBRATION_NOT_FOUND` when the id is missing or owned by another user.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `targetRacePace` only | Add `targetRaceTime` as a first-class goal; derive effective pace | Phase 10 | Users think in finish times, not pace; the server can still reuse `calculateRacePacing` |
| `duplicate` only (self-copy) | `share` to another user with provenance | Phase 10 | Same copy machinery, plus recipient lookup and reset semantics |
| Dashboard-only PR display | PR + streak milestone celebrations with seen state | Phase 10 | Requires a persisted milestone ledger to guarantee exactly-once |
| Post-0003 frozen schema | Post-0004 frozen schema | Phase 10 | Migration matrix must be extended |

**Deprecated/outdated:**
- None. All existing endpoints remain valid; changes are additive.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Sharing by exact email is acceptable and sufficient (no user search endpoint exists for non-admins) | RUN-02 design | UX friction; users must know the exact email. Mitigation: also accept `recipientUserId`, or scope to accepted friends. |
| A2 | A shared copy should be created with `status: 'paused'` | Pattern 2 | Recipient may not notice the plan. Alternative: `active` only when the recipient has no active plan. |
| A3 | PR celebration fires only on **improvement over a prior best**, not on the first run at a distance | RUN-03 design | First-time PRs get no celebration. Alternative: also fire `pr:first:<bucket>` once. |
| A4 | Streak thresholds are `[3, 7, 14, 30, 60, 90]` (≤ 120-day query window) unless the window is extended | RUN-03 design | Long-streak users never see 100/365-day milestones. |
| A5 | Lazy `syncCelebrations` on `GET /celebrations` is acceptable | Pattern 3 | A GET performs writes; if proxied/cached this can be surprising. |
| A6 | No rate limiting exists in the app; share abuse is mitigated only by exact-match lookup + generic errors | Security Domain | A determined user could probe emails by observing 404 vs 201. |
| A7 | Mobile parity is out of scope; WatermelonDB safely ignores new pulled columns | Runtime State Inventory | If wrong, mobile sync throws. Verified against official WatermelonDB docs (extra fields are ignored). |
| A8 | `target_race_time_seconds` as `integer` is the right storage type | Standard Stack | None significant; display formatting handles the rest. |
| A9 | Riegel exponent 1.06 is the appropriate projection model | Pattern 1 | Over/under-predicts for very long races or very short benchmarks; the sufficiency gate limits extrapolation. |

## Open Questions (RESOLVED)

1. **Should sharing require an accept step? — RESOLVED: No accept step in Phase 10.**
   - Decision: `POST /plans/:id/share` creates the copy immediately as `status='paused'` owned by the recipient. Recipient can delete it. Acceptance/notification flow deferred.
   - Rationale: satisfies RUN-02 independent-copy requirement with minimal surface area; paused prevents silent active-plan archiving.

2. **Recipient identifier: email or user id or friend? — RESOLVED: exact email.**
   - Decision: `sharePlanSchema` requires `recipientEmail` as `z.string().trim().email()` (exact, case-insensitive lookup). Unknown recipient → 404 `RECIPIENT_NOT_FOUND`; self-share → 400 `CANNOT_SHARE_WITH_SELF`. No user-search endpoint added.
   - Rationale: no social graph in scope; deterministic and testable; generic error limits enumeration.

3. **Where does the target-time input live — create form, edit form, or both? — RESOLVED: both create and edit, plan detail/settings.**
   - Decision: expose target race time in both create and edit flows near target pace; changing target time is non-schedule-relevant (no `scheduleVersion` bump, no `plan_revisions` row). Projection panel renders in plan detail per `10-UI-SPEC.md` §1.
   - Rationale: co-located with target pace; avoids surprising schedule regeneration.

4. **Should projection be shown for beginner plans? — RESOLVED: yes, all tiers.**
   - Decision: allow `targetRaceTimeSeconds` for all tiers. Derive effective pace at read time for pacing guidance regardless of tier; projection uses completed logs only and returns explicit insufficiency gates when evidence is thin.
   - Rationale: a time goal is meaningful for beginners; insufficient-data states prevent guessing.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Backend/web build + tests | ✓ | v22.23.1 | — |
| npm | Workspace scripts | ✓ | 10.9.8 | — |
| Docker | Running PG17 for migration integration tests | ✓ | 29.6.0 | — |
| Local PostgreSQL / `psql` / `pg_isready` | `RUN_DB_TESTS=1` migration matrix | ✗ | — | Use `docker compose up db` or rely on CI's `postgres:17-alpine` service |
| Drizzle Kit | `npm run db:generate` | ✓ (devDependency) | ^0.31.10 | — |

**Missing dependencies with no fallback:**
- None blocking. Migration integration tests need a PG17 instance; CI provides it, and locally `docker compose up db` satisfies it.

**Missing dependencies with fallback:**
- Local `psql`/`pg_isready` absent → use Docker, or run only non-DB tests (`npx vitest run` skips `describeDatabase` unless `RUN_DB_TESTS=1`).

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.1.10 |
| Config file | `packages/backend/vitest.config.ts` (`singleThread: true`, 30s timeouts) |
| Quick run command | `npm run test -w packages/backend -- --run src/tests/<file>` |
| Full suite command | `npm run test -w packages/backend` |
| Migration matrix (needs DB) | `RUN_DB_TESTS=1 DATABASE_URL=... npx vitest run src/tests/migration.integration.test.ts` |
| Web verification | `npm run typecheck -w packages/web && npm run build -w packages/web` (no web test runner exists) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| RUN-01 | `parseDuration`/`formatDuration` round-trip and reject malformed input | Unit | `npx vitest run src/tests/projection.test.ts -t "duration"` | ❌ Wave 0 |
| RUN-01 | `projectFinishTime` returns `NO_RECENT_RUNS` with no logs | Unit | `npx vitest run src/tests/projection.test.ts -t "no recent"` | ❌ Wave 0 |
| RUN-01 | `projectFinishTime` returns `INSUFFICIENT_RUNS` with one log | Unit | `npx vitest run src/tests/projection.test.ts -t "insufficient"` | ❌ Wave 0 |
| RUN-01 | `projectFinishTime` returns `NO_LONG_ENOUGH_RUN` when benchmark < 50% of race distance | Unit | `npx vitest run src/tests/projection.test.ts -t "coverage"` | ❌ Wave 0 |
| RUN-01 | Riegel projection matches `T1*(D2/D1)^1.06` exactly (deterministic, pinned `asOfDate`) | Unit | `npx vitest run src/tests/projection.test.ts -t "riegel"` | ❌ Wave 0 |
| RUN-01 | `compareProjection` yields `ahead`/`on_target`/`behind` and signed delta | Unit | `npx vitest run src/tests/projection.test.ts -t "compare"` | ❌ Wave 0 |
| RUN-01 | `POST /plans` and `PUT /plans/:id` reject invalid `targetRaceTime` with 400 | HTTP (mocked service) | `npx vitest run src/tests/plan.test.ts -t "target race time"` | ✅ extend |
| RUN-01 | `GET /plans/:id/projection` requires auth and returns projection | HTTP (mocked service) | `npx vitest run src/tests/plan.test.ts -t "projection"` | ✅ extend |
| RUN-02 | `PlanService.share` copies plan/weeks/workouts and resets progress | Unit (mocked tx) | `npx vitest run src/tests/plan-share.test.ts` | ❌ Wave 0 |
| RUN-02 | Share never writes to the source plan (assert no UPDATE on source) | Unit (mocked tx) | `npx vitest run src/tests/plan-share.test.ts -t "immutable"` | ❌ Wave 0 |
| RUN-02 | Share with unknown/disabled email → 404 `RECIPIENT_NOT_FOUND`; self → 400 | Unit | `npx vitest run src/tests/plan-share.test.ts -t "recipient"` | ❌ Wave 0 |
| RUN-02 | `POST /plans/:id/share` unauthenticated → 401; non-owner → 404 | HTTP (mocked service) | `npx vitest run src/tests/plan-share-routes.test.ts` | ❌ Wave 0 |
| RUN-03 | PR detection: improvement creates `pr:<bucket>:<logId>`; repeat call inserts nothing | Unit (mocked db) | `npx vitest run src/tests/celebration.test.ts -t "personal record"` | ❌ Wave 0 |
| RUN-03 | Streak thresholds create `streak:<n>` rows once; second call returns none | Unit (mocked db) | `npx vitest run src/tests/celebration.test.ts -t "streak"` | ❌ Wave 0 |
| RUN-03 | `GET /celebrations` returns only unseen; `POST /:id/seen` marks and 404s for other users | HTTP (mocked service) | `npx vitest run src/tests/celebration-routes.test.ts` | ❌ Wave 0 |
| RUN-03 | Migration adds `milestone_celebrations` with unique constraint | Integration (DB) | `RUN_DB_TESTS=1 npx vitest run src/tests/migration.integration.test.ts -t "fresh"` | ✅ extend |
| REG-01 | Existing plan suite (create/update/duplicate/delete) unchanged | HTTP/Unit | `npx vitest run src/tests/plan.test.ts src/tests/plan-service-update.test.ts src/tests/plan-service-delete.test.ts` | ✅ |
| REG-02 | Dashboard PR/streak outputs unchanged | Unit | `npx vitest run src/tests/dashboard.test.ts src/tests/dashboard-exclusions.test.ts` | ✅ |
| REG-03 | Migration matrix green after 0004 (fresh/legacy/adoption/drift/no-op) | Integration (DB) | `RUN_DB_TESTS=1 npx vitest run src/tests/migration.integration.test.ts` | ✅ extend |
| REG-04 | Web compiles with new UI | Build | `npm run typecheck -w packages/web && npm run build -w packages/web` | ✅ |

### Sampling Rate
- **Per task commit:** the specific new/edited test file, e.g. `npx vitest run src/tests/projection.test.ts`.
- **Per wave merge:** `npm run test -w packages/backend` (full suite).
- **Phase gate:** full suite + `RUN_DB_TESTS=1` migration file + `npm run typecheck -w packages/web && npm run build -w packages/web` green before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `packages/backend/src/tests/projection.test.ts` — RUN-01 math + sufficiency gates
- [ ] `packages/backend/src/tests/plan-share.test.ts` — RUN-02 service behavior with mocked transaction
- [ ] `packages/backend/src/tests/plan-share-routes.test.ts` — RUN-02 HTTP/auth/IDOR
- [ ] `packages/backend/src/tests/celebration.test.ts` — RUN-03 idempotency
- [ ] `packages/backend/src/tests/celebration-routes.test.ts` — RUN-03 HTTP/auth/ownership
- [ ] `migrations/schema.post-0004.json` — frozen post-migration schema (generated from a real PG17 DB)
- [ ] Update `src/tests/migration.integration.test.ts`: `POST_0004_SCHEMA`, table count 16, ledger 5 rows
- [ ] Framework install: none needed (Vitest configured; web has no test runner and the phase does not add one)

## Security Domain

> `workflow.nyquist_validation` is `true` and no `security_enforcement: false` is set, so this section is required.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no (new) | Existing JWT `authenticate` middleware already gates all plan/celebration routes |
| V3 Session Management | no (new) | Existing refresh-token flow unchanged |
| V4 Access Control | yes | Ownership is a `WHERE` clause (`and(eq(plans.id, planId), eq(plans.userId, userId))`) on every plan read/write; celebrations are filtered by `userId`; share requires source ownership and an active recipient |
| V5 Input Validation | yes | Zod `.strict()` schemas for `sharePlanSchema`; strict regex for race time and pace; reject unknown fields |
| V6 Cryptography | no (new) | No new secrets or hashing; do not hand-roll anything |
| V7 Error Handling & Logging | yes | Use `AppError` codes (`PLAN_NOT_FOUND`, `RECIPIENT_NOT_FOUND`, `CANNOT_SHARE_WITH_SELF`, `CELEBRATION_NOT_FOUND`); never echo the looked-up email |
| V8 Data Protection | yes | A shared copy must contain no recipient-unrelated personal data (no logs, no notes, no heart-rate fields) |

### Known Threat Patterns for Express + Drizzle + Postgres

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| IDOR on `POST /plans/:id/share` (share someone else's plan) | Elevation of privilege | Ownership predicate in the source SELECT; non-owner receives the same 404 as a missing plan |
| Plan enumeration via share errors | Information disclosure | Generic `RECIPIENT_NOT_FOUND`; never return the resolved email or name of an inactive user |
| Cross-tenant data leak in the copy | Information disclosure | Explicit column allowlist when copying; never copy `workout_logs`, `notes`, `routeName`, `shoes`, `heartRate*` |
| Celebration replay / duplicate firing | Tampering | `UNIQUE(user_id, kind, milestone_key)` + `onConflictDoNothing`; `seen_at` is monotonic (set once) |
| Celebration IDOR (`POST /celebrations/:id/seen` for another user) | Elevation of privilege | `UPDATE ... WHERE id = ? AND user_id = ?`; 404 when zero rows |
| Mass assignment on plan update | Tampering | Zod `.strict()`; `PlanService.update` uses an explicit field allowlist |
| Unbounded share amplification (spam a user's plan list) | Denial of service | Max plan size is bounded by schema (`durationWeeks ≤ 52`, `daysPerWeek ≤ 7` → ≤ 364 workouts); optionally add a per-user share-per-day count check if UAT shows abuse |
| SQL injection | Tampering | Drizzle parameterized queries; raw SQL only for the existing streak CTE with bound params |
| ReDoS in time/pace parsing | Denial of service | Anchor + bounded quantifiers (`\d{1,2}`), exactly like `parsePace`'s documented mitigation |

## Sources

### Primary (HIGH confidence)
- `packages/backend/src/services/plan.service.ts` — `create`, `getWithSchedule`, `duplicate`, `regenerateFutureSchedule`, generator dispatch (read in full)
- `packages/backend/src/services/pacing.service.ts` — `parsePace`, `formatPace`, `calculateRacePacing` (read in full)
- `packages/backend/src/services/dashboard.service.ts` — `eligibleActivity`, `getPersonalRecords`, `getRunningStreak` (read in full)
- `packages/backend/src/services/workout-log.service.ts` — validation, `createInTransaction`/`updateInTransaction`, `mapWorkoutLogDbError`
- `packages/backend/src/db/schema/{plans,plan-weeks,plan-workouts,workout-logs,users,plan-safety-locks,plan-revisions}.ts`
- `packages/backend/src/tests/migration.integration.test.ts` + `migrations/schema.post-0003.json` — exact schema-freeze contract
- `packages/backend/src/db/migration-files.ts`, `src/db/schema-manifest.ts` — frozen 0000/0001 hashes, 13-table assertion, ledger matching
- `.github/workflows/ci.yml` — CI runs `npx vitest run`, `RUN_DB_TESTS=1` migration matrix, verification-report gate
- `packages/web/src/api/client.ts`, `src/pages/Plans.tsx`, `src/pages/Dashboard.tsx` — API prefix convention, plan actions, PR rendering
- `packages/mobile/src/db/schema.ts`, `src/db/sync.ts`
- Context7 `/nozbe/watermelondb` — "Returned raw records MAY contain fields (columns) that are not yet present in the local app... They will be safely ignored."

### Secondary (MEDIUM confidence)
- Riegel race-time formula `T2 = T1 × (D2/D1)^1.06` — corroborated by multiple independent running-tools sources (paicer.app, runnerscalc.com, getkuta.com, the-scientists-notebook.com, yearroundrunning.com). No single official governing-body document was retrieved, so the exponent is treated as a well-established convention rather than a spec.

### Tertiary (LOW confidence)
- None. No claim in this document rests on an unverified single source.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new packages; all versions read from `package.json`.
- Architecture: HIGH — every recommended pattern is an extension of code read in this session (`duplicate` copy loop, `getWithSchedule` attachment, `RecommendationApplyService` idempotency, `DashboardService` aggregates).
- Migration procedure: HIGH — the freeze/ledger contract is explicit in tests and CI; the only manual artifact (`schema.post-0004.json`) is called out as a required task.
- Pitfalls: HIGH for codebase-specific ones (double prefix, unvalidated pace, schema freeze, 120-day window); MEDIUM for projection heuristics (design choices, tagged in the Assumptions Log).
- Projection model: MEDIUM — Riegel is widely used but sourced from secondary references; sufficiency thresholds are recommendations, not standards.

**Research date:** 2026-12-01
**Valid until:** 2027-01-15 (30+ days; the stack is stable and the repo is self-contained)
