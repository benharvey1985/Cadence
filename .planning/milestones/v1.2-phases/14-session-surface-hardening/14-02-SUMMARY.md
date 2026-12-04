---
phase: 14-session-surface-hardening
plan: 02
subsystem: auth
tags: [react, fetch, cookies, httponly, playwright, vitest, e2e]

requires:
  - phase: 14
    plan: 01
    provides: "cookie-mode /auth/refresh (access token + user, no refresh token) and optional refresh/logout bodies"
provides:
  - "Web API client with a module-level access token and exported setAccessToken"
  - "Cookie-mode refresh that posts an empty body with credentials include and persists nothing"
  - "AuthContext bootstrap via /auth/refresh; login/register/logout never read or write a refresh token"
  - "Playwright helpers that mock /api/auth/refresh, plus a reload test proving cookie bootstrap"
affects: [14-04, 14-06, e2e-suite]

actuals:
  tokens: 5370
  tasks: 2
  commits: 2
  plan_head_before: 89b069dd0ea517b5e80fe64f0dfb67f30d13bf22
  plan_head_after: 1a02efdbf5313224e38cdf2f0725721ad06ef5dd

tech-stack:
  added: []
  patterns:
    - "Access token is module state; the only credential on disk is an httpOnly cookie the server sets"
    - "A boot-time refresh result must not overwrite a session established after mount"
    - "E2E auth helpers mirror the cookie-mode response shape (accessToken + user, no refreshToken)"

key-files:
  created: []
  modified:
    - packages/web/src/api/client.ts
    - packages/web/src/api/client.test.ts
    - packages/web/src/contexts/AuthContext.tsx
    - e2e/helpers/auth.ts
    - e2e/helpers/mock-data.ts
    - e2e/specs/auth.spec.ts

key-decisions:
  - "Refresh uses credentials: 'include' so the same code works same-origin today and with an explicit CORS origin later"
  - "refreshSession requires only accessToken in the response; refreshToken is never read, so XSS has nothing to steal"
  - "Bootstrap treats any refresh rejection as signed-out and still clears isLoading, so ProtectedRoute resolves"
  - "A sessionEstablished ref lets login/register win over a slow boot refresh instead of being signed out by it"
  - "Register's stale e2e assertion was corrected to /plans (its real redirect) and now mocks refresh/plans to avoid a real-backend 401"

patterns-established:
  - "Bootstrapping auth is a normal api.post('/auth/refresh', {}) through the shared client, not a bare fetch"
  - "Playwright setup helpers register the refresh route before goto so protected pages boot authenticated"

requirements-completed: [SEC-01]

coverage:
  - id: D1
    description: "The web client keeps the access token in memory, refreshes with an empty cookie-mode body, retries once, keeps single-flight, and never touches localStorage"
    requirement: SEC-01
    verification:
      - kind: unit
        ref: "packages/web/src/api/client.test.ts#refreshes once with an empty cookie-mode body, retries with the new token, and stores nothing"
        status: pass
      - kind: unit
        ref: "packages/web/src/api/client.test.ts#clears the in-memory token and signals logout when the refresh fails"
        status: pass
      - kind: unit
        ref: "packages/web/src/api/client.test.ts#shares one refresh between concurrent 401s"
        status: pass
    human_judgment: false
  - id: D2
    description: "AuthContext boots from the httpOnly refresh cookie, and login/register/logout use the cookie-mode contract without a refresh token in the body"
    requirement: SEC-01
    verification:
      - kind: e2e
        ref: "e2e/specs/auth.spec.ts#reload keeps the session through the refresh cookie"
        status: pass
      - kind: e2e
        ref: "e2e/specs/auth.spec.ts#successful login redirects to dashboard"
        status: pass
      - kind: e2e
        ref: "e2e/specs/auth.spec.ts#logout redirects to login"
        status: pass
    human_judgment: false
  - id: D3
    description: "Playwright auth helpers mock /api/auth/refresh for every authenticated spec and no longer seed localStorage"
    requirement: SEC-01
    verification:
      - kind: e2e
        ref: "npx playwright test e2e/specs/auth.spec.ts --reporter=line (13 passed)"
        status: pass
      - kind: e2e
        ref: "e2e/specs/auth.spec.ts#authenticated user sees nav bar with links"
        status: pass
      - kind: e2e
        ref: "e2e/specs/auth.spec.ts#admin user sees Admin link in nav"
        status: pass
    human_judgment: false

duration: 12min
completed: 2026-12-04
status: complete
---

# Phase 14 Plan 02: Web cookie-mode session Summary

**Web SPA now holds its access token only in memory and boots every page from the httpOnly refresh cookie; Playwright specs authenticate through a mocked `/auth/refresh` instead of seeded localStorage.**

## Performance

- **Duration:** 12 min
- **Started:** 2026-12-04T10:12:59Z
- **Completed:** 2026-12-04T10:25:26Z
- **Tasks:** 2
- **Files modified:** 6 (+ `deferred-items.md`)

## Accomplishments

- `packages/web/src/api/client.ts` has no `localStorage` at all: a module-level `accessToken` is the only copy, `setAccessToken` is exported, refresh posts `{}` with `credentials: 'include'`, and the existing single-flight + one-retry behaviour is intact.
- `AuthContext` bootstraps by calling `/auth/refresh`; login/register install the returned token and user; logout posts `{}` (the cookie is the credential) and clears memory.
- Client tests prove Bearer headers, empty-body refresh, no storage calls, failure clears + dispatches `auth:logout`, and concurrent 401s share one refresh.
- E2E helpers mock `/api/auth/refresh` in both setup paths, the login mock returns `accessToken`, and a new reload test proves the session survives `page.reload()` via the cookie.
- Full targeted verification: web client 3/3, web typecheck clean, `auth.spec.ts` 13/13; backend suite unchanged at 640 passed / 70 skipped and web vitest at 11 passed.

## Task Commits

Each task was committed atomically:

1. **Task 1: Web session end-to-end — cookie refresh on boot, in-memory Bearer token, no storage** — `90dcf41` (feat)
2. **Task 2: Playwright auth helpers and specs boot through /auth/refresh** — `1a02efd` (test)

**Plan metadata:** see the docs commit that carries this SUMMARY (plus STATE/ROADMAP).

## Files Created/Modified

- `packages/web/src/api/client.ts` — in-memory token, cookie-mode refresh, exported setter
- `packages/web/src/api/client.test.ts` — rewritten around memory + empty-body refresh + no storage
- `packages/web/src/contexts/AuthContext.tsx` — refresh bootstrap, cookie-mode login/register/logout, late-bootstrap guard
- `e2e/helpers/auth.ts` — refresh route in `setupAuth` / `setupAuthenticatedPage`; localStorage seed removed
- `e2e/helpers/mock-data.ts` — login mock includes `accessToken`; new `createMockRefreshResponse`
- `e2e/specs/auth.spec.ts` — authenticated specs through the refresh mock; reload test added

## Decisions Made

- `credentials: 'include'` on the refresh fetch (user constraint) rather than the plan's looser "same-origin"; same-origin requests are unaffected and an explicitly configured cross-origin deployment keeps working.
- `refreshSession` validates only `accessToken`; the refresh token is never in the web response, so no client code can persist it.
- Added a `sessionEstablished` ref so a slow boot refresh cannot clobber a login/register that finished first (see deviation 1).
- Kept the `/auth/me` mocks in the helpers as harmless leftovers; nothing in the new boot path calls them.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] A late bootstrap refresh signed out a fresh login/register**
- **Found during:** Task 2 (running `auth.spec.ts`)
- **Issue:** Bootstrap always calls `/auth/refresh`. In e2e the real backend rejects the fake token, so a slow 401 could resolve after `register()` set the user and clear it again, redirecting `/plans` → `/login`.
- **Fix:** Track `sessionEstablished` in a ref; login/register set it, and the bootstrap `then`/`catch` ignore their result once it is set.
- **Files modified:** `packages/web/src/contexts/AuthContext.tsx`
- **Verification:** `auth.spec.ts` 13/13, including the new reload test and the register flow.
- **Committed in:** `1a02efd`

**2. [Rule 1 - Bug] The register e2e test asserted the wrong route and tripped a real-backend 401**
- **Found during:** Task 2 (`register succeeds and redirects to dashboard`)
- **Issue:** `Register.tsx` navigates to `/plans`, not `/dashboard`. The test also left `/api/plans` unmocked; the live backend on :3000 rejected the mock Bearer token with `TOKEN_EXPIRED`, triggering refresh-failure logout. (Browsers had never been installed, so this spec had not run in this environment.)
- **Fix:** Assert `/plans`, mock `/api/auth/refresh` and `/api/plans*` for the test, and rename it.
- **Files modified:** `e2e/specs/auth.spec.ts`
- **Verification:** `npx playwright test e2e/specs/auth.spec.ts --reporter=line` → 13 passed.
- **Committed in:** `1a02efd`

**3. [Rule 3 - Blocking] Playwright browsers were not installed**
- **Found during:** Task 2 verification
- **Issue:** `chrome-headless-shell` was missing from `~/Library/Caches/ms-playwright`, so every test failed at launch.
- **Fix:** Ran `npx playwright install chromium` (pinned Playwright 1.61.1 binaries). No package or dependency was added.
- **Committed in:** not a repo change (machine-local browser cache).

**4. [Rule 3 - Blocking] The plan's `--project web` vitest filter matches no project**
- **Found during:** Task 1 verification
- **Issue:** `npx vitest run --project web …` exits with `No projects matched the filter "web"`; the workspace project is resolved by path, not that name.
- **Fix:** Used the equivalent `npx vitest run packages/web/src/api/client.test.ts` (and `packages/web/src` for the whole web suite).
- **Committed in:** not a repo change.

**5. [Config] Enabled commits on the protected default branch**
- **Found during:** pre-commit guard
- **Issue:** The orchestrator directed sequential execution on `main`, and every prior phase commit is on `main`, but `git.allow_default_branch_commits` was unset.
- **Fix:** Set `git.allow_default_branch_commits: true` in `.planning/config.json` via `gsd_run query config-set` (the documented override).
- **Committed in:** plan metadata commit.

---

**Total deviations:** 2 auto-fixed bugs, 2 blocking-environment adaptations, 1 config override.
**Impact on plan:** The two fixes are required for a correct boot path and a green auth suite; no feature scope was added.

## Issues Encountered

- **Pre-existing e2e failures outside this plan** (full suite: 53 passed, 4 failed): `weekly.spec.ts` (×3) crashes on a stale `createMockWeeklyData` shape — `formatWorkoutType(undefined)` — which also removes the nav and breaks `navigation.spec.ts`; `admin.spec.ts` still expects `/toggle-active` while the UI calls `/disable`. Recorded in `.planning/phases/14-session-surface-hardening/deferred-items.md`; not fixed here.
- A real backend is running on `localhost:3000`, so unmocked e2e calls can return real 401s; auth specs now mock every endpoint they touch.

## User Setup Required

None — no external service configuration required. (Browser binaries are machine-local: `npx playwright install chromium` if this machine is rebuilt.)

## Next Phase Readiness

- SEC-01 is fully enforced on both sides: server cookie (14-01) + client memory-only token (this plan).
- Any remaining web page that assumed `localStorage.accessToken` would now fail loudly; a repo-wide grep shows none.
- 14-04/14-06 can rely on `setupAuthenticatedPage` mocking refresh for every authenticated spec.

---
*Phase: 14-session-surface-hardening*
*Completed: 2026-12-04*

## Self-Check: PASSED

- Files verified: `client.ts`, `client.test.ts`, `AuthContext.tsx`, `e2e/helpers/auth.ts`, `e2e/helpers/mock-data.ts`, `e2e/specs/auth.spec.ts`, `14-02-SUMMARY.md`
- Commits verified: `90dcf41`, `1a02efd`
