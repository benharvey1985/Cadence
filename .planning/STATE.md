---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
current_phase: "05 — In Progress (1/1 plans: 05-01)"
status: in_progress
last_updated: "2026-07-18T08:12:12.348Z"
progress:
  total_phases: 7
  completed_phases: 5
  total_plans: 12
  completed_plans: 11
  percent: 71
---

# STATE: Cadence

**Last updated:** 2026-07-18
**Current phase:** 05 — In Progress (1/1 plans: 05-01)

---

## Project Reference

**Core value:** Runners can create a training plan, log their workouts, and see their progress — all self-hosted, all private, all free.
**Milestone:** v1 — MVP
**License:** MIT
**Repository:** Not yet created

### Key Constraints

- Self-hosted via Docker Compose on $5-20/month VPS or home server (1GB RAM min)
- PostgreSQL 17 database, Express 5 + TypeScript backend, React Native (Expo) mobile
- Zero external calls, no tracking, no analytics — all data stays on the server
- Must support iOS and Android (React Native via Expo SDK 55+)

---

## Current Position

| Dimension | Value |
|-----------|-------|
| **Phase** | Phase 5: Offline Sync |
| **Plan** | 05-01 Completed (Backend sync endpoint + WatermelonDB schema/models + offline-first screens) |
| **Status** | In Progress (1 of 1 plan) |
| **Progress** | ████████████████████████ (95%) |

**Phase goal:** Runners can use the mobile app offline and their data syncs automatically when connectivity returns

---

## Performance Metrics

*(Captured during phase transitions — all metrics start at baseline)*

| Metric | Current | Target | Trend |
|--------|---------|--------|-------|
| **Requirements completed** | 27/37 | 37/37 | ↑ |
| **Phases completed** | 5/7 | 7/7 | ↑ |
| **Plans completed** | 11/11 | 11/11 | ↑ |

---
| Phase 03-workout-logging-dashboard P03 | 2 min | 3 tasks | 6 files |
| Phase 03-workout-logging-dashboard P04 | < 1 min | 2 tasks | 6 files |
| Phase 04-mobile-shell P01 | 29 min | 3 tasks | 21 files |
| Phase 05-offline-sync P01 | 8 min | 3 tasks | 27 files |

## Accumulated Context

### Active Decisions

| Decision | Option Chosen | Rationale | Made When |
|----------|--------------|-----------|-----------|
| Backend framework | Express 5 | Async-native, largest ecosystem for open-source contributors | Initial |
| ORM | Drizzle | SQL transparency, zero code generation, ~12KB gzip | Initial |
| JWT library | jose 6.x | Zero-dependency, ESM-native, forced algorithm declarations | Initial |
| Mobile framework | React Native (Expo SDK 55+) | Code sharing, managed build pipeline | Initial |
| Offline sync | WatermelonDB 4.0+ | Built-in sync protocol, SQLite-local, relational | Initial |
| State management (mobile) | Zustand + TanStack Query | Client/server state separation, offline-first patterns | Initial |
| Charts (mobile) | Victory Native 41.x | GPU-accelerated via Skia | Initial |
| Deployment | Docker Compose, multi-stage build, alpine base | Small image (~200MB), self-hosted VPS profile | Initial |
| Template storage | PostgreSQL seed data via Drizzle (D-12) | DB-driven template additions without code changes (D-17) | Phase 2 |
| Schedule generation | All weeks generated upfront in transaction (D-18) | Enables offline sync, simpler queries | Phase 2 |
| Periodization splits | 40/35/15/10 config-driven per template (D-15) | Standard training science, adjustable per template | Phase 2 |
| Workout types | 5 types: Easy, Tempo, Interval, Long Run, Rest (D-19) | Covers all standard running workouts | Phase 2 |
| Pace zones | Per-type in template JSONB config (D-20) | Not computed from goal pace — template-defined | Phase 2 |
| Day rotation | Rule-based weekend alternation (D-21) | Long run rotates Sat/Sun for variety | Phase 2 |
| Adjustment scaffolding | is_adjusted + adjustment_metadata columns (D-24) | Data model ready for Phase 3+ adjustment logic | Phase 2 |
| Phase rounding | Base/Build/Peak via Math.round, Taper gets remainder | Taper always gets remaining weeks, handles rounding | Phase 2 |
| Free-form workout logs | Nullable `plan_workout_id` FK with `onDelete: 'set null'` | Separates planned-log from free-form at DB level, no plan_workouts mutation | Phase 3 (D-28) |
| Weekly view computation | Query-time join of planWeeks + workoutLogs with batch-fetching | No pre-computed aggregate tables needed | Phase 3 |
| Dashboard metrics computation | Real-time Drizzle SQL aggregations, no pre-computed tables (D-33) | All metrics computed on-demand from workout_logs per D-33/D-38 | Phase 3 (D-33) |
| Running streak grace days | 2-phase: gaps-and-islands SQL + TypeScript post-processing | Grace formula (days_per_month × months_between) scales naturally; TypeScript merge is testable | Phase 3 (D-34) |
| Personal records | Loop-based ±5% tolerance per distance (5K, 10K, Half, Marathon) | On-demand computation, no dedicated PR table per D-38 | Phase 3 (D-39) |
| Dashboard parallelism | Promise.all() for all 6 aggregation queries | Prevents sequential aggregation performance degradation | Phase 3 |
| Web UI styling approach | Inline styles for MVP (no CSS modules) | Simpler setup, no additional tooling, sufficient for initial MVP UI | Phase 3 (D-26) |

### Open Decisions

| Decision | Options | Needed By |
|----------|---------|-----------|
| Repository structure (monorepo vs separate repos) | ✅ Resolved — D-01: Single monorepo with packages/ | Phase 1 |
| Port/host configuration for Docker | ✅ Resolved — D-08: Env vars with defaults | Phase 1 |
| CI platform | ✅ Resolved — D-09: GitHub Actions | Phase 1 |
| JWT secret generation on first startup | ✅ Resolved — D-11: Zod validates min 32 chars; auto-generation deferred to Phase 7 | Phase 1 |

### To-Do

- [x] Plan Phase 1: Backend Foundation + Auth
- [x] Execute Phase 1 (2 plans, Wave 1 → Wave 2)
- [x] Verify Phase 1 completion
- [x] Plan Phase 2: Training Plan Engine
- [x] Execute Phase 2 (3 plans: 02-01 Schema, 02-02 API, 02-03 Tests)
- [x] Execute Phase 3 Plan 1: Workout Log Foundation (schema, API, tests)
- [x] Execute Phase 3 Plan 2: Weekly View Web UI (Vite + React SPA)
- [x] Execute Phase 3 Plan 3: Dashboard Backend — Real-Time Aggregation Service
- [x] Execute Phase 3 Plan 4: Dashboard UI — Recharts Metrics Page

### Blockers

None.

### Technical Debt Log

| Item | Source | Severity | Phase to Address |
|------|--------|----------|------------------|
| — | — | — | — |

---

## Session Continuity

### Current Focus

Phase 5 Plan 1 complete — Offline sync layer with WatermelonDB:

- Backend POST /api/sync endpoint with pull (timestamp-based), push (upsert), and combined sync
- WatermelonDB 4.0+ schema + models for all 4 tables (workout_logs, plans, plan_weeks, plan_workouts)
- SQLite adapter with Database singleton and sync adapter calling backend /sync
- OfflineProvider context with NetInfo connectivity listener and auto-sync
- Weekly screen reads from local WatermelonDB (not API), syncs on mount
- Log screen creates via WatermelonDB writes, syncs after save
- Dashboard computes metrics from local WatermelonDB queries
- Offline banner visible when disconnected
- TypeScript compiles with zero errors; all 168 backend tests pass

### Next Actions

1. Plan Phase 5 plan 2 if needed, or verify Phase 5
2. Or plan Phase 6 (Social features / community)

### Open Questions for User

- Phase 5 Plan 1 complete! Backend sync endpoint, WatermelonDB schema/models, and offline-first screen migration.
- 27 files created/modified, 3 tasks executed atomically.
- Ready for Phase 5 verification or Phase 6 planning.

### Environment Notes

- Working directory: `/Users/benharvey/Desktop/CodeProjects/Cadence`
- Date: 2026-07-18
- Phase 5 code: packages/backend/ (sync endpoint), packages/mobile/ (WatermelonDB + screens)
- Backend tests: 168 passing (6 new sync tests)
- Mobile typecheck: tsc --noEmit passes with 0 errors
- Model: deepseek-v4-flash-free

---

*State captured: 2026-07-18*
