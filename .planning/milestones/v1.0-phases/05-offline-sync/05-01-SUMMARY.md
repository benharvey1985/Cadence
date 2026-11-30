---
phase: 05-offline-sync
plan: 01
type: execute
subsystem: "Backend Sync + Mobile Offline"
tags: [sync, watermelondb, offline-first, sqlite, mobile]
requires:
  - "Phase 4 mobile app (packages/mobile/)"
  - "Phase 1-3 backend (packages/backend/)"
provides:
  - "POST /api/sync endpoint for WatermelonDB push/pull protocol"
  - "WatermelonDB schema + models for mobile offline storage"
  - "Offline-first screen architecture in weekly, log, and dashboard"
affects:
  - packages/mobile/app/_layout.tsx (OfflineProvider, auto-sync)
  - packages/mobile/app/(tabs)/weekly.tsx (from API to local DB)
  - packages/mobile/app/(tabs)/log.tsx (from API to local DB)
  - packages/mobile/app/(tabs)/dashboard.tsx (from API to local DB)
tech-stack:
  added:
    - "@nozbe/watermelondb@^0.27.0 — SQLite-based local database with sync protocol"
    - "@nozbe/with-observables@^1.6.0 — Reactive WatermelonDB data bindings"
    - "@react-native-community/netinfo@^11.4.0 — Network connectivity detection"
  patterns:
    - "Backend sync endpoint uses Drizzle ORM queries with gt(updatedAt, lastPulledAt)"
    - "Mobile screens query WatermelonDB via Q.query() and Q.where()"
    - "Sync on app start + on connectivity restore via OfflineProvider"
    - "Auth stays direct API; data goes through WatermelonDB + sync"
key-files:
  created:
    - packages/backend/src/services/sync.service.ts
    - packages/backend/src/controllers/sync.controller.ts
    - packages/backend/src/routes/sync.routes.ts
    - packages/backend/src/tests/sync.test.ts
    - packages/mobile/src/db/schema.ts
    - packages/mobile/src/db/index.ts
    - packages/mobile/src/db/sync.ts
    - packages/mobile/src/db/models/WorkoutLog.ts
    - packages/mobile/src/db/models/Plan.ts
    - packages/mobile/src/db/models/PlanWeek.ts
    - packages/mobile/src/db/models/PlanWorkout.ts
  modified:
    - packages/backend/src/db/schema/plan-weeks.ts (added updatedAt column)
    - packages/backend/src/db/schema/plan-workouts.ts (added updatedAt column)
    - packages/backend/src/routes/index.ts (added /sync route)
    - packages/mobile/package.json (added WatermelonDB + netinfo deps)
    - packages/mobile/tsconfig.json (added experimentalDecorators)
    - packages/mobile/src/api/client.ts (added isOnline state)
    - packages/mobile/app/_layout.tsx (OfflineProvider, auto-sync)
    - packages/mobile/app/(tabs)/weekly.tsx (offline-first)
    - packages/mobile/app/(tabs)/log.tsx (offline-first)
    - packages/mobile/app/(tabs)/dashboard.tsx (offline-first)
decisions:
  - "WatermelonDB column names use camelCase to match backend Drizzle JSON keys"
  - "Sync on app mount and on connectivity restore (not periodic polling)"
  - "LWW conflict resolution via updated_at timestamps (WatermelonDB default)"
  - "Offline banner shows on weekly/dashboard when disconnected"
  - "Database initialized as singleton on import (not React context)"
metrics:
  total_tasks: 3
  completed_tasks: 3
  total_files: 27
  duration_minutes: 8
  completed_date: "2026-07-18"
  backend_tests: "168 passed (6 new sync tests + 162 existing)"
  mobile_typecheck: "tsc --noEmit passed with 0 errors"
---

# Phase 5 Plan 1: Offline Sync with WatermelonDB

**One-liner:** Backend sync endpoint (POST /api/sync for WatermelonDB push/pull protocol) + WatermelonDB SQLite schema/models + offline-first screen migration for weekly/log/dashboard, with auto-sync on connectivity restore.

## Task Summary

### Task 1: Backend Sync Endpoint
**Commit:** `831f64b`

Created the backend sync infrastructure:
- **SyncService** (`sync.service.ts`): `pull()` queries all 4 tables (workout_logs, plans, plan_weeks, plan_workouts) for records modified after `lastPulledAt`, filtered by `userId`; `push()` upserts created/updated records with ownership verification; `sync()` calls push then pull in a single operation
- **SyncController** (`sync.controller.ts`): Handles POST /api/sync, extracts `lastPulledAt` and `changes` from body
- **Sync routes** (`sync.routes.ts`): POST /api/sync with `authenticate()` middleware
- **Route registration** (`routes/index.ts`): Added `/api/sync` route
- **Schema changes**: Added `updatedAt` column to `plan_weeks` and `plan_workouts` tables (previously had only `createdAt`)
- **6 integration tests** (`sync.test.ts`): Auth required, pull (initial + timestamp-filtered), push, full sync cycle, response shape verification

### Task 2: WatermelonDB Mobile Integration
**Commit:** `720928a`

Added offline storage infrastructure to the mobile app:
- **Dependencies**: `@nozbe/watermelondb@^0.27.0`, `@nozbe/with-observables@^1.6.0`, `@react-native-community/netinfo@^11.4.0`
- **Schema** (`schema.ts`): 4-table WatermelonDB app schema with camelCase columns matching backend JSON keys
- **Models** (`models/WorkoutLog.ts`, `Plan.ts`, `PlanWeek.ts`, `PlanWorkout.ts`): Model subclasses with `@field`, `@relation`, `@children` decorators and `static associations`
- **Database** (`index.ts`): SQLiteAdapter + Database singleton with all 4 model classes
- **Sync adapter** (`sync.ts`): `pullChanges`/`pushChanges` callbacks for `synchronize()`, converts backend ISO timestamps to Unix ms
- **OfflineProvider** (`_layout.tsx`): NetInfo connectivity listener, auto-sync on startup and on connectivity restore, React context for offline status

### Task 3: Screen Migration to Offline-First
**Commit:** `0573ea0`

Migrated all 3 main screens from TanStack Query + direct API to WatermelonDB:
- **client.ts**: Added `isOnline`/`setIsOnline`/`onOnlineChange` observable for cross-module connectivity tracking
- **weekly.tsx**: Queries `plan_workouts` + `workout_logs` from local WatermelonDB; computes week number from plan's `createdAt`; syncs on mount if online; offline banner
- **log.tsx**: Reads planned workout details from local `plan_workouts` table; creates workout via `database.write()` → `create()`; triggers `syncDatabase()` after save; falls back gracefully when offline
- **dashboard.tsx**: Computes all metrics (monthly mileage, pace trend, running streak, PRs, weekly total) from local `workout_logs` queries; syncs on mount; empty state when no data

## Verification Results

| Check | Result |
|-------|--------|
| Backend sync tests | ✅ 6/6 passed |
| Full backend test suite | ✅ 168/168 passed |
| Mobile TypeScript compile | ✅ `tsc --noEmit` — 0 errors |

## Deviations from Plan

No deviations — plan executed as written with the following adjustments:
- **WatermelonDB column naming**: Used camelCase instead of snake_case to directly match backend Drizzle JSON output, avoiding an extra key-mapping layer in the sync adapter
- **plan_weeks/plan_workouts updatedAt**: Added `updatedAt` column to both schemas (plan specified "add sync helper if needed") — required for timestamp-based sync queries

## Known Stubs

None — all screens are fully wired with local WatermelonDB data sources. Dashboard metrics are computed locally from stored workout logs (not stubbed).

## Threat Flags

None found — all threat mitigations from plan `<threat_model>` are implemented:
- T-5-01: Sync endpoint protected by `authenticate()` middleware ✓
- T-5-02: All sync queries filter by `userId` from JWT ✓
- T-5-03: LWW conflict resolution via `updated_at` (WatermelonDB default) ✓
- T-5-04: Pull limited to `MAX_PULL_RECORDS = 500` ✓

## Self-Check: PASSED

- ✅ Backend sync endpoint files exist (6 files)
- ✅ WatermelonDB files exist (8 files)
- ✅ Mobile screen files modified (5 files)
- ✅ All 3 commits confirmed in git log
- ✅ Backend tests 168/168 pass
- ✅ Mobile TypeScript compiles with zero errors
