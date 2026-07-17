# Architecture Patterns

**Domain:** Self-hosted running training platform
**Researched:** 2026-07-17

## Recommended Architecture

### High-Level System Diagram

```
┌─────────────────────────────────────────────────────────┐
│                    Docker Host (VPS)                     │
│                                                         │
│  ┌──────────────────────┐     ┌──────────────────────┐  │
│  │   Nginx (optional)   │     │   PostgreSQL 17       │  │
│  │   TLS termination    │────▶│   Port: 5432          │  │
│  │   /api/* → backend   │     │   Volume: pgdata      │  │
│  └──────────┬───────────┘     └──────────────────────┘  │
│             │                                            │
│  ┌──────────▼───────────┐                               │
│  │   Express 5 API      │                               │
│  │   Port: 3000         │                               │
│  │   Routes → Controllers → Services → Drizzle/Postgres │
│  └──────────────────────┘                               │
│                                                         │
│  Networks: app-net (bridge)                              │
│  Volumes: postgres_data (persistent)                     │
└─────────────────────────────────────────────────────────┘
            │ REST API (JSON)
            │ JWT Auth
            ▼
┌─────────────────────────────────────────────────────────┐
│              React Native Mobile App                     │
│              (iOS + Android via Expo)                    │
│                                                         │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────┐ │
│  │ TanStack    │  │ Zustand      │  │ WatermelonDB   │ │
│  │ Query       │  │ (Client      │  │ (Local DB,     │ │
│  │ (Server     │  │  State)      │  │  Offline Sync) │ │
│  │  State)     │  │              │  │                │ │
│  └──────┬──────┘  └──────┬───────┘  └───────┬────────┘ │
│         │                │                  │          │
│         └────────────────┴──────────────────┘          │
│                        │                                │
│              ┌─────────▼──────────┐                     │
│              │  React Navigation  │                     │
│              │  (Stack + Tabs)    │                     │
│              └────────────────────┘                     │
└─────────────────────────────────────────────────────────┘
```

### Component Boundaries — Backend

| Component | Responsibility | Communicates With |
|---|---|---|
| **Routes** | URL mapping, HTTP method routing, middleware chain | Controllers |
| **Controllers** | Request parsing, response formatting, HTTP status codes | Services |
| **Services** | Business logic, validation, authorization checks | Drizzle queries, external (none for v1) |
| **Drizzle schema** | TypeScript table definitions, relations, indexes | PostgreSQL via Drizzle ORM |
| **Middleware** | Auth (JWT verify), rate limiting, logging, error handling | Request/response pipeline |
| **Migration scripts** | `drizzle-kit` generated SQL — versioned, checked into repo | Database schema |

### Component Boundaries — Mobile

| Component | Responsibility | Communicates With |
|---|---|---|
| **Screens** | UI composition, navigation events | ViewModels/React Hooks |
| **Zustand stores** | Client state (auth tokens, UI preferences, active workout state) | MMKV (persistence) |
| **TanStack Query hooks** | API data fetching, caching, pagination, optimistic updates | REST API |
| **WatermelonDB models** | Local data (workouts, plans, weekly schedule) | Local SQLite |
| **SyncService** | Push/pull protocol, conflict resolution, queue management | WatermelonDB + REST API |
| **NetInfo listener** | Connectivity detection, sync trigger | SyncService |

### Data Flow — Normal Operation

```
1. User opens app → TanStack Query fetches plan data → displayed immediately
2. If offline → WatermelonDB serves cached data → no loading state
3. User logs workout → TanStack Query mutation → POST /api/workouts
   → On success → TanStack Query invalidates relevant caches (mileage, streaks, PRs)
   → UI updates reactively
4. Workout logged while offline → WatermelonDB write → queued in sync table
   → NetInfo detects connectivity → SyncService.push() → POST /api/sync
   → Server processes → returns confirmation → WatermelonDB marks as synced
```

### Data Flow — Offline Sync Protocol (WatermelonDB)

WatermelonDB's built-in sync protocol requires two server endpoints:

```
PULL: GET /api/sync/pull?last_pulled_at=<timestamp>&limit=<n>
  → Returns { changes: { workouts: { created: [...], updated: [...], deleted: [...] } },
              timestamp: <server_current_timestamp> }

PUSH: POST /api/sync/push
  → Body: { changes: { workouts: { created: [...], updated: [...], deleted: [...] } },
             last_pulled_at: <timestamp> }
  → Returns { changes: { users: { updated: [{ id, sync_status, ... }] } } }
```

The server must implement WatermelonDB's expected protocol shape exactly. This is the highest-risk integration point and should be validated with a spike before full implementation.

## Patterns to Follow

### Pattern 1: Layered Architecture (Backend)

```
src/
├── routes/           # Route definitions, middleware binding
│   ├── auth.routes.ts
│   ├── workouts.routes.ts
│   └── plans.routes.ts
├── controllers/      # Request/response handling
│   ├── auth.controller.ts
│   ├── workouts.controller.ts
│   └── plans.controller.ts
├── services/         # Business logic
│   ├── auth.service.ts
│   ├── plan-generator.service.ts  # Rule-based plan generation
│   └── workout.service.ts
├── db/
│   ├── schema/       # Drizzle table definitions
│   │   ├── users.ts
│   │   ├── workouts.ts
│   │   └── plans.ts
│   └── migrations/   # drizzle-kit generated SQL files
├── middleware/       # Auth, error handling, validation
│   ├── auth.middleware.ts  # jose JWT verification
│   ├── validate.middleware.ts  # Zod schema validation
│   └── error.middleware.ts  # Centralized error handler
├── lib/              # Utilities
│   └── jwt.ts        # jose wrapper (sign, verify helpers)
├── types/            # Shared TypeScript types
│   └── express.d.ts  # Request augmentation (req.user)
└── server.ts         # Entry point
```

**Why:** This is the standard Express 5 + TypeScript pattern. Controllers don't contain business logic, services don't touch HTTP, routes don't contain logic. Each layer is independently testable. This structure is familiar to anyone who has worked with Express.

### Pattern 2: Drizzle Schema-First Design

```typescript
// db/schema/workouts.ts
import { pgTable, serial, integer, numeric, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';

export const workouts = pgTable('workouts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id),
  planId: integer('plan_id').references(() => plans.id),
  plannedDate: timestamp('planned_date').notNull(),
  actualDate: timestamp('actual_date'),
  distanceKm: numeric('distance_km', { precision: 6, scale: 2 }),
  durationMinutes: integer('duration_minutes'),
  paceMinPerKm: integer('pace_min_per_km'),  // seconds per km
  perceivedEffort: integer('perceived_effort'),  // 1-10 RPE scale
  workoutType: text('workout_type').$type<'easy' | 'tempo' | 'intervals' | 'long_run' | 'rest'>(),
  notes: text('notes'),
  status: text('status').$type<'planned' | 'completed' | 'skipped'>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  syncId: text('sync_id'),  // WatermelonDB sync identifier
});
```

**Why:** Drizzle's `pgTable` is plain TypeScript — no schema DSL, no code generation. Types are inferred automatically. The `syncId` field is essential for WatermelonDB's sync protocol (it maps records between local DB and server).

### Pattern 3: Repository-Free Direct Drizzle

For a project this size, skip the repository abstraction layer. Drizzle's query builder is already an abstraction over raw SQL. Adding a repository layer between services and Drizzle adds indirection without benefit.

```typescript
// DO THIS (direct Drizzle in service):
import { db } from '../db';
import { workouts } from '../db/schema';
import { eq, and, gte } from 'drizzle-orm';

export async function getWorkoutsByUser(userId: number, since: Date) {
  return db.select()
    .from(workouts)
    .where(and(eq(workouts.userId, userId), gte(workouts.actualDate, since)))
    .orderBy(workouts.actualDate);
}

// NOT THIS (unnecessary repository layer):
// const workoutRepo = new WorkoutRepository(db);
// return workoutRepo.findByUserIdSince(userId, since);
```

**Why:** For 50-100 endpoints, the controller → service → Drizzle pattern is already three layers. A repository would add a fourth without value. The service IS the abstraction over data access. If a query becomes complex, extract a helper function — not a class.

## Anti-Patterns to Avoid

### Anti-Pattern 1: Async Handler Wrappers

**What:** Wrapping every async route handler in a try-catch or a custom `asyncHandler()` wrapper.

**Why bad:** Express 5 natively catches promise rejections. This was the biggest pain point in Express 4, and the primary reason to upgrade to Express 5. Wrappers are dead code in Express 5.

```typescript
// BAD (Express 4 pattern, unnecessary in Express 5):
const asyncHandler = (fn) => (req, res, next) => fn(req, res, next).catch(next);
router.get('/workouts', asyncHandler(async (req, res) => { ... }));

// GOOD (Express 5 handles this natively):
router.get('/workouts', async (req, res) => {
  const data = await workoutService.findAll();
  res.json(data);
});
```

**Instead:** Let Express 5's error middleware catch rejections. Register a single `error.middleware.ts` at the end of the middleware chain.

### Anti-Pattern 2: Over-Abstracting the Sync Layer Early

**What:** Building a generic sync framework before understanding the specific sync needs of training data.

**Why bad:** Premature abstraction. Workout logs, plans, and user profiles have different sync requirements. Workout logs are append-mostly (low conflict risk). Plans are edited (higher conflict risk). User profiles are single-writer (no conflict risk).

**Instead:** Implement WatermelonDB's `synchronize()` protocol per-model with model-specific conflict resolution. Start with workouts only (the highest-value offline data), then add plans, then profiles. Don't build a generic sync framework.

### Anti-Pattern 3: Server-Generated IDs for Offline Records

**What:** Using auto-incrementing serial IDs on the server, requiring the mobile app to wait for the server response to get an ID.

**Why bad:** Offline creation requires a client-generated ID. The record must be addressable before it reaches the server. Auto-increment IDs create a coupling between offline creation and network availability.

**Instead:** Use UUIDs (`gen_random_uuid()` in PostgreSQL or `crypto.randomUUID()` in Node.js) as primary keys for all records that can be created offline. WatermelonDB uses string IDs by default — match this pattern.

```typescript
import { sql } from 'drizzle-orm';

export const workouts = pgTable('workouts', {
  id: uuid('id').defaultRandom().primaryKey(),  // gen_random_uuid()
  // ...
});
```

## Scalability Considerations

| Concern | At 10 users (club) | At 100 users (large club) | At 1000 users (small town) |
|---|---|---|---|
| **Database** | SQLite-level load. PostgreSQL handles this in sleep mode. | Connection pool of 10-20 handles this trivially. Drizzle query perf is irrelevant at this scale. | May need `pgBouncer` for connection pooling if running many connections. 17.10 handles 1000 concurrent users easily. |
| **API server** | Single Node.js process. 128MB RAM. Never breaks a sweat. | Single Node.js process. 256MB RAM. All endpoints sub-50ms. | May benefit from clustering (Node.js `cluster` module) or behind Nginx with 2 workers. Still fits 512MB. |
| **Storage** | ~10MB/yr (workout logs, no media). | ~100MB/yr. Postgres data directory <1GB. | ~1GB/yr. Still tiny for PostgreSQL. |
| **Mobile sync** | WatermelonDB sync runs instantly. | Sync may take a few seconds if 7 days offline. | Consider paginating sync (`limit` param in pull endpoint). 1000 users syncing simultaneously needs staggered schedules. |
| **Backups** | `pg_dump` via cron, uploaded to S3-compatible storage. | Same pattern. Backup window <1 minute. | Same pattern. Backup window <5 minutes. |
| **Memory** | 512MB total (API + Postgres) | 1GB total | 2GB total |

**Verdict:** PostgreSQL 17 + a single Node.js process on a 1GB RAM VPS handles 100 active users easily. The architecture does not need to be designed for horizontal scaling — self-hosted deployments rarely exceed club scale. Optimize for simplicity, reliability, and easy deployment, not for scale.

## Sources

- Express 5 documentation: https://expressjs.com/en/guide/migrating-5.html
- Drizzle ORM docs: https://orm.drizzle.team/docs/overview
- WatermelonDB sync protocol: https://watermelondb.dev/docs/Sync/Implementation
- React Navigation v7 docs: https://reactnavigation.org/docs/getting-started
- Docker Compose production best practices (2026 research)
- OpenAthlete architecture: https://github.com/openathleteorg/openathlete
