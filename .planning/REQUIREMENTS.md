# Requirements: Cadence

**Defined:** 2026-07-17
**Core Value:** Runners can create a training plan, log their workouts, and see their progress — all self-hosted, all private, all free.

## v1 Requirements

### Authentication

- [x] **AUTH-01**: User can register with email and password
- [x] **AUTH-02**: User can log in and receive a JWT session
- [x] **AUTH-03**: User can log out, invalidating the session
- [x] **AUTH-04**: User can refresh an expired access token via a refresh token

### Training Plans

- [x] **PLAN-01**: User can browse pre-built training plan templates (5K, 10K, Half Marathon, Marathon, Custom)
- [x] **PLAN-02**: User can create a plan with customization (race date, training days per week, duration)
- [x] **PLAN-03**: System generates a rule-based training schedule with proper periodization (base, build, peak, taper)
- [x] **PLAN-04**: User can view their active plan's schedule and weekly breakdown
- [x] **PLAN-05**: User can track overall progress against their plan

### Workout Logging

- [x] **WRK-01**: User can log a workout (distance, duration, pace, perceived effort, notes)
- [x] **WRK-02**: User can edit or delete a logged workout
- [x] **WRK-03**: User can view planned vs. actual performance for each workout
- [x] **WRK-04**: User can see personal records (fastest pace for 5K, 10K, Half, Marathon distances)

### Weekly View

- [x] **WEEK-01**: User can see this week's planned workouts in a 7-day calendar view
- [x] **WEEK-02**: User can mark a planned workout as done or skipped
- [x] **WEEK-03**: User can view upcoming weeks and their planned workouts

### Dashboard & Progress

- [x] **DASH-01**: User can see monthly mileage totals
- [x] **DASH-02**: User can see pace trends over time (rolling average)
- [x] **DASH-03**: User can see their current running streak (consecutive days)
- [x] **DASH-04**: User can see a recent activity summary
- [x] **DASH-05**: User can see their personal bests

### Mobile Apps

- [ ] **MOB-01**: Mobile app displays this week's workouts
- [ ] **MOB-02**: Mobile app supports logging workouts (distance, duration, pace, effort, notes)
- [ ] **MOB-03**: Mobile app shows progress and stats with charts
- [x] **MOB-04**: Mobile app works offline and syncs when connected

### Community

- [ ] **COMM-01**: User can create a running group/club
- [ ] **COMM-02**: User can add friends and view their activity
- [ ] **COMM-03**: User can send and receive direct messages
- [ ] **COMM-04**: User can view club-scoped leaderboards (local/monthly)
- [ ] **COMM-05**: User can comment on workouts
- [ ] **COMM-06**: User can see an activity feed of friends' workouts

### Admin (Self-Hosting)

- [x] **ADMIN-01**: Admin can manage users (list, disable, delete)
- [x] **ADMIN-02**: Admin can view server health/status (DB, memory, connections)
- [x] **ADMIN-03**: Admin can trigger database backups
- [x] **ADMIN-04**: Admin can view recent logs and errors

### Deployment

- [ ] **DOCKER-01**: System can be deployed with Docker Compose (backend + database)
- [ ] **DOCKER-02**: Docker image uses multi-stage build, non-root user, alpine base

## v2 Requirements

- **AUTH-05**: User can log in with OAuth (Google, GitHub)
- **MOB-05**: Timer/stopwatch for active runs
- **COMM-07**: ActivityPub-style federation between instances
- **STOR-01**: GPX/FIT file import for workout data

## Out of Scope

| Feature | Reason |
|---------|--------|
| SaaS/cloud platform | Self-hosted only by design |
| Paid tiers / monetization | MIT licensed, free forever |
| Expert coaching advice | Platform is a tool, not a coaching service |
| Smartwatch / HRM integration | Massive device fragmentation; defer to v2+ |
| ML-based plan optimization | Requires GPUs, training data; not viable on $5 VPS |
| Plugin/extension system | Premature abstraction |
| Multi-language support | Defer until product-market fit confirmed |
| Public global leaderboards | Privacy risk (home location exposure) |
| AI coaching / nutrition guides | Anti-feature — scope trap |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| AUTH-01 | Phase 1 | Completed |
| AUTH-02 | Phase 1 | Completed |
| AUTH-03 | Phase 1 | Completed |
| AUTH-04 | Phase 1 | Completed |
| PLAN-01 | Phase 2 | Completed |
| PLAN-02 | Phase 2 | Completed |
| PLAN-03 | Phase 2 | Completed |
| PLAN-04 | Phase 2 | Completed |
| PLAN-05 | Phase 2 | Completed |
| WRK-01 | Phase 3 | Completed |
| WRK-02 | Phase 3 | Completed |
| WRK-03 | Phase 3 | Completed |
| WRK-04 | Phase 3 | Completed |
| WEEK-01 | Phase 3 | Completed |
| WEEK-02 | Phase 3 | Completed |
| WEEK-03 | Phase 3 | Completed |
| DASH-01 | Phase 3 | Completed |
| DASH-02 | Phase 3 | Completed |
| DASH-03 | Phase 3 | Completed |
| DASH-04 | Phase 3 | Completed |
| DASH-05 | Phase 3 | Completed |
| MOB-01 | Phase 4 | Pending |
| MOB-02 | Phase 4 | Pending |
| MOB-03 | Phase 4 | Pending |
| MOB-04 | Phase 5 | Completed |
| COMM-01 | Phase 6 | Pending |
| COMM-02 | Phase 6 | Pending |
| COMM-03 | Phase 6 | Pending |
| COMM-04 | Phase 6 | Pending |
| COMM-05 | Phase 6 | Pending |
| COMM-06 | Phase 6 | Pending |
| ADMIN-01 | Phase 7 (07-01) | Completed |
| ADMIN-02 | Phase 7 (07-01) | Completed |
| ADMIN-03 | Phase 7 (07-01) | Completed |
| ADMIN-04 | Phase 7 (07-01) | Completed |
| DOCKER-01 | Phase 1 | Pending |
| DOCKER-02 | Phase 1 | Pending |

**Coverage:**
- v1 requirements: 37 total
- Mapped to phases: 37
- Unmapped: 0 ✓

---
*Requirements defined: 2026-07-17*
*Last updated: 2026-07-17 after initial definition*
