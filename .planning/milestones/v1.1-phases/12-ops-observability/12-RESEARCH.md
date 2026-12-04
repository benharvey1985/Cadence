# Phase 12: Ops & Observability — Research

**Researched:** 2026-12-03
**Domain:** PostgreSQL 17 in-place restore, Docker Compose operator scripts, Express 5 middleware, dependency-free metrics, pino dual-write, CI upgrade validation
**Confidence:** HIGH on Postgres/driver/pino mechanics (source-verified); MEDIUM on host script ergonomics and CI wiring (design, not yet executed); LOW on anything requiring a live Docker daemon (none available in this environment)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01:** The API **prepares** a restore; it never drops the live schema. `POST /api/admin/restore/prepare` validates the selected backup and returns the filename plus the exact command to run (`./scripts/restore.sh <filename>`). — **Reversibility:** costly — the endpoint response shape and maintenance-mode contract become the admin UI and docs contract.
- **D-02:** Preparing a restore flips the app into **full maintenance mode**: mutating routes return `503 MAINTENANCE`, reads keep working, and `/api/health` continues to report DB status with the maintenance mode visible. A process restart clears it.
- **D-03:** Ship `scripts/restore.sh` as the only apply path. The API response, `docs/DEPLOYMENT.md`, and the admin UI all point at that one script; no raw `docker compose run … psql` string is duplicated in docs.
- **D-04:** The web admin backups list gains a **Prepare restore** action that renders the command with a copy button and a maintenance banner. Uses the existing `{data,error}` envelope.
- **D-05:** Every restore takes a **pre-restore snapshot** into `BACKUP_DIR` first and aborts if that snapshot fails or is empty. — **Reversibility:** one-way — once the live schema is replaced, the snapshot is the only undo path.
- **D-06:** Validation is cheap and local: the filename must resolve inside `BACKUP_DIR` (no traversal), size must be > 0, and the first bytes must match a pg_dump plain-SQL header (`-- PostgreSQL database dump`). No temporary-database dry run.
- **D-07:** Apply with `psql --single-transaction -v ON_ERROR_STOP=1` around `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` plus the dump, so any error rolls the whole restore back.
- **D-08:** Confirmation is a **typed exact filename**, with no `--yes` bypass. The script prints the backup's size/mtime and compares the current DB's newest workout timestamp against the backup before asking.
- **D-09:** Ship `scripts/upgrade.sh` owning the risky sequence: pre-upgrade backup → `db:migrate:prod` in a one-off container from the new image → recreate `backend` → poll `/api/health` until 200. On failure it exits non-zero and prints the backup path.
- **D-10:** The script does **not** `git pull` or `docker compose build`; the operator supplies the new image. This keeps it usable for registry-pulled images and avoids building a dirty tree.
- **D-11:** Write `.upgrade-state.json` (gitignored) with image digest, pre-upgrade backup filename, and timestamp; print exact rollback steps generated from it.
- **D-12:** Add a CI job that seeds PostgreSQL 17 from a committed previous-release dump fixture, runs `db:migrate:prod` from the built image, boots the container, and asserts health + SPA. This exercises the image+migrate+health sequence, not just unit-level migration logic.
- **D-13:** Ship **public JSON `GET /api/metrics`** with no new dependency, aggregate data only, consistent with the existing `{data,error}` envelope. No Prometheus exposition format. — **Reversibility:** costly — external uptime monitors and docs will depend on the JSON shape.
- **D-14:** Signals: process (uptime, RSS/heap, event-loop lag), DB pool (total/idle/waiting, probe failures, last probe latency), HTTP (total requests, 4xx/5xx counts, route-class duration buckets). No user IDs, emails, parameterized routes, or SQL text.
- **D-15:** pino **dual-writes** structured JSON to stdout and to `cadence.log`, rotating at ~10 MB with one previous file. The existing admin log viewer (`LOG_DIR/cadence.log`) keeps working unchanged in production.

### the agent's Discretion

- Maintenance-mode mechanism (in-memory flag, env var, or marker file) — planner picks the simplest that works for a single-process container and clears on restart.
- Exact metric bucket boundaries, route classification rule (how to strip IDs), and whether `/api/health` always carries a `mode` field or only during maintenance.
- `restore.sh` / `upgrade.sh` are bash; test approach (bats, node `child_process` assertions, or CI-only) is the planner's call.
- Whether the restore-ready command is returned as a plain string or a structured `{command, filename, backup}` object, as long as the UI can copy one line.
- Log rotation implementation (size check on stream vs a rotating transport) without adding a dependency if avoidable.

### Deferred Ideas (OUT OF SCOPE)

- **Backup retention/pruning policy** — Phase 11's D-04 mentioned retention, but ROADMAP Phase 12 success criteria do not require it. Not discussed; treat as a future phase unless planning needs a cap to avoid unbounded disk use.
- **Automatic rollback after a failed upgrade** — deliberately rejected; the script stops and leaves rollback to the operator.
- **Prometheus/Grafana exposition** — rejected in favour of dependency-free JSON; revisit if monitoring demand appears.
- **Restore dry-run into a temporary database** — rejected for restore-time cost; cheap structural checks only.
- **Per-route latency in the public endpoint** — only route-class aggregates are public.
</user_constraints>

## Summary

The phase is mostly *design and cutover discipline*, not new libraries. Three findings change how the plan must be written:

1. **D-07's restore snippet is incomplete in three ways that make it fail on a real database.** (a) `psql --single-transaction` is documented as usable **only** with `-c`/`-f`; piping the dump on stdin without `-f` makes the flag inert (`[CITED: postgresql.org/docs/17/app-psql.html]`). (b) `DROP SCHEMA public CASCADE` does **not** touch the `drizzle` schema, and `pg_dump` plain output emits an unconditional `CREATE SCHEMA drizzle;` for it (`[VERIFIED: src/bin/pg_dump/pg_dump.c:10797 @ REL_17_STABLE]`). Restoring a Cadence dump into a Cadence database therefore aborts on `schema "drizzle" already exists` — inside the transaction, so it is safe but the restore can never succeed. (c) Nothing terminates the app's pool before `DROP SCHEMA`, which takes `ACCESS EXCLUSIVE` and will simply block. The apply SQL must drop **both** `public` and `drizzle`, recreate `public`, terminate other client backends first, and set `lock_timeout` inside the transaction.
2. **D-06's header check still works, but the header cannot detect truncation.** Since PostgreSQL 17.6 the plain dump starts with the `--`/`-- PostgreSQL database dump` banner and only *then* emits `\restrict <random-key>` (`[VERIFIED: pg_backup_archiver.c:448 and :464 @ REL_17_STABLE]`), so `startsWith('--\n-- PostgreSQL database dump')` is valid. A truncated file passes it. The dump ends with `-- PostgreSQL database dump complete` followed by `\unrestrict <key>` (`[VERIFIED: pg_backup_archiver.c:804,812]`), so a last-256-bytes check is the cheap truncation detector.
3. **D-15's "viewer keeps working unchanged" is not true today.** `admin.service.ts:13` reads `process.env.LOG_DIR || '.'` and there is no `LOG_DIR` in the Zod env schema; the production process CWD is `/app`, created by `WORKDIR` as root (`Dockerfile:33`), and pino currently writes only to stdout — so a `cadence.log` created there would fail for UID 1001 `[ASSUMED: A2 — inferred from Dockerfile ownership, not observed in a running container]`. In production the log viewer returns `[]`. Dual-write makes it work, but only if a writable `LOG_DIR` is added (env schema + image directory) and `admin.service.ts:13` starts reading the validated value.

Everything else is additive and small: an in-memory maintenance flag plus one middleware, a metrics module using only `node:perf_hooks` and `pg.Pool` getters, a `pino.multistream` with a ~40-line rotating file stream, and two bash scripts plus one CI job.

**Primary recommendation:** implement restore as `docker compose run --rm --no-deps -T --entrypoint sh backend -c 'exec psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 --single-transaction -c "SET lock_timeout = 30000" -c "<drop public+drizzle, create public>" -f -' < <snapshot>`, terminate other client backends immediately before it, validate both the dump header *and* its trailing `PostgreSQL database dump complete` sentinel in Node before flipping maintenance mode, and keep every other signal inside one `metrics.ts` module.

## Corrections to 12-CONTEXT.md

These are the places where the locked text, taken literally, produces a broken or misleading implementation. Each is fixable without reopening the decision's intent.

| Decision | Issue | Correction |
|---|---|---|
| D-07 | `psql --single-transaction` only takes effect with `-c`/`-f` ([docs](https://www.postgresql.org/docs/17/app-psql.html)); "around … plus the dump" does not say how the dump is fed, and the obvious reading (pipe it in) silently disables the transaction. | Always pass `-f -` (or `-f <path>`) and keep `-v ON_ERROR_STOP=1`. |
| D-07 | `DROP SCHEMA public CASCADE` leaves `drizzle`, and the dump recreates it unconditionally → `schema "drizzle" already exists`, restore impossible. | `DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;` in one `-c`. |
| D-07 | No mention of concurrent connections; `DROP SCHEMA` takes `ACCESS EXCLUSIVE` and will block behind the app's pool. | `pg_terminate_backend` for other client backends immediately before the transaction, plus `SET lock_timeout = 30000` as the first `-c` inside it. |
| D-06 | Header-only validation cannot detect truncation, and the success criterion requires rejecting an "invalid" backup. | Add the last-256-bytes `PostgreSQL database dump complete` check; also branch on `PGDMP`/gzip/directory for clear errors. |
| D-06 | "`-- PostgreSQL database dump`" as *first* bytes is correct for 17.6–17.12 only because `\restrict` is emitted after the banner. A future pg_dump could reorder this. | Check `startsWith('--\n-- PostgreSQL database dump')` **or** `startsWith('\\restrict ')` followed by the banner; the current version does the former. |
| D-02 | "reads keep working" is false for the seconds the drop holds `ACCESS EXCLUSIVE` and the script terminates every backend. | Document the narrow read-error window; keep `/api/health` + `/api/metrics` mounted and report `mode`. |
| D-15 | "The existing admin log viewer … keeps working unchanged in production" — it does not work at all today (`LOG_DIR` defaults to `.`, CWD `/app` is root-owned, pino writes only to stdout). | Add validated `LOG_DIR` (default `/var/log/cadence`), create+chown it in the image, read `env.LOG_DIR` in `admin.service.ts:13`. |
| D-05 | "reuse that helper" (CONTEXT code-context) is not possible from bash — `createBackup()` is in-process TS. | The script runs `pg_dump` itself with the same argv/redaction conventions; a shared convention, not a shared function. |
| D-12 | A committed dump fixture generated by a 17.6+ `pg_dump` carries a **random** `\restrict` key and will churn on every regeneration. | Generate with `--restrict-key=cadencefixture --no-owner --no-privileges`; document the command in the fixture header. |
| D-03 | `docs/DEPLOYMENT.md:275-287` currently documents the old two-step drop-then-psql procedure, which contradicts "one script". | Replace that section entirely with `./scripts/restore.sh <filename>`; no second copy of the psql command. |


## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|--------------|----------------|-----------|
| Backup validation (path, size, header, tail) | API / Backend | — | Must reuse `BACKUP_DIR` resolution and `{data,error}` envelope; admin-auth boundary already exists at `admin.routes.ts:9`. |
| Restore apply (drop + psql) | Host operator (CLI) | Database | D-01/D-03: the app never drops its own schema; the script is the only writer, and `psql` must be the process holding the transaction. |
| Maintenance flag | API / Backend (process memory) | — | Single process, clears on restart by construction; no cross-tier state to coordinate. |
| Pre-restore / pre-upgrade snapshot | Host operator (CLI) → Database | API `BACKUP_DIR` | Snapshot must land in `BACKUP_DIR` so the admin list and the restore picker see it; the writer is a one-off container, not the running app. |
| Migration execution | Database (one-off container) | Host operator | Existing `db:migrate:prod` contract (`package.json:18`); never at app startup (`docs/DEPLOYMENT.md:171`). |
| Metrics collection | API / Backend | — | In-process counters only; public JSON, no external scrape agent. |
| Structured log sink | API / Backend | Container filesystem | pino writes stdout + `LOG_DIR/cadence.log`; the admin viewer reads the same path. |
| Health/readiness | API / Backend | Docker `HEALTHCHECK` | Existing 200/503 contract at `health.routes.ts:15`; must survive maintenance mode. |

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| OPS-01 | Admin can restore the database from a selected backup | Findings 1, 2, 3, 8; restore script skeleton; prepare endpoint contract; validation rules |
| OPS-02 | The project documents and automates an upgrade/migration path between releases | Findings 7, 9; `upgrade.sh` sequence, `.upgrade-state.json`, CI fixture job reusing `production-image-smoke` |
| OPS-03 | Self-hosters can monitor health via a health/metrics endpoint and structured logs | Findings 4, 5, 6; maintenance middleware, metrics module, pino multistream + rotation |

## Standard Stack

**No new runtime dependencies.** Everything is available in what is installed:

| Library / API | Installed version | Purpose | Why this one |
|---------------|-------------------|---------|--------------|
| `pg` | 8.22.0 (`node_modules/pg/package.json`) | pool counters | `totalCount`/`idleCount`/`waitingCount` getters verified on `pg-pool` (`node_modules/pg-pool/index.js:501,505,513`) |
| `pino` | 10.3.1 | dual-write | `pino.multistream` is exported (`node_modules/pino/pino.js:224`); `tools.js:331` forbids `transport` + `stream` together |
| `pino-http` | 11.0.0 | request logging | already mounted at `app.ts:20`; leave untouched |
| `node:perf_hooks` | Node 22.23.1 | event-loop lag | `monitorEventLoopDelay` is built in; verified live: `mean`/`max`/`percentile()` return **nanoseconds** |
| `express` | 5.2.1 | maintenance middleware | plain `app.use` before the router (`app.ts:26`) |
| `node:fs/promises` | built in | header/tail validation | `open` + `read` with an explicit position; no temp copies |
| `psql` / `pg_dump` | PostgreSQL 17 client (image, `Dockerfile:37`) | restore / snapshot | already in the runtime image and asserted in CI (`ci.yml:139`) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `psql` scripted restore | `pg_restore --clean --single-transaction` | Requires a custom-format dump; existing backups and `createBackup()` are plain SQL (`admin.service.ts:142`). Would invalidate every file in `BACKUP_DIR`. |
| Hand-rolled rotation | `pino-roll` / `rotating-file-stream` | New dependency for ~40 lines; violates the phase's zero-dependency constraint. |
| `monitorEventLoopDelay` | `event-loop-lag` package | Unmaintained third party; the built-in measures the same thing with no install. |
| Prometheus text format | JSON envelope | Already decided (D-13); the app has no scrape infrastructure. |

**Version verification:** `pg 8.22.0`, `pg-pool 3.14.0`, `pino 10.3.1`, `pino-http 11.0.0`, `express 5.2.1`, `vitest 4.1.10` confirmed in both `package-lock.json` (`packages["node_modules/<pkg>"].version`) and the installed `node_modules/*/package.json`; declared ranges are in `packages/backend/package.json:24-45`. `pg-pool` is the 3.x line where the `totalCount`/`idleCount`/`waitingCount` getters are stable.

## Package Legitimacy Audit

**No packages are installed by this phase.** All work uses Node built-ins, `pg` and `pino` already in `packages/backend/package.json`. The table is included for completeness so the planner does not add one:

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| — (none added) | — | — | — | — | — | Approved: no install step |

**Packages removed due to SLOP verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### System Architecture Diagram

```
Operator                    Host shell                    Containers
────────                    ──────────                    ──────────
admin UI ──POST /api/admin/restore/prepare──► Express
                                              │ validate filename (BACKUP_DIR prefix)
                                              │ stat size > 0
                                              │ read first 64B  → plain-dump banner?
                                              │ read last 256B  → "dump complete" sentinel?
                                              ▼
                                        set maintenance flag (in-memory)
                                              │
                                              └─► 200 {command, filename, backup, mode:"maintenance"}

operator copies command ──► ./scripts/restore.sh <file>
                                 │ 1. resolve + re-validate file (host side)
                                 │ 2. docker compose run --rm … pg_dump > BACKUP_DIR/pre-restore-*.sql
                                 │      └─ abort (exit 4) if empty/failed
                                 │ 3. print size/mtime + newest workout ts vs snapshot
                                 │ 4. typed exact filename on stdin  ── mismatch → exit 2
                                 │ 5. docker compose run --rm … psql
                                 │      ├─ pg_terminate_backend(all client backends, pid<>self)
                                 │      └─ BEGIN
                                 │           DROP SCHEMA IF EXISTS public CASCADE
                                 │           DROP SCHEMA IF EXISTS drizzle CASCADE
                                 │           CREATE SCHEMA public
                                 │           <dump contents>   (restores public + drizzle ledger)
                                 │         COMMIT            (any error → ROLLBACK)
                                 │ 6. post-check: SELECT count(*) FROM users; /api/health
                                 ▼
                          app stays up; reads resume after COMMIT
```

### Recommended Project Structure

```
scripts/                          # new — host-side bash, executable
├── restore.sh                    # OPS-01 apply path (D-03)
├── upgrade.sh                    # OPS-02 (D-09)
└── lib/common.sh                 # resolve repo root, require docker, redact URL, die()

packages/backend/src/
├── lib/maintenance.ts            # in-memory flag + middleware
├── lib/metrics.ts                # counters, histograms, event-loop delay, pool snapshot
├── lib/rotating-file-stream.ts   # ~40-line size-based rotation (no deps)
├── routes/metrics.routes.ts      # GET /api/metrics
└── routes/admin.routes.ts        # + POST /restore/prepare
ci/fixtures/previous-release.sql  # deterministic dump fixture for the CI upgrade job
```

## Findings

### 1. In-place restore correctness (OPS-01 / D-07)

**1.1 `--single-transaction` requires `-c`/`-f`.** The docs are explicit: "This option can only be used in combination with one or more `-c` and/or `-f` options. It causes psql to issue a `BEGIN` before the first such option and a `COMMIT` after the last one" (`[CITED: https://www.postgresql.org/docs/17/app-psql.html]`, `-1/--single-transaction`). Piping a dump into `psql --single-transaction` with no `-f` leaves the flag without effect — the "one transaction, full rollback" guarantee D-07 rests on would silently not exist. `-f -` reads stdin and may be combined with `-c` in any order (same page, `-f/--file`), so the correct shape is:

```bash
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 --single-transaction \
  -c 'DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;' \
  -f -
```

**1.2 `--single-transaction` does not imply `ON_ERROR_STOP`.** The docs say a `ROLLBACK` is sent "if any of the commands fails **and the variable ON_ERROR_STOP was set**" (same page). Keep `-v ON_ERROR_STOP=1` (D-07 already has it). Note the resulting exit codes: `3` for a script error with `ON_ERROR_STOP` on, `1` for a fatal/connection error (`[CITED: psql.html, ON_ERROR_STOP]`). Scripts should treat any non-zero as failure but may print a different hint for `3`.

**1.3 The `drizzle` schema must be dropped too — this is the blocker.** `pg_dump` emits `CREATE SCHEMA %s;` for every non-system namespace, with no `IF NOT EXISTS` (`[VERIFIED: src/bin/pg_dump/pg_dump.c:10797 — appendPQExpBuffer(q, "CREATE SCHEMA %s;\n", qnspname);]`). The migration ledger lives in a schema literally named `drizzle`: `[VERIFIED: packages/backend/src/db/migration-files.ts:5-6]`

```ts
export const MIGRATION_SCHEMA = 'drizzle';
export const MIGRATION_TABLE = '__drizzle_migrations';
```

`DROP SCHEMA public CASCADE` leaves `drizzle` in place, so the restore hits `ERROR: schema "drizzle" already exists` on the first dump statement after the drop. Because it is inside the transaction this is *safe* (rollback restores everything) but the restore can never complete against a live Cadence database. Dropping `drizzle` and letting the dump recreate it also guarantees the ledger is exactly the one from the backup — which matters, because the ledger hash/timestamp rows are validated elsewhere (`migration-files.ts:120-132`, `migration-state.ts:55-74`).

**1.4 The `public` schema is *not* re-created by the dump, and that is fine.** `pg_dump` sets `nsinfo->create = false` for `public` (`[VERIFIED: pg_dump.c:1833-1838]`) and `dumpNamespace` then prints `-- *not* creating schema, since initdb creates it` instead of a `CREATE SCHEMA` (`[VERIFIED: pg_dump.c:10796-10806]`). So `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` is a correct pair, and the dump will not collide. Sequence state, indexes and `ALTER TABLE` all restore inside one transaction; `pg_dump` never emits `CREATE INDEX CONCURRENTLY` or `CREATE DATABASE`, the two constructs that would break a transaction block (repo check: no `CREATE INDEX CONCURRENTLY` in `packages/backend/migrations/*.sql`).

**1.5 Ownership/privileges after recreate.** `CREATE SCHEMA public` makes the connecting role the owner. The app connects as `POSTGRES_USER` (`docker-compose.yml:6,31`), which the official image creates **with superuser power** (`[CITED: https://hub.docker.com/_/postgres — "This variable will create the specified user with superuser power"]`), so all objects and `ALTER … OWNER TO` statements in the dump succeed. Two consequences worth a docs line:

- The recreated `public` is owned by `cadence`, not `pg_database_owner` (initdb's default). Harmless for a single-role install; if the operator later adds roles, add `GRANT USAGE ON SCHEMA public TO PUBLIC;` after `CREATE SCHEMA`.
- Restoring as a *different* role than the one that produced the dump would hit `role "…" does not exist` on `ALTER … OWNER TO`. The script must therefore always use the container's own `DATABASE_URL`, never a `-U postgres` override.

**1.6 Extensions.** No migration in this repo creates an extension (`grep -c 'CREATE EXTENSION' packages/backend/migrations/*.sql` → 0), so nothing extension-owned lives in `public`. `pg_dump`'s only extension output for the stock database is the idempotent `CREATE EXTENSION IF NOT EXISTS` form for `plpgsql`, which lives in `pg_catalog` and is untouched by dropping `public`. If a future extension is installed into `public`, `DROP SCHEMA public CASCADE` would drop it and the restore would need the extension to be *trusted* (creatable by the DB owner). Worth a note in `docs/DEPLOYMENT.md`, not code.

**1.7 Another client connected during `DROP SCHEMA`.** `DROP SCHEMA … CASCADE` takes `ACCESS EXCLUSIVE` locks on every contained object, so a concurrent reader or writer makes the drop **block**, not fail. With `restart: unless-stopped` (`docker-compose.yml:26`) the app keeps reconnecting, so a naive script can hang indefinitely. Required pre-step, on a separate connection:

```sql
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = current_database()
  AND pid <> pg_backend_pid()
  AND backend_type = 'client backend';
```

Because the script connects as the same role as the app (and that role is a superuser), it may terminate those backends (`pg_terminate_backend` requires superuser, `pg_signal_backend`, or same-role ownership of the backend — `[CITED: https://www.postgresql.org/docs/17/functions-admin.html#FUNCTIONS-ADMIN-SIGNAL]`). Then set `lock_timeout` **inside** the restore transaction so a racing new connection aborts the restore instead of hanging it:

```sql
SET lock_timeout = '30s';
```

**1.8 Does the pool need to be closed?** No, and it cannot be from the host. Terminating its backends is enough: every idle client error is already swallowed by the pool listener (`packages/backend/src/db/index.ts:18-20`, asserted by `src/tests/db-pool.test.ts:6-8`), and `pg` reconnects on the next query. No process restart is required because Drizzle holds no cached schema or prepared statements.

**1.9 What maintenance mode must do beyond rejecting writes.** D-02's "reads keep working" is only true *before and after* the apply window; during it, every query in the database is either blocked behind the `ACCESS EXCLUSIVE` lock or killed by `pg_terminate_backend`. The honest contract:

| Window | Writes | Reads | `/api/health` |
|--------|--------|-------|---------------|
| Prepare → script start | 503 `MAINTENANCE` | 200, served from the live schema | 200 with `mode: "maintenance"` |
| Apply (seconds) | 503 | error/blocked | likely 503 `db: "error"` — Docker marks the container unhealthy, which is correct |
| After COMMIT | 503 until restart | 200 against restored data | 200 |

So maintenance mode must (a) block mutations, (b) keep `/api/health` and `/api/metrics` mounted, (c) be visible in the health body, and (d) **not** assume it can keep reads alive during the drop. Document the read-error window rather than promising otherwise.

### 2. Validation (D-06)

**Exact header bytes.** `pg_dump` writes the banner first, then the restrict line (`[VERIFIED: src/bin/pg_dump/pg_backup_archiver.c:448 — ahprintf(AH, "--\n-- PostgreSQL database dump\n--\n\n"); … :464 — ahprintf(AH, "\\restrict %s\n\n", ropt->restrict_key);]`). Bytes 0..2 are therefore `2d 2d 0a` (`--\n`) and the next line is `-- PostgreSQL database dump`. D-06's check is valid for 17.6 through 17.12 (the image is on 17.12 — the `postgres:17-alpine` tag currently resolves to 17.12, `[CITED: https://hub.docker.com/_/postgres]`).

**Format discrimination table** (implement all four branches so the error message is actionable):

| Input | First bytes | Detection | Verdict |
|-------|-------------|-----------|---------|
| Plain SQL (this app) | `--\n-- PostgreSQL database dump` | string prefix | accept |
| Custom / tar | `PGDMP` | 5-byte magic (`pg_backup_archiver.c:4009`, `:2296`) | reject: "custom-format dump; restore needs plain SQL" |
| Directory format | directory containing `toc.dat` starting `PGDMP` | `stat().isDirectory()` | reject |
| gzip | `1f 8b` | 2-byte magic | reject with "decompress first" (or `gunzip -c` pipe — discretion) |

**Header alone cannot catch truncation.** A file truncated at 90 % still starts with the banner. Add a tail check: the dump closes with `--\n-- PostgreSQL database dump complete\n--\n\n` and then `\unrestrict <key>` (`[VERIFIED: pg_backup_archiver.c:804 and :812]`). Read the last 256 bytes and require the substring `PostgreSQL database dump complete` — substring, not `endsWith`, because `\unrestrict` follows it. This is O(1), needs no temp database, and turns success criterion 4 ("rejects a missing or invalid backup") into something a test can prove.

**Path safety.** Resolve with `path.resolve(BACKUP_DIR, filename)` and require the result to start with `path.resolve(BACKUP_DIR) + path.sep` **and** equal `path.join(BACKUP_DIR, path.basename(filename))`. `path.basename` alone accepts `..`-free names but not `a/b.sql`; the prefix check catches symlink-free traversal deterministically. Reject absolute input before joining (`path.isAbsolute`).

### 3. Host-side scripts (`scripts/restore.sh`, `scripts/upgrade.sh`)

**Which compose verb.** `docker compose run --rm --no-deps -T` is the right default: it works when `backend` is stopped or unhealthy, uses the service's environment (repo precedent: `docs/DEPLOYMENT.md:174`, `ci.yml:144-148`) and the image's `psql`/`pg_dump` (`Dockerfile:37`). `exec` only works against a running container and dies with it. Use `-T` so stdin is not a pseudo-TTY (needed for the typed confirmation and for `-f -`).

**Keeping `DATABASE_URL` out of `ps` and logs.** Do not expand it on the host shell. Run a shell inside the container and let the *container* expand it:

```bash
docker compose run --rm --no-deps -T --entrypoint sh backend -c \
  'exec psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 --single-transaction -c "$1" -f -' \
  sh "$DROP_SQL"
```

Host `ps` then shows only `sh` and the SQL, never the URL [ASSUMED: A3 — that docker compose run passes the service environment through to the `sh -c` process; the repo proves `--entrypoint npm` receives `DATABASE_URL` (`docs/DEPLOYMENT.md:174`), not the wrapper case]. (The URL is still visible to `docker inspect` and to `ps` *inside* the container — unavoidable with env-based config, and already true of the app itself.) Any error text must be redacted the way `describeDumpFailure` does it: `sed "s|$DATABASE_URL|[redacted]|g"` (`admin.service.ts:183`).

**Running as non-root.** The host script runs as the operator; everything inside runs as UID 1001 (`Dockerfile:53`). Two consequences: (a) `BACKUP_DIR` must be writable by 1001 — true for the named volume, and the docs already cover bind mounts (`docs/DEPLOYMENT.md:488-499`); (b) files the script creates inside `BACKUP_DIR` are owned by 1001, so the app can list and read them, and a later host-side `rm` may need `sudo` on a bind mount. Note it; do not fight it.

**SIGINT / SIGTERM mid-restore.** psql's connection dropping is sufficient: the server aborts the open transaction and rolls back. The script should still `trap` to print "restore aborted, database unchanged" and to avoid leaving a `.tmp` snapshot:

```bash
trap 'echo "restore aborted — database unchanged" >&2; exit 130' INT TERM
```

Do **not** try to send `ROLLBACK` from a second connection — it cannot reach another session's transaction.

**Exit codes** (make them a documented contract, then test them):

| Code | Meaning |
|------|---------|
| 0 | restored and verified |
| 2 | usage / filename missing |
| 3 | validation failed (traversal, zero size, bad header, missing sentinel) |
| 4 | pre-restore snapshot failed or empty |
| 5 | typed confirmation mismatch |
| 6 | psql restore failed (transaction rolled back) |
| 7 | post-restore verification failed (health not 200, row count zero) |

**Testability hooks.** Two env overrides keep the scripts honest without a `--yes` bypass (D-08 forbids one for confirmation): `CADENCE_BACKUP_DIR` (so tests point at a temp dir) and `COMPOSE_PROJECT_DIR` (default: the script's `dirname/..`). The typed confirmation reads from **stdin**, so a test can pipe the filename; the dump is fed via `-f -` from a file the test creates.

**Where the snapshot lives.** D-05 requires it in `BACKUP_DIR`. Two options: write it inside the container (`pg_dump … > "$BACKUP_DIR/…"`) which relies on `docker compose run` inheriting the service's volume mount `[ASSUMED: A1 — Compose behaviour not verifiable without a daemon]`, or write it on the host and `docker cp` it in. Prefer the first, and make the assumption a CI assertion (§7) rather than a silent bet.

### 4. Maintenance mode (D-02 / D-14)

**Insertion point.** Between `httpLogger` (`app.ts:20`) and `express.json()` (`app.ts:23`):

```ts
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(httpLogger);
app.use(maintenanceGuard);   // ← here: no body parse, no route work
app.use(express.json());
app.use('/api', routes);
```

Placing it *before* `express.json()` means a request with a large or malformed body gets a fast `503` instead of being parsed (or rejected with 400/413) during maintenance. `helmet`/`cors`/`httpLogger` stay first, so the 503 still gets security headers and a log line; nothing in their configuration needs to change.

**What counts as mutating.** Every method except `GET`, `HEAD`, `OPTIONS`. That covers the app's write surface (`POST /api/auth/*`, `/api/plans`, `/api/workouts`, `/api/sync`, `/api/admin/backup`, …) and, deliberately, also blocks `POST /api/admin/restore/prepare` a second time — good, because a second prepare during maintenance would be confusing. `OPTIONS` must pass so CORS preflight is not broken.

**Keeping health and metrics reachable.** They are `GET`s, so the method rule already lets them through — but the guard must not run for them even if a future change makes them POST. Cheap explicit allowlist on `req.path === '/api/health' || req.path === '/api/metrics'` before the method test.

**Clearing on restart.** An in-memory module-level `let maintaining = false` satisfies D-02 literally ("a process restart clears it") with zero cleanup code. A marker file would need startup unlinking and could leave a stale lock after a crash — strictly worse here. Expose `mode: 'normal' | 'maintenance'` in `/api/health` always (not only during maintenance) so a client cannot mistake an omitted field for `normal`.

**Risk with the existing order.** None functionally, one behavioural note: `httpLogger` logs the 503s, which is desirable. A second note: the SPA fallback (`app.ts:32-34`) only serves `GET`, so it is unaffected.

### 5. Dependency-free metrics (D-13 / D-14)

**Event-loop lag.** `node:perf_hooks.monitorEventLoopDelay` is built in. Verified live on this machine's Node 22.23.1:

```
count 9 mean 20799488 max 21069823 p50 21037055 min 20168704   # nanoseconds
```

So every value must be divided by 1e6 for ms, and guarded — `mean` is `NaN` when no sample has been recorded yet (observed with a 0 ms window). Use one histogram created at module load, `enable()` immediately, and report `mean`/`max`/`percentile(99)`; `Number.isFinite(x) ? round(x/1e6, 2) : 0`.

**`pg.Pool` internals — confirmed for `pg@8.22.0`.** `[VERIFIED: node_modules/pg-pool/index.js:501-515]`

```js
get waitingCount() { return this._pendingQueue.length }
get idleCount()    { return this._idle.length }
get expiredCount() { return this._clients.reduce((acc, client) => acc + (this._expired.has(client) ? 1 : 0), 0) }
get totalCount()   { return this._clients.length }
```

`db/index.ts:24` already exports the pool, so metrics can read all four synchronously without a query. `AdminService.getHealth()` already reads `pool.totalCount` guarded by try/catch (`admin.service.ts:36-41`) — reuse the same defensive shape.

**Probe latency/failures.** Do *not* add a second `SELECT 1` in `/api/metrics`. Record it where it already happens: `health.routes.ts:7-13` wraps `db.execute(sql\`SELECT 1\`)`, so measure `performance.now()` around it and store `{ok, latencyMs, at, failures}` in the metrics module. Docker polls health every 30 s (`Dockerfile:56`) and external monitors will poll metrics, so this yields a real time series for free.

**Route-class normalization (cardinality control).** `req` is not yet routed when a global middleware runs, so `req.route` is unreliable. Normalize the path instead, in this order:

1. strip the query string (`req.path` already excludes it);
2. replace UUIDs → `:id` (case-insensitive `[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`);
3. replace pure-numeric segments → `:id`;
4. collapse anything ending in a long hex/base64 token → `:token`;
5. cap the map at ~50 classes; overflow goes to `other`.

That yields `/api/plans/:id`, `/api/workouts/:id/comments` (`routes/index.ts:37`), `/api/admin/backups`. `POST /api/sync` variants collapse to one class. Record on `res.on('finish')` so the middleware cannot change the response, and skip `/api/metrics` itself.

**Bucket boundaries (ms).** `[5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000]` + overflow. Rationale: this app's fast path is a single indexed query (health `SELECT 1` ≈ 1 ms), typical list endpoints 10–100 ms, plan generation 100–1000 ms, and 2.5–5 s covers a cold pool or a slow disk; anything above 5 s is "broken", not "slow". Ten finite buckets plus `+Inf` = 11 counters per class × ≤50 classes — trivial memory.

**Shape** (public, aggregate-only, `{data,error}` envelope):

```json
{ "data": {
    "uptimeSeconds": 0, "mode": "normal",
    "process": { "rssBytes": 0, "heapUsedBytes": 0, "heapTotalBytes": 0,
                 "eventLoop": { "meanMs": 0, "maxMs": 0, "p99Ms": 0 } },
    "db": { "pool": { "total": 0, "idle": 0, "waiting": 0, "expired": 0 },
            "probe": { "ok": true, "lastLatencyMs": 0, "lastCheckedAt": "", "failures": 0 } },
    "http": { "requests": 0, "status4xx": 0, "status5xx": 0,
              "routes": { "/api/plans/:id": { "count": 0, "avgMs": 0, "p95Ms": 0,
                                             "buckets": { "5": 0, "10": 0, "…": 0, "+Inf": 0 } } } }
  }, "error": null }
```

Its unit test is the contract: assert the key set, assert no key matches a UUID/email, assert `buckets` has exactly 11 keys.

### 6. pino dual-write + rotation (D-15)

**`pino.multistream` is available** in the installed 10.3.1: `[VERIFIED: node_modules/pino/pino.js:224 — module.exports.multistream = require('./lib/multistream')]`. Per-stream levels are supported (`{ level, stream }` entries, `lib/multistream.js:105-145`), which is not needed for this phase but is why the file stream can later be pinned to `info`.

**`transport` and `stream` are mutually exclusive** — `[VERIFIED: node_modules/pino/lib/tools.js:331 — throw Error('only one of option.transport or stream can be specified')]`. The current dev config uses `transport: { target: 'pino-pretty' }` (`logger.ts:9-14`). Therefore:

- production: `pino({ level, stream: pino.multistream([{ stream: process.stdout }, { stream: rotating }]) })`
- development: either keep the existing pretty transport only (simplest; dev already has no `cadence.log` need), or build `pino.multistream([pino.transport({ target: 'pino-pretty', options: { colorize: true } }), rotating])`. The first is fewer moving parts; pick it unless the developer workflow needs the file.

**Least-code rotation, no dependency.** A `Writable` subclass that counts bytes and rotates on a newline boundary:

```ts
class RotatingFileStream extends Writable {
  private fd = fs.openSync(file, 'a'); private size = fs.statSync(file).size;
  _write(chunk, _enc, cb) {
    fs.writeSync(this.fd, chunk);
    this.size += chunk.length;
    if (this.size >= maxBytes) { fs.closeSync(this.fd);
      fs.renameSync(file, file + '.1');            // overwrites the single previous file
      this.fd = fs.openSync(file, 'a'); this.size = 0; }
    cb();
  }
  _final(cb) { fs.closeSync(this.fd); cb(); }
}
```

Rotating inside `_write` after a full chunk keeps every JSON line intact (pino writes one line per chunk), so neither the admin viewer nor `getLogs()` sees a half line. Trade-off worth a comment: the rename is synchronous and can block the event loop for a few ms once per 10 MB — acceptable; a size check per write avoids a timer and a dependency.

**Interaction with `getLogs()`.** `admin.service.ts:104-135` reads `LOG_DIR/cadence.log` and filters `parsed.level === 'ERROR'` etc. The rotated file (`cadence.log.1`) is invisible to the viewer — that is the intended "one previous file" behaviour; document that older lines need `docker compose exec backend cat "$LOG_DIR/cadence.log.1"`.

**`LOG_DIR` must become config.** Today: `admin.service.ts:13` `process.env.LOG_DIR || '.'`, no `LOG_DIR` in `env.ts`, documented default `"."` (`docs/CONFIGURATION.md:23,214`). In the production image CWD is `/app`, owned by root, so the writer would throw `EACCES`. Recommended: add `LOG_DIR` to the Zod schema with the same `.startsWith('/', …)` guard as `BACKUP_DIR` (`env.ts:14-17`) and default `/var/log/cadence`; create and `chown cadence:nodejs` that directory in `Dockerfile` next to the backup dir (`Dockerfile:51`); switch `admin.service.ts:13` to `env.LOG_DIR`. Rotating stream creation must be lazy/tolerant (`try { open } catch { logger.warn }`) so a read-only or missing directory degrades to stdout-only instead of crashing the process at import time.

### 7. CI upgrade job (D-12)

Reuse the exact shape of `production-image-smoke` (`ci.yml:106-172`): PG17 service container, `--network host`, `docker build --tag cadence-backend:ci .`, then run the image.

**The fixture must be deterministic — and `\restrict` breaks that.** Since 17.6 `pg_dump` injects a random restrict key into every plain dump (`[CITED: https://www.postgresql.org/docs/17/release-17-6.html — "extend psql with a \restrict command … teach pg_dump to issue that"; CVE-2025-8714]`), so a freshly generated fixture would churn on every regeneration. Generate it with the documented escape hatch:

```bash
pg_dump --format=plain --restrict-key=cadencefixture --no-owner --no-privileges \
        --no-password "$DATABASE_URL" > ci/fixtures/previous-release.sql
```

`--restrict-key` is plain-format-only and documented as intended for repeatable output (`[CITED: https://www.postgresql.org/docs/current/app-pgdump.html — --restrict-key]`). `--no-owner --no-privileges` makes the fixture restore as `cadence_test` in CI regardless of the role that produced it.

**How to produce it once.** Build a scratch database, apply only the previous release's migrations (the repo already has an idiom: `installMigrationFiles(client, ADOPTION_MIGRATIONS)` in `src/tests/migration.integration.test.ts:115-121`), insert one user + one plan + one workout so the post-restore assertion can prove data survived, then dump. Commit the `.sql` (expect ~30–80 KB; strip the `-- Dumped from database version` line's variability is unnecessary once the key is fixed). Put the regeneration command in a header comment inside the fixture.

**The job:**

```yaml
upgrade-from-fixture:
  runs-on: ubuntu-latest
  services: { postgres: <same PG17 block as production-image-smoke> }
  steps:
    - checkout / setup-node / npm ci
    - docker build --tag cadence-backend:ci .
    - name: Seed previous release
      run: |
        set -euo pipefail
        docker run --rm --network host -i --entrypoint psql cadence-backend:ci \
          -v ON_ERROR_STOP=1 -d postgres://cadence_test:cadence_test@localhost:5432/cadence_test \
          -c 'CREATE SCHEMA IF NOT EXISTS drizzle' -f - < ci/fixtures/previous-release.sql
        docker run --rm --network host --entrypoint psql cadence-backend:ci \
          -d postgres://cadence_test:cadence_test@localhost:5432/cadence_test \
          -tAc "SELECT count(*) FROM drizzle.__drizzle_migrations" | grep -qx 2
    - name: Migrate with the new image
      run: docker run --rm --network host -e DATABASE_URL=… cadence-backend:ci npm run db:migrate:prod -w packages/backend
    - name: Ledger advanced and data survived
      run: |
        psql … -tAc "SELECT count(*) FROM drizzle.__drizzle_migrations" | grep -qx 5
        psql … -tAc "SELECT count(*) FROM plans WHERE target_race_time_seconds IS NULL" | grep -qx 1
    - name: Boot + health + SPA  (copy of ci.yml:152-172)
```

Notes: run `psql` **from the built image** (it carries `postgresql-client`, `ci.yml:139`) rather than relying on the runner's client version; the fixture already contains `CREATE SCHEMA drizzle`, so do not pre-create it. Also add one assertion that the image's `psql` can see the backup volume when run as a one-off container, which closes the assumption in §3:

```bash
docker compose run --rm --no-deps -T --entrypoint sh backend -c 'touch "$BACKUP_DIR/probe" && test -w "$BACKUP_DIR"'
```

**`db:migrate:prod` from the built image** is already proven by `ci.yml:141-148`; the new job only changes the *starting* database (fixture instead of empty), which is exactly the "previous release → new image" sequence.

### 8. Testing strategy

**Shell scripts: spawn with fakes on `PATH`, not bats.** The repo's test runner is vitest with `pool: 'threads'`, `singleThread: true`, 30 s timeouts (`packages/backend/vitest.config.ts`), and `testTimeout` is per test — long enough for spawn tests. Pattern:

```ts
const bin = await mkdtemp(join(tmpdir(), 'cadence-bin-'));
await writeFile(join(bin, 'docker'), `#!/bin/sh\necho "$@" >> "$ARGV_LOG"\nexit "\${FAKE_EXIT:-0}"\n`, { mode: 0o755 });
const run = spawn('bash', [scriptPath, 'cadence-backup-x.sql'], {
  env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ARGV_LOG, CADENCE_BACKUP_DIR: tmpBackup, FAKE_EXIT: '0' },
});
```

Assertions that matter, each a separate test:

| Test | Fake behaviour | Assert |
|------|----------------|--------|
| happy path | `docker` exits 0, writes a snapshot into `CADENCE_BACKUP_DIR` on the `pg_dump` call | exit 0; argv log contains `--single-transaction`, `ON_ERROR_STOP=1`, both `DROP SCHEMA` statements |
| snapshot fails | `pg_dump` invocation exits 1 | exit 4; **no** `psql` invocation in the argv log |
| snapshot empty | `pg_dump` exits 0 but writes 0 bytes | exit 4 |
| bad header | snapshot file starts with `PGDMP` | exit 3 |
| truncated | header ok, no `…dump complete` tail | exit 3 |
| wrong confirmation | stdin `not-the-name` | exit 5; no `psql` |
| restore fails | second `docker` call exits 3 | exit 6, stderr mentions rollback |

Resolving the script path: use `new URL('../../../../scripts/restore.sh', import.meta.url)` — `process.cwd()` during vitest is `packages/backend`, so a relative literal is fragile.

**Unit tests (no database):**

- `maintenance.test.ts` — GET passes, HEAD passes, OPTIONS passes, POST/PUT/PATCH/DELETE give 503 `{data:null,error:{code:'MAINTENANCE'}}`, `/api/health` and `/api/metrics` pass under maintenance, `mode` flips back to `normal` on reset (simulate a fresh import for the restart case).
- `metrics.test.ts` — shape/keys; 4xx/5xx counting; route normalization table (`/api/plans/<uuid>` → `/api/plans/:id`, `/api/workouts/123/comments`, `/api/plans/abc…64hex` → `:token`); bucket totals equal request count; event-loop values finite.
- `metrics.routes.test.ts` — GET 200, `{data, error:null}`, no `email`/`uuid` key anywhere in the JSON.
- `rotating-file-stream.test.ts` — write 3 lines past `maxBytes`, expect `cadence.log.1` to hold the earlier lines and the current file to be valid JSON lines; no partial line.
- `restore-prepare.test.ts` (route layer, mocking `AdminService`) — 404 for missing file, 400 for traversal (`../x.sql`, `/etc/passwd`), 409/422 for bad header, 200 returns the exact `./scripts/restore.sh <filename>` string and sets maintenance.

**What must stay integration-only:** the actual `DROP SCHEMA`/restore semantics (needs a real PG17), the `pg_dump`→`psql` round trip, and the CI upgrade job. Do not try to fake `pg_dump` in a test that claims to prove restorability — that is what `migration.integration.test.ts`'s `RUN_DB_TESTS=1` gate and the new CI job are for. One optional integration test is worth it: `RUN_DB_TESTS=1` + `pg_dump` the temp DB, insert a marker row, restore, assert marker gone and ledger intact. It exercises the exact SQL the script runs.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Transactional restore | Your own BEGIN/COMMIT around `psql` calls | `psql --single-transaction -c … -f -` | psql's `-1` wraps exactly the `-c`/`-f` sequence; a hand-written `BEGIN;` in a `-c` plus a piped dump is two sessions and cannot be atomic (`[CITED: psql.html]`). |
| Dump format detection | Heuristic text sniffing | 4-branch magic check (`--`, `PGDMP`, gzip `1f8b`, directory) | The magics are fixed in the source (`archiver.c:4009`) and give precise error messages. |
| Connection eviction | Retry loops around `DROP SCHEMA` | `pg_terminate_backend` + `lock_timeout` | The server already provides both; a retry loop can livelock against a reconnecting pool. |
| Event-loop lag | `setInterval` drift measurement | `perf_hooks.monitorEventLoopDelay` | Built in, histogram-backed, one line to read, no drift bias. |
| Log rotation | A log shipper / sidecar | ~40-line `Writable` + `renameSync` | One previous file at 10 MB is the whole requirement (D-15). |
| Metrics histograms | A metrics library | Fixed arrays + `Math.min` bucket index | 11 buckets × ≤50 classes; a library is a dependency for arithmetic. |
| Typed confirmation | `read -p` + `--yes` flag | `read -r` compare against `basename` | D-08 forbids a bypass; `read -r` from stdin is also what makes the script testable. |

**Key insight:** every "hard" part of this phase already has a primitive in Postgres, Node, or the image. The risk is not missing capability, it is writing a restore that *looks* transactional while `-1` silently does nothing because no `-f` was supplied.

## Common Pitfalls

### Pitfall 1: `psql --single-transaction` with the dump on stdin and no `-f`
**What goes wrong:** the drop and the dump commit separately; a mid-dump failure leaves an empty schema with no ledger. The operator believes the restore rolled back.
**Why it happens:** D-07 reads as if `--single-transaction` alone is enough; the docs require `-c`/`-f`.
**How to avoid:** always pass `-f -` (or `-f <path>`) and keep `-v ON_ERROR_STOP=1`. Add a script test asserting both argv tokens are present.
**Warning signs:** restore "succeeds" but `/api/health` is 200 while every table is missing; `drizzle.__drizzle_migrations` is empty.

### Pitfall 2: forgetting `DROP SCHEMA drizzle`
**What goes wrong:** `ERROR: schema "drizzle" already exists`, transaction rolls back, restore can never succeed on a live database.
**Why it happens:** every public "restore a pg_dump" recipe online only drops `public`; Cadence is unusual in owning a second schema.
**How to avoid:** one `-c` string containing both drops; integration test that runs the exact SQL against a migrated temp DB.
**Warning signs:** stderr from psql mentions `drizzle` immediately after the drop statements.

### Pitfall 3: `DROP SCHEMA` blocking forever on the app's pool
**What goes wrong:** the restore hangs; the operator Ctrl-Cs at an arbitrary point (still safe, thanks to the transaction, but confusing).
**Why it happens:** `ACCESS EXCLUSIVE` waits behind any live query, and `restart: unless-stopped` keeps the pool reconnecting.
**How to avoid:** terminate client backends immediately before the transaction, and `SET lock_timeout = '30s'` inside it so a race fails loudly instead of hanging.
**Warning signs:** `pg_stat_activity` shows `waiting` on `AccessExclusiveLock` for the psql backend.

### Pitfall 4: header-only validation
**What goes wrong:** a truncated dump passes validation, then fails 40 s into the restore (rolled back, but the operator is now in maintenance mode with no restore).
**Why it happens:** D-06 specifies only the first bytes.
**How to avoid:** also require `PostgreSQL database dump complete` in the last 256 bytes.
**Warning signs:** `psql: …: unexpected EOF` / `invalid command \…` near the middle of the file.

### Pitfall 5: rotating the log inside a pino `transport`
**What goes wrong:** `pino({ transport, stream })` throws at startup — `only one of option.transport or stream can be specified` (`tools.js:331`).
**Why it happens:** the dev config uses `transport` for `pino-pretty`.
**How to avoid:** branch on `NODE_ENV`; production uses `stream: pino.multistream([...])`, development keeps `transport` and no file.
**Warning signs:** the process exits at import with the exact message above.

### Pitfall 6: writing `cadence.log` to the CWD
**What goes wrong:** `EACCES` at startup (or a silently absent file if you swallow the error), and the admin viewer stays empty.
**Why it happens:** `LOG_DIR` defaults to `'.'` and `/app` is root-owned in the image.
**How to avoid:** validated absolute `LOG_DIR` default `/var/log/cadence`, created and chowned in the Dockerfile, lazy stream creation with a warn-and-continue fallback.
**Warning signs:** `docker compose exec backend ls "$LOG_DIR"` → permission denied.

### Pitfall 7: metrics cardinality explosion
**What goes wrong:** memory grows with every request that contains an id, and the public payload becomes an enumeration oracle.
**Why it happens:** using `req.originalUrl` or `req.path` raw.
**How to avoid:** UUID→`:id`, numeric segment→`:id`, long token→`:token`, hard cap + `other`.
**Warning signs:** `/api/metrics` response size grows over a day; route keys contain hex strings.

### Pitfall 8: CI fixture churn from the random `\restrict` key
**What goes wrong:** regenerating the fixture produces a diff on every run; reviewers stop trusting the file.
**Why it happens:** PostgreSQL ≥ 17.6 injects a random key into plain dumps (`release-17-6`).
**How to avoid:** generate with `--restrict-key=cadencefixture`; document the command in the fixture header.
**Warning signs:** a fixture diff that only touches the first `\restrict` line.

### Pitfall 9: assuming maintenance mode keeps reads alive during apply
**What goes wrong:** the docs promise read availability, the restore window delivers 500s, users file bugs.
**Why it happens:** the `DROP` holds `ACCESS EXCLUSIVE` and the script terminates every backend.
**How to avoid:** document the narrow read-error window; have the UI banner say "requests may fail for a few seconds".
**Warning signs:** error spikes in the window that exactly match the restore timestamp.

## Code Examples

### Restore apply (the exact command the script runs)

```bash
# Source: https://www.postgresql.org/docs/17/app-psql.html (-1, -c, -f, ON_ERROR_STOP)
DROP_SQL='DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;'
TERMINATE_SQL="SELECT pg_terminate_backend(pid) FROM pg_stat_activity
               WHERE datname = current_database() AND pid <> pg_backend_pid()
                 AND backend_type = 'client backend'"

# $1 = DROP_SQL, $2 = TERMINATE_SQL — passed as argv so nothing inside the
# container expands a host-side variable (the URL never reaches host `ps`).
docker compose run --rm --no-deps -T --entrypoint sh backend -c '
  set -e
  psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -c "$2"
  exec psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 --single-transaction \
    -c "SET lock_timeout = 30000" -c "$1" -f -
' sh "$DROP_SQL" "$TERMINATE_SQL" < "$snapshot"
```

`30000` is milliseconds: a bare integer is accepted for time-valued GUCs, which avoids nested quoting entirely. The termination call is deliberately **outside** the restore transaction — inside it, `pg_terminate_backend` cannot help against a backend that connects after us, and a failure there would abort before the drop even starts. Inside the transaction, `SET lock_timeout` is what converts a racing connection into a clean `ROLLBACK` instead of a hang.

### Maintenance guard

```ts
// Source: repo pattern — app.ts mounts everything through plain app.use
let maintaining = false;
export const isMaintenance = () => maintaining;
export const setMaintenance = (on: boolean) => { maintaining = on; };

const ALWAYS = new Set(['/api/health', '/api/metrics']);
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function maintenanceGuard(req: Request, res: Response, next: NextFunction) {
  if (!maintaining || ALWAYS.has(req.path) || SAFE.has(req.method)) return next();
  res.status(503).json({ data: null, error: { code: 'MAINTENANCE', message: 'Restore in progress; writes are disabled until the process restarts' } });
}
```

### Metrics middleware (finish-only, normalized)

```ts
// Source: node:perf_hooks docs (monitorEventLoopDelay) + pg-pool getters
app.use((req, res, next) => {
  const started = performance.now();
  res.on('finish', () => {
    if (req.path === '/api/metrics') return;
    record(normalize(req.path), res.statusCode, performance.now() - started);
  });
  next();
});
```

### pino multistream

```ts
// Source: node_modules/pino/lib/multistream.js + tools.js:331
const streams: pino.StreamEntry[] = [{ level: env.LOG_LEVEL, stream: process.stdout }];
if (env.NODE_ENV === 'production') {
  streams.push({ level: env.LOG_LEVEL, stream: createRotatingFileStream(join(env.LOG_DIR, 'cadence.log'), 10 * 1024 * 1024) });
}
export const logger = isDev
  ? pino({ level: env.LOG_LEVEL, transport: { target: 'pino-pretty', options: { colorize: true } } })
  : pino({ level: env.LOG_LEVEL, stream: pino.multistream(streams) });
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `pg_dump \| psql` with a separate `DROP SCHEMA` | `psql -1 -c '<drop>' -f -` | psql `-1` has required `-c`/`-f` for a long time; pg_dump gained `\restrict` in 17.6 (2025-08) | Single transaction, true rollback; restrict line is inert for header checks |
| `pg_dump --clean` restores | explicit drop + plain dump | stable | `--clean` emits `DROP SCHEMA drizzle;` too but cannot be combined with the existing backup files |
| Prometheus client libraries | JSON envelope | D-13 | Zero dependencies, human-readable curl output |
| File logging via `pino.destination` only | `multistream` stdout + file | pino 7+ | One process, two sinks, no log shipper |

**Deprecated/outdated:**
- `docs/DEPLOYMENT.md:275-287` ("Restoring a backup") — the two-step drop-then-psql procedure it documents is exactly the non-transactional path this phase replaces. It must be rewritten to point at `scripts/restore.sh` (D-03).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `docker compose run` inherits the service's `volumes:` mounts, so a one-off `backend` container can read/write `$BACKUP_DIR` | §3, §7 | Snapshot cannot land in `BACKUP_DIR`; restore file path unreadable. Mitigation: the CI probe (`touch "$BACKUP_DIR/probe"`). If false, fall back to `docker compose exec` against the running container or `-f -` over stdin. |
| A2 | The production image's CWD (`/app`) is not writable by UID 1001 | §6 | If it is writable, the current `LOG_DIR='.'` would work by accident and the env change is only hygiene. Low impact either way. |
| A3 | `docker compose run` with `--entrypoint sh … -c` keeps the container env (including `DATABASE_URL`) available to the shell | §3 | Without it the script must pass `-e DATABASE_URL`, which re-exposes it on the host argv. Verified indirectly by `docs/DEPLOYMENT.md:174` using `--entrypoint npm` with env-dependent migrations, but not for a `sh -c` wrapper. |
| A4 | Restoring a dump produced by release N onto the release-N image yields a ledger that `db:migrate` accepts unchanged | §7 | If the dump carries a ledger from a *different* release the migrator rejects it (drift checks, `migration-state.ts:37-53`). The fixture must be produced by the same release whose image runs the job. |
| A5 | The typed-confirmation prompt can read from stdin without conflicting with the dump stream | §3 | Only true because the dump is fed via `-f -` *after* confirmation; ordering matters and the script must read the confirmation before opening stdin for psql. |
| A6 | `monitorEventLoopDelay().mean` returning `NaN` is a "no samples yet" state, not a bug | §5 | Reported as `0` if guarded; unguarded it serializes as `null` in JSON. Cosmetic. |

## Open Questions

1. **Should `restore.sh` run `db:migrate:prod` after a successful restore?**
   - What we know: the restored ledger matches the backup's release; a backup older than the running image needs a migration before the app is consistent.
   - What's unclear: whether that coupling belongs in `restore.sh` (a restore is then also an upgrade) or in `upgrade.sh` only.
   - Recommendation: do **not** migrate inside restore; print the exact `docker compose run … db:migrate:prod` line when the restored ledger count is below the image's migration count, and let `upgrade.sh` own the combined path.

2. **Does the prepare endpoint need to prove the file is readable by UID 1001, not just by the API process?**
   - What we know: the API runs as 1001, so `stat`/`read` success already proves readability.
   - What's unclear: whether a file created by a host-side cron (`docker compose exec -T db … > hostfile`, `docs/DEPLOYMENT.md:268`) ever lands in the volume at all — it does not, so those backups are invisible to the picker.
   - Recommendation: document that only files inside `BACKUP_DIR` (the volume) are restorable; the prepare endpoint's 404 message should say so.

3. **`/api/metrics` polling interval and its effect on the event-loop histogram.**
   - What we know: the histogram accumulates from process start; `mean` drifts toward the lifetime average.
   - What's unclear: whether operators want a windowed value.
   - Recommendation: ship cumulative values now, add `since` (ISO start time) to the payload so consumers can derive rates; windowing is a later change that does not break the shape.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|-------------|-----------|---------|----------|
| Node.js | everything | ✓ | 22.23.1 | — |
| Docker CLI | `restore.sh`, `upgrade.sh`, CI job | ✓ (`/opt/homebrew/bin/docker`) | — | — |
| Docker daemon | actually running the scripts | ✗ | — | Not needed to write/plan; required to execute. No local end-to-end run of the restore was possible this session. |
| `psql` / `pg_dump` on host | none (scripts run them in-container) | ✗ | — | Image provides 17.12 client (`Dockerfile:37`) |
| PostgreSQL 17 | integration tests, CI | ✗ locally / ✓ in CI service | 17.12 image | `RUN_DB_TESTS=1` gate keeps the suite green without it |

**Missing dependencies with no fallback:** Docker daemon — blocks local manual verification of the restore; the plan must rely on the CI job plus a `RUN_DB_TESTS=1` integration test for proof.

**Missing dependencies with fallback:** host `psql`/`pg_dump` — the scripts use the image's binaries by design.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | vitest 4.1.10 |
| Config file | `packages/backend/vitest.config.ts` (globals, node env, `setupFiles: ./src/tests/setup.ts`, 30 s timeouts, single thread) |
| Quick run command | `cd packages/backend && npx vitest run src/tests/<file>.test.ts` |
| Full suite command | `cd packages/backend && npx vitest run` |
| DB-backed subset | `RUN_DB_TESTS=1 DATABASE_URL=… npx vitest run src/tests/migration.integration.test.ts` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|--------------|
| OPS-01 | prepare rejects traversal / missing / zero-byte / wrong-format file | unit (route+service) | `npx vitest run src/tests/restore-prepare.test.ts` | ❌ Wave 0 |
| OPS-01 | prepare returns `./scripts/restore.sh <filename>` and flips maintenance | unit | same file | ❌ Wave 0 |
| OPS-01 | restore script: snapshot-fail / empty / bad-header / truncated / wrong-confirm / psql-fail exit codes | unit (spawn + fake docker) | `npx vitest run src/tests/restore-script.test.ts` | ❌ Wave 0 |
| OPS-01 | exact drop+both-schemas SQL restores a real dump and preserves the ledger | integration (`RUN_DB_TESTS=1`) | `RUN_DB_TESTS=1 npx vitest run src/tests/restore.integration.test.ts` | ❌ Wave 0 |
| OPS-01 (SC4) | invalid backup leaves current DB untouched | integration | same file — assert row counts before/after a failed restore | ❌ Wave 0 |
| OPS-02 | `db:migrate:prod` from the built image upgrades a previous-release dump (fresh/managed/no-op) | CI e2e | new `upgrade-from-fixture` job | ❌ Wave 0 (job) |
| OPS-02 | `upgrade.sh` aborts before migrate when the backup fails; writes `.upgrade-state.json` on success | unit (spawn + fake docker) | `npx vitest run src/tests/upgrade-script.test.ts` | ❌ Wave 0 |
| OPS-03 | `/api/metrics` shape, no PII keys, buckets sum to request count | unit | `npx vitest run src/tests/metrics.test.ts` | ❌ Wave 0 |
| OPS-03 | route normalization table | unit | same file | ❌ Wave 0 |
| OPS-03 | health body carries `mode` in both states | unit | `npx vitest run src/tests/health.test.ts` (extend existing) | ✅ extend |
| OPS-03 | maintenance: POST 503, GET 200, health/metrics exempt | unit | `npx vitest run src/tests/maintenance.test.ts` | ❌ Wave 0 |
| OPS-03 | `cadence.log` is JSON lines, rotates at threshold, `.1` holds previous | unit | `npx vitest run src/tests/rotating-file-stream.test.ts` | ❌ Wave 0 |
| OPS-03 | booted image serves `/api/metrics` + `/api/health` with DB signals | CI e2e | extend `production-image-smoke` | ✅ extend |

### Success Criteria → Check

| ROADMAP criterion | Concrete automated check |
|---|---|
| 1. Admin restores from a selected backup; app serves restored data | `restore.integration.test.ts` (restores a dump containing a marker row) + CI job boots the image against the restored DB and asserts `GET /api/dashboard`-level query via a seeded row count |
| 2. Upgrade/migration path documented and automated for fresh/legacy/adoption/no-op | existing `migration-matrix` (already covers fresh/legacy/adoption/no-op, `ci.yml:74-104`) **plus** new `upgrade-from-fixture` (previous-release dump → new image) |
| 3. Health/metrics endpoint with DB, process, request signals + structured logs | `metrics.test.ts` key/contract assertions + `production-image-smoke` curl of `/api/metrics` + `rotating-file-stream.test.ts` |
| 4. Restore rejects invalid backup, DB untouched | `restore-prepare.test.ts` (4 rejection branches) + `restore.integration.test.ts` before/after row counts |

### Sampling Rate

- **Per task commit:** `cd packages/backend && npx vitest run src/tests/<touched>.test.ts` (all new tests are < 2 s except spawn tests, still < 5 s)
- **Per wave merge:** `cd packages/backend && npx vitest run`
- **Phase gate:** full suite green, plus the new CI job green, before `/gsd-verify-work`

### Wave 0 Gaps

- [ ] `packages/backend/src/tests/maintenance.test.ts` — OPS-03 guard
- [ ] `packages/backend/src/tests/metrics.test.ts` — OPS-03 shape/normalization
- [ ] `packages/backend/src/tests/restore-prepare.test.ts` — OPS-01 validation
- [ ] `packages/backend/src/tests/restore-script.test.ts` — OPS-01 script exit codes (spawn + fake `docker`)
- [ ] `packages/backend/src/tests/upgrade-script.test.ts` — OPS-02 script exit codes
- [ ] `packages/backend/src/tests/rotating-file-stream.test.ts` — OPS-03 rotation
- [ ] `packages/backend/src/tests/restore.integration.test.ts` — gated by `RUN_DB_TESTS=1`
- [ ] `ci/fixtures/previous-release.sql` — OPS-02 fixture (generated once, committed)
- [ ] `.github/workflows/ci.yml` `upgrade-from-fixture` job — OPS-02 e2e
- [ ] No framework install needed (vitest present); no shared fixtures needed beyond a `mkdtemp` helper

## Security Domain

`workflow.security_enforcement` is absent from `.planning/config.json` → treat as **enabled**.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes (unchanged) | existing JWT middleware (`middleware/auth.middleware.ts`); prepare endpoint sits behind `authenticate, adminAuth` (`admin.routes.ts:9`) |
| V3 Session Management | no | untouched |
| V4 Access Control | yes | `adminAuth` on prepare; metrics is public **by design** (D-13) and must contain zero per-user data |
| V5 Input Validation | yes | Zod at startup (`env.ts:20-25`); filename resolved + prefix-checked; format/tail checks before any SQL |
| V6 Cryptography | no new use | never hand-roll; JWT via `jose`; no crypto added by this phase |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Path traversal via `filename` (`../../etc/passwd`, absolute path) | Tampering | `path.isAbsolute` reject, `basename` equality, resolved-prefix check |
| Command injection into `pg_dump`/`psql` | Tampering / Elevation | `spawn` without a shell (`admin.service.ts:140-145`); scripts pass argv arrays, never `eval`; SQL is a constant string |
| Secret disclosure via argv or logs | Information Disclosure | URL expanded inside the container (`"$DATABASE_URL"`), redaction on any stderr (`admin.service.ts:183` pattern) |
| Restore of a malicious/garbage dump that executes psql meta-commands | Tampering | 17.6+ dumps self-restrict with `\restrict`; still require operator confirmation and only accept files from `BACKUP_DIR` (operator-controlled) |
| Public metrics used for enumeration | Information Disclosure | route-class only, no ids/emails/SQL; response-shape test asserts absence |
| DoS by repeated prepare calls | Denial of Service | prepare is idempotent and cheap; a second call during maintenance is blocked by the guard (it is a POST) |
| Restoring a dump that drops the audit trail | Repudiation | the pre-restore snapshot plus `.upgrade-state.json` are the record; log `restore.prepare` and `restore.applied` at `info` with filename (never URL) |

## Sources

### Primary (HIGH confidence — read in this session)
- `src/bin/pg_dump/pg_dump.c` and `pg_backup_archiver.c` @ `REL_17_STABLE` — header/restrict placement (`archiver.c:448,464,804,812`), `CREATE SCHEMA` emission (`pg_dump.c:10797`), `public` not created (`pg_dump.c:1838`), `PGDMP` magic (`archiver.c:4009`)
- `node_modules/pg-pool/index.js:501-515` — pool getters
- `node_modules/pino/pino.js:224`, `node_modules/pino/lib/multistream.js:105-145`, `node_modules/pino/lib/tools.js:331` — multistream availability and transport/stream exclusivity
- Live Node 22.23.1 probe of `monitorEventLoopDelay` — nanosecond units, `NaN` before first sample
- Repo files cited inline throughout (`app.ts`, `health.routes.ts`, `admin.service.ts`, `env.ts`, `db/index.ts`, `migration-*.ts`, `Dockerfile`, `docker-compose.yml`, `ci.yml`, `docs/DEPLOYMENT.md`, `docs/CONFIGURATION.md`)

### Secondary (MEDIUM confidence — official docs)
- https://www.postgresql.org/docs/17/app-psql.html — `-1` requires `-c`/`-f`, `ON_ERROR_STOP` interaction, `-f -`
- https://www.postgresql.org/docs/17/functions-admin.html#FUNCTIONS-ADMIN-SIGNAL — `pg_terminate_backend` privileges
- https://www.postgresql.org/docs/17/release-17-6.html and CVE-2025-8714 — `\restrict` introduction
- https://www.postgresql.org/docs/current/app-pgdump.html — `--restrict-key`, format list
- https://hub.docker.com/_/postgres — `POSTGRES_USER` is a superuser; 17-alpine resolves to 17.12

### Tertiary (LOW confidence)
- Docker Compose `run` volume/env inheritance (assumption A1/A3) — not verifiable without a daemon; converted into a CI probe.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions read from `node_modules`, no new packages
- Postgres restore semantics: HIGH — read from the PostgreSQL 17 source tree, not memory
- Architecture (maintenance/metrics/pino): HIGH for mechanics, MEDIUM for the exact module split
- Host scripts + CI: MEDIUM — design is sound, execution unverified locally (no Docker daemon)
- Pitfalls: HIGH — each maps to a specific line of code or doc sentence

**Research date:** 2026-12-03
**Valid until:** 2027-01-02 (30 days; re-check if `postgres:17-alpine` moves past 17.12 or `pino` major changes)


