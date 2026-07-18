# Roadmap: Cadence

**Core Value:** Runners can create a training plan, log their workouts, and see their progress — all self-hosted, all private, all free.

**Milestone:** v1 — MVP
**Created:** 2026-07-17

---

## Phases

- [x] **Phase 1: Backend Foundation + Auth** — Establish Express 5 backend, PostgreSQL schema, JWT auth, and Docker Compose deployment
- [x] **Phase 2: Training Plan Engine** — Build plan templates, customization, and rule-based schedule generation
- [ ] **Phase 3: Workout Logging + Dashboard** — Enable workout CRUD, weekly view, planned vs actual tracking, and progress analytics
- [x] **Phase 4: Mobile Shell** — Build React Native (Expo) mobile app with auth, weekly view, logging, and dashboard screens
- [ ] **Phase 5: Offline Sync** — Add WatermelonDB offline-first sync layer to the mobile app
- [ ] **Phase 6: Social Features** — Add running clubs, friends, messaging, leaderboards, and activity feed
- [ ] **Phase 7: Admin + Polish** — Add admin panel for user management, server health, backups, and logs

---

## Phase Details

### Phase 1: Backend Foundation + Auth
**Goal:** Users can securely access the system and the application can be deployed via Docker Compose
**Mode:** mvp
**Depends on:** Nothing (foundation phase)
**Requirements:** AUTH-01, AUTH-02, AUTH-03, AUTH-04, DOCKER-01, DOCKER-02
**Success Criteria** (what must be TRUE):
  1. User can register with email/password and log in, receiving a JWT session
  2. User can refresh an expired access token and log out to invalidate the session
  3. Admin can deploy the full system (backend + database) with a single `docker compose up` command using multi-stage builds on alpine
  4. System exposes a health check endpoint and PostgreSQL migrations are automated
  5. JWT secret misconfiguration is detected at startup with a clear error message
**Plans:** 2 plans ✓

**Plans:**
- [x] `01-01-PLAN.md` — Core Infrastructure: scaffold, database schema, config, health check
- [x] `01-02-PLAN.md` — Auth System + Docker Deployment + CI

### Phase 2: Training Plan Engine
**Goal:** Runners can browse, customize, and follow training plans generated from pre-built templates
**Mode:** mvp
**Depends on:** Phase 1
**Requirements:** PLAN-01, PLAN-02, PLAN-03, PLAN-04, PLAN-05
**Success Criteria** (what must be TRUE):
  1. User can browse pre-built plan templates (5K, 10K, Half Marathon, Marathon, Custom)
  2. User can customize a plan by setting race date, training days per week, and duration
  3. System generates a periodized training schedule (base → build → peak → taper) from plan parameters
   4. User can view their active plan's weekly schedule and track overall progress against it
**Plans:** 3 plans ✓

**Plans:**
- [x] `02-01-PLAN.md` — Database schema, relations, Zod schemas, seed data + schema push
- [x] `02-02-PLAN.md` — Template browsing API + Plan CRUD + schedule generation engine + routes
- [x] `02-03-PLAN.md` — Tests: template API, plan API, schedule generation unit tests

### Phase 3: Workout Logging + Dashboard
**Goal:** Runners can log workouts against their plan and see performance trends, streaks, and personal records
**Mode:** mvp
**Depends on:** Phase 2
**Requirements:** WRK-01, WRK-02, WRK-03, WRK-04, WEEK-01, WEEK-02, WEEK-03, DASH-01, DASH-02, DASH-03, DASH-04, DASH-05
**Success Criteria** (what must be TRUE):
  1. User can log a workout (distance, duration, pace, perceived effort, notes) and edit or delete past entries
  2. User can see this week's planned workouts in a 7-day view and mark workouts as done or skipped
  3. User can view planned vs actual performance for each workout and see upcoming weeks
  4. User can see monthly mileage totals, pace trends over time, running streak, recent activity summary, and personal records on a dashboard
**Plans:** 4 plans ✓
**Plans:**
- [x] `03-01-PLAN.md` — Backend: Workout log schema + CRUD + weekly view API + schema push + tests (Wave 1)
- [x] `03-02-PLAN.md` — Frontend: Web SPA scaffold + weekly view calendar + workout log form (Wave 2)
- [x] `03-03-PLAN.md` — Backend: Dashboard metrics aggregation + PRs API + tests (Wave 2)
- [x] `03-04-PLAN.md` — Frontend: Dashboard page with charts, metrics, streak, PRs, activity (Wave 3)

### Phase 4: Mobile Shell
**Goal:** Runners can use iOS and Android mobile apps to view plans, log workouts, and check progress
**Mode:** mvp
**Depends on:** Phase 3
**Requirements:** MOB-01, MOB-02, MOB-03
**Success Criteria** (what must be TRUE):
  1. User can log in on mobile and see their weekly workout plan via a dedicated screen
  2. User can log workouts from their phone with distance, duration, pace, effort, and notes
  3. User can view a progress dashboard with mileage and pace charts on mobile
  4. User can navigate between weekly view, workout logging, and dashboard via bottom tab navigation
**Plans:** 1 plan ✓

**Plans:**
- [x] `04-01-PLAN.md` — Expo mobile app scaffold with auth, tabs, weekly view, logging, dashboard
**UI hint:** yes

### Phase 5: Offline Sync
**Goal:** Runners can use the mobile app offline and their data syncs automatically when connectivity returns
**Mode:** mvp
**Depends on:** Phase 4
**Requirements:** MOB-04
**Success Criteria** (what must be TRUE):
  1. User can view their planned workouts and log training data while offline (no network connection)
  2. Offline workout data syncs automatically to the server when connectivity is restored
  3. No data is lost during sync — workouts created offline appear correctly on other devices after sync
  4. Sync conflicts are handled predictably: single-writer resources use last-write-wins, multi-writer resources use server-side merge
**Plans:** 1 plan ✓

**Plans:**
- [x] `05-01-PLAN.md` — Backend sync endpoint + WatermelonDB + offline-first screen migration

### Phase 6: Social Features
**Goal:** Runners can form clubs, connect with friends, and share training activity within their community
**Mode:** mvp
**Depends on:** Phase 3
**Requirements:** COMM-01, COMM-02, COMM-03, COMM-04, COMM-05, COMM-06
**Success Criteria** (what must be TRUE):
  1. User can create a running group/club and manage membership
  2. User can add friends and see an activity feed of their friends' workouts
  3. User can comment on workouts and send/receive direct messages
  4. User can view club-scoped leaderboards (local and monthly scoped)
  5. Data isolation is enforced — users only see content they have permission to (club-scoped visibility)
**Plans:** 2 plans ✓

**Plans:**
- [x] `06-01-PLAN.md` — Social backend: clubs, friends, feed, comments, messages, leaderboards (Drizzle + API)
- [x] `06-02-PLAN.md` — Social UI: web social pages + mobile social screens
**UI hint:** yes

### Phase 7: Admin + Polish
**Goal:** Self-hosters can manage users, monitor server health, and maintain backups through an admin interface
**Mode:** mvp
**Depends on:** Phase 1
**Requirements:** ADMIN-01, ADMIN-02, ADMIN-03, ADMIN-04
**Success Criteria** (what must be TRUE):
  1. Admin can list, disable, and delete users from a web interface
  2. Admin can view server health dashboard (database status, memory usage, connection pool)
  3. Admin can trigger database backups on demand
  4. Admin can view recent application logs and errors
**Plans:** TBD
**UI hint:** yes

---

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1 — Backend Foundation + Auth | 2/2 | Executed | 2026-07-17 |
| 2 — Training Plan Engine | 3/3 | Executed | 2026-07-17 |
| 3 — Workout Logging + Dashboard | 4/4 | Executed | 2026-07-18 |
| 4 — Mobile Shell | 1/1 | Executed | 2026-07-18 |
| 5 — Offline Sync | 1/1 | Executed | 2026-07-18 |
| 6 — Social Features | 2/2 | Executed | 2026-07-18 |
| 7 — Admin + Polish | 0/0 | Not started | - |

---

*Roadmap created: 2026-07-17*
