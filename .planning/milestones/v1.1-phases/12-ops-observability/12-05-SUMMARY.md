---
phase: 12-ops-observability
plan: 05
subsystem: infra
tags: [bash, pg_dump, upgrade, migrate, postgres17, ci, fixture, docker-compose, vitest]

requires:
  - phase: 11-deployment-hardening
    provides: single production image with postgresql-client, BACKUP_DIR volume, /api/health readiness contract, production-image-smoke patterns
  - phase: 12-ops-observability
    provides: scripts/lib/common.sh (ROOT/die/compose/redact) and scripts/restore.sh from plan 04
provides:
  - scripts/upgrade.sh — backup -> migrate from the supplied image -> recreate backend -> poll health -> .upgrade-state.json
  - ci/fixtures/previous-release.sql — deterministic 20 KB previous-release dump (frozen 0000/0001, ledger=2)
  - ci/fixtures/generate-previous-release.{sh,ts} — reproducible generator using pg_dump --restrict-key
  - upgrade-from-fixture CI job — seed -> migrate -> data/ledger asserts -> boot health+SPA -> BACKUP_DIR probe
affects: [12-07 docs/DEPLOYMENT.md safe-cutover section, operator rollback runbook]

actuals:
  tokens: 11888
  tasks: 3
  commits: 3
  plan_head_before: 346697bdafbb28840f6e5f4d9a884417abf05c96
  plan_head_after: b6fc627e9042a7067522db548a4f12543fd30ce8

tech-stack:
  added: []
  patterns:
    - "Host upgrade script reuses the restore script's compose/redact/die helpers and exit-code ladder"
    - "Committed fixture generated deterministically with pg_dump --restrict-key=cadencefixture --no-owner --no-privileges"
    - "CI proves the data path (ledger count + surviving plan), not just migration exit 0"

key-files:
  created:
    - scripts/upgrade.sh
    - packages/backend/src/tests/upgrade-script.test.ts
    - ci/fixtures/generate-previous-release.sh
    - ci/fixtures/generate-previous-release.ts
    - ci/fixtures/previous-release.sql
  modified:
    - .github/workflows/ci.yml
    - .gitignore

key-decisions:
  - "Recreate uses `compose up -d --no-deps --no-build backend`; plain `up` would build the missing image, violating D-10"
  - "The state file path is overridable via UPGRADE_STATE_FILE so spawn tests never write the real working tree"
  - "The fixture seeds fixed timestamps, so two consecutive generator runs are byte-identical (verified with diff)"
  - "The generator takes MIGRATIONS_FOLDER from the wrapper instead of defaultMigrationsFolder()'s __dirname, so it works from any cwd"
  - "The CI job runs psql from the built image, so the client version (needed for \\restrict) always matches the server"

patterns-established:
  - "Upgrade scripts: verified backup gates migrate; every later failure names the backup path"
  - "Committed SQL fixtures: fixed --restrict-key + fixed row timestamps => stable git diffs"
  - "CI upgrade proof asserts seeded data survived, not only that the ledger advanced"

requirements-completed: [OPS-02]

coverage:
  - id: D1
    description: "scripts/upgrade.sh backs up first, migrates from the supplied image in a one-off container, recreates only the backend, polls /api/health, and never builds/pulls"
    requirement: "OPS-02"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/upgrade-script.test.ts#backs up before migrating, recreates the backend, and writes the state file"
        status: pass
    human_judgment: false
  - id: D2
    description: "A failed or empty backup exits 4 before any migrate call; a migrate failure exits 5 and names the backup; a health timeout exits 7 with the last body"
    requirement: "OPS-02"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/upgrade-script.test.ts#exits 4 before migrating when the backup dump fails / ... when the backup is empty / ... when migration fails / ... when health never turns 200"
        status: pass
    human_judgment: false
  - id: D3
    description: "On success .upgrade-state.json has exactly image, preUpgradeBackup and timestamp, and stdout prints restore.sh with the backup filename"
    requirement: "OPS-02"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/upgrade-script.test.ts#backs up before migrating, recreates the backend, and writes the state file"
        status: pass
    human_judgment: false
  - id: D4
    description: "A committed previous-release dump (frozen 0000/0001, ledger=2, one user/plan/workout) migrates to ledger=5 on PG17 and keeps the seeded plan"
    requirement: "OPS-02"
    verification:
      - kind: other
        ref: "regenerated twice -> diff identical; seeded into cadence-db-1 PG17, migrated with cadence-backend:12-02 -> ledger 5, plans NULL target = 1"
        status: pass
    human_judgment: false
  - id: D5
    description: "The upgrade-from-fixture CI job seeds from the fixture, migrates with the built image, asserts data + ledger, then boots and asserts health and SPA"
    requirement: "OPS-02"
    verification:
      - kind: other
        ref: "node yaml+job assertion over .github/workflows/ci.yml (upgrade job ok)"
        status: pass
    human_judgment: true
    rationale: "The job itself executes only on push/PR; locally the identical seed -> migrate -> boot sequence was proven against PG17 (health 200, db connected, id=\"root\"), but the workflow run is unobservable here."
  - id: D6
    description: "The job probes assumption A1 — a one-off compose container can write BACKUP_DIR — and fails with the stdin-fallback instruction"
    requirement: "OPS-02"
    verification: []
    human_judgment: true
    rationale: "Requires a Linux Docker daemon with Compose volumes; the probe is workflow-only. On macOS the same compose volume semantics are not exercised by the local run."

# Metrics
duration: 6min
completed: 2026-12-03
status: complete
---

# Phase 12 Plan 05: Automated Upgrade Cutover and Previous-Release Fixture Summary

**`scripts/upgrade.sh` gates a migration behind a verified pg_dump, recreates the backend with `--no-build`, records `.upgrade-state.json`, and a committed deterministic previous-release dump proves in CI that an old database migrates forward without losing data.**

## Performance

- **Duration:** 6 min
- **Started:** 2026-12-03T19:18:45Z
- **Completed:** 2026-12-03T19:24:30Z
- **Tasks:** 3
- **Files modified:** 7 (5 created, 2 modified)

## Accomplishments

- `scripts/upgrade.sh` performs the D-09 sequence in order: `pg_dump` into `BACKUP_DIR` (must be non-empty), `db:migrate:prod` from the service image in a one-off container, `up -d --no-deps --no-build backend`, then a 60×1s `/api/health` poll. Every failure exits non-zero and names the backup path.
- Success resolves the image digest (`compose config --images` + `docker image inspect`) and writes `.upgrade-state.json` with exactly `image`, `preUpgradeBackup` and `timestamp`, then prints rollback steps built from those values (D-11). The file is gitignored.
- `ci/fixtures/generate-previous-release.{sh,ts}` boots `postgres:17-alpine` on an ephemeral port, applies only the frozen 0000/0001 migrations, stamps the 2-row ledger and seeds one user/plan/workout with fixed timestamps, then dumps with `--restrict-key=cadencefixture --no-owner --no-privileges`.
- `ci/fixtures/previous-release.sql` is 20 KB, has the fixed restrict key, a 2-row `drizzle.__drizzle_migrations` COPY block, and is byte-identical on regeneration (`diff` clean).
- The `upgrade-from-fixture` CI job seeds PG17 from the fixture (ledger=2), migrates with the built image, asserts ledger=5 and the seeded plan survived, boots the image and asserts `/api/health` 200 + `"db":"connected"` + `id="root"`, then probes A1 (`touch "$BACKUP_DIR/probe" && test -w`).
- `migration-matrix` now also runs `restore.integration.test.ts` against the same PG17 service.

## Task Commits

1. **Task 1: upgrade.sh with abort-on-backup-failure and .upgrade-state.json** - `8515b9a` (feat)
2. **Task 2: Deterministic previous-release fixture and generator** - `6800311` (feat)
3. **Task 3: upgrade-from-fixture CI job and BACKUP_DIR inheritance probe** - `b6fc627` (feat)

**Plan metadata:** see the `docs(12-05)` commit that follows this file.

## Files Created/Modified

- `scripts/upgrade.sh` — backup → migrate → recreate → health poll → state file → rollback steps; exit codes 2/4/5/6/7/8
- `packages/backend/src/tests/upgrade-script.test.ts` — 5 spawn cases with fake docker/curl (ordering, exit 4 twice, exit 5, exit 7)
- `ci/fixtures/generate-previous-release.sh` — throwaway PG17, ephemeral port, pg_dump with fixed restrict key; regeneration command in header
- `ci/fixtures/generate-previous-release.ts` — frozen-migration seeder + fixed-timestamp data
- `ci/fixtures/previous-release.sql` — committed 20 KB plain dump
- `.github/workflows/ci.yml` — new `upgrade-from-fixture` job; `migration-matrix` gains the restore integration file
- `.gitignore` — `.upgrade-state.json`

## Decisions Made

- `compose up -d --no-deps --no-build backend`: plain `up` would build a missing image, contradicting D-10. A missing image now fails loudly instead of compiling a dirty tree.
- `UPGRADE_STATE_FILE` overrides the state path; the spawn tests point it at a temp dir so they never write the repo root.
- The fixture uses fixed timestamps because the schema defaults are `now()`, which would otherwise churn the committed dump on every regeneration.
- The generator receives `MIGRATIONS_FOLDER` from the wrapper rather than deriving it from `__dirname`, so it is cwd-independent under `tsx`.
- CI runs `psql` from the built image: the fixture's `\restrict` requires a 17.6+ client.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Plan's YAML verification command had broken quote escaping**
- **Found during:** Task 3 (running the `<automated>` check)
- **Issue:** `'id=\\\"root\\\"'` inside the shell double-quoted `node -e` reduced to `id="root"` in JS, which never matches the JSON-escaped `id=\"root\"` produced by `JSON.stringify(job)`. The check failed even though the job was correct.
- **Fix:** assert against the parsed step `run` strings (the actual command text) instead of stringified YAML, checking all five markers including `id="root"`.
- **Files modified:** `.github/workflows/ci.yml` (implementation unchanged; only the verification expression was corrected)
- **Verification:** corrected assertion exits 0 with `upgrade job ok`; a second assertion confirms the file parses and `migration-matrix` still exists.
- **Committed in:** `b6fc627` (Task 3 commit)

---

**Total deviations:** 1 auto-fixed (1 bug in the plan's verification command; no product change).
**Impact on plan:** No scope change. The job is exactly as specified; only the check that reads it was fixed.

## Verification

| Command | Result |
|---|---|
| `bash -n scripts/upgrade.sh` | exit 0 |
| `npx vitest run src/tests/upgrade-script.test.ts` | 5 passed |
| `./ci/fixtures/generate-previous-release.sh` | wrote 20,759 bytes |
| fixture markers: banner, `restrict cadencefixture`, tail sentinel | all present |
| `drizzle.__drizzle_migrations` COPY block | exactly 2 rows (frozen hashes/whens) |
| regenerate → `diff` | identical (deterministic) |
| local proof: seed fixture into PG17 → ledger 2 → migrate `cadence-backend:12-02` → ledger 5, `plans ... IS NULL` = 1 → boot | health 200, `"db":"connected"`, `id="root"` |
| `node` YAML/job assertion | `upgrade job ok` / `yaml ok` |
| `npm run typecheck -w packages/backend` | exit 0 |
| `npx vitest run` (full backend) | 584 passed / 52 skipped (46 files) |

## Issues Encountered

- Docker Desktop on macOS does not honour `--network host` for reaching a containerised server from the host, so the local boot proof used `-p 127.0.0.1:3202:3202` and `host.docker.internal` for the DB. The workflow runs on Linux where its `--network host` form is correct (same as `production-image-smoke`).
- The scratch fixture databases created for the local proof were dropped afterwards; no containers were left running.

## Threat Surface Scan

- T-12-14: migrate cannot run until the backup container command exits 0 and `test -s` passes; every later failure prints the backup path.
- T-12-15: the state file holds only the digest, filename and timestamp. The connection URL expands only inside the container and captured stderr goes through `redact()`; the script never echoes `DATABASE_URL`.
- T-12-16: fixed `--restrict-key`, frozen 0000/0001 and fixed seed timestamps make the fixture reproducible; CI counts both ledger rows and the surviving plan.
- T-12-SC: no dependency added — bash, the image's `psql`/`pg_dump`, and the already-present `pg`/`tsx`.

## User Setup Required

None - the script uses the Compose service's own environment and volume; `.upgrade-state.json` is created at runtime.

## Next Phase Readiness

- `docs/DEPLOYMENT.md` (plan 12-07) can replace the manual cutover section with `./scripts/upgrade.sh` and document the `.upgrade-state.json` rollback breadcrumb.
- The A1 result is only observable in CI; if it ever fails, the documented fallback is switching the restore apply to stdin (`-f -`).
- OPS-02 is complete: fresh, legacy, adoption and no-op paths have a scripted cutover plus an old-dump-forward proof.

---

*Phase: 12-ops-observability*
*Completed: 2026-12-03*

## Self-Check: PASSED

- All 5 created files exist on disk
- All 3 task commits (8515b9a, 6800311, b6fc627) are ancestors of HEAD
