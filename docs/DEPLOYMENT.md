<!-- generated-by: gsd-doc-writer -->
# Deployment

Cadence is designed for self-hosted deployment via Docker Compose on a Linux VPS or home server. The deployment runs two core containers (PostgreSQL 17 database and the Node.js backend application) plus an optional web development container. The backend serves the React single-page application (SPA) in production.

## Prerequisites

- **Docker** (version 24 or later) and **Docker Compose** (version 2.20 or later, or the Docker Compose plugin)
- **Server** with at least 1 GB RAM and a x86_64 or arm64 processor
  <!-- VERIFY: 1 GB RAM minimum is a guideline for a $5-20/month VPS tier or home server. Actual requirements depend on concurrent user load and database size. -->
- **Linux** (Ubuntu 22.04+, Debian 12+, or any distribution with a recent kernel) — macOS or Windows Docker Desktop also work for evaluation but are not recommended for production
- **Domain name** (optional for production with SSL — see "Production considerations" below)
- `git` to clone the repository

## Quick Deploy

1. Clone the repository on the target server:

   ```bash
   git clone <repository-url> cadence
   cd cadence
   ```

2. Create a `.env` file in the project root with at least the required variables:

   ```bash
   printf 'DB_PASSWORD=%s\nJWT_SECRET=%s\n' \
     "$(openssl rand -hex 24)" "$(openssl rand -hex 64)" > .env
   ```

   Both values are generated, not copied, on purpose: `.env.example` ships empty
   placeholders so the stack fails closed instead of booting with a published
   secret. Hex passwords are URL-safe, so they need no encoding in `DATABASE_URL`.

   See the [Configuration section](#configuration) below for all available variables.

3. Build the production image and start only PostgreSQL:

   ```bash
   docker compose build --no-cache backend
   docker compose up -d --no-deps db
   ```

   These first-deploy steps assume a fresh database. If the PostgreSQL volume already contains data, stop and follow [Safe cutover when updating](#updating) before starting the backend.

4. Take and verify a backup, then migrate from a new one-off container:

   ```bash
   backup_file="cadence-backup-$(date +%Y%m%d-%H%M%S).sql"
   docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$backup_file"
   test -s "$backup_file"

   docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
   docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
   ```

   The second migration command must succeed as a no-op.

5. Start and verify the application:

   ```bash
   docker compose up -d --no-deps backend
   curl http://localhost:3000/api/health
   ```

   Expected response:

   ```json
   {
     "data": {
       "status": "ok",
       "db": "connected",
       "uptime": 12.34
     },
     "error": null
   }
   ```

The backend listens on port 3000 by default. The first request may take a few seconds while the database container initialises.

## Configuration

### Environment variables

All variables are read from the process environment at startup. Docker Compose forwards them from the host's environment or the `.env` file. A full reference is available in [CONFIGURATION.md](CONFIGURATION.md#environment-variables).

Required variables for deployment:

| Variable | Required | Default | Description |
|---|---|---|---|
| `DB_PASSWORD` | **Yes** | — | PostgreSQL password. Used by `docker-compose.yml` only — not read by the application. |
| `JWT_SECRET` | **Yes** | — | Secret key for signing JWT tokens. Must be at least 32 characters. Generate with `openssl rand -hex 64`. |
| `DATABASE_URL` | No (inferred) | `postgres://cadence:{DB_PASSWORD}@db:5432/cadence` | Connection string. Docker Compose constructs this automatically from `DB_USER`, `DB_PASSWORD`, and `DB_NAME`. Set explicitly only when connecting to an external database. |

Optional variables:

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Host port mapped to the backend container. |
| `WEB_PORT` | `5173` | Host port mapped to the web dev container (if running with the `dev` profile). |
| `DB_USER` | `cadence` | PostgreSQL user name (docker-compose only). |
| `DB_NAME` | `cadence` | PostgreSQL database name (docker-compose only). |
| `BACKUP_DIR` | `/var/backups/cadence` | Absolute directory path for `pg_dump` backups inside the container. Compose also uses it as the `cadence_backups` volume target, so both move together. Must be writable by UID 1001. A relative or empty value fails startup validation. |
| `LOG_LEVEL` | `info` | Logging verbosity. One of `fatal`, `error`, `warn`, `info`, `debug`, `trace`. |
| `CORS_ORIGIN` | `*` | Allowed CORS origin. Set to the frontend URL in production (e.g., `https://cadence.example.com`). |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Access token lifetime. |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | Refresh token lifetime. |
| `HOST` | `0.0.0.0` | Backend bind address within the container. |
| `VITE_API_PROXY_TARGET` | `http://backend:3000` | Vite proxy target for the web dev container. |

### The .env file

Docker Compose reads variables from a `.env` file in the project root automatically. `.env.example` is a template with all supported variables, but its `DB_PASSWORD` and `JWT_SECRET` are deliberately empty — generate them before starting anything (see [Quick Deploy](#quick-deploy)).

Minimal production `.env` (generate the values, do not reuse the placeholders):

```bash
DB_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 64)
```

### Port conflicts

If port 3000 is already in use on the host, change the host-side mapping:

```bash
PORT=8080 docker compose up -d
```

The backend will be reachable on port 8080. The container-internal port remains 3000.

## Services

### Docker Compose services

The `docker-compose.yml` defines two default services and one development-only service:

**`db`** — PostgreSQL 17 Alpine database:
- Health check via `pg_isready`
- Persistent volume at `/var/lib/postgresql/data`
- Configured via `DB_USER`, `DB_PASSWORD`, `DB_NAME`

**`backend`** — Express API server and the production SPA:
- Builds from `Dockerfile` (four-stage production build)
- Serves the compiled React SPA from `packages/web/dist` on the same port as the API
- Runs as non-root `cadence` user (UID 1001)
- Image health check at `GET /api/health`, inherited by Compose rather than duplicated
- Waits for the `db` health check before starting
- Persists backups in the `cadence_backups` volume mounted at `BACKUP_DIR`

**`web`** — Vite dev server (development only):
- Declared with `profiles: [dev]`, so a plain `docker compose up` does not start it
- Builds from `Dockerfile.web` (node:22-alpine)
- Runs as non-root `cadence` user (UID 1001)
- Exposes port `5173`
- Proxies `/api` requests to the backend via `VITE_API_PROXY_TARGET`
- Runs in `development` mode with hot-reload

Start the dev server explicitly with `docker compose --profile dev up -d web`. Production does not run a separate web or nginx container: the backend image builds the SPA and serves it itself.

## Database Setup

### Automatic initialisation

On first `docker compose up -d`, the PostgreSQL container creates the database and user specified by `DB_USER`, `DB_PASSWORD`, and `DB_NAME`. The backend container waits for the database health check to pass before starting (configured in `docker-compose.yml` via `depends_on.condition: service_healthy`).

### Migrations

Database schema migrations are applied by the compiled production runner in `dist/db/migrate.js`. The production image contains the complete `packages/backend/migrations/` tree, including `meta/`, and only production dependencies. It does not contain Drizzle Kit, `tsx`, or the TypeScript source tree.

**The image does not run migrations automatically on startup.** Never run `npx drizzle-kit migrate`, `npm run db:migrate`, or `docker compose exec` against an old backend container for a production schema change. Use a new one-off container created from the newly built image:

```bash
docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
```

For an existing unmanaged database, the adoption command is:

```bash
docker compose run --rm --no-deps --entrypoint npm backend run db:adopt:prod -w packages/backend -- --confirm-backup
```

Use adoption only after the exact 13-table classification and backup checks in [Safe cutover when updating](#updating). The `--confirm-backup` flag is an operator acknowledgement; it does not create, verify, or retain a backup.

### Seed data

The development seed command uses `tsx`, which is intentionally absent from the production runner. Do not run `docker compose exec backend npm run db:seed` against the production image or install development dependencies into it. Load optional seed data through a separate controlled process before cutover.

## First Admin User

The first user who registers via `POST /api/auth/register` is automatically assigned the admin role (`isAdmin: true`). This is determined at the application level in `packages/backend/src/services/auth.service.ts`:

```typescript
const existingUsers = await db.select({ id: users.id }).from(users).limit(1);
const isAdmin = existingUsers.length === 0;
```

To create the first admin user after deployment:

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"your-strong-password","name":"Admin"}'
```

All subsequent registrations will receive a regular (non-admin) role.

## Backup Management

### Manual backup via admin API

Backups are triggered on demand by an admin user and produce plain SQL dumps via `pg_dump`.

```bash
# Trigger a backup (requires admin JWT token)
curl -X POST http://localhost:3000/api/admin/backup \
  -H "Authorization: Bearer <admin-token>"

# Response
{"data":{"jobId":"<uuid>","filename":"cadence-backup-...sql"},"error":null}
```

### Listing backups

```bash
curl http://localhost:3000/api/admin/backups \
  -H "Authorization: Bearer <admin-token>"

# Response
{"data":[{"filename":"cadence-backup-...sql","sizeBytes":12345,"createdAt":"..."}],"error":null}
```

### Backup location

Backups are written to the directory named by `BACKUP_DIR` (default `/var/backups/cadence`). Compose mounts the `cadence_backups` named volume at `${BACKUP_DIR:-/var/backups/cadence}`, so the application path and the mount target always move together.

- The default path is created and owned by UID 1001 in the image, and a fresh named volume inherits that ownership automatically.
- A custom `BACKUP_DIR` must point at a directory that already exists and is writable by UID 1001. Docker only seeds ownership for the default path baked into the image, so create the directory and give it UID 1001 ownership on the host (bind mount) or from a one-off root container before starting the backend.
- Changing `BACKUP_DIR` after first use mounts a new, empty volume; existing dumps stay in the previous volume.

The host scripts (`scripts/upgrade.sh` and the restore orchestrator) resolve `BACKUP_DIR` and `PORT` the
same way Compose does — an exported value wins, otherwise they are read from
`.env` — and they never pass a host-only `-e BACKUP_DIR`. Before taking a
snapshot they prove the path survives a `--rm` container (write a probe in one
container, read it from a second), so a snapshot can never be written to an
image-only directory that disappears with the container.

> **Warning:** `docker compose down -v` deletes the `cadence_backups` volume along with `postgres_data`. Use `docker compose down` (without `-v`) for normal operation.

`pg_dump` runs asynchronously (`spawn`, no shell) with a 5-minute timeout. The
request waits for the dump to finish while the event loop stays free, so
`GET /api/health` keeps answering during a long backup. The endpoint returns
`{"jobId", "filename"}` only after a successful dump; on failure it returns a
`500 BACKUP_FAILED` with the captured `pg_dump` stderr.

The dump is written to `<filename>.tmp` and renamed to `cadence-backup-*.sql`
only when `pg_dump` exits 0. A failed or interrupted dump is deleted, so a
0-byte or half-written file never appears in the backup list.

### Backup via cron (recommended)

The admin API does not schedule automatic backups. Add a cron job on the host to trigger backups on a schedule:

```bash
# Run daily at 3:00 AM
0 3 * * * curl -X POST http://localhost:3000/api/admin/backup \
  -H "Authorization: Bearer <admin-token>" \
  -H "Content-Type: application/json" >> /var/log/cadence-backup.log 2>&1
```

Alternatively, dump from the database container into a host directory you own:

```bash
mkdir -p ./backups
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > "./backups/cadence-backup-$(date +%Y%m%d-%H%M%S).sql"
```

The redirect runs on the host, so `./backups` must exist on the host. Do not
target `/var/backups/cadence`: that path now lives inside the `cadence_backups`
volume, not on the host.

### Restoring a backup

The API **prepares** a restore; it never drops the live schema. Applying a backup
runs `scripts/restore-apply.sh` inside a one-off container from the production
image, so the prepared command works from any directory with a
`docker-compose.yml` — the repository scripts are not needed. (`scripts/restore.sh`
remains a host orchestrator for a repository checkout: it adds a typed filename
confirmation, then stops the backend, runs the same in-image apply and restarts.)

1. Prepare the restore. In the admin **Backups** page choose **Prepare restore**,
   or call the endpoint directly with the backup's filename:

   ```bash
   curl -X POST http://localhost:3000/api/admin/restore/prepare \
     -H "Authorization: Bearer <admin-token>" \
     -H "Content-Type: application/json" \
     -d '{"filename":"cadence-backup-2026-12-03T19-00-00-000Z.sql"}'
   ```

   ```json
   {"data":{"command":"docker compose stop backend; docker compose run --rm --no-deps -T -e RESTORE_CONFIRM='cadence-backup-2026-12-03T19-00-00-000Z.sql' --entrypoint sh backend /app/scripts/restore-apply.sh 'cadence-backup-2026-12-03T19-00-00-000Z.sql'; status=$?; docker compose up -d --no-deps backend; exit $status","filename":"cadence-backup-2026-12-03T19-00-00-000Z.sql","backup":{"sizeBytes":20480,"createdAt":"2026-12-03T19:00:00.000Z"},"mode":"maintenance"},"error":null}
   ```

   Preparing validates the file — it must resolve inside `BACKUP_DIR`, be
   non-empty, have a filename limited to letters, digits, `.`, `_` and `-`, and
   carry both the `PostgreSQL database dump` banner and the
   trailing `PostgreSQL database dump complete` sentinel — and then puts the
   application in **maintenance mode**: `POST`/`PUT`/`PATCH`/`DELETE` return
   `503 MAINTENANCE`, reads before the apply keep working, and `/api/health`
   reports `"mode": "maintenance"`. A validation failure returns
   `400 RESTORE_INVALID` (or `404 RESTORE_NOT_FOUND`) and changes no state.

2. Run the returned command from any directory that has the `docker-compose.yml`
   (no repository checkout needed). It stops the backend, applies the dump in a
   one-off container from the production image, and starts the backend again
   whether the apply succeeded or rolled back:

   ```bash
   docker compose stop backend; docker compose run --rm --no-deps -T -e RESTORE_CONFIRM='cadence-backup-2026-12-03T19-00-00-000Z.sql' --entrypoint sh backend /app/scripts/restore-apply.sh 'cadence-backup-2026-12-03T19-00-00-000Z.sql'; status=$?; docker compose up -d --no-deps backend; exit $status
   ```

   The filename is single-quoted everywhere and the confirmation travels as a
   `RESTORE_CONFIRM` environment value, so a hostile name cannot become shell
   syntax. If you keep a repository checkout, `./scripts/restore.sh <filename>`
   is the same apply with an added typed-filename prompt.

What the restore guarantees:

- **A pre-restore snapshot first.** It dumps the current database to
  `BACKUP_DIR/cadence-backup-prerestore-<UTC>.sql` and aborts if that dump fails
  or is empty. That file is the undo path and appears in the admin backup list.
- **One transaction, with the backend stopped.** It stops the backend (the only
  client, and the one thing that could reconnect through the pool and hold an
  `ACCESS SHARE` lock), terminates any other client backends, then runs
  `DROP SCHEMA public CASCADE; DROP SCHEMA drizzle CASCADE; CREATE SCHEMA public;`
  and the dump inside `psql --single-transaction -v ON_ERROR_STOP=1`, with a 30 s
  lock timeout. Any error rolls the whole restore back; the database is unchanged.
  The backend is started again whether the apply committed or rolled back.
- **Maintenance ends with the restart.** The in-memory flag is not cleared
  explicitly; the script restarts the backend after applying, which clears it.
- **A post-restore check.** It requires the restored `users` table to hold at
  least as many rows as the dump contains and a `2xx` `/api/health` (polled, since
  the backend has just been restarted), and tells you when the restored ledger is
  older than the image's migrations — apply them with `db:migrate:prod` before
  serving traffic.

Limits, stated plainly:

- Only files inside the `BACKUP_DIR` volume are restorable. A dump elsewhere on
  the host must be copied into the volume first.
- Writes are refused and reads fail while the apply runs: the script stops the
  backend, so it answers nothing between the stop and the restart after the
  transaction. The window is the duration of the restore itself.
- Directory-format (`pg_dump -Fd`) and compressed dumps are rejected; restore
  needs a plain SQL file.
- A backup older than the running image restores an older ledger. Follow the
  printed `db:migrate:prod` hint before serving traffic.

Restore exit codes:

| Code | Meaning |
|---|---|
| `2` | Usage error, or a filename containing `/`, `.`, or `..` |
| `3` | Backup validation failed (missing, empty, not a plain dump, truncated) |
| `4` | Pre-restore snapshot failed or is empty; metadata could not be read |
| `5` | Typed confirmation did not match the filename |
| `6` | `psql` failed; the transaction was rolled back |
| `7` | Post-restore check failed (fewer `users` rows than the dump, unhealthy probe) |

## Updating

### Safe cutover

`scripts/upgrade.sh` automates the risky part of a release: a verified pre-upgrade
backup, a migration from the supplied image in a one-off container, a recreate of
only the backend, and a readiness poll. Run it from the repository root after the
new image is available locally:

```bash
# If you build from source, build first; the script never pulls or builds (D-10).
docker compose build backend

./scripts/upgrade.sh
```

The script performs, in order:

1. `pg_dump` into `BACKUP_DIR/cadence-backup-preupgrade-<UTC>.sql`. A failed or
   empty dump aborts before anything can touch the database.
2. Migrate from the service image through a new one-off container — the migrations
   always come from the image being deployed, never from a running old container:

   ```bash
   docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
   ```

3. Recreate only the backend with `docker compose up -d --no-deps --no-build backend`.
   `--no-build` is deliberate: a missing image fails loudly instead of compiling a
   dirty working tree.
4. Poll `http://localhost:$PORT/api/health` until it returns `2xx` (60 attempts,
   1 s apart by default; override with `HEALTH_ATTEMPTS` / `HEALTH_INTERVAL`). On
   timeout it prints the last health body.
5. Write `.upgrade-state.json` in the repository root with the installed image ID,
   the pre-upgrade backup filename, and a timestamp. The file is gitignored, holds
   no connection string, and is the rollback breadcrumb.

Upgrade exit codes:

| Code | Meaning |
|---|---|
| `2` | Usage or precondition failure (for example Docker/Compose unavailable) |
| `4` | Pre-upgrade backup failed or is empty; nothing was migrated |
| `5` | Migration failed; the backup path is printed |
| `6` | Backend recreate failed; the backup path is printed |
| `7` | Health did not return `2xx`; the last health body is printed |
| `8` | Upgrade succeeded but the state file could not be written, or the image could not be resolved |

The script never rolls back automatically. On failure, or when you choose to go
back:

1. Restore the pre-upgrade backup (works from any directory with `docker-compose.yml`):
   `docker compose stop backend`, then
   `docker compose run --rm --no-deps -T -e RESTORE_CONFIRM='<pre-upgrade-backup-filename>' --entrypoint sh backend /app/scripts/restore-apply.sh '<pre-upgrade-backup-filename>'`,
   then `docker compose up -d --no-deps backend`.
2. Deploy the previous image (the successful upgrade's `.upgrade-state.json`
   records the image it installed).
3. If that release expects an older schema, run its documented migration step.

#### What the script does not classify

`db:migrate:prod` refuses unsupported drift, but it does not say *why*. If you are
upgrading an unfamiliar or legacy database for the first time, classify it once
(after a backup). Run this query against the running database:

```bash
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
WITH app_tables AS (
  SELECT tablename FROM pg_tables WHERE schemaname = 'public'
), ledger AS (
  SELECT to_regclass('drizzle.__drizzle_migrations') AS drizzle_ledger
)
SELECT CASE
  WHEN NOT EXISTS (SELECT 1 FROM app_tables)
   AND (SELECT drizzle_ledger IS NULL FROM ledger)
    THEN 'fresh'
  WHEN (SELECT drizzle_ledger IS NOT NULL FROM ledger)
    THEN 'managed'
  WHEN (SELECT array_agg(tablename ORDER BY tablename COLLATE "C") FROM app_tables) = ARRAY[
    'activity_entries', 'club_members', 'clubs', 'friendships', 'messages',
    'plan_templates', 'plan_weeks', 'plan_workouts', 'plans', 'refresh_tokens',
    'users', 'workout_comments', 'workout_logs'
  ]::text[] THEN 'unmanaged'
  ELSE 'stop: missing/extra tables or unsupported ledger'
END AS classification
FROM ledger;
SQL
```

Classification rules:

- **`fresh`**: no public application tables and no `drizzle.__drizzle_migrations` ledger.
- **`managed`**: `drizzle.__drizzle_migrations` exists. This includes managed legacy databases with outstanding migrations. The migration runner still performs its drift checks.
- **`unmanaged`**: no Drizzle ledger and exactly the 13 public application tables listed in the query, with no extra public tables.
- **Anything else**: fail closed. Partial schemas, missing/extra tables, and `public.__drizzle_migrations` are unsupported drift. Do not migrate, adopt, or start the backend until investigated.

For `fresh` and `managed`, `upgrade.sh` runs the one-off migration command above.
For `unmanaged`, adopt the exact 13-table schema only after confirming and
retaining the backup:

```bash
docker compose run --rm --no-deps --entrypoint npm backend run db:adopt:prod -w packages/backend -- --confirm-backup
```

`--confirm-backup` is an operator acknowledgement; it does not create, verify, or
retain a backup. Never use `docker compose exec backend` for a schema command: it
can target the old backend image. Never use `npx drizzle-kit migrate` in the
production runner, and do not add development dependencies to make it work.

#### Verify the no-op

After `upgrade.sh` reports success, run the compiled migration command once more in
another new one-off container:

```bash
docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
```

This second run must exit successfully as a no-op, without applying an additional
migration. If it fails or applies anything, keep the backend stopped and
investigate; do not bypass drift checks. Only then start serving traffic —
`upgrade.sh` has already recreated the backend, so this check follows a healthy
health probe rather than replacing it. Do not run old and new backend writers
against the database during the schema change.

## Monitoring

### Health endpoint (public)

```bash
GET /api/health
```

Returns `200` with a readiness body when the database probe succeeds:

```json
{
  "data": {
    "status": "ok",
    "timestamp": "2026-07-18T12:00:00.000Z",
    "db": "connected",
    "uptime": 3600,
    "mode": "normal"
  },
  "error": null
}
```

Returns `503` with the same body shape when the database is unreachable:

```json
{
  "data": {
    "status": "degraded",
    "timestamp": "2026-07-18T12:00:00.000Z",
    "db": "error",
    "uptime": 3600,
    "mode": "normal"
  },
  "error": null
}
```

`mode` is always present — `normal` or `maintenance` — so an omitted field can
never be mistaken for normal operation. It becomes `maintenance` after an admin
prepares a restore and stays there until the backend restarts. `/api/health` and
`/api/metrics` remain reachable in maintenance mode; other `GET`s keep working
until the restore applies, while mutations return `503 MAINTENANCE`. During the
apply itself, reads can fail for the seconds the schema lock is held.

A `503` makes the Docker `HEALTHCHECK` fail, so `docker compose ps` reports the container as `unhealthy`. The process stays up and returns to `200` automatically when PostgreSQL becomes reachable again.

The Dockerfile configures the container health check using this endpoint and derives the port from `process.env.PORT`:

```
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
```

A backup no longer blocks the event loop; `pg_dump` runs asynchronously, so `/api/health` keeps answering during a long dump.

### Metrics endpoint (public)

```bash
GET /api/metrics
```

Returns `200` with aggregate process, database-pool, and HTTP counters. It is public
by design — no authentication — and contains no user IDs, emails, parameterized
routes, or SQL text:

```json
{
  "data": {
    "since": "2026-12-03T19:00:00.000Z",
    "uptimeSeconds": 3600,
    "mode": "normal",
    "process": {
      "rssBytes": 123456789,
      "heapUsedBytes": 45678901,
      "heapTotalBytes": 56789012,
      "eventLoop": { "meanMs": 1.2, "maxMs": 15.4, "p99Ms": 8.1 }
    },
    "db": {
      "pool": { "total": 3, "idle": 2, "waiting": 0, "expired": 0 },
      "probe": { "ok": true, "lastLatencyMs": 1.4, "lastCheckedAt": "2026-12-03T20:00:00.000Z", "failures": 0 }
    },
    "http": {
      "requests": 42,
      "status4xx": 1,
      "status5xx": 0,
      "routes": {
        "/api/plans": {
          "count": 10,
          "avgMs": 8.2,
          "p95Ms": 19.5,
          "buckets": { "5": 2, "10": 4, "25": 3, "50": 1, "+Inf": 0 }
        }
      }
    }
  },
  "error": null
}
```

- `since` marks process start (or the last in-process metrics reset); counters are
  cumulative from that point, not a rolling window.
- Route classes are normalized (`/api/plans/<uuid>` → `/api/plans/:id`, long opaque
  segments → `:token`), capped at 50 classes with overflow folded into `other`, so
  the payload cannot grow with client-supplied IDs.
- Duration buckets are per-class counts at 5, 10, 25, 50, 100, 250, 500, 1000,
  2500, and 5000 ms plus `+Inf`; a class's buckets sum to its `count`.
- `db.probe` is recorded from `/api/health`'s existing `SELECT 1`, not a second
  query, so polling health (the Docker `HEALTHCHECK` does, every 30 s) also feeds
  the metrics.

### Admin health endpoint

```bash
GET /api/admin/health
Authorization: Bearer <admin-token>
```

Returns additional detail including memory usage, uptime in human-readable format, and pool connection count.

### Admin log viewer

```bash
GET /api/admin/logs?level=error&limit=50
Authorization: Bearer <admin-token>
```

Level filters by log level (e.g., `error`, `info`). Limit caps the number of returned lines (max 500, default 50). The viewer reads `LOG_DIR/cadence.log` (default `/var/log/cadence`).

In production, pino **dual-writes** newline-delimited JSON to stdout and to
`cadence.log`, so `docker compose logs` and the viewer show the same structured
lines. Development keeps the colorized `pino-pretty` stdout output and does not
write the file.

The file rotates at ~10 MB to `cadence.log.1`, keeping one previous file. The
viewer reads only `cadence.log`, so entries older than the most recent rotation
are not shown — read them from the container when you need them:

```bash
docker compose exec backend sh -c 'cat "$LOG_DIR/cadence.log.1"'
```

`LOG_DIR` must be absolute and defaults to `/var/log/cadence`; Compose mounts the
`cadence_logs` volume there so logs survive a container recreate. If the directory
is not writable, the process logs a warning and continues stdout-only instead of
crashing at startup.

### Docker health

```bash
docker ps --filter "name=cadence"
docker compose ps
docker compose logs --tail=50 backend
```

## Troubleshooting

### Container exits immediately

Check the logs:

```bash
docker compose logs backend
```

Common causes:
- `JWT_SECRET` is missing or shorter than 32 characters — the app exits with a validation error.
- `DATABASE_URL` is invalid or the database is unreachable — the app exits because the connection URL fails Zod URL validation.

### Database connection refused

The backend container waits for the `pg_isready` health check on the database container. If the database fails to initialise, check:

```bash
docker compose logs db
```

Ensure `DB_USER`, `DB_PASSWORD`, and `DB_NAME` are consistent between the two services in `docker-compose.yml`.

### Permission errors for backups

The backup directory named by `BACKUP_DIR` (default `/var/backups/cadence`) must be writable by the container user (UID 1001, `cadence`). For the default path the image and the `cadence_backups` named volume handle this; no host setup is needed.

For a bind-mount deployment, create the host directory and give it the container user's ownership:

```bash
sudo mkdir -p /var/backups/cadence
sudo chown 1001:1001 /var/backups/cadence
```

A custom `BACKUP_DIR` always needs its directory pre-created and chowned to UID 1001 before the backend starts — on the host for a bind mount, or from a one-off root container writing into the named volume. Docker only seeds ownership for the default path baked into the image.

### Migration errors

If `db:migrate:prod` fails, keep the backend stopped. Verify that PostgreSQL is running and inspect the connection target without printing the password:

```bash
docker compose ps db
docker compose logs --tail=50 db
docker compose run --rm --no-deps --entrypoint node backend -e "const u = new URL(process.env.DATABASE_URL); console.log(u.protocol, u.host, u.pathname)"
```

Re-run the classification query from [Safe cutover](#safe-cutover). Do not bypass drift checks or fall back to `docker compose exec backend npm run db:migrate`; that can use the old image and development-only tooling.

## Production Considerations

### SSL / Reverse proxy

Cadence does not include TLS termination. Place a reverse proxy in front of the backend to handle HTTPS.

Minimal Caddy configuration (`Caddyfile`):

```
cadence.example.com {
    reverse_proxy localhost:3000
}
```

Minimal nginx configuration:

```nginx
server {
    listen 443 ssl;
    server_name cadence.example.com;

    ssl_certificate /etc/ssl/certs/cadence.crt;
    ssl_certificate_key /etc/ssl/private/cadence.key;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

<!-- VERIFY: The reverse proxy configuration shown above is a template. Actual SSL certificates, DNS records, and proxy settings depend on the deployment environment and domain registrar. Use Let's Encrypt (Certbot / Caddy automatic TLS) for certificate issuance. -->

Set `CORS_ORIGIN` to the public URL when using a custom domain:

```bash
CORS_ORIGIN=https://cadence.example.com
```

### Resource limits

Add resource constraints to the Docker Compose services for production deployments. Unbounded containers can exhaust host memory under load.

```yaml
services:
  db:
    # ... existing configuration ...
    deploy:
      resources:
        limits:
          memory: 512M
    # Alternative: docker-compose v2 style
    mem_limit: 512m

  backend:
    # ... existing configuration ...
    deploy:
      resources:
        limits:
          memory: 256M
    mem_limit: 256m
```

<!-- VERIFY: Memory limit values of 512 MB for PostgreSQL and 256 MB for the backend are starting recommendations. Actual requirements depend on user count, concurrent requests, and database size. Monitor with `docker stats` and adjust. -->

### Backup scheduling

As noted in [Backup management](#backup-management), the application does not include a built-in scheduler. Set up a host cron job or systemd timer to run backups daily. Consider off-site backup rotation (e.g., `rsync` or `rclone` to an object store).

### Database persistence

The `postgres_data` Docker volume persists the database. Back up the volume directory (`/var/lib/docker/volumes/cadence_postgres_data/_data`) alongside SQL dumps for point-in-time recovery.

### Frontend build

The production image builds the React SPA during `docker build` and serves it from `packages/web/dist` on the backend port, so production runs a single container. There is no separate frontend build step and no separate web server in production; the `web` Compose service is a Vite dev server behind `profiles: [dev]` for local development only.

To confirm the SPA shipped, request `/` from the running container — it returns the application HTML:

```bash
curl --fail http://localhost:3000/
```

### Docker socket access

The backend container does not require Docker socket access. No special capabilities or volume mounts (beyond `postgres_data`) are required for normal operation.
