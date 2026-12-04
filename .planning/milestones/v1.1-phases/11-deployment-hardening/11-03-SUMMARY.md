---
phase: 11-deployment-hardening
plan: 03
subsystem: infra
tags: [docker-compose, profiles, health-gating, named-volume, backup-dir, deployment-docs, readiness]

requires:
  - phase: 11-deployment-hardening
    provides: 11-01 readiness 503 contract and 11-02 four-stage image with HEALTHCHECK and BACKUP_DIR
provides:
  - docker compose up starts only db + backend; web is behind profiles [dev]
  - backend gated on db service_healthy via the image HEALTHCHECK, with no compose-level healthcheck override
  - cadence_backups named volume mounted at ${BACKUP_DIR:-/var/backups/cadence}, matching the env path
  - operator docs aligned to the single-image topology, 503/degraded readiness and backup-volumes behavior
affects: [11-04, docs/DEPLOYMENT.md, docs/CONFIGURATION.md, docs/DEVELOPMENT.md, docker-compose]

tech-stack:
  added: []
  patterns:
    - "Compose dev-only service is declared with profiles: [dev] and started explicitly with --profile dev"
    - "One interpolation expression (${BACKUP_DIR:-/var/backups/cadence}) is used for both the env value and the volume target so they cannot diverge"
    - "Image HEALTHCHECK is the single health source; compose deliberately omits a service-level healthcheck"
    - "Docs describe the shipped topology and readiness semantics rather than a planned or separate-frontend model"

key-files:
  created: []
  modified:
    - docker-compose.yml
    - docs/DEPLOYMENT.md
    - docs/CONFIGURATION.md
    - docs/DEVELOPMENT.md

key-decisions:
  - "web keeps list-form depends_on [backend] and only gains profiles: [dev]; backend gating is what HARD-02 requires and extra dev gating would slow the local loop"
  - "backend has no compose healthcheck so the image HEALTHCHECK remains the single source and cannot drift into a false healthy"
  - "BACKUP_DIR is interpolated identically into the backend environment and the cadence_backups volume target, preventing container-layer writes"
  - "Documentation replaces the stale separate-frontend/nginx/Vercel guidance instead of appending caveats"

patterns-established:
  - "Compose profile for development-only services so the default stack is production-shaped"
  - "Named volume ownership: image creates/chowns the default path; custom paths are the operator's explicit responsibility"
  - "Readiness docs pair the 200 body with the 503/degraded body and explain the Docker unhealthy transition"

requirements-completed: [HARD-02]

duration: 6min
completed: 2026-12-03
---

# Phase 11 Plan 03: Compose topology and operator contracts Summary

**A plain `docker compose up` now starts only `db` + `backend`, backups persist in `cadence_backups` at `${BACKUP_DIR:-/var/backups/cadence}`, and the operator docs describe the real single-image topology with the 503 readiness contract**

## Performance

- **Duration:** 6 min
- **Started:** 2026-12-03T13:55:00Z
- **Completed:** 2026-12-03T14:01:14Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments

- `web` is behind `profiles: [dev]`: `docker compose config --services` lists only `db` and `backend`, while `--profile dev` adds `web`.
- `backend` mounts `cadence_backups` at `${BACKUP_DIR:-/var/backups/cadence}` and receives the same value as `BACKUP_DIR`, so the app path and volume target move together.
- `backend` keeps `depends_on: db: condition: service_healthy` and still has no compose-level `healthcheck`, so the image `HEALTHCHECK` (which now returns non-2xx on 503) is the only health source.
- `docs/DEPLOYMENT.md` now documents two default services plus the dev-only web profile, the 503/`degraded` health body, the `process.env.PORT` healthcheck, the `BACKUP_DIR`/`cadence_backups`/`down -v` warning, and the `execSync` event-loop blocking behavior.
- `docs/CONFIGURATION.md` gained the `BACKUP_DIR` row and its schema bullet, a four-stage Dockerfile description naming `prod-deps`, the `profiles: [dev]` compose note, and a backup section scoped to the validated env plus bind-mount-only manual `chown`.
- Stale claims are gone: no "builds only the backend", no separate frontend build/nginx/Vercel production instruction, and the outdated `must exist and be writable by the application process` VERIFY comment was removed.

## Task Commits

Each task was committed atomically:

1. **Task 1: Compose dev profile, backup volume, and health gating** — `e429bd3` (feat)
2. **Task 2: Rewrite the deployment and configuration contracts** — `2d1ac64` (docs)

**Plan metadata:** `docs(11-03): complete compose and operator contracts plan` (this SUMMARY + STATE/ROADMAP/REQUIREMENTS)

## Files Created/Modified

- `docker-compose.yml` — `web` gains `profiles: [dev]`; backend gains `BACKUP_DIR`, a `cadence_backups` volume at the same interpolated path, and keeps the db `service_healthy` gate with no compose healthcheck; top-level `volumes` adds `cadence_backups`.
- `docs/DEPLOYMENT.md` — services section rewritten (two default + dev web), health section adds the 503/degraded body and PORT-aware HEALTHCHECK, backup location documents `BACKUP_DIR`/named volume/`down -v`/event-loop blocking, troubleshooting permission steps scoped to bind mounts and custom paths, frontend build section replaced, cutover step clarifies the dev profile.
- `docs/CONFIGURATION.md` — `BACKUP_DIR` env row and schema bullet; compose section notes `profiles: [dev]`, `BACKUP_DIR` and the backup volume; Dockerfile section describes four stages including `prod-deps` and backend-only runtime deps; backup section uses `BACKUP_DIR`, explains volume ownership, and documents `execSync` blocking.
- `docs/DEVELOPMENT.md` — Docker web dev command updated to `docker compose --profile dev up web`.

## Verification

| Command | Result |
|---------|--------|
| `docker compose config --services` | exit 0 — `db`, `backend` (no `web`) |
| `docker compose --profile dev config --services` | exit 0 — `db`, `backend`, `web` |
| `docker compose --profile dev config --format json` + node contract assertions | exit 0 — web profile `["dev"]`, db gate `service_healthy`, no backend healthcheck, `BACKUP_DIR=/var/backups/cadence`, volume target `/var/backups/cadence`, top-level `cadence_backups` |
| Task 2 docs grep gate | exit 0 — all required phrases present; stale phrases absent |
| `git log --oneline -2` | `e429bd3`, `2d1ac64` present |

## Decisions Made

- Kept `web`'s list-form `depends_on: [backend]`; only the profile was added. CONTEXT calls dev gating cosmetic, and HARD-02 is satisfied by the `db → backend` gate plus the image healthcheck.
- Deliberately did not add a compose `healthcheck` to `backend`: Compose would replace the image `HEALTHCHECK`, reintroducing the drift risk the phase exists to remove.
- Used the exact same `${BACKUP_DIR:-/var/backups/cadence}` expression in the environment and the volume target (the research pitfall), so an override cannot silently write backups into the container layer.
- Rewrote the stale doc sections in place; no "legacy mode" caveats left for operators to reconcile.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Plan verify command omitted the dev profile and could not see `web`**
- **Found during:** Task 1 (Compose dev profile)
- **Issue:** `docker compose config --format json` without `--profile dev` excludes the profiled service, so `c.services.web.profiles` is undefined. The plan's assertion expected `services.web.profiles == ['dev']` from that same command.
- **Fix:** Ran the contract assertions against `docker compose --profile dev config --format json`, and separately asserted the default `config --services` output does not contain `web`.
- **Files modified:** none (verification-only)
- **Verification:** all assertions pass; default stack is `db`+`backend`, dev stack adds `web`
- **Committed in:** n/a (verification command)

**2. [Rule 3 - Blocking] `docs/DEVELOPMENT.md` instructed `docker compose up web`, which no longer matches the profiled service**
- **Found during:** Task 2 (operator docs)
- **Issue:** Adding `profiles: [dev]` makes the documented `docker compose up web` command start nothing for users following it.
- **Fix:** Updated the command to `docker compose --profile dev up web` and noted the profile.
- **Files modified:** `docs/DEVELOPMENT.md`
- **Verification:** grep confirms the profile flag; no doc now instructs an unprofiled web container
- **Committed in:** `2d1ac64` (Task 2 commit)

---

**Total deviations:** 2 auto-fixed (1 bug in the verification command, 1 blocking doc fix)
**Impact on plan:** No production behavior change beyond the plan; the doc fix prevents a broken developer command introduced by the profile.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 11-04 can run `docker compose config --format json` (with `--profile dev` when inspecting `web`) and assert the same contract already validated here.
- The CI `production-image-smoke` job can rely on the plain `docker compose up` topology: db + backend only.
- Backup volume semantics are documented for Phase 12 restore/retention work: `BACKUP_DIR` is the contract, `cadence_backups` is the storage, and `down -v` is destructive.

## Known Stubs

None.

---

*Phase: 11-deployment-hardening*
*Completed: 2026-12-03*

## Self-Check: PASSED

- `docker-compose.yml` — FOUND, dev profile + backup volume verified via `docker compose config`
- `docs/DEPLOYMENT.md` — FOUND, all grep assertions pass
- `docs/CONFIGURATION.md` — FOUND, all grep assertions pass
- `docs/DEVELOPMENT.md` — FOUND, profile flag present
- `.planning/phases/11-deployment-hardening/11-03-SUMMARY.md` — FOUND
- Commits `e429bd3`, `2d1ac64` — present on main
