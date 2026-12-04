---
phase: 10
slug: runner-depth
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-01
---

# Phase 10 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Derived from `10-RESEARCH.md` § Validation Architecture. Task IDs are finalized by the planner.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.1.10 (backend only) |
| **Config file** | `packages/backend/vitest.config.ts` (`singleThread: true`, 30s timeouts) |
| **Quick run command** | `cd packages/backend && npx vitest run src/tests/<file>` |
| **Full suite command** | `cd packages/backend && npx vitest run` |
| **Migration matrix (needs DB)** | `RUN_DB_TESTS=1 npx vitest run src/tests/migration.integration.test.ts` |
| **Web verification** | `npm run typecheck -w packages/web && npm run build -w packages/web` |
| **Estimated runtime** | ~3s full backend suite; migration matrix requires a live PG |

---

## Sampling Rate

- **After every task commit:** the specific new/edited test file for that task.
- **After every plan wave:** `cd packages/backend && npx vitest run` (full suite).
- **Before `/gsd-verify-work`:** full suite green + `RUN_DB_TESTS=1` migration matrix green + web typecheck/build green.
- **Max feedback latency:** 30 seconds (excluding DB-backed migration runs).

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| TBD | 10-xx | 1 | RUN-01 | — | `parseDuration`/`formatDuration` reject malformed input without ReDoS | unit | `npx vitest run src/tests/projection.test.ts -t "duration"` | ❌ W0 | ⬜ pending |
| TBD | 10-xx | 1 | RUN-01 | — | Projection refuses to guess when evidence is insufficient | unit | `npx vitest run src/tests/projection.test.ts -t "recent"` | ❌ W0 | ⬜ pending |
| TBD | 10-xx | 1 | RUN-01 | — | Riegel projection is deterministic and pinned to `asOfDate` | unit | `npx vitest run src/tests/projection.test.ts -t "riegel"` | ❌ W0 | ⬜ pending |
| TBD | 10-xx | 2 | RUN-01 | T-10-IDOR | `GET /plans/:id/projection` scoped to owning user; 404 otherwise | HTTP | `npx vitest run src/tests/plan.test.ts -t "projection"` | ✅ extend | ⬜ pending |
| TBD | 10-xx | 2 | RUN-02 | — | `PlanService.share` deep-copies weeks/workouts and resets progress | unit | `npx vitest run src/tests/plan-share.test.ts` | ❌ W0 | ⬜ pending |
| TBD | 10-xx | 2 | RUN-02 | T-10-IMMUTABLE | Share performs zero writes against the source plan | unit | `npx vitest run src/tests/plan-share.test.ts -t "immutable"` | ❌ W0 | ⬜ pending |
| TBD | 10-xx | 2 | RUN-02 | T-10-IDOR | Share rejects unknown recipient (404) and self-share (400) | unit + HTTP | `npx vitest run src/tests/plan-share-routes.test.ts` | ❌ W0 | ⬜ pending |
| TBD | 10-xx | 3 | RUN-03 | — | PR celebration keyed to winning log; repeat sync inserts nothing | unit | `npx vitest run src/tests/celebration.test.ts -t "personal record"` | ❌ W0 | ⬜ pending |
| TBD | 10-xx | 3 | RUN-03 | T-10-REPLAY | Streak thresholds fire exactly once via unique constraint | unit | `npx vitest run src/tests/celebration.test.ts -t "streak"` | ❌ W0 | ⬜ pending |
| TBD | 10-xx | 3 | RUN-03 | T-10-IDOR | Celebration read/ack scoped to owner; foreign id → 404 | HTTP | `npx vitest run src/tests/celebration-routes.test.ts` | ❌ W0 | ⬜ pending |
| TBD | 10-xx | 4 | RUN-01/02/03 | — | Migration 0004 ledger/schema matrix stays green | integration (DB) | `RUN_DB_TESTS=1 npx vitest run src/tests/migration.integration.test.ts` | ✅ extend | ⬜ pending |
| TBD | 10-xx | 4 | REG-01/02 | — | Existing plan + dashboard suites unchanged | regression | `npx vitest run src/tests/plan.test.ts src/tests/dashboard.test.ts` | ✅ | ⬜ pending |
| TBD | 10-xx | 4 | REG-04 | — | Web compiles with new UI | build | `npm run typecheck -w packages/web && npm run build -w packages/web` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/backend/src/tests/projection.test.ts` — RUN-01 math + sufficiency gates
- [ ] `packages/backend/src/tests/plan-share.test.ts` — RUN-02 service behavior with mocked transaction
- [ ] `packages/backend/src/tests/plan-share-routes.test.ts` — RUN-02 HTTP/auth/IDOR
- [ ] `packages/backend/src/tests/celebration.test.ts` — RUN-03 idempotency
- [ ] `packages/backend/src/tests/celebration-routes.test.ts` — RUN-03 HTTP/auth/ownership
- [ ] `migrations/schema.post-0004.json` — frozen post-migration schema snapshot
- [ ] Update `packages/backend/src/tests/migration.integration.test.ts` — `POST_0004_SCHEMA`, table count 16, ledger 5 rows
- [x] Framework install: none needed (Vitest configured; web has no test runner and the phase does not add one)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Celebration visual appearance/animation | RUN-03 | No web test runner exists in this repo | Create a PR-triggering log, load the dashboard, confirm the celebration renders once and disappears after acknowledgement |
| Share copy appears in recipient's plan list | RUN-02 | Requires two authenticated accounts against a live app | Share a plan to a second account, log in as recipient, confirm an independent paused copy appears and source is unchanged |

*All other phase behaviors have automated verification.*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
