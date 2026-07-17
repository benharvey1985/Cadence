# Cadence

## What This Is

An open-source, self-hosted running training platform that users deploy on their own servers. Runners can create training plans, log workouts, track progress, and connect with running clubs — all without accounts on external servers, subscriptions, ads, or data leaving their control. Built for running clubs, teams, coaches, and privacy-conscious individuals who want full control over their training data.

## Core Value

Runners can create a training plan, log their workouts, and see their progress — all self-hosted, all private, all free.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] **AUTH-01**: User can register and log in with email/password
- [ ] **AUTH-02**: User can log out and refresh tokens
- [ ] **PLAN-01**: User can browse pre-built training plan templates (5K, 10K, Half Marathon, Marathon, Custom)
- [ ] **PLAN-02**: User can customize a plan (race date, training days/week, duration)
- [ ] **PLAN-03**: System generates a rule-based training schedule from the plan
- [ ] **PLAN-04**: User can view and track progress on their active plan
- [ ] **WRK-01**: User can log a workout (distance, duration, pace, perceived effort, notes)
- [ ] **WRK-02**: User can view planned vs. actual performance
- [ ] **WRK-03**: User can see personal records
- [ ] **WEEK-01**: User can see this week's planned workouts in a 7-day view
- [ ] **WEEK-02**: User can mark workouts as done/skipped
- [ ] **WEEK-03**: User can view upcoming weeks
- [ ] **DASH-01**: User can see monthly mileage totals
- [ ] **DASH-02**: User can see pace trends over time
- [ ] **DASH-03**: User can see streak tracking (consecutive running days)
- [ ] **DASH-04**: User can see recent activity summary
- [ ] **DASH-05**: User can see personal bests
- [ ] **MOB-01**: Mobile apps (iOS & Android) can display weekly workouts
- [ ] **MOB-02**: Mobile apps can log workouts with timer option
- [ ] **MOB-03**: Mobile apps can show progress and stats
- [ ] **MOB-04**: Mobile apps work offline and sync when connected
- [ ] **COMM-01**: User can create running groups/clubs
- [ ] **COMM-02**: User can add friends and view their activity
- [ ] **COMM-03**: User can send messages to other users
- [ ] **COMM-04**: User can view simple leaderboards (local/monthly)
- [ ] **COMM-05**: User can comment on workouts
- [ ] **COMM-06**: User can see an activity feed
- [ ] **ADMIN-01**: Admin can manage users
- [ ] **ADMIN-02**: Admin can view server health/status
- [ ] **ADMIN-03**: Admin can trigger database backups
- [ ] **ADMIN-04**: Admin can view logs and errors
- [ ] **DOCKER-01**: System can be deployed with Docker Compose

### Out of Scope

- SaaS/cloud platform — self-hosted only
- Paid tiers or upsells — free forever, MIT licensed
- Expert coaching advice — platform focuses on tooling, not coaching content
- Smartwatch integration — deferred to Phase 3/4
- ML-based plan optimization — future phase
- Plugin/extension system — future phase
- Multi-language support — future phase

## Context

Project brief describes a community-driven alternative to Runna, an existing running app. The brief covers full architecture (Node.js or Python backend, React Native mobile, PostgreSQL), database schema, API endpoints, mobile screens, deployment via Docker, and community/contribution structure. The project is in initial setup phase with no code written yet.

## Constraints

- **Tech**: Backend must be self-hostable (Docker Compose), database must be PostgreSQL
- **Privacy**: Zero external calls, no tracking, no analytics — all data stays on the server
- **License**: MIT — must be free and open-source
- **Platform**: Must support iOS and Android (React Native recommended by brief)
- **Self-hosting**: Must be deployable on a $5-20/month VPS or home server (1GB RAM minimum)

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Self-hosted architecture | Privacy-first philosophy, no SaaS | — Pending |
| MIT license | Free forever, community-driven | — Pending |
| Docker Compose deployment | Easiest self-hosting experience | — Pending |
| React Native for mobile | Code sharing between iOS and Android | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-07-17 after initialization*
