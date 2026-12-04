# Cadence

## What This Is

An open-source, self-hosted running training platform that users deploy on their own servers. Runners can create training plans, log workouts, track progress, and connect with running clubs — all without accounts on external servers, subscriptions, ads, or data leaving their control. Built for running clubs, teams, coaches, and privacy-conscious individuals who want full control over their training data.

## Core Value

Runners can create a training plan, log their workouts, and see their progress — all self-hosted, all private, all free.

## Current State

**Shipped:** v1.1 Hardening & Depth (2026-12-04) — 7 phases, 27 plans.
Deployment hardened (single non-root image, Compose health gating, 503 readiness), plan engine extended (intermediate/advanced templates, adaptation, pacing), runner depth (projection, sharing, celebrations), and operator ops (restore, upgrade, metrics, structured logs). A milestone audit closed four blockers (feed producer, mobile UUID ids, decimal sync, web token refresh); ten medium/low findings remain as named tech debt in `.planning/v1.1-MILESTONE-AUDIT.md`.

**Shipped:** v1.2 Hardening II (2026-12-04) — 2 phases, 7 plans. Offline sync is now correct (tombstones, delta cursor, created vs updated), sessions use an httpOnly refresh cookie, visibility rules are enforced in SQL, sharing is race-free, operators get a deterministic upgrade image and a container-only restore path, and the remaining lean findings are closed.

**Shipped:** v1.3 Interface & release hygiene (2026-12-04) — unplanned release, no GSD phase. The web interface was rebuilt around `packages/web/DESIGN.md`, the refresh-token reuse bug was fixed, and the README was refreshed. No product requirements changed.

**Next Milestone Goals:** not yet defined. Run `/gsd-new-milestone`.

## Requirements

### Validated

- ✓ **AUTH-01**: User can register and log in with email/password — v1.0
- ✓ **AUTH-02**: User can log out and refresh tokens — v1.0
- ✓ **PLAN-01**: User can browse pre-built training plan templates (5K, 10K, Half Marathon, Marathon, Custom) — v1.0
- ✓ **PLAN-02**: User can customize a plan (race date, training days/week, duration) — v1.0
- ✓ **PLAN-03**: System generates a rule-based training schedule from the plan — v1.0
- ✓ **PLAN-04**: User can view and track progress on their active plan — v1.0
- ✓ **WRK-01**: User can log a workout (distance, duration, pace, perceived effort, notes) — v1.0
- ✓ **WRK-02**: User can view planned vs. actual performance — v1.0
- ✓ **WRK-03**: User can see personal records — v1.0
- ✓ **WEEK-01**: User can see this week's planned workouts in a 7-day view — v1.0
- ✓ **WEEK-02**: User can mark workouts as done/skipped — v1.0
- ✓ **WEEK-03**: User can view upcoming weeks — v1.0
- ✓ **DASH-01**: User can see monthly mileage totals — v1.0
- ✓ **DASH-02**: User can see pace trends over time — v1.0
- ✓ **DASH-03**: User can see streak tracking (consecutive running days) — v1.0
- ✓ **DASH-04**: User can see recent activity summary — v1.0
- ✓ **DASH-05**: User can see personal bests — v1.0
- ✓ **MOB-01**: Mobile apps (iOS & Android) can display weekly workouts — v1.0
- ✓ **MOB-02**: Mobile apps can log workouts with timer option — v1.0
- ✓ **MOB-03**: Mobile apps can show progress and stats — v1.0
- ✓ **MOB-04**: Mobile apps work offline and sync when connected — v1.0
- ✓ **COMM-01**: User can create running groups/clubs — v1.0
- ✓ **COMM-02**: User can add friends and view their activity — v1.0
- ✓ **COMM-03**: User can send messages to other users — v1.0
- ✓ **COMM-04**: User can view simple leaderboards (local/monthly) — v1.0
- ✓ **COMM-05**: User can comment on workouts — v1.0
- ✓ **COMM-06**: User can see an activity feed — v1.0
- ✓ **ADMIN-01**: Admin can manage users — v1.0
- ✓ **ADMIN-02**: Admin can view server health/status — v1.0
- ✓ **ADMIN-03**: Admin can trigger database backups — v1.0
- ✓ **ADMIN-04**: Admin can view logs and errors — v1.0
- ✓ **DOCKER-01**: System can be deployed with Docker Compose — v1.0
- ✓ **RUN-01**: User can set a target race time and see projected finish time compared with the target — Phase 10
- ✓ **RUN-02**: User can share a training plan with another user as an independent paused copy — Phase 10
- ✓ **RUN-03**: User sees in-app celebrations on PR / streak milestones — Phase 10
- ✓ **HARD-01**: Production image uses multi-stage Alpine stages with production-only dependencies — Phase 11
- ✓ **HARD-02**: Compose health checks gate dependent startup and surface unhealthy services — Phase 11
- ✓ **OPS-01**: Admin can restore the database from a selected backup, and the app serves restored data — Phase 12
- ✓ **OPS-02**: Upgrade/migration path is documented and automated for fresh, legacy, adoption, and no-op runs — Phase 12
- ✓ **OPS-03**: Self-hosters can read a health/metrics endpoint with DB, process, and request signals, plus structured logs — Phase 12

### Active

- HARD-03..05: CI, test-coverage, and verification hardening
- ENG-01..03: Advanced templates, adaptive/injury-aware progression, race-day pacing

### Out of Scope

- SaaS/cloud platform — self-hosted only
- Paid tiers or upsells — free forever, MIT licensed
- Expert coaching advice — platform focuses on tooling, not coaching content
- Smartwatch integration — deferred
- ML-based plan optimization — future phase
- Plugin/extension system — future phase
- Multi-language support — future phase

## Context

Shipped v1.0 with 7 phases, 14 plans, and 229 tests. Tech stack: Express 5 + TypeScript + Drizzle ORM + PostgreSQL 17 backend, Vite 8 + React 19 web SPA, Expo SDK 55+ React Native mobile app, WatermelonDB offline sync, Docker Compose deployment. Built over ~16 hours on 2026-07-17/18.

Current codebase: ~882K lines TypeScript, ~10K lines TSX, 166 source files, 72 commits across 3 packages (packages/backend, packages/web, packages/mobile).

Key features shipped: JWT auth with refresh token rotation, training plan engine with periodization (base/build/peak/taper), workout logging with weekly planned-vs-actual view, real-time dashboard metrics (mileage, pace trends, streaks, PRs), Expo mobile app with offline sync via WatermelonDB, social features (clubs, friends, activity feed, comments, DMs), and admin panel (user management, health dashboard, backups, logs).

Remaining known gaps: Docker Compose health checks need refinement, DOCKER-02 (multi-stage alpine build) deferred, mobile timer/stopwatch not yet implemented.

## Constraints

- **Tech**: Backend must be self-hostable (Docker Compose), database must be PostgreSQL
- **Privacy**: Zero external calls, no tracking, no analytics — all data stays on the server
- **License**: MIT — must be free and open-source
- **Platform**: Must support iOS and Android (React Native via Expo)
- **Self-hosting**: Must be deployable on a $5-20/month VPS or home server (1GB RAM minimum)

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Self-hosted architecture | Privacy-first philosophy, no SaaS | ✓ Good |
| MIT license | Free forever, community-driven | ✓ Good |
| Docker Compose deployment | Easiest self-hosting experience | ✓ Good (health checks pending refinement) |
| React Native (Expo) for mobile | Code sharing between iOS and Android | ✓ Good |
| Express 5 | Async-native, largest ecosystem for open-source contributors | ✓ Good |
| Drizzle ORM | SQL transparency, zero code generation, ~12KB gzip | ✓ Good |
| jose 6.x JWT library | Zero-dependency, ESM-native, forced algorithm declarations | ✓ Good |
| WatermelonDB for offline sync | Built-in sync protocol, SQLite-local, relational | ✓ Good |
| Zustand + TanStack Query (mobile) | Client/server state separation, offline-first patterns | ✓ Good |
| Victory Native 41.x charts (mobile) | GPU-accelerated via Skia | ✓ Good |
| Template storage as DB seed data | DB-driven template additions without code changes | ✓ Good |
| Schedule generation upfront in transaction | Enables offline sync, simpler queries | ✓ Good |
| Free-form workout logs with nullable FK | Separates planned-log from free-form at DB level | ✓ Good |
| Real-time dashboard aggregations | All metrics computed on-demand from workout_logs | ✓ Good |
| Admin role as boolean on users table | Simplest approach, no separate roles table needed | ✓ Good |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. All shipped requirements moved to Validated
3. Core Value verified as still correct
4. Out of Scope reasoning audited
5. Context updated with current state
6. Key Decisions updated with outcomes

---

*Last updated: 2026-12-04 — v1.2 Hardening II shipped*
