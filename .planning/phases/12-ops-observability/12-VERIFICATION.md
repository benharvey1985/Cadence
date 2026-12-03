---
phase: 12-ops-observability
verified: 2026-12-03T23:40:15Z
status: passed
score: 25/25 must-haves verified
covered_files: [".github/workflows/ci.yml", ".gitignore", ".planning/phases/12-ops-observability/12-01-PLAN.md", ".planning/phases/12-ops-observability/12-01-SUMMARY.md", ".planning/phases/12-ops-observability/12-02-PLAN.md", ".planning/phases/12-ops-observability/12-02-SUMMARY.md", ".planning/phases/12-ops-observability/12-03-PLAN.md", ".planning/phases/12-ops-observability/12-03-SUMMARY.md", ".planning/phases/12-ops-observability/12-04-PLAN.md", ".planning/phases/12-ops-observability/12-04-SUMMARY.md", ".planning/phases/12-ops-observability/12-05-PLAN.md", ".planning/phases/12-ops-observability/12-05-SUMMARY.md", ".planning/phases/12-ops-observability/12-06-PLAN.md", ".planning/phases/12-ops-observability/12-06-SUMMARY.md", ".planning/phases/12-ops-observability/12-07-PLAN.md", ".planning/phases/12-ops-observability/12-07-SUMMARY.md", "Dockerfile", "ci/assert-metrics.mjs", "ci/fixtures/generate-previous-release.sh", "ci/fixtures/generate-previous-release.ts", "ci/fixtures/previous-release.sql", "docker-compose.yml", "docs/CONFIGURATION.md", "docs/DEPLOYMENT.md", "packages/backend/src/app.ts", "packages/backend/src/config/env.ts", "packages/backend/src/controllers/admin.controller.ts", "packages/backend/src/lib/logger.ts", "packages/backend/src/lib/maintenance.ts", "packages/backend/src/lib/metrics.ts", "packages/backend/src/lib/rotating-file-stream.ts", "packages/backend/src/routes/admin.routes.ts", "packages/backend/src/routes/health.routes.ts", "packages/backend/src/routes/index.ts", "packages/backend/src/routes/metrics.routes.ts", "packages/backend/src/services/admin.service.ts", "packages/backend/src/services/restore.service.ts", "packages/backend/src/tests/health.test.ts", "packages/backend/src/tests/logger.test.ts", "packages/backend/src/tests/maintenance.test.ts", "packages/backend/src/tests/metrics.routes.test.ts", "packages/backend/src/tests/metrics.test.ts", "packages/backend/src/tests/restore-prepare.test.ts", "packages/backend/src/tests/restore-script.test.ts", "packages/backend/src/tests/restore.integration.test.ts", "packages/backend/src/tests/restore.service.test.ts", "packages/backend/src/tests/rotating-file-stream.test.ts", "packages/backend/src/tests/upgrade-script.test.ts", "packages/web/src/pages/admin/Backups.tsx", "packages/web/src/pages/admin/restore-panel.test.ts", "packages/web/src/pages/admin/restore-panel.ts", "scripts/lib/common.sh", "scripts/restore.sh", "scripts/sql/restore-apply.sql", "scripts/sql/terminate-backends.sql", "scripts/upgrade.sh"]
covered_digest: "v4:sha256:e5661068a81204934c6249bcc078c68c8133b04e9e5831d1b7b5bfba369f3f04"
behavior_unverified: 0
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 23/25
  gaps_closed:
    - "After a successful restore the app serves data from the restored database (SC1) — human-approved live Compose restore"
    - "A restore that fails inside the transaction rolls back completely — human-approved first CI execution of restore.integration"
  gaps_remaining: []
  regressions: []
human_verification:
  - test: "Live restore against a real Compose volume"
    expected: "Restore exits 0; marker row removed; plans and ledger preserved; pre-restore snapshot in BACKUP_DIR; health normal; GET /api/plans and GET /api/admin/users serve restored data."
    why_human: "Needs a real PG17 + Compose volume; host psql/pg_dump are absent."
    result: "passed (2026-12-03) — marker gone; plans 11 / ledger 5 preserved; cadence-backup-prerestore-20261203T232712Z.sql (187,474 B) present; mode normal; 23 restored users served."
  - test: "First CI run of the migration matrix"
    expected: "postgresql-client-17 installs, pending + todo = 0, migration and restore integration tests execute and pass."
    why_human: "GitHub Actions cannot run locally."
    result: "passed (2026-12-03, run 47228759668) — migration matrix, production-image-smoke and upgrade-from-fixture green; only the phase-status verification gate red, as expected before this report."
  - test: "Browser clipboard check"
    expected: "Copied command equals the shell-quoted API response; maintenance banner shown; Create Backup disabled."
    why_human: "No DOM/component test environment in packages/web."
    result: "passed (2026-12-03) — approved by the user after the browser check."

---

# Phase 12: Ops & Observability Verification Report

**Phase Goal:** Self-hosters can recover from backups, upgrade between releases safely, and monitor the running system without external services.
**Verified:** 2026-12-03T23:40:15Z
**Status:** passed
**Re-verification:** Yes — after gap closure, code-review fixes, and completed human UAT

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | POST /api/admin/restore/prepare with a valid backup flips maintenance and returns `./scripts/restore.sh <filename>` | ✓ VERIFIED | `admin.controller.ts` validates, flips maintenance, returns `RESTORE_SCRIPT + shellQuote(filename)`; `restore-prepare.test.ts` asserts quoted command, 200, `mode: maintenance`, no leak; live UAT observed the same response. |
| 2 | Missing/traversal/empty/custom-format/gzip/truncated backups are rejected with 400/404 and do not flip maintenance | ✓ VERIFIED | `restore.service.ts` rejects absolute/nested names, charset violations, prefix escape, ENOENT (404), directory, zero-byte, PGDMP, gzip, missing banner/tail; tests assert `setMaintenance` not called. |
| 3 | Maintenance allows GET/HEAD/OPTIONS + health/metrics/login/refresh; every other mutating route gets 503 | ✓ VERIFIED | `maintenance.ts` guard with allowlist including the WR-05 credential endpoints; tests cover every branch; live UAT observed a POST → 503 MAINTENANCE. |
| 4 | GET /api/health always carries `mode: normal\|maintenance`; restart clears it | ✓ VERIFIED | `health.routes.ts` always emits `mode`; in-memory flag resets on restart; live UAT ended at `mode: normal`. |
| 5 | GET /api/metrics is public and exposes process, DB pool/probe and HTTP aggregates | ✓ VERIFIED | `metrics.routes.ts` mounted at `/api/metrics`; `ci/assert-metrics.mjs` asserts the booted container body in CI (green run 47228759668). |
| 6 | No PII/UUID/SQL text; buckets have 11 keys and sum to class count | ✓ VERIFIED | `normalizePath` + fixed `BUCKET_KEYS`; `metrics.test.ts` asserts normalization, sum and class cap. |
| 7 | HTTP middleware records on finish, never changes the response, excludes `/api/metrics` | ✓ VERIFIED | `app.ts` finish-only middleware, pre-routing class capture, early return for metrics; tests pass. |
| 8 | DB probe signal comes from the health probe; metrics adds no SQL | ✓ VERIFIED | `recordDbProbe` around `SELECT 1`; `getMetrics` reads only in-process counters. |
| 9 | Production pino dual-writes JSON to stdout and LOG_DIR/cadence.log; development keeps pretty | ✓ VERIFIED | `logger.ts` multistream (production) vs pretty transport (development); tests prove both sinks. |
| 10 | Rotation at ~10 MB to cadence.log.1, intact lines, one previous file, survives failure | ✓ VERIFIED | `rotating-file-stream.ts` rotates whole chunks, swallows errors once (CR-01), reopens; failure test passes. |
| 11 | LOG_DIR validated absolute (default /var/log/cadence), image-owned, viewer reads it | ✓ VERIFIED | `env.ts` + `admin.service.ts` + Dockerfile chown + `cadence_logs` mount. |
| 12 | Unwritable/missing LOG_DIR degrades to stdout with a warning | ✓ VERIFIED | Factory returns undefined; logger warns once and falls back; test covers it. |
| 13 | scripts/restore.sh is the only apply path with the corrected psql invocation | ✓ VERIFIED | `restore.sh` single transaction, lock timeout, both schema drops, `-f`; spawn tests assert argv. |
| 14 | Mandatory non-empty pre-restore snapshot aborts before psql; BACKUP_DIR proven persistent | ✓ VERIFIED | Snapshot gate exits 4 before apply (tests); CR-02 two-container persistence probe runs first; live UAT found the snapshot in the volume. |
| 15 | Typed exact filename, no bypass, mismatch exits 5 | ✓ VERIFIED | Script step 5; test asserts exit 5 and no apply; live UAT typed the exact name. |
| 16 | Distinct pre-apply exit codes and post-check against the dump | ✓ VERIFIED | Twelve spawn cases; WR-06 pre-reads the dump's users count and accepts a legitimately empty dump. |
| 17 | A failed in-transaction restore rolls back completely | ✓ VERIFIED | `restore.integration.test.ts` test 2 executed green in CI run 47228759668 (no-skip gate), per approved human UAT. |
| 18 | After a successful restore the app serves restored data (SC1) | ✓ VERIFIED | Live Compose UAT: marker removed, plans 11 / ledger 5 preserved, `GET /api/plans` 200 and `GET /api/admin/users` served 23 restored rows; integration test 3 also ran green in CI. |
| 19 | scripts/upgrade.sh sequences backup → migrate → recreate → health poll, never pulls/builds | ✓ VERIFIED | Script steps 1-5 with `up -d --no-deps --no-build`; spawn tests assert ordering. |
| 20 | Failed/empty backup aborts before migrate; later failures name the backup | ✓ VERIFIED | Exit codes 4/5/6/7; tests pass; Compose `.env` semantics + persistence probe (CR-02). |
| 21 | Success writes `.upgrade-state.json` and prints rollback steps | ✓ VERIFIED | Exactly three keys + `restore.sh` rollback output; spawn test asserts both. |
| 22 | Committed previous-release fixture migrates forward and the booted image serves health + SPA | ✓ VERIFIED | Fixture markers verified locally; `upgrade-from-fixture` job green in CI run 47228759668 (seed → ledger 5 → surviving plan → boot/health/SPA → BACKUP_DIR probe). |
| 23 | Admin Backups has per-row Prepare restore, verbatim command, copy, and banners | ✓ VERIFIED | `Backups.tsx` + `restore-panel.ts`; 8 view-model tests; browser copy approved in UAT. |
| 24 | Docs teach the shipped restore/upgrade/monitoring/config surfaces | ✓ VERIFIED | `DEPLOYMENT.md`/`CONFIGURATION.md` match the quoted command, stop/apply/restart, metrics, rotation and LOG_DIR. |
| 25 | CI's migration-matrix executes restore + migration integration tests against PG17 and fails on skips | ✓ VERIFIED | Step-level `env:` (`RUN_DB_TESTS`, `DATABASE_URL`) with `cd` inside `run:`; PG17 client install; JSON-reporter no-skip assertion. Green in run 47228759668. |

**Score:** 25/25 truths verified

### CI Fixes Re-checked (current HEAD)

| Item | Status | Evidence |
|------|--------|----------|
| Step-level env on migration-matrix vitest step | ✓ VERIFIED | YAML parse: integration step `env` = `{RUN_DB_TESTS: '1', DATABASE_URL: …}`; `run` cds then runs vitest |
| No-skip gate | ✓ VERIFIED | Asserts `numPendingTests + numTodoTests === 0`; local skipped run reports `numPendingTests: 3` |
| Verification-gate heredoc quoting | ✓ VERIFIED | `node <<'NODE'` (quoted delimiter) — no host-shell expansion of the script body |
| Compose contract `service_healthy` quoting | ✓ VERIFIED | Double quotes inside the single-quoted `node -e '…'` payload: `=== "service_healthy"` |
| Job timeouts | ✓ VERIFIED | 15 / 10 / 20 / 30 / 25 minutes |

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `packages/backend/src/lib/maintenance.ts` | maintenance flag + guard | ✓ VERIFIED | health/metrics/auth allowlist |
| `packages/backend/src/services/restore.service.ts` | backup validation + quoting | ✓ VERIFIED | stat/head/tail, charset, `shellQuote` |
| `packages/backend/src/lib/metrics.ts` | process/pool/probe/http store | ✓ VERIFIED | bounded reservoir, bucket math |
| `packages/backend/src/routes/metrics.routes.ts` | public JSON metrics | ✓ VERIFIED | mounted at `/api/metrics` |
| `packages/backend/src/lib/rotating-file-stream.ts` | resilient rotation | ✓ VERIFIED | one `.1`, 0640, failure survival |
| `packages/backend/src/lib/logger.ts` | dual-write logger | ✓ VERIFIED | multistream + stdout fallback |
| `scripts/lib/common.sh` | helpers + Compose env + volume probe | ✓ VERIFIED | `load_compose_env`, `require_persistent_backup_dir` |
| `scripts/restore.sh` | single apply path | ✓ VERIFIED | snapshot, confirm, stop/apply/restart, post-checks |
| `scripts/upgrade.sh` | automated cutover | ✓ VERIFIED | backup-gated migrate, no-build recreate, state file |
| `scripts/sql/*.sql` | exact SQL | ✓ VERIFIED | drops public+drizzle, terminate backends |
| `ci/fixtures/previous-release.sql` | deterministic dump | ✓ VERIFIED | 20,759 B, fixed restrict key, 2 ledger rows |
| `ci/fixtures/generate-previous-release.{sh,ts}` | regenerator | ✓ VERIFIED | container + pg_dump |
| `packages/web/src/pages/admin/restore-panel.ts` | pure view model | ✓ VERIFIED | no script literal |
| `packages/web/src/pages/admin/Backups.tsx` | prepare UI | ✓ VERIFIED | per-row POST, copy, banners |
| `docs/DEPLOYMENT.md`, `docs/CONFIGURATION.md` | operator docs | ✓ VERIFIED | match shipped surfaces |
| `.github/workflows/ci.yml` | upgrade job + integration run | ✓ VERIFIED | env applies to vitest; skip gate; heredoc/quoting fixed |

### Key Link Verification

| From | To | Via | Status |
| ---- | -- | --- | ------ |
| `app.ts` | `lib/maintenance.ts` | `app.use(maintenanceGuard)` | ✓ WIRED |
| `app.ts` | `lib/metrics.ts` | finish middleware → `recordHttp` | ✓ WIRED |
| `health.routes.ts` | `lib/metrics.ts` | `recordDbProbe` around `SELECT 1` | ✓ WIRED |
| `routes/index.ts` | `metrics.routes.ts` | `router.use('/metrics', …)` | ✓ WIRED |
| `admin.routes.ts` | `admin.controller.prepareRestore` | `POST /restore/prepare` | ✓ WIRED |
| `admin.controller.ts` | `restore.service.ts` | validate then `setMaintenance` | ✓ WIRED |
| `admin.controller.ts` | `scripts/restore.sh` | quoted command string | ✓ WIRED |
| `logger.ts` | `rotating-file-stream.ts` | multistream | ✓ WIRED |
| `admin.service.ts` | `config/env.ts` | `env.LOG_DIR` | ✓ WIRED |
| `restore.sh` / `upgrade.sh` | `lib/common.sh` | source | ✓ WIRED |
| `restore.sh` | `scripts/sql/*.sql` | host read, argv | ✓ WIRED |
| `ci.yml` | `ci/fixtures/previous-release.sql` | seed via image psql | ✓ WIRED |
| `ci.yml` | `docker-compose.yml` | BACKUP_DIR probe | ✓ WIRED |
| `ci.yml` | `restore.integration.test.ts` | migration-matrix run | ✓ WIRED |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `/api/metrics` | counters, probe, pool | live process/pg | Yes | ✓ FLOWING |
| `/api/health` | db, mode | `SELECT 1` + flag | Yes | ✓ FLOWING |
| prepare response | command/filename/backup | validation metadata | Yes | ✓ FLOWING |
| Backups panel | command/copyText | API response | Yes | ✓ FLOWING |
| log viewer | cadence.log | pino rotating stream | Yes | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Root typecheck (backend) | `npm run typecheck` | exit 0 | ✓ PASS |
| Web typecheck | `npm run typecheck -w packages/web` | exit 0 | ✓ PASS |
| Full backend suite | `cd packages/backend && npx vitest run` | 594 passed / 52 skipped (41 files passed, 5 skipped) | ✓ PASS |
| Web production build | `npm run build -w packages/web` | ✓ built (exit 0) | ✓ PASS |
| CI no-skip gate field | skipped restore run with `--reporter=json` | `numPendingTests: 3`, `numTodoTests: 0` | ✓ PASS (gate fails on skips) |
| CI migration matrix (human-approved) | run 47228759668 | migration matrix, production-image-smoke, upgrade-from-fixture green | ✓ PASS |
| Live restore (human-approved) | Compose + `./scripts/restore.sh` | marker removed; plans 11 / ledger 5; snapshot present; health normal; restored data served | ✓ PASS |

### Probe Execution

N/A — no `probe-*.sh` scripts or probe-based acceptance criteria in this phase.

### Test Quality Audit

| Test File | Linked Req | Active | Skipped | Circular | Assertion Level | Verdict |
|-----------|-----------|--------|---------|----------|-----------------|---------|
| `restore-script.test.ts` | OPS-01 | 12 | 0 | No | Behavioral (exit codes, argv order) | PASS |
| `restore.service.test.ts` | OPS-01 | 15 | 0 | No | Value (errors, quoting) | PASS |
| `restore-prepare.test.ts` | OPS-01 | 7 | 0 | No | Value (quoted command, no leak) | PASS |
| `maintenance.test.ts` | OPS-03 | 6 | 0 | No | Status/Value | PASS |
| `metrics.test.ts` / `metrics.routes.test.ts` | OPS-03 | active | 0 | No | Value (buckets, PII, shape) | PASS |
| `logger.test.ts` / `rotating-file-stream.test.ts` | OPS-03 | active | 0 | No | Behavioral (files, failure survival) | PASS |
| `upgrade-script.test.ts` | OPS-02 | 8 | 0 | No | Behavioral (ordering, `.env`, state) | PASS |
| `restore-panel.test.ts` | OPS-01 | 8 | 0 | No | Value (verbatim sentinel) | PASS |
| `restore.integration.test.ts` | OPS-01 | 3 (CI) | 0 in CI | No | Behavioral | PASS |

**Disabled tests on requirements:** 0.
**Circular patterns detected:** 0.
**Insufficient assertions:** 0.

### Decision Coverage

All trackable CONTEXT.md decisions are honored by shipped artifacts (15/15; 0 not honored).

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ---------- | ----------- | ------ | -------- |
| OPS-01 | 12-01, 12-04, 12-06, 12-07 | Admin can restore the DB from a selected backup | ✓ SATISFIED | Script, API, UI, docs, unit tests; live restore and CI integration approved |
| OPS-02 | 12-05, 12-07 | Documented + automated upgrade/migration path | ✓ SATISFIED | Script, fixture, upgrade job, docs; CI job green |
| OPS-03 | 12-01, 12-02, 12-03, 12-07 | Health/metrics endpoint + structured logs | ✓ SATISFIED | Metrics, health `mode`, dual-write, rotation, docs; tests and CI smoke green |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | No TBD/FIXME/XXX, placeholder, empty-return or hardcoded-data stubs in phase files | ℹ️ Info | None |

### Human Verification

All three previously deferred items were completed and approved (see `12-HUMAN-UAT.md`):

1. **Live restore against a real Compose volume — passed (2026-12-03).** Marker row removed; plans 11 / ledger 5 preserved; pre-restore snapshot `cadence-backup-prerestore-20261203T232712Z.sql` (187,474 B) in the volume; health returned to `mode: normal`; `GET /api/plans` and `GET /api/admin/users` served restored data.
2. **First CI run of the migration matrix — passed (2026-12-03, run 47228759668).** Migration matrix, production-image-smoke and upgrade-from-fixture green; only the phase-status verification gate failed, which this report resolves.
3. **Browser clipboard check — passed (2026-12-03).** Copied command equals the shell-quoted API response; maintenance banner shown; Create Backup disabled.

### Gaps Summary

No gaps. The CI env blocker is closed and verified at HEAD, the code-review fixes hold without regression, local gates are green (typecheck 0, backend 594/52, web build 0), and the three human items are approved with recorded evidence.

---

_Verified: 2026-12-03T23:40:15Z_
_Verifier: the agent (gsd-verifier)_
