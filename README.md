![Cadence — self-hosted running training that adapts to the sessions you actually ran](assets/readme/hero.svg)

Cadence plans your running training, checks in after every session, and only moves you to the next stage when three sessions prove you are ready. It runs on your own server with Docker Compose — no subscription, no ads, no tracking, and no training data leaving your box.

![Cadence dashboard: monthly mileage bars, a 10-week pace trend, personal records for 5K and 10K, and recent runs with duration, pace and effort](assets/readme/dashboard.png)

## What you get

- Periodized plans for 5K, 10K, half marathon, marathon, or a custom distance
- A check-in per session: outcome, actual minutes, RPE, soreness, and explicit pain/illness flags
- Weekly calendar with inline done/skip controls and a recommendation panel that explains itself
- Dashboard with mileage charts, pace trends, streaks, and personal records
- Clubs, friends, an activity feed, comments, and direct messages
- Admin panel for users, server health, database backups, and logs
- iOS and Android app built with React Native (Expo), offline-first on WatermelonDB
- Single-host deployment with Docker Compose and PostgreSQL

## Why it's different

Most training apps push you through a fixed schedule and quietly reward you for catching up. Cadence reads what actually happened and holds you where you are.

![How Cadence decides the next stage: check in after each session, evaluate the last three in a fixed priority order, then advance, hold, or lock](assets/readme/how-it-works.svg)

- **Three green sessions advance exactly one stage.** Amber repeats the stage, red recommends reduction or rest, a missing check-in holds, and pain or illness locks the plan until you clear it.
- **No catch-up workouts and no removed rest days.** Missing data means hold, not progress.
- **Every schedule change is proposed with its reasoning** and needs your explicit approval before it applies.
- **Stages run from 6 × (1 min run / 2 min walk) up to 30 minutes continuous**, then easy distance consolidation toward 5K.
- **Cadence is a training tool, not a diagnostic device.** Injury rehab, pregnancy/postpartum return, chronic disease, and cardiovascular symptoms need clinician-led pathways.

The full model — progression stages, session check-in fields, and decision rules — is in [docs/BEGINNER-5K-MODEL.md](docs/BEGINNER-5K-MODEL.md).

## Quick start

Requires Docker with Compose. The steps below assume a **fresh database**.

```bash
git clone https://github.com/benharvey1985/Cadence.git
cd Cadence

# Generate the two secrets .env.example ships empty
printf 'DB_PASSWORD=%s\nJWT_SECRET=%s\n' \
  "$(openssl rand -hex 24)" "$(openssl rand -hex 64)" > .env

# Build the production image, start PostgreSQL, migrate, then start the app
docker compose build --no-cache backend
docker compose up -d --no-deps db
docker compose run --rm --no-deps --entrypoint npm backend run db:migrate:prod -w packages/backend
docker compose up -d --no-deps backend
```

Open <http://localhost:3000>. The first account that registers becomes the admin — see [First Admin User](docs/DEPLOYMENT.md#first-admin-user).

Already have a Cadence database? Do not run the commands above. Back up first, classify the database, and follow [Safe cutover for an existing installation](docs/DEPLOYMENT.md#updating) — the runbook covers backups, the Drizzle ledger, unmanaged databases, and rollback.

## Tech stack

| Layer | Technology |
|---|---|
| Backend | Express 5, TypeScript, Drizzle ORM, Zod |
| Database | PostgreSQL 17 |
| Web app | React 19, Vite 8, react-router-dom 7, Recharts |
| Mobile app | React Native (Expo SDK 55), Victory Native, WatermelonDB |
| Deployment | Docker Compose |

## Project structure

```
Cadence/
├── packages/
│   ├── backend/   # Express API, Drizzle schema and migrations
│   ├── web/       # React dashboard (Vite SPA, served by the backend in production)
│   └── mobile/    # React Native app (Expo Router, offline-first sync)
├── docker-compose.yml
├── Dockerfile         # Backend production image
└── Dockerfile.web     # Web dev container (Vite dev server)
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — layers, data flow, sync protocol
- [Deployment](docs/DEPLOYMENT.md) — configuration, migrations, backups, monitoring, troubleshooting
- [Development](docs/DEVELOPMENT.md) and [Getting started](docs/GETTING-STARTED.md)
- [API reference](docs/API.md), [Configuration](docs/CONFIGURATION.md), [Testing](docs/TESTING.md)
- [Web design system](packages/web/DESIGN.md) — tokens, components and layout rules

## Contributing

Use the issue forms for [bug reports](https://github.com/benharvey1985/Cadence/issues/new?template=bug_report.yml) and [feature requests](https://github.com/benharvey1985/Cadence/issues/new?template=feature_request.yml). They ask for the version, deployment and reproduction detail needed for a self-hosted setup. Development setup, commit conventions and the label taxonomy are in [CONTRIBUTING.md](CONTRIBUTING.md).

Report vulnerabilities privately through [SECURITY.md](SECURITY.md), never in a public issue.

## License

MIT — free to use, modify, and distribute.
