---
phase: 11-deployment-hardening
verified: 2026-12-03T14:19:11Z
status: passed
score: 18/18 must-haves verified
overrides_applied: 0
re_verification: false
gaps: []
deferred: []
human_verification: []
---

# Phase 11: Deployment Hardening Verification Report

**Phase Goal:** Self-hosters get production images containing only production dependencies and a Compose stack whose health checks gate dependent startup.
**Verified:** 2026-12-03T14:19:11Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | (SC1, D-01/D-03) Production image is built from four Alpine stages (`deps`, `builder`, `prod-deps`, `runner`) | ✓ VERIFIED | `Dockerfile:2,10,25,32` — `FROM node:22-alpine AS deps`, `FROM deps AS builder`, `FROM node:22-alpine AS prod-deps`, `FROM node:22-alpine AS runner` |
| 2 | (SC1, D-03) Runtime `node_modules` contains only production dependencies — no react, vite, typescript | ✓ VERIFIED | Ran built image: `node_modules` 36.4 MB; `react`, `vite`, `@vitejs`, `typescript`, `vitest`, `drizzle-kit`, `tsx` all absent; image has `backend/{dist,migrations,package.json}` only (no `src`), `web/dist` only |
| 3 | (D-01) Builder builds the SPA and ships `packages/web/dist` at the path `app.ts` resolves, so `GET /` returns app HTML | ✓ VERIFIED | `Dockerfile:22,47`; `app.ts:29` resolves `__dirname/../../web/dist` = `/app/packages/web/dist`; live container `GET /` returned HTML containing `id="root"` |
| 4 | (D-04) Runtime includes `pg_dump` and creates `/var/backups/cadence` owned by non-root `cadence` (UID 1001) | ✓ VERIFIED | `Dockerfile:37,51`; `docker run` → `pg_dump (PostgreSQL) 18.7`, `drwxr-xr-x cadence nodejs /var/backups/cadence` |
| 5 | `BACKUP_DIR` defaults to `/var/backups/cadence`, is Zod-validated, and admin backups write there | ✓ VERIFIED | `config/env.ts:14` `BACKUP_DIR: z.string().default('/var/backups/cadence')`; `admin.service.ts:10` `const BACKUP_DIR = env.BACKUP_DIR;` used by `createBackup`/`listBackups`; `.env.example:18-19`; no hardcoded path remains |
| 6 | Image HEALTHCHECK derives its URL from `process.env.PORT` and fails on non-2xx | ✓ VERIFIED | `Dockerfile:56-57`; `docker inspect` shows the exact Healthcheck CMD; running it inside a container with a dead DB exited 1 |
| 7 | (SC4) Production container runs as a non-root user and its health endpoint responds | ✓ VERIFIED | `Dockerfile:53 USER cadence`; image `Config.User=cadence`; live container `id -u` = 1001; `/api/health` responded 503 with correct body |
| 8 | `GET /api/health` returns 200 with `data.db='connected'`, `data.status='ok'` when the DB probe succeeds | ✓ VERIFIED | `health.routes.ts:15-23`; `health.test.ts` case 1 passes against the real Express app |
| 9 | `GET /api/health` returns 503 with `data.db='error'`, `data.status='degraded'` keeping the `{data,error}` envelope on probe failure | ✓ VERIFIED | `health.routes.ts:15-23`; unit test case 2; live container returned `{"data":{"status":"degraded",...,"db":"error",...},"error":null}` |
| 10 | Backend process survives an idle PostgreSQL client error instead of exiting | ✓ VERIFIED | `db/index.ts:15-17` registers `pool.on('error', ...)` logging via pino; `db-pool.test.ts` asserts `listenerCount('error') >= 1` (passes) |
| 11 | The image HEALTHCHECK fails when the database is unreachable (HARD-02 is not a no-op) | ✓ VERIFIED | Healthcheck command executed in the built image against `127.0.0.1:1` → exit code 1 |
| 12 | A plain `docker compose up` starts only `db` and `backend`; web requires `--profile dev` | ✓ VERIFIED | `docker compose config --services` → `db, backend`; `--profile dev` adds `web`; `docker-compose.yml:42` `profiles: [dev]` |
| 13 | (SC2) Backend starts only after `db` is healthy, and backend health comes from the image HEALTHCHECK, not a duplicated compose healthcheck | ✓ VERIFIED | Resolved model: `services.backend.depends_on.db.condition == 'service_healthy'`, `services.backend.healthcheck == undefined`; db has `pg_isready` healthcheck |
| 14 | (SC3) An unhealthy service is surfaced as unhealthy rather than silently running | ✓ VERIFIED | Container booted with unreachable DB + shortened intervals: `docker inspect` → `running health=unhealthy`; docs describe `docker compose ps` showing `unhealthy` |
| 15 | `cadence_backups` volume is mounted at `${BACKUP_DIR:-/var/backups/cadence}` and the env value uses the same expression | ✓ VERIFIED | `docker-compose.yml:34,36`; resolved model `BACKUP_DIR=/var/backups/cadence`, volume `cadence_backups` → target `/var/backups/cadence`; top-level volume exists |
| 16 | Operator docs describe the single-image model, 503 readiness, the dev profile, and the `down -v` deletion risk | ✓ VERIFIED | `docs/DEPLOYMENT.md` has `profiles: [dev]`, 200+503 bodies, `process.env.PORT` HEALTHCHECK, `BACKUP_DIR`/`cadence_backups`/`down -v` warning, bind-mount-only chown guidance, `event loop` note; `docs/CONFIGURATION.md` has `BACKUP_DIR` row, `four-stage`, `prod-deps`, `profiles: [dev]`; stale `must exist and be writable by the application process` comment gone; `docs/DEVELOPMENT.md:90` uses `--profile dev` |
| 17 | (D-05, HARD-01) PR CI builds the image and fails on any dev dependency, baked `.env`, missing SPA dist, missing `pg_dump`, or non-UID-1001 process | ✓ VERIFIED | `.github/workflows/ci.yml:131-140` step `Image contents (HARD-01)` runs `docker run ... sh -ec` with `test ! -d` assertions, no `|| true`; script re-run against the built image passes |
| 18 | (D-05, HARD-02) PR CI proves 200/connected + SPA + non-root, 503/error with the process alive, and the composed profile/gating/volume contract | ✓ VERIFIED | `ci.yml:151-172` boot step, `175-196` dead-DB step, `199-211` compose contract step; YAML parses; dead-DB and compose assertions re-run locally and pass |

**Score:** 18/18 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `Dockerfile` | four-stage image with SPA, prod deps, pg_dump, non-root, backup dir | ✓ VERIFIED | 59 lines, all four stages, HEALTHCHECK with `process.env.PORT`; built image `cadence-backend:local` inspected |
| `.dockerignore` | trimmed context that still includes web build inputs | ✓ VERIFIED | `packages/mobile`, `.planning`, `graphify-out`, both `dist` trees added; `.env` retained; `*.ts` root-only (web inputs unaffected — build succeeded and SPA served) |
| `Dockerfile.web` | dev-only marker | ✓ VERIFIED | Line 1 comment "Development-only Vite server"; stages unchanged |
| `packages/backend/src/routes/health.routes.ts` | readiness status code + degraded status | ✓ VERIFIED | `res.status(dbStatus === 'connected' ? 200 : 503)` and `status: ... ? 'ok' : 'degraded'` |
| `packages/backend/src/db/index.ts` | pool idle-error listener | ✓ VERIFIED | `pool.on('error', ...)` with `logger.error({ err }, ...)` between `new Pool` and `drizzle` |
| `packages/backend/src/tests/health.test.ts` | 200/503 contract tests | ✓ VERIFIED | Real app over ephemeral port, hoisted `../db` mock, both cases pass |
| `packages/backend/src/tests/db-pool.test.ts` | listener assertion | ✓ VERIFIED | `expect(pool.listenerCount('error')).toBeGreaterThanOrEqual(1)` passes |
| `packages/backend/src/config/env.ts` | validated `BACKUP_DIR` | ✓ VERIFIED | Schema entry with correct default; parse/exit block untouched |
| `packages/backend/src/services/admin.service.ts` | backup path from validated env | ✓ VERIFIED | `const BACKUP_DIR = env.BACKUP_DIR;`; literal removed |
| `.env.example` | documented `BACKUP_DIR` default | ✓ VERIFIED | `# Backups ...` + `BACKUP_DIR=/var/backups/cadence` |
| `docker-compose.yml` | dev profile, backup volume, health gating | ✓ VERIFIED | All resolved via `docker compose config` (incl. `--profile dev`) |
| `docs/DEPLOYMENT.md` | accurate single-container deploy + health docs | ✓ VERIFIED | 503/degraded, dev profile, backup volume, `down -v`, event-loop note |
| `docs/CONFIGURATION.md` | `BACKUP_DIR` + four-stage image docs | ✓ VERIFIED | All required phrases present; stale VERIFY comment removed |
| `.github/workflows/ci.yml` | image build/content/boot/readiness/compose assertions | ✓ VERIFIED | Four new steps; YAML parses; no advisory assertion |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `Dockerfile` | `packages/backend/src/app.ts` | `packages/web/dist` copied next to `packages/backend/dist` | WIRED | Image contains `/app/packages/web/dist`; live `GET /` served `id="root"` |
| `packages/backend/src/services/admin.service.ts` | `packages/backend/src/config/env.ts` | `env.BACKUP_DIR` read | WIRED | Line 7 import, line 10 usage, no `process.env.BACKUP_DIR` |
| `docker-compose.yml` | `packages/backend/src/config/env.ts` | `BACKUP_DIR` env + volume target interpolation | WIRED | Resolved model shows both env and mount at `/var/backups/cadence` |
| `packages/backend/src/routes/health.routes.ts` | `packages/backend/src/db/index.ts` | `db.execute(sql\`SELECT 1\`)` probe | WIRED | Line 10; catch flips status to 503/degraded |
| `.github/workflows/ci.yml` | `Dockerfile` | `docker build --tag cadence-backend:ci .` | WIRED | Line 128; content step consumes the tag |
| `.github/workflows/ci.yml` | `docker-compose.yml` | `docker compose --profile dev config --format json` assertions | WIRED | Lines 199-211; assertions match the resolved model |

### Data-Flow Trace (Level 4)

Not applicable — this phase adds no rendering components. The only dynamic output (`/api/health` body) traces to the live `db.execute(sql\`SELECT 1\`)` probe (`health.routes.ts:10`); the dead-DB container run proved the body changes to `degraded`/`error` rather than staying static.

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Readiness contract tests | `cd packages/backend && npx vitest run src/tests/health.test.ts src/tests/db-pool.test.ts` | 2 files / 3 tests passed | ✓ PASS |
| Full backend suite unchanged | `cd packages/backend && npx vitest run` | 31 passed / 4 skipped files; 518 passed / 49 skipped tests | ✓ PASS |
| Typecheck | `cd packages/backend && npx tsc --noEmit` | exit 0, no output | ✓ PASS |
| Image contents + non-root + pg_dump + backup dir | `docker run --rm cadence-backend:local sh -ec '...'` | all assertions pass; `pg_dump 18.7`; `uid=1001`; backup dir `cadence nodejs`; 36.4M node_modules | ✓ PASS |
| Dead-DB readiness + SPA + process alive | container on `-p 3999:3000` with `DATABASE_URL=...127.0.0.1:1` | 503 `{"status":"degraded","db":"error"}`, `GET /` → `id="root"`, `id -u` 1001, container running | ✓ PASS |
| HEALTHCHECK fails on dead DB | healthcheck one-liner run inside the image | exit 1 | ✓ PASS |
| Docker marks container unhealthy | container with dead DB, 2s interval / 2 retries | `docker inspect` → `running health=unhealthy` | ✓ PASS |
| Compose contract | `docker compose config` variants | default = db,backend; dev adds web; `service_healthy`; no backend healthcheck; volume/env at `/var/backups/cadence` | ✓ PASS |
| CI workflow parses | `node -e "require('yaml').parse(...ci.yml)"` | `yaml ok` | ✓ PASS |

### Probe Execution

| Probe | Command | Result | Status |
| ----- | ------- | ------ | ------ |
| No `scripts/*/tests/probe-*.sh` declared or present | `find scripts -path '*/tests/probe-*.sh'` | none | SKIPPED (phase uses Docker/CI assertions instead; those were re-run above) |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| HARD-01 | 11-02, 11-04 | Docker images built with multi-stage Alpine stages, only production dependencies | ✓ SATISFIED | Four Alpine stages; image run confirms no react/vite/typescript/vitest/drizzle-kit/tsx; CI content step enforces it |
| HARD-02 | 11-01, 11-03, 11-04 | Compose health checks gate dependent startup and surface unhealthy services | ✓ SATISFIED | 503 readiness route + pool listener; `depends_on: db: service_healthy`; image HEALTHCHECK only; observed `health=unhealthy` |

No orphaned requirement IDs: `.planning/REQUIREMENTS.md` maps only HARD-01 and HARD-02 to Phase 11, both declared by the plans and both marked Complete.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No `TBD`/`FIXME`/`XXX`/`TODO`/`PLACEHOLDER` markers in any phase-modified file | — | None |
| `.github/workflows/ci.yml` | 159, 168, 183, 192 | `|| :` in `trap` / log `cat` | ℹ️ Info | Cleanup and diagnostics only; every assertion is `test`/`grep -q` under `set -euo pipefail` with no `|| true` |
| `docs/DEPLOYMENT.md` | 512-529 | nginx config snippet | ℹ️ Info | Reverse-proxy TLS template in "SSL / Reverse proxy", not a separate frontend deployment — consistent with the single-container model |

### Human Verification Required

None. All must-have behaviors were observed directly: image contents and UID via `docker run`, readiness 503/SPA/process-alive via a live container, HEALTHCHECK failure and `unhealthy` state via Docker, and the Compose contract via `docker compose config`.

### Observations (non-blocking)

- The `production-image-smoke` job itself has not yet run on a GitHub runner. Every step's script was re-executed locally against the built image (contents, dead-DB readiness, compose contract) and the workflow parses, but the first green PR run remains the external confirmation.
- `web` keeps list-form `depends_on: [backend]` (not `service_healthy`). This satisfies SC2 at startup — Compose does not start `web` until `backend` has started, and `backend` cannot start until `db` is healthy — and `web` never connects to the database. Recorded as a deliberate decision in 11-03, not a gap.
- The admin health page consumes `/api/admin/health` (always 200 with a `dbStatus` field), not the new 503 `/api/health`, so it reports "Error" rather than crashing — the CONTEXT concern is satisfied.

### Gaps Summary

None. Both requirement IDs are accounted for and every plan must-have is backed by code that exists, is substantive, is wired, and was exercised at runtime.

---

_Verified: 2026-12-03T14:19:11Z_
_Verifier: the agent (gsd-verifier)_
