# Phase 14: Session & surface hardening — Research

**Researched:** 2026-12-04
**Domain:** Express 5 session/auth cookies, SQL row-visibility rules, Drizzle/Postgres migrations, self-hosted operator scripting
**Confidence:** HIGH on code facts (every claim below was read in this session); MEDIUM on browser/cookie semantics (Express docs + Fetch spec reasoning, no browser run)

> `CONTEXT.md` does not exist for this phase (`.planning/phases/14-session-surface-hardening/` was empty at research time), so there are no locked decisions to copy. Everything below is a recommendation with a stated fallback.

## Summary

Phase 14 is five small, mostly independent changes, but three of them are larger than their one-line requirement text suggests:

1. **SEC-01 is not "add a cookie".** The web client currently bootstraps from `localStorage.accessToken` (`AuthContext.tsx:33-37`) and refreshes only on a 401. Moving the refresh token into a cookie makes `/auth/refresh` the *bootstrap* call, which collides with two existing behaviours: `authRateLimit` allows only **10 attempts per 15 min per IP** on `/refresh` (`auth-rate-limit.ts:6-7`), and every Playwright helper mocks `/auth/login` + `/auth/me` but not `/auth/refresh` (`e2e/helpers/auth.ts:16-27`). Both break if the cookie flip lands unmodified.
2. **SEC-02 is two different problems.** W3 (comment IDOR) is **already half-fixed** — `comment.service.ts:72-88` ships an owner-or-accepted-friend check from commit `fc047af`. W4 (private-club member/email leak) and W5 (`activity_entries` has no `club_id`) are real and untouched.
3. **Both schema fixes belong in one migration**, because a new migration forces a hand-generated ~80 KB `schema.post-0008.json` plus four call-site updates in `migration.integration.test.ts` (`:34-35, :225, :316, :412, :874`). Pay that cost once.

OPS-04's W1 half is a three-line fix (`compose ps -q backend` + `docker inspect` beats `compose config --images | head -n 1`, which is genuinely non-deterministic — verified: `docker compose config --images backend` ignores the positional and prints *both* service images). Its W9 half is **not** "COPY scripts into the image": the scripts orchestrate `docker compose stop/up` and poll a host port, none of which exist inside a one-off container. It requires splitting the apply path so one implementation runs inside the image and two thin entry points call it.

**Primary recommendation:** one migration (0008) carrying both schema changes, cookie mode keyed on *how the refresh token was presented* (body → mobile keeps its token pair; cookie → web gets an access token only), and a `restore-apply.sh` split for W9.

---

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| SEC-01 | Web refresh token in an httpOnly SameSite cookie; access token short-lived | §1 — cookie design, CSRF posture, `CORS_ORIGIN=*` interaction, web/mobile client deltas |
| SEC-02 | Comment, club and feed visibility enforced server-side + tested | §2 — visibility matrix, `club_id` column, private-club gate, email removal |
| SEC-03 | Plan-share idempotency enforced by a unique index | §3 — partial unique index, `onConflictDoNothing`, migration + race test |
| OPS-04 | Deterministic backend image in `upgrade.sh`; restore works container-only | §4 — `compose ps -q` + `docker inspect`; `restore-apply.sh` split |
| LEAN-01 | Orphan routes wired or removed; race-day pacing reaches a surface | §5 — per-route decisions, pacing attach point, W10 edit |
| LEAN-02 | Leaderboard excludes skipped runs; Phase 10 report body matches frontmatter | §2.3, §5.4 |

---

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Refresh-token custody | API / Backend | Browser cookie jar (opaque) | The server mints, rotates and revokes; the browser only stores an opaque httpOnly value |
| Access-token custody | Browser / Client (in-memory) | — | Never persisted; re-derived from `/auth/refresh` on boot |
| CSRF defence on `/auth/*` | API / Backend | Browser SameSite | `SameSite` is the browser half; the `Origin` / `Sec-Fetch-Site` check is the server half |
| Visibility rules | API / Backend | Database (index/predicate support) | Row-level authorisation is a service-layer decision; SQL only supplies the joins |
| Share idempotency | Database / Storage | API / Backend | The unique index is the guarantee; `onConflict` is how the API reads the existing row |
| Image identity recording | Host operator script | Docker daemon | `docker inspect` on the live container is the only authoritative source |
| Restore apply | API/one-off container | Host script (orchestration) | The apply must run in a *separate* container so no live pool holds a lock through `DROP SCHEMA` |

---

## 1. SEC-01 — httpOnly refresh cookie

### 1.1 What exists today

| Fact | Evidence |
|------|----------|
| Access token is a Bearer header; refresh token is an opaque JWT (`sub`, `jti`, HS256, `JWT_REFRESH_EXPIRES_IN` default `7d`) | `auth.middleware.ts:10-13`; `lib/jwt.ts:25-31`; `env.ts:10-11` |
| Refresh is body-only and mandatory | `auth.controller.ts:19-23`; `schemas.ts:14-20`; `routes/auth.routes.ts:13-14` |
| Rotation revokes the presented `jti`; a replayed token revokes **every** token for the user | `auth.service.ts:101-121` |
| Login/register return `{accessToken, refreshToken, user}` | `auth.service.ts:138-170` |
| Web persists both tokens in `localStorage` | `api/client.ts:11-18, 38-39`; `AuthContext.tsx:65-66` |
| Web refreshes only after a `TOKEN_EXPIRED` 401 (single-flight) | `api/client.ts:63-61` (`refreshOnce` at `:54-61`) |
| CORS is `cors({ origin: env.CORS_ORIGIN })` with default `*` and **no** `credentials: true` | `app.ts:19`; `env.ts:13`; `docs/CONFIGURATION.md:180-183` |
| The SPA is served by the backend in production (same origin) and proxied by Vite in dev | `app.ts:54-58`; `web/vite.config.ts:11-16` |
| Mobile keeps its own token pair in `SecureStore` and rotates via the body | `mobile/src/api/client.ts:65-79`; `mobile/src/api/auth.ts:14-23` |

### 1.2 Cookie shape (recommended)

```
name:      cadence_refresh
httpOnly:  true
sameSite:  'lax'
secure:    env.NODE_ENV === 'production'   (see 1.5)
path:      '/api/auth'
maxAge:    7 * 24 * 60 * 60 * 1000          (matches JWT_REFRESH_EXPIRES_IN default)
```

- **`Path=/api/auth`** is the load-bearing choice: the cookie is not attached to any other API call, so a future cookie-authenticated decision cannot leak the token onto every request. `res.clearCookie` must be called with the **same** `path`/`sameSite`/`secure` or the browser keeps the old cookie — Express's `clearCookie` only defaults `path` to `/` and sets `expires` (`[CITED: context7 /expressjs/express — res.clearCookie implementation]`).
- **No `__Host-` prefix.** `__Host-` requires `Secure`, `Path=/` and no `Domain`; `Path=/api/auth` disqualifies it. Using `__Host-cadence_refresh` would force the token onto every request and break plain-HTTP dev. Trade recorded: the prefix's extra guarantees are not worth that blast radius.
- **`SameSite=Lax`, not `Strict`.** For a same-site `fetch()` POST the two are indistinguishable, and `Lax` keeps the cookie usable if a future flow needs a top-level navigation. Nothing in the app links into `/api/auth/*` today.
- `res.cookie` / `res.clearCookie` are core Express (`[CITED: context7 /expressjs/express — res.cookie implementation in lib/response.js]`), so no dependency is needed for *writing* the cookie.

### 1.3 `cookie-parser` — not needed

`cookie-parser` exists only to populate `req.cookies` (`[CITED: context7 /expressjs/express — cookie-parser populates req.cookies]`). Nothing in Express 5 parses `Cookie` for you. But we read exactly one value in exactly two handlers, and the value's alphabet is the JWT alphabet (`[A-Za-z0-9._-]`), so a 6-line reader over `req.headers.cookie` is sufficient and keeps the dependency list unchanged:

```ts
// lib/cookies.ts — new
export const REFRESH_COOKIE = 'cadence_refresh';
export const REFRESH_COOKIE_PATH = '/api/auth';

export function refreshCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.NODE_ENV === 'production',
    path: REFRESH_COOKIE_PATH,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

export function readRefreshCookie(header: string | undefined): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === REFRESH_COOKIE) return part.slice(eq + 1).trim();
  }
  return undefined;
}
```

Rationale for not hand-rolling something riskier: the only escape-free value we accept is a JWT, so no percent-decoding, quoting or duplicate-name policy is needed. If the planner prefers `cookie-parser`, it is a legitimate, widely-used package — but it must clear the Package Legitimacy Gate first (see §6.1).

### 1.4 Body vs cookie — requirement-driven response shape

The requirement must coexist with mobile, which has no browser cookie jar and depends on the rotated token in the response body. The smallest correct split keys on **how the token was presented**:

| Endpoint | Body token present (mobile) | Cookie only (web) |
|----------|-----------------------------|-------------------|
| `POST /auth/login`, `/auth/register` | set cookie anyway; body keeps `{accessToken, refreshToken, user}` | same body, but the web client **ignores** `refreshToken` and never stores it |
| `POST /auth/refresh` | rotate, `Set-Cookie`, body `{accessToken, refreshToken, user}` | rotate, `Set-Cookie`, body `{accessToken, user}` — **no `refreshToken`** |
| `POST /auth/logout` | revoke that `jti` | revoke the cookie's `jti`; always `clearCookie` |

Why the refresh response must omit `refreshToken` in cookie mode: if the SPA can read it, XSS can exfiltrate a 7-day credential and the whole change is cosmetic. Login/register keep it in the body only because mobile needs it and the exposure window is the login POST itself; note this residual risk explicitly and treat "gate on `X-Client: native`" as the stricter one-line follow-up if the user wants it.

**Express 5 body caveat:** `body-parser` 2.x "no longer always initializes `req.body` to `{}`" (`[CITED: context7 /expressjs/express — History.md 5.0.0-beta.1]`), and `validate()` calls `schema.safeParse(req.body)` (`validate.middleware.ts:7`). A body-less cookie refresh therefore 400s today. Smallest fix: mount `validate(refreshSchema.optional())` and `validate(logoutSchema.optional())`, then read `req.body?.refreshToken` in the controller (after `.optional()` passing, `req.body` is `undefined`, so never destructure it directly).

### 1.5 `Secure` behind a proxy, and the LAN escape hatch

`res.cookie` does **not** consult `req.secure`; `secure: true` always emits the `Secure` attribute. There is no `app.set('trust proxy', …)` in this codebase (absent from `app.ts`), so deriving the flag from `req.secure` would be wrong behind a TLS-terminating reverse proxy anyway.

Recommendation: `secure: env.NODE_ENV === 'production'`, documented as "production must be served over HTTPS". **Risk:** a self-hoster running the image on plain HTTP on a LAN gets no cookie (browsers except `localhost` reject `Secure` over `http`), which means the web session silently degrades to "logged out every 15 minutes". Add `COOKIE_SECURE` (boolean, default `NODE_ENV === 'production'`) as an escape hatch, or the requirement makes an existing working deployment worse.

### 1.6 CSRF: no token needed; a `Sec-Fetch-Site` check is the minimum

**Why SameSite + same-site SPA removes the need for a CSRF token:** the access token still travels in `Authorization`, so *no* data endpoint is cookie-authenticated. The cookie authenticates exactly two endpoints — `POST /auth/refresh` and `POST /auth/logout` — and neither mutates user data. The worst case for a forged request is a forced rotation or a forced logout: an annoyance, not a compromise, and the attacker cannot read the response (no `Access-Control-Allow-Credentials`). A CSRF token would protect nothing that `SameSite` does not already protect here.

**Minimum origin check (defence in depth, ~6 lines, in a small middleware on the two routes):**

1. If `Sec-Fetch-Site: cross-site` → `403 CSRF_REJECTED`. Browsers set this on every request; native clients do not.
2. If `Origin` is present **and** `CORS_ORIGIN !== '*'` → require exact match against the configured origin. Browsers send `Origin` on all POSTs, same-origin included, so this is enforceable for browsers.
3. Otherwise (no `Origin`, or `Origin` present with `CORS_ORIGIN='*'`) → allow. Mobile and `curl` send no `Origin`; with `CORS_ORIGIN='*'` the default deployment is same-origin and `SameSite=Lax` still withholds the cookie cross-site.

### 1.7 How `CORS_ORIGIN='*'` interacts

- `cors({ origin: '*' })` emits `Access-Control-Allow-Origin: *` and **no** `Access-Control-Allow-Credentials`; the docs already state "Credentials: not enabled by default" (`docs/CONFIGURATION.md:183`). Consequence: a cross-origin site can never read a credentialed response, and browsers will not attach cookies to a `*` CORS request. The default is therefore *safe by default* for cookie auth.
- Consequence 2: **split-origin deployments break.** If someone serves the SPA from `https://app.example.com` and the API from `https://api.example.com`, cookie auth needs `CORS_ORIGIN=<exact origin>` **and** `credentials: true` **and** `SameSite=None; Secure`. Document this; do not silently support it.
- Consequence 3: this phase must not add `credentials: true` while the default stays `*` — that combination is rejected by browsers and is a common misconfiguration.

### 1.8 Web client deltas

`packages/web/src/api/client.ts`:

- Delete `localStorage` reads/writes for both tokens (`:11-18`, `:38-39`, `:65-66` where used). Hold the access token in a module-level `let accessToken: string | null`.
- `refreshSession()` posts `{}` with **no** body token (`:20-48`) and reads `{accessToken, user}` only.
- `logout` is `api.post('/auth/logout', {})` — the cookie is the credential.
- `clearTokens()` becomes `accessToken = null`.
- Keep the existing single-flight (`:54-61`) and the `auth:logout` event; both are correct and already tested.

`packages/web/src/contexts/AuthContext.tsx`:

- Bootstrap (`:32-48`) changes from "is there a localStorage token?" to "call `/auth/refresh`; on success set user + token; on 401 set user `null`". This is the call that collides with the rate limiter (§1.9).
- `login`/`register` (`:62-76`) stop writing `refreshToken`; the server already set the cookie.
- `logout` (`:78-90`) no longer needs to read a token before posting.

**`authRateLimit` must come off `/refresh`.** It keys on `${req.ip}:${email}` with `MAX_ATTEMPTS = 10` per 15 minutes (`auth-rate-limit.ts:6-7, 19-21`); for `/refresh` the email is empty, so the key is the IP alone. After this change a normal user reloading a page 11 times in 15 minutes is rate-limited at bootstrap and appears logged out. Removing the limiter from `/refresh` is safe: the credential is a signed JWT, not a guessable password.

### 1.9 Other hazards

- **Cross-tab / concurrent rotation → family revocation.** `auth.service.ts:101-109` revokes *all* of the user's tokens on any replay, including the user's mobile session. A shared cookie jar makes this rarer (all tabs see the rotated cookie), but a request already in flight with the old value can still trip it. Accepted risk, or add a short (≤10 s) "previous token still valid" grace. Flag; do not implement silently.
- **Playwright will break.** `e2e/helpers/auth.ts:16-27` routes `/api/auth/login` and `/api/auth/me` only. After SEC-01 the boot sequence calls `/api/auth/refresh`, which no helper mocks → every spec using `setupAuth` fails. The helpers must add a `/auth/refresh` route (returning `{accessToken, user}`) and drop any assertion on `localStorage.refreshToken`.
- **Mobile logout never revokes.** `mobile/src/api/auth.ts:44-52` posts `/auth/logout` with **no** body; `logoutSchema` requires `refreshToken` (`schemas.ts:18-20`), so today the server 400s and the mobile session lives on for 7 days after logout. SEC-01's optional-body change makes the cookie branch run instead and still does nothing for mobile. Fix in the same phase: read the token from `SecureStore` and send it.

---

## 2. SEC-02 — visibility rules

### 2.1 Current state (read this session)

| Surface | Current behaviour | Evidence |
|---------|-------------------|----------|
| Comment list/create | Owner **or** accepted friend. No public-entry path, no club path, no tests | `comment.service.ts:72-88` (landed in `fc047af`); `social.test.ts:1-60` mocks every service, so nothing exercises it |
| `GET /clubs/:id` | Ignores the caller entirely (`_userId`); returns `creator.email` and every member's `email` | `club.service.ts:49-67` |
| `GET /clubs/:id/leaderboard` | Ignores the caller; returns `userEmail: MAX(u.email)` | `club.service.ts:159-188` (email at `:174`) |
| Feed | `club-only` entries from *any* shared club member are visible; entry has no club | `feed.service.ts:27-71` |
| Feed writer | Always writes `privacy: 'public'` — nothing in the repo produces `club-only` or `private` | `workout-log.service.ts:384-390` |
| `activity_entries` | `privacy text ... // 'public' \| 'club-only' \| 'private'`, no `club_id` | `activity-entries.ts:12` |

Two facts worth stating plainly: **W3 is stale** (a friend check already exists — do not re-add it), and **`club-only` currently has no producer**, so adding `club_id` is forward-looking correctness, not a live data fix.

### 2.2 Intended matrix (proposed, needs user confirmation — see Assumptions A1)

**Comments (`GET|POST /workouts/:workoutLogId/comments`)** — allow if *any* of:

1. viewer is the workout owner;
2. viewer and owner have an `accepted` friendship (status quo);
3. the workout has an `activity_entries` row with `privacy='public'` (it is on the viewer's feed, so the comment box in `Feed.tsx:373-410` must work);
4. the workout has a `club-only` entry whose `club_id` is one of the viewer's clubs.

Everything else → `403 FORBIDDEN`. Rationale for (3): the feed renders a comment form on every entry it shows, so an entry visible in the feed must accept comments; today that path 403s, which is the visible inconsistency.

**Clubs:**

| Endpoint | Public club | Private club |
|----------|-------------|--------------|
| `GET /clubs` | listed (status quo, `club.service.ts:33-47`) | listed only to members (status quo) |
| `GET /clubs/:id` | any authenticated user, **emails removed** | member → 200; non-member → **404 `CLUB_NOT_FOUND`** |
| `GET /clubs/:id/leaderboard` | any authenticated user, **`userEmail` removed** | member → 200; non-member → 404 |
| `PUT` / `DELETE` / membership changes | unchanged (`requireAdmin`, `club.service.ts:190-199`) | unchanged |

404 rather than 403 for the non-member case matches the ownership convention already documented in this codebase ("non-owners get the same 404 as a missing plan", `plan.service.ts:538-543`) and does not confirm that a private club id exists.

**Feeds:**

| `privacy` | Visible when |
|-----------|--------------|
| `public` | poster is a friend or shares a club with the viewer (or is the viewer) |
| `club-only` | `club_id IS NOT NULL` **and** viewer is a member of that `club_id` |
| `private` | never (owner sees their own activity via their own surfaces) |

### 2.3 Smallest schema/API change

One additive migration (folded into 0008 with SEC-03):

```sql
ALTER TABLE activity_entries ADD COLUMN club_id uuid REFERENCES clubs(id) ON DELETE SET NULL;
CREATE INDEX activity_entries_club_id_idx ON activity_entries (club_id);
ALTER TABLE activity_entries ADD CONSTRAINT activity_entries_club_only_requires_club
  CHECK (privacy <> 'club-only' OR club_id IS NOT NULL);
```

Drizzle mirror in `activity-entries.ts`:

```ts
clubId: uuid('club_id').references(() => clubs.id, { onDelete: 'set null' }),
```

Then:

- `feed.service.ts:49-71` collapses to one predicate per visible user instead of the current friend/club branch, plus the club-only clause:
  `and(eq(activityEntries.privacy, 'club-only'), isNotNull(activityEntries.clubId), inArray(activityEntries.clubId, myClubIds))`.
- `comment.service.ts` `assertCanView` gains the workout id so it can run one `EXISTS`-style query:
  `public` OR (`club-only` AND `club_id IN (SELECT club_id FROM club_members WHERE user_id = viewer)`).
  Keeping it to one query matters — it runs on every comment read and write.
- `club.service.getById`: select `creator`/`members` without `email`; gate on `isPublic || member`.
- `club.service.getLeaderboard`: drop `userEmail` from the select (the UI never reads it — `ClubDetail.tsx:285, 312` render `m.name` / `entry.userName` only), gate on the same rule, and add the skipped-run exclusion (`and(or(isNull(workoutLogs.outcome), ne(workoutLogs.outcome, 'skipped')))`, mirroring `plan.service.ts:230-235`). **That single predicate is LEAN-02's W7 half.**

**Migration cost:** no backfill needed (zero `club-only` rows exist, and the CHECK would otherwise abort). The real cost is the frozen-manifest workflow in §3.4.

---

## 3. SEC-03 — plan-share unique index

### 3.1 Current behaviour

`plan.service.ts:561-569` does a select-then-insert for the existing paused copy, then inserts at `:575-597`. Two concurrent shares can both miss the select and both insert. `plans` has no unique constraint on `(user_id, shared_from_plan_id)` (`plans.ts:27-34` declares only `user_id` and `shared_from_plan_id` plus a `(userId, updatedAt)` index).

### 3.2 Index

```ts
// plans.ts, inside the table extras
sharedCopyUnique: uniqueIndex('plans_user_shared_from_unique')
  .on(table.userId, table.sharedFromPlanId)
  .where(sql`${table.sharedFromPlanId} IS NOT NULL`),
```

```sql
CREATE UNIQUE INDEX plans_user_shared_from_unique
  ON plans (user_id, shared_from_plan_id)
  WHERE shared_from_plan_id IS NOT NULL;
```

This is exactly the shape already proven in this repo for the same class of problem: `workout_logs_one_log_per_plan_workout` (`workout-logs.ts:38-40`).

### 3.3 Making `onConflict` return the existing copy

Two changes in `share()`:

1. **Drop `status='paused'` from the re-read.** The index does not care about status. Once the recipient resumes the copy, the current re-read (`:562-568`) finds nothing and the narrow-window race becomes a permanent `409`/duplicate attempt.
2. **Replace the insert with a conflict-aware insert:**

```ts
const [newPlan] = await tx.insert(plans).values({ /* unchanged */ })
  .onConflictDoNothing({
    target: [plans.userId, plans.sharedFromPlanId],
    targetWhere: sql`${plans.sharedFromPlanId} IS NOT NULL`,
  })
  .returning();

if (!newPlan) {
  // Another share won the race inside this transaction's snapshot.
  const [winner] = await tx.select({ id: plans.id }).from(plans)
    .where(and(eq(plans.userId, recipient.id), eq(plans.sharedFromPlanId, source.id)))
    .limit(1);
  if (!winner) throw new AppError(409, 'SHARE_CONFLICT', 'This plan is already being shared; try again');
  return winner.id;
}
```

Postgres requires `WHERE` on the conflict target to infer a *partial* unique index (`ON CONFLICT (cols) WHERE predicate`), which is why `targetWhere` is present. Plain `onConflictDoNothing()` with no target also works (it swallows any unique violation) but hides intent — keep the explicit target so a future constraint cannot be masked. **Note the transaction gymnastics:** if the winner committed outside this transaction's snapshot the follow-up select can still miss; in that case the `409` is correct (the client retries and the fast-path select returns the copy). Do not loop inside the transaction.

Keep the fast-path select at `:561-569` — it makes the common case (re-share) one round trip and avoids allocating a plan id.

### 3.4 Migration cost — the part that is bigger than it looks

Adding migration `0008_*` is not just SQL. `migration.integration.test.ts` pins the migrated schema against a frozen manifest:

- `:34-35` reads `schema.post-0007.json`;
- `:225` asserts `Object.keys(actual.tables)).toHaveLength(17)`;
- `:224, :316, :412, :874` all call `schemaDifferences(actual, POST_0007_SCHEMA)`.

So a new migration requires:

1. `npx drizzle-kit generate` → `migrations/0008_*.sql` + `meta/0008_snapshot.json` + a `_journal.json` entry (journal `when` must strictly increase — `migration-files.ts` enforces it, and `0000`/`0001` are hash-frozen).
2. A hand-generated `migrations/schema.post-0008.json` (~80–85 KB, same `formatVersion: 1` shape) captured by running `inspectPublicSchema` against a database migrated to 0008. Precedent and method: `10-01-PLAN.md:167` (disposable PG17 container + small node script). No generator script exists in the repo.
3. Rename/repoint the four `POST_0007_SCHEMA` uses to `POST_0008_SCHEMA`; table count stays **17** (both changes are column/index-only).
4. `schema-manifest.ts:571` asserts the *frozen post-0001* baseline has exactly 13 tables — untouched by this phase.

**Combining both schema changes into one 0008 halves this cost.** Splitting them into 0008 + 0009 doubles it for no benefit.

`migrate.ts` applies under an advisory lock and validates the frozen prefix before connecting, so a failed `CREATE UNIQUE INDEX` (pre-existing duplicates) aborts cleanly — and `upgrade.sh:54-60` already turns that into exit code 5 with the pre-upgrade backup named. Low-likelihood duplicate data would need manual resolution; do not add a destructive dedupe step to the migration.

---

## 4. OPS-04 — deterministic image + container-only restore

### 4.1 W1: deterministic backend image

Current (`upgrade.sh:88-94`):

```bash
image_ref=$(compose config --images backend 2>/dev/null | head -n 1) || image_ref=""
...
image_id=$(docker image inspect --format '{{.Id}}' "$image_ref" 2>/dev/null) || image_id="unknown"
```

**Verified empirically in this repo** (Docker Compose v5.7.0):

```
$ docker compose config --images backend
cadence-backend
postgres:17-alpine          ← the positional is ignored
$ docker compose config --format json | jq -r '.services.backend.image'
null                        ← null because the service declares only `build:`
```

So neither `--images <service>` nor `.services.backend.image` is a deterministic selector: the first does not filter, the second is empty for a build-only service. Adding `jq` to filter `--images` by the derived `{project}-{service}` name would work for build-only services but breaks whenever an operator sets `image:` explicitly.

**Recommended fix — ask the running container, not the Compose model:**

```bash
container_id=$(compose ps -q backend 2>/dev/null | head -n 1) || container_id=""
if [ -z "$container_id" ]; then
  die 8 "could not resolve the running backend container"
fi
image_id=$(docker image inspect --format '{{.Id}}' "$(docker inspect --format '{{.Image}}' "$container_id")") || image_id="unknown"
image_ref=$(docker inspect --format '{{.Config.Image}}' "$container_id" 2>/dev/null) || image_ref=""
```

Why this is right: step 3 has just run `compose up -d --no-deps backend` (`:65`), so a container for exactly that service exists; `compose ps -q backend` is service-scoped (verified: it returned one id here), and `docker inspect {{.Image}}` is the authoritative image id — which is what `.upgrade-state.json` records anyway. No `jq`, no name derivation, no dependency on Compose's rendering order, and it works for both `build:`-only and `image:`-pinned services. Keep `head -n 1` so a scaled-out stack degrades predictably rather than failing on newlines.

**Test impact:** the fake `docker` in `upgrade-script.test.ts:17-64` matches `*"config --images"*` (`:45-48`) and `*"image inspect"*` (`:41-44`). Add a `*"ps -q backend"*` branch printing a fake container id and a `*"inspect"*` branch printing `DIGEST`, then assert `state.image === DIGEST` and that `config --images` is **not** in the argv log. That last assertion is what pins the fix.

### 4.2 W9: restore from a container-only checkout

**The trap:** "copy `scripts/` into the image" does not make the restore work. `scripts/lib/common.sh:5-23` computes `ROOT` as the repo root and `compose()` runs `docker compose -f "$ROOT/docker-compose.yml"`. Inside a one-off container there is no docker CLI, no daemon socket and no `docker-compose.yml`. `restore.sh` additionally needs to `compose stop backend` (`:137`), `compose up -d` (`:29`) and `curl localhost:$PORT/api/health` (`:180`). A `COPY` alone produces a script that fails at its first step.

**The apply must run in a separate container.** If it ran inside the live backend container, the connection pool would hold `ACCESS SHARE` across the `DROP SCHEMA` and the restore would hit `lock_timeout` and roll back — the exact race documented at `restore.sh:130-135` (WR-04) and fixed by stopping the backend first.

**Recommended split (one apply implementation, two entry points):**

| File | Runs where | Responsibility |
|------|-----------|----------------|
| `scripts/restore-apply.sh` **NEW**, copied into the image | one-off container (`docker compose run --rm --no-deps`) | validate (header + completion sentinel), pre-restore `pg_dump` snapshot, `expected_users` from the dump, apply `restore-apply.sql` in one transaction with `lock_timeout`, post-check row count. No docker, no compose, no TTY, no curl. Confirmation via `RESTORE_CONFIRM=<filename>` env, compared exactly. |
| `scripts/restore.sh` (host, repo checkout) | host | argv/`case` checks, `require_docker`, `require_persistent_backup_dir`, typed confirmation, `compose stop backend`, delegate the destructive part to `compose run … /app/scripts/restore-apply.sh`, restart, health poll, migration-ledger hint. |
| `restore.service.ts:7` `RESTORE_SCRIPT` + `admin.controller.ts:32` | — | Emit the **container-only** command, since that is the one that works from any directory: `docker compose run --rm --no-deps -T -e RESTORE_CONFIRM='<file>' --entrypoint sh backend /app/scripts/restore-apply.sh '<file>' && docker compose up -d --no-deps backend` |

Notes that make this land cleanly:

- `scripts/sql/restore-apply.sql` and `terminate-backends.sql` (`restore.sh:143-144`) must also be in the image, at the same relative path, or the in-image script reads them via `${0%/*}/sql/...`.
- Health gating after the restart can use Compose's own contract instead of a host `curl` loop: `docker compose up -d --wait --no-deps backend` (Phase 11 added the healthcheck; `Dockerfile:57-58`).
- Dockerfile: add `COPY --chown=cadence:nodejs scripts ./scripts` in the `runner` stage (`Dockerfile:31-52`) and `RUN chmod -R a+rX /app/scripts && chmod +x /app/scripts/*.sh`. The directory must be readable by UID 1001 (`USER cadence`, `:54`) — it only needs read+execute, not write.
- `upgrade.sh:112, 416` and `docs/DEPLOYMENT.md:241, 285, 299, 315, 416` all quote `./scripts/restore.sh`; the admin-UI example JSON at `docs/DEPLOYMENT.md:299` must change with the constant.
- **`restore-prepare.test.ts:152, :171` assert the exact command string** — they must be updated in the same commit as the constant, otherwise the suite is red for the whole wave.

This is the largest single item in the phase. If the user prefers to defer W9, the LEAN-consistent interim is to keep `./scripts/restore.sh` and correct the docs to say "run from a repo checkout" — that is what `v1.1-MILESTONE-AUDIT.md:48` already records as the known limitation.

---

## 5. LEAN — orphan routes, pacing, W10

### 5.1 Orphan route inventory (verified this session)

| Route | Exists? | Caller | Recommended decision |
|-------|---------|--------|----------------------|
| `GET /plans/:id/progress` | yes — `plan.routes.ts:12`, `plan.controller.ts:20-23`, `plan.service.ts:650+` | **none** (no `api.get` for `/progress` in web or mobile) | **Remove.** Route + controller method + `getProgressStats` + the two route tests at `plan.test.ts:300-330`. It also returns `totalCompletedDistance: null` and derives `weeksElapsed` from `plan.createdAt` — wiring it would mean fixing it first. |
| `GET /plans/:id/revisions` | **no** — no route, no controller handler | n/a | **No action.** This finding in `v1.1-MILESTONE-AUDIT.md:47` is stale; record it as already closed. |
| `PUT /messages/:id/read` | yes — `message.routes.ts:14`, service at `message.service.ts:94-115` | **none** | **Wire.** `Messages.tsx:185-186` renders an `unreadCount` badge and `MessageThread.tsx:265` renders a "Read" receipt; neither can ever change because nothing marks read. Wire in `MessageThread` after the thread loads: `PUT /messages/:id/read` for each inbound message with `readAt === null`. ~6 lines. |
| `DELETE /clubs/:id/members/:userId` | yes — `club.routes.ts:17` | **none** | **Wire the self-leave half.** `ClubDetail` already knows the member list and can get the viewer from `useAuth()`; render "Leave club" when the viewer appears in `club.members`. ~10 lines. Admin removal stays as-is. |
| `PUT /clubs/:id` (update club) | yes — `club.routes.ts:14` | **none** | **Judgement call.** Removing it deletes tested, permission-checked admin behaviour (`social.test.ts:296-312`) for no security gain. Recommend documenting it in `docs/API.md` as admin-only rather than deleting. If strict "wire or remove" is enforced, remove it — but state the trade in the plan. |
| `DELETE /clubs/:id` (delete club) | yes — `club.routes.ts:15` | **none** | Same as above. Without it, a club can never be deleted, so removal also deletes a user capability. |

Note that `plan.test.ts:300-330` mocks `PlanService`, so removing `/progress` also means removing the mock wiring for it — check the `vi.hoisted` block at the top of that file before deleting.

### 5.2 W2 — where race-day pacing would attach

`raceDayPacing` is attached only in `getWithSchedule` (`plan.service.ts:155-196`, set at `:185`), i.e. on `GET /plans/:id`. **No web page calls `GET /plans/:id`** — `Plans.tsx` calls `/plans` (list) and `/plans/:id/projection` (`:806, :1118-1119`), and `WeeklyView.tsx` calls `/workouts/weekly` (`:152`).

Smallest surface: **add `raceDayPacing` to the projection response.** `getProjection` → `buildProjection` (`plan.service.ts:200-261`) already loads the plan with its template and returns `{planId, asOfDate, targetDistanceKm, targetRaceTimeSeconds, targetRaceTime, projection, comparison}`; adding one key is additive and requires no new request from the client. Extract the "derive effective pace → `calculateRacePacing`" block currently inlined at `plan.service.ts:174-190` into a helper used by both call sites (it also keeps the `try/catch` that protects against a malformed legacy pace).

Then render inside/next to `RaceGoalPanel` (`Plans.tsx:794-942`): target pace, negative-split guidance, and the finish split. The full `evenSplits` table (up to 42 km rows) and `nutritionCues` are optional — the interface is `RacePacingGuidance` in `pacing.service.ts:6-24`.

**LEAN alternative:** keep it API-only and add one line to `docs/API.md` + the plan page copy. LEAN-01 accepts either; a compact panel is ~40 lines and is the only path that makes ENG-03's field reachable by a user.

### 5.3 Leaderboard skipped runs (LEAN-02 / W7)

See §2.3: one predicate on `club.service.ts:178-183`. The dashboard, projection and celebrations already exclude skipped runs; copy the same shape (`or(isNull(outcome), ne(outcome, 'skipped'))`). Include `outcome IS NULL` for v0 logs — those have no outcome and must still count.

### 5.4 W10 — Phase 10 report body vs frontmatter

`.planning/milestones/v1.1-phases/10-runner-depth/10-VERIFICATION.md:4` says `status: passed` (with `human_verification_completed` at `:6`), while `:24` says `**Status:** human_needed`. Fix: change line 24 to `passed` — the frontmatter is authoritative and already records the completed human verification. One-line edit.

This file lives under `.planning/milestones/`, which the CI verification gate does **not** scan (it reads `.planning/phases` only — `.github/workflows/ci.yml:42-76`), so the edit is hygiene, not a gate fix.

---

## 6. Tests

### 6.1 Test infrastructure as it stands

| Property | Value |
|----------|-------|
| Framework | vitest 4.1.10 (`packages/backend/vitest.config.ts`) |
| Backend run | `cd packages/backend && npx vitest run` (~10 s, `singleThread: true`) |
| DB-gated pattern | `const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;` — used by 8 test files |
| DB-gated run | `RUN_DB_TESTS=1 DATABASE_URL=… npx vitest run src/tests/<file>.integration.test.ts` |
| Web tests | `packages/web` is a vitest workspace project (`vitest.workspace.ts`), but **CI runs only the backend suite** (`.github/workflows/ci.yml:27`) |
| HTTP tests without a browser | `createServer(app)` + `fetch`, `server.listen(0)` — already the house pattern (`auth.test.ts:49-70`) |
| Cookie inspection | `res.headers.getSetCookie()` — verified available on this Node 22 |

No new npm packages are proposed. **Package Legitimacy Audit: not applicable** (zero new dependencies). If the planner chooses `cookie-parser` instead of the 6-line reader, run `gsd_run query package-legitimacy check --ecosystem npm cookie-parser` first. `jq` must not become a runtime dependency of `upgrade.sh` — §4.1 avoids it deliberately.

### 6.2 SEC-01 tests

`packages/backend/src/tests/auth-cookie.test.ts` (new, **no DB** — mock `AuthService` and `verifyAccessToken` exactly like `auth.test.ts:11-39`; this is a controller/middleware test):

| Test | Assertion |
|------|-----------|
| login sets the cookie | `res.headers.getSetCookie()` contains `cadence_refresh=…` with `HttpOnly`, `SameSite=Lax`, `Path=/api/auth`, `Max-Age=604800` |
| refresh with **body** token | response body has `refreshToken`; `Set-Cookie` present (rotation still sets it) |
| refresh with **cookie only** | `AuthService.refresh` called with the cookie value; body has `accessToken` + `user` and **no** `refreshToken` |
| refresh with no cookie and no body | `401 INVALID_REFRESH_TOKEN`, no `Set-Cookie` |
| logout with cookie | `Set-Cookie` for `cadence_refresh` present with `Max-Age=0` (or `Expires` in the past) and the same `Path` |
| logout with neither | `200` (best-effort) and still clears the cookie |
| `Sec-Fetch-Site: cross-site` | `403 CSRF_REJECTED` |
| `Origin` mismatch with `CORS_ORIGIN` set | `403 CSRF_REJECTED` |
| no `Origin` (mobile/curl) | allowed |

Because `env.NODE_ENV === 'test'`, `secure` is `false`; assert `Secure` presence by unit-testing `refreshCookieOptions()` directly (or by temporarily setting a module-level override — do not mutate `process.env` and re-import, `env.ts` parses once at import).

`packages/web/src/api/client.test.ts` (rewrite, ~4 tests): access token held in memory; refresh posted with no body; `refreshToken` never written to `localStorage`; 401 → single refresh → retry; refresh failure clears memory and dispatches `auth:logout`. The existing file (`:41-116`) is a good template; only the storage assertions change.

### 6.3 SEC-02 tests

`packages/backend/src/tests/visibility.integration.test.ts` (new, **DB-gated** — this matrix is almost entirely SQL predicates, so a mocked `db` proves nothing):

Fixtures: `owner`, `friend` (accepted), `stranger`, `clubMate` (shares club A with owner), `otherClubMember` (club B only), club A (public), club B (private).

| Requirement | Case | Expected |
|-------------|------|----------|
| comments | owner / friend comment | 200/201 |
| comments | stranger on public entry | 201 (this is the new behaviour) |
| comments | stranger on private entry | 403 |
| comments | `clubMate` on club-A `club-only` entry | 201 |
| comments | `otherClubMember` on club-A `club-only` entry | 403 |
| clubs | stranger `GET` private club | 404 |
| clubs | member `GET` private club | 200, and `JSON.stringify(body)` contains **no** `email` |
| clubs | public club `GET` | 200, no `email` anywhere in the payload |
| leaderboard | response | no `userEmail` key |
| leaderboard | skipped run logged this month | not counted (LEAN-02) |
| feed | `club-only` club A entry, viewer in club A | present |
| feed | `club-only` club A entry, viewer in club B only | absent |
| feed | `private` entry | absent for everyone but the owner's own surfaces |

`social.test.ts` mocks all services (`:1-60`) and should be **left alone** — adding assertions there would test mocks.

### 6.4 SEC-03 tests

- `plan-share.test.ts` (mocked `db`, existing file): assert the insert receives `onConflictDoNothing` with the `(userId, sharedFromPlanId)` target, and that when the insert returns `[]` the service re-reads and returns the existing id instead of throwing.
- `packages/backend/src/tests/plan-share-race.integration.test.ts` (new, **DB-gated**): `await Promise.all([share(plan, owner, {recipientEmail}), share(plan, owner, {recipientEmail})])` → both resolve to the **same** plan id, and `select count(*) from plans where user_id = recipient and shared_from_plan_id = source` is `1`. This is the only test that actually proves the index.
- `migration.integration.test.ts` (DB-gated, existing): update to `POST_0008_SCHEMA`; add assertions that `plans_user_shared_from_unique` exists with `predicate` containing `shared_from_plan_id IS NOT NULL`, and that `activity_entries.club_id` exists with the `clubs` FK and the `club-only` CHECK.

### 6.5 OPS-04 tests

- `upgrade-script.test.ts`: fake `docker` gains `ps -q backend` + `inspect` branches; assert `state.image === DIGEST`; assert `argv` does **not** contain `config --images`.
- `restore-script.test.ts`: argv changes from the inline `--single-transaction` call to `compose run … /app/scripts/restore-apply.sh`. Keep asserting stop-before-apply-before-start ordering, the typed confirmation path, and redaction.
- New `restore-apply-script.test.ts` (spawn + fake `docker`/`psql`): validation failures exit 3, empty snapshot exits 4, `RESTORE_CONFIRM` mismatch exits 5, apply failure exits 6, row-count shortfall exits 7, legitimately-empty dump passes (mirror the existing WR-06 case at `restore-script.test.ts:268-279`).
- `restore-prepare.test.ts`: update the two exact-string assertions (`:152`, `:171`).
- **Image-content assertion in CI**, not vitest: extend the existing "Image contents (HARD-01)" step (`.github/workflows/ci.yml:169`) with `docker run --rm --entrypoint sh cadence-backend:ci -c 'test -x /app/scripts/restore.sh && test -x /app/scripts/restore-apply.sh && test -f /app/scripts/sql/restore-apply.sql'`. This is the only honest way to prove the COPY landed.

### 6.6 LEAN tests

- Delete `plan.test.ts:300-330` (`/progress` route tests) with the route.
- `MessageThread` mark-read: no web test runner in CI; verify by `unreadCount` going to 0 in the existing Playwright social spec, or accept manual-only and record it.
- Pacing: extend `plan-service-generation.test.ts:482-510` (already asserts `raceDayPacing` attachment) with one case for `getProjection` returning `raceDayPacing`.

### 6.7 Which are DB-gated

| Suite | Gated |
|-------|-------|
| `auth-cookie.test.ts`, `web client.test.ts`, `upgrade-script`, `restore-script`, `restore-apply-script`, `restore-prepare`, `plan-share` (mocked) | no |
| `visibility.integration`, `plan-share-race.integration`, `migration.integration` | **yes — `RUN_DB_TESTS=1`** |

CI already has a PostgreSQL 17 job that runs the gated suites (`.github/workflows/ci.yml:124-142`); the new DB-gated files must be picked up there (it runs the whole suite under `RUN_DB_TESTS=1`, so no workflow edit is needed — confirm).

---

## 7. Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | vitest 4.1.10 (backend), workspace project for web |
| Config file | `packages/backend/vitest.config.ts`; `vitest.workspace.ts` |
| Quick run | `cd packages/backend && npx vitest run src/tests/<file>.test.ts` |
| Full suite | `cd packages/backend && npx vitest run` |
| DB-gated | `RUN_DB_TESTS=1 DATABASE_URL=… npx vitest run src/tests/<file>.integration.test.ts` |
| Web | `npx vitest run --project web` from repo root (**not in CI today**) |

### Phase Requirements → Test Map

| Req | Behaviour | Type | Automated command | Exists? |
|-----|-----------|------|-------------------|---------|
| SEC-01 | cookie flags + body/cookie mode split | unit (HTTP, mocked service) | `npx vitest run src/tests/auth-cookie.test.ts` | ❌ Wave 0 |
| SEC-01 | web holds no refresh token | unit (stubbed fetch) | `npx vitest run --project web client.test.ts` | ♻️ rewrite |
| SEC-01 | bootstrap refresh survives reload | e2e | `npx playwright test e2e/specs/auth.spec.ts` | ⚠️ helper must gain `/auth/refresh` |
| SEC-02 | comment matrix | integration (DB) | `RUN_DB_TESTS=1 npx vitest run src/tests/visibility.integration.test.ts` | ❌ Wave 0 |
| SEC-02 | private club 404 + no emails | integration (DB) | same file | ❌ Wave 0 |
| SEC-02 | club-only feed scoping | integration (DB) | same file | ❌ Wave 0 |
| SEC-03 | partial unique index present | integration (DB) | `RUN_DB_TESTS=1 npx vitest run src/tests/migration.integration.test.ts` | ♻️ update to post-0008 |
| SEC-03 | concurrent share → one copy | integration (DB) | `RUN_DB_TESTS=1 npx vitest run src/tests/plan-share-race.integration.test.ts` | ❌ Wave 0 |
| SEC-03 | conflict-aware insert | unit (mocked db) | `npx vitest run src/tests/plan-share.test.ts` | ♻️ extend |
| OPS-04 | image id from the running container | unit (spawn + fake docker) | `npx vitest run src/tests/upgrade-script.test.ts` | ♻️ update fake |
| OPS-04 | apply runs from the image | unit (spawn + fake docker) | `npx vitest run src/tests/restore-apply-script.test.ts` | ❌ Wave 0 |
| OPS-04 | scripts present in the image | CI command | `docker run --rm cadence-backend:ci test -x /app/scripts/restore-apply.sh` | ❌ new CI step |
| LEAN-01 | `/progress` gone | unit | `npx vitest run src/tests/plan.test.ts` | ♻️ delete cases |
| LEAN-01 | pacing reaches the projection payload | unit | `npx vitest run src/tests/plan-service-generation.test.ts` | ♻️ extend |
| LEAN-02 | skipped runs excluded | integration (DB) | `visibility.integration.test.ts` | ❌ Wave 0 |
| LEAN-02 | W10 body matches frontmatter | read/grep | manual one-line edit | ✅ |

### Sampling Rate

- Per task commit: targeted file above.
- Per wave merge: `cd packages/backend && npx vitest run` + `npm run typecheck -w packages/backend` + `npm run typecheck -w packages/mobile` + `cd packages/web && npx tsc -b`.
- Phase gate: full backend suite green, DB-gated suite green under `RUN_DB_TESTS=1`, production image build + content assertion green, `migration-matrix` job green (it will catch a wrong `schema.post-0008.json`).

### Wave 0 Gaps

- [ ] `src/tests/auth-cookie.test.ts`
- [ ] `src/tests/visibility.integration.test.ts` (DB-gated)
- [ ] `src/tests/plan-share-race.integration.test.ts` (DB-gated)
- [ ] `src/tests/restore-apply-script.test.ts`
- [ ] `migrations/schema.post-0008.json` (generated, ~80 KB)
- [ ] `packages/web/src/api/client.test.ts` rewrite
- [ ] `e2e/helpers/auth.ts` — add the `/api/auth/refresh` route
- [ ] CI: image-content step for `/app/scripts/*`

---

## 8. Security Domain

`security_enforcement` is not set to `false` in `.planning/config.json`, so this section applies.

### Applicable ASVS categories

| ASVS | Applies | Standard control |
|------|---------|------------------|
| V2 Authentication | yes | Existing bcrypt/`jose` flow; cookie custody change only (`jose` already used, do not hand-roll) |
| V3 Session Management | **yes — this phase** | httpOnly + `SameSite`, rotation on use, server-side revocation table, family revocation on replay (`auth.service.ts:101-121`) |
| V4 Access Control | **yes — this phase** | Service-layer ownership checks; 404-not-403 for private resources |
| V5 Input Validation | yes | `zod` schemas (`config/schemas.ts`); note the `.optional()` change to refresh/logout keeps type safety while allowing body-less requests |
| V6 Cryptography | no new | Token signing stays in `lib/jwt.ts`; the cookie carries an already-signed value |

### Threat patterns for this stack

| Pattern | STRIDE | Mitigation |
|---------|--------|-----------|
| IDOR on comment/club reads (W3/W4) | Information disclosure | §2 matrix; DB-gated tests |
| CSRF on cookie-auth endpoints | Spoofing | `SameSite=Lax` + `Sec-Fetch-Site`/`Origin` check; no token needed because no data endpoint is cookie-authenticated |
| Refresh-token theft via XSS | Information disclosure | httpOnly; refresh response omits `refreshToken` in cookie mode |
| Token replay / family reuse | Spoofing | Existing rotation + family revocation; cross-tab race accepted and documented |
| Duplicate shared copies (race) | Tampering | Partial unique index (§3) |
| Shell injection in the prepared restore command | Tampering | `shellQuote` already exists (`restore.service.ts:17-19`); the new command must keep every filename quoted and add `RESTORE_CONFIRM` as an env, not as interpolated shell |
| Container-only operator running stale scripts | Tampering | Scripts ship in the image and are version-coupled to the image |

---

## 9. Common Pitfalls

### Pitfall 1: `/auth/refresh` rate limit turns page reloads into logouts
**What:** boot-time refresh consumes the IP-keyed 10-per-15-min budget; the 11th reload appears logged out.
**Avoid:** remove `authRateLimit` from `/refresh` (keep it on login/register).
**Detect:** `auth-rate-limit.test.ts` gains a case proving `/refresh` is not limited.

### Pitfall 2: `req.body` is `undefined` for a body-less POST in Express 5
**What:** `validate(refreshSchema)` fails a body-less cookie refresh with `400 VALIDATION_ERROR`.
**Avoid:** `refreshSchema.optional()` / `logoutSchema.optional()`; read via `req.body?.refreshToken`.
**Detect:** the "refresh with cookie only" test.

### Pitfall 3: `clearCookie` with the wrong `path` leaves a live cookie
**What:** browser keeps the old cookie because `Path=/` ≠ `Path=/api/auth`.
**Avoid:** one exported options object used by both `cookie()` and `clearCookie()`.
**Detect:** assert the logout `Set-Cookie` carries `Path=/api/auth`.

### Pitfall 4: partial-unique-index inference needs the predicate
**What:** `ON CONFLICT (user_id, shared_from_plan_id)` does not infer a partial index without `WHERE`; Postgres raises `there is no unique or exclusion constraint matching the ON CONFLICT specification`.
**Avoid:** `targetWhere: sql\`shared_from_plan_id IS NOT NULL\``.
**Detect:** DB-gated race test.

### Pitfall 5: `status='paused'` in the share re-read
**What:** once a recipient resumes the copy, re-share either duplicates (pre-index) or 409s (post-index).
**Avoid:** drop the status filter (§3.3).

### Pitfall 6: e2e helpers assume the old boot path
**What:** all `setupAuth` specs fail once bootstrap calls `/auth/refresh`.
**Avoid:** add the route to `e2e/helpers/auth.ts` in the same wave as the client change.

### Pitfall 7: a `Secure` cookie silently disappears on plain-HTTP LAN installs
**What:** users "log out" every 15 minutes; no error anywhere.
**Avoid:** `COOKIE_SECURE` override + a line in `docs/CONFIGURATION.md`.
**Detect:** documented; not automatable without a browser.

### Pitfall 8: copying `scripts/` without splitting the apply
**What:** the in-container script dies at `docker compose stop`.
**Avoid:** §4.2 split.

### Pitfall 9: forgetting `schema.post-0008.json`
**What:** `migration-matrix` fails at `schemaDifferences(actual, POST_0007_SCHEMA)`.
**Avoid:** generate the manifest in the same wave as the migration.

### Pitfall 10: `outcome IS NULL` in the leaderboard filter
**What:** v0 workout logs have `outcome` NULL (`workout-logs.ts:17-18`); `ne(outcome,'skipped')` alone drops them and zeroes the leaderboard for legacy users.
**Avoid:** `or(isNull(outcome), ne(outcome, 'skipped'))`.

---

## 10. State of the Art

| Old approach | Current approach | When changed | Impact |
|--------------|------------------|--------------|--------|
| Refresh token in `localStorage` | httpOnly cookie + in-memory access token | this phase | XSS can no longer exfiltrate a 7-day credential; every reload costs one refresh round-trip |
| `compose config --images \| head -n 1` | `compose ps -q <svc>` + `docker inspect {{.Image}}` | this phase | Deterministic across Compose versions and `build:`-vs-`image:` services |
| select-then-insert idempotency | partial unique index + `ON CONFLICT DO NOTHING` | this phase | Correct under concurrency, not just in the common case |

**Deprecated/outdated in this repo:** the stale audit items W3 (partially fixed in `fc047af`) and the `/plans/:id/revisions` route (never existed). Do not implement from the audit text alone.

---

## 11. Assumptions Log

| # | Claim | Section | Risk if wrong |
|---|-------|---------|---------------|
| A1 | The intended comment matrix includes "public feed entry → anyone may comment" and "club-only entry → members of that club may comment" | §2.2 | If the user wants comments restricted to owner+friends only, SEC-02 shrinks to dropping emails from club responses plus tests — a much smaller phase |
| A2 | `club-only` remains a supported privacy value even though nothing produces it | §2.3 | If it should be dropped, skip the column and delete the club-only branch — but W5 stays open |
| A3 | `Secure` in production with a `COOKIE_SECURE` escape hatch is acceptable | §1.5 | If every supported deployment is HTTPS-only, drop the env var; if LAN HTTP is a target, the escape hatch is mandatory |
| A4 | A refresh token in the **login** response body is acceptable residual exposure | §1.4 | Strictest alternative: gate on `X-Client: native` |
| A5 | Removing the `/refresh` rate limit is acceptable | §1.8 | If not, raise the limit and key by IP only for `/refresh` — but the bootstrap storm remains a risk |
| A6 | Admin club endpoints may be documented rather than deleted | §5.1 | If strict "wire or remove" is required, deletion also deletes tested capability; must be stated in the plan |
| A7 | Cross-tab family revocation is an accepted risk (no grace window) | §1.9 | Users can be logged out on all devices by a tab race |
| A8 | Both schema changes ship as one migration 0008 | §3.4 | Two migrations double the frozen-manifest work |

---

## 12. Open Questions

1. **Does `RUN_DB_TESTS=1` in CI run the whole suite or a named file list?**
   What we know: the job at `.github/workflows/ci.yml:124-142` installs PostgreSQL 17 and runs gated suites; the local invocation in `12-VALIDATION.md:26` names a single file.
   Unclear: whether new `*.integration.test.ts` files are picked up automatically.
   Recommendation: read the job body before planning the Wave 0 file list; if it names files, add the two new ones.

2. **Should the web `refresh` response include `user`?**
   `AuthService.refresh` already returns it (`auth.service.ts:165-169`), so including it removes a `/auth/me` round-trip on boot. Recommendation: include it.

3. **Browser behaviour for `Secure` on `http://localhost`**
   Chrome treats `http://localhost` as a secure context and accepts `Secure` cookies; other browsers vary. Recommendation: keep `secure: NODE_ENV === 'production'` so dev and e2e are unaffected regardless.

---

## 13. Sources

### Primary (HIGH)
- Read in this session: `packages/backend/src/{app.ts, routes/auth.routes.ts, controllers/auth.controller.ts, services/auth.service.ts, middleware/{auth,validate,error,auth-rate-limit}.middleware.ts, config/{env,schemas}.ts, lib/jwt.ts}`
- Read in this session: `services/{comment,club,feed,plan,restore,workout-log,message,pacing}.service.ts`, `db/schema/{activity-entries,clubs,club-members,plans,workout-logs,workout-comments,refresh-tokens}.ts`, `db/{migration-files,schema-manifest}.ts`
- Read in this session: `packages/web/src/{api/client.ts, api/client.test.ts, contexts/AuthContext.tsx, pages/{Plans,Clubs,ClubDetail,Feed,WeeklyView}.tsx}`, `packages/mobile/src/api/{client,auth}.ts`
- Read in this session: `scripts/{upgrade.sh, restore.sh, lib/common.sh}`, `Dockerfile`, `docker-compose.yml`, `packages/backend/package.json`, `migrations/meta/_journal.json`
- Read in this session: `tests/{auth,upgrade-script,restore-script,restore-prepare,plan-share,social,migration.integration,setup}.ts`, `.github/workflows/ci.yml`, `e2e/helpers/auth.ts`, `docs/CONFIGURATION.md`
- Empirical: `docker compose config --images backend`, `docker compose config --format json`, `docker compose ps -q backend`, `node -e "Headers.getSetCookie"` — all run in this repo on 2026-12-04

### Secondary (MEDIUM)
- `[CITED: context7 /expressjs/express]` — `res.cookie` / `res.clearCookie` implementations and option table; `cookie-parser` is what populates `req.cookies`; body-parser 2.x no longer defaults `req.body` to `{}`

### Tertiary (LOW)
- Browser `Secure`-on-`localhost` behaviour across engines (Open Question 3) — not exercised in a browser this session

---

## 14. Metadata

**Confidence breakdown:**
- Standard stack (Express 5 cookie API, Drizzle `onConflict`, Compose CLI): **HIGH** — verified in-repo and from library docs
- Architecture (cookie split, restore script split, migration manifest cost): **HIGH** on the code facts, **MEDIUM** on the chosen shapes (they are recommendations, not locked decisions)
- Pitfalls: **HIGH** — every listed pitfall traces to a line read this session; the browser-only items (Pitfall 7, cross-tab race) are MEDIUM
- Visibility matrix: **MEDIUM** — the current behaviour is verified, the intended matrix is A1 and needs confirmation

**Research date:** 2026-12-04
**Valid until:** ~30 days for the code facts; re-check `auth.service.ts` / `migrations/` if either changes before planning.

## RESEARCH COMPLETE
