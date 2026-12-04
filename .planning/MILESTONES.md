# Milestones

## v1.3 Interface & release hygiene (Shipped: 2026-12-04)

**Shipped as:** unplanned release — no GSD phase
**Tag:** `v1.3`

**Key accomplishments:**
- Rebuilt the web interface around a documented token system (`packages/web/DESIGN.md`): shell-aligned navigation, stat band, labelled charts, responsive week rows, and refreshed plans, auth, and log surfaces.
- Fixed web session refresh: refresh-token rows are keyed by the JWT `jti` and bootstrap uses the shared single-flight refresh, so a reload no longer revokes the token family.
- Refreshed the README hero, decision diagram, and dashboard screenshot, and linked the web design system.

No product requirements changed. GSD phases were not used; the release is recorded at milestone level rather than retro-fitted into PLAN/SUMMARY/VERIFICATION artifacts.

---

## v1.2 Hardening II (Shipped: 2026-12-04)

**Phases completed:** 2 phases, 10 plans, 26 tasks

**Key accomplishments:**
- sync_tombstones (PK table+record, cascade FK, user+deleted index), a user-scoped tombstone service, timestamptz sync columns, four cursor indexes, and a green post-0007 migration contract.
- Workout deletes now write an owner-correct tombstone in the same transaction, a repeated created push updates instead of returning 409, and pushed workout deletions are accepted while plan tables stay read-only.
- Pull is now a database-cursored delta with a 10 s overlap, no LIMIT, SQL-scoped weeks/workouts and a tombstone-backed deleted list, so deletions arrive, records stop disappearing and WatermelonDB gets real created/updated buckets.
- Plan deletion and schedule regeneration now tombstone every removed week and workout before the foreign-key cascade, archiving bumps `updated_at` so it reaches the next pull, and startup prunes tombstones older than 90 days.
- Web refresh credential moved into an httpOnly SameSite=Lax `/api/auth` cookie with a cookie/body response split, a Sec-Fetch-Site CSRF gate, an unthrottled refresh route, and a mobile logout that finally revokes.
- Web SPA now holds its access token only in memory and boots every page from the httpOnly refresh cookie; Playwright specs authenticate through a mocked `/auth/refresh` instead of seeded localStorage.
- One 0008 migration adds a partial unique index on (user_id, shared_from_plan_id) and activity_entries.club_id, and plan sharing now resolves concurrent shares to one copy via ON CONFLICT instead of a check-then-insert race
- Server-side comment, club and feed visibility is enforced in SQL and proven against real PostgreSQL, with private clubs returning 404 and leaderboards dropping skipped runs while keeping legacy NULL outcomes

---

## v1.1 Hardening & Depth (Shipped: 2026-12-04)

**Phases completed:** 7 phases, 27 plans, 69 tasks

**Key accomplishments:**
- Established three-tier template type system with factory functions, seeded four new intermediate/advanced templates, and added Zod discriminated-union validation for all template configs.
- Implemented pure-function pacing service with parsePace/formatPace/calculateRacePacing, strict regex validation, km/mi conversion, negative-split guidance, effort zones, and nutrition cues — 34 TDD tests passing.
- Additive 0004 migration with plan race-time/provenance columns plus a milestone-celebrations ledger and a deterministic Riegel projection service
- Owner-scoped projection endpoint plus Zod-validated target race time persisted as integer seconds
- Cross-user plan sharing as an independent paused copy with provenance, validated recipient email, and a provably read-only source
- Exactly-once PR and streak celebration ledger with owner-scoped read/ack endpoints and a 400-day streak window
- Target race time with Riegel projection panel, cross-user plan sharing, and a politely-announced milestone celebration toast stack — plus a repaired plan action row
- Improvement-only deterministic PR celebrations, case-safe idempotent plan sharing that preserves the race date, clearable target race times, and unique share-panel DOM ids
- `/api/health` now returns 503/degraded when PostgreSQL is unreachable, and the pg pool logs idle-client errors instead of exiting — so the Docker HEALTHCHECK can finally fail for real
- One four-stage Alpine image builds the React SPA, ships a 36.4 MB backend-only node_modules, and runs as UID 1001 with pg_dump and a configurable backup directory
- A plain `docker compose up` now starts only `db` + `backend`, backups persist in `cadence_backups` at `${BACKUP_DIR:-/var/backups/cadence}`, and the operator docs describe the real single-image topology with the 503 readiness contract
- The `Production image migration smoke` job now builds the image, asserts its contents, boots it against PG17 for 200/connected plus SPA plus UID 1001, proves 503/error with the process alive on a dead database, and enforces the resolved compose contract
- A validated restore-prepare endpoint that flips an in-memory maintenance flag, returns the single copy-paste `./scripts/restore.sh <filename>` command, and keeps health/metrics readable while every mutation 503s.
- A dependency-free public `/api/metrics` that reports process, DB pool/probe and bounded HTTP route-class aggregates, proven against a booted production image by a CI body assertion.
- Dependency-free rotation to `LOG_DIR/cadence.log` plus a pino multistream that dual-writes JSON, backed by a validated `/var/log/cadence` that the image owns as UID 1001.
- `scripts/restore.sh` is the single apply path: it validates in-container, writes a mandatory pre-restore snapshot, requires the exact filename on stdin, evicts other backends, then drops `public` + `drizzle` and replays the dump inside one `psql --single-transaction … -f` transaction.
- `scripts/upgrade.sh` gates a migration behind a verified pg_dump, recreates the backend with `--no-build`, records `.upgrade-state.json`, and a committed deterministic previous-release dump proves in CI that an old database migrates forward without losing data.
- A pure restore-panel view model plus a per-row Prepare restore action that shows and copies the server's `restore.sh` command verbatim, with a maintenance banner and a 503-safe rejection path.
- `docs/DEPLOYMENT.md` and `docs/CONFIGURATION.md` now teach exactly what shipped: prepare + `./scripts/restore.sh`, `./scripts/upgrade.sh` with `.upgrade-state.json` rollback, public `/api/metrics`, health `mode`, and pino dual-writing to a rotating `LOG_DIR/cadence.log` defaulting to `/var/log/cadence`.
- Workout logs now produce public feed entries, mobile ids are UUIDs, sync pulls numbers instead of decimal strings, and web requests refresh an expired token once before retrying

---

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
