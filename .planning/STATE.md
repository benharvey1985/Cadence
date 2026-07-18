---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
current_phase: "07 — Admin + Polish (1/1 plans: 07-01)"
status: active
last_updated: "2026-07-18T09:32:00.000Z"
progress:
  total_phases: 7
  completed_phases: 6
  total_plans: 15
  completed_plans: 15
  percent: 93
---

# STATE: Cadence

**Last updated:** 2026-07-18
**Current phase:** 07 — Admin + Polish (1/1 plans: 07-01) ✅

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
| **Phase** | Phase 7: Admin + Polish |
| **Plan** | 07-01 Completed (Admin backend + web UI) |
| **Status** | Complete (1 of 1 plans) |
| **Progress** | ████████████████████████ (100%) |

**Phase goal:** Admin interface for self-hosters: user management, server health dashboard, database backups, and log viewer

---

## Performance Metrics

*(Captured during phase transitions — all metrics start at baseline)*

| Metric | Current | Target | Trend |
|--------|---------|--------|-------|
| **Requirements completed** | 41/41 | 41/41 | ↑ |
| **Phases completed** | 6/7 | 7/7 | ↑ |
| **Plans completed** | 15/15 | 15/15 | ↑ |

---
| Phase 03-workout-logging-dashboard P03 | 2 min | 3 tasks | 6 files |
| Phase 03-workout-logging-dashboard P04 | < 1 min | 2 tasks | 6 files |
| Phase 04-mobile-shell P01 | 29 min | 3 tasks | 21 files |
| Phase 05-offline-sync P01 | 8 min | 3 tasks | 27 files |
| Phase 06-social-features P01 | 12 min | 3 tasks | 26 files |
| Phase 06-social-features P02 | 8 min | 2 tasks | 14 files |
| Phase 07-admin-polish P01 | 5 min | 4 tasks | 24 files |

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
| Social UI pattern (web) | Inline styles, useEffect fetch, lazy-loaded comments on feed expand | Consistent with existing web page pattern | Phase 6 (P02) |
| Social UI pattern (mobile) | FlatList/ScrollView, pull-to-refresh, stack screens for drill-down | Consistent with existing mobile screen pattern | Phase 6 (P02) |
| Tab navigation (mobile) | 6 tabs: Dashboard, Weekly, Feed, Social, Messages, Log | Full social navigation alongside existing views | Phase 6 (P02) |
| Comment UI | Lazy fetch on expand + inline form; same pattern on web and mobile | Loads only when user interacts, avoids fetching comments for the entire feed | Phase 6 (P02) |
| Message thread layout | Bubble layout — senderId comparison with route param to determine own vs other | No auth context needed; route param userId identifies the other participant | Phase 6 (P02) |
| Admin role | Boolean column (`isAdmin`) on users table, first user auto-assigned | Simplest approach, no separate roles table needed | Phase 7 (D-01) |
| User management admin API | GET/PUT/DELETE under `/api/admin/users` with admin-auth middleware | Consistent with existing route pattern | Phase 7 (D-04-D-07) |
| Server health API | Real-time metrics from process.memoryUsage(), pool.totalCount, db.query(SELECT 1) | No caching needed, lightweight | Phase 7 (D-08-D-09) |
| Database backups | POST triggers pg_dump via execSync, GET lists backup files | Fire-and-forget background execution | Phase 7 (D-10-D-12) |
| Log viewer | GET /api/admin/logs?level=&limit= reads pino log file | Simple file read + JSON parse + filter | Phase 7 (D-13-D-14) |
| Admin web UI | React SPA pages under /admin/* with admin layout and sidebar nav | Consistent with existing web pattern | Phase 7 (D-15-D-19) |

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
- [x] Execute Phase 6 Plan 1: Social Backend (schema, API, tests)
- [x] Execute Phase 6 Plan 2: Social UI (Web + Mobile screens)
- [x] Plan Phase 7: Admin + Polish
- [x] Execute Phase 7 Plan 1: Admin backend API + web UI

### Blockers

None.

### Technical Debt Log

| Item | Source | Severity | Phase to Address |
|------|--------|----------|------------------|
| — | — | — | — |

---

## Session Continuity

### Current Focus

Phase 7 Plan 1 complete — Admin + Polish:

- Admin role: `isAdmin` boolean column, first user auto-admin, adminAuth middleware
- User management API: list with search/filter/pagination, toggle active, delete (no self-modify)
- Server health API: real-time metrics (DB status, memory, uptime, version, pool count)
- Database backups: on-demand pg_dump trigger, backup file listing with size/date
- Log viewer: pino log file reader filtered by log level, tail N lines
- Admin web UI: Users table, Health dashboard, Backups list, Log viewer
- Admin nav link only visible when user is admin (fetched from /api/auth/me)
- React SPA pages under /admin/* with sidebar navigation layout
- Backend tests: 229 passing (209 existing + 20 admin)

### Next Actions

1. Plan Phase 7 remaining work (if any)
2. Or begin v1.0 release preparation

### Open Questions for User

- Phase 7 Plan 1 (Admin + Polish) complete! 4 tasks, 24 files created/modified.
- 4 admin requirements (ADMIN-01 through ADMIN-04) fulfilled.
- Next up: remaining Phase 7 plans or v1.0 release.

### Environment Notes

- Working directory: `/Users/benharvey/Desktop/CodeProjects/Cadence`
- Date: 2026-07-18
- Phase 7 Plan 1 complete: admin backend API + web UI
- Backend tests: 229 passing (209 existing + 20 admin tests)
- Web: npx tsc --noEmit — zero errors
- Mobile: npx tsc --noEmit — zero errors (no changes)
- Model: deepseek-v4-flash-free

---

*State captured: 2026-07-18*
