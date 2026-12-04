# Phase 11: Deployment Hardening - Pattern Map

**Mapped:** 2026-12-03
**Files analyzed:** 15 (13 modified, 2 created)
**Analogs found:** 15 / 15 (most are in-place modifications; analog = the file itself, cited by exact lines)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|---|---|---|---|---|
| `Dockerfile` | config (container build) | build/transform | itself: `Dockerfile` lines 1-47 + validated 4-stage prototype (RESEARCH 168-223) | exact (extend) |
| `Dockerfile.web` | config (container build) | build | itself: `Dockerfile.web` lines 1-16 | exact (comment-only) |
| `docker-compose.yml` | config (orchestration) | request-response/startup | itself: lines 13-18 (db healthcheck), 34-36 (`depends_on`) | exact (extend) |
| `.dockerignore` | config | — | itself: lines 1-12 | exact (extend) |
| `.github/workflows/ci.yml` | config (CI) | batch | itself: `production-image-smoke` lines 106-136, `migration-matrix` lines 78-92 | exact (extend) |
| `packages/backend/src/routes/health.routes.ts` | route | request-response | itself: lines 7-24; probe identical to `admin.service.ts` 21-26 | exact (edit) |
| `packages/backend/src/db/index.ts` | provider (pool) | connection lifecycle | itself: lines 6-14; lifecycle/logger idiom from `server.ts` 11-20 | exact (add) |
| `packages/backend/src/config/env.ts` | config (schema) | transform | itself: lines 4-14 (`LOG_DIR` is NOT here; see note) | exact (add) |
| `packages/backend/src/services/admin.service.ts` | service | file-I/O | itself: lines 10-11, 54-66 | exact (edit) |
| `packages/backend/src/tests/health.test.ts` | test | request-response | `packages/backend/src/tests/admin.test.ts` lines 1-82 | role-match |
| `packages/backend/src/tests/db-pool.test.ts` | test | connection lifecycle | harness: `admin.test.ts` 56-73; subject: `packages/backend/src/db/index.ts` pool; inline `pool.listenerCount('error')` assertion | role-match |
| `docs/DEPLOYMENT.md` | docs | — | itself: lines 130-153, 372-399, 547-559 | exact (rewrite sections) |
| `docs/CONFIGURATION.md` | docs | — | itself: env table lines 14-23, Dockerfile section 84-91, backup 212-236 | exact (edit) |
| `.env.example` | config | — | itself: lines 1-24 | exact (add line) |
| `packages/backend/src/db/index.ts` (logger import) | provider | — | `logger` usage: `packages/backend/src/lib/logger.ts` 7-15, `server.ts` 3,7 | exact |

---

## Pattern Assignments

### `Dockerfile` (config, container build)

**Analog:** current `Dockerfile` — extend, do not rewrite (CONTEXT "Reusable Assets"). Target shape is the validated prototype (RESEARCH 168-223).

**Stage skeleton to preserve** (current lines 1-6, 20-28):
```dockerfile
# Stage 1: Dependencies
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
COPY packages/backend/package.json packages/backend/package.json
RUN npm ci --frozen-lockfile --ignore-scripts
```
```dockerfile
# Stage 3: Runner (production)
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# Create non-root user
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 --ingroup nodejs cadence
```

**Required edits (mapped to current lines):**
- deps (lines 4-6): also `COPY packages/web/package.json packages/web/package.json` so the root lockfile resolves.
- builder (lines 9-18): add web inputs — `packages/web/index.html`, `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `packages/web/src`; run `npm run build -w packages/backend && npm run build -w packages/web`.
- new `prod-deps` stage after builder: `FROM node:22-alpine`, copy **only** root + backend `package.json`, `RUN npm ci --frozen-lockfile --omit=dev --ignore-scripts && npm cache clean --force` (replaces current lines 37-39; do NOT keep both `package-lock.json` + web package.json here — Pitfall 3).
- runner: `RUN apk add --no-cache postgresql-client`; `COPY --from=prod-deps .../node_modules`; `COPY --from=builder .../packages/web/dist ./packages/web/dist` (path must match `app.ts` line 29 `path.join(__dirname, '../../web/dist')`); `RUN mkdir -p /var/backups/cadence && chown -R cadence:nodejs /var/backups/cadence`.
- HEALTHCHECK (lines 44-45): build URL from `process.env.PORT` (Pitfall 8):
```dockerfile
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
```
- keep `USER cadence`, `EXPOSE 3000`, `CMD ["node", "packages/backend/dist/server.js"]`.

**Do not** add a compose-level backend `healthcheck`; the image HEALTHCHECK is the single source (RESEARCH Anti-Patterns, 244).

---

### `docker-compose.yml` (config, orchestration)

**Analog:** itself.

**db healthcheck — copy this shape for nothing else, it is already correct** (lines 13-18):
```yaml
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${DB_USER:-cadence} -d ${DB_NAME:-cadence}"]
      interval: 5s
      timeout: 5s
      retries: 5
      start_period: 10s
```

**backend `depends_on` to keep as-is** (lines 34-36):
```yaml
    depends_on:
      db:
        condition: service_healthy
```

**Add to backend** (after line 33, before `depends_on`):
```yaml
      BACKUP_DIR: ${BACKUP_DIR:-/var/backups/cadence}
    volumes:
      - cadence_backups:${BACKUP_DIR:-/var/backups/cadence}
```

**web gets a dev profile** (line 38-39, preserve list-form `depends_on` at 48-49; CONTEXT D-02, RESEARCH Q3 says gating is cosmetic):
```yaml
  web:
    profiles: [dev]
```

**volumes block** (line 51-52) becomes:
```yaml
volumes:
  postgres_data:
  cadence_backups:
```

---

### `.dockerignore` (config)

**Analog:** itself (lines 1-12). Do NOT "fix" `*.ts` — it does not exclude `packages/web/src/**/*.ts` (Pitfall 4, measured). Add context-trimming entries:
```
packages/mobile
.planning
graphify-out
packages/web/dist
packages/backend/dist
```
Keep `.env` (line 8) — it is the only reason secrets are not baked in.

---

### `.github/workflows/ci.yml` (config, CI)

**Analog:** existing `production-image-smoke` job lines 106-136 (build + `--network host` migrate) and the service-container block lines 78-92.

**Service block to reuse verbatim** (lines 110-123):
```yaml
    services:
      postgres:
        image: postgres:17-alpine
        env:
          POSTGRES_USER: cadence_test
          POSTGRES_PASSWORD: cadence_test
          POSTGRES_DB: cadence_test
        ports:
          - 5432:5432
        options: >-
          --health-cmd "pg_isready -U cadence_test -d cadence_test"
          --health-interval 5s
          --health-timeout 5s
          --health-retries 10
```

**Build + migrate steps to keep** (lines 127-136):
```yaml
      - name: Build production image
        run: docker build --tag cadence-backend:ci .
      - name: Run compiled migration with only DATABASE_URL
        run: >-
          docker run --rm --network host
          --env DATABASE_URL=postgres://cadence_test:cadence_test@localhost:5432/cadence_test
          cadence-backend:ci
          npm run db:migrate:prod -w packages/backend
```

**Append** the image-contents, boot-assert, 503-assert and `docker compose config` steps from RESEARCH 419-485. Style rules from existing jobs: `actions/checkout@v4`, plain `docker build` (no buildx action — RESEARCH Supporting table line 84), `set -euo pipefail` in multi-line scripts, `trap 'docker logs …; docker rm -f …' EXIT` cleanup.

**Known gap to avoid:** `--network host` with `localhost:5432` is mandatory (Pitfall 11); bridge networking makes the DB URL point at the app container.

---

### `packages/backend/src/routes/health.routes.ts` (route, request-response)

**Analog:** itself lines 7-24; the DB probe is byte-for-byte the same as `admin.service.ts` 21-26.

**Current** (lines 7-24):
```typescript
router.get('/', async (_req, res) => {
  let dbStatus = 'connected';
  try {
    await db.execute(sql`SELECT 1`);
  } catch {
    dbStatus = 'error';
  }

  res.json({
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
      db: dbStatus,
      uptime: process.uptime(),
    },
    error: null,
  });
});
```

**Target** (RESEARCH 327-348) — only two edits: set the status code and derive `status`:
```typescript
  res.status(dbStatus === 'connected' ? 200 : 503).json({
    data: {
      status: dbStatus === 'connected' ? 'ok' : 'degraded',
      ...
```
Imports (lines 1-3) stay unchanged. Response envelope must keep `{ data, error }` — that is the project-wide contract (`error.middleware.ts` 22-41). Do not throw `AppError` here; the 503 is an intentional readiness body, not an error.

---

### `packages/backend/src/db/index.ts` (provider, connection lifecycle)

**Analog:** itself lines 6-14 + logger idiom from `server.ts` 3,7 and `lib/logger.ts` 7-15.

**Current:**
```typescript
const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
});

export const db = drizzle({ client: pool, schema });

export { pool };
```

**Add after the constructor** (RESEARCH 350-359; `logger.error({ err }, ...)` is the pino structured form used in `admin.service.ts`/`logger.ts`):
```typescript
import { logger } from '../lib/logger';

pool.on('error', (err) => {
  logger.error({ err }, 'idle database client error');
});
```
Placement matters: after `new Pool(...)`, before `drizzle(...)`. Without this the process exits on any Postgres restart and 503 readiness is unobservable (Pitfall 2, reproduced).

---

### `packages/backend/src/config/env.ts` (config, schema)

**Analog:** itself lines 4-14.

**Add one entry** to `envSchema`, next to the other defaults (pattern: `z.string().default(...)`, not `z.coerce`):
```typescript
  BACKUP_DIR: z.string().default('/var/backups/cadence'),
```
Existing style to copy (line 13):
```typescript
  CORS_ORIGIN: z.string().default('*'),
```
Leave the `safeParse` + `process.exit(1)` block (lines 16-23) untouched. Tests get the default for free via `setup.ts` — no fixture change needed.

---

### `packages/backend/src/services/admin.service.ts` (service, file-I/O)

**Analog:** itself. Note the inconsistent existing pattern at lines 10-11:
```typescript
const BACKUP_DIR = '/var/backups/cadence';
const LOG_DIR = process.env.LOG_DIR || '.';
```

**Replace line 10** with the validated `env`-sourced form (RESEARCH 366-367):
```typescript
const BACKUP_DIR = env.BACKUP_DIR;
```
`env` is already imported at line 7 — no new import. Do not switch to `process.env.BACKUP_DIR` (LOG_DIR's style); the Zod schema is the validation boundary (ASVS V5, RESEARCH 594), and using `env` means a bad value fails at startup rather than at backup time.

Keep `createBackup` (lines 54-66) and the `execSync` 300 s timeout unchanged — async/`spawn` is explicitly Phase 12 (Pitfall 5). The `/var/backups/cadence` chown in the Dockerfile is what makes `readdir`/`execSync` work as UID 1001.

---

### `packages/backend/src/tests/health.test.ts` (test, request-response) — NEW

**Analog:** `packages/backend/src/tests/admin.test.ts` lines 1-82. Copy its harness exactly: `createServer(app)`, ephemeral port, `fetch` helper.

**Harness** (admin.test.ts 1-4, 56-73):
```typescript
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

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

**DB mock** — this is the only deviation. `admin.test.ts` mocks the *service* (22-37); the health route calls `db.execute` directly, so mock the module instead (RESEARCH 525-526 form):
```typescript
vi.mock('../db', () => ({
  db: { execute: vi.fn() },
  pool: { on: vi.fn(), end: vi.fn(), totalCount: 0 },
}));
```
`vi.mock` is hoisted above imports by Vitest — declare it before importing `app`, or use the `vi.hoisted` idiom from `admin.test.ts` 9-20.

**Assertions** (RESEARCH 509-523): 200 + `data.db === 'connected'`; on rejection 503 + `data.db === 'error'`; assert the whole `data` shape is unchanged apart from `status`. No `setup.ts` changes: `DATABASE_URL`/`JWT_SECRET` defaults at `setup.ts` 4-7 already satisfy `env.ts`.

---

### `docs/DEPLOYMENT.md` (docs)

Three sections become false and must be rewritten to match the shipped image:

- **"Docker Compose services"** lines 131-153: three services → `db` + `backend` by default, `web` behind `profiles: [dev]`; backend owns the SPA, no separate production web image; add the `cadence_backups` volume line.
- **Health endpoint** lines 374-399: document 503 and `"status": "degraded"` alongside the 200 example; update the copied HEALTHCHECK snippet to the `process.env.PORT` form.
- **"Frontend build"** lines 547-559: replace with "the image builds `packages/web` and serves `packages/web/dist`". Also warn near the backup section (lines 229-241) that `docker compose down -v` now deletes `cadence_backups` (Pitfall 12).

Keep the operator sequence at lines 61-67 / 363-368 unchanged — it becomes *true* rather than needing edits.

---

### `docs/CONFIGURATION.md` (docs)

- Env table lines 14-23: add `BACKUP_DIR` row (`No`, `/var/backups/cadence`, "Directory for `pg_dump` backups; must be writable by UID 1001 and is mounted as a named volume in Compose").
- "Dockerfile" section lines 84-91: three-stage → four-stage; state web is built in `builder` and that runtime deps are backend-only.
- Backup section lines 212-236: `/var/backups/cadence` is no longer "hardcoded" — it is `BACKUP_DIR`; the manual `chown` guidance applies only to bind-mount deployments (named volume inherits 1001 from the image).
- Docker Compose section lines 61-82: note the `dev` profile on `web`.

**Docs convention in this repo:** inline `<!-- VERIFY: ... -->` comments mark operator-checkable claims (e.g. line 214) — update or delete them where the claim changes.

---

### `.env.example` (config)

Add under `# Logging`/before `# CORS` (lines 15-19 style, one comment header + uncommented default):
```
# Backups (path must match the Compose volume target when overridden)
BACKUP_DIR=/var/backups/cadence
```
`.env` stays in `.dockerignore`; this file is host-side only.

---

### `Dockerfile.web` (config) — comment only

One-line header comment marking it dev-only (`# Development-only Vite server; production SPA ships inside the backend image`). No structural change; renaming is optional and adds churn (CONTEXT says decide — leaving the name avoids touching Compose and docs).

---

## Shared Patterns

### Health response envelope
**Source:** `packages/backend/src/middleware/error.middleware.ts` 22-41; `health.routes.ts` 15-23
**Apply to:** `health.routes.ts` (all responses)
Every response is `{ data, error }`; `error` is `null` on success. The 503 keeps this shape with `data` populated — do not convert it to an error body.

### Non-root runtime
**Source:** `Dockerfile` 26-28, 41-42; `Dockerfile.web` 4-5, 14
**Apply to:** `Dockerfile` runner stage, any new image stage
```dockerfile
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 --ingroup nodejs cadence
USER cadence
```
CI asserts `id -u == 1001`. Keep the `--chown=cadence:nodejs` on every `COPY` into runner.

### Env-driven directory config
**Source:** `env.ts` 4-14 (`LOG_DIR` equivalent), consumed as `env.X`
**Apply to:** `BACKUP_DIR`
Schema entry in `env.ts`, read as `env.BACKUP_DIR` in the service, interpolated into Compose as `${BACKUP_DIR:-/var/backups/cadence}` so app path and volume target cannot diverge (Pitfall 7).

### Structured logging
**Source:** `packages/backend/src/lib/logger.ts` 7-15; `server.ts` 7
**Apply to:** `db/index.ts` pool handler
`logger.error({ err }, 'message')` — object first, message second. Never `console.error` in runtime paths (only `error.middleware.ts` 34 does, for unhandled errors).

### HTTP test harness
**Source:** `packages/backend/src/tests/admin.test.ts` 56-73
**Apply to:** `health.test.ts`
`createServer(app)` + `listen(0)` + read `AddressInfo.port`; close in `afterAll`. Never bind a fixed port.

### Compose health gating
**Source:** `docker-compose.yml` 13-18, 34-36
**Apply to:** backend (via image HEALTHCHECK only), `db → backend`
`depends_on: { db: { condition: service_healthy } }`; the dependency must have a healthcheck (image `HEALTHCHECK` qualifies). Do not duplicate it in Compose.

---

## No Analog Found

| File | Role | Data Flow | Reason |
|---|---|---|---|
| — | — | — | None. Every file is either an edit to an existing file or (for `health.test.ts`) covered by the established route-test harness in `admin.test.ts`. |

---

## Metadata

**Analog search scope:** `packages/backend/src/{routes,db,config,services,middleware,tests,lib}`, `packages/web`, repo-root build/compose/CI files, `docs/`
**Files scanned:** 20
**Pattern extraction date:** 2026-12-03
