---
phase: 10-runner-depth
reviewed: 2026-12-02T08:48:17Z
depth: standard
files_reviewed: 26
files_reviewed_list:
  - packages/backend/migrations/0004_open_kid_colt.sql
  - packages/backend/src/config/schemas.ts
  - packages/backend/src/controllers/celebration.controller.ts
  - packages/backend/src/controllers/plan.controller.ts
  - packages/backend/src/db/schema/index.ts
  - packages/backend/src/db/schema/milestone-celebrations.ts
  - packages/backend/src/db/schema/plans.ts
  - packages/backend/src/db/schema/relations.ts
  - packages/backend/src/routes/celebration.routes.ts
  - packages/backend/src/routes/index.ts
  - packages/backend/src/routes/plan.routes.ts
  - packages/backend/src/services/celebration.service.ts
  - packages/backend/src/services/dashboard.service.ts
  - packages/backend/src/services/plan.service.ts
  - packages/backend/src/services/projection.service.ts
  - packages/backend/src/tests/celebration-routes.test.ts
  - packages/backend/src/tests/celebration.test.ts
  - packages/backend/src/tests/migration.integration.test.ts
  - packages/backend/src/tests/plan-share-routes.test.ts
  - packages/backend/src/tests/plan-share.test.ts
  - packages/backend/src/tests/plan.test.ts
  - packages/backend/src/tests/projection.test.ts
  - packages/web/src/components/MilestoneCelebrationStack.tsx
  - packages/web/src/index.css
  - packages/web/src/pages/Dashboard.tsx
  - packages/web/src/pages/Plans.tsx
findings:
  critical: 1
  warning: 9
  info: 7
  total: 17
status: issues_found
---

# Phase 10: Code Review Report

**Reviewed:** 2026-12-02T08:48:17Z
**Depth:** standard
**Files Reviewed:** 26 (19 source files at full depth; 7 test files scanned for reliability only)
**Status:** issues_found

## Summary

Scope was the source changed by plans 10-01..10-05 (`git diff 40f2469..HEAD`, planning artifacts and generated migration metadata excluded from code review). The data layer, projection engine, share flow, celebration ledger and the Plans/Dashboard UI were read in full, and the changed call sites were traced into `pacing.service`, `dashboard.service`, `auth.service` and the route/error middleware. `npx tsc --noEmit` in `packages/backend` exits 0, so the findings below are behavioural and security findings, not type failures.

The two new read/write surfaces are correctly owner-scoped: `GET /plans/:id/projection` and `POST /celebrations/:id/seen` both put `user_id` in the predicate, and `POST /plans/:id/share` reads the source through an ownership-scoped `WHERE` and never writes to it — source-plan immutability holds (only reads of `plans`/`plan_weeks`/`plan_workouts` occur inside the transaction). The celebration ledger's `onConflictDoNothing` target matches the `milestone_celebrations_user_kind_key_unique` constraint in `0004_open_kid_colt.sql`, so the "exactly once" insert path is sound; the remaining defects are in *which* milestone key is computed (non-deterministic and semantically wrong in one ordering), not in the conflict handling.

The highest-risk finding is in recipient resolution for plan sharing: the lookup is case-insensitive against a case-sensitive `UNIQUE(email)` column with no deterministic ordering, so a share can be delivered to a different account than the sharer named. Other notable gaps are a "Shared by {name}" UI state the backend can never satisfy, duplicate DOM ids introduced by reusing the action row, and no way to clear a target race time once set.

All reviewed test files assert real behaviour (no empty suites, no `.only`, no swallowed assertions). No hardcoded secrets, no `eval`/`innerHTML`, no string-concatenated SQL, and no unsafe deserialization were found in the changed code.

## Narrative Findings (AI reviewer)

**Critical (1)**

### CR-01: Case-insensitive recipient lookup can deliver a shared plan to the wrong account

**File:** `packages/backend/src/services/plan.service.ts:520-527`
**Issue:** The share lookup is
`lower(${users.email}) = lower(${input.recipientEmail}) ... .limit(1)`.
`users.email` is `text NOT NULL UNIQUE` (case-**sensitive**, `migrations/0000_fair_tinkerer.sql:8`) and `AuthService.register` stores the address verbatim (`services/auth.service.ts:43`). Two accounts can therefore exist as `victim@example.com` and `Victim@Example.com`. When both exist, the predicate matches two rows, `.limit(1)` has no `ORDER BY`, and PostgreSQL is free to return either row — so a share addressed to `victim@example.com` can be delivered into the account of whoever registered a case variant, and the intended recipient silently receives nothing. The response is a normal `201`, so neither party sees an error. Shared payload includes the plan name, structure, target race time, `shared_from_user_id` and `shared_from_plan_id`, so this is misdelivery of user data to an unintended account.
**Fix:** Normalise on write and match deterministically. Minimally, make the recipient predicate exact against a normalised value and pin the row:

```ts
// config/schemas.ts
const recipientEmail = z.string().trim().toLowerCase().email();

// plan.service.ts
const [recipient] = await tx.select({ id: users.id }).from(users)
  .where(and(eq(users.email, input.recipientEmail), eq(users.isActive, true)))
  .orderBy(users.createdAt, users.id)
  .limit(1);
// plus a migration: CREATE UNIQUE INDEX users_email_lower_unique ON users (lower(email));
```

If a `lower(email)` index is added, keep the `lower()` predicate and add `ORDER BY users.created_at, users.id` so the choice is deterministic and the constraint makes duplicates impossible.

**Warnings (9)**

### WR-01: A first-ever bucket record is celebrated as a "new PR" when a later run is slower

**File:** `packages/backend/src/services/celebration.service.ts:82-96`
**Issue:** "Improvement only" is implemented as "the bucket has at least two rows" (`rows.length < 2` → skip), then the fastest row is celebrated. That does not test improvement. Sequence: run A (5 km, fast — first sync, one row, no celebration), run B (5 km, slower). Now the query returns `[A, B]`, `best = A`, and the service inserts `pr:5k:<A.id>` — a "New 5K personal record" toast for the user's *first* run, which beat nothing. This contradicts the stated rule in `10-04-SUMMARY.md` ("a first-ever record is not celebrated") and the feature's own comment on line 84. The mirror case (B faster than A) works correctly, which is why the current tests pass.
**Fix:** Compare the winner against the best *older* log rather than counting rows — e.g. select the best row, then the best row with `date < best.date` (no `limit 2`), and only insert when `bestPace < priorBestPace`:

```ts
const priorBest = await db.select({ pace: sql<number>`...` })
  .from(workoutLogs)
  .where(and(eligibleActivity(userId), bucketRange, lt(workoutLogs.date, best.date)))
  .orderBy(paceExpr).limit(1);
if (!priorBest.length || bestPaceSeconds >= priorBest[0].pace) continue;
```

### WR-02: PR "winning log" is non-deterministic on tied pace and date, breaking exactly-once

**File:** `packages/backend/src/services/celebration.service.ts:76-96`
**Issue:** `ORDER BY duration_minutes / distance_km, date LIMIT 2` has no id tie-break, and the milestone key embeds `best.id`. Two logs with identical pace **and** identical date are interchangeable in the result set, so `rows[0]` can differ between requests. Each distinct winner produces a distinct `milestone_key`, and `onConflictDoNothing` cannot suppress them — the user gets two (or more) "New 5K personal record" rows for the same tie, and the toast content flaps. `projection.service.ts:158-164` already gets this right with an explicit `a.id.localeCompare(b.id)` tie-break.
**Fix:** Add the id to the ordering so the winner is stable:

```ts
.orderBy(
  sql`${workoutLogs.durationMinutes}::numeric / NULLIF(${workoutLogs.distanceKm}::numeric, 0)`,
  workoutLogs.date,
  workoutLogs.id,
)
```

### WR-03: `Shared by {name}` provenance can never render — backend never returns `sharedFromUser`

**File:** `packages/backend/src/services/plan.service.ts:147-152` (consumer `packages/web/src/pages/Plans.tsx:1487-1494`)
**Issue:** The plans list is `db.select().from(plans)` and `plansRelations` (`db/schema/relations.ts:19-27`) defines only `template`, `weeks`, `safetyLocks`, `revisions` — there is no `sharedFromUser` relation, and `listByUser` does not join `users`. The client declares `sharedFromUser?: { name: string | null } | null` and renders `Shared by ${plan.sharedFromUser.name}` when present. Since the field is never populated, the "Shared by {name}" state required by `10-UI-SPEC.md:311` is dead code: every shared plan shows "Shared with you" even when the sharer has a name.
**Fix:** Add the relation and join it, or resolve the name in `listByUser`:

```ts
// relations.ts
sharedFromUser: one(users, { fields: [plans.sharedFromUserId], references: [users.id] }),

// plan.service.ts
return db.query.plans.findMany({
  where: eq(plans.userId, userId),
  orderBy: [plans.createdAt],
  with: { sharedFromUser: { columns: { name: true } } },
});
```

### WR-04: Duplicate DOM ids for the Share trigger; focus restoration targets the wrong control

**File:** `packages/web/src/pages/Plans.tsx:1306` (rendered at `1439` and `1502`), focus restore at `1059`
**Issue:** `renderPlanActions` sets `id={`share-plan-${plan.id}`}` and is rendered twice for the active plan — once in the active card (`1439`) and once in the "All plans" list (`1502`), because `allPlans` includes the active plan. Two elements therefore share an id, which is invalid HTML and makes `document.getElementById` return the first in document order. `closeSharePanel` (`1059`) uses that id to return focus, so opening the panel from the list row and closing it moves focus to the active-card button instead of the trigger, and screen-reader `aria-expanded` is reported from two controls.
**Fix:** Scope the id to the render location, or drop ids and keep refs:

```tsx
<button ref={(el) => { shareTriggers.current.set(plan.id, el); }} ... />
// closeSharePanel: shareTriggers.current.get(triggerId)?.focus();
```

and pass a `variant`/`scope` prop to `renderPlanActions` so the two rows do not emit the same id.

### WR-05: A target race time can never be cleared once set

**File:** `packages/backend/src/services/plan.service.ts:311` (schema `packages/backend/src/config/schemas.ts:85`)
**Issue:** `if (input.targetRaceTime !== undefined) fieldsToUpdate.targetRaceTimeSeconds = parseDuration(...)` treats `undefined` as "unchanged", and `updatePlanSchema` only accepts a *string*. There is no route to set the column back to `NULL`: an empty string fails `raceTimeField`, `null` fails the type. The UI has the same dead end (`Plans.tsx:1983` sends `editTargetRaceTime.trim() || undefined`). A user who sets a goal can never remove it, and the Race-goal panel stays in "projection" mode forever.
**Fix:** Accept `null` (or `''` → `null`) explicitly:

```ts
// schemas.ts
targetRaceTime: raceTimeField.nullable().optional(),   // null clears
// plan.service.ts
if (input.targetRaceTime !== undefined) {
  fieldsToUpdate.targetRaceTimeSeconds =
    input.targetRaceTime === null ? null : parseDuration(input.targetRaceTime);
}
```

### WR-06: "Edit plan" opens with every field except target time blank

**File:** `packages/web/src/pages/Plans.tsx:1021-1029` (inputs at `2005-2065`)
**Issue:** `openEditPanel` sets `editPlanId`, `editTargetRaceTime` and the panel flags, but never seeds `editName`, `editRaceDate`, `editDaysPerWeek`, `editDurationWeeks`. Those setters are only called from `onChange` (verified: no other writer in the file). Opening Edit therefore shows empty name/date/frequency/duration inputs, and submitting only sends `targetRaceTime` because the other values serialise to `undefined`. This predates phase 10, but the phase routes users here as the *only* path to set a target time on an existing plan (`RaceGoalPanel.onSetTarget`), so the new feature inherits the trap and any user who thinks they are "editing the plan" silently changes nothing.
**Fix:** Seed all edit fields in `openEditPanel`:

```ts
setEditName(plan.name ?? '');
setEditRaceDate(plan.raceDate ?? '');
setEditDaysPerWeek(plan.daysPerWeek ? String(plan.daysPerWeek) : '');
setEditDurationWeeks(plan.durationWeeks ? String(plan.durationWeeks) : '');
```

### WR-07: Share has no throttle or duplicate guard and doubles as an account-enumeration oracle

**File:** `packages/backend/src/services/plan.service.ts:510-530`
**Issue:** Any authenticated user may POST `/plans/:id/share` repeatedly to any address. There is no rate limiter anywhere in the backend (grep for `rateLimit` returns nothing) and no per-recipient cap. Each accepted share writes one `plans` row plus every `plan_weeks` and `plan_workouts` row of the source (12-week advanced plan ≈ 12 + ~60 rows), all inside the recipient's account, with no consent or block list. The response also distinguishes `404 RECIPIENT_NOT_FOUND` from `201`, so the endpoint answers "does this email have a Cadence account?" for arbitrary addresses — contradicting the "generic 404 (no enumeration)" claim in `10-03-SUMMARY.md`. The UI copy on failure ("No Cadence account uses that email") confirms the oracle.
**Fix:** Rate-limit the route (`express-rate-limit`, e.g. 10 shares/hour/user) and reject an identical `(sharer, plan, recipient)` share that is already pending or accepted; keep the enumeration trade-off explicit in the threat model or drop the distinct code.

### WR-08: `GET /api/celebrations` mutates the database

**File:** `packages/backend/src/services/celebration.service.ts:136-144`, controller `controllers/celebration.controller.ts:6-9`
**Issue:** `listPending` → `syncCelebrations` performs up to four `INSERT`s plus a streak scan on a GET. HTTP GET is defined as safe/idempotent-safe, so any prefetch, crawler, or retry can trigger writes; the response also becomes non-cacheable and side-effecting by definition. The inserts are idempotent (unique key), so this is not data loss, but it makes the read path depend on write availability and hides a write behind an authorisation surface that was reviewed as read-only.
**Fix:** Move the sync to a `POST /api/celebrations/sync` (or to the write path that creates the workout log) and keep `GET /api/celebrations` a pure read. If it must stay, document it and add a short-lived per-user guard so repeat loads do not re-run four scans.

### WR-09: "N-day running streak" is emitted for runs that were not consecutive

**File:** `packages/backend/src/services/celebration.service.ts:110-124`, metric at `packages/backend/src/services/dashboard.service.ts:107-140`
**Issue:** `syncStreak` titles the celebration `${threshold}-day running streak`, but the value comes from `getRunningStreak`, whose grace-day merge (`GRACE_DAYS_PER_MONTH = 2`) adds gap days into the count. Runs on days 1, 3 and 5 return `3`, and the service then writes "3-day running streak" for three runs across five days. The dashboard tolerates this under the fuzzier label "current streak"; the celebration copy asserts consecutive days, which is false for a grace-merged count.
**Fix:** Either compute a strict consecutive-day count for celebrations (`MAX(active_date) - MIN(active_date) + 1 = COUNT(*)` per island, no grace merge), or reword the title to match the metric (e.g. "7 runs in your streak window") and keep the threshold list aligned.

**Info (7)**

### IN-01: Malformed UUID path params return 500 instead of 404

**File:** `packages/backend/src/routes/celebration.routes.ts:9`, `packages/backend/src/routes/plan.routes.ts:13`
**Issue:** `req.params.id` is passed straight to a `uuid` predicate. `/api/celebrations/abc/seen` reaches Postgres, raises `22P02 invalid input syntax for type uuid`, and `errorHandler` returns `500 INTERNAL_ERROR` plus a `console.error`. This matches the pre-existing pattern on every other `/:id` route, so it is consistency debt rather than a regression, but the two new endpoints inherit it.
**Fix:** Validate path params with Zod (`z.string().uuid()`) and return `400`/`404` before touching the DB.

### IN-02: Edit-panel target time has no client validation; server 400 surfaces as a generic message

**File:** `packages/web/src/pages/Plans.tsx:1978-2008`
**Issue:** The create form validates with `TARGET_RACE_TIME_PATTERN` and renders a field error, but the edit form sends `targetRaceTime` unvalidated and the catch prints `err.message`, which for a Zod failure is the generic `"Invalid request data"`. The user gets no indication of the accepted format.
**Fix:** Reuse `TARGET_RACE_TIME_PATTERN` in the edit submit and render `styles.fieldError` under `#edit-target-race-time`; fall back to the server `VALIDATION_ERROR` code the same way the share panel does.

### IN-03: Dead null checks left in the new code

**File:** `packages/backend/src/services/celebration.service.ts:88`, `packages/backend/src/services/plan.service.ts:239-241`
**Issue:** `if (best.distanceKm === null) continue;` is unreachable (the query filters `gt(distanceKm, '0')`); `isNotNull(workoutLogs.durationMinutes)` and the `filter((log) => log.durationMinutes !== null)` guard are dead because `duration_minutes` is `integer NOT NULL`. The redundant filter also forces a `typeof log` type predicate that adds noise without narrowing anything.
**Fix:** Drop the null guards and the `filter`, and map directly; keep the `Number()` conversion for the `decimal` column.

### IN-04: Recipient sees the sharer's internal user id

**File:** `packages/backend/src/services/plan.service.ts:147-152` (consumed at `packages/web/src/pages/Plans.tsx:1487`)
**Issue:** `listByUser` returns full rows, so `shared_from_user_id` reaches the recipient. Only the boolean "this plan was shared" is needed client-side; the raw UUID is unnecessary internal-identifier exposure.
**Fix:** Select explicit columns for the list projection (dropping `sharedFromUserId`) or expose a boolean/name instead.

### IN-05: `0:00` is an accepted target time but is treated as "no target"

**File:** `packages/backend/src/config/schemas.ts:86`, `packages/backend/src/services/plan.service.ts:131,191`
**Issue:** `RACE_TIME_REGEX` accepts `"0:00"`, `parseDuration` stores `0`, and every consumer uses a truthiness check (`input.targetRaceTime ? ... : null`, `plan.targetRaceTimeSeconds ? ...`). The plan then has a target row that the service ignores and the UI reports as "No target time yet" (`Plans.tsx:856`).
**Fix:** Reject non-positive durations at the boundary (`parseDuration` should throw for `0`, or the schema should require at least one non-zero component).

### IN-06: Duration formatting and the race-time format are duplicated across the boundary

**File:** `packages/backend/src/services/projection.service.ts:92-100`, `packages/web/src/pages/Plans.tsx:730-736,733-735`
**Issue:** `formatDuration` and `formatDurationSeconds` implement the same `H:MM:SS`/`M:SS` rule twice, and `RACE_TIME_REGEX`/`TARGET_RACE_TIME_PATTERN` encode the same grammar twice with different constructs. They agree today; drift would put the client and server out of sync (e.g. a format the server accepts being flagged client-side, or vice versa).
**Fix:** Keep the server as the formatter (the API already returns `targetRaceTime` as a string) and have the client render it; for validation, accept the server `VALIDATION_ERROR` as the source of truth or share one pattern constant in a common package.

### IN-07: Share maps any CHECK-constraint violation to "template unavailable"

**File:** `packages/backend/src/services/plan.service.ts:595-604` (via `isDeletionConstraintError`, `50-57`)
**Issue:** `isDeletionConstraintError` returns true for `23503` (FK) **and** `23514` (CHECK). In `share`, both are mapped to `TEMPLATE_UNAVAILABLE`. A check violation on the plan insert (or on a copied workout) would tell the sharer their template is gone while the real cause is a data problem.
**Fix:** In `share`, only map `23503` on the `plans_template_id` FK to `TEMPLATE_UNAVAILABLE`; let `23514` surface as a generic 409/500 with a logged diagnostic.

---

_Reviewed: 2026-12-02T08:48:17Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
