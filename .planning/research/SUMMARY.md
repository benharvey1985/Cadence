# Project Research Summary

**Project:** Cadence — Self-hosted running training platform
**Domain:** Open-source fitness application (backend API + React Native mobile)
**Researched:** 2026-07-17
**Confidence:** HIGH

## Executive Summary

Cadence is an open-source, self-hosted running training platform that competes with Runna, TrainingPeaks, and Strava — but with a privacy-first architecture where all data stays on the user's own server. The product has two surfaces: a REST API (Node.js + Express 5 + PostgreSQL 17) and a cross-platform mobile app (React Native via Expo SDK 55+). The research confirms this is a well-understood CRUD-heavy domain with established patterns, but with two high-risk areas: the offline-first mobile sync layer and the training plan generation logic.

**The recommended approach** is to build in three major arcs: (1) backend foundation with auth, Docker deployment, and database schema, (2) training plans and workout logging as the core feature loop, and (3) the React Native mobile app with offline sync as the capstone differentiator. Key technology choices are opinionated: Express 5 over Fastify (ecosystem matters more than throughput for open-source), Drizzle ORM over Prisma (SQL transparency, zero-generation-step, tiny bundle for self-hosted VPS deployment), and WatermelonDB for offline sync (built-in sync protocol avoids the most common implementation risk for offline-first apps).

**The three key risks are:** (1) WatermelonDB sync conflict resolution — must be designed per-table from the start, not added as an afterthought; (2) Training plan generation coupled to database schema — must use a pure function pattern to enable iteration without migrations; (3) Express 4 pattern habits in an Express 5 codebase — contributing guidelines, ESLint rules, and code review must catch deprecated patterns. All three are preventable with disciplined architecture but will cause significant rework if ignored.

## Key Findings

### Recommended Stack

The stack is standard for a 2026 TypeScript backend + React Native project. The differentiating choices reflect the self-hosted, open-source constraints.

**Core backend:**
- **Node.js 22 LTS** — Active LTS through Apr 2027; native ESM, type stripping, V8 Maglev compiler
- **Express 5** — Express 5 (stable since Sep 2024) eliminates the need for async handler wrappers. Chosen over Fastify because ecosystem size matters more than throughput for an open-source CRUD app with a $5/month VPS deployment profile
- **TypeScript 5.7+** — Non-negotiable for new backend projects in 2026
- **PostgreSQL 17** — Latest major version (EOL Nov 2029), Docker image `postgres:17-alpine`
- **Drizzle ORM 0.45+** — SQL-first TypeScript ORM with no code generation step, ~12KB gzip vs Prisma's ~1.6MB. Critical choice for self-hosted: no native binary compilation, transparent SQL output
- **jose 5.x** — Modern JWT library (zero-dependency, ESM-native, forced algorithm declarations). Replaces jsonwebtoken (callback-based, CVE history)
- **Zod 3.x** — TypeScript-first request validation, pairs with Drizzle for end-to-end type safety

**Core mobile:**
- **React Native 0.85+ / Expo SDK 55+** — New Architecture mandatory (legacy bridge removed in RN 0.82). Expo SDK 55 is the first fully managed build pipeline for this version
- **WatermelonDB 4.0+** — Local SQLite-based relational database with built-in sync protocol. The key differentiator enabler. Chosen over expo-sqlite (would require building sync engine from scratch) and Realm (licensing risk)
- **Zustand 5.x + TanStack Query 5.x** — Client state (Zustand) and server state (TanStack Query) separation. No Redux overhead. TanStack Query provides offline-first caching patterns
- **Victory Native 41.x** — GPU-accelerated charts via Skia + D3. Rolling pace trends, monthly mileage, workout type distribution

**Deployment:**
- **Docker multi-stage build** — Production image ~200MB (node:22-alpine base). Three-stage pattern (deps → builder → runner). Non-root user
- **Nginx (optional)** — Reverse proxy for TLS termination, static file serving
- **Target:** $5-20/month VPS (1GB RAM, 1 CPU) — validated for 100+ active users

**Full details:** `.planning/research/STACK.md`

### Expected Features

**Must have (table stakes) — required for MVP viability:**
- Email/password auth with JWT refresh — everything depends on this (FEATURES.md notes OAuth should be deferred to post-MVP)
- Training plan templates (5K, 10K, Half Marathon, Marathon) — the product's reason for existence
- Plan customization (race date, training days/week, duration)
- Rule-based training schedule generation from plan parameters
- Workout logging (distance, duration, pace, effort, notes)
- Weekly view (7-day plan with workout status)
- Planned vs actual comparison
- Monthly mileage totals + pace trends over time
- Docker Compose deployment from day one
- Mark workouts done/skipped

**Should have (differentiators):**
- **Offline-first mobile** — The headline differentiator. Log workouts in airplane mode, sync when connected. WatermelonDB makes this feasible but it remains the highest-risk feature
- **Running clubs/groups** — Self-hosted teams can share plans and leaderboards. Multi-tenant within a single deployment
- **Activity feed** — Social motivation without privacy cost (opt-in, club-visible only)
- **Streak tracking** — Powerful behavioral motivator, simple to implement (date calculation from logs)
- **Cross-plan comparison** — See improvement across multiple training cycles
- **Personal records** — Query best pace for each distance from workout logs

**Defer (v2+):**
- Social features (clubs, messaging, leaderboards) — single runner gets full value without them
- Smartwatch/HRM integration — massive device fragmentation, defer to Phase 3+, accept FIT/GPX file import as stopgap
- AI coaching / ML plan optimization — requires GPUs, training data, not viable on $5 VPS
- Plugin/extension system — premature abstraction
- Multi-language support — until product-market fit is confirmed

**Full details:** `.planning/research/FEATURES.md`

### Architecture Approach

Three-tier architecture (API → Services → Database) on the backend, with a separate React Native mobile app consuming REST JSON endpoints. The mobile has a three-layer data architecture: TanStack Query for server state (online), Zustand for client state (UI preferences, auth tokens persisted via MMKV), and WatermelonDB for local relational data (workouts, plans synced from server when offline).

**Major backend components:**
1. **Routes + Controllers + Services** — Standard Express 5 layered pattern. Routes define URL mapping and middleware chain. Controllers parse requests and format responses. Services contain business logic and call Drizzle queries. Repository layer is explicitly avoided — for 50-100 endpoints, service-to-Drizzle direct is the right amount of abstraction
2. **Drizzle schema + Migrations** — `pgTable()` definitions in plain TypeScript, no schema DSL. Migrations are SQL files generated by `drizzle-kit`, versioned and checked into repo. All primary keys use UUIDs (via `gen_random_uuid()`) to support offline record creation
3. **Sync endpoints** — Two WatermelonDB-compatible endpoints: `PULL GET /api/sync/pull` and `PUSH POST /api/sync/push`. These are the highest-risk integration point

**Major mobile components:**
1. **WatermelonDB models + SyncService** — Local SQLite database with reactive lazy-loading. The SyncService implements WatermelonDB's built-in `synchronize()` protocol, which handles push/pull, change tracking, and last-write-wins conflict resolution
2. **TanStack Query hooks** — All API data fetching, caching, optimistic updates. Foundation of the offline experience (serves stale data when offline)
3. **Zustand stores + MMKV** — Client state (auth, preferences, active workout). MMKV provides 10-50x faster persistence than AsyncStorage

**Key pattern decisions:**
- Repository-free direct Drizzle — services call Drizzle directly, no repository abstraction layer
- UUID primary keys everywhere — required for offline record creation; WatermelonDB uses string IDs by default
- Pure function plan generation — `generatePlan(params): ScheduledWorkout[]` has zero database access, enabling iteration without schema migrations
- Express 5 async native — no async handler wrappers needed, Express 5 catches promise rejections automatically

**Full details:** `.planning/research/ARCHITECTURE.md`

### Critical Pitfalls

1. **Offline sync conflict resolution (HIGH risk)** — WatermelonDB's default last-write-wins fails for shared resources (club plans, comments). Must design per-table conflict resolution from start: single-writer tables (my workouts) use last-write-wins, multi-writer tables (club plans) need server-side merge strategy. Validate with dual-device offline testing before shipping
2. **Training plan generation coupled to DB schema (HIGH risk)** — Pure function pattern (`generatePlan(params): Workout[]` with zero database access) prevents bidirectional coupling. If plan generation requires a database connection to test, the architecture is wrong
3. **Express 4 pattern habits in Express 5 (MEDIUM risk)** — Express 5 has breaking changes (no async handler wrappers needed, `res.json(status, body)` removed, `req.query` is readonly, path matching changes). Must document in CONTRIBUTING.md, add ESLint rules, and use the Express 5 codemod on PRs touching routes
4. **JWT secret management in self-hosted deployments (MEDIUM risk)** — Self-hosted users deploy with default secrets. Solution: fail loudly at startup if JWT_SECRET is the default value, auto-generate a random secret on first run
5. **PostgreSQL connection pool exhaustion (MEDIUM risk)** — Sync protocol + TanStack Query prefetching can spike connections. Configure `max: 20` pool size, monitor via `pg_stat_activity`
6. **WatermelonDB schema version migrations (MEDIUM risk)** — Mobile-local database schema must stay in sync with server. Every schema change must increment version AND add a migration function. Expose a `schemaVersion` API endpoint for the mobile app to check on startup
7. **Docker image size (MEDIUM risk)** — Naive single-stage builds create 1.2GB+ images that fill $5 VPS disks. Three-stage Dockerfile + `node:22-alpine` should produce ~200MB final image

**Full details:** `.planning/research/PITFALLS.md`

## Implications for Roadmap

Based on dependency analysis from FEATURES.md (feature dependency graph), architecture layering from ARCHITECTURE.md, and risk ordering from PITFALLS.md, the suggested phase structure is:

### Phase 1: Backend Foundation + Auth
**Rationale:** Auth is the root dependency of every feature. Database schema must exist before any data is created. Docker Compose must work from day one (per PROJECT.md constraint). This phase establishes the development patterns (Express 5, Drizzle, layered architecture) that all subsequent phases follow.
**Delivers:** Working Docker Compose deployment, PostgreSQL schema (users table + migration pipeline), email/password registration and login, JWT token issuance and refresh, error handling middleware, health check endpoint, `package-lock.json` committed, CI with basic linting
**Addresses:** AUTH-01, AUTH-02, DOCKER-01 (all in PROJECT.md)
**Avoids:** Pitfall 2 (Express 4 patterns) — sets up ESLint rules and Express 5 patterns from the start; Pitfall 4 (default JWT secrets) — implements startup check; Pitfall 7 (Docker image size) — uses multi-stage build from day one; Pitfall 9 (npm ci) — commits lockfile, uses `npm ci` in Docker; Pitfall 10 (health checks) — adds health check + `depends_on`
**Research flag:** LOW — standard patterns, well-documented. Skip `/gsd-plan-phase --research-phase` unless Express 5 migration needs deeper study.

### Phase 2: Training Plan Engine
**Rationale:** Training plans are the product's core value proposition (PROJECT.md: "create training plans" is first listed). Must be built before workout logging because workouts reference a plan. The generation logic needs careful isolation from the database.
**Delivers:** Plan template definitions (5K, 10K, Half Marathon, Marathon) stored as parameters in the plan table, pure-function `generatePlan(params): ScheduledWorkout[]` with periodization logic (base → build → peak → taper), plan customization UI flow (set race date, days/week), schedule persistence to `plan_schedule` table, regeneration when params change
**Addresses:** PLAN-01, PLAN-02, PLAN-03
**Avoids:** Pitfall 3 (generation coupled to DB schema) — enforces pure function pattern, unit tests pass without database connection
**Research flag:** MEDIUM — the periodization algorithm (base/build/peak/taper phases, long run progression, pace zone calculations) should be researched and validated against real coaching literature (e.g., Jack Daniels, Pfitzinger). The architecture (pure function) is settled, but the running domain logic needs domain expertise. Recommend `/gsd-plan-phase --research-phase` to spike the generation algorithm.

### Phase 3: Workout Logging + Progress Dashboard
**Rationale:** Workout logging is the primary data entry point. Once users can log workouts against their plan, the progress features (tracking, comparisons, streaks) become meaningful. This phase closes the core feedback loop: plan → execute → log → see progress.
**Delivers:** Workout CRUD endpoints with Zod validation, weekly view showing planned workouts with log entry for each day, planned vs actual comparison view, monthly mileage totals (Victory Native bar chart on mobile), pace trends over time (Victory Native line chart with rolling average), streak tracking (consecutive running days), personal records (fastest 5K/10K/Half/Marathon), mark workouts done/skipped (optimistic update via TanStack Query)
**Addresses:** WRK-01, WRK-02, WRK-03, WEEK-01, WEEK-02, WEEK-03, DASH-01, DASH-02, DASH-03, DASH-04, DASH-05
**Avoids:** Pitfall 5 (connection pool exhaustion) — will need pool configuration for concurrent query patterns from dashboard aggregation
**Research flag:** LOW — standard CRUD patterns with aggregation queries. The pace trend visualization (rolling average, workout-type-aware filtering) may need a brief spike but follows established patterns.

### Phase 4: React Native Mobile Shell
**Rationale:** The mobile app exists alongside the backend from the beginning. However, building it before the API is stable creates rework. By Phase 4, the API has three stable resource groups (auth, plans, workouts) — enough to build a meaningful mobile experience. The mobile app initially works online-only; offline sync is Phase 5.
**Delivers:** Expo project setup with React Navigation (Stack + Bottom Tabs), auth flow (login screen, token storage in MMKV), weekly view screen (FlatList with day sections from API), workout logging screen (distance, duration, pace, effort form fields), dashboard screen with mileage/pace charts (Victory Native), user profile/settings screen, TanStack Query setup with API client
**Addresses:** MOB-01, MOB-02, MOB-03
**Avoids:** Pitfall 6 (schema version mismatch) — not yet a risk since no WatermelonDB; Pitfall 8 (timezone handling) — store user timezone in profile, UTC in database, convert on mobile
**Research flag:** MEDIUM — React Navigation v7 is the current version but has breaking changes from v6. Pin `@react-navigation/*@^7` explicitly. Victory Native integration with Expo SDK 55 may need configuration for Skia peer dependency. Recommend `/gsd-plan-phase --research-phase` for the navigation architecture and chart library integration.

### Phase 5: Offline Sync (WatermelonDB)
**Rationale:** This is the highest-risk feature and the primary differentiator. It must be built after the mobile app works online so there's a working baseline to add sync to. Doing sync first (before the mobile app works) makes debugging impossible — you can't tell if a bug is in the UI or the sync layer.
**Delivers:** WatermelonDB model definitions matching server schema, WatermelonDB `synchronize()` protocol endpoints on the server (`PULL GET /api/sync/pull`, `PUSH POST /api/sync/push`), SyncService on mobile (push/pull queue, connectivity monitoring via NetInfo), per-table conflict resolution strategy (single-writer = last-write-wins, multi-writer = server merge), `schemaVersion` endpoint to detect version mismatch, migration handling for local schema changes, offline validation with dual-device testing
**Addresses:** MOB-04
**Avoids:** Pitfall 1 (sync conflict resolution) — per-table strategy designed before implementation; Pitfall 6 (schema version migration) — schema version endpoint implemented; Pitfall 5 (connection pool) — pool size configured for sync load
**Research flag:** HIGH — This is the most complex integration point. WatermelonDB's sync protocol must be implemented exactly as specified. Conflict resolution strategies are project-specific and need research. Recommend mandatory `/gsd-plan-phase --research-phase` with the explicit goal of producing an AI-SPEC.md for the sync endpoints and conflict resolution design. A spike implementing push/pull for a single model (workouts) should precede full implementation.

### Phase 6: Social Features (Clubs + Community)
**Rationale:** Social features depend on user accounts (Phase 1) and workout logging (Phase 3) but are not required for a single runner to get value from the app. This phase enables the "running club self-hosts for their team" use case from PROJECT.md.
**Delivers:** Running group/club creation with admin invites, friend system (send/accept requests), activity feed (aggregated from club members' workouts, privacy-controlled), simple leaderboards (local club and monthly scope), workout comments, direct messaging (HTTP polling every 30s — no WebSocket server), multi-tenant data isolation (club-scoped visibility)
**Addresses:** COMM-01, COMM-02, COMM-03, COMM-04, COMM-05, COMM-06
**Avoids:** Pitfall 1 extension (multi-writer conflict resolution) — club plans edited by multiple people need the merge strategy from Phase 5 extended
**Research flag:** MEDIUM — Social features have well-documented patterns. The multi-writer sync conflict resolution for shared club resources needs integration with Phase 5's strategy. HTTP polling for messaging is a deliberate simplicity choice (from PITFALLS.md) — resist the urge to add WebSocket infrastructure.

### Phase 7: Deployment Polish + Admin Panel
**Rationale:** Admin features (user management, server health, backups) are essential for self-hosted operations but don't affect the core runner experience. They're the final polish layer.
**Delivers:** Admin panel UI (web-based via route + basic views), user management (list, disable, delete), server health dashboard (DB connection, memory usage, user count, pool utilization), log viewer (recent errors from pino JSON logs), database backup trigger (pg_dump via cron), deployment documentation and contributing guide
**Addresses:** ADMIN-01, ADMIN-02, ADMIN-03, ADMIN-04
**Avoids:** Pitfall 4 (default secrets) — admin panel can surface warnings for deployment misconfigurations
**Research flag:** LOW — Standard admin patterns. The backup command can follow pg_dump conventions.

### Phase Ordering Rationale

- **Auth first, always.** Every feature requires an authenticated user. There is no valid ordering that puts auth later.
- **Backend before mobile.** Building the mobile app before the API is stable creates rework. The API needs three resource groups (auth, plans, workouts) before the mobile app can do anything useful.
- **Online before offline.** The mobile app must work online before adding sync. Debugging sync bugs without a working baseline is extremely difficult. Phase 5 is deliberately separated from Phase 4.
- **Plans before logging.** Workout logs reference plans. The plan must exist before it can be logged against. The weekly view (the primary mobile interface) derives from the plan schedule.
- **Social features last.** Social features increase complexity (multi-writer sync, privacy, moderation) without adding value for a single runner. They are phase 6 for a reason.
- **Admin last.** Self-hosters can survive without an admin UI. They can use `psql` and `docker logs`. The admin panel is a convenience layer.

### Research Flags

| Phase | Research Need | Action |
|-------|--------------|--------|
| Phase 1 | LOW — Express 5 + Drizzle patterns are well-documented | Skip research-phase |
| Phase 2 | MEDIUM — Periodization algorithm needs domain validation | `/gsd-plan-phase --research-phase` recommended |
| Phase 3 | LOW — Standard CRUD + aggregation patterns | Skip research-phase |
| Phase 4 | MEDIUM — Victory Native + Expo SDK 55 integration details | `/gsd-plan-phase --research-phase` recommended |
| Phase 5 | HIGH — WatermelonDB sync protocol + conflict resolution design | **Mandatory** `/gsd-plan-phase --research-phase` with spike |
| Phase 6 | MEDIUM — Multi-writer sync for shared resources | Integrate with Phase 5 research |
| Phase 7 | LOW — Standard admin patterns | Skip research-phase |

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Verified via official documentation (Node.js, Express 5, PostgreSQL, Drizzle, jose, Expo, Victory Native). All version targets confirmed. |
| Features | HIGH | Product requirements from PROJECT.md are clear. Competitor analysis (Runna, TrainingPeaks, Strava) provides external validation. Offline-first is the one unconformed differentiator — no direct open-source competitor exists yet. |
| Architecture | HIGH | Standard Express 5 layered pattern + React Native three-layer data architecture. WatermelonDB sync protocol is documented with implementation guide. Drizzle schema-first design is straightforward. |
| Pitfalls | HIGH | Sync conflict resolution and plan coupling are well-understood risks in their respective domains. Express 5 migration pitfalls are documented in the official migration guide. Docker image size and connection pool issues have standard solutions. |

**Overall confidence:** HIGH

### Gaps to Address

1. **Training plan periodization algorithm** — The research confirms the *architecture* (pure function, parameter-based generation) but does not validate the *running domain logic* (how base/build/peak/taper phases should be structured, pace zone calculations, long run progression rates). This domain knowledge must be researched during Phase 2 planning. Recommended sources: Jack Daniels' "Running Formula," Pfitzinger's "Advanced Marathoning," or a domain expert consultation.

2. **WatermelonDB sync conflict resolution specifics** — The research identifies that per-table conflict resolution is needed and that last-write-wins is insufficient for shared resources. However, the specific server-side merge strategy for multi-writer tables (club plans, comments) needs design work during Phase 5 planning. The WatermelonDB doc says "the server is responsible for conflict resolution" but leaves the implementation to the developer. This needs a design spike.

3. **Victory Native + Expo SDK 55 compatibility** — Victory Native v41 requires `@shopify/react-native-skia` and `react-native-reanimated` as peer dependencies. Expo SDK 55 supports custom dev clients, but the exact configuration for Skia inside Expo's managed workflow needs verification. If Skia requires a bare workflow (`expo prebuild` or EAS Build), this impacts the development setup. Needs research during Phase 4 planning.

4. **No direct open-source competitor benchmarking** — The research references Runna, TrainingPeaks, and Strava as competitors, and OpenAthlete as a reference implementation. OpenAthlete is the closest analogue but does not have offline mobile support. The offline-first approach for self-hosted running training has no direct validated precedent — this is a genuine innovation risk that can only be validated by shipping.

## Sources

### Primary (HIGH confidence)
- Express 5 documentation — https://expressjs.com/en/guide/migrating-5.html (migration rules, breaking changes)
- Drizzle ORM docs — https://orm.drizzle.team/docs/overview (schema definition, query builder patterns)
- WatermelonDB sync protocol — https://watermelondb.dev/docs/Sync/Implementation (sync endpoint spec, conflict resolution)
- WatermelonDB migration guide — https://watermelondb.dev/docs/Advanced/Migrations (schema versioning)
- React Navigation v7 docs — https://reactnavigation.org/docs/getting-started (navigation patterns)
- Docker multi-stage build best practices — https://docs.docker.com/build/building/multi-stage/ (image size optimization)
- PostgreSQL 17 release notes — postgresql.org (version features, EOL timeline)
- Node.js 22 release schedule — nodejs.org (LTS timeline, feature set)
- Expo SDK docs — https://expo.dev/docs (managed workflow, EAS Build)

### Secondary (MEDIUM confidence)
- OpenAthlete reference architecture — https://github.com/openathleteorg/openathlete (open-source training platform comparison)
- Runna app — competitor feature set (training plans, customization, mobile experience)
- TrainingPeaks — planned vs actual display patterns, periodization templates
- Strava — social feature patterns, activity feed, privacy controls
- JSON Web Token algorithm confusion — Auth0 blog (CVE analysis, mitigation for JWT libraries)

### Tertiary (LOW confidence)
- Self-hosted offline-first running app community — no direct validated precedent exists for this specific combination of self-hosted + offline-first + running training. The architecture relies on first principles: WatermelonDB sync for offline, Drizzle for SQL transparency, Express 5 for contribution accessibility.

---

*Research completed: 2026-07-17*
*Ready for roadmap: yes*
