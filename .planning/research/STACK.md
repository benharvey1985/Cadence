# Technology Stack

**Project:** Cadence — Self-hosted running training platform
**Researched:** 2026-07-17
**Overall confidence:** HIGH

## Recommended Stack

### Core Runtime

| Technology | Version | Purpose | Why |
|---|---|---|---|
| Node.js | 22.x LTS (v22.23.1+) | Server runtime | Active LTS through Apr 2027; V8 Maglev compiler, native ESM, built-in fetch/WebSocket, TypeScript type stripping. Use `node:22-alpine` Docker image. |
| TypeScript | 5.x (latest 5.7+) | Type safety | Non-negotiable for a new backend in 2026. Catches entire categories of bugs at compile time. Node 22 has native type stripping for fast iteration. |
| Express | 5.x (v5.1.0+) | HTTP framework | **Use Express 5, not Express 4.** Express 5 is stable since Sep 2024 and is the default `latest` npm tag since March 2025. Key wins: async error propagation (no more `express-async-errors` wrappers), `path-to-regexp` v8 (safer route matching), Brotli compression, Node 18+ only (cleaner codebase). The ecosystem size and community familiarity outweigh any performance gap with Fastify for this project's scale. |

**Why Express 5 over alternatives:**
- **Fastify** — 2-3x faster on JSON serialization benchmarks, but Cadence is a CRUD-heavy training platform, not a high-throughput API gateway. The speed difference is irrelevant at the expected scale (dozens to low hundreds of concurrent users on a $5-20/month VPS). Fastify's smaller plugin ecosystem and stricter validation patterns add unnecessary friction for community contributors.
- **NestJS** — Overkill for a 50-100 endpoint REST API. The DI system, decorators, and module architecture add complexity that reduces contributor velocity for an open-source project. Express's simplicity lets contributors understand the full codebase in an afternoon.
- **Hono** — Excellent for edge runtimes, but Cadence is self-hosted on Node.js, not edge-deployed. Express 5's ecosystem depth (middleware, tutorials, community knowledge) is a stronger fit.

### Database

| Technology | Version | Purpose | Why |
|---|---|---|---|
| PostgreSQL | 17.x (v17.10+) | Primary database | Released Sep 2024, EOL Nov 2029. 20x less memory for VACUUM, up to 2x better write throughput, SIMD acceleration, `JSON_TABLE`. Docker image `postgres:17-alpine` (~155MB). The constraint in PROJECT.md specifies PostgreSQL. |
| Drizzle ORM | 0.40+ (latest 0.45+) | Type-safe query builder | **Use Drizzle, not Prisma.** SQL-first design, no code generation step, zero-dependency runtime, ~12KB gzip bundle vs Prisma's ~1.6MB. Drizzle's `pgTable` definitions are plain TypeScript — no schema DSL, no `prisma generate` step. This keeps the Docker image smaller and the dev loop faster. Critical for self-hosting: Drizzle has no native binary (Prisma's Rust engine was replaced in v7 but still bundles larger). Drizzle's migration tool (`drizzle-kit`) produces plain SQL files — transparent and auditable. |

**Why Drizzle over Prisma:**
- **Bundle size** — ~12 KB gzip vs ~1.6 MB. Matters for Docker image size on low-cost VPS storage.
- **Cold start** — Near-instant vs Prisma's 200-300ms. Not critical for long-running server, but eliminates a class of complexity.
- **No generation step** — Change a table definition, save the file, types update instantly. No `prisma generate` in build pipeline.
- **SQL transparency** — Drizzle's `db.select().from(workouts).where(eq(workouts.userId, id))` reads like the SQL it generates. When debugging a query performance issue, you can copy the Drizzle output and run it directly in `psql`.
- **Edge/self-host friendly** — No native engine binary to compile per platform. Just JavaScript.

**Verdict:** Drizzle is the correct choice for an open-source, self-hosted project where SQL competence is expected from contributors and bundle size matters.

### Authentication & Security

| Technology | Version | Purpose | Why |
|---|---|---|---|
| jose | 5.x | JWT creation & verification | **Use jose, not jsonwebtoken.** Modern, zero-dependency, ESM-native, Promise-based. Forced algorithm declaration prevents `alg:none` attacks. Supports JWE (encrypted tokens), JWK, JWKS — capabilities jsonwebtoken lacks. 76M weekly downloads vs jsonwebtoken's 41M. Active maintenance by Panva. The standard for new projects in 2026. |
| bcrypt | 5.x | Password hashing | Industry standard. No better choice for password hashing in Node.js in 2026. Argon2 (via `argon2` npm) is theoretically stronger but has native compilation requirements that add Docker build complexity for marginal benefit in a self-hosted context. |
| zod | 3.x | Request validation | Industry standard for TypeScript-first validation. Pairs with Drizzle for end-to-end type safety. Infer types from schemas — `z.infer<typeof schema>`. Zero-config integration with Express 5 middleware. |
| helmet | 8.x | HTTP security headers | Sets CSP, HSTS, X-Frame-Options, etc. Essential for self-hosted deployments behind any network. |
| cors | 2.x | CORS configuration | Needed for mobile app API access. Configure strict origin whitelist in production. |
| express-rate-limit | 7.x | Rate limiting | Protects auth endpoints from brute force. Required for any internet-facing self-hosted deployment. |

### API Architecture

| Technology | Version | Purpose | Why |
|---|---|---|---|
| tsx | 4.x | TypeScript execution | Use `tsx` for development (fast TS execution via esbuild). Not needed in production — build with `tsc` and run compiled JS. |
| pino | 9.x | Structured logging | Fastest Node.js logger. JSON output works with Docker log drivers. Use `pino-pretty` for dev, raw JSON for production. |
| node-cron | 3.x | Scheduled tasks | Plan generation, streak recalculation, DB maintenance. Lightweight, no external dependency. |
| dotenv | 16.x | Environment config | Load `.env` in development. In Docker Compose, use `env_file` or environment section. |

### Mobile Stack (React Native)

| Technology | Version | Purpose | Why |
|---|---|---|---|
| React Native | 0.85+ (New Architecture) | Cross-platform framework | New Architecture (JSI + Fabric + TurboModules) is mandatory since RN 0.82 — the legacy bridge is removed. Hermes is the default JS engine on both platforms. 0.85 (Apr 2026) is the first fully bridgeless release. Use Expo SDK 55+ (wraps RN 0.83) for managed build pipeline. |
| Expo | SDK 55+ | Build & deploy platform | Managed workflow for most of the app; EAS Build for CI; EAS Update for OTA JS updates. Expo Go works for development. WatermelonDB requires a custom dev client (EAS Build or `expo prebuild`). |
| React Navigation | 7.x | Navigation library | Industry standard. v7 (Nov 2024) added sidebar support, tab animations, typed params. Stack + Bottom Tabs + Drawer cover all navigation patterns needed. |
| Zustand | 5.x | Client state management | **Use Zustand, not Redux.** Minimal boilerplate, no Provider wrapping, TypeScript-first, atomic selectors prevent unnecessary re-renders. Pair with MMKV for persistence (auto-saves user preferences, auth tokens, etc.). For this app's complexity (auth state, UI preferences, active workout), Zustand is the right fit — Redux would be over-architecting. |
| TanStack Query | 5.x | Server state & caching | Handles all API data fetching, caching, background refetch, optimistic updates, and pagination. Eliminates the need to manually manage loading/error states. Essential for the offline-first architecture — TanStack Query's `networkMode` and stale-while-revalidate patterns are the foundation of the sync layer. |
| WatermelonDB | 4.0+ | Local relational database | **The key offline-first component.** Built on SQLite with a reactive, lazy-loading layer. Provides a sync protocol (`synchronize()`) that handles push/pull with the server. Designed for exactly this use case: complex relational data (workouts, plans, weekly schedules) that must work offline. Supports incremental delta sync — critical for mobile data usage. |
| MMKV | 2.x | Fast key-value storage | 10-50x faster than AsyncStorage. Used for: Zustand persistence, auth token storage, app settings, sync metadata (last sync timestamp, sync cursor). |
| Victory Native | 41.x | Charts & visualization | **Use Victory Native, not react-native-chart-kit.** Built on D3 + Skia (GPU-accelerated rendering) + Reanimated (UI thread animations). Supports line charts (pace trends), bar charts (monthly mileage), area charts (volume over time), pie charts (workout type distribution). 100+ FPS on mid-range devices. The migration from `victory-native-xl` to `victory-native` v41 is complete — this is the maintained, active project under Nearform. |
| @shopify/react-native-skia | 1.x | GPU-accelerated graphics | Peer dependency of Victory Native. Also useful for custom progress rings and workout intensity visualizations. |
| react-native-reanimated | 3.x | UI thread animations | Peer dependency of Victory Native. Used for smooth chart animations, workout timer, swipe gestures, transitions. |
| @react-native-community/netinfo | 11.x | Network detection | Detect connectivity state for offline sync triggering. Used by the sync service to know when to push/pull. |

### Offline-First Architecture Rationale

```
User Action → WatermelonDB (local SQLite) → UI updates immediately (reactive observables)
           → Sync queue records change
           → NetInfo detects connectivity
           → SyncService pushes changes to REST API
           → API returns server changes
           → WatermelonDB merges with conflict resolution (last-write-wins with server timestamp)
```

This is the standard WatermelonDB sync pattern, validated across many production React Native apps. The key design choice: **local DB is the source of truth**, not the server. This means the app works fully offline and syncs when connectivity returns.

**Why WatermelonDB over:**
- **SQLite (expo-sqlite)** — You'd have to write the entire sync engine yourself. Sync is where offline-first projects implode. WatermelonDB's built-in `synchronize()` eliminates this risk.
- **Realm** — MongoDB's licensing changes and the Atlas Device Sync uncertainty make it a long-term risk for an open-source project.
- **AsyncStorage / MMKV only** — Key-value storage can't model relational queries (workouts by week, plans with nested days). You'd end up implementing a query layer yourself.

### Infrastructure & Deployment

| Technology | Version | Purpose | Why |
|---|---|---|---|
| Docker | 24.x+ (Engine) + Compose v2 | Containerization | Standard. Docker Compose v2 is built into the Docker CLI (`docker compose` not `docker-compose`). |
| Nginx | 1.27+ (latest stable) | Reverse proxy | TLS termination, static file serving, request buffering. Use official `nginx:alpine` image. Optional — can deploy behind any reverse proxy. |
| docker-compose.yml | v3.8+ | Service orchestration | Defines `api`, `db`, and optional `nginx` services. Health checks, volume mounts, `.env` for secrets, restart policies. |

**Deployment profile:** The entire stack runs on a $5-20/month VPS (1GB RAM, 1 CPU). PostgreSQL + Node.js API share the available memory comfortably at this scale.

### Testing

| Technology | Version | Purpose | Why |
|---|---|---|---|
| Vitest | 3.x | Backend testing | Fast, Vite-native test runner. Compatible with TypeScript, supports `vi.mock()` for mocking. Better DX than Jest for new projects. |
| React Native Testing Library | 12.x | Mobile component tests | The standard for RN component testing. Pairs with Jest (default in RN). |
| MSW | 2.x | API mocking | Mock API responses in tests without mocking fetch. Works for both backend integration tests and mobile tests. |

## Installation

### Backend

```bash
# Core
npm install express@5 jose@5 bcrypt zod drizzle-orm postgres
npm install helmet cors express-rate-limit pino dotenv

# Dev
npm install -D typescript @types/express @types/bcrypt tsx vitest
npm install -D drizzle-kit
```

### Mobile (React Native with Expo)

```bash
# Core
npx create-expo-app@latest cadence-mobile
npx expo install react-native-screens react-native-safe-area-context

# Navigation
npm install @react-navigation/native @react-navigation/native-stack
npm install @react-navigation/bottom-tabs @react-navigation/drawer

# State & data
npm install zustand @tanstack/react-query
npm install @nozbe/watermelondb @nozbe/with-observables
npm install react-native-mmkv @react-native-community/netinfo

# Charts & UI
npm install victory-native @shopify/react-native-skia
npm install react-native-reanimated react-native-gesture-handler
```

### Docker

```dockerfile
# Dockerfile — multi-stage build
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --frozen-lockfile

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 --ingroup nodejs cadence
COPY --from=builder --chown=cadence:nodejs /app/dist ./dist
COPY --from=builder --chown=cadence:nodejs /app/node_modules ./node_modules
USER cadence
EXPOSE 3000
CMD ["node", "dist/server.js"]
```

## Alternatives Considered

### Backend Framework

| Category | Recommended | Alternative | Why Not |
|---|---|---|---|
| HTTP framework | Express 5 | Fastify | Fastify is 2-3x faster on microbenchmarks but irrelevant for a CRUD-heavy training API. Express has vastly larger ecosystem, more tutorials, and lower contribution barrier for open-source. |
| HTTP framework | Express 5 | NestJS | Too opinionated for an open-source project. Decorators, DI, modules create cognitive overhead for casual contributors. |
| HTTP framework | Express 5 | Hono | Designed for edge runtimes (Cloudflare Workers, Deno). Cadence runs on Node.js in Docker. Express 5's middleware ecosystem is more mature for this deployment model. |

### ORM

| Category | Recommended | Alternative | Why Not |
|---|---|---|---|
| ORM | Drizzle | Prisma | Prisma 7 dropped the Rust engine but still has ~1.6MB bundle, schema DSL, generation step, and slower cold starts. Drizzle's SQL transparency is a better fit for a project where contributors understand SQL. |
| ORM | Drizzle | Kysely | Kysely is a query builder only — no migration tooling, no schema management, no built-in sync protocol. Drizzle provides migrations + query builder + schema in one package. |
| ORM | Drizzle | TypeORM | Legacy decorator-based API. Unnecessary runtime reflection. Outdated in 2026. |

### JWT Library

| Category | Recommended | Alternative | Why Not |
|---|---|---|---|
| JWT | jose | jsonwebtoken | Callback-based API, sync crypto, ESM-incompatible, no JWE support, history of `alg:none` CVEs. jose is the modern standard. |

### Mobile State Management

| Category | Recommended | Alternative | Why Not |
|---|---|---|---|
| Client state | Zustand | Redux Toolkit | RTK is excellent but overkill for Cadence's state complexity (auth, preferences, workout UI state). Zustand's `create()` + MMKV persistence is 10 lines. RTK would be 50+. |
| Client state | Zustand | React Context | Context causes unnecessary re-renders on any state change. Zustand's atomic selectors prevent this. Context is fine for theme/auth provider, not for workout tracking state. |
| Server state | TanStack Query | RTK Query | RTK Query ties you to Redux. TanStack Query is framework-agnostic, has a larger ecosystem, better cache invalidation model, and works independently of your client-state choice. |

### Offline Database

| Category | Recommended | Alternative | Why Not |
|---|---|---|---|
| Local DB | WatermelonDB | expo-sqlite | expo-sqlite gives you raw SQLite — you'd need to build the entire sync engine (change tracking, conflict resolution, push/pull protocol). WatermelonDB's `synchronize()` provides this out of the box. |
| Local DB | WatermelonDB | Realm | MongoDB's licensing changes make Realm a risk for open-source projects. Realm Sync requires Atlas, which conflicts with self-hosted philosophy. |

### Charts

| Category | Recommended | Alternative | Why Not |
|---|---|---|---|
| Charting | Victory Native | react-native-chart-kit | Built on SVG, not Skia. Performance drops with multiple charts or large datasets. No gesture interaction (tooltips, crosshairs). Last meaningful update was years ago. |
| Charting | Victory Native | react-native-gifted-charts | Good looking but less mature than Victory Native. Smaller ecosystem, fewer chart types. Victory Native's D3 math layer is more robust for running-specific visualizations (pace zones, elevation, splits). |
| Charting | Victory Native | D3.js + react-native-svg | Maximum flexibility but enormous implementation effort. Victory Native wraps D3 math with RN components — best of both worlds. |

## Version Targets (as of July 2026)

| Dependency | Target Version | Status |
|---|---|---|
| Node.js | 22.23.1 LTS | Current LTS, EOL Apr 2027 |
| Express | 5.1.0+ | Stable, npm default |
| TypeScript | 5.7+ | Latest |
| PostgreSQL | 17.10 | Current, EOL Nov 2029 |
| Drizzle ORM | 0.45+ | Stable, production-ready |
| jose | 5.x | Active maintenance |
| React Native | 0.85+ | New Architecture only |
| Expo SDK | 55+ | Latest |
| WatermelonDB | 4.0+ | Sync protocol production-ready |
| Victory Native | 41.x | Current, active maintenance |
| Docker | 24.x+ | Current Engine |
| PostgreSQL image | postgres:17-alpine | Minimal, ~155MB |

## Stack Confidence Assessment

| Layer | Confidence | Rationale |
|---|---|---|
| Backend runtime | HIGH | Node.js 22 LTS is the standard choice for new projects in 2026. Verified via official docs. |
| HTTP framework | HIGH | Express 5 is stable, widely adopted, and the default npm release. Verified via expressjs.com. |
| ORM | HIGH | Drizzle is production-ready and the recommended choice for new SQL-first TypeScript projects in 2026. Verified via multiple comparison guides and npm stats. |
| Database | HIGH | PostgreSQL 17 is the current major version. Verified via postgresql.org. |
| Auth | HIGH | jose is the modern standard, recommended by Auth.js and Hono. Verified via npm and security audits. |
| Mobile framework | HIGH | React Native New Architecture is mandatory since 0.82. Expo is the recommended entry point. Verified via expo.dev/docs. |
| Offline-first | MEDIUM | WatermelonDB is the established choice but the sync protocol needs careful implementation. Sync conflict resolution is always project-specific. |
| Charts | HIGH | Victory Native is the actively maintained, GPU-accelerated charting library for RN. Verified via npm and GitHub activity. |
| Docker deployment | HIGH | Multi-stage builds with Alpine images are the standard pattern. Verified via production deployment guides and official Docker docs. |

## Key Decisions Summary

1. **Express 5 over Fastify** — Ecosystem size and contribution barrier matter more than raw throughput for an open-source project.
2. **Drizzle over Prisma** — SQL transparency, no build step, tiny bundle. Better fit for self-hosted deployment on constrained hardware.
3. **jose over jsonwebtoken** — Modern, secure-by-default, ESM-native, feature-complete. The correct choice for new projects in 2026.
4. **WatermelonDB for offline-first** — The only option with a built-in sync protocol. Writing a custom sync engine is where offline-first projects fail.
5. **Zustand + TanStack Query for mobile state** — Clear separation of client state (Zustand) and server state (TanStack Query). No Redux overhead.
6. **Victory Native for charts** — GPU-accelerated via Skia, D3-powered math, gesture support. Production-ready for running progress visualizations.
7. **Multi-stage Docker builds** — Production image ~150MB vs ~1GB+ for naive single-stage builds. Critical for constrained VPS deployments.
