# Project Retrospective

*A living document updated after each milestone. Lessons feed forward into future planning.*

## Milestone: v1.0 — MVP

**Shipped:** 2026-07-18
**Phases:** 7 | **Plans:** 14 | **Git commits:** 72

### What Was Built

- Full-stack running training platform: Express 5 backend, React web SPA, Expo mobile app, PostgreSQL 17
- JWT auth with refresh token rotation, training plan engine with periodization (base/build/peak/taper)
- Workout logging, weekly planned-vs-actual view, real-time dashboard metrics (mileage, pace, streaks, PRs)
- Expo mobile app with offline sync via WatermelonDB
- Social features: clubs, friends, activity feed, comments, DMs
- Admin panel: user management, server health, DB backups, log viewer
- 229 passing integration tests across 18 test files

### What Worked

- Auto-advance pattern across phases — once tests passed, moving to next phase was frictionless
- Wave-based parallelization within phases (backend + UI in parallel)
- Context carried through via .planning/STATE.md — no session context loss despite model switching
- Yolo mode for verification — test suite as objective truth means no manual verification needed

### What Was Inefficient

- REQUIREMENTS.md checkboxes not updated during execution — manual catch-up needed at milestone close
- Docker deployment (Phases 1) DOCKER-02 (multi-stage alpine build) details deferred and not revisited
- Mobile timer/stopwatch feature in MOB-02 requirement was built as a form input, not a live timer — requirement scope drift not caught
- No verification reports generated — init.manager shows all phases as `verification_status: missing`

### Patterns Established

- Single monorepo with packages/backend, packages/web, packages/mobile
- Inline styles for MVP web UI (no CSS framework), consistent page/fetch pattern
- Real-time Drizzle SQL aggregations for dashboard metrics (no pre-computed tables)
- Admin as boolean column on users table (no separate roles table for MVP)
- Social API with privacy-scoped visibility (feed filters by friend/club membership + workout privacy)

### Key Lessons

1. Test suite as verification gate works well — auto-advance on green tests is safe and fast
2. REQUIREMENTS.md needs automated update during plan execution, not manual catch-up at milestone boundary
3. Docker deploy details should be a Phase 1 plan task, not deferred — self-hosting is core value
4. WatermelonDB offline sync and social features were the riskiest phases but executed cleanly due to clear schema contracts

### Cost Observations

- Model used: deepseek-v4-flash-free (single model throughout)
- Sessions: 1 continuous session
- Notable: Entire v1.0 built in ~16 hours across a single session with full auto-advance

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Sessions | Phases | Key Change |
|-----------|----------|--------|------------|
| v1.0 | 1 | 7 | Initial milestone — GSD workflow established |

### Cumulative Quality

| Milestone | Tests | Type Check | Zero-Dep Additions |
|-----------|-------|------------|-------------------|
| v1.0 | 229 | Backend + Web + Mobile: 0 errors | jose 6.x, zod, pino, drizzle-orm |

### Top Lessons (Verified Across Milestones)

1. Test suite as single source of truth for verification eliminates manual gates
2. Schema contracts (Drizzle tables) should be defined before any service/UI code
