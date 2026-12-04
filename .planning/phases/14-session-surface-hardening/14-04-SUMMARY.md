---
phase: 14-session-surface-hardening
plan: 04
subsystem: api
tags: [visibility, authorization, postgres, drizzle, vitest, clubs, feed, comments, leaderboard]

requires:
  - phase: 14
    provides: "activity_entries.club_id + club-only CHECK from 0008 (14-03)"
  - phase: 13
    provides: "workout_logs.outcome/outcome_version v0/v1 shape and existing skip predicate in plan.service"
provides:
  - "Comment visibility: owner, accepted friend, public entry, or club-only entry for a member of that entry's club"
  - "Private-club 404 gate on GET /clubs/:id and /clubs/:id/leaderboard with emails removed from payloads"
  - "Leaderboard skip filter that keeps legacy NULL-outcome logs"
  - "Feed scoped by the entry's own club_id; private entries never match"
  - "DB-gated visibility integration suite wired into the PG17 CI step"
affects: [14-06, verify-work]

actuals:
  tokens: 5718
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Visibility predicates live in SQL (one round trip), not in per-row application loops"
    - "Private resources answer 404, never 403, so ids cannot be enumerated"
    - "Skip filters use outcome IS NULL OR outcome <> 'skipped' to keep legacy v0 rows"

key-files:
  created:
    - packages/backend/src/tests/visibility.integration.test.ts
  modified:
    - packages/backend/src/services/comment.service.ts
    - packages/backend/src/services/club.service.ts
    - packages/backend/src/services/feed.service.ts
    - docs/API.md
    - .github/workflows/ci.yml

key-decisions:
  - "Comment visibility runs one correlated EXISTS query after owner/friend checks; no per-club queries"
  - "Private clubs return 404 CLUB_NOT_FOUND to non-members on both detail and leaderboard"
  - "Feed collapses the per-user loop into two predicates: public-from-visible-users and club-only-scoped-by-entry-club"
  - "Leaderboard excludes only explicit 'skipped' outcomes so legacy v0 logs with NULL outcome still count"

patterns-established:
  - "Extend a DB-gated suite by fixture block per surface, cleaning child rows before users"
  - "Assert absence of sensitive fields by stringifying the whole payload"

requirements-completed: [SEC-02, LEAN-02]

coverage:
  - id: D1
    description: "Comments are accepted on public entries and on club-only entries for members of that entry's club; private entries and other clubs get 403"
    requirement: SEC-02
    verification:
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#accepts a stranger on a public entry"
        status: pass
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#rejects a stranger on a private entry"
        status: pass
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#accepts a member of the entry club on a club-only entry"
        status: pass
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#rejects a member of another club on a club-only entry"
        status: pass
    human_judgment: false
  - id: D2
    description: "Private clubs 404 for non-members on detail and leaderboard, and no club response contains an email"
    requirement: SEC-02
    verification:
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#returns 404 for a private club to a non-member"
        status: pass
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#returns a private club to a member without any email"
        status: pass
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#returns a public club without any email"
        status: pass
    human_judgment: false
  - id: D3
    description: "The club leaderboard drops userEmail, excludes skipped runs, and still counts NULL-outcome legacy runs"
    requirement: LEAN-02
    verification:
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#drops userEmail and skipped runs from the leaderboard"
        status: pass
    human_judgment: false
  - id: D4
    description: "The feed shows club-only entries only to members of the entry's club, never shows private entries, and still shows public friend entries"
    requirement: SEC-02
    verification:
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#shows a club-only entry to a member of that entry club"
        status: pass
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#hides a club-only entry from a member of another club"
        status: pass
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#never shows a private entry"
        status: pass
      - kind: integration
        ref: "src/tests/visibility.integration.test.ts#shows a public entry to a friend and a club mate but not a stranger"
        status: pass
    human_judgment: false
  - id: D5
    description: "CI runs the visibility suite by name in the no-skips PG17 integration step"
    requirement: SEC-02
    verification:
      - kind: other
        ref: ".github/workflows/ci.yml#Migration and restore integration (no skips)"
        status: pass
    human_judgment: false

duration: 4min
completed: 2026-12-04
status: complete
---

# Phase 14 Plan 04: Visibility matrix and skipped-run leaderboard Summary

**Server-side comment, club and feed visibility is enforced in SQL and proven against real PostgreSQL, with private clubs returning 404 and leaderboards dropping skipped runs while keeping legacy NULL outcomes**

## Performance

- **Duration:** ~4 min
- **Started:** 2026-12-04T10:28:00Z
- **Completed:** 2026-12-04T10:32:00Z
- **Tasks:** 3
- **Files modified:** 6 (1 created, 5 modified)

## Accomplishments

- `CommentService.assertCanView` now takes the workout id and admits owner, accepted friend, public-entry viewers, and club-only entries for members of the entry's club — all in one correlated `EXISTS` query after the existing checks.
- `ClubService.getById` returns 404 for non-members of a private club and selects only `id`/`name` for creator and members; `getLeaderboard` applies the same gate and drops `userEmail`.
- The leaderboard adds `outcome IS NULL OR outcome <> 'skipped'`, so v1 skips are excluded while legacy v0 logs still count.
- `FeedService.getFeed` collapsed the per-user loop into two predicates: public entries from friends/club mates, and club-only entries whose `club_id` is one of the viewer's clubs. Private rows never match.
- `visibility.integration.test.ts` covers the full SEC-02 matrix (13 tests) against real PostgreSQL and is now named in the CI PG17 integration step.

## Task Commits

Each task was committed atomically:

1. **Task 1: Comment visibility end-to-end** — `f1c1c8b` (feat)
2. **Task 2: Private-club gate, email removal, skipped-run leaderboard** — `ca47d1d` (feat)
3. **Task 3: Club-scoped feed and CI wiring** — `a73a5ac` (feat)

**Plan metadata:** `docs(14-04): complete visibility matrix plan` (SUMMARY + STATE + ROADMAP)

## Files Created/Modified

- `packages/backend/src/services/comment.service.ts` — owner/friend checks stay; one `EXISTS` query admits public and in-club club-only entries.
- `packages/backend/src/services/club.service.ts` — private-club 404 gates, email-free selects, leaderboard skip filter.
- `packages/backend/src/services/feed.service.ts` — two-predicate feed scoped by the entry's own `club_id`.
- `packages/backend/src/tests/visibility.integration.test.ts` — DB-gated comment/club/leaderboard/feed matrix (13 tests).
- `docs/API.md` — club detail/leaderboard rules, feed privacy rules, skipped-run note.
- `.github/workflows/ci.yml` — visibility suite added to the no-skips PG17 step.

## Decisions Made

- Comment visibility stays one round trip: a correlated `EXISTS` over `club_members` is embedded in the entry predicate rather than issuing a second query per club.
- Private club ids answer 404 on both detail and leaderboard, matching the existing "non-owners get the same 404 as a missing plan" convention.
- The feed intentionally excludes the viewer's own club-only entries (`ne(userId, viewer)`) to preserve current feed behaviour.
- Leaderboard uses `IS NULL OR <> 'skipped'` rather than `<> 'skipped'` so legacy v0 logs are not silently zeroed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Drizzle `exists()` subquery could not reference the outer table**
- **Found during:** Task 1 (first visibility test run)
- **Issue:** `exists(db.select({ one: activityEntries.id }).from(clubMembers)...)` failed at query build with "Your \"one\" field references a column \"activity_entries\".\"id\", but the table \"activity_entries\" is not part of the query" — drizzle validates subquery columns against its own FROM.
- **Fix:** Emitted the correlated subquery as raw SQL inside the entry predicate: `EXISTS (SELECT 1 FROM club_members WHERE club_members.club_id = activity_entries.club_id AND club_members.user_id = $viewer)`.
- **Files modified:** `packages/backend/src/services/comment.service.ts`
- **Verification:** full visibility suite (13 tests) passes on PostgreSQL 17; `tsc --noEmit` clean.
- **Committed in:** `f1c1c8b` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 bug). Plan otherwise executed as written.
**Impact on plan:** The raw SQL is the same predicate the plan specified and keeps it to one round trip; no scope creep, no dependency added.

## Issues Encountered

None beyond the auto-fix above.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- SEC-02 and LEAN-02 (leaderboard half) are complete; 14-06 can pick up the remaining LEAN-01/LEAN-02 UI work without touching these predicates.
- Commands run: `npx tsc --noEmit` (exit 0); `RUN_DB_TESTS=1 npx vitest run src/tests/visibility.integration.test.ts` (13 passed); `npx vitest run` (640 passed / 83 skipped — matches baseline).
- No new dependency; suite reuses pg/drizzle/vitest.

---

*Phase: 14-session-surface-hardening*
*Completed: 2026-12-04*

## Self-Check: PASSED

All six deliverable files exist and all three task commits (`f1c1c8b`, `ca47d1d`, `a73a5ac`) are ancestors of HEAD.
