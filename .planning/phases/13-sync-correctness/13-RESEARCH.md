# Phase 13: Sync Correctness — Research

**Researched:** 2026-12-04
**Domain:** WatermelonDB sync protocol, PostgreSQL 17 tombstones + cursors, Drizzle ORM scoping, Vitest on real PG
**Confidence:** HIGH on the WatermelonDB contract and on the driver/TZ mechanics (both read from source/docs this session); MEDIUM on cursor-overlap tuning and tombstone retention (policy choices); HIGH on every codebase claim (file:line read this session)

## Summary

The current pull is not a delta stream — it is a truncated snapshot relabelled as `created`. `SyncService.pull` selects `updated_at > lastPulledAt` for four tables, caps each at `LIMIT 500` **before** any ownership filtering, then filters `plan_weeks`/`plan_workouts` in JavaScript against the plan ids that happened to survive the *plans* page. It then returns every row in `created` with `updated: []` and `deleted: []` (`sync.service.ts:158-243`). Deletes are hard deletes everywhere (`workout-log.service.ts:621`, `plan.service.ts:885-886`), so a deleted workout is invisible to the other device forever.

WatermelonDB's protocol has three hard requirements this violates: pull **MUST** return *all* changes since `lastPulledAt` with no duplicate ids; push **MUST** treat a `created` record whose id exists as an update and **MUST NOT** error; and `deleted` ids are what actually removes a row on the other device. The fixes are structural but small: a `sync_tombstones` table written in the same transaction as each hard delete, a cursor taken from the **database** clock (never the Node clock) with a small overlap window, SQL-side user scoping via subqueries, and a `created_at > lastPulledAt` split for `created` vs `updated`.

**Primary recommendation:** Add one table (`sync_tombstones`) in migration `0006`; rewrite `pull` to four user-scoped SQL queries plus one tombstone query with a DB-clock cursor; split `created`/`updated` on `created_at`; make push idempotent (`created`-on-existing-id updates instead of 409); add a real-PG integration test plus pure unit tests for the cursor/tombstone assembly.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Delete propagation (tombstones) | Database / Storage | API | The delete and the tombstone must commit atomically; an app-level "write then delete" outside a transaction can strand a row with no tombstone. |
| Cursor value (`lastPulledAt`) | Database / Storage | — | Only the DB has one clock shared by every writer. Node clocks differ per process and per host. |
| `created` vs `updated` classification | API / Backend | — | Server-owned `created_at` compared to `lastPulledAt`; the client cannot be trusted for this. |
| User scoping of `plan_weeks`/`plan_workouts` | Database / Storage | — | Must be a join/subquery so `LIMIT` never truncates someone else's rows into the window. |
| Applying `created`/`updated`/`deleted` | Browser/Client (React Native) | — | WatermelonDB owns merge, conflict, and destroy semantics. |
| Tombstone pruning | Database / Storage | Ops | Retention horizon is an ops policy; prune must never run inside a pull. |

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| SYNC-01 | A workout deleted on one device is removed on the other after a sync (tombstones, not silence). | Findings §2 (tombstone table + write points), §1 (pull `deleted` semantics: ids only), Pitfalls P1/P2/P6 |
| SYNC-02 | Pull cannot lose records: per-table cursor advances only past rows actually returned, and week/workout queries are user-scoped in SQL. | Findings §3 (cursor options, `LIMIT` loss proof, in-flight-tx gap), §5 (subquery scoping SQL), Pitfalls P3/P4/P7 |
| SYNC-03 | Pull reports `created` vs `updated` correctly; WatermelonDB applies edits instead of treating them as inserts. | Findings §4 (`created_at` split), §1 (created-on-existing-id is an update), Pitfalls P5/P9 |

## Standard Stack

No new packages. This phase is entirely first-party code plus one migration.

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `drizzle-orm` | `^0.45.2` (`packages/backend/package.json`) | Schema + typed queries for the new table and the rewritten pull | Already the project's ORM; `inArray(col, subquery)` expresses the user-scope join without N+1. |
| `drizzle-kit` | `^0.31.10` | Generate migration `0006` | `npm run db:generate -w packages/backend` is the established path (`drizzle.config.ts` → `./migrations`). |
| `pg` | `8.22.0` (installed) | Driver | Determines how `timestamp` values are written/read — see Finding §3.3. |
| `vitest` | `4.1.10` | Unit + DB-gated integration tests | `packages/backend/vitest.config.ts`, `RUN_DB_TESTS` pattern. |
| `@nozbe/watermelondb` | `^0.27.0` (`packages/mobile/package.json`) | Client side of the protocol | Version researched is 0.27.1 (closest indexed release to 0.27.0). |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `postgres-date` | `2.2.0` (transitive of `pg-types`) | Parses `timestamp without time zone` | Only relevant as the reason for the TZ pitfall; do not import it. |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `sync_tombstones` table | `deleted_at` column on each of the four tables | Rejected — collides with `unique(plan_id, week_number)` / `unique(plan_week_id, day_index)` and forces `WHERE deleted_at IS NULL` into dashboard/PR/feed/projection queries. See Don't Hand-Roll. |
| DB-clock cursor with overlap | `sendCreatedAsUpdated: true` and all-`updated` | Legal per the docs, but loses the locally-deleted edge case and does not fix the cursor at all. Keep as fallback only. |
| Subquery scoping | Two extra round trips (plans → week ids → workout ids) | Acceptable fallback if Drizzle rejects a joined subquery in `inArray`; still no N+1, just 3 sequential queries. |

**Installation:** none.

## Package Legitimacy Audit

No external packages are installed by this phase. All work uses dependencies already pinned in `packages/backend/package.json` and `packages/mobile/package.json`.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| — | — | — | — | — | — | No installs in scope |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Findings

### 1. The WatermelonDB sync contract (exact meaning, and what Cadence violates)

**Source:** Context7 `/nozbe/watermelondb` v0.27.1 — `docs-website/docs/docs/Sync/Backend.md`, `.../Sync/Frontend.md`, `.../Implementation/SyncImpl.md`. `[CITED: https://github.com/nozbe/watermelondb/blob/v0.27.1/docs-website/docs/docs/Sync/Backend.md]`

#### 1.1 What the arrays mean

- `created` = "records that were created **on the server** since `lastPulledAt`". The client inserts them. If the id already exists locally, the documented pull behaviour is: *"insert new records — if already exists (error), update"* and *"if locally marked as deleted (error), un-delete and update"*. So **yes, a server may return a `created` row whose id already exists on the client**; WatermelonDB resolves it as an update rather than failing. `[CITED: SyncImpl.md]`
- `updated` = rows the client is expected to already have. WatermelonDB replaces contents; if the client had local edits it does per-column client-wins merge and keeps the record dirty for the next push. `[CITED: SyncImpl.md]`
- `deleted` = **"Deleted objects are always only represented by their IDs."** `[CITED: Backend.md]` Applying a `deleted` id destroys the local record ("destroy records — if already deleted, ignore; if locally changed, destroy anyway"). `[CITED: SyncImpl.md]`

#### 1.2 The MUSTs the current server breaks

The pull endpoint *"MUST return all record changes in all collections since `lastPulledAt`"* and *"record IDs MUST NOT be duplicated."* `[CITED: Backend.md]`

The push endpoint *"If the `changes` object contains a new record with an ID that already exists, you MUST update it, and MUST NOT return an error code. (This happens if previous push succeeded on the backend, but not on frontend)"*; *"If the `changes` object contains a record to delete that doesn't exist, you MUST ignore it and MUST NOT return an error code"*. `[CITED: Backend.md]`

Current code:

| MUST | Current behaviour | Evidence |
|------|-------------------|----------|
| Return **all** changes | `LIMIT 500` on each of the four queries, applied before ownership filtering | `sync.service.ts:36` — `const MAX_PULL_RECORDS = 500;`; `:175`, `:186`, `:196`, `:205` |
| No duplicate ids | Cannot currently duplicate, but a tombstone + live row in one pull will duplicate unless subtracted | see Finding §2.4 |
| Push `created` on existing id → update | Throws 409 | `sync.service.ts:288-290` — `throw new AppError(409, 'DUPLICATE_WORKOUT_LOG', 'Workout log id already exists');` |
| Push delete of a missing row → ignore | Push forbids *all* workout deletes | `sync.service.ts:136-139` — `throw new AppError(403, 'WORKOUT_LOG_DELETE_FORBIDDEN', 'Workout log deletions are not allowed through sync');` |
| Push must be transactional | Already correct | `sync.service.ts:279` — `await db.transaction(async (tx) => {` |

The 409 is the worst of these: WatermelonDB aborts the whole sync on a rejected push, and the mobile wrapper swallows the failure (`sync.ts:76-80`), so one ambiguous push permanently stops that device from syncing with no user-visible error.

#### 1.3 How ids flow for rows created offline

The client generates the id (`setGenerator(randomUuid)` before `new Database`, `packages/mobile/src/db/index.ts:11-13`) and sends it inside `created`. The push endpoint persists that id verbatim — Cadence already does this (`createInTransaction(tx, userId, record.input, record.id)` → `...(clientId !== undefined && { id: clientId })`, `workout-log.service.ts:375-378`). There is **no** server→client id remapping, and WatermelonDB has no mechanism for one. Requirement: the server must never regenerate or rewrite an id that arrives in `created`, and must validate it is a UUID (already enforced, `sync.service.ts:146-152`).

#### 1.4 What the client does when pull omits a deletion

Nothing. Omission is indistinguishable from "still exists" — the row lives on forever. There is no reconciliation sweep, no `fullSync`, no integrity check. This is precisely why `LIMIT`-truncated pulls and hard deletes are both silent data divergence, and why SYNC-01 cannot be satisfied by anything other than an explicit id in `deleted`.

---

### 2. Tombstones: smallest schema that survives

#### 2.1 Recommendation: a separate `sync_tombstones` table

```sql
CREATE TABLE "sync_tombstones" (
  "table_name" text NOT NULL,
  "record_id"  uuid NOT NULL,
  "user_id"    uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "deleted_at" timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY ("table_name", "record_id")
);
CREATE INDEX "sync_tombstones_user_deleted_idx"
  ON "sync_tombstones" ("user_id", "deleted_at");
```

Why this shape:

- **PK `(table_name, record_id)`** — an id is unique per table and server- or client-generated UUIDs do not collide across tables. Making `user_id` part of the PK adds nothing and invites divergence between the tombstone's user and the row's owner.
- **`deleted_at`, not a boolean** — the cursor query is `deleted_at > lastPulledAt AND deleted_at <= cursor`, which needs the timestamp.
- **`ON DELETE CASCADE` on `user_id`** — correct: if the account is deleted there is no device left to sync. It also means the `users` cascade path needs no tombstone logic.

**Why not `deleted_at` on the row itself.** It looks smaller and is materially worse here:

| Existing constraint | What a soft-delete column breaks |
|---------------------|----------------------------------|
| `workout_logs_one_log_per_plan_workout` unique partial index (`workout-logs.ts:37-39`) | A soft-deleted log still occupies the slot; re-logging the same planned workout violates the index. |
| `unique(plan_id, week_number)` (`plan-weeks.ts:18`) | `regenerateFutureSchedule` re-inserts the same week numbers after deleting them (`plan.service.ts:885-886`) → unique violation. |
| `unique(plan_week_id, day_index)` (`plan-workouts.ts:23`) | Same, for workouts. |
| `onDelete: 'set null'` on `workout_logs.plan_workout_id` (`workout-logs.ts:11-12`) | A soft-deleted plan workout stays alive, so the log keeps a dangling-but-live reference. |
| Every read path | Dashboard, PRs, projection, feed, celebrations, weekly view all need `WHERE deleted_at IS NULL` or they count ghosts. |

A tombstone table leaves every existing constraint, FK action and query untouched.

#### 2.2 Interaction with `ON DELETE CASCADE` — the honest cost

This is the one real weakness, and the plan must handle it explicitly: **cascades delete children without any application code running.** Three cascade edges matter:

- `plans.user_id → users.id` `onDelete: 'cascade'` (`plans.ts:8-10`) — account deletion; no sync needed.
- `plan_weeks.plan_id → plans.id` `onDelete: 'cascade'` (`plan-weeks.ts:7-8`)
- `plan_workouts.plan_week_id → plan_weeks.id` `onDelete: 'cascade'` (`plan-workouts.ts:9-10`)
- `workout_logs.user_id → users.id` `onDelete: 'cascade'` (`workout-logs.ts:8-10`)

So `DELETE FROM plans WHERE id = $1` (`plan.service.ts:412-414`) silently removes every week and workout under it. Every application delete site must therefore **enumerate descendant ids and write tombstones in the same transaction, before the delete**:

| Delete site | What must be tombstoned |
|-------------|------------------------|
| `WorkoutLogService.delete` (`workout-log.service.ts:621-623`) | `('workout_logs', id)` — the user id is already in scope |
| `PlanService.delete` (`plan.service.ts:412-414`) | `('plans', planId)` **plus** every `plan_weeks.id` and `plan_workouts.id` under it, collected first |
| `PlanService.regenerateFutureSchedule` (`plan.service.ts:885-886`) | Every deleted `plan_weeks.id` and `plan_workouts.id` — *this one is easy to miss and produces permanent ghost weeks* |
| `PlanService` share-copy paths (`plan.service.ts:470-505`, `579-606`) | Nothing — they only insert |
| User deletion | Nothing — cascade is correct |

A database trigger is the alternative (an `AFTER DELETE` trigger on each of the four tables writing the tombstone). It is exhaustive by construction and immune to a missed call site, at the cost of a PL/pgSQL function per table and a harder thing to test from Vitest. **Recommendation:** explicit writes in the three application sites; they are few, transactional, and testable. If the planner prefers the trigger, it must still cover `plan_workouts` → the trigger fires per row so cascades are covered automatically, which is the strongest argument for it.

#### 2.3 Pruning safely

- Prune only by age: `DELETE FROM sync_tombstones WHERE deleted_at < now() - interval '90 days'`. Never prune by count, never inside a pull transaction.
- The horizon must exceed the longest a device can be offline. 90 days is a defensible default for a self-hosted running app; it is a **policy decision** (Assumption A3), not a protocol requirement.
- A device that has been offline longer than the horizon silently keeps ghosts. There is no protocol-level remedy; document it, and optionally log `lastPulledAt` age on pull so an operator can see it.
- Never prune `deleted_at > now() - interval '1 minute'` regardless — the overlap window (Finding §3.4) re-reads recent tombstones.

#### 2.4 The pull query for deleted ids

```sql
SELECT table_name, record_id
FROM sync_tombstones
WHERE user_id = $1
  AND deleted_at >  $2      -- lastPulledAt
  AND deleted_at <= $3      -- cursor for this pull
ORDER BY deleted_at;
```

Then group into the four arrays. **Subtract ids that also appear in `created`/`updated` in the same response** — the same row can be tombstoned and re-created with the same id (push of a client id that was previously deleted), and the protocol says ids MUST NOT be duplicated. The destroy step runs after creates/updates in WatermelonDB, so a duplicate would silently delete the live row.

Prune interaction: a tombstone older than the cursor is never returned, which is why the cursor and the tombstone clock must be the same clock.

---

### 3. Cursor correctness

#### 3.1 Options, and why only one survives the protocol

| Option | Expressible in the protocol? | Verdict |
|--------|------------------------------|---------|
| Single server timestamp | Yes — `timestamp` is one integer for the whole response | **Recommended**, with a DB clock and an overlap window |
| Per-table cursor | No. `pullChanges` returns one `timestamp`; the client stores exactly that number and sends it back as `lastPulledAt` for *all* tables. There is no per-table channel. | Not implementable — must be dropped from the roadmap phrasing |
| `(updated_at, id)` keyset | Only partially: the id cannot be encoded in the single numeric `timestamp`, so ties at the boundary are re-sent rather than paginated | Use as the *tie-breaking query shape*, not as a cursored response |

WatermelonDB calls `pullChanges({ lastPulledAt, schemaVersion, migration })` and expects `{ changes, timestamp }` where the timestamp is *"a value that, if passed again to `pullChanges()` as `lastPulledAt`, will return all changes that happened since this moment"*. The client converts: `new Date(lastPulledAt).toISOString()` on the way out and `new Date(response.timestamp).getTime()` on the way in (`packages/mobile/src/db/sync.ts:30`, `:39`). `[CITED: Backend.md / Frontend.md]`

Consequence: SYNC-02's "per-table cursor" must be read as *"the single cursor never advances past a row that was not returned"*, not as four cursors. The honest way to satisfy that is to remove the cap.

#### 3.2 The `LIMIT 500` loss is real and already reachable

`sync.service.ts:189-205` queries `plan_weeks` and `plan_workouts` with **no user filter at all**, `LIMIT 500`, then filters in JS (`:209-214`). On a self-hosted instance with several users, a single user's weeks can be entirely absent from the 500 rows returned — and the cursor advances anyway, so they are never re-fetched. Even single-user, >500 plan workouts across plans (a 52-week plan with 5 sessions/week is 260, two plans exceed it) silently truncates.

**Recommendation:** remove `MAX_PULL_RECORDS` entirely and return the full delta. Cadence's per-user volume is bounded by plan sizes (52 weeks, ≤7 sessions/week, plus logs); a few thousand rows is a sub-100 ms query and a modest JSON body. If a cap is non-negotiable, the only safe form is: never set the cursor beyond the `updated_at` of the oldest unreturned row, and accept that boundary rows are re-sent — which needs the overlap window from §3.4 anyway. `[ASSUMED: no user exceeds a few thousand rows]`

#### 3.3 Which clock writes the cursor — and the driver trap

Current code takes the cursor from Node: `const now = new Date().toISOString();` (`sync.service.ts:159`) while writes also use Node (`const now = new Date();` → `createdAt`/`updatedAt`, `workout-log.service.ts:372`, `:344-345`; `updatedAt: new Date()` on update, `:494`). That "works" only because both sides are the same process clock — and breaks the moment two processes or two hosts disagree, or a DB default (`defaultNow()`) writes the same column.

The column type makes this worse. All four tables declare `timestamp('updated_at')` — PostgreSQL `timestamp **without** time zone`:

`[VERIFIED: packages/backend/src/db/schema/workout-logs.ts:33-34]`
```ts
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
```
`[VERIFIED: packages/backend/src/db/schema/plan-weeks.ts:15-16]`, `[VERIFIED: packages/backend/src/db/schema/plan-workouts.ts:20-21]`, `[VERIFIED: packages/backend/src/db/schema/plans.ts:30-31]` — identical shape.

The driver treats that type as local wall-clock time, in both directions:

`[VERIFIED: node_modules/postgres-date/index.js:50]`
```js
    date = new Date(year, month, day, hour, minute, second, ms)
```
`[VERIFIED: node_modules/pg/lib/utils.js:56-61]`
```js
    if (isDate(val)) {
      if (defaults.parseInputDatesAsUTC) {
        return dateToStringUTC(val)
      } else {
        return dateToString(val)
      }
    }
```
`[VERIFIED: node_modules/pg/lib/utils.js:86]`
```js
  let offset = -date.getTimezoneOffset()
```

Net effect: a JS `Date` round-trips consistently **only with itself**. Mixing it with PostgreSQL's `now()` in the same column shifts values by the process UTC offset. In the shipped container both Node and `postgres:17-alpine` run UTC, so the offset is zero — but a developer running `npm test` on the host against the Compose DB, or an operator who sets `TZ`, gets rows ordered hours apart from the cursor and loses a window of rows. A DST transition does the same to a long-running deployment.

**Recommendation (pick one, do not mix):**

1. **Preferred:** make the DB the only clock. Write `updatedAt: sql\`now()\`` (and `createdAt` likewise) at every sync-relevant write site, and obtain the cursor from `SELECT now()` on the same connection, then compare entirely in SQL. Never pass a JS `Date` into a sync comparison.
2. **Durable:** migration `0006` also converts the eight `created_at`/`updated_at` columns on these four tables to `timestamptz` (`USING "updated_at" AT TIME ZONE 'UTC'`), after which driver offsets are handled correctly by the parser (OID 1184) and everything in Finding §4 is unambiguous.

Either way, `created_at` remains the **server's** stamp — never a client-supplied value. The docs are explicit: *"you must not use client-created `created_at` field, since you can never trust local timestamps."* `[CITED: Backend.md]` Cadence already strips client timestamps before validation (`sanitizeWorkoutLogRecord` allowlist, `sync.service.ts:64-81`).

#### 3.4 Rows committed after the cursor (the in-flight transaction gap)

Even on one clock, a plain `updated_at > lastPulledAt` cursor can lose a row permanently:

1. Tx A starts at T0 and updates a log, stamping `updated_at = T0`.
2. Pull runs at T1 (between the update and the commit), reads `cursor = T1`, cannot see A's uncommitted row.
3. A commits at T2.
4. Next pull asks for `> T1`. A's row is stamped T0 < T1 → **never delivered**.

This is not theoretical for a running app; it is the normal case under any concurrent write. Two standard mitigations:

- **Overlap window (recommended):** return `timestamp = db_now - W` instead of `db_now`. Every pull re-reads the last `W` seconds, so late commits are picked up. Re-delivery is safe by protocol: `created`-on-existing-id is an update, `updated` is idempotent, and `deleted` of an already-deleted row is ignored. Choose `W` comfortably above the longest write transaction — Cadence uses `lock_timeout` of 2 s (`workout-log.service.ts:365`) and 5 s (`plan.service.ts:386`), so `W = 10 s` is a safe starting point. `[ASSUMED: 10 s is above the p99 commit lag]`
- **Snapshot/xmin cursor:** exact, but non-portable and far more machinery than this app needs.

Cost of the overlap: a small constant re-send every pull. Benefit: no loss window at all. Take it.

#### 3.5 What the client stores as `lastPulledAt`

WatermelonDB stores the `timestamp` value opaquely and hands it back as the `lastPulledAt` number on the next cycle. `packages/mobile/src/db/sync.ts` then converts it to ISO (`:30`) and the response back to ms (`:39`), so the wire format is an ISO string and the arithmetic is milliseconds. Two consequences:

- Millisecond truncation of a microsecond-precision PG value loses sub-ms ordering. With the overlap window this only causes re-sends, never loss — *provided* comparisons are `>` and the window is non-zero.
- The server must keep accepting the transport as it is. `syncRequestSchema.lastPulledAt` only requires `Date.parse` compatibility (`config/schemas.ts:33-38`), so an ISO string is fine. Do not switch the wire format to a raw epoch number without changing the client; and if you do, change both sides in one plan.

Clamp defensively: a client clock is not involved (the value came from the server), but a malformed or future `lastPulledAt` should be rejected or clamped to `now`, otherwise one bad row can hide all future changes.

---

### 4. `created` vs `updated`: the split the docs prescribe

WatermelonDB's documented recipe is exactly what Cadence's schema already supports: *"store server-side `server_created_at` timestamp (if it's greater than `last_pulled_at` supplied to sync, then record is to be `created` on client, if less than — client already has it and it is to be `updated` on client)"*. `[CITED: Backend.md]`

Cadence has that column on all four tables — `[VERIFIED: packages/backend/src/db/schema/workout-logs.ts:33]` `createdAt: timestamp('created_at').defaultNow().notNull(),`; same line at `plans.ts:30`, `plan-weeks.ts:15`, `plan-workouts.ts:20`. So:

```
createdRow  ⇔  created_at >  lastPulledAt        (client has never seen it)
updatedRow  ⇔  created_at <= lastPulledAt        (client has it; content changed)
lastPulledAt === null  ⇒  every row is `created` (first sync)
```

The documented alternative — send everything as `updated` and set `sendCreatedAsUpdated: true` — is legal and would fix the "treated as insert" symptom in one line, but the docs warn *"error reporting, and some edge cases will not be handled as well"*, and locally-deleted records behave differently. SYNC-03 asks for the real split, so implement the real split.

**The edit-during-window case, worked through:**

| Scenario | `created_at` vs cursor | Correct bucket | Why |
|----------|------------------------|----------------|-----|
| Created after the cursor, edited after the cursor | `created_at > cursor` | `created` | Client has neither version. |
| Created before the cursor, edited after | `created_at <= cursor` | `updated` | Client has it; replace contents. |
| Created after the cursor, edited again by another device before this device pulls | `created_at > cursor` | `created` | Still unseen by this device. Correct — `created` on an existing id degrades to an update anyway. |
| Created before the cursor, unchanged | not in the delta at all | — | Nothing to send. |
| Created before the cursor, edited *during* the pull window | re-sent next pull by the overlap window | `updated` | Needs §3.4. |

The only trap is using `updated_at > created_at` as the discriminator: it is true for any row edited at all, including rows the client has never seen, so a first-sync row edited twice would arrive as `updated` and WatermelonDB would warn/create-or-update depending on version. Use `created_at`, and derive both from the same clock as the cursor (§3.3).

One operational caveat: this split is only correct if `updated_at` is bumped on **every** sync-relevant mutation. Two write sites currently are not:

`[VERIFIED: packages/backend/src/services/plan.service.ts:507]`
```ts
        await tx.update(plans).set({ status: 'archived' }).where(eq(plans.id, other.id));
```
`[VERIFIED: packages/backend/src/services/plan.service.ts:294]`
```ts
              .set({ status: 'archived' })
```
Archiving a plan when another becomes active never touches `updated_at`, so the archived plan is invisible to the cursor and the mobile device shows two active plans forever. Fix both while in here.

---

### 5. User scoping in SQL without N+1

`plan_weeks` and `plan_workouts` have no `user_id`; ownership is two hops up (`plan_workouts.plan_week_id → plan_weeks.plan_id → plans.user_id`, `[VERIFIED: plan-workouts.ts:8-10]`, `[VERIFIED: plan-weeks.ts:6-8]`, `[VERIFIED: plans.ts:7-9]`). The current code fakes it in memory (`sync.service.ts:209-214`) and the `LIMIT` is applied before that filter.

**Recommended shape — correlated subquery in `WHERE`, response shape unchanged:**

```ts
const userPlanIds = db.select({ id: plans.id }).from(plans).where(eq(plans.userId, userId));

// plan_weeks — one query, still a flat row shape
db.select()
  .from(planWeeks)
  .where(and(
    inArray(planWeeks.planId, userPlanIds),
    gt(planWeeks.updatedAt, cursor),
  ));

// plan_workouts — one query, scoped through weeks → plans
const userWeekIds = db.select({ id: planWeeks.id })
  .from(planWeeks)
  .where(inArray(planWeeks.planId, userPlanIds));

db.select()
  .from(planWorkouts)
  .where(and(
    inArray(planWorkouts.planWeekId, userWeekIds),
    gt(planWorkouts.updatedAt, cursor),
  ));
```

Notes for the implementer:

- Using `select()` with no projection keeps the exact row shape that `PullResult.changes.*.created` expects, so `normalizePullChanges` and the mobile client need no changes. **Do not** use `db.select().from(a).innerJoin(b, …)` — it returns nested objects (`{ plan_weeks: {...}, plans: {...} }`) and would break the client silently. `[ASSUMED: drizzle returns joined rows nested under table names]` — if a join is used, project the columns explicitly.
- `inArray(col, <subquery>)` is supported by Drizzle 0.45. `[ASSUMED]` If the planner hits a type error, fall back to three sequential queries (`plans` → week ids → workout ids) with `inArray(…, ids)`; still zero N+1, just one extra round trip.
- Add indexes while in here: `plan_weeks(plan_id, updated_at)`, `plan_workouts(plan_week_id, updated_at)`, `plans(user_id, updated_at)`, `workout_logs(user_id, updated_at)`. There is currently no index on any `updated_at` — `[VERIFIED: packages/backend/migrations/0005_hardening_indexes.sql:1-2]` adds only `refresh_tokens_user_id_idx` and `workout_logs_user_date_idx`.
- `eq(plans.userId, userId)` / `eq(workoutLogs.userId, userId)` already exist and stay.

---

### 6. Tests

#### 6.1 Real-PG integration (the `RUN_DB_TESTS` pattern)

Copy `packages/backend/src/tests/feed-write.integration.test.ts` verbatim in structure: `const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;` (`:14`), `beforeAll` runs `runMigrations({ databaseUrl: process.env.DATABASE_URL, migrationsFolder: defaultMigrationsFolder() })` (`:29-34`), `afterAll` deletes by collected user ids then `await pool.end()` (`:36-44`). `[VERIFIED: packages/backend/src/tests/feed-write.integration.test.ts:14-44]`

New file `packages/backend/src/tests/sync.integration.test.ts` should prove, against real PostgreSQL 17:

1. **SYNC-01** — create two users; create a log for A; pull as B at `null` (assert B's response contains no A rows at all — proves scoping); delete A's log via `WorkoutLogService.delete`; pull as A with `lastPulledAt = null` again and assert `workout_logs.deleted` contains the id; assert the row is gone from the table.
2. **SYNC-01 (plan cascade)** — create a plan with weeks/workouts; `PlanService.delete`; pull and assert all three tables report the ids in `deleted` (this is the cascade case that fails if only the plan id is tombstoned).
3. **SYNC-01 (regeneration)** — create a plan, call the schedule-edit path that runs `regenerateFutureSchedule`, pull, assert the removed week/workout ids appear in `deleted`.
4. **SYNC-02** — seed a second user with > `MAX_PULL_RECORDS` weeks/workouts (e.g. 3 plans × 52 weeks) so the old `LIMIT 500` provably loses rows; assert the first user's full delta arrives. This is the regression test for the actual bug.
5. **SYNC-02 (cursor)** — write a row, pull, capture `timestamp`; update another row; pull with the captured timestamp; assert only the update arrives, and that the first row is not re-sent as `created`.
6. **SYNC-03** — pull at `null` (all `created`); update one row; pull with the timestamp; assert that row is in `updated` and **not** in `created`, and that a row created after the cursor is in `created`.
7. **Push idempotency** — push the same `created` record twice; second push must succeed (after the 409 removal) and leave one row.
8. **Push delete** — push `workout_logs.deleted: [id]`; assert 200, row gone, tombstone present (or, if the planner keeps deletions forbidden, assert 403 — but then SYNC-01's mobile path is uncovered).

Note `setup.ts:4` defaults `DATABASE_URL` to `postgres://cadence:changeme@localhost:5432/cadence_test`. `[VERIFIED: packages/backend/src/tests/setup.ts:4]` Locally the `cadence_test` database exists in the running `cadence-db-1` container (verified this session), so `RUN_DB_TESTS=1 DATABASE_URL=postgres://cadence:<pw>@localhost:5432/cadence_test npx vitest run src/tests/sync.integration.test.ts` works once the password from `.env` is supplied.

**CI wiring is a required task, not an afterthought.** `.github/workflows/ci.yml:127` runs exactly two integration files:

```
npx vitest run src/tests/migration.integration.test.ts src/tests/restore.integration.test.ts
```

The job then fails if anything was skipped (`:130-137`). A new `sync.integration.test.ts` will not run in CI unless it is added to that command (or given its own step with the same no-skips assertion).

#### 6.2 Deterministic unit tests (no database, no WatermelonDB)

Extract pure functions from `pull` so they can be tested without PG:

| Function | Signature | Asserts |
|----------|-----------|---------|
| `classifyChange` / `splitChanges` | `(row: { created_at, … }, lastPulledAt: string \| null) => 'created' \| 'updated' \| 'skip'` | Finding §4 table, including `null` cursor and equal timestamps |
| `buildDeletedIds` | `(tombstones: { table_name, record_id }[], liveIds: Set<string>) => Record<table, string[]>` | Grouping per table; subtraction of ids present as live rows; empty arrays when nothing tombstoned |
| `resolveCursor` | `(dbNow: Date, overlapMs: number) => string` | Overlap subtraction; monotonicity |
| `tombstonesForPull` predicate | `(cursor, lastPulledAt) => { gt, lte }` | Bounds are `(lastPulledAt, cursor]`, never `[` |

These belong in `src/tests/sync-pull.test.ts` next to the existing `sync-decimals.test.ts` style (pure functions imported straight from the service, as `normalizePullChanges` already is — `[VERIFIED: packages/backend/src/tests/sync-decimals.test.ts:1-2]`).

#### 6.3 What cannot be tested without WatermelonDB

- Whether the client actually applies an `updated` row as an update rather than an insert. The RN SQLite adapter does not run under Node here, and `@nozbe/watermelondb` is not installed at the workspace root (verified this session — `node_modules/@nozbe/watermelondb` absent).
- The locally-deleted + remotely-updated edge case (un-delete vs ignore).
- Real offline sync on a device.

Cover these with (a) a contract test asserting the JSON matches the documented `Changes` shape and contains no duplicate ids across `created`/`updated`/`deleted` per table, and (b) one human UAT row: delete a workout on device A, sync device B, confirm it disappears. This mirrors the "on-device mobile sync" human check already recorded in the v1.1 audit.

---

### 7. Validation Architecture

Mapped in the dedicated section below (SYNC-01..03 → automated commands), following the Nyquist template used by `12-VALIDATION.md`.

---

## Architecture Patterns

### System Architecture Diagram

```
                        ┌──────────────────────────────────────────┐
  device A              │            MOBILE CLIENT                 │
  (offline, creates,    │  WatermelonDB synchronize()              │
   deletes locally)     │   ┌─────────────┐   ┌────────────────┐   │
        │               │   │ pullChanges │   │ pushChanges    │   │
        ▼               │   └──────┬──────┘   └───────┬────────┘   │
  local SQLite ─────────┼──────────┼───────────────────┼───────────┘
                        └──────────────────────────────┼───────────┘
                                                       │ POST /api/sync
                                                       │ { lastPulledAt, changes }
                                                       ▼
                        ┌──────────────────────────────────────────┐
                        │  SyncController → validate(middleware)   │
                        │  SyncService.sync()                      │
                        │    1. push (one tx)                      │
                        │    2. pull                               │
                        └───────┬──────────────────────┬───────────┘
                                │                      │
                    ┌───────────▼────────┐   ┌─────────▼──────────┐
                    │ PUSH TRANSACTION   │   │ PULL (read-only)   │
                    │ created→insert     │   │ cursor = db_now-W  │
                    │  (id exists→update)│   │ 4 scoped selects   │
                    │ updated→update     │   │ + tombstone select │
                    │ deleted→hard delete│   │ classify created/  │
                    │   + INSERT         │   │   updated on       │
                    │     sync_tombstone │   │   created_at       │
                    └───────────┬────────┘   └─────────┬──────────┘
                                │                      │
                        ┌───────▼──────────────────────▼───────────┐
                        │           PostgreSQL 17                  │
                        │  workout_logs │ plans │ plan_weeks │     │
                        │  plan_workouts │ sync_tombstones         │
                        │  (single clock: now())                   │
                        └──────────────────────────────────────────┘

  DELETE PATHS (app code, same transaction as the delete):
    WorkoutLogService.delete        → tombstone(workout_logs, id)
    PlanService.delete              → tombstone(plans + weeks + workouts)
    PlanService.regenerateFuture... → tombstone(removed weeks + workouts)
```

### Recommended Project Structure (touched files only)

```
packages/backend/
├── migrations/
│   ├── 0006_sync_tombstones.sql          # new table + indexes (+ optional timestamptz)
│   └── meta/_journal.json                # drizzle-kit writes this
└── src/
    ├── db/schema/
    │   ├── sync-tombstones.ts            # new drizzle table
    │   └── index.ts                      # export * from './sync-tombstones'
    ├── services/
    │   ├── sync.service.ts               # pull rewritten, push idempotent
    │   ├── workout-log.service.ts        # tombstone on delete
    │   └── plan.service.ts               # tombstone on plan/cascade deletes, bump updated_at
    └── tests/
        ├── sync-pull.test.ts             # pure unit tests (cursor, split, deleted ids)
        └── sync.integration.test.ts      # RUN_DB_TESTS=1, real PG17
```

### Pattern 1: tombstone in the same transaction as the delete

**What:** enumerate ids → insert tombstones → delete rows, all inside the existing `db.transaction`.
**When to use:** every hard-delete path that a mobile device can observe.
**Why:** an FK cascade runs after your code, so the children are gone before you can look at them. Collect first.

```ts
// PlanService.delete shape (illustrative)
await db.transaction(async (tx) => {
  const weekIds = await tx.select({ id: planWeeks.id }).from(planWeeks).where(eq(planWeeks.planId, planId));
  const workoutIds = weekIds.length
    ? await tx.select({ id: planWorkouts.id }).from(planWorkouts)
        .where(inArray(planWorkouts.planWeekId, weekIds.map((w) => w.id)))
    : [];

  await insertTombstones(tx, userId, [
    ['plans', planId],
    ...weekIds.map((w) => ['plan_weeks', w.id] as const),
    ...workoutIds.map((w) => ['plan_workouts', w.id] as const),
  ]);

  await tx.delete(plans).where(and(eq(plans.id, planId), eq(plans.userId, userId)));
});
```

### Pattern 2: assemble the pull in one pass

**What:** run the four scoped selects and the tombstone select in one `Promise.all`, then split each table's rows into `created`/`updated` and subtract live ids from `deleted`.
**When to use:** always — this is the only pull implementation.

### Anti-Patterns to Avoid

- **Filtering ownership in JavaScript after a `LIMIT`** — the current bug (`sync.service.ts:209-214`). It both loses rows and makes the limit meaningless.
- **`updated: []` with everything in `created`** — works by accident until the client has a locally-deleted copy, then un-deletes it.
- **Cursor from `new Date()`** — mixes Node and PG clocks (§3.3).
- **Returning the same id in `updated` and `deleted`** — the protocol forbids duplicates and the destroy wins.
- **Tombstone write outside the delete transaction** — a crash between them leaves a live row with a tombstone (device deletes data that still exists).

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Deletion propagation | A `deleted_at` column + `WHERE deleted_at IS NULL` on every query | `sync_tombstones` table | 5 unique/partial indexes and ~10 read paths break; see Finding §2.1 |
| Sync engine / conflict resolution | Custom push-pull with version vectors | WatermelonDB's existing `synchronize()` | The protocol already defines merge, conflict, and mark-synced semantics; a custom engine needs months to reach parity |
| Pagination of the pull | A page loop in the client | Remove the cap | The protocol has no page channel; `pullChanges` is called once per cycle |
| Timestamp arithmetic | JS `Date` math around cursor values | SQL-side comparison | The driver's local-time parsing silently shifts values (§3.3) |
| Per-table cursors | Encoding table names into the numeric `timestamp` | One cursor + overlap window | The client only stores one number; encoding is fragile and undocumented |

**Key insight:** every custom mechanism here has a protocol-provided equivalent. The only genuinely new thing is the tombstone table — everything else is deleting code.

---

## Common Pitfalls

### Pitfall 1: Push rejects a duplicate `created` id (409) → permanently unsyncable device
**What goes wrong:** A push succeeds on the server, the client crashes before marking records synced, the next push re-sends `created`; the server returns 409; WatermelonDB aborts; the mobile wrapper returns `false` and logs a warning. Sync never succeeds again.
**Why it happens:** The protocol explicitly says to update instead. `[CITED: Backend.md]`
**How to avoid:** On `created` with an existing id owned by this user, run the update path (or a no-op) and return 200.
**Warning signs:** `[Sync] Sync failed:` in device logs repeating with the same payload; a 409 `DUPLICATE_WORKOUT_LOG` in backend logs.

### Pitfall 2: Push rejects workout deletions (403)
**What goes wrong:** Any device that deletes a log locally can never sync again.
**Why it happens:** `assertPushAllowed` forbids it (`sync.service.ts:136-139`), and `sync-lockdown.test.ts:75-79` locks that in.
**How to avoid:** Decide explicitly. If mobile gains a delete affordance, push must accept `workout_logs.deleted` (hard delete + tombstone + `activity_entries` cleanup) and the lockdown test must be narrowed to plans only. If it does not, keep the 403 but document that mobile deletion is unsupported — and note the client will still *send* a deletion if a future `markAsDeleted` is added.
**Warning signs:** 403 `WORKOUT_LOG_DELETE_FORBIDDEN` after a user deletes and syncs.

### Pitfall 3: `LIMIT` before ownership filter
Covered in §3.2. This is the live SYNC-02 bug, not a hypothetical.

### Pitfall 4: Cascade deletes bypass tombstone code
Covered in §2.2. `PlanService.regenerateFutureSchedule` (`plan.service.ts:885-886`) is the one that will be forgotten.

### Pitfall 5: `updated_at` not bumped on archive
Covered in §4. Two sites (`plan.service.ts:294`, `:507`).

### Pitfall 6: Tombstone written for a row that still exists
**What goes wrong:** Pull says "deleted" while the row is still there (delete failed after the tombstone insert, or a rollback of only one statement). The device destroys a live record; the next pull re-creates it as `created` and the device flickers.
**Why it happens:** non-transactional ordering.
**How to avoid:** same transaction; delete last, tombstone first, let the rollback undo both.

### Pitfall 7: Cursor from the Node clock, writes from DB `now()`
Covered in §3.3. Symptom: rows within a `UTC offset` window are invisible; a restart or DST transition triggers it.

### Pitfall 8: In-flight transaction gap
Covered in §3.4. Symptom: a row edited exactly while a sync runs is never delivered. Only the overlap window fixes it.

### Pitfall 9: `created`-on-existing-id un-deletes a locally-deleted record
WatermelonDB's documented pull behaviour is *"if locally marked as deleted (error), un-delete and update"*. With a correct `created_at` split this stays rare, but it means a device's local delete can be undone by a server row it has not yet pushed. Accept it (client-wins on the next push re-deletes) and note it; do not try to detect it server-side.

### Pitfall 10: Migration test hard-codes the table count
`migration.integration.test.ts:222` — `expect(Object.keys(actual.tables)).toHaveLength(16);` plus `POST_0004_SCHEMA` comparisons at `:221`, `:286`, `:382`, `:844`. Adding `sync_tombstones` (and any `timestamptz` conversion) makes these fail. The plan must add `migrations/schema.post-0006.json` (or rename the constant) and update all four assertions. `loadCanonicalSchema` is unrelated — it validates the frozen 13-table post-0001 shape for adoption (`schema-manifest.ts:566-577`).

### Pitfall 11: Docs drift
`docs/API.md:888-893` documents the sync response with a `comments` table that the code does not return (the real set is `plans`, `plan_weeks`, `plan_workouts`). Update it in the same plan or the next reader will code against it.

### Pitfall 12: Silent client failure
`packages/mobile/src/db/sync.ts:76-80` collapses every error into `return false`. With tombstones, a rejected push is a *permanent* failure mode, so at minimum log the error code and surface "sync failed" in a place a user can see. Otherwise SYNC-01 "works" in tests and not on the device.

---

## Code Examples

### Migration 0006 (tombstones + the indexes the cursor needs)

```sql
CREATE TABLE "sync_tombstones" (
  "table_name" text NOT NULL,
  "record_id"  uuid NOT NULL,
  "user_id"    uuid NOT NULL,
  "deleted_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "sync_tombstones_table_name_record_id_pk" PRIMARY KEY ("table_name","record_id")
);
--> statement-breakpoint
ALTER TABLE "sync_tombstones" ADD CONSTRAINT "sync_tombstones_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "sync_tombstones_user_deleted_idx" ON "sync_tombstones" USING btree ("user_id","deleted_at");
--> statement-breakpoint
CREATE INDEX "plans_user_updated_at_idx" ON "plans" USING btree ("user_id","updated_at");
--> statement-breakpoint
CREATE INDEX "workout_logs_user_updated_at_idx" ON "workout_logs" USING btree ("user_id","updated_at");
--> statement-breakpoint
CREATE INDEX "plan_weeks_plan_updated_at_idx" ON "plan_weeks" USING btree ("plan_id","updated_at");
--> statement-breakpoint
CREATE INDEX "plan_workouts_week_updated_at_idx" ON "plan_workouts" USING btree ("plan_week_id","updated_at");
```

Generate it with `npm run db:generate -w packages/backend` from a Drizzle schema change rather than hand-writing, so `meta/_journal.json` and `meta/0006_snapshot.json` stay consistent — `loadMigrationFiles` rejects a journal whose `idx`/`when` are out of order or whose tag is malformed (`migration-files.ts:56-70`).

### Drizzle schema for the new table

```ts
import { pgTable, text, uuid, timestamp, primaryKey, index } from 'drizzle-orm/pg-core';
import { users } from './users';

export const syncTombstones = pgTable('sync_tombstones', {
  tableName: text('table_name').notNull(),
  recordId: uuid('record_id').notNull(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  deletedAt: timestamp('deleted_at').defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.tableName, table.recordId] }),
  userDeletedIdx: index('sync_tombstones_user_deleted_idx').on(table.userId, table.deletedAt),
}));
```

### Cursor helper (single clock, overlap window)

```ts
/** Cursor is (now - overlap) on the DB clock, so a late commit is re-read, never lost. */
export async function pullCursor(overlapMs = 10_000): Promise<Date> {
  const res = await db.execute(sql`SELECT clock_timestamp() - ${overlapMs} * interval '1 millisecond' AS cursor`);
  return res.rows[0].cursor as Date;
}
```

Prefer `clock_timestamp()` over `now()`: `now()` is transaction start time, which reintroduces the §3.4 gap inside a long pull transaction.

### Pull skeleton (shape preserved)

```ts
export function assemblePull(
  rows: { workoutLogs: Row[]; plans: Row[]; planWeeks: Row[]; planWorkouts: Row[] },
  tombstones: { table_name: string; record_id: string }[],
  lastPulledAt: Date | null,
): PullResult['changes'] {
  const bucket = (items: Row[]) => {
    const created: Row[] = []; const updated: Row[] = [];
    for (const row of items) {
      (lastPulledAt === null || row.createdAt > lastPulledAt ? created : updated).push(row);
    }
    return { created, updated };
  };

  const live = new Set<string>([
    ...rows.workoutLogs.map((r) => r.id), ...rows.plans.map((r) => r.id),
    ...rows.planWeeks.map((r) => r.id), ...rows.planWorkouts.map((r) => r.id),
  ]);
  const deletedFor = (table: string) => tombstones
    .filter((t) => t.table_name === table && !live.has(t.record_id))
    .map((t) => t.record_id);

  return {
    workout_logs:   { ...bucket(rows.workoutLogs),   deleted: deletedFor('workout_logs') },
    plans:          { ...bucket(rows.plans),          deleted: deletedFor('plans') },
    plan_weeks:     { ...bucket(rows.planWeeks),      deleted: deletedFor('plan_weeks') },
    plan_workouts:  { ...bucket(rows.planWorkouts),   deleted: deletedFor('plan_workouts') },
  };
}
```

This is the function the unit tests in §6.2 should target — it is pure, deterministic, and covers all three requirements' classification logic.

### Integration test skeleton (matches the house pattern)

```ts
const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;

describeDatabase('sync correctness (PostgreSQL 17)', () => {
  const userIds: string[] = [];
  beforeAll(async () => {
    await runMigrations({ databaseUrl: process.env.DATABASE_URL, migrationsFolder: defaultMigrationsFolder() });
  });
  afterAll(async () => {
    await db.delete(syncTombstones).where(inArray(syncTombstones.userId, userIds));
    await db.delete(workoutLogs).where(inArray(workoutLogs.userId, userIds));
    await db.delete(users).where(inArray(users.id, userIds));
    await pool.end();
  });
  // …
});
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Offset pagination / `LIMIT` in sync | Full delta per pull, or keyset with re-send tolerance | Protocol has never supported paging | Removes the loss class entirely |
| Client-supplied `created_at` for classification | Server `created_at` vs cursor | WatermelonDB docs | Client clocks are untrusted |
| Soft-delete column | Separate tombstone table when FKs are `ON DELETE CASCADE` | Common practice for sync backends | Keeps constraints and read paths untouched |
| Timestamp cursor without overlap | Cursor minus a safety window | Standard practice under concurrent writes | Eliminates the uncommitted-transaction gap |

**Deprecated/outdated:**
- `MAX_PULL_RECORDS = 500` in `sync.service.ts` — actively harmful, remove.
- Returning all rows in `created` — legal only with `sendCreatedAsUpdated: true`, which is inferior for SYNC-03.
- `timestamp` (without time zone) for sync-relevant columns — works only while every process shares one UTC offset.

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | A ~10 s cursor overlap exceeds the longest sync-relevant transaction commit lag | §3.4, Code Examples | Too small → a rare lost row; too large → duplicate traffic. Cheap to tune; choose from observed `lock_timeout` (2 s / 5 s). |
| A2 | Production DB runs `TimeZone = UTC` (compose sets no `TZ`) | §3.3 | If not, naive `timestamp` comparisons shift by the offset and rows go missing; verify with `SHOW timezone`. |
| A3 | Tombstone retention of 90 days is acceptable for this product | §2.3 | A device offline longer than the horizon keeps ghosts with no remedy. Policy decision for the user. |
| A4 | No user has more than a few thousand in-scope rows, so the cap can simply be removed | §3.2 | A pathological user makes one pull slow; mitigation is a cap with a boundary cursor, not a plain `LIMIT`. |
| A5 | Mobile has no local workout-delete affordance today (verified: no `markAsDeleted` in `packages/mobile`) | Pitfall 2 | If a UI is added later, the 403 becomes a permanent sync failure. |
| A6 | `inArray(col, subquery)` works in Drizzle 0.45 and a join returns nested rows | §5, Finding §5 | Fall back to 3 sequential queries / explicit projection; no design change needed. |
| A7 | Explicit tombstone writes at three application sites are sufficient coverage | §2.2 | A future raw `DELETE` bypasses them; a DB trigger is the durable alternative. |

---

## Open Questions

1. **Should the sync columns become `timestamptz`?**
   - What we know: they are `timestamp` without time zone on all four tables; the driver parses them as local time, and mixing with `now()` shifts values.
   - What's unclear: whether the project wants a type migration in a correctness phase or an ops-only fix (DB clock everywhere).
   - Recommendation: DB clock everywhere now (required); `timestamptz` as a follow-up unless the user wants it here. It costs one `ALTER TABLE ... USING` per table and a manifest update.

2. **Should push accept workout-log deletions?**
   - What we know: the requirement is delete-on-A → gone-on-B, which server-side tombstoning satisfies without client deletions.
   - What's unclear: whether mobile will gain a delete UI in v1.2.
   - Recommendation: implement the server delete path (tombstone) for SYNC-01; keep the push 403 but make the failure visible, and revisit if mobile adds deletion.

3. **Where does tombstone pruning live?**
   - What we know: it must be age-based and outside the pull.
   - What's unclear: startup task, admin endpoint, or `scripts/` cron.
   - Recommendation: a small admin-triggered pruning call or a startup prune guarded by an advisory lock; the phase only needs the policy and one place it can be invoked.

4. **Should `created` be authoritative for the `plans` table?**
   - What we know: plans are pull-only (`assertPushAllowed`), and plan rows are created server-side, so `created_at` is always trustworthy there.
   - Recommendation: yes, same rule for all four tables; no special case.

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node | build, tests | ✓ | v22.23.1 | — |
| Docker | real-PG tests | ✓ | 29.6.0 | — |
| PostgreSQL 17 | `RUN_DB_TESTS=1` suites | ✓ | `postgres:17-alpine`, container `cadence-db-1` healthy | CI `migration-matrix` service container |
| `cadence_test` database | integration tests | ✓ (present in `cadence-db-1`) | — | create with `createdb` |
| `psql` client on host | ad-hoc inspection | ✗ | — | `docker exec cadence-db-1 psql -U cadence …` |
| `@nozbe/watermelondb` in Node | client-side protocol tests | ✗ (not installed at workspace root) | — | manual UAT on device |
| Expo / device emulator | end-to-end sync | ✗ (not checked; no emulator running) | — | manual UAT |

**Missing dependencies with no fallback:** none that block implementation.

**Missing dependencies with fallback:** `psql` (use `docker exec`), WatermelonDB under Node (contract test + UAT), device runtime (manual check).

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest 4.1.10 (`packages/backend/vitest.config.ts`) |
| Config file | `packages/backend/vitest.config.ts` (`setupFiles: ['./src/tests/setup.ts']`, `singleThread: true`) |
| Quick run command | `cd packages/backend && npx vitest run src/tests/sync-pull.test.ts src/tests/sync-lockdown.test.ts` |
| Full suite command | `cd packages/backend && npx vitest run` |
| DB-gated command | `cd packages/backend && RUN_DB_TESTS=1 DATABASE_URL=postgres://cadence:<pw>@localhost:5432/cadence_test npx vitest run src/tests/sync.integration.test.ts` |
| CI command | add `src/tests/sync.integration.test.ts` to `.github/workflows/ci.yml:127` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| SYNC-01 | Delete a log → other user's pull reports the id in `deleted` | integration (PG) | `RUN_DB_TESTS=1 npx vitest run src/tests/sync.integration.test.ts -t "tombstone"` | ❌ Wave 0 |
| SYNC-01 | Plan delete cascades → weeks + workouts tombstoned | integration (PG) | same file, `-t "plan cascade"` | ❌ Wave 0 |
| SYNC-01 | Schedule regeneration → removed weeks/workouts tombstoned | integration (PG) | same file, `-t "regeneration"` | ❌ Wave 0 |
| SYNC-01 | Deleted ids grouped per table and never duplicated across arrays | unit | `npx vitest run src/tests/sync-pull.test.ts` | ❌ Wave 0 |
| SYNC-02 | No `LIMIT` truncation: second user with >500 rows does not crowd out the first | integration (PG) | same file, `-t "no truncation"` | ❌ Wave 0 |
| SYNC-02 | `plan_weeks`/`plan_workouts` queries are user-scoped in SQL | integration (PG) — assert another user's rows are absent | same file, `-t "scoping"` | ❌ Wave 0 |
| SYNC-02 | Cursor never advances past an unreturned row; re-pull is idempotent | integration (PG) | same file, `-t "cursor"` | ❌ Wave 0 |
| SYNC-02 | Cursor uses the DB clock and subtracts the overlap | unit | `splitChanges`/`resolveCursor` in `sync-pull.test.ts` | ❌ Wave 0 |
| SYNC-03 | Row with `created_at > cursor` → `created`; `<=` → `updated` | unit | `npx vitest run src/tests/sync-pull.test.ts` | ❌ Wave 0 |
| SYNC-03 | Edited row appears in `updated`, never in `created` | integration (PG) | same file, `-t "created vs updated"` | ❌ Wave 0 |
| SYNC-03 | Response never puts one id in both `created` and `deleted` | unit | `sync-pull.test.ts` | ❌ Wave 0 |
| — | Push of a duplicate `created` succeeds (protocol MUST) | unit (mocked service) or integration | `npx vitest run src/tests/sync.test.ts` (extend) | ✅ extend existing |
| — | Plans remain write-locked; workout deletes per the decision in Open Question 2 | unit | `npx vitest run src/tests/sync-lockdown.test.ts` | ✅ update existing |
| — | Migration 0006 applies and the schema matches the new manifest | integration (PG) | `RUN_DB_TESTS=1 npx vitest run src/tests/migration.integration.test.ts` | ✅ update existing |
| — | On-device: delete on A, sync B, row disappears | manual | — | ❌ manual-only |

### Sampling Rate

- **Per task commit:** `cd packages/backend && npx vitest run src/tests/sync-pull.test.ts src/tests/sync-lockdown.test.ts src/tests/sync-decimals.test.ts`
- **Per wave merge:** `cd packages/backend && npx vitest run` (full unit suite, no DB)
- **Before `/gsd-verify-work`:** full suite + `RUN_DB_TESTS=1` sync + migration integration green, `npm run typecheck -w packages/backend` clean, and the mobile UAT row done
- **Max feedback latency:** < 15 s for unit; < 60 s for the DB-gated file

### Wave 0 Gaps

- [ ] `packages/backend/src/tests/sync-pull.test.ts` — pure cursor/classification/tombstone-assembly tests (SYNC-01/02/03)
- [ ] `packages/backend/src/tests/sync.integration.test.ts` — real PG17: tombstones, cascade, scoping, cursor (SYNC-01/02/03)
- [ ] `packages/backend/src/tests/sync-lockdown.test.ts` — narrow or extend the workout-delete assertion to the Open Question 2 decision
- [ ] `packages/backend/src/tests/migration.integration.test.ts` — table count `16` → new count, `POST_0004_SCHEMA` → new manifest, at `:221`, `:222`, `:286`, `:382`, `:844`
- [ ] `.github/workflows/ci.yml` — add the sync integration file to the no-skips run at `:127`
- [ ] No new framework install needed

---

## Security Domain

`workflow.security_enforcement` is absent from `.planning/config.json`, so it is treated as enabled.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes (unchanged) | `authenticate` middleware on the whole sync router (`sync.routes.ts:9`) |
| V3 Session Management | no | — |
| V4 Access Control | **yes — the core of this phase** | SQL-level `plans.user_id` scoping via subquery; never trust a client-supplied `userId` (`sanitizeWorkoutLogRecord` strips it, `sync.service.ts:64-81`) |
| V5 Input Validation | yes | Zod `syncRequestSchema` (strict, unknown tables rejected, `config/schemas.ts:27-50`) plus per-record schema on push |
| V6 Cryptography | no | — |
| V8 Data Protection | yes | Tombstones must not carry record content — ids only |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Cross-tenant read via unpaginated child-table query (IDOR) | Information Disclosure | Scope `plan_weeks`/`plan_workouts` by `plans.user_id` in SQL, before any limit; integration test asserts another user's rows never appear |
| Writing a tombstone for another user's record (forced deletion) | Tampering | Tombstone writes derive `user_id` from the authenticated request and the row's own `user_id`, never from the payload; the current push already checks ownership before mutation (`sync.service.ts:281-290`, `:294-302`) |
| Push payload smuggling server-owned columns (`userId`, timestamps, `outcomeVersion`) | Tampering | Existing allowlist (`WORKOUT_LOG_WRITE_FIELDS`, `sync.service.ts:37-58`) — keep it and add the id-exists→update path without loosening it |
| Sync amplification / DoS by requesting a full pull repeatedly | Denial of Service | Full delta per pull is bounded by the user's own data; the required indexes keep it cheap. If a cap is added later, it must be a boundary cursor, not a truncating `LIMIT` |
| Tombstone table used as an enumeration oracle | Information Disclosure | Tombstone queries always filter on `user_id`; the primary key exposes nothing without a row-level filter |

---

## Sources

### Primary (HIGH confidence)

- Context7 `/nozbe/watermelondb` v0.27.1 — `docs-website/docs/docs/Sync/Backend.md` (MUSTs, changes object, created vs updated tip, `sendCreatedAsUpdated`), `.../Sync/Frontend.md` (`pullChanges`/`pushChanges` signatures, `synchronize()` flags), `.../Implementation/SyncImpl.md` (pull/push sequence, created-on-existing, locally-deleted handling). `https://github.com/nozbe/watermelondb/blob/v0.27.1/docs-website/docs/docs/Sync/Backend.md`
- Repo source read this session: `packages/backend/src/services/sync.service.ts`, `services/workout-log.service.ts`, `services/plan.service.ts`, `db/schema/{workout-logs,plans,plan-weeks,plan-workouts}.ts`, `db/migration-files.ts`, `db/schema-manifest.ts`, `config/schemas.ts`, `controllers/sync.controller.ts`, `routes/sync.routes.ts`, `tests/{sync,sync-lockdown,sync-decimals,feed-write.integration,migration.integration,setup}.ts`, `packages/mobile/src/db/{sync,index,schema}.ts`, `src/api/client.ts`, `migrations/0005_hardening_indexes.sql`, `.github/workflows/ci.yml`
- Driver behaviour read from installed source: `node_modules/postgres-date/index.js:50`, `node_modules/pg/lib/utils.js:56-61,86`

### Secondary (MEDIUM confidence)

- `.planning/milestones/v1.1-MILESTONE-AUDIT.md:32,41,83` — B3 resolved context, W5, sync warnings
- `.planning/milestones/v1.1-phases/12-ops-observability/12-VALIDATION.md` — validation template and command conventions
- `docs/API.md:874-899` — current (partly stale) sync documentation

### Tertiary (LOW confidence)

- Drizzle `inArray(<subquery>)` and join-return-shape specifics — `[ASSUMED]`, with documented fallbacks.

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new packages; versions read from `package.json` and installed `node_modules`
- WatermelonDB protocol: HIGH — quoted from the 0.27.1 docs via Context7
- Architecture (tombstones, cursor, scoping): HIGH on the failure modes and the shapes; MEDIUM on tuning constants (overlap window, retention)
- Pitfalls: HIGH — each is anchored to a `file:line` read this session
- Validation: HIGH — command shape copied from the existing suite and CI

**Research date:** 2026-12-04
**Valid until:** 2027-01-03 (30 days; the WatermelonDB protocol is stable, but re-check if the mobile dependency moves off 0.27.x)
