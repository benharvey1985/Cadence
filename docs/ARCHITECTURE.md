<!-- generated-by: gsd-doc-writer -->
# Architecture

## System Overview

Cadence is a self-hosted running training platform that helps runners design training plans, log workouts, track progress, and engage socially through clubs, friendships, and activity feeds. The system follows a three-tier architecture: a JSON REST API backend built with Express 5 and PostgreSQL (via Drizzle ORM), a single-page application (SPA) frontend built with Vite + React + react-router-dom, and a React Native mobile application built with Expo Router and WatermelonDB for offline-first operation. All three tiers share a single backend API, with the web SPA served as static files by the Express server in production (or run via its own Vite dev server during development), and the mobile app communicating over HTTPS.

## Monorepo Structure

The project is organized as an npm workspaces monorepo with three packages under `packages/`:

```
cadence/
├── packages/
│   ├── backend/          REST API server (Express 5, Drizzle ORM, PostgreSQL)
│   ├── web/              React SPA (Vite, react-router-dom 7, Recharts)
│   └── mobile/           React Native app (Expo Router, WatermelonDB)
├── Dockerfile            Multi-stage production build (backend only)
├── Dockerfile.web        Development container for the web Vite dev server
├── docker-compose.yml    Production stack (PostgreSQL + backend + web dev)
├── .env.example          Environment variable documentation
└── tsconfig.json         Root TypeScript configuration
```

- **`@cadence/backend`** — The API server. Express 5 application with routes, controllers, services, Drizzle ORM schema, middleware (auth, validation, error handling), and a connection pool to PostgreSQL.
- **`@cadence/web`** — A browser-based SPA. Vite dev server proxies `/api` requests to the backend. Uses `VITE_API_PROXY_TARGET` environment variable to configure the proxy target (defaults to `http://localhost:3000`). In production, the backend serves the compiled `web/dist/` directory as a static SPA.
- **`@cadence/mobile`** — A React Native (Expo) application with Expo Router for file-based navigation. Runs offline-first using WatermelonDB (SQLite on-device) with a custom sync protocol to the backend.

Root scripts delegate to the backend workspace (`npm run dev` starts the backend, `npm run test` runs backend tests, `npm run db:generate` / `npm run db:migrate` run Drizzle Kit commands).

## Backend Architecture

### Layer Overview

The backend follows a strict layered architecture. Each layer has a single responsibility and communicates only with the layer below it.

```
┌─────────────────────────────────────────────────────────┐
│  Express Application (app.ts)                           │
│  ● Helmet (security headers)                            │
│  ● CORS                                                 │
│  ● Pino HTTP logging                                    │
│  ● JSON body parsing                                    │
│  ● Static file serving (SPA in production)              │
└─────────────────────┬───────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────┐
│  Routes (routes/)                                       │
│  ● Mounts all route groups under /api                   │
│  ● Each route file wires Method + Path → Middleware →    │
│    Controller method                                    │
└─────────────────────┬───────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────┐
│  Controllers (controllers/)                             │
│  ● Thin layer — parse request, call service, send       │
│    response                                             │
│  ● No business logic                                    │
│  ● Response envelope: { data, error }                   │
└─────────────────────┬───────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────┐
│  Services (services/)                                   │
│  ● All business logic and database queries               │
│  ● AuthService, PlanService, WorkoutLogService,         │
│    FeedService, SyncService, DashboardService,          │
│    ClubService, FriendService, MessageService,          │
│    CommentService, TemplateService, UserService,        │
│    AdminService                                         │
└─────────────────────┬───────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────┐
│  Database Layer (db/)                                    │
│  ● Drizzle ORM with node-postgres pool                   │
│  ● Schema definitions in db/schema/*.ts                  │
│  ● Relations defined in db/schema/relations.ts           │
│  ● Connection pool: max 20 connections, 30s idle timeout│
└─────────────────────────────────────────────────────────┘
```

### Middleware Stack

Middleware is applied globally in `app.ts` and per-route in the route files:

- **Global**: `helmet()` → `cors()` → `pino-http` → `express.json()`
- **Per-route**: `authenticate` (JWT Bearer token verification) → `validate(schema)` (Zod body validation) → controller method
- **Admin routes**: `authenticate` → `adminAuth` (checks `req.user.isAdmin`) → controller method
- **Error handler** (last): catches `AppError` instances and returns structured `{ data: null, error: { code, message, details } }` responses. Unknown errors return generic 500.

### Configuration

Environment variables are loaded with `dotenv` and validated at startup against a Zod schema (`config/env.ts`). Invalid or missing required variables cause the process to exit immediately with clear error messages.

## Authentication Flow

Cadence uses JWT-based authentication with refresh token rotation.

### Token Types

| Token | Payload | Lifetime | Storage (Mobile) | Storage (Web) |
|-------|---------|----------|-------------------|---------------|
| Access Token | `sub`, `email`, `isAdmin` | 15 minutes (default) | `expo-secure-store` | `localStorage` |
| Refresh Token | `sub`, `jti` (token ID) | 7 days (default) | `expo-secure-store` | Not persisted (client-triggered) |

### Auth Flow Diagram

```
┌────────┐  POST /api/auth/register   ┌──────────┐  INSERT  ┌────────────┐
│ Client │  or POST /api/auth/login   │ Auth     │─────────►│  users     │
│        │────────────────────────────►│ Service  │          │  (bcrypt   │
│        │                            │          │          │   hash)    │
│        │◄───────────────────────────│          │          └────────────┘
│        │  { accessToken,            │          │  INSERT
│        │    refreshToken, user }    │          │─────────►┌────────────────┐
└────────┘                            └──────────┘          │ refresh_tokens │
                                                             │ jti, userId,   │
                                                             │ expires_at,    │
                                                             │ revoked=false  │
                                                             └────────────────┘
```

### Refresh Token Rotation

When a client calls `POST /api/auth/refresh`:

1. The refresh token JWT is verified (HS256, jose library).
2. The `jti` claim is used to look up the stored refresh token record.
3. If the stored token is marked `revoked: true`, **token reuse is detected** — all refresh tokens for that user are revoked (family rotation), and the request is rejected with a 401.
4. The used token is revoked (`revoked: true`).
5. A new access token and a new refresh token (with a fresh `jti`) are generated and returned.

### Token Refresh on Mobile

The mobile API client (`src/api/client.ts`) implements automatic token refresh on 401 responses:

1. If a 401 is received, the client checks if a refresh is already in progress (deduplication via a shared promise).
2. If not, it reads the refresh token from `SecureStore`, calls `/auth/refresh`, and stores the new token pair.
3. The original request is retried with the new access token.
4. If refresh fails, an `UNAUTHORIZED` error is thrown, and the `AuthGuard` component in the root layout redirects the user to the login screen.

## Database Schema

### Entity Relationship Overview

```
users (id, email, password_hash, name, is_admin, is_active, created_at, updated_at)
  │
  ├── refresh_tokens (id, user_id FK→users, token_hash, expires_at, revoked, created_at)
  │
  ├── plans (id, user_id FK→users, template_id FK→plan_templates, name, race_date,
  │   days_per_week, duration_weeks, experience_level, preferred_long_run_day,
  │   target_race_pace, status, created_at, updated_at)
  │     │
  │     └── plan_weeks (id, plan_id FK→plans, week_number, phase, total_mileage,
  │         is_recovery_week, is_adjusted, adjustment_metadata, created_at, updated_at)
  │           │
  │           └── plan_workouts (id, plan_week_id FK→plan_weeks, day_index,
  │               workout_type, description, distance_km, duration_minutes,
  │               pace_target, is_completed, created_at, updated_at)
  │
  ├── workout_logs (id, user_id FK→users, plan_workout_id FK→plan_workouts [nullable],
  │   date, distance_km, duration_minutes, perceived_effort, notes, heart_rate_avg,
  │   heart_rate_max, elevation_gain, temperature, weather_conditions, route_name, shoes,
  │   created_at, updated_at)
  │     │
  │     ├── activity_entries (id, user_id FK→users, workout_log_id FK→workout_logs,
  │     │   privacy, created_at)
  │     │
  │     └── workout_comments (id, workout_log_id FK→workout_logs, user_id FK→users,
  │         body, created_at, updated_at)
  │
  ├── clubs (id, name, description, created_by FK→users, is_public, member_count,
  │   created_at, updated_at)
  │     │
  │     └── club_members (id, club_id FK→clubs, user_id FK→users, role, joined_at)
  │
  ├── friendships (id, requester_id FK→users, addressee_id FK→users, status,
  │   created_at)
  │
  └── messages (id, sender_id FK→users, receiver_id FK→users, body, read_at, created_at)
```

### Key Relationships

- **Plan hierarchy**: A `plan_template` defines a race-distance-specific configuration (JSON-based phase definitions, intensity zones). When a user creates a `plan` from a template, weeks and workouts are auto-generated by `PlanService.generateSchedule()`.
- **Workout logging**: `workout_logs` can optionally link to a `plan_workout`. Free-form logs (no plan association) set `plan_workout_id = null`.
- **Activity feed**: `activity_entries` are created when a workout log is saved with a privacy level (`public`, `club-only`, `private`). The feed query respects friendship and club membership visibility rules.
- **Messaging**: Direct one-to-one messages only. No group chat. Messages are soft-flagged via `read_at` (null = unread).

### Indexes

- `activity_entries`: composite index on `(user_id, created_at)` for feed queries.
- `messages`: composite index on `(sender_id, receiver_id)` for thread listing.
- `plan_weeks`: unique constraint on `(plan_id, week_number)`.
- `plan_workouts`: unique constraint on `(plan_week_id, day_index)`.
- `club_members`: unique constraint on `(club_id, user_id)`.
- `friendships`: unique constraint on `(requester_id, addressee_id)`.

## Web SPA Architecture

### Framework Stack

- **Build tool**: Vite 8 with `@vitejs/plugin-react`
- **UI framework**: React 19
- **Routing**: react-router-dom 7
- **Charts**: Recharts
- **CSS**: Global stylesheet (`index.css`)

### Authentication

The web app implements auth-protected routing using React context:

- `AuthProvider` (in `src/contexts/AuthContext.tsx`) wraps the entire app, managing auth state (token, user, login/logout functions)
- `<ProtectedRoute />` component wraps all authenticated routes — it checks auth state and redirects to `/login` if unauthenticated
- `Login` page (`src/pages/Login.tsx`) provides email + password login and registration
- Access token is stored in `localStorage`

### Route Structure

```
/login               → Login page (unauthenticated)
/                    → Redirect to /dashboard
/dashboard           → Dashboard (metrics, charts, recent activity)
/week                → WeeklyView (plan schedule overlay)
/log                 → LogWorkout (free-form)
/log/:planWorkoutId  → LogWorkout (plan-associated)
/clubs               → Clubs (list)
/clubs/:id           → ClubDetail
/friends             → Friends
/feed                → Activity Feed
/messages            → Messages (list)
/messages/:userId    → MessageThread
/admin               → Redirect to /admin/users
/admin/users         → Admin Users
/admin/health        → Admin Health
/admin/backups       → Admin Backups
/admin/logs          → Admin Logs
```

### API Client

The web client at `src/api/client.ts` is a thin fetch wrapper. It reads the access token from `localStorage`, sets the `Authorization: Bearer` header, and throws structured errors on non-OK responses. Unlike the mobile client, it does not implement automatic token refresh.

### Component Architecture

Pages are composed from shared components in `src/components/`:
- `Layout.tsx` — Shell with navigation sidebar
- `ProtectedRoute.tsx` — Auth gate, redirects to `/login` if unauthenticated
- `CalendarGrid.tsx`, `DayCell.tsx`, `WeekPicker.tsx` — Weekly view components
- `DashboardMetrics.tsx`, `MileageChart.tsx`, `PaceTrendChart.tsx`, `RecentActivity.tsx` — Dashboard widgets
- `WorkoutForm.tsx` — Shared workout entry form

Admin pages under `src/pages/admin/` use an `AdminLayout` wrapper component.

### Vite Dev Server Configuration

The Vite dev server runs on port 5173 with `host: true`. It proxies `/api` requests using the `VITE_API_PROXY_TARGET` environment variable (defaults to `http://localhost:3000`), enabling the web app to work without CORS configuration during development.

## Mobile Architecture

### Framework Stack

- **Framework**: React Native 0.76 (Expo SDK 55)
- **Navigation**: Expo Router 4 (file-based routing, stack + tabs)
- **State management**: Zustand (auth state)
- **Server state**: TanStack React Query (API data)
- **Offline database**: WatermelonDB 0.27 (SQLite adapter, with JSI)
- **Charts**: Victory Native (based on Skia)
- **Secure storage**: expo-secure-store
- **Connectivity**: @react-native-community/netinfo

### Route Structure (Expo Router file-based)

```
app/
├── _layout.tsx              Root layout: QueryClientProvider → OfflineProvider → AuthGuard → Stack
├── index.tsx                Redirect to /(tabs)/weekly
├── login.tsx                Login/register screen
├── (tabs)/
│   ├── _layout.tsx          Tab navigator (6 tabs)
│   ├── dashboard.tsx        Dashboard tab
│   ├── weekly.tsx           Weekly view tab
│   ├── feed.tsx             Activity feed tab
│   ├── social.tsx           Clubs + Friends tab
│   ├── messages.tsx         Message inbox tab
│   └── log.tsx              Log workout tab
├── club-detail.tsx          Club detail (stack push)
└── message-thread.tsx       Message thread (stack push)
```

### Root Layout Responsibilities

The root `_layout.tsx` orchestrates the entire app startup:

1. **QueryClientProvider** — Wraps the app with TanStack React Query (retry: 2, staleTime: 30s).
2. **OfflineProvider** — Subscribes to NetInfo connectivity changes. Tracks `isOnline` state. Auto-syncs when transitioning from offline to online.
3. **AuthGuard** — Calls `restoreSession()` on mount. Checks `SecureStore` for an existing access token. Redirects between login and main tabs based on authentication state. Shows a loading spinner while restoring.
4. **Stack navigator** — Two screens: `login` (no header) and `(tabs)` (tab navigator, no header).

### Offline-First Architecture

```
┌──────────────────────────┐        Online        ┌───────────────────────┐
│  React UI Components     │◄────────────────────►│  TanStack React       │
│  (Read from local DB)    │                       │  Query (API cache)   │
└────────┬─────────────────┘                       └──────────┬────────────┘
         │ Read/Writes                                      │
         ▼                                                   ▼
┌──────────────────────────┐                       ┌───────────────────────┐
│  WatermelonDB (SQLite)   │                       │  API Client           │
│  Tables:                 │                       │  (fetch + auto-auth)  │
│  ● workout_logs          │◄──────────────────────┤                       │
│  ● plans                 │   WatermelonDB Sync   └───────────────────────┘
│  ● plan_weeks            │   (push local → pull          │
│  ● plan_workouts         │    remote → merge)            │ HTTPS
│                          │                               ▼
└──────────────────────────┘                       ┌───────────────────────┐
                                                    │  Backend API          │
                                                    │  POST /api/sync       │
                                                    └───────────────────────┘
```

The mobile app stores a local copy of the user's training data in WatermelonDB (SQLite). The sync protocol works as follows:

1. **Push**: Local changes (`created`, `updated` records) are serialized and sent to `POST /api/sync`.
2. **Pull**: The backend returns all records modified since `lastPulledAt` (incremental sync on subsequent runs, full sync on first run).
3. **Merge**: WatermelonDB's built-in `synchronize()` function handles conflict resolution (last-write-wins).

## Data Flow Diagrams

### Authentication (Login)

```
Mobile App                          Backend                           PostgreSQL
──────────                         ────────                         ──────────
POST /auth/login
{ email, password }
         │
         ▼
AuthController.login()            AuthService.login()
         │                         ├── SELECT users WHERE email
         │                         │   (bcrypt.compare)
         │                         ├── INSERT refresh_token (jti)
         │                         ├── signAccessToken (jose, HS256)
         │                         └── signRefreshToken (jose, HS256)
         │
         ◄──── { accessToken, refreshToken, user } ────
         │
SecureStore.setItem(accessToken)
SecureStore.setItem(refreshToken)
Zustand: set({ token, user, isAuthenticated: true })
         │
Redirect → /(tabs)/weekly
```

### Workout Logging

```
Mobile App                          Backend                           PostgreSQL
──────────                         ────────                         ──────────
LogWorkout form
User enters: date,
distance, duration,
effort, notes, etc.
         │
         ▼
WatermelonDB: write
to workout_logs table
(local SQLite)
         │
Online? ─── No ───→ Deferred
         │
       Yes
         │
Sync: push local changes
POST /api/sync                     SyncService.push()
{ changes: { workout_logs:         ├── upsertWorkoutLogs()
    { created: [...] } } }         │   ├── SELECT (check exists)
         │                         │   ├── UPDATE or INSERT
         ▼                         │   └── activity_entries (auto-created)
       Yes                         ▼
Sync: pull remote changes         SyncService.pull()
{ changes: {...},                  ├── SELECT workout_logs
  timestamp: "..." }               ├── SELECT plans
                                   ├── SELECT plan_weeks
                                   └── SELECT plan_workouts
```

### Activity Feed

```
Mobile App                          Backend                           PostgreSQL
──────────                         ────────                         ──────────
Feed screen
GET /api/feed?cursor=...
         │
         ▼
FeedController.getFeed()           FeedService.getFeed()
         │                         ├── SELECT friendships (accepted)
         │                         │   → friendIds
         │                         ├── SELECT clubMembers (self)
         │                         │   → clubIds → clubMemberIds
         │                         ├── Combined: visibleUserIds
         │                         ├── SELECT activity_entries
         │                         │   WHERE userId IN visibleUserIds
         │                         │   AND (privacy = 'public'
         │                         │        OR (privacy = 'club-only'
         │                         │            AND userId IN clubMemberIds))
         │                         │   ORDER BY created_at DESC
         │                         │   LIMIT 20+1 (cursor pagination)
         │                         ├── Enrich: join workout_logs + users
         │
         ◄──── { entries: [...], nextCursor: "..." } ────
         │
TanStack Query cache → render
```

### Offline Sync Data Flow

```
┌─────────────┐         ┌──────────────────┐         ┌──────────────┐
│  App         │         │  sync.ts          │         │  Backend     │
│  (UI)        │         │  (WatermelonDB    │         │  /api/sync   │
│              │         │   sync protocol)  │         │              │
└──────┬───────┘         └────────┬──────────┘         └──────┬───────┘
       │                         │                           │
       │  1. App writes locally   │                           │
       │  to WatermelonDB         │                           │
       │                         │                           │
       │  2. Trigger sync         │                           │
       │  (on mount, reconnect,   │                           │
       │   or manual)             │                           │
       │────────────────────────►│                           │
       │                         │  3. POST /api/sync        │
       │                         │  { lastPulledAt, changes }│
       │                         │──────────────────────────►│
       │                         │                           │  4. SyncService.sync()
       │                         │                           │  ├── push (upsert)
       │                         │                           │  └── pull (query)
       │                         │                           │
       │                         │  5. Response              │
       │                         │  { changes, timestamp }   │
       │                         │◄──────────────────────────│
       │                         │                           │
       │  6. WatermelonDB merges  │                           │
       │  (created/updated/deleted│                           │
       │   applied locally)       │                           │
       │◄────────────────────────│                           │
       │                         │                           │
       │  7. UI re-renders        │                           │
       │  from local DB           │                           │
```

## Key Design Decisions

### 1. Monorepo with npm Workspaces

All three packages share a root `node_modules` and TypeScript configuration. The backend drives the main dev workflow (`npm run dev` starts the backend only). The web SPA is served as static files by Express in production, eliminating the need for a separate web server, or can be run via a dedicated Vite dev server during development. The mobile app is a separate project that communicates with the API over the network.

### 2. Layered Backend (Routes → Controllers → Services → Drizzle ORM)

This separation ensures each layer has a single responsibility and can be tested independently. Controllers handle HTTP concerns only. Services contain all business logic and database operations. Drizzle ORM provides type-safe SQL with full TypeScript inference.

### 3. Refresh Token Rotation

The rotation pattern (revoke used tokens, detect reuse, family rotation on compromise) follows OWASP recommendations for long-lived sessions. Access tokens are short-lived (15 minutes) to limit the damage window if a token is leaked. Refresh tokens are stored hashed in the database with a `revoked` boolean flag.

### 4. Offline-First Mobile (WatermelonDB Sync)

WatermelonDB was chosen over simple HTTP caching because the training data model (plans, weeks, workouts, logs) is relational and users interact with it frequently while offline (e.g., logging a run on a trail with no signal). The sync protocol is custom but follows WatermelonDB's pull/push pattern. Only the user's own data (workout logs, plans) is synced — social data (feed, messages) is fetched live via TanStack React Query.

### 5. Plan Generation from Templates

Training plans are generated server-side from JSON-configured templates. The `PlanService.generateSchedule()` method computes phase boundaries (base/build/peak/taper), distributes weekly mileage, assigns workout types per day, and calculates pace targets from template intensity zones. This avoids storing pre-baked schedules and allows users to customize parameters (race date, days per week, experience level) at plan creation time.

### 6. Curated Activity Feed with Privacy Tiers

The feed is not algorithmic or chronological in a naive sense. It combines accepted friendships and club memberships into a visibility set, then respects three privacy levels (`public` → anyone in the set, `club-only` → only club members in the set, `private` → invisible to everyone). Cursor-based pagination (cursor = `created_at` timestamp) avoids the offset/limit scaling problem for large social graphs.

### 7. Admin Endpoints for Self-Hosting

As a self-hosted platform, Cadence includes admin-only endpoints for database health checks, `pg_dump` backups, and log review. The admin middleware checks `req.user.isAdmin` (set during JWT verification). The first registered user is automatically granted admin privileges.

### 8. Structured Error Responses

All API responses follow a consistent envelope: `{ data, error, meta }`. Errors always include a machine-readable `code` string (e.g., `EMAIL_EXISTS`, `TOKEN_EXPIRED`, `PLAN_NOT_FOUND`) and a human-readable `message`. Validation errors additionally include `details` with per-field error messages from Zod.

### 9. Zod Validation at the Boundary

All external input is validated against Zod schemas at the route level via the `validate()` middleware. This ensures malformed data is rejected before reaching service code and provides structured validation error responses to clients. Schemas are defined in `config/schemas.ts` alongside their TypeScript inferred types.

### 10. Production Deployment via Docker

The multi-stage Dockerfile compiles TypeScript in a builder stage and serves the compiled output with only production dependencies in a non-root container. Docker Compose provides the full stack (PostgreSQL 17 Alpine + backend + optional web dev container). Environment variable validation at startup prevents misconfigured production deployments from running.
