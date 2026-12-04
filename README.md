<!-- generated-by: gsd-doc-writer -->

# Cadence

Self-hosted running training platform. Runners can create training plans, log workouts, track progress, and connect with running clubs -- all self-hosted, all private, and free.

Cadence is an open-source alternative to commercial running apps. Deploy it on your own server, keep your data under your control, and run without subscriptions, ads, or tracking.

## Badges

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22-brightgreen)](package.json)

## Features

- Training plans with periodized schedules for 5K, 10K, Half Marathon, Marathon, and custom distances
- Workout logging with planned vs. actual comparison, perceived effort, and notes
- Weekly calendar view with inline done/skip controls
- Dashboard with mileage charts, pace trends, streak tracking, and personal records
- Mobile apps for iOS and Android built with React Native (Expo)
- Offline-first mobile experience with local database and background sync
- Social features: clubs, friends, activity feed, comments, and direct messaging
- Admin panel for user management, server health monitoring, database backups, and logs
- Web dashboard with auth-protected routes, login page, and admin pages
- Docker Compose deployment for simple self-hosting

## Quick Start

The commands below are for a **fresh database** and use the production image, not development tooling:

```bash
# Clone the repository
git clone https://github.com/benharvey1985/Cadence.git
cd Cadence

# Copy the environment template and generate the empty secrets it ships
cp .env.example .env
sed -i.bak '/^DB_PASSWORD=/d; /^JWT_SECRET=/d' .env && rm -f .env.bak
printf 'DB_PASSWORD=%s\nJWT_SECRET=%s\n' \
  "$(openssl rand -hex 24)" "$(openssl rand -hex 64)" >> .env

# Build the new production image, then start only PostgreSQL
docker compose build --no-cache backend
docker compose up -d --no-deps db

# Take and verify a SQL backup before changing the schema
backup_file="cadence-backup-$(date +%Y%m%d-%H%M%S).sql"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$backup_file"
test -s "$backup_file"

# Apply migrations in a NEW one-off container from the new image
docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend

# Verify a second migration run is a no-op, then start the backend
docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
docker compose up -d --no-deps backend

# Access the application at http://localhost:3000
```

### Safe cutover for an existing installation

Build the new image first, start only the database, take and verify a backup, then stop the backend and every other writer:

```bash
docker compose build --no-cache backend
docker compose up -d --no-deps db
backup_file="cadence-backup-$(date +%Y%m%d-%H%M%S).sql"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$backup_file"
test -s "$backup_file"
docker compose stop backend web
# Also stop cron jobs, workers, scripts, or external services that write to PostgreSQL.
```

Classify the database before choosing a command. A fresh database has no application tables or Drizzle migration ledger. A managed database has `drizzle.__drizzle_migrations`. An unmanaged database has no Drizzle ledger and **exactly** these 13 public tables:

`activity_entries`, `club_members`, `clubs`, `friendships`, `messages`, `plan_templates`, `plan_weeks`, `plan_workouts`, `plans`, `refresh_tokens`, `users`, `workout_comments`, `workout_logs`.

Run this classification query against the running database:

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

For `fresh` or `managed` (including managed legacy databases), migrate from a new one-off container:

```bash
docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
```

For `unmanaged`, adopt only after confirming the backup is complete and restorable. The confirmation flag records that backup check; it does not create or validate a backup:

```bash
docker compose run --rm --no-deps --entrypoint npm backend run db:adopt:prod -w packages/backend -- --confirm-backup
```

If classification is anything else, **stop**: do not migrate, adopt, or start the backend until the missing/extra tables or ledger are investigated. `public.__drizzle_migrations` is unsupported drift, not a managed ledger. Never use `docker compose exec` on the old backend for schema changes, and never run `npx drizzle-kit migrate` in the production runner. After migration or adoption, run the compiled migration command once more; it must exit successfully as a no-op. Only then start the backend:

```bash
docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
docker compose up -d --no-deps backend
```

See [Deployment](docs/DEPLOYMENT.md#updating) for the full runbook and rollback cautions.

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Express 5, TypeScript, Drizzle ORM |
| Database | PostgreSQL 17 |
| Web App | React 19, Vite 8, react-router-dom 7, Recharts |
| Mobile App | React Native (Expo SDK 55+), Victory Native, WatermelonDB |
| Deployment | Docker Compose |

## Project Structure

```
Cadence/
├── packages/
│   ├── backend/        # Express API server (TypeScript)
│   │   ├── src/
│   │   │   ├── db/     # Drizzle schema, migrations, seed
│   │   │   ├── routes/ # REST API route handlers
│   │   │   └── server.ts
│   │   └── ...
│   ├── web/            # React web dashboard (Vite)
│   │   ├── src/
│   │   │   ├── components/  # Shared UI components
│   │   │   ├── contexts/    # AuthContext (login/session)
│   │   │   ├── pages/       # Route pages + admin pages
│   │   │   └── App.tsx      # Root with auth-protected routes
│   │   └── ...
│   └── mobile/         # React Native app (Expo)
│       ├── app/        # Expo Router screens
│       ├── components/
│       └── ...
├── docker-compose.yml  # Production stack (PostgreSQL + backend + web)
├── Dockerfile          # Backend container build
├── Dockerfile.web      # Web dev container build (Vite dev server)
├── .env.example        # Environment variable template
└── package.json        # Workspace root
```

## License

[MIT](LICENSE) -- free to use, modify, and distribute.

## Documentation

See the [docs/](docs/) directory for detailed guides on architecture, development setup, testing, and deployment.
