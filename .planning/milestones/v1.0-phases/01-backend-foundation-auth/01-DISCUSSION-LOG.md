# Phase 1: Backend Foundation + Auth - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-17
**Phase:** 01-backend-foundation-auth
**Areas discussed:** Repository Structure, Backend Project Structure, Auth Token Strategy, Database Migrations, Error Handling, API Response Format, Password Hashing, Docker Compose Setup, CI Setup, Logging, Configuration

---

## Repository Structure

| Option | Description | Selected |
|--------|-------------|----------|
| Monorepo with packages/ | Single repo with packages/backend, packages/mobile (simpler for OSS) | ✓ |
| Separate repos | Separate backend and mobile repos (more coordination overhead) | |

**Mode:** auto — Selected "Monorepo with packages/" (recommended default)

---

## Backend Project Structure

| Option | Description | Selected |
|--------|-------------|----------|
| Feature-based | Organized by domain feature (auth/, plans/, workouts/) | ✓ |
| Layer-based | Organized by technical layer (controllers/, services/, routes/) | |

**Mode:** auto — Selected "Feature-based" (recommended default)

---

## Auth Token Strategy

| Option | Description | Selected |
|--------|-------------|----------|
| Short-lived JWT + refresh rotation | 15min access + 7 day refresh, rotation on use | ✓ |
| Opaque sessions | Server-stored sessions, simpler but stateful | |

**Mode:** auto — Selected "Short-lived JWT + refresh rotation" (recommended default)

---

## Database Migrations

| Option | Description | Selected |
|--------|-------------|----------|
| Version-controlled drizzle-kit SQL | SQL files in repo, run on startup | ✓ |
| Auto-sync with drizzle-kit push | Schema-driven, no migration files | |

**Mode:** auto — Selected "Version-controlled drizzle-kit SQL" (recommended default)

---

## Error Handling

| Option | Description | Selected |
|--------|-------------|----------|
| Centralized middleware + AppError | Typed errors, consistent JSON responses | ✓ |
| Ad-hoc try/catch in routes | Simpler but inconsistent | |

**Mode:** auto — Selected "Centralized middleware + AppError" (recommended default)

---

## API Response Format

| Option | Description | Selected |
|--------|-------------|----------|
| Envelope { data, error, meta } | Consistent wrapper for all responses | ✓ |
| Direct response | Raw payload, no wrapper | |

**Mode:** auto — Selected "Envelope { data, error, meta }" (recommended default)

---

## Password Hashing

| Option | Description | Selected |
|--------|-------------|----------|
| bcrypt cost 12 | Battle-tested, no native deps | ✓ |
| argon2 | Modern but adds native build complexity | |

**Mode:** auto — Selected "bcrypt cost 12" (recommended default)

---

## Docker Compose Setup

| Option | Description | Selected |
|--------|-------------|----------|
| Single compose file + health checks | Backend + DB, named volumes, env_file | ✓ |
| Multiple compose files | Separate dev/prod compose files | |

**Mode:** auto — Selected "Single compose file + health checks" (recommended default)

---

## CI Setup

| Option | Description | Selected |
|--------|-------------|----------|
| GitHub Actions lint + test on PR | Basic quality gate for contributors | ✓ |
| No CI for MVP | Manual verification only | |

**Mode:** auto — Selected "GitHub Actions lint + test on PR" (recommended default)

---

## Logging

| Option | Description | Selected |
|--------|-------------|----------|
| pino | Structured JSON, low overhead | ✓ |
| winston | Feature-rich but heavier | |

**Mode:** auto — Selected "pino" (recommended default)

---

## Configuration

| Option | Description | Selected |
|--------|-------------|----------|
| dotenv + Zod validation | Type-safe env vars with startup validation | ✓ |
| Raw process.env | Simple but error-prone | |

**Mode:** auto — Selected "dotenv + Zod validation" (recommended default)

---

## Claude's Discretion

- ESLint/Prettier configuration
- TypeScript tsconfig.json exact settings
- Docker health check exact endpoints and intervals
- Development tooling (tsx vs ts-node-dev)
- Test framework and initial tests
- CORS configuration
- HTTP header security (helmet)
- Rate limiting

## Deferred Ideas

- OAuth login — v2 requirement
- Rate limiting / brute-force protection — Phase 7 hardening
- Audit logging for auth events — Phase 7 admin panel
- Session management UI — Phase 7
