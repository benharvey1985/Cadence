# Validation: Phase 1 — Backend Foundation + Auth

**Phase:** 01-backend-foundation-auth
**Created:** 2026-07-17
**Status:** Ready for execution

> Extracted from 01-RESEARCH.md § Validation Architecture. nyquist_validation enabled.

## Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest 4.x |
| Config file | `packages/backend/vitest.config.ts` |
| Quick run command | `npx vitest run --reporter=verbose` (from `packages/backend/`) |
| Full suite command | `npx vitest run --coverage` (from `packages/backend/`) |
| Workspace command | `npx -w packages/backend vitest run` (from repo root) |

## Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File |
|--------|----------|-----------|-------------------|------|
| AUTH-01 | Registration with valid email/password creates user | integration | `vitest run src/tests/auth.test.ts -t "register"` | `auth.test.ts` |
| AUTH-01 | Registration with duplicate email returns 409 | integration | `vitest run src/tests/auth.test.ts -t "register duplicate"` | `auth.test.ts` |
| AUTH-01 | Registration with invalid email returns 400 | unit | `vitest run src/tests/validation.test.ts -t "email"` | `validation.test.ts` |
| AUTH-02 | Login with valid credentials returns token pair | integration | `vitest run src/tests/auth.test.ts -t "login"` | `auth.test.ts` |
| AUTH-02 | Login with wrong password returns 401 | integration | `vitest run src/tests/auth.test.ts -t "login wrong password"` | `auth.test.ts` |
| AUTH-03 | Logout revokes refresh token | integration | `vitest run src/tests/auth.test.ts -t "logout"` | `auth.test.ts` |
| AUTH-04 | Refresh with valid token returns new token pair | integration | `vitest run src/tests/auth.test.ts -t "refresh"` | `auth.test.ts` |
| AUTH-04 | Refresh with revoked token returns 401 | integration | `vitest run src/tests/auth.test.ts -t "refresh revoked"` | `auth.test.ts` |
| DOCKER-01 | Docker Compose starts both services | smoke | `docker compose up -d && docker compose ps` | — |
| DOCKER-02 | Docker image runs as non-root | smoke | `docker inspect --format='{{.Config.User}}'` | — |
| DOCKER-02 | Health endpoint returns 200 | smoke | `curl -f http://localhost:3000/api/health` | — |

### Nyquist Gate Coverage

| Verification Target | Plan 01-01 | Plan 01-02 | Wave |
|--------------------|------------|------------|------|
| TypeScript compilation | `npx -w packages/backend tsc --noEmit` | `npx -w packages/backend tsc --noEmit` | Wave 0 |
| Migration generation | `ls packages/backend/migrations/*.sql && grep CREATE TABLE` | — | Wave 1 |
| Auth integration tests | — | `npx -w packages/backend vitest run` | Wave 2 |
| Docker build | — | `docker build -t cadence-backend:test .` | Wave 2 |
| Docker Compose syntax | — | `docker compose config -q` | Wave 2 |
| Grep gates (Express 4 patterns) | plan-01 verification §5 | plan-02 verification §5 | Per plan |
| No hardcoded secrets in compose | — | grep gate | Wave 2 |

## Sampling Rate

- **Per task commit:** `npx vitest run --reporter=verbose` (all tests)
- **Per wave merge:** Full suite with coverage
- **Phase gate:** Full suite green before `/gsd-verify-work`

## Wave 0 Gaps (Files That Must Be Created)

| File | Covers | Plan |
|------|--------|------|
| `packages/backend/src/tests/auth.test.ts` | AUTH-01 through AUTH-04 | 01-02 |
| `packages/backend/src/tests/validation.test.ts` | Zod schema validation | 01-02 |
| `packages/backend/vitest.config.ts` | Vitest configuration | 01-01 |
| `./scripts/test-deployment.sh` | Docker smoke tests | 01-02 (optional) |

## Verification Gates Applied Per Plan

### Plan 01-01 — Core Infrastructure
- `npm install` completes without errors from repo root
- `npx -w packages/backend tsc --noEmit` exits 0
- `npx -w packages/backend vitest run` exits 0 (test framework bootstraps)
- Generated migration file exists with `CREATE TABLE` for users + refresh_tokens
- **Grep gate:** No `res.json(status, body)` pattern (Express 5 migration)
- Environment config: invalid vars produce clear startup error

### Plan 01-02 — Auth + Docker + CI
- `npx -w packages/backend tsc --noEmit` — TypeScript compiles cleanly
- `npx -w packages/backend vitest run` — all auth tests pass (register, login, refresh, logout, error cases)
- `docker build -t cadence-backend:test .` — Docker image builds (~200MB, cadence user)
- `docker compose config -q` — Compose file is valid YAML
- **Grep gates:**
  - No `res.json(status, body)` pattern
  - No async handler wrappers
  - No hardcoded secrets in compose or Dockerfile
  - No `.env` in git-tracked files (only `.env.example`)
