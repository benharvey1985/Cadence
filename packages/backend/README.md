<!-- generated-by: gsd-doc-writer -->

# @cadence/backend

Express 5 REST API server for the Cadence running training platform. Provides authenticated endpoints for training plans, workout logging, social features, admin management, and WatermelonDB offline sync.

Part of the [Cadence](https://github.com/benharvey1985/Cadence) monorepo.

## Installation

This package is private and not published to npm. It is installed as part of the monorepo workspace:

```bash
npm install
```

## Usage

### Development

```bash
npm run dev
```

Starts the server with `tsx watch` on port 3000 (configurable via `PORT` env var).

### Production

```bash
npm run build
npm start
```

Compiles TypeScript to `dist/` and runs the compiled output.

### Database

```bash
npm run db:generate   # Generate Drizzle migration
npm run db:migrate    # Apply migrations
npm run db:seed       # Seed plan templates
npm run db:studio     # Open Drizzle Kit Studio
```

## API Summary

The server exposes a RESTful JSON API under the `/api` prefix. Key modules:

- **Auth routes** — Register, login, logout, refresh, get current user
- **Plan routes** — CRUD for training plans with auto-generated schedules
- **Workout log routes** — CRUD for workout logs + weekly view
- **Social routes** — Clubs, friendships, activity feed, comments, messages
- **Dashboard routes** — Aggregated mileage, pace trends, streak, PRs
- **Sync routes** — WatermelonDB push/pull sync protocol
- **Admin routes** — User management, health checks, backups, log viewer
- **Template routes** — Plan template listing

## Testing

```bash
npm test          # Run full test suite
npm run test:watch  # Watch mode
```

Tests use Vitest with mocked service layer (no real database required). Test files live in `src/tests/`.
