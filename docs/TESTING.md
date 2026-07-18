<!-- generated-by: gsd-doc-writer -->
# Testing

> Cadence backend test suite: Vitest-based integration and unit tests covering API routes, middleware, validation schemas, and schedule generation logic.

## Test Framework and Setup

Cadence uses **Vitest** (v4.1.10) as its test runner. Vitest was chosen over Jest for its native TypeScript and ESM support, built-in mocking APIs (`vi.mock`, `vi.hoisted`), watch-mode performance, and compatibility with the project's `"type": "module"` configuration.

**Configuration** (`packages/backend/vitest.config.ts`):

- `globals: true` -- `describe`, `it`, `expect`, `vi`, etc. are available without imports.
- `environment: 'node'` -- Node.js environment (no jsdom).
- `setupFiles: ['./src/tests/setup.ts']` -- Global setup runs before all suites.

**Global setup** (`packages/backend/src/tests/setup.ts`):

```ts
import 'dotenv/config';

process.env.DATABASE_URL ??= 'postgres://cadence:changeme@localhost:5432/cadence_test';
process.env.JWT_SECRET ??= 'test-jwt-secret-that-is-at-least-32-characters-long';
process.env.NODE_ENV ??= 'test';
process.env.LOG_LEVEL ??= 'warn';
```

The setup file loads `.env` via dotenv and provides safe defaults for all environment variables that the application reads at startup. Default variables are only applied when the host environment has not already set them (`??=`).

## Running Tests

All commands can be run from the repository root (using npm workspaces) or directly from `packages/backend/`.

| Command | Description |
|---|---|
| `npm test` | Run the full suite once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run typecheck` | Type-check all source files (run before tests in CI) |

**Running a single test file:**

```bash
npx vitest run src/tests/auth.test.ts
```

**Running with vitest directly (from `packages/backend/`):**

```bash
npx vitest run          # single run
npx vitest              # watch mode
npx vitest --reporter=verbose  # verbose output
```

## Test Structure

The test suite consists of **229 tests across 12 files** in `packages/backend/src/tests/`. There are two categories of tests:

### Integration (route + middleware) tests

These are the majority of tests. They exercise the Express routing layer, request validation, authentication middleware, and response formatting -- but **mock the service layer**. No real database connections are made.

**Pattern per test file:**

1. Mock the service using `vi.hoisted()` + `vi.mock()` (hoisted mock factories are required because Vitest hoists `vi.mock()` calls to the top of the file).
2. Mock the JWT library (`../lib/jwt`) to control auth middleware behavior.
3. Create a real HTTP server on a random port:

   ```ts
   let server: Server;
   let port: number;

   beforeAll(async () => {
     server = createServer(app);
     await new Promise<void>((resolve) => {
       server.listen(0, () => {
         port = (server.address() as AddressInfo).port;
         resolve();
       });
     });
   });

   afterAll(() => {
     server?.close();
   });
   ```

4. Define a local `api()` helper for making requests:

   ```ts
   async function api(path: string, init?: RequestInit) {
     const res = await fetch(`${baseUrl()}${path}`, {
       headers: { 'Content-Type': 'application/json', ...init?.headers },
       ...init,
     });
     const body = await res.json().catch(() => null);
     return { status: res.status, headers: res.headers, body };
   }
   ```

5. Use `beforeEach(() => vi.clearAllMocks())` to reset mock state between tests. For protected routes, re-stub `mockVerifyAccessToken` in `beforeEach`.

### Unit tests

Two files contain pure unit tests with no HTTP server:

- **`validation.test.ts`** -- Tests Zod schemas directly using `.safeParse()`.
- **`generation.test.ts`** -- Tests schedule generation helper functions (phase computation, mileage distribution, taper calculations) extracted from the plan service.

### Response envelope

All API responses follow a consistent envelope:

```json
// Success
{ "data": { ... }, "error": null }

// Application error (AppError)
{ "data": null, "error": { "code": "ERROR_CODE", "message": "Human-readable message" } }

// Unexpected error
{ "data": null, "error": { "code": "INTERNAL_ERROR", "message": "An unexpected error occurred" } }
```

See `packages/backend/src/middleware/error.middleware.ts` for the `AppError` class and `errorHandler` implementation.

## Test Files Overview

| File | Tests | Category | Coverage |
|---|---|---|---|
| `auth.test.ts` | 12+ tests (363 lines) | Integration | Register, login, logout, refresh routes + auth middleware unit tests |
| `plan.test.ts` | ~12 tests (371 lines) | Integration | Create, list, get, update, delete plan routes |
| `workout-log.test.ts` | ~16 tests (407 lines) | Integration | Create, read, update, delete workout logs + weekly view |
| `dashboard.test.ts` | 8 tests (229 lines) | Integration | Monthly mileage, pace trend, streak, recent activity, PRs, weekly total |
| `sync.test.ts` | ~8 tests (244 lines) | Integration | Pull (initial and delta), push, conflict detection, auth |
| `template.test.ts` | 5 tests (159 lines) | Integration | List templates, get template by ID, 404 handling |
| `admin.test.ts` | ~14 tests (398 lines) | Integration | User management, health, backups, logs, admin role checking |
| `social.test.ts` | ~30+ tests (733 lines) | Integration | Clubs (CRUD, join, leaderboard), friends, feed, comments, messages |
| `validation.test.ts` | ~18 tests (139 lines) | Unit | Zod schema validation (register, login, refresh, logout) |
| `generation.test.ts` | 7 tests (193 lines) | Unit | Phase boundaries, recovery weeks, long run day rotation, mileage distribution, taper calculations |
| `setup.test.ts` | 1 test (7 lines) | Sanity | `expect(true).toBe(true)` -- confirms test framework works |
| `setup.ts` | (setup file) | -- | Global env var configuration (not a test file) |

## Writing Tests

### Integration test pattern

1. **Mock the service** at the top of the file using `vi.hoisted`:

   ```ts
   const { mockCreate } = vi.hoisted(() => ({
     mockCreate: vi.fn<(data: any) => any>(),
   }));

   vi.mock('../services/example.service', () => ({
     ExampleService: { create: mockCreate },
   }));
   ```

2. **Mock JWT** for auth middleware control:

   ```ts
   const { mockVerifyAccessToken } = vi.hoisted(() => ({
     mockVerifyAccessToken: vi.fn<(token: string) => any>(),
   }));

   vi.mock('../lib/jwt', () => ({
     verifyAccessToken: mockVerifyAccessToken,
     signAccessToken: vi.fn(),
     signRefreshToken: vi.fn(),
     verifyRefreshToken: vi.fn(),
   }));
   ```

3. **Use `beforeEach`** to reset mocks and configure auth:

   ```ts
   beforeEach(() => {
     vi.clearAllMocks();
     mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
   });
   ```

4. **Test happy path** -- mock service to resolve, assert status and envelope:

   ```ts
   it('returns 201 on successful creation', async () => {
     mockCreate.mockResolvedValueOnce(mockResult);

     const res = await api('/api/resource', {
       method: 'POST',
       body: JSON.stringify(validPayload),
       headers: authHeader,
     });

     expect(res.status).toBe(201);
     expect(res.body).toEqual({ data: mockResult, error: null });
     expect(mockCreate).toHaveBeenCalledWith('user-1', validPayload);
   });
   ```

5. **Test error paths** -- import `AppError` dynamically and reject mocks:

   ```ts
   it('returns 404 for nonexistent resource', async () => {
     const { AppError } = await import('../middleware/error.middleware');
     mockGetById.mockRejectedValueOnce(
       new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found'),
     );

     const res = await api('/api/resource/nonexistent-id', { headers: authHeader });

     expect(res.status).toBe(404);
     expect(res.body).toEqual({
       data: null,
       error: { code: 'RESOURCE_NOT_FOUND', message: 'Resource not found' },
     });
   });
   ```

6. **Test auth enforcement** -- omit the auth header and assert 401:

   ```ts
   it('returns 401 without auth token', async () => {
     const res = await api('/api/resource');

     expect(res.status).toBe(401);
     expect(res.body).toMatchObject({
       data: null,
       error: { code: 'UNAUTHORIZED' },
     });
   });
   ```

### Unit test pattern

For pure function tests (no HTTP server needed), write standard Vitest tests:

```ts
import { describe, it, expect } from 'vitest';
import { registerSchema } from '../config/schemas';

describe('registerSchema', () => {
  it('accepts valid email and password', () => {
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: 'password123',
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid email', () => {
    const result = registerSchema.safeParse({
      email: 'not-an-email',
      password: 'password123',
    });
    expect(result.success).toBe(false);
  });
});
```

### Key conventions

- Use `toMatchObject()` for partial response assertions (e.g., checking error code without asserting the full error shape).
- Use `toEqual()` for exact response structure verification.
- Verify that mocked service methods were called with the correct arguments.
- Always include an auth-required test for every protected endpoint.
- Use `toHaveBeenCalledWith(...)` to verify user ID is passed from the authenticated request.

## Test Helpers

The test suite uses minimal shared infrastructure. Most helpers are defined locally per test file:

| Pattern | Location | Purpose |
|---|---|---|
| `api(path, init?)` | Each test file | Makes HTTP requests to the in-process test server |
| `authHeader` constant | Each protected-route test file | Pre-built `Authorization: Bearer valid-test-token` header |
| `setup.ts` | Global setup | Sets default environment variables for all test files |
| `vi.hoisted()` mock factories | Each test file | Service and JWT mocks |
| `AppError` dynamic import | Error-path tests | Constructed via `await import()` to avoid hoisting issues |

There are no shared factory functions or test fixture utilities. Each test file is self-contained with its own mock setup and local helpers.

## Test Database Management

**Current state:** All test files mock the service layer, so no real database connection is needed during test execution. The global `setup.ts` sets a `DATABASE_URL` default pointing to a `cadence_test` database as a safety measure, but no test currently exercises it.

**Drizzle configuration:** Schema files live in `packages/backend/src/db/schema/`. Migrations are generated to `packages/backend/migrations/` via `drizzle-kit`:

```bash
npm run db:generate    # Generate migration files from schema
npm run db:migrate     # Apply migrations to the database
```

If future tests require a real database, the recommended approach is:

1. Create a dedicated test database: `cadence_test` (default defined in `setup.ts`).
2. Run migrations against it before the test suite (`beforeAll` in a setup file).
3. Truncate tables between test files (not between individual tests) to keep suite execution fast.
4. Use the existing `DATABASE_URL` environment variable to point to the test database.

## Coverage Requirements

No coverage thresholds are configured in `vitest.config.ts`. The CI pipeline runs tests without coverage enforcement.

To generate a coverage report locally:

```bash
npx vitest run --coverage
```

This requires `@vitest/coverage-v8` or `@vitest/coverage-istanbul` to be installed.

## CI Integration

Tests run automatically on every pull request to the `main` branch via GitHub Actions (`.github/workflows/ci.yml`).

**CI workflow (`ci.yml`):**

```yaml
name: CI

on:
  pull_request:
    branches: [main]

jobs:
  lint-and-typecheck:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: 'npm'
          cache-dependency-path: package-lock.json
      - run: npm ci --frozen-lockfile
      - run: npm run typecheck -w packages/backend
      - run: npm run test -w packages/backend
```

The pipeline runs three steps sequentially:

1. **Install dependencies** with `npm ci` (frozen lockfile).
2. **Type-check** with `tsc --noEmit` via the `typecheck` script.
3. **Run tests** with `vitest run` via the `test` script.

Tests are not run on push to non-main branches. Only pull requests targeting `main` trigger the workflow.
