---
phase: 14-session-surface-hardening
plan: 01
subsystem: auth
tags: [express, cookies, jwt, csrf, vitest, mobile]

requires: []
provides:
  - "cadence_refresh cookie helpers (set/clear/read) scoped to /api/auth"
  - "COOKIE_SECURE env escape hatch for plain-HTTP LAN installs"
  - "body-vs-cookie refresh response split (mobile pair, web access-only)"
  - "sameSiteRequest CSRF gate on /auth/refresh and /auth/logout"
  - "refresh route free of the IP-keyed auth rate limiter"
  - "mobile logout that actually revokes its refresh token"
affects: [14-02, e2e-auth-helpers]

actuals:
  tokens: 6100
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "One cookie options builder shared by set and clear so Path/flags cannot diverge"
    - "Response shape keys on how the refresh token was presented (body = mobile, cookie = web)"
    - "Pure origin predicate unit-tested because env.CORS_ORIGIN is parsed once at import"

key-files:
  created:
    - packages/backend/src/lib/cookies.ts
    - packages/backend/src/middleware/csrf.middleware.ts
    - packages/backend/src/tests/auth-cookie.test.ts
  modified:
    - packages/backend/src/config/env.ts
    - packages/backend/src/config/schemas.ts
    - packages/backend/src/routes/auth.routes.ts
    - packages/backend/src/controllers/auth.controller.ts
    - packages/backend/src/tests/auth.test.ts
    - packages/backend/src/tests/validation.test.ts
    - packages/mobile/src/api/auth.ts
    - docs/CONFIGURATION.md

key-decisions:
  - "Cookie is httpOnly, SameSite=Lax, Path=/api/auth, Max-Age=604800; clear repeats the same attributes"
  - "Secure follows COOKIE_SECURE when set, else NODE_ENV === 'production'; never derived from req.secure"
  - "Refresh/logout bodies are optional objects so a cookie-only web client can post {} or nothing"
  - "Cookie-mode refresh omits refreshToken from the JSON body; body-mode keeps the rotated pair for mobile"
  - "/auth/refresh has no authRateLimit because it is the web bootstrap call; login/register keep theirs"
  - "CSRF gate only on /refresh and /logout; no CORS/credentials change, no new dependency"

patterns-established:
  - "Read the refresh token as req.body?.refreshToken ?? readRefreshCookie(req.headers.cookie)"
  - "Throw AppError(401, INVALID_REFRESH_TOKEN) before any service call when neither credential exists"

requirements-completed: [SEC-01]

coverage:
  - id: D1
    description: "Login and register set the httpOnly SameSite=Lax refresh cookie scoped to /api/auth while keeping the full token pair in the body"
    requirement: SEC-01
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/auth-cookie.test.ts#sets the httpOnly refresh cookie on login"
        status: pass
      - kind: unit
        ref: "packages/backend/src/tests/auth-cookie.test.ts#sets the refresh cookie on register"
        status: pass
    human_judgment: false
  - id: D2
    description: "Body-token refresh rotates the cookie and returns the pair; cookie-only refresh returns access token + user and no refresh token"
    requirement: SEC-01
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/auth-cookie.test.ts#rotates the cookie and returns the pair when the token is in the body"
        status: pass
      - kind: unit
        ref: "packages/backend/src/tests/auth-cookie.test.ts#returns only an access token and user when the token came from the cookie"
        status: pass
    human_judgment: false
  - id: D3
    description: "Refresh with neither body nor cookie returns 401 INVALID_REFRESH_TOKEN and sets no cookie"
    requirement: SEC-01
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/auth-cookie.test.ts#returns 401 and no cookie when neither body nor cookie supplies a token"
        status: pass
    human_judgment: false
  - id: D4
    description: "Logout revokes whichever token was presented and always clears the cookie with the same path, even with no credential"
    requirement: SEC-01
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/auth-cookie.test.ts#revokes the cookie token and clears the cookie with the same path"
        status: pass
      - kind: unit
        ref: "packages/backend/src/tests/auth-cookie.test.ts#returns 200 and still clears the cookie without any credential"
        status: pass
    human_judgment: false
  - id: D5
    description: "Cross-site or mismatched-Origin refresh/logout is rejected with 403 CSRF_REJECTED before token processing"
    requirement: SEC-01
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/auth-cookie.test.ts#rejects a cross-site refresh before touching the token"
        status: pass
      - kind: unit
        ref: "packages/backend/src/tests/auth-cookie.test.ts#isOriginAllowed rejects a mismatched concrete origin and allows the match"
        status: pass
    human_judgment: false
  - id: D6
    description: "Eleven consecutive cookie-mode refreshes from one IP all succeed; mobile logout sends its stored refresh token"
    requirement: SEC-01
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/auth-cookie.test.ts#allows eleven consecutive refreshes from one IP"
        status: pass
      - kind: automated_ui
        ref: "npm run typecheck -w packages/mobile (compile-level proof of the logout call change)"
        status: pass
    human_judgment: false

duration: 4min
completed: 2026-12-04
status: complete
plan_head_before: 03bfff25f17ce827828f7c4c496f695b87ef44bb
plan_head_after: 9fa55a0485a89065299f26a9ac8130231cad73a7
---

# Phase 14 Plan 01: httpOnly refresh cookie Summary

**Web refresh credential moved into an httpOnly SameSite=Lax `/api/auth` cookie with a cookie/body response split, a Sec-Fetch-Site CSRF gate, an unthrottled refresh route, and a mobile logout that finally revokes.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-12-04T09:51:32Z
- **Completed:** 2026-12-04T09:54:57Z
- **Tasks:** 3
- **Files modified:** 11

## Accomplishments

- `cadence_refresh` cookie set on login/register/refresh (httpOnly, SameSite=Lax, Path=/api/auth, Max-Age=604800) with one options builder shared by set and clear.
- Refresh response now keys on presentation: body token → rotated `{accessToken, refreshToken, user}` (mobile); cookie token → `{accessToken, user}` only (web).
- `sameSiteRequest` rejects `Sec-Fetch-Site: cross-site` and mismatched concrete `Origin` with 403 `CSRF_REJECTED` before any token work.
- `/auth/refresh` is no longer IP-rate-limited — eleven consecutive refreshes pass — while login/register keep the limiter.
- Mobile logout reads `SecureStore` and posts `{refreshToken}` so the server actually revokes the session.
- `COOKIE_SECURE` env var plus CONFIGURATION.md guidance for HTTPS and same-origin deployments.

## Task Commits

1. **Task 1: End-to-end cookie refresh** - `a7467e4` (feat)
2. **Task 2: CSRF gate, logout clearing, reload-safe refresh** - `f6d74cf` (feat)
3. **Task 3: Mobile logout revocation and operator docs** - `88ed1f2` (fix)
4. **Task 2 follow-up: refresh schema test expectation** - `9fa55a0` (test)

**Plan metadata:** committed separately as `docs(14-01): complete ...`

## Files Created/Modified

- `packages/backend/src/lib/cookies.ts` — cookie name/path, set and clear option builders, header reader.
- `packages/backend/src/middleware/csrf.middleware.ts` — `isOriginAllowed` + `sameSiteRequest`.
- `packages/backend/src/tests/auth-cookie.test.ts` — 12 HTTP/unit tests covering flags, split, clearing, CSRF, reload safety.
- `packages/backend/src/config/env.ts` — optional `COOKIE_SECURE` enum.
- `packages/backend/src/config/schemas.ts` — optional refresh/logout token inside strict objects.
- `packages/backend/src/routes/auth.routes.ts` — CSRF gate on refresh/logout; rate limit removed from refresh.
- `packages/backend/src/controllers/auth.controller.ts` — set/rotate/clear cookie; body-vs-cookie response split.
- `packages/backend/src/tests/auth.test.ts` — refresh-without-token expects 401, logout without token expects 200.
- `packages/backend/src/tests/validation.test.ts` — refresh schema now accepts empty/absent bodies.
- `packages/mobile/src/api/auth.ts` — logout sends the stored refresh token.
- `docs/CONFIGURATION.md` — `COOKIE_SECURE`, HTTPS requirement, same-origin constraint, CSRF/rate-limit note.

## Decisions Made

- Cookie `secure` comes from `COOKIE_SECURE` when present, else `NODE_ENV === 'production'`; `req.secure` is never consulted (no `trust proxy` in this app).
- Cookie mode never returns `refreshToken` in JSON — httpOnly only helps if script cannot read the credential.
- The CSRF middleware is mounted only on the two cookie-authenticated auth endpoints; CORS stays `origin: env.CORS_ORIGIN` with no `credentials: true`.
- Rejected requests are stopped before `validate()` and before any `AuthService` call.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Updated `validation.test.ts` for the new optional refresh body**
- **Found during:** Full-suite run after Task 3
- **Issue:** `validation.test.ts > refreshSchema > rejects missing refresh token` asserted the old mandatory-token contract; the plan intentionally makes `{}` and an absent body valid.
- **Fix:** Replaced it with a test that `refreshSchema.safeParse({})` and `refreshSchema.optional().safeParse(undefined)` both succeed.
- **Files modified:** `packages/backend/src/tests/validation.test.ts`
- **Verification:** Full backend suite green (627 passed, 68 skipped); `tsc --noEmit` clean.
- **Committed in:** `9fa55a0`

---

**Total deviations:** 1 auto-fixed (Rule 1)
**Impact on plan:** Only reconciles an existing test with the intentional schema change. No scope creep.

## Issues Encountered

- Root `package.json` already declared `cookie-parser@^1.4.7` from an older commit (`ee97cd5`). It is unused in source; per the constraint it was neither used nor removed. That stray dependency is worth deleting in a dependency-hygiene pass.

## User Setup Required

None — no external service configuration required. Operators on plain-HTTP LANs should set `COOKIE_SECURE=false` (documented).

## Next Phase Readiness

- Backend cookie surface is complete for the web bootstrap plan (14-02): it can post `{}` to `/auth/refresh`, read `{accessToken, user}`, and call `/auth/logout` with no body.
- E2E helpers still mock only `/auth/login` and `/auth/me`; 14-02 must add `/auth/refresh` before the SPA bootstrap change lands.
- Full backend suite: 627 passed / 68 skipped. `tsc --noEmit` and the mobile typecheck are clean.

---
*Phase: 14-session-surface-hardening*
*Completed: 2026-12-04*

## Self-Check: PASSED
