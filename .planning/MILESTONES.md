# Milestones

## 1.0 MVP (Shipped: 2026-07-18)

**Phases completed:** 7 phases, 14 plans, 25 tasks

**Key accomplishments:**

- Express 5 monorepo scaffold with Drizzle ORM schema, Zod-validated config, pino logging, centralized error handling, health endpoint, and generated migration pipeline
- Complete JWT authentication system (register, login, refresh, logout) with bcrypt hashing, jose JWT tokens, refresh token rotation, multi-stage Docker deployment with health checks, and GitHub Actions CI pipeline
- Four new Drizzle schema tables (plan_templates, plans, plan_weeks, plan_workouts) with Drizzle relations, Zod validation, and idempotent seed data for 5 pre-built templates
- Template browsing API (PLAN-01), Plan CRUD with schedule generation engine (PLAN-02/03), nested schedule viewing (PLAN-04), and progress tracking (PLAN-05)
- 3 test suites (56 tests) covering all 5 PLAN requirements — template browsing, plan CRUD with schedule generation, and progress tracking
- Drizzle `workout_logs` table with full CRUD API, weekly planned-vs-actual view, Zod validation, ownership-filtered service layer, and 17 integration tests.
- Vite 8 + React 19 SPA with 7-day calendar grid, inline Done/Skip actions (D-41), expandable day details (D-42), and prefilled workout log form — consuming the weekly view API from Plan 1.
- Single `GET /api/dashboard` endpoint with 6 real-time metric sections (monthly mileage, pace trend, running streak with 2 grace days/month, recent activity, personal records for 5K/10K/Half/Marathon, weekly total) computed on-demand from `workout_logs` using Drizzle SQL aggregations.
- Single-scroll dashboard page with 5 sections (metrics row, personal records, monthly mileage bar chart with click-to-expand per D-36, pace trend line chart, recent activity list) consuming the real-time `GET /api/dashboard` endpoint from Plan 3.
- Expo SDK 55+ React Native app with JWT auth, bottom tab navigation, weekly workout view, workout logging form, and Victory Native dashboard charts — all consuming the existing Phase 3 backend API
- Backend sync endpoint (POST /api/sync for WatermelonDB push/pull protocol) + WatermelonDB SQLite schema/models + offline-first screen migration for weekly/log/dashboard, with auto-sync on connectivity restore.
- 6 Drizzle tables, 6 API endpoint groups (clubs, friends, feed, comments, messages, leaderboards), 41 integration tests — social backend complete with privacy-scoped visibility
- 6 web social pages + 5 mobile social screens — clubs, friends, activity feed, messages, and inline comments on both platforms

---
