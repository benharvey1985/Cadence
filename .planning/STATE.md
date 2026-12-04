---
gsd_state_version: "1.0"
milestone: v1.3
milestone_name: Interface & release hygiene
status: Awaiting next milestone
stopped_at: v1.3 shipped — unplanned release, no phase
last_updated: "2026-12-04T16:20:00.000Z"
last_activity: 2026-12-04
last_activity_desc: Quick task 261204-mn8 completed — public issue intake
state_head: 42bc1f472cf508fd6bb0c1722bc5040a33a6a067
progress:
  total_phases: 0
  completed_phases: 0
  total_plans: 0
  completed_plans: 0
---

# STATE: Cadence

**Last updated:** 2026-12-04
**Current state:** v1.3 shipped — awaiting the next milestone

---

## Project Reference

**Core value:** Runners can create a training plan, log their workouts, and see their progress — all self-hosted, all private, all free.
**Milestone:** v1.3 Interface & release hygiene — unplanned release, no GSD phase · MIT license

### Key Constraints

- Self-hosted via Docker Compose on $5-20/month VPS or home server (1GB RAM min)
- PostgreSQL 17 database, Express 5 + TypeScript backend, React Native (Expo) mobile
- Zero external calls, no tracking, no analytics — all data stays on the server
- Must support iOS and Android (React Native via Expo SDK 55+)

---

## Current Position

Phase: —
Plan: —
Status: Awaiting next milestone
Last activity: 2026-12-04 — v1.3 shipped (web redesign, refresh fix, README)

## Quick Tasks Completed

| ID | Date | Description | Commit |
|----|------|-------------|--------|
| 261204-mn8 | 2026-12-04 | Issue/feature-request forms, security policy, label taxonomy | 8b56c96 |

## Performance Metrics

*v1.1 close-out metrics retained for history; v1.3 added no phases.*

| Metric | Value |
|--------|-------|
| **v1.1 requirements** | 14/14 mapped to phases |
| **v1.1 phases completed** | 5/6 |
| **v1.1 phases planned** | 1/6 |
| **Plans completed (v1.1)** | 26 |
| **Plans created (v1.1)** | 26 |
| **Tests passing (current)** | 639 backend · 11 web |
| **Source files** | 166 |
| Phase 10 P01 | 6min | 4 tasks | 10 files |
| Phase 10 P02 | 12min | 2 tasks | 5 files |
| Phase 10 P03 | 9min | 2 tasks | 6 files |
| Phase 10 P04 | 6min | 2 tasks | 7 files |
| Phase 10 P05 | 35min | 3 tasks | 4 files |
| Phase 10.1 P01 | 4min | 3 tasks | 8 files |
| Phase 11 P01 | 3min | 2 tasks | 4 files |
| Phase 11 P02 | 2min | 2 tasks | 6 files |
| Phase 11 P03 | 6min | 2 tasks | 4 files |
| Phase 11 P04 | 9min | 2 tasks | 1 files |
**Per-Plan Metrics:**

| Plan | Duration | Tasks | Files |
|------|----------|-------|-------|
| Phase 12 P01 | 3min | 3 tasks | 10 files |
| Phase 12 P03 | 4 min | 3 tasks | 8 files |
| Phase 12 P04 | 10min | 3 tasks | 6 files |
| Phase 12 P02 | 4 min | 3 tasks | 9 files |
| Phase 12 P06 | 2 min | 2 tasks | 3 files |
| Phase 12 P05 | 6min | 3 tasks | 7 files |
| Phase 12 P07 | 2 min | 2 tasks | 3 files |
| Phase 12.1 P01 | 6min | 4 tasks | 10 files |
| Phase 13 P01 | 6 | 3 tasks | 15 files |
| Phase 13 P02 | 3min | 3 tasks | 5 files |
| Phase 13 P03 | 5min | 3 tasks | 4 files |
| Phase 13 P04 | 8min | 3 tasks | 9 files |
| Phase 14 P01 | 4 | 3 tasks | 11 files |
| Phase 14 P03 | 8min | 3 tasks | 11 files |
| Phase 14 P05 | 6min | 3 tasks | 13 files |
| Phase 14 P02 | 12min | 2 tasks | 6 files |
| Phase 14 P04 | 4min | 3 tasks | 6 files |
| Phase 14 P06 | 8m | 3 tasks | 13 files |

## Accumulated Context

### Active Decisions

All decisions from v1.0 documented in PROJECT.md Key Decisions table (33 decisions with ✓ Good outcomes). No open decisions — v1.3 shipped as an unplanned release; the next milestone is not defined.

- [Phase 10]: Migration 0004 adds plans race-time/provenance columns and a unique milestone_celebrations ledger — additive and nullable; matches the plan threat register
- [Phase 10]: Projection uses Riegel 1.06 on the longest eligible run with explicit insufficiency gates — deterministic and testable via pinned asOfDate
- [Phase 10]: Target race time/pace are validated with bounded Zod regexes (400, never a service throw); projection responses carry planId/asOfDate/targetDistanceKm so the race-goal panel needs one fetch
- [Phase 10]: PR celebrations are improvement-only and keyed pr:<bucket>:<winningLogId>; the unique (user_id,kind,milestone_key) constraint plus onConflictDoNothing is the exactly-once arbiter
- [Phase 10]: Streak milestones call getRunningStreak(userId, 400) with stable streak:<threshold> keys; the dashboard keeps its 120-day default
- [Phase 10]: Sharing creates an independent paused copy (scheduleVersion 1, reset progress) owned by the recipient with shared_from provenance; the source is read-only and the recipient's active plan is not archived
- [Phase 10]: Race goal panel fetches GET /plans/:id/projection and refetches when targetRaceTimeSeconds changes, so target edits refresh without a reload
- [Phase 10]: Celebration live region mounts empty and fills on the next frame; optimistic dismiss never restores on ack failure so the backend ledger stays the source of truth
- [Phase 10]: Plan list rows show `Shared with you` because GET /plans returns raw plan rows without the sharer relation — a `Shared by {name}` join is a Phase 11 follow-up
- [Phase 10.1]: Share preserves the source race date and rebases the start date to `raceDate - (durationWeeks*7 - 1)` — the recipient's calendar goal no longer moves (G-01)
- [Phase 10.1]: Share recipients resolve case-insensitively with createdAt/id ordering and fail closed with 409 `RECIPIENT_AMBIGUOUS` when more than one account matches (CR-01)
- [Phase 10.1]: PR celebrations require a strictly slower *earlier* run; equal pace never celebrates, and id ties are stable via the final order-by tie-break (WR-01/WR-02)
- [Phase 10.1]: `targetRaceTime: null` clears the stored target; `undefined` still means unchanged (WR-05)
- [Phase 11]: `/api/health` returns 503 with `data.status: "degraded"` when the DB probe fails — a readiness body, not an `AppError`, so the image HEALTHCHECK (`r.ok`) now fails for real while the `{data,error}` envelope stays intact
- [Phase 11]: The pg pool registers an `'error'` listener that logs `logger.error({err}, 'idle database client error')`; without it a Postgres restart kills the process before a 503 can be served
- [Phase 11]: `web` is `profiles: [dev]` so `docker compose up` starts only db + backend; backend keeps the db `service_healthy` gate and deliberately has no compose healthcheck, leaving the image HEALTHCHECK as the single health source
- [Phase 11]: CI extends the existing `production-image-smoke` job (id/name unchanged) with image-content assertions, a 200/connected boot plus SPA plus UID 1001, a dead-DB 503/error container that still serves the SPA, and compose-contract assertions against `docker compose --profile dev config --format json`
- [Phase 11]: `prod-deps` copies only root + backend `package.json` so `--omit=dev` yields a 36.4 MB backend-only tree instead of 114 MB with React
- [Phase 11]: `BACKUP_DIR` is read from the validated `env` object, not `process.env`, so a bad value fails at startup (ASVS V5) rather than at backup time
- [Phase 11]: The image builds the web SPA in `builder` and ships `packages/web/dist` at the path `app.ts` resolves, keeping production a single container
- [Phase 11]: A plain `docker compose up` starts only `db` + `backend`; the Vite `web` service is behind `profiles: [dev]`
- [Phase 11]: `backend` has no compose-level healthcheck — the image `HEALTHCHECK` stays the single health source and gates dependents
- [Phase 11]: `BACKUP_DIR` and the `cadence_backups` volume target use the same `${BACKUP_DIR:-/var/backups/cadence}` interpolation, so backups cannot land in the container layer

### Blockers

None.

### Technical Debt Log

| Item | Source | Severity | Phase to Address |
|------|--------|----------|------------------|
| Docker multi-stage alpine build details | DOCKER-02 | Low | Phase 11 |
| Mobile timer/stopwatch not implemented | MOB-02 (scope drift) | Low | v1.2 |
| Verification reports not generated | Workflow gap | Resolved | Phase 8 (backfilled 2026-12-02; CI gate now requires reports for executed phases) |
| Compose backend/web health gating incomplete | DOCKER health checks | Medium | Phase 11 |
| Backup restore path not implemented | ADMIN-03 follow-on | Medium | Resolved — Phase 12 (`scripts/restore.sh` + prepare flow) |

---

## Session Continuity

**Last session:** 2026-12-04T15:52:25.000Z
**Stopped at:** v1.3 shipped — unplanned release, no GSD phase
**Resume file:** None

### Current Focus

v1.3 is shipped and tagged: web redesign, refresh-token fix, and README refresh. No active GSD milestone; the next step is defining one.

### Next Actions

1. Run `/gsd-new-milestone` to scope the next milestone
2. Decide whether the next milestone covers web performance (single ~814 kB bundle) or mobile depth

### Environment Notes

- Working directory: `/Users/benharvey/Desktop/Desktop - Ben’s Mac mini/CodeProjects/Testing/Cadence`
- Backend tests: `cd packages/backend && npx vitest run` (639 passed / 85 skipped)
- Migration matrix: `RUN_DB_TESTS=1 npx vitest run src/tests/migration.integration.test.ts` (PG17 via `cadence-db-1`)
- Web verification: `cd packages/web && npx tsc -b && npx vitest run && npm run build`
- Date: 2026-12-04

---

*State captured: 2026-11-30 — v1.1 roadmap created*

## Decisions

- [Phase 12]: Maintenance is an in-memory flag cleared by restart, with a guard that exempts /api/health and /api/metrics so 503s only hit mutations — D-02 asked for a single-process mode that clears on restart; no cleanup code or stale marker file can survive, and the allowlist keeps operator visibility during a restore
- [Phase 12]: Production pino dual-writes to stdout and LOG_DIR/cadence.log through multistream, with the file sink built only when NODE_ENV=production so tests never create /var/log/cadence (D-15)
- [Phase 12]: pino 10 takes the destination as its second argument; a stream key inside options is silently ignored, which is why the dual-write test, not the typechecker, caught it
- [Phase 12]: LOG_DIR is a validated absolute path defaulting to /var/log/cadence, owned by UID 1001 in the image and mounted as the cadence_logs volume; the admin viewer reads env.LOG_DIR so writer and reader cannot diverge
- [Phase 12]: restore.sh applies the dump with -f "$BACKUP_DIR/$filename" inside one psql --single-transaction, after evicting other backends outside the transaction and setting lock_timeout inside it — piping the dump to stdin would silently disable atomicity
- [Phase 12]: Every one-off compose run call gets < /dev/null: real docker consumes inherited stdin and otherwise swallows the typed restore confirmation (the fake-docker tests now consume stdin too, so removing the redirect fails 4 tests)
- [Phase 12]: The restore integration suite is phase-scoped and skips with a named reason when host psql/pg_dump is absent or older than the server; the same SQL files were proven manually against postgres:17-alpine 17.12 in a container
- [Phase 12]: HTTP metrics middleware captures normalizePath(req.path) before next() and records on res 'finish' — Express 5 rewrites req.url inside a mounted router, so reading it at finish recorded /health instead of /api/health and counted /api/metrics itself
- [Phase 12]: GET /api/metrics is a pure read of in-process state: route classes are UUID/numeric -> :id and long token -> :token with a 50-class cap into 'other', buckets are 11 fixed keys that sum to the class count, and the DB probe latency/failures come only from the existing /api/health SELECT 1
- [Phase 12]: Admin restore panel renders and copies preparedView(prepared).command verbatim; the web bundle never contains the script path (D-04, T-12-18)
- [Phase 12]: 503 MAINTENANCE from prepare maps to a restart-path banner; other API codes keep their message, and Create Backup is disabled while prepared
- [Phase 12]: upgrade.sh recreates with 'compose up -d --no-deps --no-build backend' because plain up would build the missing image, violating D-10; a missing image fails loudly instead of compiling a dirty tree
- [Phase 12]: The committed previous-release fixture is generated with pg_dump --restrict-key=cadencefixture plus fixed seed timestamps, so two regenerations are byte-identical; the generator receives MIGRATIONS_FOLDER from its wrapper and CI runs psql from the built image for \restrict support
- [Phase 12]: upgrade.sh writes .upgrade-state.json (gitignored, path overridable via UPGRADE_STATE_FILE for tests) with image digest, backup filename and timestamp, and prints restore.sh rollback steps; CI proves the old dump migrates to ledger=5 with the seeded plan intact, then boots to health+SPA
- [Phase 12]: Docs preserve the #safe-cutover anchor; the manual sequence became the script's numbered contract plus rollback
- [Phase 12]: Restore docs state the read-error window as a limit: maintenance blocks writes but the apply holds ACCESS EXCLUSIVE and terminates other backends
- [Phase 12]: Restore/upgrade exit codes documented from the script headers (2/3/4/5/6/7 and 2/4/5/6/7/8)
- [Phase 12.1]: Activity entries are written inside the workout-log transaction with privacy 'public'; delete removes the entry before the log because the FK is ON DELETE SET NULL
- [Phase 12.1]: Web token refresh is single-flight and limited to 401 TOKEN_EXPIRED, retried once, because the server revokes a reused refresh token family
- [Phase 13]: sync_tombstones uses deleted_at timestamptz from creation with PK (table_name, record_id); a repeated delete upserts deleted_at=now() and never rewrites user_id
- [Phase 13]: Migration 0007 converts the eight sync timestamps with USING ... AT TIME ZONE 'UTC' so conversion is session-TimeZone independent; prune is age-only (90 days)
- [Phase 13]: ignoreMissing on the shared delete softens only absent rows; a changed plan linkage still returns 409
- [Phase 13]: A repeated created push id is re-parsed with updateWorkoutLogSchema and updated in place; foreign ids still return WORKOUT_LOG_ID_NOT_OWNED
- [Phase 13]: Pull reads the DB clock as epoch ms, clamps a future cursor, and returns dbNow-10s
- [Phase 13]: created/updated split is on server created_at; equal timestamps are updates and a null cursor makes everything created
- [Phase 13]: plan_weeks/plan_workouts are scoped by nested inArray subqueries rooted at plans.user_id; no LIMIT on pull
- [Phase 13]: Schedule edits record a plan_revisions action of 'repeat' (stage unchanged) to satisfy the table CHECK
- [Phase 13]: Cascade-dependent write sites enumerate child ids and tombstone them inside the same transaction before deleting
- [Phase 14]: Refresh credential is an httpOnly SameSite=Lax cookie scoped to /api/auth; set and clear share one options builder so Path/flags cannot diverge
- [Phase 14]: Refresh response keys on presentation: body token returns the rotated pair for mobile, cookie token returns access+user only so XSS cannot read a 7-day credential
- [Phase 14]: SameSite plus a Sec-Fetch-Site/Origin gate on /refresh and /logout protects the cookie endpoints without a CSRF token or CORS credentials change
- [Phase 14]: /auth/refresh is no longer IP-rate-limited (web bootstrap); login/register keep the limiter
- [Phase 14]: COOKIE_SECURE overrides the Secure flag; default is NODE_ENV === production, with a documented plain-HTTP LAN escape hatch
- [Phase 14]: One 0008 migration carries both the plan-share partial unique index and activity_entries.club_id; drizzle onConflictDoNothing takes `where`, not `targetWhere`
- [Phase 14]: restore-apply.sh is POSIX sh, not bash: the production image has no bash and the delegated command uses --entrypoint sh
- [Phase 14]: restore.sh propagates the apply container's 3/4/5/6/7 unchanged; the prepared command needs no typed prompt because prepare flips maintenance
- [Phase 14]: The image chmods /app/scripts a-w as well as a+rX: cadence ownership alone let UID 1001 rewrite the scripts (T-14-19)
- [Phase 14]: Web keeps the access token in module memory only; refresh posts an empty body with credentials:'include' and never returns a refresh token to the SPA
- [Phase 14]: AuthContext boots from /auth/refresh; a sessionEstablished ref prevents a late boot refresh from signing out a fresh login/register
- [Phase 14]: Playwright helpers mock /api/auth/refresh and seed no localStorage; auth.spec reload proves cookie bootstrap
- [Phase 14]: Comment visibility runs one correlated EXISTS query after owner/friend checks; public entries and in-club club-only entries are admitted
- [Phase 14]: Private clubs answer 404 (not 403) on detail and leaderboard; leaderboard drops userEmail and filters skipped runs while keeping NULL-outcome legacy logs
- [Phase 14]: Feed uses two SQL predicates scoped by the entry's own club_id, never by any shared club membership
- [Phase 14]: 14-06: removed the orphan plan progress endpoint rather than fixing stats nobody reads; self-leave skips only the admin check, last-admin guard intact; race-day pacing ships on the projection plus a compact panel.

## Operator Next Steps

- Start the next milestone with /gsd-new-milestone
- [v1.3]: Shipped as an unplanned release and recorded at milestone level; no PLAN/SUMMARY/VERIFICATION artifacts were fabricated to satisfy the CI gate.
