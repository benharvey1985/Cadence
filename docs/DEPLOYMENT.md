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

```bash
# Stop the application (keep the database running)
docker compose stop backend

# Drop and recreate the database, then restore
docker compose exec -T db psql -U cadence -d cadence -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
docker compose exec -T db psql -U cadence -d cadence < /path/to/backup.sql

# Restart the application
docker compose start backend
```

## Updating

### Safe cutover

Use this sequence for every schema update. It deliberately keeps the old backend from running migrations and ensures the schema command comes from the new image.

1. Pull the release and build the new backend image while the old backend is still running:

   ```bash
   git pull
   docker compose build --no-cache backend
   ```

2. Start only PostgreSQL; do not start or recreate the backend:

   ```bash
   docker compose up -d --no-deps db
   docker compose ps db
   ```

3. Take and verify a SQL backup before stopping the application:

   ```bash
   backup_file="cadence-backup-$(date +%Y%m%d-%H%M%S).sql"
   docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$backup_file"
   test -s "$backup_file"
   ```

   Keep this file off-host or otherwise protected. For adoption, confirm that the backup is complete and restorable before using `--confirm-backup`; that flag does not create or validate a backup.

4. Stop the backend, web container, and all other database writers:

   ```bash
   docker compose stop backend web
   ```

   Also stop cron jobs, workers, scripts, or external services that can write to PostgreSQL. Keep the `db` service running.

5. Classify the database. Run this query against the running database:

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

6. For `fresh` or `managed`, run the compiled migration command through a **new one-off container from the new image**:

   ```bash
   docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
   ```

   For `unmanaged`, adopt the exact 13-table schema only after confirming and retaining the backup:

   ```bash
   docker compose run --rm --no-deps --entrypoint npm backend run db:adopt:prod -w packages/backend -- --confirm-backup
   ```

   Never use `docker compose exec backend` for this step: it can target the old backend image. Never use `npx drizzle-kit migrate` in the production runner, and do not add development dependencies to make it work.

7. Verify migration/adoption by running the compiled migration command again in another new one-off container:

   ```bash
   docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
   ```

   This second run must exit successfully as a no-op, without applying an additional migration. If either schema command fails or the second run applies anything, keep the backend stopped and investigate; do not bypass drift checks.

8. Only after the no-op verification, start the backend and check health:

   ```bash
   docker compose up -d --no-deps backend
   curl --fail http://localhost:3000/api/health
   ```

   Start the optional web dev server only if you are running the `dev` profile (`docker compose --profile dev up -d web`) after the backend is healthy. Do not run old and new backend writers against the database during the schema change; blue/green application rollout happens only after the database cutover and no-op verification succeed.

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
    "uptime": 3600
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
    "uptime": 3600
  },
  "error": null
}
```

A `503` makes the Docker `HEALTHCHECK` fail, so `docker compose ps` reports the container as `unhealthy`. The process stays up and returns to `200` automatically when PostgreSQL becomes reachable again.

The Dockerfile configures the container health check using this endpoint and derives the port from `process.env.PORT`:

```
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
```

A backup no longer blocks the event loop; `pg_dump` runs asynchronously, so `/api/health` keeps answering during a long dump.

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

Level filters by log level (e.g., `error`, `info`). Limit caps the number of returned lines (max 500, default 50). The viewer reads a `cadence.log` file from the `LOG_DIR` directory — this is independent of pino's stdout output and requires log file output to be configured separately.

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
