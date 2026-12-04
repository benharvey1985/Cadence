---
phase: 13-sync-correctness
verified: 2026-12-04T08:42:26Z
status: passed
score: 17/19 must-haves verified
behavior_unverified: 2
overrides_applied: 0
covered_files: [".github/workflows/ci.yml", ".planning/phases/13-sync-correctness/13-01-PLAN.md", ".planning/phases/13-sync-correctness/13-01-SUMMARY.md", ".planning/phases/13-sync-correctness/13-02-PLAN.md", ".planning/phases/13-sync-correctness/13-02-SUMMARY.md", ".planning/phases/13-sync-correctness/13-03-PLAN.md", ".planning/phases/13-sync-correctness/13-03-SUMMARY.md", ".planning/phases/13-sync-correctness/13-04-PLAN.md", ".planning/phases/13-sync-correctness/13-04-SUMMARY.md", "docs/API.md", "packages/backend/migrations/0006_even_marten_broadcloak.sql", "packages/backend/migrations/0007_crazy_peter_quill.sql", "packages/backend/migrations/meta/0006_snapshot.json", "packages/backend/migrations/meta/0007_snapshot.json", "packages/backend/migrations/meta/_journal.json", "packages/backend/migrations/schema.post-0007.json", "packages/backend/src/db/schema/index.ts", "packages/backend/src/db/schema/plan-weeks.ts", "packages/backend/src/db/schema/plan-workouts.ts", "packages/backend/src/db/schema/plans.ts", "packages/backend/src/db/schema/sync-tombstones.ts", "packages/backend/src/db/schema/workout-logs.ts", "packages/backend/src/server.ts", "packages/backend/src/services/plan.service.ts", "packages/backend/src/services/sync-tombstone.service.ts", "packages/backend/src/services/sync.service.ts", "packages/backend/src/services/workout-log.service.ts", "packages/backend/src/tests/migration.integration.test.ts", "packages/backend/src/tests/sync-lockdown.test.ts", "packages/backend/src/tests/sync-pull.test.ts", "packages/backend/src/tests/sync-tombstones.integration.test.ts", "packages/backend/src/tests/sync.integration.test.ts", "packages/mobile/src/db/sync.ts"]
covered_digest: "v4:sha256:811c7dbeca60341b695bc808328e1582678c25f8b368beaad694b7262f189afb"
behavior_unverified_items:
  - truth: "Deleting a workout or plan on one device yields a tombstone that the other device applies as a deletion (SYNC-01 / ROADMAP SC1, device half)."
    test: "With two devices synced, delete a workout (and separately a plan) on device A, then run sync on device B."
    expected: "The record disappears on device B, its plan_weeks/plan_workouts children disappear for a plan delete, and it does not reappear on the following sync."
    why_human: "The server-side half is proven against real PostgreSQL (tombstone written in the delete transaction, returned in pull.changes[table].deleted). The client half is WatermelonDB's applyRemoteChanges destroying the local row on a device/Expo runtime; the mobile package has no sync test (its test script only runs src/utils/*.test.ts), so no automated test exercises the apply."
  - truth: "Pull reports created vs updated correctly so WatermelonDB applies edits instead of treating them as inserts (SYNC-03 device half)."
    test: "Create a workout on device A, sync both devices, edit that workout on device B, then sync on device A while watching device A's logs/row count."
    expected: "Device A updates the existing row in place (no duplicate row, no '[Sync] Server wants client to create record ... but it already exists locally' error), and a row created after the cursor arrives in created."
    why_human: "The classification split is unit- and PG-integration-tested on the server (created_at > lastPulledAt) and WatermelonDB was inspected: it degrades a created-on-existing-id to an update with an error log. Whether the device actually takes that path can only be observed by running the app."
human_verification:
  - test: "Two-device deletion propagation (workout and plan)."
    expected: "Deleted workout/plan and its weeks/workouts vanish on the second device after sync and never resurrect."
    why_human: "WatermelonDB on-device apply of changes[table].deleted is not covered by any automated test; requires a running Expo app."
  - test: "Two-device edit application (created vs updated)."
    expected: "Editing a previously pulled record updates it in place on the other device with no duplicate insert and no WatermelonDB create-on-existing error log."
    why_human: "Server-side classification is proven; the client-side apply path is library behavior observable only on a device."
---

# Phase 13: Sync correctness Verification Report

**Phase Goal:** A workout deleted on one device disappears on the other after a sync, and pull can no longer lose or misclassify records.
**Verified:** 2026-12-04T08:42:26Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Residual human checks

On-device WatermelonDB apply (two-device delete/edit) is recorded in `13-HUMAN-UAT.md` and accepted as post-ship UAT.

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | ROADMAP SC1: deleting a workout or plan on one device yields a tombstone that the other device applies as a deletion | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | Server half proven: `WorkoutLogService.deleteInTransaction` and `PlanService.delete`/`regenerateFutureSchedule` insert tombs in the same tx; `SyncService.pull` returns them in `deleted` (`sync.integration.test.ts` "returns a log as created, then updated, then deleted across three pulls", "tombstones the plan, every week and every workout"). Device apply has no test — see behavior_unverified_items[0] |
| 2 | ROADMAP SC2: pull returns the full user-scoped delta from a database-clock cursor with no truncating LIMIT | ✓ VERIFIED | `sync.service.ts:255-258` uses `clock_timestamp()`; `:275-305` queries equal `workout_logs.user_id` / `plans.user_id` and `inArray` subqueries through `plans.user_id`; no `.limit` in pull; test "returns the whole caller delta even when another user holds more than 500 rows" (520 foreign workouts + 104 weeks) passed on PG17 |
| 3 | ROADMAP SC3: pull classifies rows as created or updated from server created_at, and push accepts a repeated created id as an update | ✓ VERIFIED | `splitChanges` (`sync.service.ts:148-162`) splits on `createdAt > lastPulledAt`, ties→updated, null cursor→all created; unit tests "classifies on created_at … with ties as updated" / "sends every row to created on a first pull"; push (`:356-376`) updates on existing owned id; PG test "treats a repeated created id as an update and keeps one row" |
| 4 | SYNC-03 device half: WatermelonDB applies edits instead of treating them as inserts | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | Server classification verified (#3). Client apply untested (no mobile sync test) — see behavior_unverified_items[1] |
| 5 | `sync_tombstones` has PK (table_name, record_id), users FK ON DELETE CASCADE, (user_id, deleted_at) index | ✓ VERIFIED | Direct catalog query: `sync_tombstones_table_name_record_id_pk PRIMARY KEY (table_name, record_id)`, `sync_tombstones_user_id_users_id_fk … ON DELETE CASCADE`, `sync_tombstones_user_deleted_idx`; also asserted by `migration.integration.test.ts:226-243` |
| 6 | The eight created_at/updated_at columns on the four sync tables are timestamptz | ✓ VERIFIED | Direct `information_schema` query returns `timestamp with time zone` for all eight; migration 0007 uses explicit `USING … AT TIME ZONE 'UTC'` |
| 7 | Tombstone writes are idempotent; re-delete moves deleted_at forward and keeps the original owner | ✓ VERIFIED | `insertTombstones` onConflict updates only `deleted_at`; PG test "re-deleting moves deletedAt forward and keeps the original owner" (userB re-delete leaves userA owner) |
| 8 | Tombstone reads are always filtered by user_id; another user's tombstone never appears | ✓ VERIFIED | `tombstonesSince` always predicates `eq(syncTombstones.userId, userId)`; PG test "reads a user's tombstones and never returns another user's"; pull-level test also checks a stranger's pull |
| 9 | Migration contract green: 17 tables, eight ledger rows, schema.post-0007.json baseline | ✓ VERIFIED | `migration.integration.test.ts` 9/9 passed on PG17: `schemaDifferences(actual, POST_0007_SCHEMA)` empty, 17 tables, tombstone PK/FK, four `*_updated_at` indexes, 8-row ledger, second-run no-op |
| 10 | WorkoutLogService.delete removes the row and its activity entry and writes a workout_logs tombstone in the same transaction | ✓ VERIFIED | `deleteInTransaction` deletes `activityEntries`, calls `insertTombstones` (:642) then deletes the row (:644) inside `tx`; PG test "writes one owner-correct tombstone in the same transaction as the delete" |
| 11 | Push accepts workout_logs.deleted, tombstones and hard-deletes owned rows, and ignores missing or foreign ids | ✓ VERIFIED | `sync.service.ts:390-393` calls `deleteInTransaction(..., {ignoreMissing:true})`; PG tests "accepts a pushed workout delete…", "ignores a pushed delete for an id that does not exist", "ignores a pushed delete for another user's workout" |
| 12 | Plans, plan_weeks and plan_workouts remain read-only through push and still return 403 | ✓ VERIFIED | `assertPushAllowed` throws 403 `PLAN_SYNC_READ_ONLY` for any created/updated/deleted on those tables; `sync-lockdown.test.ts` 7/7 (rejects every op × 3 tables, allows workout deletes) |
| 13 | Pull takes its upper bound from PostgreSQL `clock_timestamp()` and returns timestamp = db_now − 10 s | ✓ VERIFIED | `sync.service.ts:255-258` reads `clock_timestamp()` through `db.execute`; `resolveCursor` subtracts `SYNC_CURSOR_OVERLAP_MS = 10_000`; unit tests assert exact 10 s and explicit-overlap math; three-pull PG test consumes the returned timestamps |
| 14 | Deleted ids are grouped per table, exclude ids live in the same response, and never duplicate a live id | ✓ VERIFIED | `buildDeletedIds` groups by table, skips unknown tables and `liveIds`; unit tests "groups ids under the correct table" / "drops ids that are live in the same response"; PG `expectNoDuplicates` on cascade and regeneration pulls |
| 15 | Deleting a plan writes tombstones for the plan and every week/workout before the FK cascade removes them | ✓ VERIFIED | `plan.service.ts:414-429` enumerates weeks/workouts then `insertTombstones` before `tx.delete(plans)`; PG test "tombstones the plan, every week and every workout when a plan is deleted" (no tombstones would be impossible after cascade) |
| 16 | Regenerating a future schedule writes tombstones for removed weeks/workouts before re-inserting replacements | ✓ VERIFIED | `regenerateFutureSchedule` tmbstones removed ids before delete/reinsert; PG test "tombstones removed weeks and workouts when an edit regenerates the future schedule" (removed ids deleted, replacement ids created, disjoint) |
| 17 | Archiving a plan during single-active enforcement bumps updated_at so the archive reaches the next pull | ✓ VERIFIED | `plan.service.ts:295` and `:528` set `{status:'archived', updatedAt: sql\`now()\`}`; PG test "bumps an archived plan past the cursor so the archive reaches the next pull" sees it in `plans.updated` (not created) |
| 18 | Tombstones older than 90 days are pruned on startup; overlap and retention documented for operators | ✓ VERIFIED | `SYNC_TOMBSTONE_RETENTION_DAYS = 90`, `pruneTombstones` age-only via `make_interval(days => N)`; PG test "prunes tombstones by age and keeps fresh ones"; `server.ts:11-13` fire-and-forget call in the listen callback; `docs/API.md` Sync section states 10 s overlap and 90-day retention (invocation itself is inspection-only) |
| 19 | CI runs both sync integration files without skips | ✓ VERIFIED | `.github/workflows/ci.yml:126-135` runs `sync.integration.test.ts` + `sync-tombstones.integration.test.ts` in the migration matrix with `RUN_DB_TESTS=1` and a JSON-reporter no-skips assertion |

**Score:** 17/19 truths verified (2 present, behavior-unverified)

### Deferred Items

None. Requirements SYNC-01..03 are all scoped to this phase; no identified item is deferred to Phase 14.

### Required Artifacts

`gsd-tools query verify.artifacts` → `all_passed: true` for every declared entry across the four plans (15 entries, 14 unique files).

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `packages/backend/src/db/schema/sync-tombstones.ts` | Drizzle table, PK, cascade FK, index | ✓ VERIFIED | 14 lines, exported through the schema barrel |
| `packages/backend/src/services/sync-tombstone.service.ts` | insert/read/prune + retention constant | ✓ VERIFIED | Exports `SYNC_TOMBSTONE_RETENTION_DAYS`, `SYNC_TABLE_NAMES`, `insertTombstones`, `tombstonesSince`, `pruneTombstones` |
| `packages/backend/migrations/schema.post-0007.json` | frozen post-0007 manifest | ✓ VERIFIED | Consumed by `POST_0007_SCHEMA`; diff empty in fresh/legacy/adoption/no-op tests |
| `packages/backend/src/tests/sync-tombstones.integration.test.ts` | real-PG tombstone proof | ✓ VERIFIED | 3/3 passed |
| `packages/backend/src/services/workout-log.service.ts` | shared transactional delete | ✓ VERIFIED | `deleteInTransaction` used by HTTP delete and push |
| `packages/backend/src/services/sync.service.ts` | pull rewrite + idempotent push | ✓ VERIFIED | 416 lines; pure helpers exported and imported by tests |
| `packages/backend/src/tests/sync.integration.test.ts` | real-PG push/pull proof | ✓ VERIFIED | 12/12 passed |
| `packages/backend/src/tests/sync-pull.test.ts` | unit coverage for cursor/split/assembly | ✓ VERIFIED | 10/10 passed |
| `packages/backend/src/services/plan.service.ts` | cascade/regeneration tombstones + archive bump | ✓ VERIFIED | Three write sites wired to `insertTombstones`/`sql\`now()\`` |
| `packages/backend/src/server.ts` | startup prune | ✓ VERIFIED | `pruneTombstones()` called once in the listen callback, failure logged |
| `.github/workflows/ci.yml` | sync suites in the no-skips matrix | ✓ VERIFIED | Both files listed; skip count > 0 fails the job |
| `docs/API.md` | accurate four-table contract | ✓ VERIFIED | Tables/deletable column, created/updated split, 10 s cursor, 403 read-only, 90-day retention |
| `packages/backend/src/tests/migration.integration.test.ts` | post-0007 contract | ✓ VERIFIED | 9/9 passed |
| `packages/backend/src/tests/sync-lockdown.test.ts` | 403 read-only + workout delete allowed | ✓ VERIFIED | 7/7 passed |

### Key Link Verification

`gsd-tools query verify.key-links` → `all_verified: true`, 12/12.

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `db/schema/sync-tombstones.ts` | `db/schema/index.ts` | barrel export | ✓ WIRED | `export * from './sync-tombstones'` |
| `sync-tombstone.service.ts` | `schema/sync-tombstones.ts` | drizzle insert/select/delete | ✓ WIRED | all three emitted |
| `migration.integration.test.ts` | `schema.post-0007.json` | `POST_0007_SCHEMA` | ✓ WIRED | read + compared |
| `sync.service.ts` | `workout-log.service.ts` | `deleteInTransaction` with `ignoreMissing` | ✓ WIRED | push delete loop |
| `workout-log.service.ts` | `sync-tombstone.service.ts` | `insertTombstones` inside delete tx | ✓ WIRED | before hard delete |
| `sync-lockdown.test.ts` | `sync.service.ts` | `assertPushAllowed` fixture | ✓ WIRED | 4 assertions |
| `sync.service.ts` | `sync-tombstone.service.ts` | `tombstonesSince` in pull | ✓ WIRED | fifth query of the `Promise.all` |
| `sync.service.ts` | `schema/plan-weeks.ts` | `inArray` scoped through `plans.user_id` | ✓ WIRED | also `plan_workouts` via `planWeeks.id` |
| `sync-pull.test.ts` | `sync.service.ts` | direct imports of pure helpers | ✓ WIRED | 5 named imports |
| `plan.service.ts` | `sync-tombstone.service.ts` | `insertTombstones` before cascade/regeneration deletes | ✓ WIRED | lines 425, 912 |
| `server.ts` | `sync-tombstone.service.ts` | `pruneTombstones` at startup | ✓ WIRED | listen callback |
| `.github/workflows/ci.yml` | `sync.integration.test.ts` | vitest file list | ✓ WIRED | with no-skips gate |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `SyncService.pull` | `changes.workout_logs` | `db.select().from(workoutLogs)` + user/window predicates | Yes (PG rows) | ✓ FLOWING |
| `SyncService.pull` | `changes.plans` | `db.select().from(plans)` + `user_id` | Yes | ✓ FLOWING |
| `SyncService.pull` | `changes.plan_weeks` | `inArray(planWeeks.planId, userPlanIds)` | Yes | ✓ FLOWING |
| `SyncService.pull` | `changes.plan_workouts` | `inArray(planWorkouts.planWeekId, userWeekIds)` | Yes | ✓ FLOWING |
| `SyncService.pull` | `changes.*.deleted` | `tombstonesSince(userId, cursor, dbNow)` | Yes (tombstone rows) | ✓ FLOWING |
| `SyncService.pull` | `timestamp` | `SELECT clock_timestamp()` → `resolveCursor` | Yes (DB clock) | ✓ FLOWING |
| push delete | tombstone row | `insertTombstones` in `deleteInTransaction` tx | Yes | ✓ FLOWING |

No static returns, hardcoded literals or mocks in the sync path.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Typecheck | `cd packages/backend && npx tsc --noEmit` | exit 0 | ✓ PASS |
| Full unit suite (DB suites skipped) | `npx vitest run` | 615 passed / 68 skipped, exit 0 | ✓ PASS |
| Sync + migration suites on PG17 | `RUN_DB_TESTS=1 DATABASE_URL=postgres://cadence:changeme@127.0.0.1:5432/cadence_test npx vitest run src/tests/sync.integration.test.ts src/tests/sync-tombstones.integration.test.ts src/tests/migration.integration.test.ts` | 24/24 passed, exit 0 | ✓ PASS |
| Full suite with DB | `RUN_DB_TESTS=1 … npx vitest run` | 680 passed / 3 skipped (restore.integration: no host psql/pg_dump), 0 failed | ✓ PASS |
| Tombstone table shape | `docker exec cadence-db-1 psql … pg_constraint / pg_indexes / information_schema` | PK, cascade FK, 5 indexes, 8 timestamptz columns | ✓ PASS |
| No truncating LIMIT | `grep -n "limit" src/services/sync.service.ts src/services/sync-tombstone.service.ts` | only `.limit(1)` in push existence checks | ✓ PASS |

### Probe Execution

N/A — no phase-declared or conventional `scripts/*/tests/probe-*.sh` probes exist for this phase.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| SYNC-01 | 13-01, 13-02, 13-03, 13-04 | Deleted workout removed on the other device after sync (tombstones, not silence) | ✓ SATISFIED (server), ⚠️ device apply unverified | Tombstone table + service; delete sites in workout/plan/regeneration; pull `deleted`; 12 PG tests |
| SYNC-02 | 13-03 | Pull cannot lose records: single cursor never advances past returned rows; week/workout queries user-scoped in SQL | ✓ SATISFIED | DB-clock cursor − 10 s, no LIMIT, SQL subquery scoping; >500-row and cross-user PG tests |
| SYNC-03 | 13-02, 13-03 | Pull reports created vs updated correctly; WatermelonDB applies edits instead of inserts | ✓ SATISFIED (server), ⚠️ device apply unverified | created_at split + push idempotency proven; client apply is library behavior |

No orphaned requirements: REQUIREMENTS.md maps only SYNC-01..03 to Phase 13 and all three appear in plan frontmatter (`SYNC-01` ×4, `SYNC-02`/`SYNC-03` in 13-03).

### Test Quality Audit

| Test File | Linked Req | Active | Skipped | Circular | Assertion Level | Verdict |
|-----------|-----------|--------|---------|----------|-----------------|---------|
| `sync.integration.test.ts` | SYNC-01..03 | 12 | 0 | No | Behavioral (3-pull state machine, delta contents, id sets, cascade) | ✓ Adequate |
| `sync-tombstones.integration.test.ts` | SYNC-01 | 3 | 0 | No | Value (owner, timestamps, exact id sets) | ✓ Adequate |
| `sync-pull.test.ts` | SYNC-02, SYNC-03 | 10 | 0 | No | Value (cursor math, bucket membership) | ✓ Adequate |
| `sync-lockdown.test.ts` | SYNC-01 | 7 | 0 | No | Value (403 code/status, allowed deletes) | ✓ Adequate |
| `migration.integration.test.ts` | SYNC-01 | 9 | 0 | No | Behavioral (full schema diff, ledger, no-op rerun) | ✓ Adequate |

**Disabled tests on requirements:** 0 → no blocker. DB suites are `describe.skip` only when `RUN_DB_TESTS` is unset; CI sets it and fails the job on any skipped test.
**Circular patterns detected:** 0 — expected values are hand-written ids/assertions, not generated by the system under test.
**Insufficient assertions:** 0 for the phase requirements.

### Decision Coverage

Skipped — `.planning/phases/13-sync-correctness/` contains no `*-CONTEXT.md` / `<decisions>` block.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No debt markers (`TBD`/`FIXME`/`XXX`), no placeholders, no empty handlers in the changed files | — | None |
| `packages/backend/src/services/workout-log.service.ts` | 345-346, 495 | Sync row `created_at`/`updated_at` written from the Node clock while the pull cursor uses the DB clock | ℹ️ Info | No loss with co-located clocks (Compose/CI share the host clock) and the 10 s overlap absorbs small skew; skew > 10 s with Node behind DB could skip a window. Documented residual risk from 13-RESEARCH §3.3, not a must-have. |

### Human Verification Required

#### 1. Two-device deletion propagation (workout and plan)

**Test:** Sync two devices. Delete a workout on device A; sync device B. Repeat for a plan that has weeks/workouts.
**Expected:** The workout disappears on B. The plan and its weeks/workouts disappear on B. Nothing resurrects on the next sync.
**Why human:** WatermelonDB's on-device apply of `changes[table].deleted` has no automated test; the mobile package only tests `src/utils/*`.

#### 2. Two-device edit application (created vs updated)

**Test:** Create a workout on A, sync both, edit it on B, sync A while watching A's logs and row count.
**Expected:** A updates the row in place (no duplicate, no `[Sync] Server wants client to create record … already exists locally` error). A record created after the cursor arrives as `created`.
**Why human:** The server-side split is proven; the client apply path is WatermelonDB runtime behavior observable only on a device.

### Gaps Summary

No blocking gaps. Every roadmap success criterion and every PLAN frontmatter truth is satisfied on the server, and each one has real-PostgreSQL or deterministic unit evidence (24 DB-gated tests plus 615 unit tests, 0 failures). The only unproven items are the two client-side application steps that require a running device: applying a tombstone as a deletion and applying an edit instead of an insert. Both paths are wired (standard WatermelonDB `synchronize`, all four tables present in the mobile schema, a UUID id generator that satisfies the backend id validator), so this is an evidence gap rather than a suspected defect.

---

_Verified: 2026-12-04T08:42:26Z_
_Verifier: the agent (gsd-verifier)_
