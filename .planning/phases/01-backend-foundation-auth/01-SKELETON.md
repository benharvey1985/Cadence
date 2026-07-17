# Walking Skeleton — Cadence

**Phase:** 1 — Backend Foundation + Auth
**Generated:** 2026-07-17

## Capability Proven End-to-End

A runner can register an account with email/password, log in to receive a JWT token pair, access a health-checked API, and the entire system is deployable via a single `docker compose up` command.

## Architectural Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Framework | Express 5.2 (TypeScript) | Stable since Sep 2024; native async error handling; largest ecosystem for OSS contributors. Path-to-regexp v8, Brotli compression. Community familiarity lowers contribution barrier. |
| Data layer | PostgreSQL 17 + Drizzle ORM 0.45 | SQL-first design; no code generation step (~12KB gzip vs Prisma's ~1.6MB); plain TypeScript table definitions; transparent SQL migration files. UUID primary keys (`gen_random_uuid()`) for future offline-record support. |
| Auth | JWT access tokens (15min) + refresh tokens (7d, rotation) with bcrypt (cost 12) | Short-lived access tokens via jose (HS256), long-lived refresh tokens with rotation on use. bcrypt cost 12 for self-hosted deployments (avoids argon2's native build complexity for Docker multi-platform). Family rotation on reuse detection. |
| Deployment | Docker Compose, multi-stage Alpine build | Three-stage Dockerfile (deps → builder → runner) on `node:22-alpine`. Final image ~200MB. Non-root `cadence` user. PostgreSQL 17 Alpine with named volume. Health check ordering (`depends_on: condition: service_healthy`). |
| Directory layout | Monorepo with `packages/` (monorepo root + `packages/backend/`) | Single repo avoids cross-repo coordination overhead. Feature-based modules under `packages/backend/src/`: `config/`, `db/`, `middleware/`, `routes/`, `services/`, `controllers/`, `lib/`, `types/`. Allows future `packages/mobile/`. |
| Config management | dotenv + Zod schema validation | All env vars validated at startup via a single `env.ts` with `safeParse`. Clear error messages for missing/invalid vars. Never access `process.env` outside the config module. |
| Logging | pino structured JSON | Fastest Node.js logger. JSON output integrates with Docker log drivers. pino-pretty for development. pino-http for request-level logging. |
| Response format | Envelope: `{ data, error, meta }` | Consistent response structure across all endpoints. `data` for payload, `error` for AppError codes, `meta` for pagination/timestamps. |
| Error handling | Centralized AppError middleware | Typed `AppError` class (statusCode, code, message, details). Single error middleware registered LAST in chain. Express 5 catches async rejections natively — no wrapper functions. |

## Stack Touched in Phase 1

- [x] **Project scaffold** — Monorepo with workspaces, TypeScript, Vitest, ESLint config, dependency installation
- [x] **Routing** — Health check endpoint (`GET /api/health`) + Auth endpoints (`POST /api/auth/register`, `/login`, `/refresh`, `/logout`)
- [x] **Database** — Users table (CREATE: register, READ: login lookup) + Refresh tokens table (CREATE: login/refresh, UPDATE: revoke on logout/rotation, READ: verify on refresh)
- [x] **UI/Interaction** — Users interact via HTTP API (curl, HTTP clients). Token-based auth secured behind Bearer header.
- [x] **Deployment** — Docker Compose (backend + db), multi-stage Dockerfile, `.env.example`, health check ordering

## Out of Scope (Deferred to Later Slices)

- OAuth login (Google, GitHub) — v2 requirement, deferred
- Rate limiting / brute-force protection — Phase 7 hardening
- Audit logging for auth events — Phase 7 admin panel
- Session management UI (view active sessions, revoke) — Phase 7
- Password reset / email verification — v2 credential recovery
- User profile editing (name, timezone, preferences) — Phase 2+
- Admin panel (user management, server health, backups, logs) — Phase 7
- Mobile app (React Native / Expo) — Phase 4
- Offline sync (WatermelonDB) — Phase 5

## Subsequent Slice Plan

Each later phase adds one vertical slice on top of this skeleton without altering its architectural decisions:

- Phase 2: Training Plan Engine — Plan templates, race date customization, periodized schedule generation
- Phase 3: Workout Logging + Dashboard — Workout CRUD, weekly view, planned vs actual tracking, progress analytics
- Phase 4: Mobile Shell — React Native (Expo) with auth, weekly view, logging, dashboard screens
- Phase 5: Offline Sync — WatermelonDB offline-first sync layer
- Phase 6: Social Features — Clubs, friends, messaging, leaderboards, activity feed
- Phase 7: Admin + Polish — User management, server health, backups, logs
