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
| **Plan** | Not yet planned |
| **Status** | Not started |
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
| JWT library | jose 5.x | Zero-dependency, ESM-native, forced algorithm declarations | Initial |
| Mobile framework | React Native (Expo SDK 55+) | Code sharing, managed build pipeline | Initial |
| Offline sync | WatermelonDB 4.0+ | Built-in sync protocol, SQLite-local, relational | Initial |
| State management (mobile) | Zustand + TanStack Query | Client/server state separation, offline-first patterns | Initial |
| Charts (mobile) | Victory Native 41.x | GPU-accelerated via Skia | Initial |
| Deployment | Docker Compose, multi-stage build, alpine base | Small image (~200MB), self-hosted VPS profile | Initial |

### Open Decisions

| Decision | Options | Needed By |
|----------|---------|-----------|
| Repository structure (monorepo vs separate repos) | Single repo with packages/ or separate backend/mobile repos | Phase 1 planning |
| Port/host configuration for Docker | Env vars with defaults | Phase 1 planning |
| CI platform | GitHub Actions | Phase 1 planning |
| JWT secret generation on first startup | Auto-generate vs require user to set | Phase 1 planning |

### To-Do

- [ ] Plan Phase 1: Backend Foundation + Auth
- [ ] Execute Phase 1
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
Project initialization — roadmap created, awaiting approval and Phase 1 planning.

### Next Actions
1. Review and approve ROADMAP.md
2. `/gsd-plan-phase 1` to begin planning the first phase

### Open Questions for User
- Approve the 7-phase structure as-is or propose adjustments?
- Any specific concerns about phase ordering, especially social features (Phase 6) vs mobile offline sync (Phase 5)?

### Environment Notes
- Working directory: `/Users/benharvey/Desktop/CodeProjects/Cadence`
- Date: 2026-07-17
- No code written yet
- Model: deepseek-v4-flash-free

---

*State captured: 2026-07-17*
