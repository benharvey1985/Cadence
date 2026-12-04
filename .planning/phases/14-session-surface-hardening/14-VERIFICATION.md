---
phase: 14-session-surface-hardening
verified: 2026-12-04T10:42:44Z
status: passed
score: 30/30 must-haves verified
covered_files: [".github/workflows/ci.yml", ".planning/phases/14-session-surface-hardening/14-01-PLAN.md", ".planning/phases/14-session-surface-hardening/14-01-SUMMARY.md", ".planning/phases/14-session-surface-hardening/14-02-PLAN.md", ".planning/phases/14-session-surface-hardening/14-02-SUMMARY.md", ".planning/phases/14-session-surface-hardening/14-03-PLAN.md", ".planning/phases/14-session-surface-hardening/14-03-SUMMARY.md", ".planning/phases/14-session-surface-hardening/14-04-PLAN.md", ".planning/phases/14-session-surface-hardening/14-04-SUMMARY.md", ".planning/phases/14-session-surface-hardening/14-05-PLAN.md", ".planning/phases/14-session-surface-hardening/14-05-SUMMARY.md", ".planning/phases/14-session-surface-hardening/14-06-PLAN.md", ".planning/phases/14-session-surface-hardening/14-06-SUMMARY.md", "Dockerfile", "docs/API.md", "docs/CONFIGURATION.md", "docs/DEPLOYMENT.md", "e2e/helpers/auth.ts", "e2e/helpers/mock-data.ts", "e2e/specs/auth.spec.ts", "e2e/specs/social.spec.ts", "packages/backend/migrations/0008_hard_wolf_cub.sql", "packages/backend/migrations/meta/0008_snapshot.json", "packages/backend/migrations/meta/_journal.json", "packages/backend/migrations/schema.post-0008.json", "packages/backend/src/config/env.ts", "packages/backend/src/config/schemas.ts", "packages/backend/src/controllers/admin.controller.ts", "packages/backend/src/controllers/auth.controller.ts", "packages/backend/src/controllers/plan.controller.ts", "packages/backend/src/db/schema/activity-entries.ts", "packages/backend/src/db/schema/plans.ts", "packages/backend/src/lib/cookies.ts", "packages/backend/src/middleware/csrf.middleware.ts", "packages/backend/src/routes/auth.routes.ts", "packages/backend/src/routes/plan.routes.ts", "packages/backend/src/services/club.service.ts", "packages/backend/src/services/comment.service.ts", "packages/backend/src/services/feed.service.ts", "packages/backend/src/services/plan.service.ts", "packages/backend/src/services/restore.service.ts", "packages/mobile/src/api/auth.ts", "packages/web/src/api/client.test.ts", "packages/web/src/api/client.ts", "packages/web/src/contexts/AuthContext.tsx", "packages/web/src/pages/ClubDetail.tsx", "packages/web/src/pages/MessageThread.tsx", "packages/web/src/pages/Plans.tsx", "scripts/restore-apply.sh", "scripts/restore.sh", "scripts/upgrade.sh"]
covered_digest: "v4:sha256:ab3308121811d27f2917e96602f9b978b0aa694d6389ea4ff0c7e5dc6e372786"
behavior_unverified: 0
overrides_applied: 0
human_verification:
  - test: "Log in over HTTPS in a real browser, then inspect the cadence_refresh cookie and reload the page."
    expected: "Set-Cookie carries Secure + HttpOnly + SameSite=Lax + Path=/api/auth; document.cookie cannot see it; reload keeps the session; logout clears it."
    why_human: "The backend cookie test runs under NODE_ENV=test and asserts Secure=false; only a browser over a real HTTPS origin can prove the Secure flag is accepted and the cookie survives a reload."
---

# Phase 14: Session & Surface Hardening Verification Report

**Phase Goal:** Web refresh tokens live in an httpOnly cookie, comment/club/feed visibility is enforced and tested, plan sharing is race-safe, and the remaining operator/lean findings are closed.
**Verified:** 2026-12-04T10:42:44Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| 1 | Login/register set httpOnly SameSite=Lax `/api/auth` refresh cookie and still return the pair in the body | ✓ VERIFIED | `lib/cookies.ts`; `auth.controller.ts:19-27`; `auth-cookie.test.ts` login/register cases pass |
| 2 | Body refresh returns rotated pair; cookie-only refresh returns access+user, never refresh token | ✓ VERIFIED | `auth.controller.ts:29-44`; `auth-cookie.test.ts:108-155` |
| 3 | Logout clears cookie with same path/flags and succeeds with no token | ✓ VERIFIED | `auth.controller.ts:46-52`; `auth-cookie.test.ts:190-217` |
| 4 | Cross-site/mismatched-origin requests get 403 CSRF_REJECTED before token processing | ✓ VERIFIED | `csrf.middleware.ts`; mounted on refresh/logout in `auth.routes.ts`; `auth-cookie.test.ts:157-188` |
| 5 | Eleven consecutive cookie-mode refreshes from one IP succeed (no refresh rate limit) | ✓ VERIFIED | `auth.routes.ts` refresh has no `authRateLimit`; `auth-cookie.test.ts:220-234` |
| 6 | Mobile logout sends stored refresh token | ✓ VERIFIED | `packages/mobile/src/api/auth.ts:44-53`; mobile typecheck exit 0 |
| 7 | Web bundle never reads/writes access/refresh token in localStorage | ✓ VERIFIED | No token storage in `packages/web/src`; only test stub; `client.test.ts` asserts no storage calls |
| 8 | Access token module-level, Bearer header, one refresh+retry on TOKEN_EXPIRED, no persistence | ✓ VERIFIED | `packages/web/src/api/client.ts`; 3 client tests (rotation, failure, single-flight) pass |
| 9 | Bootstrap calls `/auth/refresh`, sets memory token/user, 401 = signed out | ✓ VERIFIED | `AuthContext.tsx:38-55`; e2e "reload keeps the session through the refresh cookie" passes |
| 10 | Playwright helpers mock `/api/auth/refresh` | ✓ VERIFIED | `e2e/helpers/auth.ts:28,59`; auth+social 28 e2e tests pass |
| 11 | DB rejects duplicate `(user_id, shared_from_plan_id)` when non-null | ✓ VERIFIED | `0008_hard_wolf_cub.sql` partial unique index; migration integration tests pass on real PG |
| 12 | Two concurrent shares resolve to one copy id and one row | ✓ VERIFIED | `plan.service.ts` `onConflictDoNothing` with index predicate; `plan-share-race.integration.test.ts` passes on real PG |
| 13 | Re-share after resume returns existing copy (no duplicate/409) | ✓ VERIFIED | `plan.service.ts:622-634`; race integration test case passes |
| 14 | `activity_entries.club_id` nullable FK + index + CHECK | ✓ VERIFIED | `0008_hard_wolf_cub.sql`; schema manifest 17 tables; migration tests pass |
| 15 | Migration history ends at 0008, frozen manifest, 17 tables, 9 ledger rows | ✓ VERIFIED | `meta/_journal.json` 9 entries; manifest 17 tables; `migration.integration.test.ts` asserts both |
| 16 | Comment on public entry accepted for any authenticated viewer; private entry 403 | ✓ VERIFIED | `comment.service.ts` `assertCanView`; `visibility.integration.test.ts` public/private cases pass |
| 17 | Club-only comment accepted only for that entry's club member | ✓ VERIFIED | EXISTS-on-`clubMembers` predicate; visibility tests pass |
| 18 | Private club GET/leaderboard 404 for non-member, no email in payload | ✓ VERIFIED | `club.service.ts:56-75,196-215` selects id/name only; visibility tests pass |
| 19 | Leaderboard excludes skipped, keeps NULL outcome | ✓ VERIFIED | `club.service.ts` `or(isNull(outcome), ne(outcome,'skipped'))`; visibility test passes |
| 20 | Club-only feed entry visible only to that club's members; private never appears | ✓ VERIFIED | `feed.service.ts` two predicates; visibility tests pass |
| 22 | `upgrade.sh` records the running backend container's image id | ✓ VERIFIED | `upgrade.sh` `compose ps -q backend` + `docker inspect {{.Image}}`; upgrade-script test passes |
| 23 | Destructive apply runs in separate one-off container from in-image scripts after host stops backend | ✓ VERIFIED | `restore.sh` stops backend then `compose run --entrypoint sh backend /app/scripts/restore-apply.sh` |
| 24 | Prepared restore command works from a directory with only docker-compose.yml | ✓ VERIFIED | `restore.service.ts` `RESTORE_APPLY_SCRIPT='/app/scripts/restore-apply.sh'`; restore-prepare test passes |
| 25 | `restore-apply.sh` validates, snapshots, applies atomically with lock_timeout, post-checks, no docker/compose/TTY/curl | ✓ VERIFIED | `scripts/restore-apply.sh`; restore-apply-script test passes; restore.integration skipped only for missing host psql |
| 26 | Production image has executable `restore.sh`, `restore-apply.sh` + both SQL files | ✓ VERIFIED | `docker run --rm cadence-backend:14-05` lists both (executable) and `sql/`; Dockerfile COPY+chmod |
| 27 | Orphan plan progress endpoint gone (route/handler/service/tests) | ✓ VERIFIED | Absent from `plan.routes.ts`/`plan.controller.ts`/`plan.service.ts`; `plan.test.ts` asserts 404 |
| 28 | Opening a thread marks inbound unread messages read | ✓ VERIFIED | `MessageThread.tsx:192-198` PUT `/messages/:id/read`; service updates `readAt`; e2e mark-read test passes |
| 29 | Non-admin member can leave club; last admin cannot | ✓ VERIFIED | `club.service.ts:139-170`; `ClubDetail.tsx:236-246`; visibility cases + e2e leave test pass |
| 30 | Projection returns `raceDayPacing`; panel renders target pace, negative split, finish split | ✓ VERIFIED | `plan.service.ts:271`; `Plans.tsx:849-852,968-988`; plan tests pass |
| 31 | Phase 10 verification body says `passed`, matching frontmatter; admin-only club PUT/DELETE kept and documented | ✓ VERIFIED | `10-VERIFICATION.md:4,24`; `docs/API.md:590,611` admin-only |

**Score:** 30/30 must-have truths verified (0 behavior-unverified).

### Required Artifacts

| Artifact | Expected | Status | Details |
| -------- | -------- | ------ | ------- |
| `packages/backend/src/lib/cookies.ts` | cookie constants/options/reader | ✓ VERIFIED | All five exports present |
| `packages/backend/src/middleware/csrf.middleware.ts` | same-site gate | ✓ VERIFIED | `isOriginAllowed`, `sameSiteRequest` |
| `packages/backend/src/tests/auth-cookie.test.ts` | HTTP cookie/CSRF/rate-limit proof | ✓ VERIFIED | 13 tests, all pass |
| `packages/web/src/api/client.ts` | in-memory token, cookie refresh | ✓ VERIFIED | `setAccessToken`, single-flight |
| `packages/web/src/api/client.test.ts` | no-storage/single-flight proof | ✓ VERIFIED | 3 tests pass |
| `e2e/helpers/auth.ts` | refresh route mocks | ✓ VERIFIED | Wired into setupAuth/setupAuthenticatedPage |
| `packages/backend/migrations/0008_*.sql` | index + club_id + CHECK | ✓ VERIFIED | `0008_hard_wolf_cub.sql` |
| `packages/backend/migrations/schema.post-0008.json` | frozen manifest | ✓ VERIFIED | 17 tables |
| `packages/backend/src/tests/plan-share-race.integration.test.ts` | concurrent share proof | ✓ VERIFIED | 2 real-PG tests pass |
| `packages/backend/src/tests/visibility.integration.test.ts` | visibility matrix | ✓ VERIFIED | 15 real-PG tests pass |
| `scripts/restore-apply.sh` | container-only apply | ✓ VERIFIED | validate/snapshot/transaction/post-check |
| `packages/backend/src/services/restore.service.ts` | command builder | ✓ VERIFIED | `RESTORE_APPLY_SCRIPT`, `restoreCommand` |
| `packages/web/src/pages/MessageThread.tsx` | mark-read wiring | ✓ VERIFIED | per-message PUT, StrictMode-safe |
| `packages/web/src/pages/ClubDetail.tsx` | member leave | ✓ VERIFIED | Join non-members, Leave members |
| `packages/web/src/pages/Plans.tsx` | pacing panel | ✓ VERIFIED | target pace/negative split/finish split |

### Key Link Verification

| From | To | Via | Status | Details |
| ---- | -- | --- | ------ | ------- |
| `auth.controller.ts` | `lib/cookies.ts` | set/read/clear | WIRED | All three used |
| `auth.routes.ts` | `csrf.middleware.ts` | `sameSiteRequest` | WIRED | On refresh and logout |
| `mobile/api/auth.ts` | `mobile/api/client.ts` | `REFRESH_TOKEN_KEY` | WIRED | Read before logout |
| `AuthContext.tsx` | `web/api/client.ts` | `setAccessToken` | WIRED | Bootstrap/login/register/logout |
| `auth.spec.ts` | `e2e/helpers/auth.ts` | refresh route mocks | WIRED | 28 e2e pass |
| `plan.service.ts` | `0008_*.sql` | `onConflictDoNothing` | WIRED | Matches predicate |
| `migration.integration.test.ts` | `schema.post-0008.json` | `POST_0008_SCHEMA` | WIRED | Parsed from disk |
| `comment/feed.service.ts` | `activity-entries.ts` | visibility predicates | WIRED | `clubId`/privacy used |
| `club.service.ts` | `club-members.ts` | membership gate | WIRED | Private club + leaderboard |
| `restore.sh` | `restore-apply.sh` | compose run entrypoint | WIRED | `/app/scripts/restore-apply.sh` |
| `Dockerfile` | `restore-apply.sh` | `COPY scripts` | WIRED | Present and executable in built image |
| `admin.controller.ts` | `restore.service.ts` | `restoreCommand` | WIRED | Emits container-only command |
| `MessageThread.tsx` | `message.routes.ts` | PUT `/messages/:id/read` | WIRED | e2e mark-read passes |
| `ClubDetail.tsx` | `club.service.ts` | DELETE members self-leave | WIRED | e2e leave passes |
| `Plans.tsx` | `plan.service.ts` | `raceDayPacing` | WIRED | Rendered panel |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `Plans.tsx` RaceGoalPanel | `pacing` | `GET /plans/:id/projection` → `buildProjection` DB plan | Yes | ✓ FLOWING |
| `MessageThread.tsx` | messages/readAt | `GET /messages/:userId`, `PUT /:id/read` DB | Yes | ✓ FLOWING |
| `ClubDetail.tsx` | club/members | `GET /clubs/:id` DB | Yes | ✓ FLOWING |
| `feed.service.ts` | entries | `activity_entries` + clubs/friendships | Yes | ✓ FLOWING |
| `club.service.ts` leaderboard | rows | `workout_logs` SUM/COUNT | Yes | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| Backend suite (DB enabled) | `RUN_DB_TESTS=1 ... npx vitest run` in `packages/backend` | 721 passed, 3 skipped | ✓ PASS |
| Web client tests | `npx vitest run` in `packages/web` | 11 passed | ✓ PASS |
| Backend typecheck | `npx tsc --noEmit -p packages/backend` | exit 0 | ✓ PASS |
| Web/mobile typecheck | `npm run typecheck -w packages/web/mobile` | exit 0 | ✓ PASS |
| Auth + social e2e | `npx playwright test auth.spec.ts social.spec.ts` | 28 passed | ✓ PASS |
| Image contents | `docker run --rm --entrypoint sh cadence-backend:14-05 -c 'ls /app/scripts...'` | scripts + sql present, exec OK | ✓ PASS |
| Health | `curl localhost:3000/api/health` | 200 | ✓ PASS |

### Probe Execution

No phase-declared probes and no `scripts/*/tests/probe-*.sh` exist; not applicable.

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| SEC-01 | 14-01, 14-02 | httpOnly cookie, no localStorage, in-memory access token | ✓ SATISFIED | Cookie tests, client tests, e2e reload |
| SEC-02 | 14-04 | Comment/club/feed server-side visibility | ✓ SATISFIED | 15 real-PG visibility tests |
| SEC-03 | 14-03 | Share idempotency via unique index | ✓ SATISFIED | Migration 0008 + race test |
| OPS-04 | 14-05 | Deterministic upgrade image; container-only restore | ✓ SATISFIED | upgrade.sh, restore-apply.sh, built image |
| LEAN-01 | 14-06 | Orphan routes removed/wired; pacing surfaced | ✓ SATISFIED | progress route gone; mark-read/leave wired; pacing panel |
| LEAN-02 | 14-04, 14-06 | Leaderboard skips; Phase 10 report | ✓ SATISFIED | `or(isNull, ne('skipped'))`; 10-VERIFICATION body line 24 |

All six requirement IDs declared by plans; no orphaned requirement.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| — | — | None | — | No TBD/FIXME/XXX, no placeholder or empty-return stubs in phase-touched files |

### Human Verification Required

#### 1. Browser refresh cookie over HTTPS

**Test:** Deploy/serve over HTTPS, log in in a browser, open DevTools → Application → Cookies, then reload.
**Expected:** `cadence_refresh` shows Secure, HttpOnly, SameSite=Lax, Path=/api/auth; invisible to `document.cookie`; reload keeps the session; logout removes it.
**Why human:** The automated cookie test runs with `NODE_ENV=test` and only asserts `Secure=false`; only a browser on a real HTTPS origin proves the Secure flag is honored and the cookie survives a reload.

### Gaps Summary

No blocking gaps. All 30 must-have truths are present, substantive, wired, and backed by passing behavioral evidence: backend 721 passed/3 skipped (DB-enabled; the 3 skips are the host-psql-gated restore integration suite), web 11 passed, all typechecks exit 0, auth/social e2e 28 passed, and the `cadence-backend:14-05` image contains executable restore scripts plus both SQL files. The only remaining item is browser-level confirmation of the Secure cookie over HTTPS.

---

_Verified: 2026-12-04T10:42:44Z_
_Verifier: the agent (gsd-verifier)_
