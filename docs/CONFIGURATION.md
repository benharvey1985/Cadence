<!-- generated-by: gsd-doc-writer -->
# Configuration

Cadence is configured primarily through environment variables. A validation layer using Zod reads and validates `process.env` at application startup. If any required variable is missing or invalid, the application exits immediately with a description of the failure.

## Environment Variables

All environment variables are read from the process environment at startup. A `.env` file in the project root is loaded automatically via `dotenv`. See `.env.example` for a template — its `DB_PASSWORD` and `JWT_SECRET` are intentionally empty, so generate them before the first start (`openssl rand -hex 24` for the database password, `openssl rand -hex 64` for the JWT secret).

### Backend environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | Runtime environment. One of `development`, `production`, `test`. |
| `PORT` | No | `3000` | HTTP server listen port. |
| `HOST` | No | `0.0.0.0` | HTTP server bind address. |
| `DATABASE_URL` | **Yes** | — | PostgreSQL connection string. Format: `postgres://user:password@host:5432/dbname`. The application will refuse to start without this value. |
| `JWT_SECRET` | **Yes** | — | Secret key used to sign and verify JWT tokens. Must be at least 32 characters. Generate one with `openssl rand -hex 64`. The application will refuse to start if shorter than 32 characters. |
| `JWT_ACCESS_EXPIRES_IN` | No | `15m` | Access token lifetime. Uses `ms`-style duration strings (e.g., `15m`, `1h`, `7d`). |
| `JWT_REFRESH_EXPIRES_IN` | No | `7d` | Refresh token lifetime. Uses the same duration format. |
| `LOG_LEVEL` | No | `info` | Minimum log level to emit. One of `fatal`, `error`, `warn`, `info`, `debug`, `trace`. |
| `CORS_ORIGIN` | No | `*` | Allowed CORS origin. Passed directly to the `cors` middleware `origin` option. Set to a specific origin (e.g., `https://app.example.com`) in production. |
| `COOKIE_SECURE` | No | `NODE_ENV === 'production'` | Forces the `Secure` flag on the web refresh cookie. Accepts `true` or `false`. Set `false` only on a plain-HTTP LAN install (see [Refresh cookie](#refresh-cookie-sec-01)). |
| `LOG_DIR` | No | `/var/log/cadence` | Absolute directory for the rotating `cadence.log` sink and the admin log viewer. In production pino writes here as well as to stdout, and `GET /api/admin/logs` reads `cadence.log` from it. A relative or empty value fails startup validation. The image creates the default path and gives it UID 1001 ownership; Docker Compose mounts the `cadence_logs` volume at this path. |
| `BACKUP_DIR` | No | `/var/backups/cadence` | Absolute directory path where admin `pg_dump` backups are written. Must be writable by UID 1001 inside the container. A relative or empty value fails startup validation. Docker Compose mounts the `cadence_backups` named volume at this path. |

### Web environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_API_PROXY_TARGET` | No | `http://localhost:3000` | Vite dev server proxy target for `/api` requests. Used by the web package's `vite.config.ts`. In Docker Compose, set to `http://backend:3000` to reach the backend container. |

### PostgreSQL user variables (docker-compose only)

These variables are used only by `docker-compose.yml` to configure the PostgreSQL container. They are not read by the application itself.

| Variable | Required | Default | Description |
|---|---|---|---|
| `DB_USER` | No | `cadence` | PostgreSQL user name. |
| `DB_PASSWORD` | **Yes** | — | PostgreSQL user password. |
| `DB_NAME` | No | `cadence` | PostgreSQL database name. |

## Configuration File Overview

The application does not use a standalone configuration file. All configuration is loaded through `packages/backend/src/config/env.ts`, which defines a Zod schema and parses `process.env` at import time:

- `NODE_ENV`: validated as a strict enum (`development`, `production`, `test`)
- `PORT`: coerced from string to number
- `DATABASE_URL`: validated as a URL string
- `JWT_SECRET`: validated as a string with a minimum length of 32 characters
- `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN`: validated as strings
- `LOG_LEVEL`: validated as a strict enum (`fatal`, `error`, `warn`, `info`, `debug`, `trace`)
- `CORS_ORIGIN`: validated as a string
- `COOKIE_SECURE`: optional `true` / `false`; when absent the cookie's `Secure` flag follows `NODE_ENV === 'production'`
- `BACKUP_DIR`: validated as an absolute path (`startsWith('/')`) with a default of `/var/backups/cadence`
- `LOG_DIR`: validated as an absolute path (`startsWith('/')`) with a default of `/var/log/cadence`

On validation failure, the application prints field-level errors to stderr and exits with code 1.

Request/response validation schemas for API endpoints are defined in `packages/backend/src/config/schemas.ts` and are separate from the environment configuration.

## Docker Configuration

### docker-compose.yml

The project includes a `docker-compose.yml` at the project root for local development and self-hosted deployment. It defines two default services (`db` and `backend`) plus a development-only `web` service gated behind `profiles: [dev]`:

**`db`** — PostgreSQL 17 Alpine:
- Image: `postgres:17-alpine`
- Port: host loopback `127.0.0.1:5432` mapped to container `5432` (the backend uses the Compose network, so the host mapping is only for local inspection)
- Volume: `postgres_data` mounted at `/var/lib/postgresql/data`
- Health check: `pg_isready` against the configured database
- User/database configured via `DB_USER`, `DB_PASSWORD`, `DB_NAME` environment variables
- Database URL for the application: `postgres://${DB_USER}:${DB_PASSWORD}@db:5432/${DB_NAME}`

**`backend`** — Node.js application:
- Builds from the project `Dockerfile`
- Port: `3000` (configurable via `PORT` environment variable)
- Forwards these environment variables into the container: `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `LOG_LEVEL`, `PORT`, `HOST`, `BACKUP_DIR`, `LOG_DIR`
- Mounts the `cadence_backups` named volume at `${BACKUP_DIR:-/var/backups/cadence}` and the `cadence_logs` named volume at `${LOG_DIR:-/var/log/cadence}`
- Depends on the `db` service with a health check condition
- Inherits the image `HEALTHCHECK`; Compose does not define a second one

**`web`** — Vite development server:
- Declared with `profiles: [dev]`; it is not part of a plain `docker compose up`
- Builds from `Dockerfile.web`
- Port: `5173` (configurable via `WEB_PORT` environment variable)
- Sets `VITE_API_PROXY_TARGET` to `http://backend:3000` so the Vite dev server proxies API calls to the backend container
- Depends on the `backend` service
- Runs in `development` mode with hot-reload

Start it with `docker compose --profile dev up -d web`. Production serves the SPA from the backend image and needs no web service.

### Dockerfile

The production `Dockerfile` at the project root uses a four-stage build:
1. **deps** — Install all workspace dependencies with `npm ci`
2. **builder** — Compile the backend with `tsc` and build the web SPA with `tsc -b && vite build`
3. **prod-deps** — Re-install production dependencies in a backend-only context so the runtime `node_modules` contains no web, Vite, or TypeScript packages
4. **runner** — Copy the backend `dist`, `packages/web/dist`, and backend-only `node_modules`; install `postgresql-client` for `pg_dump`; create `/var/backups/cadence`

Runs as a non-root `cadence` user (UID 1001). The health check pings `/api/health` on the port from `process.env.PORT`.

### Dockerfile.web

A separate `Dockerfile.web` provides a containerized environment for the Vite web dev server:
- Based on `node:22-alpine`
- Runs as a non-root `cadence` user
- Exposes port `5173`
- Starts the Vite dev server with `npm run dev -w packages/web`
- Intended for development use only (not production)

## Database Configuration

### Connection

The database is PostgreSQL, accessed through the `pg` driver and Drizzle ORM. The connection is configured in `packages/backend/src/db/index.ts`:

```ts
const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});
```

- **Pool size**: Maximum 20 concurrent connections.
- **Idle timeout**: Idle connections are closed after 30 seconds.
- **Connection timeout**: Acquiring a connection fails after 5 seconds, so a hung or blackholed database makes `/api/health` return 503 instead of hanging.
- **Connection string format**: `postgres://user:password@host:5432/dbname`

### SSL

PostgreSQL connection SSL is configured through the connection string. Append `?sslmode=require` or other libpq query parameters to `DATABASE_URL` to enable SSL. No application-level SSL configuration is applied — the `pg` driver uses libpq defaults.

### Migrations

Database schema migrations use Drizzle Kit. Migration files are stored in `packages/backend/migrations/`. Commands:

| Command | Purpose |
|---|---|
| `npm run db:generate` | Generate a new migration from schema changes |
| `npm run db:migrate` | Apply pending migrations to the database |

Migration configuration is in `packages/backend/drizzle.config.ts`:
- Schema source: `./src/db/schema/*.ts`
- Dialect: `postgresql`
- Connection: reads `DATABASE_URL` from the process environment

## JWT Configuration

Authentication uses the `jose` library (version 6.x) for JWT signing and verification.

### Token types

| Token | Environment Variable | Default Lifetime | Purpose |
|---|---|---|---|
| Access token | `JWT_ACCESS_EXPIRES_IN` | 15 minutes | Authorizes API requests. Sent in the `Authorization: Bearer <token>` header. |
| Refresh token | `JWT_REFRESH_EXPIRES_IN` | 7 days | Issued alongside the access token. Used to obtain a new access token pair without re-authentication. Stored in the database for rotation and revocation. |

### Secret requirements

- `JWT_SECRET` must be at least 32 characters.
- The `.env.example` recommends generating one with `openssl rand -hex 64` (128 hex characters).
- The application validates the minimum length at startup and will exit with an error if the secret is too short.

### Refresh token rotation

When a refresh token is used to obtain a new token pair, the old refresh token is invalidated and a new one is issued. This limits the window of vulnerability if a refresh token is compromised.

### Refresh cookie (SEC-01)

The web client no longer stores the refresh token in `localStorage`. `POST /auth/login`, `/auth/register` and `/auth/refresh` set it in an `httpOnly`, `SameSite=Lax` cookie named `cadence_refresh`, scoped to `Path=/api/auth`. The SPA keeps only the short-lived access token in memory and bootstraps from `/auth/refresh`; a cookie-only refresh response contains the access token and user, never the refresh token. Mobile has no cookie jar, so a refresh token posted in the body still returns the full rotated pair.

`COOKIE_SECURE` accepts `'true'` or `'false'`:

- Absent → `secure` is `NODE_ENV === 'production'`.
- Production must be served over HTTPS.
- On a plain-HTTP LAN install set `COOKIE_SECURE=false`. Otherwise the browser silently discards the `Secure` cookie and the web session appears to log out every 15 minutes (when the in-memory access token expires and `/auth/refresh` finds no cookie).

Split-origin deployments are **not supported** by this cookie mode: the SPA and API must share an origin. The default `CORS_ORIGIN='*'` cannot carry credentials, so serving the SPA from one host and the API from another would require `credentials: true` plus `SameSite=None`, which this cookie design deliberately does not do.

`POST /auth/refresh` and `POST /auth/logout` reject requests marked `Sec-Fetch-Site: cross-site`, or carrying an `Origin` that does not match a concrete `CORS_ORIGIN`, with `403 CSRF_REJECTED`. `/auth/refresh` is not IP-rate-limited so that page reloads do not consume the login limiter's budget.

## CORS Configuration

CORS is configured in `packages/backend/src/app.ts`:

```ts
app.use(cors({ origin: env.CORS_ORIGIN }));
```

The default value of `CORS_ORIGIN` is `*`, which allows requests from any origin. In production, set this to the specific origin of your frontend application (e.g., `https://cadence.example.com`).

No additional CORS options (methods, headers, credentials) are configured — the `cors` middleware default values are used:
- Methods: GET, HEAD, PUT, PATCH, POST, DELETE
- Allowed headers: depends on the request's `Access-Control-Request-Headers`
- Credentials: not enabled by default

## Logging Configuration

### Framework

Logging uses **pino** (version 10.x) with the `pino-http` middleware for HTTP request logging.

### Log levels

Configured via `LOG_LEVEL`. The valid levels in increasing severity order are:

| Level | Priority |
|---|---|
| `trace` | 10 |
| `debug` | 20 |
| `info` | 30 |
| `warn` | 40 |
| `error` | 50 |
| `fatal` | 60 |

### Output

- **Production**: Logs are newline-delimited JSON, written to **both** stdout and
  `LOG_DIR/cadence.log` (default `/var/log/cadence`) via a pino multistream. The
  stdout copy is compatible with log aggregation systems (e.g., Loki, Datadog,
  Papertrail); the file copy feeds the admin log viewer.
- **Development**: When `NODE_ENV` is `development`, pino uses `pino-pretty` with
  colorized output for human-readable log lines in the terminal and does not write
  the file.
- If `LOG_DIR` is not writable, the process emits one warning to stdout and
  continues stdout-only rather than crashing at import time.

### File rotation

`cadence.log` rotates at ~10 MB. The active file is renamed to `cadence.log.1`
and a new `cadence.log` is started; one previous file is kept, older entries are
not retained. The rotating sink counts bytes and rotates on a newline boundary, so
a JSON line is never split across files.

### HTTP request logging

The `pino-http` middleware logs every HTTP request with method, URL, status code, response time, and request ID.

### Admin log viewer

The admin log viewer at `GET /api/admin/logs` reads `cadence.log` from the
directory named by `LOG_DIR` (default `/var/log/cadence`). It reads the same file
pino writes in production, so no separate file-output configuration is required.

Because the writer keeps only one previous file, the viewer cannot show entries
that have already rotated into `cadence.log.1`. Read them from the container when
needed:

```bash
docker compose exec backend sh -c 'cat "$LOG_DIR/cadence.log.1"'
```

## Backup Configuration

### Backup directory

Backups are written to the directory named by `BACKUP_DIR` (default `/var/backups/cadence`), read from the validated env schema and used in `packages/backend/src/services/admin.service.ts`.

- The image creates the default path and gives it UID 1001 ownership; a fresh `cadence_backups` named volume inherits that ownership.
- Docker Compose mounts the named volume at `${BACKUP_DIR:-/var/backups/cadence}`, so the application path and the mount target cannot diverge.
- A custom `BACKUP_DIR` requires the directory to be pre-created and chowned to UID 1001 — on the host for a bind mount, or from a one-off root container for a named volume. Docker only seeds ownership for the default path baked into the image.
- Manual host-side `mkdir`/`chown` steps apply only to bind-mount deployments.

### Backup mechanism

The backup endpoint (`POST /api/admin/backup`) triggers an on-demand database backup using `pg_dump`:

```bash
pg_dump --no-password "$DATABASE_URL" > "$BACKUP_DIR/cadence-backup-{timestamp}.sql.tmp"
# on exit code 0: rename to cadence-backup-{timestamp}.sql
# on failure: delete the temp file and return 500 BACKUP_FAILED
```

- `pg_dump` is started with `spawn` and the connection string is an argv element, never a shell string. Shell metacharacters in the password (`$`, `"`, `$(...)`) are neither expanded nor executed.
- The dump runs asynchronously with a 5-minute (300,000 ms) timeout. The request waits for completion, but the event loop stays free, so `/api/health` keeps answering during a long dump.
- The dump is written to `<filename>.tmp` and renamed to the final name only when `pg_dump` exits 0. A failed dump is deleted, so it never appears in the backup list.
- Failures return `500` with `code: BACKUP_FAILED` and the captured `pg_dump` stderr (with `DATABASE_URL` redacted).
- Backup filenames follow the pattern `cadence-backup-{ISO-timestamp}.sql` with colons and periods replaced by hyphens.

### Listing backups

The `GET /api/admin/backups` endpoint reads the backup directory and returns a sorted list of files matching `cadence-backup-*.sql`, including file size and creation timestamp.

### Security

- Backup filenames are validated by the `startsWith('cadence-backup-')` and `endsWith('.sql')` prefix and suffix check, preventing path traversal through filename manipulation.
- There is no automatic scheduled backup — backups must be triggered manually via the admin API or an external cron job.
