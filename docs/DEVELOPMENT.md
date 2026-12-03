<!-- generated-by: gsd-doc-writer -->
# Development

This document covers the local development setup, daily workflow, and code quality practices for Cadence.

## Prerequisites

- **Node.js** >= 22 (enforced via `package.json` `engines` field)
- **npm** (ships with Node.js; lockfile is `package-lock.json`)
- **Docker Desktop** (or Docker Engine + Docker Compose) for running PostgreSQL locally
- **Git** for version control

Optional but recommended:

- **Expo Go** (mobile) or an iOS/Android simulator for mobile development
- **psql** (PostgreSQL CLI) for ad-hoc database inspection

## Repository Setup

```bash
# 1. Clone the repository
git clone <repo-url>
cd cadence

# 2. Install all workspace dependencies
npm install

# 3. Copy the environment template and fill in the empty secrets
cp .env.example .env
#    DB_PASSWORD and JWT_SECRET are empty in the template on purpose:
#    DB_PASSWORD=$(openssl rand -hex 24)
#    JWT_SECRET=$(openssl rand -hex 64)
#    Uncomment DATABASE_URL and use the same DB_PASSWORD for direct npm runs.

# 4. Start the database (PostgreSQL via Docker)
docker compose up -d db

# 5. Generate and apply the latest database migrations
npm run db:generate
npm run db:migrate

# 6. Seed the database with sample data (optional)
npm run db:seed -w packages/backend
```

> The backend expects a PostgreSQL instance at the `DATABASE_URL` configured in `.env`. The default value points to `localhost:5432` with credentials defined in `docker-compose.yml`.

## Development Workflow

Cadence is an npm workspaces monorepo with three packages. During development, the typical order is:

1. Start the backend (API server)
2. Start the web SPA (Vite dev server)
3. Start the mobile app (Expo dev client)

Each runs in its own terminal tab or window.

### Running the Backend

The backend is an Express 5 application written in TypeScript. The dev command uses `tsx watch` for hot reload on file changes.

```bash
# From the repository root
npm run dev -w packages/backend
```

Or equivalently:

```bash
cd packages/backend && npm run dev
```

The server starts on `http://localhost:3000` (or the `PORT` and `HOST` values in `.env`). Log output uses `pino` with `pino-pretty` formatting in development mode.

### Running the Web SPA

The web package is a React 19 application built with Vite 8.

```bash
npm run dev -w packages/web
```

The Vite dev server starts on `http://localhost:5173`. It proxies `/api` requests to the backend using the `VITE_API_PROXY_TARGET` environment variable (defaults to `http://localhost:3000`). The proxy target can be overridden without modifying `vite.config.ts`:

```bash
VITE_API_PROXY_TARGET=http://localhost:3001 npm run dev -w packages/web
```

### Running the Web SPA in Docker

A dedicated `Dockerfile.web` builds a container for running the Vite dev server. It is behind the `dev` Compose profile, so request it explicitly:

```bash
docker compose --profile dev up web
```

This starts the web service on port `5173` with `VITE_API_PROXY_TARGET` set to `http://backend:3000` for service discovery within the Docker network.

### Running the Mobile App

The mobile package is built with Expo 55 and React Native 0.76.

```bash
cd packages/mobile && npx expo start
```

This launches the Expo dev server. From there:

- Press `i` to open the iOS simulator
- Press `a` to open the Android emulator
- Scan the QR code with Expo Go on a physical device

The mobile app connects to the backend at the URL defined in its environment configuration. During local development, ensure the backend is running and accessible from your device or emulator.

## Database Management

Cadence uses **Drizzle ORM** with PostgreSQL. Schema files live in `packages/backend/src/db/schema/` and migrations are stored in `packages/backend/migrations/`.

| Command | Description |
|---|---|
| `npm run db:generate` | Generate a new migration from schema changes |
| `npm run db:migrate` | Apply pending migrations to the database |
| `npm run db:studio -w packages/backend` | Launch Drizzle Kit Studio (GUI data browser) on port 4983 |
| `npm run db:seed -w packages/backend` | Seed the database with sample data |

> **Note:** `db:generate` and `db:migrate` are defined as workspace scripts in `packages/backend/package.json`. The root `package.json` re-exports `db:generate` and `db:migrate` for convenience. For `db:studio` and `db:seed`, use the `-w` flag: `npm run db:studio -w packages/backend`.

The database connection is configured in `packages/backend/drizzle.config.ts`, which reads `DATABASE_URL` from the environment.

## Code Quality

### TypeScript

The entire project uses TypeScript with strict mode enabled (`"strict": true` in the root `tsconfig.json`). Each package extends the root configuration.

```bash
# Type-check all workspaces
npm run typecheck -w packages/backend
npm run typecheck -w packages/web
npm run typecheck -w packages/mobile
```

CI runs `tsc --noEmit` on the backend package on every pull request.

### Linting and Formatting

No ESLint, Prettier, or Biome configuration is present in this repository at this time. Code style is enforced through TypeScript strict mode and code review. Contributors are expected to maintain consistent formatting with the surrounding code.

## Testing

Tests use **Vitest** with the `globals` option enabled and a Node.js test environment.

```bash
# Run all tests (backend)
npm run test -w packages/backend

# Watch mode (reruns on file changes)
npm run test:watch -w packages/backend

# Run a specific test file
npx vitest run packages/backend/src/tests/auth.test.ts
```

Test files live in `packages/backend/src/tests/` and follow the naming convention `*.test.ts`. Shared setup is in `packages/backend/src/tests/setup.ts`, which loads environment variables from `dotenv` and sets safe test defaults for `DATABASE_URL`, `JWT_SECRET`, and `LOG_LEVEL`.

CI runs the full test suite with `npm run test -w packages/backend` on every pull request to `main`. No coverage threshold is currently configured.

## Build Commands

All commands are defined in the root `package.json` or individual workspace `package.json` files.

### Root-level commands

| Command | Description |
|---|---|
| `npm run dev` | Start the backend in development mode (hot reload) |
| `npm run build` | Compile the backend TypeScript to JavaScript |
| `npm run start` | Start the compiled backend in production |
| `npm run typecheck` | Run `tsc --noEmit` on the backend |
| `npm run test` | Run backend tests once |
| `npm run test:watch` | Run backend tests in watch mode |
| `npm run db:generate` | Generate a new Drizzle ORM migration |
| `npm run db:migrate` | Apply pending database migrations |

### Package-level commands

**Backend** (`packages/backend`):

| Command | Description |
|---|---|
| `npm run dev -w packages/backend` | Start dev server with hot reload via tsx watch |
| `npm run build -w packages/backend` | Compile TypeScript to `dist/` |
| `npm run start -w packages/backend` | Run compiled output (`node dist/server.js`) |
| `npm run typecheck -w packages/backend` | Type-check without emitting files |
| `npm run test -w packages/backend` | Run Vitest test suite |
| `npm run test:watch -w packages/backend` | Run Vitest in watch mode |
| `npm run db:generate -w packages/backend` | Generate migration from schema changes |
| `npm run db:migrate -w packages/backend` | Apply pending migrations |
| `npm run db:studio -w packages/backend` | Open Drizzle Kit Studio |
| `npm run db:seed -w packages/backend` | Seed database with sample data |

**Web** (`packages/web`):

| Command | Description |
|---|---|
| `npm run dev -w packages/web` | Start Vite dev server on port 5173 |
| `npm run build -w packages/web` | Type-check and build for production |
| `npm run preview -w packages/web` | Preview the production build |
| `npm run typecheck -w packages/web` | Type-check without emitting files |

**Mobile** (`packages/mobile`):

| Command | Description |
|---|---|
| `cd packages/mobile && npx expo start` | Start Expo dev server |
| `cd packages/mobile && npx expo start --ios` | Start and open iOS simulator |
| `cd packages/mobile && npx expo start --android` | Start and open Android emulator |
| `npm run typecheck -w packages/mobile` | Type-check without emitting files |

## Git Workflow

### Branch naming

No formal branch naming convention is documented. Contributors are encouraged to use descriptive names (e.g., `fix/login-validation`, `feat/workout-timer`).

### Commit messages

The project follows **Conventional Commits** for commit message structure:

```
<type>(<scope>): <short description>

<optional body>
```

Common types: `feat`, `fix`, `chore`, `refactor`, `docs`, `test`, `style`.

Examples:

```
feat(plans): add custom training plan duration
fix(auth): handle expired refresh tokens gracefully
docs(readme): update installation instructions
```

### Pull requests

1. Create a feature branch from `main`.
2. Make your changes, keeping commits small and focused.
3. Run the type checker and tests before submitting:
   ```bash
   npm run typecheck -w packages/backend
   npm run test -w packages/backend
   ```
4. Open a pull request against `main`. The CI workflow (`ci.yml`) automatically runs type-checking and tests on every PR.
5. Request a review from a maintainer.

### CI pipeline

The CI workflow (`.github/workflows/ci.yml`) is triggered on pull requests to `main`. It:

1. Checks out the code and sets up Node.js 22
2. Installs dependencies with `npm ci --frozen-lockfile`
3. Runs `tsc --noEmit` on the backend package
4. Runs the backend test suite

## Troubleshooting

### "Cannot find module" or import errors

Workspace dependencies are hoisted by npm workspaces. If you see import resolution errors, try reinstalling:

```bash
rm -rf node_modules packages/*/node_modules
npm install
```

### Database connection refused

Ensure PostgreSQL is running via Docker:

```bash
docker compose up -d db
docker compose logs db   # check startup logs
```

Verify the connection string in `.env` matches the credentials in `docker-compose.yml`:
- Default host: `localhost`
- Default port: `5432`
- Default user: `cadence`
- Default database: `cadence`

### Port already in use

The backend defaults to port `3000`. If another process is using it, change `PORT` in `.env`. The Vite dev server defaults to `5173` and can be changed in `packages/web/vite.config.ts`.

### `tsx watch` stops detecting changes

On macOS, `tsx watch` uses `fs.watch`. If file changes are not triggering a restart, try increasing the `fs.inotify` limits (Linux) or clearing the `tsx` cache:

```bash
rm -rf node_modules/.cache/tsx
```

### Migration conflicts

If the migration history gets out of sync, reset the database and re-run migrations:

```bash
docker compose down -v   # destroys the PostgreSQL volume
docker compose up -d db
npm run db:generate
npm run db:migrate
```

This deletes all data. Use `docker compose down -v` only in development.
