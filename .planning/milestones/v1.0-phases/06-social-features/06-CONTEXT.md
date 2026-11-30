# Phase 6: Social Features - Context

**Gathered:** 2026-07-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Add social features: clubs, friends, activity feed, workout comments, leaderboards, and direct messages. All visibility is permission-scoped — users only see content they have access to.

**Requirements:** COMM-01, COMM-02, COMM-03, COMM-04, COMM-05, COMM-06
</domain>

<decisions>
## Implementation Decisions

### Data Model
- **D-01:** New tables: `clubs`, `club_members`, `friendships`, `activity_entries`, `workout_comments`, `messages`
- **D-02:** Clubs: name, description, created_by (FK users), is_public (boolean), member_count (denormalized), created_at
- **D-03:** Club membership: club_id, user_id, role (admin/member), joined_at. Unique constraint on (club_id, user_id)
- **D-04:** Friendships: requester_id, addressee_id, status (pending/accepted/rejected), created_at. Unique constraint on (requester_id, addressee_id)
- **D-05:** Activity entries: user_id, workout_log_id (FK), privacy (public/club-only/private), created_at
- **D-06:** Workout comments: workout_log_id, user_id, body, created_at, updated_at
- **D-07:** Messages: sender_id, receiver_id, body, read_at (nullable), created_at

### API Structure
- **D-08:** `/api/clubs/*` — CRUD clubs, membership management, leaderboards
- **D-09:** `/api/friends/*` — send/accept/reject friend requests, list friends
- **D-10:** `/api/feed` — activity feed (friends' + club members' workouts)
- **D-11:** `/api/workouts/:id/comments` — comments on workouts
- **D-12:** `/api/messages` — DMs (send, list conversations, mark read)
- **D-13:** All endpoints require `authenticate()` middleware

### UI Strategy
- **D-14:** Web SPA gets new pages: Clubs list/detail, Friends, Feed, Messages
- **D-15:** Mobile app gets same pages via tab/screen additions
- **D-16:** Activity feed is the main "social hub" — shows recent workouts from friends and club members
- **D-17:** Privacy controls per workout: public, club-only, private (default: private)

### Leaderboards
- **D-18:** Club leaderboards: monthly mileage per member, filtered by club
- **D-19:** Computed real-time from workout_logs (same pattern as Phase 3 dashboard)

### the agent's Discretion
- UI layout for club pages, feed, messages
- Feed sorting algorithm
- Message polling strategy (pull vs WebSocket)
- Comment ordering (chronological vs threaded)
- Seed data for demo clubs
</decisions>

<canonical_refs>
## Canonical References

### Requirements
- `.planning/REQUIREMENTS.md` § Community — COMM-01 through COMM-06

### Existing Backend Patterns
- `packages/backend/src/db/schema/` — Existing schema patterns for new tables
- `packages/backend/src/services/` — Service patterns
- `packages/backend/src/services/dashboard.service.ts` — Real-time aggregation pattern for leaderboards
- `packages/backend/src/services/workout-log.service.ts` — Existing workout log service for feed integration

### Existing UI Patterns
- `packages/web/src/` — Web SPA patterns for new pages
- `packages/mobile/app/(tabs)/` — Mobile tab patterns for new screens
</canonical_refs>

<deferred>
## Deferred Ideas
- Push notifications for DMs/comments — Phase 7
- Blocking/reporting users — not in requirements
- Group chat — DMs are sufficient for MVP
- Public global leaderboards — privacy risk
</deferred>

---

*Phase: 06-social-features*
*Context gathered: 2026-07-18*
