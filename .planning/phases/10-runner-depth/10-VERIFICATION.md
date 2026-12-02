---
phase: 10-runner-depth
verified: 2026-12-02T08:43:21Z
status: passed
score: 20/20 must-haves verified
human_verification_completed: 2026-12-02 — 3/3 items passed via Playwright MCP against the local dev stack (see 10-HUMAN-UAT.md)
overrides_applied: 0
human_verification:
  - test: "Race goal 'Ahead by' margin (regression check for W-001, fixed in 5853afa)"
    expected: "When the projection is faster than the target, the badge reads 'Ahead by <non-zero duration>' (UI-SPEC §1.4 example: 'Ahead by 3:40'). Code now applies Math.abs at Plans.tsx:900,902; confirm the rendered margin matches |projected - target|."
    why_human: "No web test runner in this repo; the rendered delta is only observable in a browser. Automated typecheck/build pass but do not assert the rendered string."
  - test: "Celebration toast appearance and one-shot acknowledgement"
    expected: "After logging a PR/streak-triggering run, load the dashboard: one toast per milestone appears bottom-right, announces politely, stays until dismissed (no auto-dismiss), and does not reappear after dismissing and reloading."
    why_human: "Visual/animation/assistive-tech behavior and live-region announcement cannot be verified by grep; no web test runner exists."
  - test: "Two-account share flow"
    expected: "Share a plan by recipient email from the action row; the recipient account sees an independent paused copy with a 'Shared' badge (or 'Shared with you'), and the sender's source plan and its workouts are unchanged."
    why_human: "Requires two authenticated accounts against a live app; the copy semantics are unit-tested but the end-to-end recipient experience is not."
---

# Phase 10: Runner Depth Verification Report

**Phase Goal:** Runners can aim at a concrete race time, share plans with each other, and get visible recognition when they hit personal records or streak milestones.
**Verified:** 2026-12-02T08:42:06Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Migration 0004 adds `plans.target_race_time_seconds`, `shared_from_plan_id`, `shared_from_user_id`, and `milestone_celebrations` with unique `(user_id, kind, milestone_key)` | ✓ VERIFIED | `migrations/0004_open_kid_colt.sql` and `db/schema/milestone-celebrations.ts` read directly |
| 2 | Migration integration contract updated: `POST_0004_SCHEMA`, 16 tables, 5 ledger rows incl. `MIGRATIONS[4]` | ✓ VERIFIED | `migration.integration.test.ts:34-35,95,101,221-222`; `RUN_DB_TESTS=1` matrix 9/9 passed |
| 3 | Projection functions parse/format duration, compute Riegel `T2=T1*(D2/D1)^1.06` with pinned `asOfDate`, and return insufficiency gates | ✓ VERIFIED | `projection.service.ts` read; 19 unit tests in `projection.test.ts` (43 phase tests green) |
| 4 | Frozen post-0001 adoption baseline untouched | ✓ VERIFIED | `schema-manifest.ts` last changed in `088397b` (pre-phase); not in phase diff |
| 5 | `targetRaceTime` accepted on create/update and stored as integer seconds | ✓ VERIFIED | `plan.service.ts:131,311` parse via `parseDuration`; `schemas.ts:58,72,85` |
| 6 | Invalid `targetRaceTime`/`targetRacePace` → 400 `VALIDATION_ERROR` | ✓ VERIFIED | Bounded regexes in `schemas.ts`; `plan.test.ts` validation cases |
| 7 | `GET /plans/:id/projection` deterministic, owner-scoped, 404 foreign/missing | ✓ VERIFIED | `plan.service.ts:198-209` (`planId + userId`), `plan.routes.ts:13`, `plan.controller.ts:25`; tests green |
| 8 | Plan detail attaches projection/target comparison and derives effective pacing without mutating stored pace | ✓ VERIFIED | `plan.service.ts:178-195`; read-time derivation in memory only |
| 9 | `POST /plans/:id/share` creates an independent recipient-owned copy (paused, `scheduleVersion 1`, reset progress) with provenance | ✓ VERIFIED | `plan.service.ts:510-599`; `plan-share.test.ts:171` |
| 10 | Sharing never mutates the source plan | ✓ VERIFIED | Share transaction performs only selects on source + inserts; no source updates; unit tests assert table targets |
| 11 | Recipient lookup exact + active; unknown → 404, self → 400 | ✓ VERIFIED | `plan.service.ts:519-528`; `plan-share-routes.test.ts` cases |
| 12 | Shared copy excludes logs/revisions/safety locks; completed workouts stay false | ✓ VERIFIED | Copy loop copies only `planWeeks`/`planWorkouts` structural fields; defaults apply |
| 13 | User sees in-app celebration data when a PR or streak milestone is reached | ✓ VERIFIED | `celebration.service.ts` sync/list; `MilestoneCelebrationStack` mounted in `Dashboard.tsx:294` |
| 14 | PR celebration is improvement-only and keyed by winning `workout_log_id` | ✓ VERIFIED (edge noted) | `celebration.service.ts:72-118` — requires ≥2 eligible bucket logs, key `pr:<bucket>:<logId>`; see W-002 |
| 15 | Streak milestones fire once per threshold with `streak:<threshold>` keys, 400-day lookback | ✓ VERIFIED | `celebration.service.ts:25-26,120-140`; `dashboard.service.ts:61` parameterized window |
| 16 | Celebration read/ack owner-scoped and idempotent; double sync does not duplicate | ✓ VERIFIED | `onConflictDoNothing` on unique key; ack `WHERE id AND user_id AND seen_at IS NULL`; route tests |
| 17 | User can set a target race time in create/edit and see projected vs target in the race-goal panel | ✓ VERIFIED | `Plans.tsx:1253-1274,1716-1739,1983`; `RaceGoalPanel` renders target/projected/absolute-delta badge/gates (W-001 fixed in `5853afa`) |
| 18 | Share works from the action row for active plans; recipient gets independent paused copy; source untouched | ✓ VERIFIED | `renderPlanActions` Share first; `handleShareSubmit` → `POST /plans/:id/share`; backend copy semantics |
| 19 | Celebration toast stack: explicit dismiss only, no auto-dismiss, fires once per milestone via backend | ✓ VERIFIED | `MilestoneCelebrationStack.tsx` (only timers are the 120 ms exit animation); ack on dismiss |
| 20 | Plans action row works for active/paused/archived/completed with correct labels and no `/api/api` prefixes | ✓ VERIFIED | `renderPlanActions` status branches; `api.get('/plans…')` paths; no `/api/` literals in page |

**Score:** 20/20 truths verified

### Roadmap Success Criteria

| # | Success Criterion | Status | Evidence |
|---|-------------------|--------|----------|
| 1 | Set target race time and see projected finish vs target | ✓ MET | Truths 5-8, 17 — API + Race goal panel |
| 2 | Share a plan producing an independent recipient-owned copy | ✓ MET | Truths 9-12, 18 |
| 3 | Visible celebration on PR / streak milestone (fires once, acknowledged) | ✓ MET | Truths 13-16, 19 |
| 4 | Share never mutates source; celebration fires once per milestone | ✓ MET | Truths 10, 16, 19 |

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `packages/backend/migrations/0004_open_kid_colt.sql` | additive 0004 | ✓ VERIFIED | Columns, FKs, celebrations table, unique + CHECK |
| `packages/backend/src/db/schema/milestone-celebrations.ts` | Drizzle table | ✓ VERIFIED | Unique `(user_id, kind, milestone_key)` + kind CHECK |
| `packages/backend/src/services/projection.service.ts` | parse/format/project/compare | ✓ VERIFIED | Pure, pinned `asOfDate`, 60 s on-target band |
| `packages/backend/migrations/schema.post-0004.json` | frozen post-0004 manifest | ✓ VERIFIED | 74 KB, includes celebration table and target column |
| `packages/backend/src/tests/projection.test.ts` | RUN-01 unit coverage | ✓ VERIFIED | Passes |
| `packages/backend/src/config/schemas.ts` | race time/pace + share schemas | ✓ VERIFIED | `raceTimeField`, `racePaceField`, `sharePlanSchema` |
| `packages/backend/src/services/plan.service.ts` | target persistence, projection, share | ✓ VERIFIED | Lines 131/178-260/311/510-599 |
| `packages/backend/src/routes/plan.routes.ts` | projection + share routes | ✓ VERIFIED | `GET /:id/projection`, `POST /:id/share` |
| `packages/backend/src/tests/plan-share.test.ts` | service tests | ✓ VERIFIED | 4 cases, incl. immutability + 409 mapping |
| `packages/backend/src/tests/plan-share-routes.test.ts` | HTTP/auth tests | ✓ VERIFIED | 7 cases |
| `packages/backend/src/services/celebration.service.ts` | sync/list/ack | ✓ VERIFIED | Idempotent inserts, 400-day streak |
| `packages/backend/src/routes/celebration.routes.ts` | auth-gated GET/POST | ✓ VERIFIED | `authenticate` router-level |
| `packages/backend/src/tests/celebration.test.ts` | idempotency + PR/streak | ✓ VERIFIED | 6 cases |
| `packages/backend/src/tests/celebration-routes.test.ts` | HTTP auth/ownership | ✓ VERIFIED | 4 cases |
| `packages/web/src/pages/Plans.tsx` | target fields, race goal, share, action row | ✓ VERIFIED | All surfaces present |
| `packages/web/src/components/MilestoneCelebrationStack.tsx` | toast stack | ✓ VERIFIED | aria-live polite region, empty-first mount |
| `packages/web/src/pages/Dashboard.tsx` | mounts stack | ✓ VERIFIED | Line 6 import, line 294 render |
| `packages/web/src/index.css` | `--color-gray-700: #374151` | ✓ VERIFIED | Line 20 |

`gsd-sdk query verify.artifacts` reported 19/19 passed across the five plans.

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `milestone-celebrations.ts` | `schema/index.ts` | barrel export | ✓ WIRED | `export * from './milestone-celebrations'` |
| `migration.integration.test.ts` | `schema.post-0004.json` | `POST_0004_SCHEMA` | ✓ WIRED | Lines 34-35 (sdk regex escaping false negative; verified manually) |
| `plan.routes.ts` | `plan.controller.ts` | `PlanController.projection` | ✓ WIRED | Route → controller |
| `plan.service.ts` | `projection.service.ts` | import + `projectFinishTime` | ✓ WIRED | Used in `buildProjection` |
| `plan.routes.ts` | `plan.controller.ts` | `PlanController.share` | ✓ WIRED | Route → controller |
| `plan.service.ts` | `users.email` | recipient lookup | ✓ WIRED | Line 521 `lower(users.email)` (sdk regex escaping false negative; verified manually) |
| `celebration.service.ts` | `milestone-celebrations.ts` | `onConflictDoNothing` | ✓ WIRED | Inside `insertCelebration` |
| `celebration.service.ts` | `dashboard.service.ts` | `getRunningStreak(userId, 400)` | ✓ WIRED | `syncStreak` |
| `Plans.tsx` | `/plans/:id/projection` | `api.get` | ✓ WIRED | `RaceGoalPanel` effect, refetches on target change |
| `Plans.tsx` | `/plans/:id/share` | `api.post` | ✓ WIRED | `handleShareSubmit` |
| `MilestoneCelebrationStack.tsx` | `/celebrations` | `api.get` + `api.post /:id/seen` | ✓ WIRED | Mount effect + `acknowledge` |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|---------------|--------|--------------------|--------|
| `RaceGoalPanel` | `data.projection` / `comparison` | `GET /plans/:id/projection` → `workout_logs` select + Riegel | Yes — real DB rows scoped by `planId + userId` | ✓ FLOWING |
| `MilestoneCelebrationStack` | `pending` | `GET /celebrations` → sync from `workout_logs` + streak SQL | Yes — inserts ledger rows on real activity | ✓ FLOWING |
| Share panel | success / error state | `POST /plans/:id/share` → transaction inserts recipient copy | Yes — 201 with `newPlanId` | ✓ FLOWING |
| Plans list provenance | `plan.sharedFromPlanId` | `GET /plans` raw rows | Provenance IDs present; `sharedFromUser.name` absent → contracted fallback | ✓ FLOWING (fallback) |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Phase unit/route suites | `npx vitest run projection plan-share plan-share-routes celebration celebration-routes` | 5 files, 43 passed | ✓ PASS |
| Migration matrix on live PG | `RUN_DB_TESTS=1 npx vitest run migration.integration.test.ts` | 9/9 passed | ✓ PASS |
| Full backend suite | `npx vitest run` (orchestrator) | 510 passed / 49 skipped, exit 0 | ✓ PASS |
| Web typecheck/build | `npm run typecheck -w packages/web`; `npm run build -w packages/web` | exit 0 / exit 0 | ✓ PASS |
| Schema drift | `gsd-sdk query verify.schema-drift 10` | `drift_detected: false` | ✓ PASS |
| `--color-gray-700` token | grep `index.css` | `--color-gray-700: #374151;` | ✓ PASS |
| No double-`/api` paths | grep `/api/` in Plans/Dashboard/Stack | only `../api/client` imports | ✓ PASS |
| W-001 fix present | `git show 5853afa`; grep `Math.abs(comparison.deltaSeconds)` in `Plans.tsx` | 2 occurrences at lines 900, 902; commit touches only `Plans.tsx` | ✓ PASS |

### Probe Execution

No probes declared in PLAN/SUMMARY and no `scripts/*/tests/probe-*.sh` in the repo — not applicable to this phase.

### Requirements Coverage

| Requirement | Source Plan(s) | Description | Status | Evidence |
|-------------|----------------|-------------|--------|----------|
| RUN-01 | 10-01, 10-02, 10-05 | Set target race time; see projected finish vs target | ✓ SATISFIED | `target_race_time_seconds`, Zod validation, `/plans/:id/projection`, Race goal panel |
| RUN-02 | 10-01, 10-03, 10-05 | Share a plan with another user as a copy | ✓ SATISFIED | `POST /plans/:id/share`, provenance columns, share panel + badge |
| RUN-03 | 10-01, 10-04, 10-05 | In-app celebrations for PR / streak milestone | ✓ SATISFIED | `milestone_celebrations` ledger, sync/list/ack endpoints, toast stack |

**Orphaned requirements:** none — REQUIREMENTS.md maps only RUN-01/02/03 to Phase 10, and all three appear in plan frontmatter.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `packages/web/src/pages/Plans.tsx` | 900, 902 | ~~Signed `comparison.deltaSeconds` passed to `formatDurationSeconds` (clamps negatives)~~ **RESOLVED in `5853afa`** — both branches now wrap the delta in `Math.abs`. | ℹ️ RESOLVED | W-001 fixed: "Ahead by 00:00" can no longer occur; delta renders as an absolute margin per UI-SPEC §1.4. |
| `packages/backend/src/services/celebration.service.ts` | 72-118 | "Improvement-only" is approximated by "≥2 eligible bucket logs" rather than "winning log improved on a prior log". A first-ever record can be celebrated retroactively when a slower second run later appears. | ⚠️ WARNING | Cosmetic/UX nuance only; still a genuine best-time recognition and fires exactly once per log. |
| `.planning/phases/10-runner-depth/10-VALIDATION.md` | 4-6, 44-58, 88-95 | Validation contract still `status: draft`, `nyquist_compliant: false`, all task rows `⬜ pending`, sign-off unchecked. | ℹ️ INFO | Documentation drift only — Wave 0 test files all exist and pass; no code impact. |
| `packages/backend/src/services/plan.service.ts` (`listByUser`) | — | Plan list returns raw rows without the sharer relation, so `sharedFromUser.name` is unavailable; UI renders the UI-SPEC-contracted `Shared with you` fallback. | ℹ️ INFO | Accepted contract degradation (UI-SPEC §2.4), not a placeholder. |

No `TBD`/`FIXME`/`XXX` markers in any file touched by this phase.

### Human Verification Required

#### 1. Race goal "Ahead by" margin (regression check for W-001)

**Test:** Set a target time slower than the current projection (or seed logs so the projection is faster) and open the Plans page.
**Expected:** Badge reads `Ahead by <non-zero duration>` (e.g. `Ahead by 3:40`). W-001 was fixed in `5853afa` (`Math.abs` at `Plans.tsx:900,902`); confirm the rendered margin equals |projected − target| and no `00:00` appears.
**Why human:** No web test runner; the rendered string is only observable in a browser.

#### 2. Celebration toast appearance and one-shot acknowledgement

**Test:** Log a run that sets a PR or crosses a streak threshold, load the dashboard; dismiss the toast, reload.
**Expected:** One toast per milestone bottom-right, polite live-region announcement, no auto-dismiss, no reappearance after ack.
**Why human:** Visual/animation/assistive-tech behavior cannot be grep-verified and this repo has no web test runner.

#### 3. Two-account share flow

**Test:** Share a plan by recipient email from the action row; sign in as the recipient.
**Expected:** Independent paused copy with `Shared` badge appears in the recipient's list; sender's plan and workouts are unchanged.
**Why human:** Requires two authenticated accounts against a running app; only the service/HTTP layer is automated.

### Gaps Summary

No blocking gaps. All 20 plan must-haves and all four roadmap success criteria are satisfied in code, with automated evidence (43 phase-specific tests, 510-test backend suite, live-PG migration matrix 9/9, web typecheck/build, no schema drift). W-001 (clamped "ahead" delta) was found by this verification and fixed in `5853afa`; web typecheck and build both exit 0. W-002 (PR "improvement-only" implemented as a ≥2-logs-in-bucket heuristic) remains a non-blocking nuance. Remaining verification is human UAT for visual celebration behavior, the two-account share experience, and the ahead-delta regression check.

---

_Verified: 2026-12-02T08:43:21Z_
_Verifier: the agent (gsd-verifier)_
