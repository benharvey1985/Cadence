---
phase: 06-social-features
plan: 02
subsystem: ui
tags: [react, expo-router, social, clubs, friends, feed, messages, comments]
requires:
  - phase: 06-social-features
    plan: 01
    provides: Social backend API (clubs, friends, feed, comments, messages, leaderboards)
provides:
  - 6 web social pages (Clubs, ClubDetail, Friends, Feed, Messages, MessageThread)
  - 4 mobile social screens (Feed, Social hub, Messages, Club detail)
  - 1 mobile DM thread screen (message-thread)
  - Inline comment UI on feed entries (web + mobile)
affects: None
tech-stack:
  added: []
  patterns:
    - "Web: inline styles, useState/useEffect data fetching pattern from existing pages"
    - "Mobile: offline-friendly FlatList screens with pull-to-refresh and cursor pagination"
    - "Comments inline on feed entries — lazy-loaded on expand"
    - "Message threads with sender/receiver bubble layout"
key-files:
  created:
    - packages/web/src/pages/Clubs.tsx
    - packages/web/src/pages/ClubDetail.tsx
    - packages/web/src/pages/Friends.tsx
    - packages/web/src/pages/Feed.tsx
    - packages/web/src/pages/Messages.tsx
    - packages/web/src/pages/MessageThread.tsx
    - packages/mobile/app/(tabs)/feed.tsx
    - packages/mobile/app/(tabs)/social.tsx
    - packages/mobile/app/(tabs)/messages.tsx
    - packages/mobile/app/message-thread.tsx
    - packages/mobile/app/club-detail.tsx
  modified:
    - packages/web/src/App.tsx
    - packages/web/src/components/Layout.tsx
    - packages/mobile/app/(tabs)/_layout.tsx
key-decisions:
  - "Web: Feed page implements lazy-loaded comments with inline expand/collapse per entry"
  - "Web: Active nav link highlighting using useLocation and path prefix matching"
  - "Mobile: 6 bottom tabs (Dashboard, Weekly, Feed, Social, Messages, Log) for social navigation"
  - "Mobile: Stack screens (message-thread, club-detail) for drill-down flows outside tabs"
  - "Friend request UI uses user ID input (no user search endpoint available)"
  - "Message thread bubble layout identifies own vs other messages via senderId comparison with route param"

patterns-established:
  - "Web social pages follow existing pattern: useEffect fetch, loading/error/data states, inline styles"
  - "Mobile social screens follow existing pattern: ScrollView/FlatList, RefreshControl, offline-compatible"
  - "Comment UI is a reusable pattern: lazy fetch on expand, inline form with POST-back"

requirements-completed: [COMM-01, COMM-02, COMM-03, COMM-04, COMM-05, COMM-06]

duration: 8min
completed: 2026-07-18
---

# Phase 6, Plan 2: Social UI

**6 web social pages + 5 mobile social screens — clubs, friends, activity feed, messages, and inline comments on both platforms**

## Performance

- **Duration:** 8 min
- **Started:** 2026-07-18T09:24:00Z
- **Completed:** 2026-07-18T09:32:00Z
- **Tasks:** 2
- **Files modified:** 14 (11 created, 3 modified)

## Task Commits

Each task was committed atomically:

1. **Task 1: Build web social UI pages** — `b518404` (feat)
2. **Task 2: Build mobile social UI screens** — `7b4d4a3` (feat)

## Web Pages Created

### Clubs
- Lists public + joined clubs in a responsive grid
- Create club form with name, description, public/private toggle
- Click navigates to club detail

### ClubDetail
- Club header with name, creator, member count, visibility
- Members list with admin badges
- Monthly leaderboard table (rank, runner, distance, runs)
- Join button for public clubs

### Friends
- Friends list with remove capability
- Pending friend requests with accept/reject
- Send friend request by user ID

### Feed
- Paginated activity feed with cursor-based loading ("Load more")
- Each entry shows user name, privacy badge, time ago
- Workout details: distance, duration, effort, notes
- Inline comments: lazy-loaded on expand, comment form with post

### Messages
- Conversation list with partner name, unread badge, last message preview

### MessageThread
- Full message thread with bubble layout (outgoing right, incoming left)
- Send form with Enter key support and read receipts
- Auto-scroll to bottom on load

## Mobile Screens Created

### Feed
- FlatList with pull-to-refresh and cursor pagination
- Same comment expansion pattern as web
- End-of-list "Load more" trigger

### Social Hub
- Pending friend requests section with accept/reject
- Clubs section: list clubs, create club form, tap → club detail
- Friends section: list friends, add friend by ID, message button

### Messages
- Conversation list in FlatList with unread count badges

### Message Thread (stack screen)
- Chat bubble UI with send form and read receipts
- Keyboard-avoiding view for iOS

### Club Detail (stack screen)
- Full club info, members, monthly leaderboard table
- Join button for public clubs

## Deviations from Plan

None — plan executed exactly as written.

## Known Stubs

1. **Add Friend by User ID** — Friend search requires a backend user lookup endpoint which does not exist yet. The UI accepts a raw user ID (UUID) for the `POST /friends/request` endpoint. A user search feature (e.g., by email/name) can be added when a `/users/search` or similar endpoint is available.

## Verification

- ✅ `npx tsc --noEmit` in packages/web/ — zero errors
- ✅ `npx tsc --noEmit` in packages/mobile/ — zero errors
- ✅ Backend tests: 209 pass (all 18 test files, no regressions)

## Self-Check: PASSED

All files verified. All 3 commits confirmed. TypeScript compiles cleanly on both platforms. Backend tests pass with zero regressions.

| Check | Result |
|-------|--------|
| 11 created files exist | ✅ |
| 3 modified files committed | ✅ (App.tsx, Layout.tsx, _layout.tsx) |
| Commit 1: b518404 (web social pages) | ✅ |
| Commit 2: 7b4d4a3 (mobile social screens) | ✅ |
| Commit 3: ad82917 (summary + state) | ✅ |
| `npx tsc --noEmit` (web) | ✅ zero errors |
| `npx tsc --noEmit` (mobile) | ✅ zero errors |
| Backend tests (209/209) | ✅ |

---

*Phase: 06-social-features*
*Completed: 2026-07-18*
