# Roadmap: Cadence

**Core Value:** Runners can create a training plan, log their workouts, and see their progress — all self-hosted, all private, all free.

## Milestones

- ✅ **v1.0 MVP** — Phases 1-7 (shipped 2026-07-18)
- 🚧 **v1.1 Hardening & Depth** — Phases 8-12 (in progress)

## Phases

<details>
<summary>✅ v1.0 MVP (Phases 1-7) — SHIPPED 2026-07-18</summary>

- [x] Phase 1: Backend Foundation + Auth (2/2 plans) — completed 2026-07-17
- [x] Phase 2: Training Plan Engine (3/3 plans) — completed 2026-07-17
- [x] Phase 3: Workout Logging + Dashboard (4/4 plans) — completed 2026-07-18
- [x] Phase 4: Mobile Shell (1/1 plan) — completed 2026-07-18
- [x] Phase 5: Offline Sync (1/1 plan) — completed 2026-07-18
- [x] Phase 6: Social Features (2/2 plans) — completed 2026-07-18
- [x] Phase 7: Admin + Polish (1/1 plan) — completed 2026-07-18

</details>

### 🚧 v1.1 Hardening & Depth (In Progress)

**Milestone Goal:** Harden deployment and test infrastructure, deepen the plan engine, add runner-facing goals/sharing, and improve self-hoster operations.

- [x] **Phase 8: Test & CI Foundation** - Make the full suite reliable and add missing HTTP coverage plus verification reports (3/3 plans) — completed 2026-12-01
- [x] **Phase 9: Plan Engine v2** - Advanced templates, injury/missed-workout-aware adaptation, and race-day pacing (6/6 plans) — completed 2026-12-01
- [x] **Phase 10: Runner Depth** - Target race time projection, plan sharing, and PR/streak celebrations (5 plans, 4 waves — complete) (completed 2026-12-02)
- [x] **Phase 10.1: Runner Depth Gap Closure** - PR improvement semantics, case-safe idempotent sharing with preserved race date, clearable target time (1/1 plan) — completed 2026-12-03
- [x] **Phase 11: Deployment Hardening** - Production-only multi-stage images and Compose health gating (completed 2026-12-03)
- [x] **Phase 12: Ops & Observability** - Backup restore, automated upgrade path, and metrics/structured logs (completed 2026-12-03)

## Phase Details

### Phase 8: Test & CI Foundation ✅

**Goal**: The test suite is trustworthy enough to build the rest of the milestone on — it completes locally and in CI, covers the plan duplicate endpoint at HTTP level, and every phase leaves a verification report.
**Depends on**: Nothing (first v1.1 phase; builds on v1.0 codebase)
**Requirements**: HARD-03, HARD-04, HARD-05
**Success Criteria** (what must be TRUE):

  1. The full backend test suite runs to completion locally and in CI without timing out or hanging.
  2. The plan duplicate endpoint has HTTP-level integration tests covering success, unauthenticated access, and non-owner access.
  3. Each completed phase directory contains a verification report produced by the standard workflow.
  4. CI fails visibly and blocks merge when the suite or a verification check fails.

**Plans**: 3 plans in 2 waves ✅

- **Wave 1**: 08-01 (fix test suite timeout/duplicates) ✅, 08-02 (duplicate endpoint HTTP tests) ✅
- **Wave 2**: 08-03 (verification reports + CI gate) ✅

**Completed**: 2026-12-01

### Phase 9: Plan Engine v2 ✅

**Goal**: Runners get deeper, more realistic plans — intermediate/advanced options, adaptation that respects missed workouts and injury signals, and race-day pacing guidance.
**Depends on**: Phase 8 (reliable tests for engine changes)
**Requirements**: ENG-01, ENG-02, ENG-03
**Success Criteria** (what must be TRUE):

  1. User can choose intermediate and advanced plan templates in addition to the existing beginner templates, and generated plans reflect the selected level.
  2. Missed workouts and reported injury/pain signals adjust the upcoming schedule without auto-advancing progression.
  3. Generated plans include race-day pacing guidance derived from the plan's target pace.
  4. Existing beginner 5K generation and safety-lock behavior still pass their regression tests.

**Plans**: 6 plans in 4 waves ✅

- **Wave 1**: 09-01 (template configs, types, seed data) ✅, 09-02 (pacing service) ✅
- **Wave 2**: 09-03 (intermediate generator + dispatch) ✅, 09-04 (advanced generator + dispatch) ✅
- **Wave 3**: 09-05 (recommendation engine extension for all tiers) ✅
- **Wave 4**: 09-06 (integration: pacing attachment, regeneration preservation, full regression suite) ✅

**UI hint**: yes
**Completed**: 2026-12-01

### Phase 10: Runner Depth

**Goal**: Runners can aim at a concrete race time, share plans with each other, and get visible recognition when they hit personal records or streak milestones.
**Depends on**: Phase 9 (pacing/target pace foundation and adapted schedules)
**Requirements**: RUN-01, RUN-02, RUN-03
**Success Criteria** (what must be TRUE):

  1. User can set a target race time and see projected finish time compared with that target.
  2. User can share a training plan with another user, producing an independent copy owned by the recipient.
  3. User sees an in-app celebration when a personal record or running-streak milestone is reached.
  4. Sharing a plan never mutates the source plan, and a milestone celebration fires once per milestone.

**Plans**: 5 plans in 4 waves (10-01 through 10-05 complete)
**UI hint**: yes

### Phase 10.1: Runner Depth Gap Closure (INSERTED)

**Goal:** Close the Phase 10 review and UAT leftovers so RUN-01/02/03 behave correctly: PR milestones fire only on genuine improvement, sharing resolves the recipient deterministically without moving the race date or duplicating copies, and the target race time can be cleared.
**Requirements**: RUN-01, RUN-02, RUN-03
**Depends on:** Phase 10
**Success Criteria** (what must be TRUE):

  1. A first-ever bucket time is not celebrated; a later faster run is celebrated exactly once.
  2. Sharing to a case-variant email reaches the intended account or fails loudly; it never silently picks a different one.
  3. A shared copy targets the same race date as its source, and re-sharing the same plan does not create a second copy.
  4. A target race time can be cleared, and the Plans page has no duplicate share-panel ids.

**Plans:** 1/1 plans complete

Plans:

- [x] 10.1-01-PLAN.md — PR semantics, share identity/date/idempotency, clearable target time, share-panel DOM ids

### Phase 11: Deployment Hardening

**Goal**: Self-hosters get production images containing only production dependencies and a Compose stack whose health checks gate dependent startup.
**Depends on**: Phase 8 (CI can validate image and compose behavior)
**Requirements**: HARD-01, HARD-02
**Success Criteria** (what must be TRUE):

  1. Production images are built from multi-stage Alpine stages and contain only production dependencies.
  2. Docker Compose health checks gate dependent service startup, so backend/web do not start against an unhealthy database.
  3. An unhealthy service is surfaced as unhealthy rather than silently running.
  4. The production container runs as a non-root user and its health endpoint responds.

**Plans:** 4/4 plans complete
Plans:
**Wave 1**

- [x] 11-01-PLAN.md — readiness 200/503 contract and pool error survival (HARD-02)
- [x] 11-02-PLAN.md — four-stage image with SPA, prod-only deps, pg_dump, BACKUP_DIR (HARD-01)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 11-03-PLAN.md — compose dev profile, backup volume, operator docs (HARD-02)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 11-04-PLAN.md — CI image boot, readiness, and compose contract (HARD-01, HARD-02)

### Phase 12: Ops & Observability

**Goal**: Self-hosters can recover from backups, upgrade between releases safely, and monitor the running system without external services.
**Depends on**: Phase 11 (deployment surfaces and health checks in place)
**Requirements**: OPS-01, OPS-02, OPS-03
**Success Criteria** (what must be TRUE):

  1. Admin can restore the database from a selected backup, and the app serves restored data afterward.
  2. The upgrade/migration path between releases is documented and automated, covering fresh, legacy, adoption, and no-op runs.
  3. Self-hosters can read a health/metrics endpoint exposing database, process, and request signals, with structured logs.
  4. Restore rejects a missing or invalid backup with a clear error and leaves the current database untouched.

**Plans:** 7/7 plans complete across 4 waves

Plans:
**Wave 1**

- [x] 12-01-PLAN.md — restore prepare surface: maintenance flag, health `mode`, backup validation, `POST /admin/restore/prepare` (OPS-01, OPS-03)
- [x] 12-03-PLAN.md — structured logs: validated `LOG_DIR`, pino dual-write, 10 MB rotation (OPS-03)
- [x] 12-04-PLAN.md — `scripts/restore.sh`: snapshot, typed confirm, backend termination, single-transaction apply (OPS-01)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 12-02-PLAN.md — public JSON `/api/metrics`: process, pool, probe, HTTP signals (OPS-03)
- [x] 12-06-PLAN.md — admin Backups “Prepare restore” action with verbatim command and maintenance banner (OPS-01)

**Wave 3** *(blocked on Wave 2 completion)*

- [x] 12-05-PLAN.md — `scripts/upgrade.sh`, `.upgrade-state.json`, previous-release fixture, `upgrade-from-fixture` CI job (OPS-02)

**Wave 4** *(blocked on Wave 3 completion)*

- [x] 12-07-PLAN.md — rewrite restore/upgrade/monitoring docs and config tables (OPS-01, OPS-02, OPS-03)

**UI hint**: yes

### Phase 12.1: v1.1 Blocker Fixes (gap closure)
**Goal**: Close the four blockers found by the v1.1 milestone audit so the shipped app's social feed, mobile sync and web sessions actually work.
**Depends on**: Phase 12
**Requirements**: HARD-05 (verification), plus the v1.0 surfaces the audit named
**Success Criteria** (what must be TRUE):
  1. Creating/updating a workout writes an `activity_entries` row, and a friend's feed shows it.
  2. An offline mobile workout syncs: local ids are UUIDs, push returns 2xx.
  3. Pulled decimal columns are numbers on the client (no zeroed distances).
  4. The web client refreshes an expired access token and retries once, or logs out cleanly.

**Plans**: 1/1 plans executed
- [x] 12.1-01-PLAN.md

## Progress

**Execution Order:**
Phases execute in numeric order: 8 → 9 → 10 → 11 → 12

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1 — Backend Foundation + Auth | v1.0 | 2/2 | Complete | 2026-07-17 |
| 2 — Training Plan Engine | v1.0 | 3/3 | Complete | 2026-07-17 |
| 3 — Workout Logging + Dashboard | v1.0 | 4/4 | Complete | 2026-07-18 |
| 4 — Mobile Shell | v1.0 | 1/1 | Complete | 2026-07-18 |
| 5 — Offline Sync | v1.0 | 1/1 | Complete | 2026-07-18 |
| 6 — Social Features | v1.0 | 2/2 | Complete | 2026-07-18 |
| 7 — Admin + Polish | v1.0 | 1/1 | Complete | 2026-07-18 |
| 8 — Test & CI Foundation | v1.1 | 3/3 | Complete | 2026-12-01 |
| 9 — Plan Engine v2 | v1.1 | 6/6 | Complete | 2026-12-01 |
| 10 — Runner Depth | v1.1 | 5/5 | Complete    | 2026-12-02 |
| 10.1 — Runner Depth Gap Closure | v1.1 | 1/1 | Complete | 2026-12-03 |
| 11 — Deployment Hardening | v1.1 | 4/4 | Complete    | 2026-12-03 |
| 12 — Ops & Observability | v1.1 | 7/7 | Complete | 2026-12-03 |
| 12.1 — v1.1 Blocker Fixes | v1.1 | 1/1 | In Progress | - |

---

*Roadmap updated: 2026-12-01 — Phase 9 complete (6/6 plans), Phase 8 complete*
