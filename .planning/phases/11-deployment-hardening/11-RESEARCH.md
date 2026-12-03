# Phase 11: Deployment Hardening - Research

**Researched:** 2026-12-03
**Domain:** Docker multi-stage images, npm workspaces production installs, Compose health gating, GitHub Actions image smoke tests
**Confidence:** HIGH (every load-bearing claim below was validated on this machine with Docker 29.6 / Compose v5.7 and npm 10.9.8, or against official docs)

## Summary

The phase is smaller than the context implies in three places and larger in two.

Smaller: (1) the current runtime install (`npm ci --omit=dev --ignore-scripts` with only the backend `package.json` copied) already produces a backend-only `node_modules` (36 MB, no react/vite/typescript) — it does not need `--workspace` gymnastics, and `npm prune` is not needed (and does not work). (2) `.dockerignore`'s `*.ts` pattern only matches **root-level** `.ts` files in Docker's matcher, so it does **not** exclude `packages/web/src/**/*.ts` or `vite.config.ts`; the web build is not blocked by it (the context assumption is wrong here, verified experimentally). (3) The image topology change is a normal 4-stage Dockerfile; a working prototype was built and booted.

Larger: (1) `/api/health` currently returns **HTTP 200 even when the database query fails** (`{"db":"error"}`), so the existing Docker `HEALTHCHECK` can never fail — HARD-02 is currently a no-op. (2) When PostgreSQL goes away at runtime the backend **process crashes** with an unhandled `pg` pool `'error'` event (verified stack trace: `Emitted 'error' event on BoundPool instance at Client.idleListener`). A 503 readiness contract is unreachable without adding a pool error handler. Both fixes were prototyped and validated end to end: 200 → stop DB → process alive → 503 → restart DB → 200.

**Primary recommendation:** 4-stage Alpine Dockerfile (`deps` → `builder` → `prod-deps` → `runner`) with the web SPA built in `builder` and copied to `packages/web/dist`; readiness 503 in `health.routes.ts`; `pool.on('error')` in `db/index.ts`; Compose `profiles: [dev]` on `web` + `cadence_backups` volume mounted at `${BACKUP_DIR:-/var/backups/cadence}`; one CI job that builds, migrates, boots with `--network host`, and asserts health 200/`db:"connected"`, SPA HTML, non-root 1001, plus a second container with a dead DB URL asserting 503 while the process stays alive.

## User Constraints (from CONTEXT.md)

<user_constraints>

### Locked Decisions

**Image topology**
- **D-01:** Production is a **single container**: the backend image builds `packages/web`, copies `packages/web/dist` into the runtime stage, and the existing SPA-serving block in `packages/backend/src/app.ts` serves it on `:3000`. No separate production web/nginx image — this matches the single-port model already documented in `docs/DEPLOYMENT.md`.
- **D-02:** The existing `web` Compose service (Vite dev server on `:5173`) stays in `docker-compose.yml` but moves behind a `profiles: [dev]` profile (and `Dockerfile.web` is treated as a dev-only target). A plain `docker compose up` must start only `db` + `backend`.
- **D-03:** The runtime stage must not install web dependencies. Runtime `node_modules` is backend-only (workspace-scoped production install or equivalent pruning); the web package contributes only its built `dist`.

**Backups in the production image**
- **D-04:** Admin backups must work inside the container: install `postgresql-client` in the runtime stage (for `pg_dump`), create `/var/backups/cadence` owned by the non-root user, mount a named volume there in Compose, and make the path overridable through an env var (`BACKUP_DIR`, default `/var/backups/cadence`). Restore UX, retention, and validation stay in Phase 12.

**CI image validation**
- **D-05:** Add a CI job that runs on pull requests: build the production image, boot it against a PostgreSQL 17 service container, then assert (a) `GET /api/health` is 200 with `db: "connected"`, (b) `GET /` returns the SPA HTML, and (c) the container process is non-root. Any failed assertion fails the job.

### the agent's Discretion

- **Health contract (HARD-02) was not discussed.** Recommended default for the planner: make `/api/health` a readiness check that returns **503** when the database probe fails (keep the existing JSON body/fields), use it as the Compose healthcheck for `backend`, and keep `depends_on: service_healthy` for `db → backend`. Preserve the admin health page behavior (it should treat a 503 as "unhealthy", not crash). Timeouts/`start_period`/retries are implementation detail — pick values that tolerate a slow first migration/start.
- Image tagging, registry/publishing, multi-arch builds, and image-size budgets are out of scope unless the planner needs a tag to make Compose work locally.
- Whether the dev web profile is health-gated on `backend` is cosmetic; omit gating if it complicates the dev loop.

### Deferred Ideas (OUT OF SCOPE)

- Backup restore, retention/pruning, and backup validation — Phase 12.
- Image publishing to GHCR, versioned tags, multi-arch (amd64+arm64) builds — release engineering, not this phase.
- Metrics/structured-log endpoint surface — Phase 12.
- Health-contract discussion was offered and skipped by the user; the planner owns the decision using the recommended readiness default above.

</user_constraints>

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| HARD-01 | Docker images are built with multi-stage Alpine stages and contain only production dependencies | Validated 4-stage Alpine prototype; runtime `node_modules` is 36.4 MB with no react/vite/typescript; `pg_dump` present; non-root 1001; SPA served from `packages/web/dist`. CI assertions proposed below. |
| HARD-02 | Docker Compose health checks gate dependent service startup and surface unhealthy services | Verified image `HEALTHCHECK` alone satisfies Compose `depends_on: service_healthy`; verified `docker compose ps` shows `(healthy)`. Requires health route to return 503 when DB down **and** a `pool.on('error')` handler so the process survives a DB restart (both validated). |

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|--------------|----------------|-----------|
| Build web SPA | Container build (multi-stage) | — | `tsc -b && vite build` needs devDeps; only `dist/` crosses into the runtime stage. |
| Serve SPA + API on one port | Backend API tier | — | `app.ts` already serves `packages/web/dist` and the `/{*path}` fallback when `NODE_ENV=production`. |
| Readiness signal | Backend API tier | Orchestration | Route owns DB probe + status code; Docker/Compose consume it via `HEALTHCHECK`. |
| Startup gating | Orchestration (Compose) | — | `depends_on: condition: service_healthy` on `db → backend`; image `HEALTHCHECK` makes `backend` gate-able by `web` (dev). |
| Backup execution | Backend API tier | Container FS | `execSync(pg_dump)` as UID 1001 into `/var/backups/cadence` (named volume). |
| Backup path config | Backend config tier | Compose | `BACKUP_DIR` in Zod schema; Compose interpolates the same value into the volume target so they cannot diverge. |

## Standard Stack

No new npm packages are introduced. The only new external artifact is one Alpine OS package.

### Core
| Library / Image | Version | Purpose | Why Standard |
|---|---|---|---|
| `node:22-alpine` | Node 22.23.5, Alpine 3.24.4 `[VERIFIED: docker pull + /etc/alpine-release]` | All four build stages | Matches `engines.node >=22`; smallest official Node image family already in use. |
| `postgresql-client` (apk) | resolves to `postgresql18-client-18.7-r0` on Alpine 3.24 `[VERIFIED: apk search/install]` | `pg_dump` in runtime | Official Alpine meta package; verified `pg_dump 18.7` dumps a PG 17 server (`postgres:17-alpine`) successfully. `postgresql17-client-17.11-r0` also exists and yields `pg_dump 17.12`; either works, but the meta package cannot be dropped by a future Alpine release. |
| `postgres:17-alpine` | 17.x | Compose DB + CI service container | Already the project's server; `pg_isready` healthcheck exists. |

### Supporting
| Item | Version | Purpose | When to Use |
|---|---|---|---|
| `docker` CLI | 29.6.0 local; ubuntu-latest runner `[VERIFIED: existing CI job uses plain docker build]` | Build/boot/assert | Keep plain `docker build` in CI; no buildx action required. |
| `actions/checkout` | repo pins `@v4`; latest is v7.0.1 (2026-07-20) `[VERIFIED: GitHub Releases API]` | Checkout | Use `@v4` to match existing jobs; bumping is a separate chore. |
| `actions/setup-node` | repo pins `@v4`; latest is v7.2.0 (2026-12-02) `[VERIFIED: GitHub Releases API]` | Not needed in the new job unless Node-based assertions are used | The image job can use `curl`/`grep`; only add if running `node -e` assertions. |
| `docker/setup-buildx-action` / `docker/build-push-action` | v4.4.1 / v7.4.0 latest `[VERIFIED: GitHub Releases API]` | Optional BuildKit + GHA layer cache | Only if CI build time becomes a problem; requires `load: true` to `docker run` the result. Plain `docker build` is simpler and already proven in this repo. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|---|---|---|
| `npm ci --omit=dev` in a `prod-deps` stage with only backend `package.json` | `npm ci --omit=dev --workspace packages/backend` with all workspace `package.json`s | Both measured at ~36 MB with no React (verified). `--workspace` is self-documenting but relies on flag semantics; the single-package context mirrors the existing Dockerfile and is already proven. |
| `npm prune --omit=dev` after a full install | — | **Rejected: measured 114 MB before and after prune, React still present.** Production deps of the web workspace are not "extraneous", so prune keeps them. |
| Alpine meta `postgresql-client` | Pin `postgresql17-client` | Pin guarantees major parity with the server but can be removed from a future Alpine repo, breaking builds; meta currently resolves to 18, which dumps 17 fine (verified). |
| Image `HEALTHCHECK` | `healthcheck:` in `docker-compose.yml` | A compose-level `healthcheck` **replaces** (does not merge with) the image `HEALTHCHECK`. Duplicating drifts. Verified Compose gates `service_healthy` off the image `HEALTHCHECK`. |

**Installation (Dockerfile runtime stage):**
```dockerfile
RUN apk add --no-cache postgresql-client
```

**Version verification commands used:**
```bash
docker run --rm node:22-alpine sh -c 'cat /etc/alpine-release; apk search -x postgresql-client; apk add --no-cache postgresql-client && pg_dump --version'
docker run --rm cadence-proto2 sh -c 'id -u; pg_dump --version; du -sh /app/node_modules'
```

## Package Legitimacy Audit

No npm/pip/cargo packages are added, so `slopcheck` is not applicable. One distro package is added:

| Package | Registry | Age | Downloads | Source Repo | slopcheck | Disposition |
|---------|----------|-----|-----------|-------------|-----------|-------------|
| `postgresql-client` (apk) | Alpine 3.24 main | Long-lived distro package (`postgresql18-client-18.7`) | N/A (distro) | `gitlab.alpinelinux.org/alpine/aports` | N/A (not an npm package) | Approved — verified install + `pg_dump` against PG17 |
| `postgresql17-client` (apk) | Alpine 3.24 main | Long-lived (`17.11-r0`, binary reports 17.12) | N/A | same | N/A | Approved alternative if major parity is preferred |

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## Architecture Patterns

### System Architecture Diagram

```
                      docker build (context = repo root)
┌──────────────────────────────────────────────────────────────────────┐
│ deps (node:22-alpine)                                                │
│   package.json + lock + backend/web package.json                     │
│   npm ci --frozen-lockfile  ──────────────► all deps (114 MB)        │
└───────────────┬──────────────────────────────────────────────────────┘
                │
┌───────────────▼──────────────────────────────────────────────────────┐
│ builder (node:22-alpine, FROM deps)                                  │
│   backend tsconfig+src ── tsc ──► packages/backend/dist              │
│   web index.html+tsconfigs+vite.config+src ── tsc -b && vite build   │
│                                    ──► packages/web/dist             │
└───────────────┬──────────────────────────────────────────────────────┘
                │ dist only
┌───────────────▼──────────────────────────────────────────────────────┐
│ prod-deps (node:22-alpine)                                           │
│   root + backend package.json only, npm ci --omit=dev --ignore-scripts│
│                                    ──► backend-only node_modules 36MB│
└───────────────┬──────────────────────────────────────────────────────┘
                │
┌───────────────▼──────────────────────────────────────────────────────┐
│ runner (node:22-alpine)                                              │
│   apk add postgresql-client (pg_dump 18.7)                           │
│   /app/node_modules (36 MB, no react/vite/ts)                        │
│   /app/packages/backend/dist + migrations + package.json             │
│   /app/packages/web/dist  ◄─ app.ts resolves ../../web/dist          │
│   /var/backups/cadence owned 1001:1001                               │
│   USER cadence (uid 1001)  EXPOSE 3000                               │
│   HEALTHCHECK node -e "fetch(.../api/health) → r.ok"                 │
└──────────────────────────────────────────────────────────────────────┘

Runtime:
browser ──GET /──────────► express.static(packages/web/dist) ──► index.html
browser ──GET /api/*────► express routes ──► PG pool ──► postgres:17
docker  ──HEALTHCHECK──► GET /api/health ──► SELECT 1 ──► 200|503
admin   ──POST backup──► execSync(pg_dump) ──► /var/backups/cadence (volume)
```

### Pattern 1: Four-stage Alpine image with a workspace-scoped production install

**What:** `deps` installs the full workspace tree once for compiling; `prod-deps` performs a second, clean install in a context that contains only the backend `package.json`, so npm cannot resolve the web workspace's production dependencies.

**When to use:** npm workspaces with a single root lockfile and one deployable workspace.

**Validated Dockerfile (built and run successfully on 2026-12-03):**

```dockerfile
# Stage 1: all dependencies (needed to build both workspaces)
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/backend/package.json packages/backend/package.json
COPY packages/web/package.json packages/web/package.json
RUN npm ci --frozen-lockfile

# Stage 2: compile backend + build SPA
FROM deps AS builder
COPY tsconfig.json ./
COPY packages/backend/tsconfig.json packages/backend/tsconfig.json
COPY packages/backend/src packages/backend/src
COPY packages/web/index.html packages/web/index.html
COPY packages/web/vite.config.ts packages/web/vite.config.ts
COPY packages/web/tsconfig.json packages/web/tsconfig.json
COPY packages/web/tsconfig.app.json packages/web/tsconfig.app.json
COPY packages/web/tsconfig.node.json packages/web/tsconfig.node.json
COPY packages/web/src packages/web/src
RUN npm run build -w packages/backend && npm run build -w packages/web

# Stage 3: production dependencies only (web workspace deliberately absent)
FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/backend/package.json packages/backend/package.json
RUN npm ci --frozen-lockfile --omit=dev --ignore-scripts && npm cache clean --force

# Stage 4: runtime
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN apk add --no-cache postgresql-client

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 --ingroup nodejs cadence

COPY --from=prod-deps --chown=cadence:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=cadence:nodejs /app/packages/backend/dist ./packages/backend/dist
COPY --chown=cadence:nodejs packages/backend/migrations ./packages/backend/migrations
COPY --from=builder --chown=cadence:nodejs /app/packages/backend/package.json ./packages/backend/package.json
COPY --from=builder --chown=cadence:nodejs /app/packages/web/dist ./packages/web/dist
COPY --from=builder --chown=cadence:nodejs /app/package.json ./package.json

RUN mkdir -p /var/backups/cadence && chown -R cadence:nodejs /var/backups/cadence

USER cadence
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "packages/backend/dist/server.js"]
```

Measured results of this exact prototype: build ~2 min cold, final image 295 MB (base `node:22-alpine` is 234 MB), `node_modules` 36.4 MB, `id -u` = 1001, `GET /` = 200 `text/html` with `<div id="root">`, `GET /plans` = 200 (SPA fallback), `/assets/*.js` = 200, `pg_dump 18.7` (meta package) or `17.12` (pinned package), `npm run db:migrate:prod -w packages/backend` works.

### Pattern 2: Readiness contract with 503 and a survivable pool

**What:** `health.routes.ts` returns `503` when `SELECT 1` fails; `db/index.ts` attaches a pool `'error'` listener so idle-client errors do not crash the process.

**When to use:** Any Node `pg` pool behind a Docker/Compose health check.

**Validated behavior (prototype 2):** with DB up → `200 {"db":"connected"}`; `docker stop` DB → process stays up, `503 {"db":"error"}`, `GET /` still 200; `docker start` DB → `200` again within seconds (pool reconnects).

### Pattern 3: Compose profiles + image-HEALTHCHECK gating

**What:** `web` gets `profiles: [dev]`; `backend` has no compose-level healthcheck and relies on the image `HEALTHCHECK`; `depends_on` conditions gate startup.

**Validated:** `docker compose config --services` (no profile) → `db`, `backend`; with `--profile dev` → adds `web`; `docker compose up` progressed `db Waiting → Healthy → backend Started`, then `backend Waiting → Healthy → probe Started` for a service with `depends_on: backend: condition: service_healthy`. `docker compose ps` printed `Up (healthy)`.

### Anti-Patterns to Avoid
- **`npm prune --omit=dev` to slim a workspace image:** measured no-op for React (114 MB unchanged); web prod deps are not extraneous.
- **Copying both workspace `package.json`s into the prod-deps stage with plain `--omit=dev`:** installs React + the whole web tree (114 MB vs 36 MB, verified).
- **Duplicating the healthcheck in Compose:** a service-level `healthcheck` overrides the image `HEALTHCHECK`; keeping one source avoids drift.
- **Adding a production nginx/web image:** contradicts D-01 and the single-port docs.
- **Relying on `restart: unless-stopped` to fix unhealthy:** Docker restart policies act on process exit, not health status; unhealthy is surfaced, not restarted.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Health probe HTTP client in Alpine | curl/wget install, shell+nc loop | Node 22 global `fetch` one-liner (already in Dockerfile) | No extra package; same runtime as the app. |
| Workspace production install | Custom `cp` of node_modules / prune scripts | `npm ci --omit=dev --ignore-scripts` in a backend-only context | Deterministic, lockfile-checked; measured 36 MB backend-only. |
| Compose health polling | Polling loops in entrypoint | `depends_on: condition: service_healthy` + image `HEALTHCHECK` | Native Compose behavior, verified. |
| Volume permission fixups | Root entrypoint + chown every boot | `RUN mkdir -p … && chown` in the image; named volume inherits ownership on first use | Verified: fresh named volume mounted at an image-owned dir shows `1001 1001`; no entrypoint needed. |
| CI image assertions | Custom test harness | Plain `docker build`, `docker run --network host`, `curl`, `grep`, `docker exec id -u` | Same pattern already green in `ci.yml`. |

## Common Pitfalls

### Pitfall 1: Health check that can never fail (HARD-02 no-op)
**What goes wrong:** `/api/health` returns 200 with `db:"error"` when Postgres is unreachable; the image `HEALTHCHECK` (`r.ok`) always passes, `docker compose ps` always says healthy.
**Evidence:** started the prototyped container with `DATABASE_URL=postgres://…@no-such-host:5432/…` → `200 {"data":{"db":"error"}}`.
**Avoid:** `res.status(dbStatus === 'connected' ? 200 : 503)`; keep the JSON body. Recommend `status: dbStatus === 'connected' ? 'ok' : 'degraded'` and update docs; no code consumer reads `data.status` (verified: only `/api/admin/health` is used by the web admin page).
**Warning signs:** health check green while login/plan endpoints 500.

### Pitfall 2: Backend process crashes when Postgres restarts
**What goes wrong:** `pg.Pool` emits `'error'` on idle clients; without a listener Node throws and exits.
**Evidence:** `docker stop` on the DB produced `node:events:497 throw er … error: terminating connection due to administrator command … Emitted 'error' event on BoundPool instance at Client.idleListener` and the container exited 1. This makes 503 readiness unobservable at runtime and turns a DB restart into a backend crash loop.
**Avoid:** in `packages/backend/src/db/index.ts`, `pool.on('error', (err) => logger.error({ err }, 'idle database client error'));` — verified: process survives DB stop, returns 503, recovers to 200 after DB start.
**Warning signs:** `docker compose logs backend` shows an unhandled `error` event after any DB maintenance.

### Pitfall 3: Shipping React into the API image
**What goes wrong:** `npm ci --omit=dev` with both workspace `package.json`s present installs web production deps.
**Evidence:** 114 MB with `react`; 36 MB without. `npm prune --omit=dev` afterwards leaves `react` in place (114 MB unchanged).
**Avoid:** prod-deps stage copies only root + backend `package.json` (or use `--workspace packages/backend`). Assert in CI: `test ! -d node_modules/react`, `test ! -d node_modules/vite`.

### Pitfall 4: Misreading `.dockerignore`'s `*.ts`
**What goes wrong:** assuming `*.ts` excludes `packages/web/src/api/client.ts` / `vite.config.ts` and "fixing" it unnecessarily, or leaving `.planning`/`graphify-out` in the build context (11 MB + 9.6 MB + 4.3 MB `packages/web/dist`).
**Evidence:** controlled Docker build with `.dockerignore` containing only `*.ts`: root `root.ts` was excluded, `sub/one.ts`, `sub/nested/two.ts`, `sub/app.tsx` were **included**. Docker's matcher adds `**/` only to patterns without a separator in a way that still matched root-level here; the observed behavior is what matters.
**Avoid:** don't rely on `*.ts`; either remove it (and `!packages/backend/src/**/*.ts`) for clarity or leave it. Do add `packages/mobile`, `.planning`, `graphify-out`, `packages/web/dist`, `packages/backend/dist` to keep the context small. Use explicit `COPY`s so a stale local `dist` can never leak in.

### Pitfall 5: `execSync(pg_dump)` blocks the event loop during backups
**What goes wrong:** a multi-minute dump blocks all HTTP handling; the healthcheck (separate process, 5 s timeout) times out and the container is marked unhealthy during a legitimate backup.
**Evidence:** code review of `admin.service.createBackup` (`execSync` with a 300 s timeout); behavior is inherent to `execSync`.
**Avoid:** document it as a known limitation for Phase 11; Phase 12 should make backups async (`spawn`) and/or raise the healthcheck timeout. Do not let a backup-alert be mistaken for an outage.

### Pitfall 6: Named volume vs bind mount ownership
**What goes wrong:** a fresh named volume can be root-owned if the image does not create/chown the directory; an existing host bind mount is always host-owned.
**Evidence:** image with `mkdir -p /data && chown 1001:1001 /data`, fresh named volume → `drwxr-xr-x 1001 1001`; a bind mount would show the host's uid.
**Avoid:** create+chown in the image (verified), mount `cadence_backups:${BACKUP_DIR:-/var/backups/cadence}` so path and mount move together (validated with `docker compose config`), keep the docs' manual `chown` instructions only for bind-mount deployments.

### Pitfall 7: `BACKUP_DIR` divergence
**What goes wrong:** setting `BACKUP_DIR=/data/backups` while the volume stays mounted at `/var/backups/cadence` writes backups to the container layer (lost on recreate).
**Avoid:** interpolate the same variable into the volume target (`- cadence_backups:${BACKUP_DIR:-/var/backups/cadence}`), verified; document that changing it after first use creates a new empty volume.

### Pitfall 8: Healthcheck hardcodes `localhost:3000`
**What goes wrong:** overriding `PORT` makes the healthcheck probe the wrong port.
**Avoid:** build the URL from `process.env.PORT` in the `HEALTHCHECK` one-liner (validated syntax); Compose pins `PORT: 3000` anyway.

### Pitfall 9: Version skew between `pg_dump` and server
**What goes wrong:** an older `pg_dump` than the server major aborts. Alpine 3.24's meta package resolves to 18.7; PG17 server is older, so it works (verified dump). Pinning `postgresql17-client` also works (17.12).
**Avoid:** don't install `postgresql16-client`; assert `pg_dump --version` in CI.

### Pitfall 10: `--ignore-scripts` and native modules
**What goes wrong:** native deps that compile at install time break when scripts are skipped.
**Evidence:** `bcrypt@6.0.0` ships `prebuilds/linux-x64/{bcrypt.glibc.node,bcrypt.musl.node}`; `require('bcrypt')` + `hashSync/compareSync` succeeded inside the Alpine image with `--ignore-scripts`. Safe here.
**Avoid:** if a future dependency lacks musl prebuilds, either drop `--ignore-scripts` and add build tooling or replace the dependency.

### Pitfall 11: CI networking to the service container
**What goes wrong:** `DATABASE_URL=…@localhost:5432` inside a bridge-network app container points at itself.
**Avoid:** run the app with `--network host` (existing repo pattern) so `localhost:5432` is the runner-published service port; publish the app on 3000 and curl from the runner.

### Pitfall 12: `docker compose down -v` now deletes backups
**What goes wrong:** adding `cadence_backups` to the `volumes:` block means `down -v` destroys backups along with the DB.
**Avoid:** explicit warning in `docs/DEPLOYMENT.md`; keep `down` (no `-v`) in normal operation.

### Pitfall 13: Sourcemaps are shipped and served
**What goes wrong:** `vite.config.ts` sets `build.sourcemap: true`, so `packages/web/dist/assets/*.map` (~3.7 MB) lands in the image and is publicly served.
**Avoid:** acceptable for an MIT self-hosted app, but note it; if undesired, gate sourcemaps on an env var (separate change, not required by HARD-01).

### Pitfall 14: The SPA fallback swallows unknown `/api/*` paths
**What goes wrong:** `app.get('/{*path}')` returns `index.html` with 200 for an unknown API path, so a mis-typed health URL looks healthy.
**Avoid:** assert the exact `/api/health`; don't "fix" the fallback in this phase (out of scope).

## Code Examples

### Readiness route (validated)
```typescript
// packages/backend/src/routes/health.routes.ts
router.get('/', async (_req, res) => {
  let dbStatus = 'connected';
  try {
    await db.execute(sql`SELECT 1`);
  } catch {
    dbStatus = 'error';
  }

  res.status(dbStatus === 'connected' ? 200 : 503).json({
    data: {
      status: dbStatus === 'connected' ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      db: dbStatus,
      uptime: process.uptime(),
    },
    error: null,
  });
});
```

### Pool error handler (validated)
```typescript
// packages/backend/src/db/index.ts
import { logger } from '../lib/logger';

const pool = new Pool({ connectionString: env.DATABASE_URL, max: 20, idleTimeoutMillis: 30000 });
pool.on('error', (err) => {
  logger.error({ err }, 'idle database client error');
});
```

### BACKUP_DIR wiring
```typescript
// packages/backend/src/config/env.ts
BACKUP_DIR: z.string().default('/var/backups/cadence'),

// packages/backend/src/services/admin.service.ts
const BACKUP_DIR = env.BACKUP_DIR;
```

```yaml
# docker-compose.yml (backend)
environment:
  BACKUP_DIR: ${BACKUP_DIR:-/var/backups/cadence}
volumes:
  - cadence_backups:${BACKUP_DIR:-/var/backups/cadence}

volumes:
  postgres_data:
  cadence_backups:
```

### Compose profile + gating (validated)
```yaml
  web:
    profiles: [dev]
    depends_on:
      backend:
        condition: service_healthy   # optional; list form also works

  backend:
    # no healthcheck here — the image HEALTHCHECK is inherited and gates dependents
    depends_on:
      db:
        condition: service_healthy
```

### CI job (composed from the existing green job + validated commands)
```yaml
  production-image-smoke:
    name: Production image boot smoke
    runs-on: ubuntu-latest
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
          --health-interval 5s --health-timeout 5s --health-retries 10
    steps:
      - uses: actions/checkout@v4
      - name: Build production image
        run: docker build --tag cadence-backend:ci .

      - name: Image contents (HARD-01)
        run: |
          docker run --rm cadence-backend:ci sh -ec '
            test ! -d node_modules/react
            test ! -d node_modules/vite
            test ! -d node_modules/typescript
            pg_dump --version
            test "$(id -u)" = "1001"'

      - name: Migrate with the packaged runner
        run: >-
          docker run --rm --network host
          --env DATABASE_URL=postgres://cadence_test:cadence_test@localhost:5432/cadence_test
          cadence-backend:ci npm run db:migrate:prod -w packages/backend

      - name: Boot and assert health + SPA + non-root (HARD-02)
        run: |
          set -euo pipefail
          docker run -d --name cadence-ci --network host \
            -e NODE_ENV=production -e HOST=0.0.0.0 -e PORT=3000 \
            -e DATABASE_URL=postgres://cadence_test:cadence_test@localhost:5432/cadence_test \
            -e JWT_SECRET="$(openssl rand -hex 32)" \
            cadence-backend:ci
          trap 'docker logs cadence-ci || true; docker rm -f cadence-ci || true' EXIT
          code=000
          for _ in $(seq 1 60); do
            code=$(curl -s -o /tmp/health.json -w '%{http_code}' http://localhost:3000/api/health || true)
            [ "$code" = "200" ] && break; sleep 1
          done
          cat /tmp/health.json
          test "$code" = "200"
          grep -q '"db":"connected"' /tmp/health.json
          curl -fsS http://localhost:3000/ | grep -q 'id="root"'
          test "$(docker exec cadence-ci id -u)" = "1001"

      - name: Readiness 503 with an unreachable database (HARD-02)
        run: |
          set -euo pipefail
          docker run -d --name cadence-nodb --network host \
            -e NODE_ENV=production -e HOST=0.0.0.0 -e PORT=3100 \
            -e DATABASE_URL=postgres://x:y@127.0.0.1:1/cadence \
            -e JWT_SECRET="$(openssl rand -hex 32)" \
            cadence-backend:ci
          trap 'docker logs cadence-nodb || true; docker rm -f cadence-nodb || true' EXIT
          code=000
          for _ in $(seq 1 30); do
            code=$(curl -s -o /tmp/health-nodb.json -w '%{http_code}' http://localhost:3100/api/health || true)
            [ "$code" = "503" ] && break; sleep 1
          done
          cat /tmp/health-nodb.json
          test "$code" = "503"
          grep -q '"db":"error"' /tmp/health-nodb.json
          curl -fsS http://localhost:3100/ | grep -q 'id="root"'
          test "$(docker exec cadence-nodb id -u)" = "1001"

      - name: Compose contract (HARD-02)
        run: |
          set -euo pipefail
          DB_PASSWORD=x JWT_SECRET=0123456789abcdef0123456789abcdef \
            docker compose config --format json > /tmp/compose.json
          node -e '
            const c = require("/tmp/compose.json");
            if (c.services.web.profiles?.includes("dev") !== true) throw new Error("web not profiled");
            if (c.services.backend.depends_on.db.condition !== "service_healthy") throw new Error("db gate missing");
            if (!c.volumes.cadence_backups) throw new Error("backup volume missing");
          '
```

Notes: the `--network host` + `localhost:5432` pattern is already used by the existing `production-image-smoke` job; `openssl` is available on ubuntu-latest. Do **not** add a compose healthcheck to `backend` — the image `HEALTHCHECK` is what gated `service_healthy` in testing.

### Unit test for the readiness contract (Wave 0)
```typescript
// packages/backend/src/tests/health.test.ts
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { db } from '../db';
import { app } from '../app';

let server: Server;
let port: number;

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, () => {
    port = (server.address() as AddressInfo).port; resolve();
  }));
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('GET /api/health', () => {
  it('returns 200 when the database probe succeeds', async () => {
    vi.spyOn(db, 'execute').mockResolvedValue({} as never);
    const res = await fetch(`http://localhost:${port}/api/health`);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject({ db: 'connected' });
  });

  it('returns 503 with the same body shape when the probe fails', async () => {
    vi.spyOn(db, 'execute').mockRejectedValue(new Error('db down'));
    const res = await fetch(`http://localhost:${port}/api/health`);
    expect(res.status).toBe(503);
    expect((await res.json()).data).toMatchObject({ db: 'error' });
  });
});
```
If `vi.spyOn(db, 'execute')` fails (method not writable), mock the module instead:
`vi.mock('../db', () => ({ db: { execute: vi.fn() }, pool: { on: vi.fn(), end: vi.fn(), totalCount: 0 } }))` before importing `app`.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|---|---|---|---|
| `npm ci --production` | `npm ci --omit=dev` | npm 7+ | `--production` still aliases; use `--omit=dev` for clarity. |
| Compose `depends_on` list (start order only) | `depends_on.condition: service_healthy` | Compose v2 | Verified gating; requires the dependency to have a healthcheck. |
| `docker-compose` v1 binary | `docker compose` v2 plugin | Docker 24+ (docs already require) | Profiles and condition syntax supported. |
| Single shared Dockerfile for dev+prod | Separate `Dockerfile` (prod) and `Dockerfile.web` (dev) with Compose profiles | this phase | `docker compose up` = db + backend. |

**Deprecated/outdated:** the docs section "Frontend build" in `docs/DEPLOYMENT.md` (lines ~547-559) states the Dockerfile builds only the backend and tells operators to build the frontend separately — this becomes false and must be rewritten.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Docker Engine | build/boot/CI | ✓ | 29.6.0 local; ubuntu-latest runner | — |
| Docker Compose v2 | profiles/health gating | ✓ | v5.7.0 local (docs require ≥2.20) | — |
| Node.js | local tests/build | ✓ | 22.23.1 | — |
| npm | workspace installs | ✓ | 10.9.8 | — |
| PostgreSQL client (apk) | `pg_dump` | ✓ in `node:22-alpine` repos | 17.12 / 18.7 | build from source only if apk repo drops it |
| PostgreSQL 17 server | Compose + CI | ✓ image `postgres:17-alpine` | 17.x | — |
| GitHub-hosted runner Docker | CI image build | ✓ (existing job uses it) | — | self-hosted runner would need Docker |

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.1.10 (+ Node's built-in `fetch` for HTTP assertions) |
| Config file | `packages/backend/vitest.config.ts` (setup: `src/tests/setup.ts`) |
| Quick run command | `cd packages/backend && npx vitest run src/tests/health.test.ts` |
| Full suite command | `cd packages/backend && npx vitest run` (CI: `npm ci && npx vitest run` in `packages/backend`) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| HARD-01 | Image builds from Alpine stages; runtime deps backend-only | CI image assertion | `docker run --rm cadence-backend:ci sh -ec 'test ! -d node_modules/react; test ! -d node_modules/vite; test ! -d node_modules/typescript'` | ❌ Wave 0 (CI job) |
| HARD-01 | SPA built into image and served on `/` | CI smoke | `curl -fsS localhost:3000/ \| grep -q 'id="root"'` | ❌ Wave 0 (CI job) |
| HARD-01 | Process is non-root (UID 1001) | CI assertion | `test "$(docker run --rm cadence-backend:ci id -u)" = 1001` | ❌ Wave 0 (CI job) |
| HARD-01 | `pg_dump` present in runtime | CI assertion | `docker run --rm cadence-backend:ci pg_dump --version` | ❌ Wave 0 (CI job) |
| HARD-02 | `/api/health` 200 when DB up, `db:"connected"` | Unit + CI smoke | `npx vitest run src/tests/health.test.ts`; `curl … \| grep '"db":"connected"'` | ❌ Wave 0 (`health.test.ts`) |
| HARD-02 | `/api/health` 503 when DB down, body preserved, process alive | Unit + CI smoke | same unit file; second CI container with dead DB URL asserts 503 and still serves `/` | ❌ Wave 0 |
| HARD-02 | Compose gates `db → backend`, `web` is dev-profiled, backup volume exists | Contract check | `docker compose config --format json` + `node -e` assertions (see CI snippet) | ❌ Wave 0 (CI step) |
| HARD-02 | `docker compose up` starts only `db` + `backend`; `ps` shows healthy | Manual UAT | `docker compose up -d && docker compose ps` | Manual-only (requires a running daemon) |

### Sampling Rate
- **Per task commit:** `cd packages/backend && npx vitest run src/tests/health.test.ts`
- **Per wave merge:** `cd packages/backend && npx vitest run` (existing suite, 515 passing baseline)
- **Phase gate:** full backend suite green + `docker build` succeeds + new CI job green before `/gsd-verify-work`

### Wave 0 Gaps
- [ ] `packages/backend/src/tests/health.test.ts` — 200/503 contract for HARD-02
- [ ] New/extended CI job (`production-image-smoke`) with the assertions above — HARD-01/HARD-02
- [ ] No shared fixtures needed; existing `setup.ts` env defaults suffice
- [ ] Framework install: none (Vitest already present)

## Security Domain

`security_enforcement` is enabled (absent from config = enabled).

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | Not touched (JWT/bcrypt unchanged; bcrypt verified working in Alpine). |
| V3 Session Management | no | Not touched. |
| V4 Access Control | no | Admin endpoints unchanged; `/api/health` remains public by design. |
| V5 Input Validation | yes (small) | `BACKUP_DIR` added to the Zod env schema; no new request input. |
| V6 Cryptography | no | No new crypto; `pg_dump` uses the existing connection string. |
| V14 Configuration | yes | Non-root UID 1001, no secrets copied (`.env` excluded), no dev tooling in the image, no docker socket, only the backup volume writable. |

### Known Threat Patterns for this stack
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Secrets baked into image layers | Information Disclosure | `.env` in `.dockerignore`; Compose injects `DATABASE_URL`/`JWT_SECRET` at runtime; `BACKUP_DIR` is non-secret. |
| Container escape via root process | Elevation of Privilege | `USER cadence` (1001); verified `Config.User=cadence`, `id -u=1001`. |
| Backup files world-readable on host | Information Disclosure | Volume is 0755/owned 1001; document that volume access equals DB dump access; off-host retention is Phase 12. |
| Health endpoint as recon | Information Disclosure | Existing body only exposes `db` status/uptime; no version/secret leakage. |
| Unpinned OS package supply chain | Tampering | Alpine official repo only; assert `pg_dump --version` in CI. |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | GitHub-hosted `ubuntu-latest` still provides Docker Engine + Compose v2 for `docker build/run` | CI job | Existing CI job already uses plain `docker build`, so risk is low; if removed, the job needs a docker setup action. |
| A2 | A service-level Compose `healthcheck` replaces (rather than merges with) the image `HEALTHCHECK` | Standard Stack / Pitfalls | Not relied on — the recommendation is to define only the image `HEALTHCHECK`. |
| A3 | `npm ci --omit=dev` continues to tolerate a lockfile that references an absent workspace (`packages/web`) | Pitfall 3 | If a future npm changes this, use `--workspace packages/backend` (also measured working). |
| A4 | `postgresql-client` continues to resolve to a client major ≥ 17 on future Alpine releases | Pitfalls 9 | A client older than the server would break backups; CI `pg_dump` + a real dump assertion would catch it. |
| A5 | `vite build`'s `sourcemap: true` staying public is acceptable for an MIT self-hosted app | Pitfalls 13 | If not, gate sourcemaps; no functional impact. |
| A6 | Admin health page uses `/api/admin/health` (not `/api/health`), so a 503 on the public health route does not break it | Pitfall 1 | Verified by grep of `packages/web/src`; if a consumer appears later, it must treat 503 as unhealthy. |

## Open Questions (RESOLVED)

1. **Should the existing `production-image-smoke` job be extended or a new job added?**
   - What we know: the existing job already builds the image and has a PG17 service container; D-05 says "add a CI job" with boot assertions.
   - What's unclear: whether the user wants strict literal job separation at the cost of a second ~2-minute image build.
   - Recommendation: extend and rename the existing job (one build, migrate + boot + assertions). If strict separation is required, add a new job with the same steps; budget +2 min per PR.
   - **RESOLVED:** extend the existing `production-image-smoke` job without renaming it (branch-protection check names stay stable) — Plan 11-04, Tasks 1-2.

2. **Does `data.status` become `"degraded"` or stay `"ok"` on 503?**
   - What we know: no code consumer reads `data.status`; docs only show the healthy example.
   - Recommendation: `"ok"` / `"degraded"` is clearer for operators; update `docs/DEPLOYMENT.md` and `docs/CONFIGURATION.md` accordingly. Keeping `"ok"` is the minimal diff.
   - **RESOLVED:** use `"ok"` on 200 and `"degraded"` on 503 — Plan 11-01 Task 1 (route), documented in Plan 11-03 Task 2.

3. **Does the dev `web` profile need `depends_on: backend: condition: service_healthy`?**
   - What we know: it works (verified) but adds a ~10-30 s wait to the dev loop; CONTEXT calls it cosmetic.
   - Recommendation: keep the list form (`depends_on: [backend]`) or upgrade to `service_healthy`; either passes HARD-02 (backend gating is what matters).
   - **RESOLVED:** keep the existing list-form `depends_on: [backend]` for the dev profile — Plan 11-03 Task 1 (backend→db `service_healthy` gating is what HARD-02 requires).

## Sources

### Primary (HIGH confidence — measured in this session)
- Docker 29.6 / Compose v5.7 experiments: 4-stage Alpine prototype build + boot; health 200/503 transitions; DB-stop crash before fix and survival after; named-volume ownership; `.dockerignore` matcher behavior; `npm ci --omit=dev` size/content; `npm prune` no-op; `pg_dump` 17 and 18 dumps against PG17; bcrypt musl prebuild; `npm run db:migrate:prod` in the image; Compose profiles + `service_healthy` gating (see commands inline above).
- Repo files: `Dockerfile`, `Dockerfile.web`, `docker-compose.yml`, `.dockerignore`, `.github/workflows/ci.yml`, `packages/backend/src/{app.ts,server.ts,db/index.ts,routes/health.routes.ts,services/admin.service.ts,config/env.ts,lib/logger.ts}`, `packages/web/{vite.config.ts,tsconfig*.json,index.html,src/api/client.ts}`, docs and README.

### Secondary (MEDIUM confidence — external docs)
- npm CLI v10 `npm ci` docs — `--omit`, `--workspace`, `--include-workspace-root`, `--ignore-scripts` semantics: https://docs.npmjs.com/cli/v10/commands/npm-ci
- Docker Compose startup order / `depends_on.condition: service_healthy`: https://docs.docker.com/compose/how-tos/startup-order/
- Docker Compose profiles: https://docs.docker.com/compose/how-tos/profiles/
- Docker restart policies (act on exit, not health): https://docs.docker.com/engine/containers/start-containers-automatically/
- GitHub Releases API for action versions: `docker/build-push-action` v7.4.0, `docker/setup-buildx-action` v4.4.1, `actions/checkout` v7.0.1, `actions/setup-node` v7.2.0 (checked 2026-12-03).

### Tertiary (LOW confidence)
- None material. All load-bearing claims were executed or sourced above.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions and package availability verified by pulling images and running `apk`.
- Architecture: HIGH — the exact Dockerfile and Compose shapes were built, booted, and asserted.
- Pitfalls: HIGH — the two biggest (health always-200, pool crash) were reproduced with logs; npm install behaviors measured.
- CI YAML: MEDIUM — composed from the repo's existing green job plus locally validated commands; not executed on GitHub Actions in this session.

**Research date:** 2026-12-03
**Valid until:** ~2027-01-02 (30 days; Docker/npm behavior stable, action majors and Alpine packages drift)
