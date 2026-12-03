# Phase 12: Ops & Observability - Context

**Gathered:** 2026-12-03
**Status:** Ready for planning

<domain>
## Phase Boundary

Deliver the operator loop for a self-hosted instance: restore the database from a chosen backup without risking a half-restored state, automate the upgrade/migration path already documented in `docs/DEPLOYMENT.md`, and expose health/metrics plus logs an operator can actually read. Scope is OPS-01, OPS-02, OPS-03.

</domain>

<decisions>
## Implementation Decisions

### Restore execution path
- **D-01:** The API **prepares** a restore; it never drops the live schema. `POST /api/admin/restore/prepare` validates the selected backup and returns the filename plus the exact command to run (`./scripts/restore.sh <filename>`). — **Reversibility:** costly — the endpoint response shape and maintenance-mode contract become the admin UI and docs contract.
- **D-02:** Preparing a restore flips the app into **full maintenance mode**: mutating routes return `503 MAINTENANCE`, reads keep working, and `/api/health` continues to report DB status with the maintenance mode visible. A process restart clears it.
- **D-03:** Ship `scripts/restore.sh` as the only apply path. The API response, `docs/DEPLOYMENT.md`, and the admin UI all point at that one script; no raw `docker compose run … psql` string is duplicated in docs.
- **D-04:** The web admin backups list gains a **Prepare restore** action that renders the command with a copy button and a maintenance banner. Uses the existing `{data,error}` envelope.

### Restore safety net
- **D-05:** Every restore takes a **pre-restore snapshot** into `BACKUP_DIR` first and aborts if that snapshot fails or is empty. — **Reversibility:** one-way — once the live schema is replaced, the snapshot is the only undo path.
- **D-06:** Validation is cheap and local: the filename must resolve inside `BACKUP_DIR` (no traversal), size must be > 0, and the first bytes must match a pg_dump plain-SQL header (`-- PostgreSQL database dump`). No temporary-database dry run.
- **D-07:** Apply with `psql --single-transaction -v ON_ERROR_STOP=1` around `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` plus the dump, so any error rolls the whole restore back.
- **D-08:** Confirmation is a **typed exact filename**, with no `--yes` bypass. The script prints the backup's size/mtime and compares the current DB's newest workout timestamp against the backup before asking.

### Upgrade automation
- **D-09:** Ship `scripts/upgrade.sh` owning the risky sequence: pre-upgrade backup → `db:migrate:prod` in a one-off container from the new image → recreate `backend` → poll `/api/health` until 200. On failure it exits non-zero and prints the backup path.
- **D-10:** The script does **not** `git pull` or `docker compose build`; the operator supplies the new image. This keeps it usable for registry-pulled images and avoids building a dirty tree.
- **D-11:** Write `.upgrade-state.json` (gitignored) with image digest, pre-upgrade backup filename, and timestamp; print exact rollback steps generated from it.
- **D-12:** Add a CI job that seeds PostgreSQL 17 from a committed previous-release dump fixture, runs `db:migrate:prod` from the built image, boots the container, and asserts health + SPA. This exercises the image+migrate+health sequence, not just unit-level migration logic.

### Metrics and logs
- **D-13:** Ship **public JSON `GET /api/metrics`** with no new dependency, aggregate data only, consistent with the existing `{data,error}` envelope. No Prometheus exposition format. — **Reversibility:** costly — external uptime monitors and docs will depend on the JSON shape.
- **D-14:** Signals: process (uptime, RSS/heap, event-loop lag), DB pool (total/idle/waiting, probe failures, last probe latency), HTTP (total requests, 4xx/5xx counts, route-class duration buckets). No user IDs, emails, parameterized routes, or SQL text.
- **D-15:** pino **dual-writes** structured JSON to stdout and to `cadence.log`, rotating at ~10 MB with one previous file. The existing admin log viewer (`LOG_DIR/cadence.log`) keeps working unchanged in production.

### the agent's Discretion
- Maintenance-mode mechanism (in-memory flag, env var, or marker file) — planner picks the simplest that works for a single-process container and clears on restart.
- Exact metric bucket boundaries, route classification rule (how to strip IDs), and whether `/api/health` always carries a `mode` field or only during maintenance.
- `restore.sh` / `upgrade.sh` are bash; test approach (bats, node `child_process` assertions, or CI-only) is the planner's call.
- Whether the restore-ready command is returned as a plain string or a structured `{command, filename, backup}` object, as long as the UI can copy one line.
- Log rotation implementation (size check on stream vs a rotating transport) without adding a dependency if avoidable.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase and requirements
- `.planning/ROADMAP.md` § Phase 12 — goal, success criteria, and dependency on Phase 11
- `.planning/REQUIREMENTS.md` § HARD/OPS — OPS-01, OPS-02, OPS-03 definitions and traceability
- `.planning/phases/11-deployment-hardening/11-CONTEXT.md` — D-01..D-05: single image, `BACKUP_DIR`, `pg_dump` in the runtime stage, restore deferred here

### Operator docs (source of truth to extend)
- `docs/DEPLOYMENT.md` § Backup Management — admin API, backup location, cron example
- `docs/DEPLOYMENT.md` § Restoring a backup — current manual drop/recreate procedure
- `docs/DEPLOYMENT.md` § Updating / Safe cutover — the procedure `scripts/upgrade.sh` must automate
- `docs/DEPLOYMENT.md` § Monitoring — health endpoint, admin health, log viewer, Docker health
- `docs/CONFIGURATION.md` — env var table (`BACKUP_DIR`, `LOG_LEVEL`, `LOG_DIR`, `DATABASE_URL`)

### Runtime surfaces to change
- `packages/backend/src/services/admin.service.ts` — `createBackup`/`listBackups`, `pg_dump` spawn + temp-file publish, `getLogs`
- `packages/backend/src/routes/admin.routes.ts`, `packages/backend/src/controllers/admin.controller.ts`
- `packages/backend/src/config/env.ts` — `BACKUP_DIR` absolute-path validation, `LOG_DIR`
- `packages/backend/src/db/index.ts` — pool config and probe path
- `packages/backend/src/lib/logger.ts` — pino + pino-http
- `packages/backend/src/app.ts` — middleware order, `/api` mount, SPA static serving, error handler
- `packages/backend/src/db/migrate.ts`, `packages/backend/src/db/migration-files.ts`, `packages/backend/src/db/migration-state.ts`

### Deployment and CI
- `docker-compose.yml` — `db` + `backend`, `cadence_backups` volume, health gating
- `Dockerfile` — four-stage image, non-root UID 1001, `postgresql-client`
- `.github/workflows/ci.yml` — `migration-matrix` and `production-image-smoke` jobs to extend
- `packages/backend/src/tests/migration.integration.test.ts` — existing fresh/adoption/no-op coverage

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `AdminService.createBackup()` already spawns `pg_dump` without a shell, writes a temp file, and renames on success — the pre-restore snapshot should reuse that helper rather than a second implementation.
- `AdminService.listBackups()` returns `{filename, sizeBytes, createdAt}` — the restore picker and validation share it.
- `AdminService.getLogs()` already tails `LOG_DIR/cadence.log`; dual-writing fixes production without touching that code.
- `/api/health` already returns a 200/503 readiness envelope and is used by Docker `HEALTHCHECK` — maintenance mode should extend, not replace it.

### Established Patterns
- API responses use a `{data, error}` envelope and `AppError(code, message)` for failures; the new endpoints must match.
- Errors from `pg_dump` are surfaced with the connection URL redacted (`describeDumpFailure`); restore/upgrade errors need the same treatment.
- Config is Zod-validated at startup (`env.ts`), fail-closed; new env knobs belong there.
- Tests mock `AdminService` at the route layer and unit-test service branches (`admin-backup.test.ts`).

### Integration Points
- Admin routes mount under `/api/admin`; maintenance gating belongs in middleware before routers, not inside each handler.
- HTTP metrics middleware must sit alongside `httpLogger` in `app.ts` and must not change the response.
- CI upgrade job reuses the existing `production-image-smoke` patterns (PG17 service, `--network host`, boot + curl asserts).

</code_context>

<specifics>
## Specific Ideas

- The restore command shown to the operator must be copy-paste exact, generated from the validated filename — "the command can't drift from the docs".
- Confirmation compares real data (`newest workout timestamp`) rather than only asking "are you sure".
- Upgrade failure must leave an obvious breadcrumb: the pre-upgrade backup path plus `.upgrade-state.json`.

</specifics>

<deferred>
## Deferred Ideas

- **Backup retention/pruning policy** — Phase 11's D-04 mentioned retention, but ROADMAP Phase 12 success criteria do not require it. Not discussed; treat as a future phase unless planning needs a cap to avoid unbounded disk use.
- **Automatic rollback after a failed upgrade** — deliberately rejected; the script stops and leaves rollback to the operator.
- **Prometheus/Grafana exposition** — rejected in favour of dependency-free JSON; revisit if monitoring demand appears.
- **Restore dry-run into a temporary database** — rejected for restore-time cost; cheap structural checks only.
- **Per-route latency in the public endpoint** — only route-class aggregates are public.

</deferred>
