# Requirements: Cadence

**Defined:** 2026-11-30
**Core Value:** Runners can create a training plan, log their workouts, and see their progress — all self-hosted, all private, all free.

## v1.1 Requirements

Requirements for the Hardening & Depth milestone. Each maps to exactly one roadmap phase.

### Hardening & Test Infrastructure

- [x] **HARD-01**: Docker images are built with multi-stage Alpine stages and contain only production dependencies
- [x] **HARD-02**: Docker Compose health checks gate dependent service startup and surface unhealthy services
- [x] **HARD-03**: The full backend test suite runs to completion locally and in CI without timing out
- [x] **HARD-04**: The plan duplicate endpoint has HTTP-level integration coverage
- [x] **HARD-05**: Each completed phase produces a verification report in its phase directory

### Runner Features

- [x] **RUN-01**: User can set a target race time and see projected finish time compared with the target
- [x] **RUN-02**: User can share a training plan with another user as a copy
- [x] **RUN-03**: User sees in-app celebrations when a personal record or running streak milestone is reached

### Plan Engine v2

- [x] **ENG-01**: User can choose intermediate and advanced plan templates in addition to existing templates
- [x] **ENG-02**: Schedule adaptation accounts for missed workouts and reported injury signals without auto-advancing progression
- [x] **ENG-03**: Generated plans include race-day pacing guidance derived from the plan's target pace

### Ops & Deployment

- [x] **OPS-01**: Admin can restore the database from a selected backup
- [x] **OPS-02**: The project documents and automates an upgrade/migration path between releases
- [x] **OPS-03**: Self-hosters can monitor health via a health/metrics endpoint and structured logs

## v2 Requirements

Deferred to a future release. Tracked but not in the current roadmap.

### Mobile

- **MOB-05**: Mobile apps include a workout timer/stopwatch
- **MOB-06**: Mobile apps support adaptive plan recommendations

### Platform

- **PLAT-01**: Smartwatch integration for workout capture
- **PLAT-02**: ML-based plan optimization
- **PLAT-03**: Plugin/extension system
- **PLAT-04**: Multi-language support

### Notifications

- **NOTF-01**: User receives workout reminders (requires a self-hosted notification path)

## Out of Scope

| Feature | Reason |
|---------|--------|
| External push/email notifications | Violates the zero-external-calls privacy constraint; reminders must be in-app or self-hosted |
| SaaS/cloud hosting | Self-hosted only by design |
| Paid tiers or upsells | Free forever, MIT licensed |
| Expert coaching content | Platform focuses on tooling, not coaching advice |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| HARD-01 | Phase 11 | Complete |
| HARD-02 | Phase 11 | Complete |
| HARD-03 | Phase 8 | Complete |
| HARD-04 | Phase 8 | Complete |
| HARD-05 | Phase 8 | Complete |
| RUN-01 | Phase 10 | Complete |
| RUN-02 | Phase 10 | Complete |
| RUN-03 | Phase 10 | Complete |
| ENG-01 | Phase 9 | Complete |
| ENG-02 | Phase 9 | Complete |
| ENG-03 | Phase 9 | Complete |
| OPS-01 | Phase 12 | Complete |
| OPS-02 | Phase 12 | Complete |
| OPS-03 | Phase 12 | Complete |

**Coverage:**
- v1.1 requirements: 14 total
- Mapped to phases: 14
- Unmapped: 0 ✓

---
*Requirements defined: 2026-11-30*
*Last updated: 2026-11-30 after v1.1 roadmap creation*
