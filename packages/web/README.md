<!-- generated-by: gsd-doc-writer -->

# @cadence/web

React single-page application dashboard for the Cadence running training platform. Built with Vite 8, React 19, and react-router-dom 7.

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

Starts the Vite dev server on port 5173. API requests at `/api/*` are proxied to `http://localhost:3000` (configurable via `VITE_API_PROXY_TARGET`).

### Production build

```bash
npm run build
```

Compiles TypeScript and bundles the application to `dist/`. In production, the Express backend serves these static files.

## API Summary

The SPA provides authenticated pages for:

- **Login** — Email/password authentication with token storage in localStorage
- **Dashboard** — Mileage charts, pace trends, streak tracking, personal records (Recharts)
- **Weekly view** — Calendar with planned workouts and inline done/skip controls
- **Workout logging** — Free-form and plan-associated log entry
- **Clubs** — Club listing, detail, leaderboard, membership
- **Friends** — Friend requests, accepted friends, unfriend
- **Activity feed** — Friends' recent workouts with privacy filtering
- **Messages** — Inbox and direct message threads
- **Admin** — User management, health monitoring, backups, log viewer

## Testing

```bash
npm run typecheck   # Type-check without emitting files
```

No test framework is currently configured for the web package.
