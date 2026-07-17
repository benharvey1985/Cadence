# STATE: Cadence

**Last updated:** 2026-07-17
**Current phase:** Phase 1 — Backend Foundation + Auth (not started)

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
| **Phase** | Phase 1: Backend Foundation + Auth |
| **Plan** | Planned (2 plans: 01-01 Core Infrastructure, 01-02 Auth + Docker + CI) |
| **Status** | Planned |
| **Progress** | ░░░░░░░░░░░░░░░░░░░░ (0%) |

**Phase goal:** Users can securely access the system and the application can be deployed via Docker Compose

---

## Performance Metrics

*(Captured during phase transitions — all metrics start at baseline)*

| Metric | Current | Target | Trend |
|--------|---------|--------|-------|
| **Requirements completed** | 0/37 | 37/37 | — |
| **Phases completed** | 0/7 | 7/7 | — |
| **Plans completed** | 0/0 | TBD | — |

---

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

### Open Decisions

| Decision | Options | Needed By |
|----------|---------|-----------|
| Repository structure (monorepo vs separate repos) | ✅ Resolved — D-01: Single monorepo with packages/ | Phase 1 |
| Port/host configuration for Docker | ✅ Resolved — D-08: Env vars with defaults | Phase 1 |
| CI platform | ✅ Resolved — D-09: GitHub Actions | Phase 1 |
| JWT secret generation on first startup | ✅ Resolved — D-11: Zod validates min 32 chars; auto-generation deferred to Phase 7 | Phase 1 |

### To-Do

- [x] Plan Phase 1: Backend Foundation + Auth
- [ ] Execute Phase 1 (2 plans, Wave 1 → Wave 2)
- [ ] Verify Phase 1 completion

### Blockers

None yet.

### Technical Debt Log

| Item | Source | Severity | Phase to Address |
|------|--------|----------|------------------|
| — | — | — | — |

---

## Session Continuity

### Current Focus
Phase 1 planned with 2 plans — ready for execution.

### Next Actions
1. `/gsd-execute-phase 01` to execute Phase 1 (Wave 1: Plan 01, Wave 2: Plan 02)

### Open Questions for User
- The ROADMAP.md Phase 1 goal is not in user-story format (`As a... I want to... so that...`). MVP mode is enabled but the user story is derived in PLAN.md. Consider running `/gsd mvp-phase 1` to formalize if desired.
- Plans are ready for review. Run `/gsd-execute-phase 01` to begin implementation.

### Environment Notes
- Working directory: `/Users/benharvey/Desktop/CodeProjects/Cadence`
- Date: 2026-07-17
- No code written yet
- Model: deepseek-v4-flash-free

---

*State captured: 2026-07-17*
