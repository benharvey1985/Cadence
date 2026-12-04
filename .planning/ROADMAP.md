# Roadmap: Cadence

**Core Value:** Runners can create a training plan, log their workouts, and see their progress — all self-hosted, all private, all free.

## Milestones

- ✅ **v1.0 MVP** — Phases 1-7 (shipped 2026-07-18) — [archive](.planning/milestones/1.0-ROADMAP.md)
- ✅ **v1.1 Hardening & Depth** — Phases 8-12.1 (shipped 2026-12-04) — [archive](.planning/milestones/v1.1-ROADMAP.md)
- ✅ **v1.2 Hardening II** — Phases 13-14 (shipped 2026-12-04) — [archive](.planning/milestones/v1.2-ROADMAP.md)
- ✅ **v1.3 Interface & release hygiene** — unplanned release (shipped 2026-12-04) — [release notes](.planning/MILESTONES.md)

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

<details>
<summary>✅ v1.1 Hardening & Depth (Phases 8-12.1) — SHIPPED 2026-12-04</summary>

- [x] Phase 8: Test & CI Foundation (3/3 plans) — completed 2026-12-01
- [x] Phase 9: Plan Engine v2 (6/6 plans) — completed 2026-12-01
- [x] Phase 10: Runner Depth (5/5 plans) — completed 2026-12-02
- [x] Phase 10.1: Runner Depth Gap Closure (1/1 plan) — completed 2026-12-03
- [x] Phase 11: Deployment Hardening (4/4 plans) — completed 2026-12-03
- [x] Phase 12: Ops & Observability (7/7 plans) — completed 2026-12-03
- [x] Phase 12.1: v1.1 Blocker Fixes (1/1 plan) — completed 2026-12-04

Full phase detail: [v1.1 roadmap archive](.planning/milestones/v1.1-ROADMAP.md)

</details>

<details>
<summary>✅ v1.2 Hardening II (Phases 13-14) — SHIPPED 2026-12-04</summary>

- [x] Phase 13: Sync correctness — tombstones, per-table cursor, created vs updated (4 plans) (completed 2026-12-04)
- [x] Phase 14: Session & surface hardening — httpOnly refresh cookie, visibility rules, share index, operator/lean fixes (6 plans) (completed 2026-12-04)

</details>

### Phase 13: Sync correctness

**Goal**: A workout deleted on one device disappears on the other after a sync, and pull can no longer lose or misclassify records.
**Depends on**: Phase 12.1
**Requirements**: SYNC-01, SYNC-02, SYNC-03
**Success Criteria** (what must be TRUE):

  1. Deleting a workout or plan on one device yields a tombstone that the other device applies as a deletion.
  2. Pull returns the full user-scoped delta from a database-clock cursor with no truncating LIMIT.
  3. Pull classifies rows as created or updated from server created_at, and push accepts a repeated created id as an update.

**Plans:** 4/4 plans complete across 4 waves

Plans:
**Wave 1**
- [x] 13-01-PLAN.md — sync_tombstones table, timestamptz conversion, cursor indexes, post-0007 manifest (SYNC-01)

**Wave 2** *(blocked on Wave 1)*
- [x] 13-02-PLAN.md — transactional delete tombstones, idempotent created push, accepted workout deletes (SYNC-01)

**Wave 3** *(blocked on Wave 2)*
- [x] 13-03-PLAN.md — DB-clock delta pull, SQL user scoping, created/updated split, no LIMIT (SYNC-01, SYNC-02, SYNC-03)

**Wave 4** *(blocked on Wave 3)*
- [x] 13-04-PLAN.md — plan cascade and regeneration tombstones, archive cursor bump, prune, CI/docs (SYNC-01)

### Phase 14: Session & surface hardening

**Goal**: Web refresh tokens live in an httpOnly cookie, comment/club/feed visibility is enforced and tested, plan sharing is race-safe, and the remaining operator/lean findings are closed.
**Depends on**: Phase 13
**Requirements**: SEC-01, SEC-02, SEC-03, OPS-04, LEAN-01, LEAN-02
**Success Criteria** (what must be TRUE):

  1. The web client holds no refresh token in localStorage; `/auth/refresh` bootstraps from an httpOnly SameSite cookie and a page reload survives.
  2. Comments, private clubs and club-only feed entries obey a server-side visibility matrix covered by real-PostgreSQL tests.
  3. Concurrent shares produce one paused copy, enforced by a partial unique index.
  4. `upgrade.sh` records the running backend image, and the prepared restore command works from a container-only checkout.
  5. Orphan routes are removed or wired, pacing reaches the projection panel, the leaderboard drops skipped runs, and the Phase 10 report body matches its frontmatter.

**Plans:** 6/6 plans complete across 3 waves

Plans:
**Wave 1**
- [x] 14-01-PLAN.md — httpOnly refresh cookie, body/cookie response split, CSRF gate, refresh rate-limit fix (SEC-01)
- [x] 14-03-PLAN.md — migration 0008, partial share unique index, conflict-aware share racing proof (SEC-03)
- [x] 14-05-PLAN.md — deterministic upgrade image, container-only restore-apply, image contents (OPS-04)

**Wave 2** *(blocked on Wave 1)*
- [x] 14-02-PLAN.md — web in-memory tokens, cookie bootstrap, Playwright helpers (SEC-01)
- [x] 14-04-PLAN.md — comment/club/feed visibility matrix and skipped-run leaderboard (SEC-02, LEAN-02)

**Wave 3** *(blocked on Waves 1–2)*
- [x] 14-06-PLAN.md — remove progress route, wire mark-read and self-leave, projection pacing panel, W10 (LEAN-01, LEAN-02)

## Progress

**Execution Order:**
Phases execute in numeric order: 8 → 9 → 10 → 11 → 12 → 12.1 → 13 → 14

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
| 12.1 — v1.1 Blocker Fixes | v1.1 | 1/1 | Complete | 2026-12-04 |
| 13 — Sync correctness | v1.2 | 4/4 | Complete    | 2026-12-04 |
| 14 — Session & surface hardening | v1.2 | 6/6 | Complete    | 2026-12-04 |

---

*Roadmap updated: 2026-12-04 — v1.2 Hardening II shipped*
