---
phase: 11-deployment-hardening
plan: 01
subsystem: infra
tags: [health-check, readiness, postgres, pg-pool, docker-healthcheck, vitest, tdd]

requires:
  - phase: 08-hardening
    provides: pino structured logger, request/response envelope, existing /api/health probe
provides:
  - GET /api/health readiness contract (200 connected/ok, 503 error/degraded)
  - pg pool idle-error listener that keeps the backend process alive across DB restarts
  - unit tests locking both behaviours
affects: [11-02, 11-03, 11-04, docker-compose, Dockerfile HEALTHCHECK, docs/DEPLOYMENT.md]

tech-stack:
  added: []
  patterns:
    - "Readiness route derives status code and status field from the DB probe result while keeping {data, error:null}"
    - "node-postgres pool registers an 'error' handler that logs via pino object-first form"
    - "Route tests mock ../db at module level with vi.hoisted so the real pool is never constructed"

key-files:
  created:
    - packages/backend/src/tests/health.test.ts
    - packages/backend/src/tests/db-pool.test.ts
  modified:
    - packages/backend/src/routes/health.routes.ts
    - packages/backend/src/db/index.ts

key-decisions:
  - "Health failure is a 503 readiness body with data populated (not an AppError) so the {data,error} envelope and the image HEALTHCHECK (r.ok) both work"
  - "Pool error listener placed after new Pool(...) and before drizzle(...); it logs with logger.error({err}, ...) and never interpolates the error into a response"
  - "health.test.ts mocks ../db rather than spying on db.execute, guaranteeing the real pg pool is never constructed in unit tests"

patterns-established:
  - "Readiness-vs-liveness: /api/health returns 503 when the DB probe fails so Docker HEALTHCHECK failure is real"
  - "Module-level db mock with vi.hoisted + vi.mock before importing app"

requirements-completed: [HARD-02]

duration: 3min
completed: 2026-12-03
---

# Phase 11 Plan 01: Health readiness contract and survivable pool Summary

**`/api/health` now returns 503/degraded when PostgreSQL is unreachable, and the pg pool logs idle-client errors instead of exiting — so the Docker HEALTHCHECK can finally fail for real**

## Performance

- **Duration:** 3 min
- **Started:** 2026-12-03T13:46:30Z
- **Completed:** 2026-12-03T13:48:47Z
- **Tasks:** 2 (both TDD)
- **Files modified:** 4 (2 created, 2 modified)

## Accomplishments

- `GET /api/health` returns `200` with `data.db: "connected"` / `data.status: "ok"` when the `SELECT 1` probe succeeds, and `503` with `data.db: "error"` / `data.status: "degraded"` when it fails — body shape and `{ data, error: null }` envelope unchanged apart from `status`.
- The shared `pg.Pool` registers an `'error'` listener that logs `logger.error({ err }, 'idle database client error')`, so an idle client error (e.g. Postgres restart) no longer raises an unhandled event that terminates the process before a 503 can be served.
- Two new unit tests lock the contract: `health.test.ts` exercises the real Express app over an ephemeral port with `../db` mocked, and `db-pool.test.ts` asserts `pool.listenerCount('error') >= 1`.
- The image `HEALTHCHECK` (`r.ok`) now genuinely fails when the database is down — HARD-02 is no longer a no-op.

## Task Commits

Each task was committed atomically (TDD: test → feat):

1. **Task 1: Readiness 200/503 contract on GET /api/health**
   - `ac6c4a4` (test) — failing readiness contract test
   - `3f603ae` (feat) — 503/degraded response
2. **Task 2: Survive idle pool errors so 503 is reachable**
   - `9fc27f0` (test) — failing pool listener assertion
   - `ddefe8d` (feat) — pool `'error'` listener

**Plan metadata:** `docs(11-01): complete health readiness plan` (this SUMMARY + STATE/ROADMAP)

## Files Created/Modified

- `packages/backend/src/routes/health.routes.ts` — status code and `status` field derive from the probe result; probe, imports, timestamp, uptime, db and envelope unchanged.
- `packages/backend/src/db/index.ts` — added `import { logger } from '../lib/logger'` and `pool.on('error', ...)` between pool construction and `drizzle(...)`; pool options and exports untouched.
- `packages/backend/src/tests/health.test.ts` — new route test: `createServer(app)` + `listen(0)` + `AddressInfo.port`, `vi.hoisted` `db.execute` mock, `vi.mock('../db')` before importing `app`, `afterAll` close; asserts 200/connected/ok and 503/error/degraded plus timestamp/uptime presence and `error === null`.
- `packages/backend/src/tests/db-pool.test.ts` — new test importing `{ pool }` from `../db` and asserting `pool.listenerCount('error') >= 1`; no connection or query issued.

## Verification

| Command | Result |
|---------|--------|
| `cd packages/backend && npx vitest run src/tests/health.test.ts` | exit 0 — 2 passed |
| `cd packages/backend && npx vitest run src/tests/db-pool.test.ts src/tests/health.test.ts` | exit 0 — 2 files, 3 tests passed |
| `cd packages/backend && npx tsc --noEmit` | exit 0 — no output |
| `cd packages/backend && npx vitest run` | exit 0 — 31 passed / 4 skipped files, 518 passed / 49 skipped tests (baseline 515 + 3 new) |

RED gates observed before GREEN: `health.test.ts` failed with `expected 200 to be 503`; `db-pool.test.ts` failed with `expected 0 to be greater than or equal to 1`.

## Decisions Made

- 503 is a readiness body, not an `AppError`: keeps `{ data, error: null }` consistent with the rest of the API and lets the Docker `HEALTHCHECK` (which checks `r.ok`) fail on `503`.
- Pool listener lives between `new Pool(...)` and `drizzle(...)`; structured `logger.error({ err }, 'idle database client error')` — object first, message second — and the error is never written to a response body.
- Health test mocks the `../db` module (hoisted) rather than spying on `db.execute`, so the real pool is never constructed and the test cannot touch a live database.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Readiness contract is in place; the backend `depends_on: service_healthy` / compose health-gating work (plan 11-02/11-03) can now rely on 503 propagating to the image `HEALTHCHECK`.
- `docs/DEPLOYMENT.md` still documents only the 200 response — the docs plan must add the 503/`degraded` example (already captured in 11-PATTERNS.md).
- Admin health page consumption of a 503 is untouched by this plan; verify during phase verification that it reports "unhealthy" rather than crashing.

---
*Phase: 11-deployment-hardening*
*Completed: 2026-12-03*

## Self-Check: PASSED

- `packages/backend/src/tests/health.test.ts` — FOUND
- `packages/backend/src/tests/db-pool.test.ts` — FOUND
- `.planning/phases/11-deployment-hardening/11-01-SUMMARY.md` — FOUND
- Commits `ac6c4a4`, `3f603ae`, `9fc27f0`, `ddefe8d` — all present on main
