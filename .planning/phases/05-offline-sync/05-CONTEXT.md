# Phase 5: Offline Sync - Context

**Gathered:** 2026-07-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Add offline support to the mobile app using WatermelonDB 4.0+. Mobile app stores data locally in SQLite, syncs with the server automatically when connectivity returns. Backend gets a `/sync` endpoint for WatermelonDB's push/pull protocol.

**Requirements:** MOB-04
</domain>

<decisions>
## Implementation Decisions

### Sync Library (locked from initial decision)
- **D-01:** WatermelonDB 4.0+ with its built-in sync protocol
- **D-02:** SQLite on-device storage (managed by WatermelonDB via `@nozbe/watermelondb`)

### Sync Architecture
- **D-03:** Backend gets a single `POST /api/sync` endpoint that handles both push and pull per WatermelonDB's protocol
- **D-04:** Pull returns all records modified since last sync timestamp (lastSyncId / lastPulledAt)
- **D-05:** Push sends locally modified records; backend applies changes and returns updated timestamps
- **D-06:** Conflict resolution: Last-Write-Wins (LWW) using `updated_at` timestamp — WatermelonDB's default

### WatermelonDB Models
- **D-07:** Models: WorkoutLog, Plan, PlanWeek, PlanWorkout — mirrors backend Drizzle schema
- **D-08:** Mobile app fetches initial data via sync, then reads from local SQLite (offline-first)
- **D-09:** Direct API calls from Phase 4 are replaced with WatermelonDB queries + sync

### Migration
- **D-10:** Migrate from direct fetch API to WatermelonDB progressively:
  1. Add WatermelonDB + models + schema
  2. Add sync endpoint to backend
  3. Replace API calls in weekly view, log, dashboard with local DB reads + sync writes
  4. Remove direct API client calls for data (keep auth calls)
- **D-11:** Auth still uses direct API (login/register/refresh) — not synced

### the agent's Discretion
- Exact WatermelonDB model field mapping (must mirror Drizzle types)
- Sync migration wrapper (gradual vs all-at-once)
- UI indicators for offline/online status
- Pull interval (auto-sync on connectivity change or periodic)
</decisions>

<canonical_refs>
## Canonical References

### Requirements
- `.planning/REQUIREMENTS.md` § MOB-04 — Offline sync requirement

### Mobile App (Phase 4 — what we're modifying)
- `.planning/phases/04-mobile-shell/04-CONTEXT.md` — Mobile app context
- `packages/mobile/src/api/client.ts` — Current API client (being replaced for data)
- `packages/mobile/app/(tabs)/weekly.tsx` — Current weekly view (being migrated)
- `packages/mobile/app/(tabs)/log.tsx` — Current log screen (being migrated)
- `packages/mobile/app/(tabs)/dashboard.tsx` — Current dashboard (being migrated)

### Backend Schema (what sync endpoint serves)
- `packages/backend/src/db/schema/workout-logs.ts` — workout_logs table
- `packages/backend/src/db/schema/plans.ts` — plans table
- `packages/backend/src/db/schema/plan-weeks.ts` — plan_weeks table
- `packages/backend/src/db/schema/plan-workouts.ts` — plan_workouts table
</canonical_refs>

<deferred>
## Deferred Ideas
- Multi-device conflict UI (let user pick winner) — LWW is sufficient for MVP
- Image/attachment sync — not in scope
- Real-time sync via WebSocket — WatermelonDB's pull-based model is sufficient
</deferred>

---

*Phase: 05-offline-sync*
*Context gathered: 2026-07-18*
