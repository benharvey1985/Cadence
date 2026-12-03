---
phase: 12-ops-observability
verified: 2026-12-03T19:48:41Z
status: human_needed
score: 23/25 must-haves verified
covered_files: [".github/workflows/ci.yml", ".gitignore", ".planning/phases/12-ops-observability/12-01-PLAN.md", ".planning/phases/12-ops-observability/12-01-SUMMARY.md", ".planning/phases/12-ops-observability/12-02-PLAN.md", ".planning/phases/12-ops-observability/12-02-SUMMARY.md", ".planning/phases/12-ops-observability/12-03-PLAN.md", ".planning/phases/12-ops-observability/12-03-SUMMARY.md", ".planning/phases/12-ops-observability/12-04-PLAN.md", ".planning/phases/12-ops-observability/12-04-SUMMARY.md", ".planning/phases/12-ops-observability/12-05-PLAN.md", ".planning/phases/12-ops-observability/12-05-SUMMARY.md", ".planning/phases/12-ops-observability/12-06-PLAN.md", ".planning/phases/12-ops-observability/12-06-SUMMARY.md", ".planning/phases/12-ops-observability/12-07-PLAN.md", ".planning/phases/12-ops-observability/12-07-SUMMARY.md", "Dockerfile", "ci/fixtures/generate-previous-release.sh", "ci/fixtures/generate-previous-release.ts", "ci/fixtures/previous-release.sql", "docker-compose.yml", "docs/CONFIGURATION.md", "docs/DEPLOYMENT.md", "packages/backend/src/app.ts", "packages/backend/src/config/env.ts", "packages/backend/src/controllers/admin.controller.ts", "packages/backend/src/lib/logger.ts", "packages/backend/src/lib/maintenance.ts", "packages/backend/src/lib/metrics.ts", "packages/backend/src/lib/rotating-file-stream.ts", "packages/backend/src/routes/admin.routes.ts", "packages/backend/src/routes/health.routes.ts", "packages/backend/src/routes/metrics.routes.ts", "packages/backend/src/services/admin.service.ts", "packages/backend/src/services/restore.service.ts", "packages/backend/src/tests/logger.test.ts", "packages/backend/src/tests/maintenance.test.ts", "packages/backend/src/tests/metrics.routes.test.ts", "packages/backend/src/tests/metrics.test.ts", "packages/backend/src/tests/restore-prepare.test.ts", "packages/backend/src/tests/restore-script.test.ts", "packages/backend/src/tests/restore.integration.test.ts", "packages/backend/src/tests/restore.service.test.ts", "packages/backend/src/tests/rotating-file-stream.test.ts", "packages/backend/src/tests/upgrade-script.test.ts", "packages/web/src/pages/admin/Backups.tsx", "packages/web/src/pages/admin/restore-panel.test.ts", "packages/web/src/pages/admin/restore-panel.ts", "scripts/lib/common.sh", "scripts/restore.sh", "scripts/sql/restore-apply.sql", "scripts/sql/terminate-backends.sql", "scripts/upgrade.sh"]
covered_digest: "v4:sha256:4c84f0b73c722de42ff9ae2b70d63afdb4eb9e29392305b427b8eb40ac56c9a1"
behavior_unverified: 2
overrides_applied: 0
re_verification:
  previous_status: gaps_found
  previous_score: 22/25
  gaps_closed:
    - "CI runs the restore and migration integration suites against PG17, proving SC1 (app serves restored data) and the fresh/legacy/adoption/no-op matrix"
  gaps_remaining: []
  regressions: []
behavior_unverified_items:
  - truth: "After a successful restore the app serves data from the restored database (SC1: GET /api/plans returns a seeded plan)."
    test: "Run the migration-matrix CI job (or `RUN_DB_TESTS=1 DATABASE_URL=... cd packages/backend && npx vitest run src/tests/restore.integration.test.ts` on a PG17 host with psql/pg_dump 17.6+); or perform a live restore with ./scripts/restore.sh against a Compose stack and call GET /api/plans."
    expected: "The restore exits 0, the app boots against the restored DB, and GET /api/plans returns 200 with the seeded plan in data."
    why_human: "The suite skips on this host because psql/pg_dump are not on PATH, and the fixed CI job has not run yet. The wiring is now correct and the job fails on any skip, but no execution has occurred in this environment."
  - truth: "A restore that fails inside the transaction rolls back completely and leaves every pre-existing row and the drizzle ledger untouched."
    test: "The migration-matrix CI job runs `restore.integration.test.ts` test 2 (dump truncated mid-file) against PG17 and fails on any pending test."
    expected: "psql exits non-zero; the marker row and all pre-existing rows remain; the ledger is unchanged."
    why_human: "This is a cancellation/rollback invariant asserted only by the gated integration suite, which has not run here or in CI yet. The script's pre-apply validation is unit-tested; the in-transaction rollback is not."
human_verification:
  - test: "Live restore against a real Compose stack: prepare a backup in the admin UI, run ./scripts/restore.sh <filename>, type the filename, then GET /api/plans as a seeded user."
    expected: "Exit 0, pre-restore snapshot in BACKUP_DIR, backend restarted and healthy, restored plan served."
    why_human: "Needs a real PG17 plus the Compose volume; host psql/pg_dump are absent here."
  - test: "First CI run of the migration-matrix job after the env fix."
    expected: "postgresql-client-17 installs, `pending + todo = 0` (the job fails otherwise), and both migration and restore integration tests execute and pass."
    why_human: "GitHub Actions cannot run locally; the job's correctness is verified structurally, not executed."
  - test: "Browser check: click Prepare restore on a backup row, then Copy command."
    expected: "The panel command is byte-identical to the API response (now shell-quoted), the maintenance banner appears, Create Backup is disabled, and the copied text matches."
    why_human: "No DOM/component test environment in packages/web; only the view model is unit-tested."

---

# Phase 12: Ops & Observability Verification Report

**Phase Goal:** Self-hosters can recover from backups, upgrade between releases safely, and monitor the running system without external services.
**Verified:** 2026-12-03T19:48:41Z
**Status:** human_needed
**Re-verification:** Yes — after gap closure (`4b7a0ff`) and the code-review fix pass (`2ef55b0`…`de5a0f0`)

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | POST /api/admin/restore/prepare with a valid backup flips maintenance and returns `./scripts/restore.sh <filename>` | ✓ VERIFIED | `admin.controller.ts:18-38` validates, flips maintenance, and returns `RESTORE_SCRIPT + shellQuote(filename)`; `restore-prepare.test.ts` asserts exact quoted command, 200, `mode: maintenance`, no path/URL leak. CR-03 hostile-filename case passes. |
| 2 | Missing/traversal/empty/custom-format/gzip/truncated backups are rejected with 400/404 and do not flip maintenance | ✓ VERIFIED | `restore.service.ts` rejects absolute/nested names, charset violations (`/^[A-Za-z0-9._-]+$/`), resolved-prefix escape, ENOENT (404), directory, zero-byte, PGDMP, gzip, missing banner, missing tail sentinel; tests assert `setMaintenance` not called. |
| 3 | Maintenance allows GET/HEAD/OPTIONS + `/api/health` + `/api/metrics`; every other mutating route gets 503 MAINTENANCE | ✓ VERIFIED | `lib/maintenance.ts` guard; `/api/auth/login` + `/api/auth/refresh` added to the allowlist (WR-05) so credentials survive token expiry; `maintenance.test.ts` covers all branches, including the credential endpoints. |
| 4 | GET /api/health always carries `mode: normal\|maintenance`; restart clears it | ✓ VERIFIED | `health.routes.ts` always emits `mode`; module-level boolean resets on process restart by construction; tests pass. |
| 5 | GET /api/metrics is public and exposes process, DB pool/probe and HTTP aggregates in the `{data,error}` envelope | ✓ VERIFIED | `metrics.routes.ts` mounted at `/api/metrics`; `getMetrics()` returns since/uptime/mode/process/db/http; `ci/assert-metrics.mjs` wired into `production-image-smoke`. |
| 6 | No metric key/route class contains PII, raw UUIDs, SQL text; buckets have 11 keys and sum to class count | ✓ VERIFIED | `normalizePath` maps UUID/numeric→`:id`, long token→`:token`; 50-class cap→`other`; 11 fixed buckets; `metrics.test.ts` asserts normalization, sum and cap. |
| 7 | HTTP middleware records on finish, never changes the response, and excludes `/api/metrics` | ✓ VERIFIED | `app.ts` records on `res.on('finish')`, captures the class pre-routing, returns early for `/api/metrics`; tests prove recording and self-exclusion. |
| 8 | DB probe latency/failure comes from the existing health probe; metrics adds no SQL | ✓ VERIFIED | `health.routes.ts` calls `recordDbProbe` around `SELECT 1`; `metrics.ts` only reads in-process pool counters. |
| 9 | Production pino dual-writes JSON to stdout and LOG_DIR/cadence.log; development keeps pino-pretty and never mixes transport+stream | ✓ VERIFIED | `logger.ts` multistream for production, pretty transport for development; `logger.test.ts` proves both sinks. |
| 10 | File rotates at ~10 MB to cadence.log.1 with intact lines, at most one previous file, and survives a rotation failure | ✓ VERIFIED | `rotating-file-stream.ts` rotates whole chunks, swallows write/rename errors once (CR-01), reopens the descriptor, and keeps logging; `rotating-file-stream.test.ts` includes the mid-stream failure case. |
| 11 | LOG_DIR is a validated absolute path (default /var/log/cadence), owned by UID 1001, and the admin viewer reads it | ✓ VERIFIED | `env.ts` `startsWith('/')` + default; `admin.service.ts` uses `env.LOG_DIR`; Dockerfile creates/chowns `/var/log/cadence`; compose sets `LOG_DIR` + `cadence_logs`. |
| 12 | An unwritable/missing LOG_DIR degrades to stdout-only with a warning instead of crashing | ✓ VERIFIED | `createRotatingFileStream` returns undefined on failure; `buildLogger` warns once and falls back; `logger.test.ts` covers it. |
| 13 | scripts/restore.sh is the only apply path and uses `psql -X -v ON_ERROR_STOP=1 --single-transaction -c <lock_timeout> -c <drops> -f <backup>` | ✓ VERIFIED | `restore.sh` lines 190-200; `restore-apply.sql` drops public+drizzle and recreates public; spawn tests assert the exact argv. |
| 14 | A pre-restore snapshot is written into BACKUP_DIR and a failed/empty snapshot aborts before psql | ✓ VERIFIED | `restore.sh` step 3 exits 4 before the apply; tests cover dump failure and zero-byte snapshot, both asserting no apply. BACKUP_DIR is now proven persistent across `--rm` containers first (CR-02). |
| 15 | Confirmation is the exact filename on stdin with no bypass; mismatch exits 5 | ✓ VERIFIED | `restore.sh` step 5 has no override flag; test asserts exit 5 and no apply. |
| 16 | Pre-apply failures are distinguishable (2 usage, 3 validation, 4 snapshot, 5 confirm, 6 psql, 7 post-check) and the post-check validates against the dump | ✓ VERIFIED | Spawn cases assert every exit code, redacted stderr, and the apply/no-apply split; WR-06 reads the dump's own `public.users` count before apply and rejects a short restore while accepting a legitimately empty dump (three dedicated tests). |
| 17 | A restore that fails inside the transaction rolls back completely (SC4 deeper invariant) | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | `restore.integration.test.ts` test 2 asserts it; the suite has not run in this environment or CI yet. See behavior_unverified_items. |
| 18 | After a successful restore the app serves restored data (SC1) | ⚠️ PRESENT_BEHAVIOR_UNVERIFIED | Integration test 3 boots `../app` against the restored temp DB and asserts `GET /api/plans`; awaiting the first CI execution. See behavior_unverified_items. |
| 19 | scripts/upgrade.sh sequences backup → migrate from the new image → recreate backend → poll health, and never pulls/builds | ✓ VERIFIED | `upgrade.sh` steps 1-5; recreate uses `up -d --no-deps --no-build`; spawn tests assert ordering and no build/pull. |
| 20 | A failed/empty backup aborts before migrate; later failures exit non-zero and name the backup | ✓ VERIFIED | `upgrade.sh` exits 4 before migrate, 5/6/7 afterwards; spawn tests pass. BACKUP_DIR/PORT come from Compose semantics (`.env` + exported precedence) and persistence is proven first (CR-02). |
| 21 | Success writes `.upgrade-state.json` (image, preUpgradeBackup, timestamp) and prints restore.sh rollback steps | ✓ VERIFIED | `upgrade.sh` step 5 writes exactly those keys and prints the restore command; spawn test asserts keys and output. |
| 22 | A committed previous-release fixture seeds PG17, migrates forward with the built image, and the booted image serves health + SPA | ✓ VERIFIED | 20,759-byte fixture with fixed restrict key, banner, tail sentinel and 2-row ledger; `upgrade-from-fixture` job seeds → migrates → asserts ledger 5 + surviving plan → boots and asserts health/SPA. Job execution is the first-run human item. |
| 23 | Admin Backups gains a per-row Prepare restore action, a verbatim command panel with copy, and a maintenance/error banner | ✓ VERIFIED | `Backups.tsx` POSTs `/admin/restore/prepare` per row, renders `preparedView().command`, copies `.copyText`, disables Create Backup while prepared; 8 view-model tests prove byte-for-byte passthrough and 503 mapping. |
| 24 | Docs teach exactly the shipped restore/upgrade/monitoring/config surfaces (single restore path, no git pull, quoted command, metrics/rotation/LOG_DIR, backend stop) | ✓ VERIFIED | `docs/DEPLOYMENT.md` shows the quoted API command, the stop/apply/restart guarantee, `/api/metrics`, health `mode`, `cadence.log.1`, and keeps the fresh/managed/adoption/no-op classification; `CONFIGURATION.md` documents absolute `/var/log/cadence` + `cadence_logs`; `.upgrade-state.json` ignored. |
| 25 | CI's migration-matrix executes the restore and migration integration suites against PG17 and fails instead of skipping | ✓ VERIFIED | `.github/workflows/ci.yml` `migration-matrix` now uses a step-level `env:` block (`RUN_DB_TESTS: '1'`, `DATABASE_URL: …`) with `cd packages/backend` inside `run:`; parses to 1 step with those env vars. It installs `postgresql-client-17` and asserts `numPendingTests + numTodoTests === 0`; a local skipped run reports `numPendingTests: 3`, so the gate fires. |

**Score:** 23/25 truths verified (2 present, behavior-unverified)

### Code Review Fixes Checked (re-verification)

| ID | Fix | Status | Evidence |
|----|-----|--------|----------|
| CR-01 | Rotating stream survives rename/write failure (`autoDestroy:false`, warn once, reopen) | ✓ VERIFIED | `rotating-file-stream.ts:47-87`; test "survives a rotation failure mid-stream and keeps writing". |
| CR-02 | Scripts load `.env` with Compose precedence and abort if BACKUP_DIR is not a persistent volume | ✓ VERIFIED | `common.sh` `load_compose_env` + `require_persistent_backup_dir` (two-container probe); restore/upgrade call both; upgrade tests cover `.env` and exported-wins. |
| CR-03 | Prepared command shell-quotes and charset-restricts the filename | ✓ VERIFIED | `restore.service.ts` `shellQuote`, `FILENAME_PATTERN`; hostile-filename test passes. |
| WR-01 | CI installs PG17 client and fails on pending tests | ✓ VERIFIED | `ci.yml` install step + JSON-reporter skip assertion; locally verified reporter field `numPendingTests` captures `describe.skip`. |
| WR-02 | Every CI job bounded by `timeout-minutes` | ✓ VERIFIED | `migration-matrix: 20`, `production-image-smoke: 30`, others present. |
| WR-04 | Stop backend before apply, restart after (success and failure) | ✓ VERIFIED | `restore.sh` quiesce/restart + trap; spawn test asserts stop → apply → start ordering. |
| WR-05 | `/api/auth/login` + `/api/auth/refresh` exempt from maintenance | ✓ VERIFIED | `maintenance.ts` allowlist; dedicated test. |
| WR-06 | Expected users count read from the dump before apply | ✓ VERIFIED | `restore.sh` awk pre-read; empty-dump and lost-rows tests. |

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `packages/backend/src/lib/maintenance.ts` | maintenance flag + guard | ✓ VERIFIED | Guard with health/metrics/auth allowlist |
| `packages/backend/src/services/restore.service.ts` | backup validation + shell quoting | ✓ VERIFIED | 170+ lines; stat/head/tail, charset, quoting |
| `packages/backend/src/lib/metrics.ts` | process/pool/probe/http store | ✓ VERIFIED | Real counters, bounded reservoir, bucket math |
| `packages/backend/src/routes/metrics.routes.ts` | public JSON metrics route | ✓ VERIFIED | Mounted at `/api/metrics` |
| `packages/backend/src/lib/rotating-file-stream.ts` | dependency-free resilient rotation | ✓ VERIFIED | 0640, one `.1`, failure survival |
| `packages/backend/src/lib/logger.ts` | dual-write production logger | ✓ VERIFIED | multistream; stdout fallback |
| `scripts/lib/common.sh` | shared helpers + Compose env + volume probe | ✓ VERIFIED | `load_compose_env`, `require_persistent_backup_dir` |
| `scripts/restore.sh` | single apply path | ✓ VERIFIED | Snapshot, typed confirm, stop/apply/restart, post-checks |
| `scripts/upgrade.sh` | automated cutover | ✓ VERIFIED | Backup-gated migrate, no-build recreate, health poll, state file |
| `scripts/sql/*.sql` | exact SQL | ✓ VERIFIED | Both statements present and read by script/test |
| `ci/fixtures/previous-release.sql` | deterministic old-release dump | ✓ VERIFIED | 20,759 bytes, fixed key, 2 ledger rows |
| `ci/fixtures/generate-previous-release.{sh,ts}` | reproducible generator | ✓ VERIFIED | Postgres container + pg_dump |
| `packages/web/src/pages/admin/restore-panel.ts` | pure view model | ✓ VERIFIED | No script literal; command passthrough |
| `packages/web/src/pages/admin/Backups.tsx` | prepare action + panel + banners | ✓ VERIFIED | Wired to API and view model |
| `docs/DEPLOYMENT.md`, `docs/CONFIGURATION.md` | operator docs | ✓ VERIFIED | Match shipped commands and behavior |
| `.github/workflows/ci.yml` | upgrade job + integration run with no-skip gate | ✓ VERIFIED | Env applies to vitest; pending-test assertion |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `app.ts` | `lib/maintenance.ts` | `app.use(maintenanceGuard)` | ✓ WIRED | After logging, before body parsing |
| `app.ts` | `lib/metrics.ts` | finish middleware → `recordHttp` | ✓ WIRED | Class captured pre-routing |
| `health.routes.ts` | `lib/metrics.ts` | `recordDbProbe` around `SELECT 1` | ✓ WIRED | No extra SQL |
| `routes/index.ts` | `metrics.routes.ts` | `router.use('/metrics', ...)` | ✓ WIRED | Public |
| `admin.routes.ts` | `admin.controller.prepareRestore` | `POST /restore/prepare` | ✓ WIRED | Behind auth + adminAuth |
| `admin.controller.ts` | `restore.service.ts` | validate then `setMaintenance` | ✓ WIRED | Mutates only after validation |
| `admin.controller.ts` | `scripts/restore.sh` | quoted `RESTORE_SCRIPT` command | ✓ WIRED | Single source of command text |
| `logger.ts` | `rotating-file-stream.ts` | multistream | ✓ WIRED | Production branch |
| `admin.service.ts` | `config/env.ts` | `env.LOG_DIR` | ✓ WIRED | Writer/viewer share path |
| `restore.sh` / `upgrade.sh` | `lib/common.sh` | source | ✓ WIRED | Env + volume probe shared |
| `restore.sh` | `scripts/sql/*.sql` | host reads, argv passes | ✓ WIRED | Integration test reads same files |
| `ci.yml` | `ci/fixtures/previous-release.sql` | seed via image psql | ✓ WIRED | Ledger 2 asserted |
| `ci.yml` | `docker-compose.yml` | BACKUP_DIR writability probe | ✓ WIRED | A1 probe present |
| `ci.yml` | `restore.integration.test.ts` | migration-matrix run | ✓ WIRED | Step-level env; skip gate fails the job |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `/api/metrics` | requests, routeClasses, probe, pool | live counters + `pg` pool | Yes | ✓ FLOWING |
| `/api/health` | db, mode, uptime | real `SELECT 1` + flag | Yes | ✓ FLOWING |
| restore prepare response | command, filename, backup | stat/head/tail + constant | Yes | ✓ FLOWING |
| admin Backups panel | view.command/copyText | API `data.command` | Yes | ✓ FLOWING |
| log viewer | cadence.log lines | pino rotating stream | Yes | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Targeted phase suites (10 files) | `npx vitest run src/tests/{restore-script,upgrade-script,maintenance,rotating-file-stream,restore-prepare,restore.service,metrics,metrics.routes,logger,health}.test.ts` | 10 files, 76 tests passed | ✓ PASS |
| Full backend suite | `cd packages/backend && npx vitest run` | 41 files passed / 5 skipped; 594 tests passed / 52 skipped | ✓ PASS |
| Web view model | `cd packages/web && npx vitest run src/pages/admin/restore-panel.test.ts` | 8 tests passed | ✓ PASS |
| Typecheck backend/web | `npm run typecheck -w packages/backend`, `-w packages/web` | both exit 0 | ✓ PASS |
| Web production build | `npm run build -w packages/web` | exit 0 (built in 385 ms) | ✓ PASS |
| CI no-skip gate field | `npx vitest run restore.integration.test.ts --reporter=json` | `numPendingTests: 3`, `numTodoTests: 0` when skipped | ✓ PASS (gate would fail the job) |
| CI step env | YAML parse of `migration-matrix` | step env has `RUN_DB_TESTS`, `DATABASE_URL`; `run` cds then runs vitest | ✓ PASS |
| Restore integration (this host) | `RUN_DB_TESTS=1 DATABASE_URL=... npx vitest run src/tests/restore.integration.test.ts` | 3 skipped (no host psql/pg_dump) | ? SKIP |

### Probe Execution

N/A — no `probe-*.sh` scripts or probe-based acceptance criteria in this phase.

### Test Quality Audit

| Test File | Linked Req | Active | Skipped | Circular | Assertion Level | Verdict |
|-----------|-----------|--------|---------|----------|-----------------|---------|
| `restore-script.test.ts` | OPS-01 | 12 | 0 | No | Behavioral (exit codes, argv order, dump count) | PASS |
| `restore.service.test.ts` | OPS-01 | 15 | 0 | No | Value (error codes, quoting) | PASS |
| `restore-prepare.test.ts` | OPS-01 | 7 | 0 | No | Value (quoted command, no leak) | PASS |
| `maintenance.test.ts` | OPS-03 | 6 | 0 | No | Status/Value (incl. auth exemption) | PASS |
| `metrics.test.ts` / `metrics.routes.test.ts` | OPS-03 | active | 0 | No | Value (buckets, PII, shape) | PASS |
| `logger.test.ts` / `rotating-file-stream.test.ts` | OPS-03 | active | 0 | No | Behavioral (files, failure survival) | PASS |
| `upgrade-script.test.ts` | OPS-02 | 8 | 0 | No | Behavioral (ordering, .env, state file) | PASS |
| `restore-panel.test.ts` | OPS-01 | 8 | 0 | No | Value (verbatim sentinel) | PASS |
| `restore.integration.test.ts` | OPS-01 | 0 here | 3 | No | Behavioral | ⚠️ Awaiting CI run |

**Disabled tests on requirements:** 0 unowned. The integration gate is intentional and now cannot pass green while skipped.
**Circular patterns detected:** 0.
**Insufficient assertions:** 0.

### Decision Coverage

All trackable CONTEXT.md decisions are honored by shipped artifacts (15/15; 0 not honored).

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ---------- | ----------- | ------ | -------- |
| OPS-01 | 12-01, 12-04, 12-06, 12-07 | Admin can restore the DB from a selected backup | ✓ SATISFIED | Prepare/validation/UI/script verified; the app-serves-restored-data proof is wired into CI and awaits its first run |
| OPS-02 | 12-05, 12-07 | Documented + automated upgrade/migration path across fresh/legacy/adoption/no-op | ✓ SATISFIED | Script, fixture, upgrade job and docs verified; migration matrix now executes (first run is a human item) |
| OPS-03 | 12-01, 12-02, 12-03, 12-07 | Health/metrics endpoint + structured logs | ✓ SATISFIED | Metrics, health `mode`, dual-write logging, rotation, docs all verified and tested |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No TBD/FIXME/XXX, placeholder, empty-return or hardcoded-data stubs in phase files | ℹ️ Info | None |
| `docs/DEPLOYMENT.md` | ~298 | Says `POST/PUT/PATCH/DELETE` return 503 without noting the login/refresh exemption added by WR-05 | ℹ️ Info | Slight over-generalization; not a functional gap |

### Human Verification Required

1. **Live restore against a real Compose stack** — prepare a backup in the admin UI, run `./scripts/restore.sh <filename>`, type the filename, then call `GET /api/plans` as a seeded user.
   - Expected: exit 0, pre-restore snapshot in BACKUP_DIR, backend restarted and healthy, restored plan served.
   - Why human: needs a real PG17 + Compose volume; host `psql`/`pg_dump` are absent here.

2. **First CI run of the migration matrix** — push/PR and watch the `Migration and restore integration (no skips)` step.
   - Expected: `postgresql-client-17` installs, `pending + todo = 0`, and both migration and restore integration tests execute and pass (covers SC1 app-served data and the in-transaction rollback).
   - Why human: GitHub Actions cannot run locally.

3. **Browser clipboard interaction** — click Prepare restore on a backup row, then Copy command.
   - Expected: the panel command is byte-identical to the API response (shell-quoted), the maintenance banner appears, Create Backup is disabled, and the copied text matches.
   - Why human: no DOM/component test environment in `packages/web`.

### Gaps Summary

No gaps remain. The prior blocker is closed: the migration-matrix step now sets `RUN_DB_TESTS`/`DATABASE_URL` at the step level (so they survive `cd`), installs the PG17 client, and fails when the JSON reporter shows any pending test — a local skipped run reports `numPendingTests: 3`, proving the gate works. The code-review pass (CR-01…CR-03, WR-01…WR-06) is present and covered by tests; no regressions in the prior must-haves, full suite 594/52, typechecks and web build clean.

The only remaining items are genuinely manual/first-run: one live restore against a real volume, the first CI execution of the integration matrix, and the browser clipboard check.

---

_Verified: 2026-12-03T19:48:41Z_
_Verifier: the agent (gsd-verifier)_
