---
phase: 11-deployment-hardening
plan: 02
subsystem: infra
tags: [docker, multi-stage, alpine, npm-workspaces, postgresql-client, pg_dump, backup, healthcheck, spa]

requires:
  - phase: 11-deployment-hardening
    provides: 11-01 readiness health route (503/degraded) that the image HEALTHCHECK now consumes
provides:
  - Four-stage Alpine production image (deps, builder, prod-deps, runner) that builds and ships the SPA
  - Backend-only runtime node_modules (36.4 MB, no react/vite/typescript)
  - pg_dump in the runtime image and a writable /var/backups/cadence owned by UID 1001
  - BACKUP_DIR env var (Zod-validated, default /var/backups/cadence) driving admin backups
  - PORT-aware image HEALTHCHECK that fails on non-2xx /api/health
affects: [11-03, 11-04, docker-compose, docs/DEPLOYMENT.md, docs/CONFIGURATION.md]

tech-stack:
  added: []
  patterns:
    - "Four-stage image: deps installs all workspaces to build; prod-deps re-installs in a backend-only context so npm cannot resolve web production deps"
    - "Build artifacts cross stages explicitly; packages/web/dist lands next to packages/backend/dist at the path app.ts resolves"
    - "Operator-configurable filesystem path validated by the Zod env schema and read as env.X (never process.env)"
    - "Runtime HEALTHCHECK builds its URL from process.env.PORT rather than hardcoding 3000"

key-files:
  created: []
  modified:
    - Dockerfile
    - .dockerignore
    - Dockerfile.web
    - packages/backend/src/config/env.ts
    - packages/backend/src/services/admin.service.ts
    - .env.example

key-decisions:
  - "prod-deps copies only root + backend package.json (no web package.json) so --omit=dev yields a 36.4 MB backend-only tree instead of 114 MB with React"
  - "BACKUP_DIR is read from the validated env object, not process.env, so a bad value fails at startup (ASVS V5) rather than at backup time"
  - "Dockerfile.web stays at its current name with a development-only header comment; renaming would churn Compose and docs for no functional gain"
  - "HEALTHCHECK derives its port from process.env.PORT so overriding PORT cannot point the probe at the wrong port"

patterns-established:
  - "Backend-only production install: separate prod-deps stage with a deliberately incomplete workspace context"
  - "Image creates and chowns its writable directory so a fresh named volume inherits UID 1001"
  - "Two-install pattern for npm workspaces: full install for compile, --omit=dev install for runtime"

requirements-completed: [HARD-01]

duration: 2min
completed: 2026-12-03
---

# Phase 11 Plan 02: Single production image Summary

**One four-stage Alpine image builds the React SPA, ships a 36.4 MB backend-only node_modules, and runs as UID 1001 with pg_dump and a configurable backup directory**

## Performance

- **Duration:** 2 min
- **Started:** 2026-12-03T13:52:51Z
- **Completed:** 2026-12-03T13:54:21Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- `BACKUP_DIR` is now a Zod-validated env var (default `/var/backups/cadence`) and `admin.service.ts` reads `env.BACKUP_DIR`; the hardcoded path is gone.
- `Dockerfile` is a four-stage Alpine build: `deps` installs both workspaces, `builder` compiles the backend and runs `tsc -b && vite build` for the web SPA, `prod-deps` performs a clean `--omit=dev` install without the web package, and `runner` assembles the runtime.
- Runtime image measured at 36.4 MB `node_modules` with no `react`, `vite`, or `typescript`; `pg_dump 18.7` present; `/var/backups/cadence` owned by `cadence:nodejs` (UID 1001); process runs as UID 1001.
- The SPA ships at `./packages/web/dist`, the exact relative path `app.ts` resolves via `__dirname/../../web/dist`.
- Booted the built image with an unreachable database: `GET /` returned `200 text/html` containing `id="root"`, `GET /api/health` returned `503` with `db:"error"`, and `id -u` was `1001` — the image serves the SPA and the plan 11-01 readiness contract propagates.
- `.dockerignore` now excludes `packages/mobile`, `.planning`, `graphify-out`, and both local `dist` trees while keeping `.env`; `Dockerfile.web` is labelled development-only.

## Task Commits

Each task was committed atomically:

1. **Task 1: Make the backup directory configurable and schema-validated** - `acb88a3` (feat)
2. **Task 2: Four-stage image that builds the SPA and supports backups** - `df2343f` (feat)

**Plan metadata:** `docs(11-02): complete single production image plan` (this SUMMARY + STATE/ROADMAP)

## Files Created/Modified

- `Dockerfile` — rewritten as `deps` → `builder` → `prod-deps` → `runner`; web SPA built and copied to `packages/web/dist`; `postgresql-client`, backup dir, PORT-aware HEALTHCHECK, `USER cadence`.
- `.dockerignore` — added `packages/mobile`, `.planning`, `graphify-out`, `packages/web/dist`, `packages/backend/dist`; `.env` retained.
- `Dockerfile.web` — header comment marking it development-only; stages unchanged.
- `packages/backend/src/config/env.ts` — `BACKUP_DIR: z.string().default('/var/backups/cadence')` added beside `CORS_ORIGIN`; parse/exit block untouched.
- `packages/backend/src/services/admin.service.ts` — `const BACKUP_DIR = env.BACKUP_DIR;` replaces the string literal; `LOG_DIR` and backup/list logic untouched.
- `.env.example` — `# Backups (must match the Compose volume target when overridden)` plus `BACKUP_DIR=/var/backups/cadence`.

## Verification

| Command | Result |
|---------|--------|
| `docker build --tag cadence-backend:local .` | exit 0 — all four stages built |
| `docker run --rm cadence-backend:local sh -ec 'test ! -d node_modules/react && test ! -d node_modules/vite && test ! -d node_modules/typescript && test "$(id -u)" = 1001 && pg_dump --version && test -d packages/web/dist'` | exit 0 — `pg_dump 18.7`, `node_modules` 36.4 MB |
| `docker run ... ls -ld /var/backups/cadence` | `drwxr-xr-x cadence nodejs` |
| Boot probe with dead DB: `GET /`, `GET /api/health`, `id -u` | `200 text/html` with `id="root"`; `503` `db:"error"`; `1001` |
| `cd packages/backend && npx vitest run src/tests/admin.test.ts` | exit 0 — 20 passed |
| `cd packages/backend && npx tsc --noEmit` | exit 0 — no output |
| `cd packages/backend && npx vitest run` | exit 0 — 31 passed / 4 skipped files, 518 passed / 49 skipped tests |

## Decisions Made

- `prod-deps` deliberately omits `packages/web/package.json`: with it present, `--omit=dev` resolves the web workspace's production deps and installs React (114 MB); without it the tree is 36.4 MB.
- `BACKUP_DIR` comes from the validated `env` object rather than `process.env`, keeping validation at startup as the single boundary.
- `Dockerfile.web` keeps its name and gains a dev-only comment; no structural change.
- `HEALTHCHECK` interpolates `process.env.PORT` so a port override cannot break the probe.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required. `BACKUP_DIR` has a working default; operators only set it when overriding the Compose volume target (documented in `.env.example`).

## Next Phase Readiness

- Plan 11-03 can mount `cadence_backups` at `${BACKUP_DIR:-/var/backups/cadence}` and rely on the image `HEALTHCHECK` for `service_healthy` gating.
- Plan 11-04 can assert image contents (`id -u 1001`, `pg_dump`, no React/Vite, SPA HTML) with the exact commands validated here.
- Docs plans must still replace the "frontend built separately" text in `docs/DEPLOYMENT.md` and add `BACKUP_DIR` to `docs/CONFIGURATION.md`.

---

## Self-Check: PASSED

- `Dockerfile` — FOUND, four stages confirmed by grep
- `.dockerignore` — FOUND, all five new entries confirmed
- `packages/backend/src/config/env.ts` — FOUND, `BACKUP_DIR` schema entry present
- `packages/backend/src/services/admin.service.ts` — FOUND, `env.BACKUP_DIR` present, hardcoded literal gone
- `.env.example` — FOUND, `BACKUP_DIR=/var/backups/cadence` present
- Commits `acb88a3`, `df2343f` — present on main

---
*Phase: 11-deployment-hardening*
*Completed: 2026-12-03*
