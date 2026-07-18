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
   cat > .env << 'EOF'
   DB_PASSWORD=your-strong-db-password
   JWT_SECRET=$(openssl rand -hex 64)
   EOF
   ```

   See the [Configuration section](#configuration) below for all available variables.

3. Start the stack:

   ```bash
   docker compose up -d
   ```

4. Verify the application is running:

   ```bash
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
| `WEB_PORT` | `5173` | Host port mapped to the web dev container (if running). |
| `DB_USER` | `cadence` | PostgreSQL user name (docker-compose only). |
| `DB_NAME` | `cadence` | PostgreSQL database name (docker-compose only). |
| `LOG_LEVEL` | `info` | Logging verbosity. One of `fatal`, `error`, `warn`, `info`, `debug`, `trace`. |
| `CORS_ORIGIN` | `*` | Allowed CORS origin. Set to the frontend URL in production (e.g., `https://cadence.example.com`). |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Access token lifetime. |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | Refresh token lifetime. |
| `HOST` | `0.0.0.0` | Backend bind address within the container. |
| `VITE_API_PROXY_TARGET` | `http://backend:3000` | Vite proxy target for the web dev container. |

### The .env file

Docker Compose reads variables from a `.env` file in the project root automatically. See `.env.example` for a template with all supported variables.

Minimal production `.env`:

```bash
DB_PASSWORD=<random-password>
JWT_SECRET=<at-least-32-characters>
```

### Port conflicts

If port 3000 is already in use on the host, change the host-side mapping:

```bash
PORT=8080 docker compose up -d
```

The backend will be reachable on port 8080. The container-internal port remains 3000.

## Services

### Docker Compose services

The `docker-compose.yml` defines three services:

**`db`** — PostgreSQL 17 Alpine database:
- Health check via `pg_isready`
- Persistent volume at `/var/lib/postgresql/data`
- Configured via `DB_USER`, `DB_PASSWORD`, `DB_NAME`

**`backend`** — Express API server:
- Builds from `Dockerfile` (multi-stage production build)
- Runs as non-root `cadence` user (UID 1001)
- Container health check at `GET /api/health`
- Waits for `db` service health check

**`web`** — Vite dev server (development only):
- Builds from `Dockerfile.web` (node:22-alpine)
- Runs as non-root `cadence` user (UID 1001)
- Exposes port `5173`
- Proxies `/api` requests to the backend via `VITE_API_PROXY_TARGET`
- Runs in `development` mode with hot-reload

> **Note:** The web service is intended for development workflows. In production, the backend serves the compiled SPA from `packages/web/dist`.

## Database Setup

### Automatic initialisation

On first `docker compose up -d`, the PostgreSQL container creates the database and user specified by `DB_USER`, `DB_PASSWORD`, and `DB_NAME`. The backend container waits for the database health check to pass before starting (configured in `docker-compose.yml` via `depends_on.condition: service_healthy`).

### Migrations

Database schema migrations use Drizzle Kit. Migration files are stored in `packages/backend/migrations/`.

**Important:** The Docker image does not run migrations automatically on startup. After the initial deploy, apply migrations manually:

```bash
docker compose exec backend npm run db:migrate
```

Or run via the host if npm is available:

```bash
npm run db:migrate
```

The `DATABASE_URL` used by this command must point to the running PostgreSQL instance. When executed inside the container, `env.DATABASE_URL` is already set by Docker Compose.

### Seed data

Optional seed data (training plan templates) can be inserted after migrations:

```bash
docker compose exec backend npm run db:seed
```

This inserts templates for 5K, 10K, Half Marathon, Marathon, and Custom plans. The seed script is idempotent — it skips if templates already exist.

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
{"data":{"jobId":"<uuid>"},"error":null}
```

### Listing backups

```bash
curl http://localhost:3000/api/admin/backups \
  -H "Authorization: Bearer <admin-token>"

# Response
{"data":[{"filename":"cadence-backup-...sql","sizeBytes":12345,"createdAt":"..."}],"error":null}
```

### Backup location

Backup files are written to `/var/backups/cadence/` on the server filesystem (hardcoded in `packages/backend/src/services/admin.service.ts`).

<!-- VERIFY: The /var/backups/cadence/ directory must be created manually and be writable by the container user. This path may be a bind mount or host directory depending on deployment setup. -->

```bash
# Create the backup directory on the host
sudo mkdir -p /var/backups/cadence
sudo chown 1001:1001 /var/backups/cadence  # UID/GID of the cadence user inside the container
```

### Backup via cron (recommended)

The admin API does not schedule automatic backups. Add a cron job on the host to trigger backups on a schedule:

```bash
# Run daily at 3:00 AM
0 3 * * * curl -X POST http://localhost:3000/api/admin/backup \
  -H "Authorization: Bearer <admin-token>" \
  -H "Content-Type: application/json" >> /var/log/cadence-backup.log 2>&1
```

Alternatively, back up the PostgreSQL volume directly:

```bash
docker compose exec -T db pg_dump -U cadence cadence > /var/backups/cadence/cadence-backup-$(date +%Y%m%d-%H%M%S).sql
```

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

To update to the latest version:

```bash
# 1. Pull the latest source
git pull

# 2. Rebuild the backend image
docker compose build --no-cache backend

# 3. Apply any new database migrations
docker compose up -d db
docker compose exec backend npm run db:migrate

# 4. Restart the stack
docker compose up -d
```

For a zero-downtime update, run a second backend container on a different port and switch traffic after health checks pass.

## Monitoring

### Health endpoint (public)

```bash
GET /api/health
```

Returns:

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

The Dockerfile configures a container health check using this endpoint:

```
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/health')..."
```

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

The backup directory `/var/backups/cadence/` must exist be writable by the container user (UID 1001, `cadence`). If backups fail silently, check:

```bash
ls -la /var/backups/cadence/
sudo chown 1001:1001 /var/backups/cadence/
```

### Migration errors

If `npm run db:migrate` fails, verify that the database is running and `DATABASE_URL` is correct:

```bash
docker compose exec backend env | grep DATABASE_URL
```

If schema tables are missing, run the migration command inside the backend container.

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

The backend server serves the React SPA from `packages/web/dist` when `NODE_ENV=production`. The current `Dockerfile` builds only the backend. To deploy the full application:

1. Build the frontend separately:

   ```bash
   npm run build -w packages/web
   ```

2. Include the `packages/web/dist` directory in the Docker build context by uncommenting or adding corresponding `COPY` steps in `Dockerfile`, or mount the pre-built directory into the container at runtime.

Alternatively, deploy the frontend independently (e.g., via Vercel, Netlify, or a separate nginx container) and configure `CORS_ORIGIN` to point to that URL.

### Docker socket access

The backend container does not require Docker socket access. No special capabilities or volume mounts (beyond `postgres_data`) are required for normal operation.
