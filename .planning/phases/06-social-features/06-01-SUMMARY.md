---
phase: 06-social-features
plan: 01
subsystem: api
tags: [drizzle, express, social, clubs, friends, feed, comments, messages]
requires:
  - phase: 01-backend-foundation
    provides: Express 5 app, auth middleware, Drizzle ORM, response envelope
  - phase: 03-workout-logging-dashboard
    provides: workout_logs table, comment relations
provides:
  - 6 social database tables (clubs, club_members, friendships, activity_entries, workout_comments, messages)
  - Club CRUD + membership + real-time leaderboard API
  - Friend request/accept/reject/unfriend API
  - Activity feed with privacy-scoped visibility
  - Workout comments API
  - Direct messaging API
affects: Phase 7 (notifications), web SPA (clubs/feed/messages pages), mobile (same)

tech-stack:
  added: []
  patterns: ["Real-time leaderboard via Drizzle SQL aggregation", "Feed privacy filtering with OR conditions"]

key-files:
  created:
    - packages/backend/src/db/schema/clubs.ts
    - packages/backend/src/db/schema/club-members.ts
    - packages/backend/src/db/schema/friendships.ts
    - packages/backend/src/db/schema/activity-entries.ts
    - packages/backend/src/db/schema/workout-comments.ts
    - packages/backend/src/db/schema/messages.ts
    - packages/backend/src/services/club.service.ts
    - packages/backend/src/services/friend.service.ts
    - packages/backend/src/services/feed.service.ts
    - packages/backend/src/services/comment.service.ts
    - packages/backend/src/services/message.service.ts
    - packages/backend/src/controllers/club.controller.ts
    - packages/backend/src/controllers/friend.controller.ts
    - packages/backend/src/controllers/feed.controller.ts
    - packages/backend/src/controllers/comment.controller.ts
    - packages/backend/src/controllers/message.controller.ts
    - packages/backend/src/routes/club.routes.ts
    - packages/backend/src/routes/friend.routes.ts
    - packages/backend/src/routes/feed.routes.ts
    - packages/backend/src/routes/comment.routes.ts
    - packages/backend/src/routes/message.routes.ts
    - packages/backend/src/tests/social.test.ts
  modified:
    - packages/backend/src/db/schema/index.ts
    - packages/backend/src/db/schema/relations.ts
    - packages/backend/src/config/schemas.ts
    - packages/backend/src/routes/index.ts

key-decisions:
  - "D-01 through D-07: 6 new social DB tables with FKs, unique constraints, and indexes"
  - "D-08 through D-13: All social API endpoints under /clubs, /friends, /feed, /workouts/:id/comments, /messages"
  - "D-18/D-19: Club leaderboard computed real-time via Drizzle SQL aggregation on workout_logs"
  - "Feed respects privacy: public for non-club friends, public + club-only for club members"

patterns-established:
  - "Service/controller/route triad pattern extended to social features"
  - "Social validation schemas in config/schemas.ts following existing pattern"
  - "Feed privacy filtering with dynamic OR/AND conditions"

requirements-completed: [COMM-01, COMM-02, COMM-03, COMM-04, COMM-05, COMM-06]

duration: 12min
completed: 2026-07-18
---

# Phase 6, Plan 1: Social Backend

**6 Drizzle tables, 6 API endpoint groups (clubs, friends, feed, comments, messages, leaderboards), 41 integration tests — social backend complete with privacy-scoped visibility**

## Performance

- **Duration:** 12 min
- **Started:** 2026-07-18T09:12:00Z
- **Completed:** 2026-07-18T09:24:00Z
- **Tasks:** 3
- **Files modified:** 26

## Accomplishments
- Created 6 new Drizzle schema tables with all FKs, unique constraints, and indexes
- Built 5 services covering clubs, friends, feed, comments, and messages with full business logic
- Implemented real-time club leaderboard computed from workout_logs via Drizzle SQL aggregation
- Activity feed respects workout privacy settings (public/club-only/private) per threat model T-6-01
- DM queries properly filter by sender_id OR receiver_id per threat model T-6-03
- All 5 route groups registered with authenticate() middleware
- 41 integration tests covering all endpoints, auth guards, and response envelopes
- Full suite: 209 tests pass (168 existing + 41 new) with zero regressions

## Task Commits

Each task was committed atomically:

1. **Task 1: Create social database schema** - `02e409b` (feat)
2. **Task 2: Create social API services and routes** - `7590d2a` (feat)
3. **Task 3: Create social integration tests** - `f106ef0` (test)

**Plan metadata:** (pending final commit)

## Files Created/Modified

### Schema (6 new files, 2 modified)
- `packages/backend/src/db/schema/clubs.ts` — clubs table with denormalized member_count
- `packages/backend/src/db/schema/club-members.ts` — club_members with admin/member roles, unique (club_id, user_id)
- `packages/backend/src/db/schema/friendships.ts` — friendships with pending/accepted/rejected status, unique pair constraint
- `packages/backend/src/db/schema/activity-entries.ts` — activity_entries with public/club-only/private privacy, user+created_at index
- `packages/backend/src/db/schema/workout-comments.ts` — workout_comments FK to workout_logs and users
- `packages/backend/src/db/schema/messages.ts` — messages with read_at, (sender_id, receiver_id) index
- `packages/backend/src/db/schema/index.ts` — barrel export for all new tables
- `packages/backend/src/db/schema/relations.ts` — relations for all new tables + added comments/activityEntry to workout_logs

### Services (5 new files)
- `packages/backend/src/services/club.service.ts` — create (creator=admin), list, get detail, update/delete (admin), join, remove member, leaderboard
- `packages/backend/src/services/friend.service.ts` — request (with existing check), accept/reject (recipient only), list friends, list pending, unfriend
- `packages/backend/src/services/feed.service.ts` — privacy-scoped activity feed with cursor pagination
- `packages/backend/src/services/comment.service.ts` — list (with user info), create, delete own (ownership check)
- `packages/backend/src/services/message.service.ts` — conversations (with last message + unread count), thread, send, mark read

### Controllers (5 new files)
- `packages/backend/src/controllers/club.controller.ts` — 8 handlers matching route spec
- `packages/backend/src/controllers/friend.controller.ts` — 6 handlers matching route spec
- `packages/backend/src/controllers/feed.controller.ts` — cursor-based feed endpoint
- `packages/backend/src/controllers/comment.controller.ts` — list/create/delete with mergeParams
- `packages/backend/src/controllers/message.controller.ts` — conversations/thread/send/markRead

### Routes (5 new files, 1 modified)
- `packages/backend/src/routes/club.routes.ts` — /api/clubs/* (8 endpoints)
- `packages/backend/src/routes/friend.routes.ts` — /api/friends/* (6 endpoints)
- `packages/backend/src/routes/feed.routes.ts` — GET /api/feed
- `packages/backend/src/routes/comment.routes.ts` — /api/workouts/:workoutLogId/comments/*
- `packages/backend/src/routes/message.routes.ts` — /api/messages/* (4 endpoints)
- `packages/backend/src/routes/index.ts` — all 5 new routers registered

### Config
- `packages/backend/src/config/schemas.ts` — added 5 Zod validation schemas for social endpoints

### Tests (1 new file)
- `packages/backend/src/tests/social.test.ts` — 41 tests across 7 describe blocks

## Decisions Made
- Followed existing service/controller/route triad pattern from Phase 2-3
- Club creator automatically becomes admin member
- Feed JOINs on friendships + club_members for visibility, filtered by privacy column
- Leaderboard computed via Drizzle raw SQL aggregation (same pattern as dashboard service)
- DM conversations grouped by CASE WHEN on sender_id/receiver_id to normalize both directions
- Friend request endpoints use explicit /request, /:id/accept, /:id/reject to avoid route conflicts

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered
- **Pre-existing TS errors:** 4 TypeScript errors in `sync.service.ts` (outdated `gte()` call with string vs Date) existed before this plan and remain unchanged. No new errors introduced.
- **Zod UUID validation:** Test UUIDs needed to be valid UUIDs for routes using `validate()` middleware — used `550e8400-e29b-41d4-a716-446655440002` pattern instead of `user-2`.

## Threat Model Compliance

| Threat | Mitigation | Status |
|--------|-----------|--------|
| T-6-01: Unauthorized access to private workouts | Feed filters by privacy column; non-club friends see only public; club members see public + club-only | ✅ |
| T-6-02: User joins club they shouldn't | Club membership requires public club (isPublic=true) | ✅ |
| T-6-03: DM read by wrong user | Message queries filter by sender_id OR receiver_id; markRead checks receiverId match | ✅ |
| T-6-04: Friend request spam | Service checks for existing friendship before creating new request (no rate limiting at API layer yet) | ⚠️ Rate limiting deferred to infrastructure layer |

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness
- Social backend complete and tested
- Ready for web SPA social pages (Phase 6, Plan 2) and mobile social screens (Phase 6, Plan 3)
- All 6 requirements (COMM-01 through COMM-06) fulfilled
- Next task: Frontend social UI — club pages, feed view, friends list, messages, comments UI

## Self-Check: PASSED

All files verified. All 3 commits confirmed. Test suite passes with 209 tests.

---

*Phase: 06-social-features*
*Completed: 2026-07-18*
