---
phase: 11-deployment-hardening
reviewed: 2026-12-03T14:25:00Z
depth: standard
files_reviewed: 15
files_reviewed_list:
  - .dockerignore
  - .env.example
  - .github/workflows/ci.yml
  - Dockerfile
  - Dockerfile.web
  - docker-compose.yml
  - docs/CONFIGURATION.md
  - docs/DEPLOYMENT.md
  - docs/DEVELOPMENT.md
  - packages/backend/src/config/env.ts
  - packages/backend/src/db/index.ts
  - packages/backend/src/routes/health.routes.ts
  - packages/backend/src/services/admin.service.ts
  - packages/backend/src/tests/db-pool.test.ts
  - packages/backend/src/tests/health.test.ts
findings:
  critical: 2
  warning: 8
  info: 9
  total: 19
status: issues_found
---

# Phase 11: Code Review Report

**Reviewed:** 2026-12-03T14:25:00Z
**Depth:** standard
**Files Reviewed:** 15
**Status:** issues_found

## Summary

HARD-01 and HARD-02 are genuinely delivered: the four-stage image is backend-only at
runtime, the SPA is built in-image and served from the path `app.ts` resolves, and the
readiness 200/503 contract plus the pool `'error'` listener make the image `HEALTHCHECK`
meaningful. I re-ran `npx vitest run src/tests/health.test.ts src/tests/db-pool.test.ts`
(3 passed), `npx tsc --noEmit` (exit 0), and `docker compose config` (default stack is
`db` + `backend`; `web` only with `--profile dev`; volume target matches
`BACKUP_DIR`) — those claims hold.

The defects are concentrated in the operator-facing seams the phase created or now owns:

1. `.env.example` ships credentials that are **accepted by every guard** (the placeholder
   `JWT_SECRET` is 45 chars and the Zod schema only checks `min(32)`), so the documented
   "template" path yields a stack with a publicly known signing key and DB password.
2. `admin.service.ts` still builds a shell command from `DATABASE_URL` and discards
   stderr, so a password containing `$`/`"` either silently corrupts the dump or executes
   shell — and the failed dump is then listed as a restorable backup.
3. The readiness contract only works for a *refusing* database. There is no connect or
   probe timeout, so a blackholed/overloaded Postgres makes `/api/health` hang instead of
   returning 503.
4. The CI compose-contract step does not assert the two invariants the phase exists to
   protect (`BACKUP_DIR` == volume target, `web` absent by default).

Pre-existing issues in files this phase rewrote are flagged and marked as such; they are
in scope because this phase now owns those files and the docs describe them as hardened.

## Critical Issues

### CR-01: `.env.example` ships working credentials that pass all validation (known JWT signing key)

**File:** `.env.example:11` (also `.env.example:7`, `.env.example:26`)
**Issue:** The template ships
`JWT_SECRET=change-this-to-a-random-string-at-least-32-chars` — 45 characters, so it
satisfies `JWT_SECRET: z.string().min(32)` in `packages/backend/src/config/env.ts:9` and
`${JWT_SECRET:?error}` in `docker-compose.yml:30`. There is no startup guard rejecting
placeholders (verified by grep). The same file ships `DB_PASSWORD=changeme` and
`DATABASE_URL=postgres://cadence:changeme@...`. `docs/DEPLOYMENT.md:111` points operators
at this file as "a template with all supported variables". An operator who copies it gets
a production container signed by a key published in the repository: anyone can mint an
admin JWT and take over the instance. The Quick Deploy sequence avoids this by generating
random values, but nothing fails loudly on the template path.
**Fix:** make the placeholders invalid so startup fails fast instead of booting insecurely:
```dotenv
# .env.example
JWT_SECRET=
DB_PASSWORD=
```
(empty `JWT_SECRET` fails `min(32)` and `${JWT_SECRET:?error}`; empty `DB_PASSWORD` fails
`${DB_PASSWORD:?error}`). Optionally also reject the known literal in the schema:
`z.string().min(32).refine((v) => !v.startsWith('change-this'), 'JWT_SECRET must be changed')`.

### CR-02: OS command injection in `createBackup` via unescaped `DATABASE_URL`

**File:** `packages/backend/src/services/admin.service.ts:60-63`
**Issue:**
```ts
execSync(
  `pg_dump "${env.DATABASE_URL}" > "${filepath}" 2>/dev/null`,
  { timeout: 300_000, stdio: 'ignore' },
);
```
`env.DATABASE_URL` is interpolated into a `/bin/sh` command inside double quotes. Double
quotes do not stop `$(...)`, backticks, or `"` from breaking out, so a DB password
containing `"` or `$(...)` executes arbitrary shell as UID 1001, and a password containing
`$` (very common in generated passwords) is expanded by the shell into a wrong connection
string — `pg_dump` then fails and `2>/dev/null` hides why, leaving an empty file that is
reported as a successful backup. Because the phase now sources the *write path* from
operator env and advertises backups as a supported production feature, this path is worth
blocking on.
**Fix:** never build a shell string; pass the connection string as an argv element and
stream stdout to the file handle:
```ts
import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';

const out = createWriteStream(filepath, { mode: 0o600 });
await new Promise<void>((resolve, reject) => {
  const child = execFile('pg_dump', ['--no-password', env.DATABASE_URL], { timeout: 300_000 }, (err) =>
    err ? reject(err) : resolve(),
  );
  child.stdout!.pipe(out);
});
```

## Warnings

### WR-01: Postgres is published on every host interface (pre-existing, now in a "hardened" stack)

**File:** `docker-compose.yml:9-10`
**Issue:** `ports: - "5432:5432"` binds to `0.0.0.0`. The backend reaches the database over
the Compose network (`db:5432`), and every documented backup/restore/operator command uses
`docker compose exec -T db`, so the published port is not needed by the shipped workflow.
Combined with the `DB_PASSWORD=changeme` default (CR-01) this puts an authenticated-but-
guessable database on the internet on a default deploy. `docs/CONFIGURATION.md:67`
documents the mapping, so this is pre-existing intent, not a regression.
**Fix:** bind to loopback and document the escape hatch:
```yaml
    ports:
      - "127.0.0.1:5432:5432"   # host-only; remove entirely if you never connect from the host
```

### WR-02: Readiness hangs (instead of 503) when Postgres is unreachable-but-not-refusing

**File:** `packages/backend/src/db/index.ts:7-11`, `packages/backend/src/routes/health.routes.ts:10`
**Issue:** The pool has no `connectionTimeoutMillis` (pg default is 0 = wait forever) and
the route has no probe deadline (`await db.execute(sql\`SELECT 1\`)`). The 503 branch only
fires on a fast rejection (ECONNREFUSED). A hung/unresponsive Postgres, a full connection
queue (`max: 20`), or a firewall that drops packets leaves the probe pending indefinitely;
the Docker `HEALTHCHECK` then fails only because Docker kills the `node -e` process at
`--timeout=5s`, and one dangling probe request accumulates per interval inside the server.
**Fix:**
```ts
const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000, // bound the readiness probe
});
```

### WR-03: `execSync(pg_dump)` blocks the entire API for up to 300 s

**File:** `packages/backend/src/services/admin.service.ts:59-63`
**Issue:** `execSync` runs in the request path (`POST /api/admin/backup`), so a large dump
stops the event loop — every request, including `/api/health`, is unserved for the duration.
The code comment says "Run pg_dump in background (fire-and-forget)", which is false; the
docs (`docs/DEPLOYMENT.md:241`) now admit the health check flaps. The API also returns
`{ jobId }` only after the dump has already finished, so `jobId` is meaningless.
**Fix:** use async `execFile`/`spawn` (see CR-02) and return the `jobId` immediately, or
change the contract to await the dump and return its result honestly. Correct the comment.

### WR-04: A failed dump is left on disk and listed as a valid backup

**File:** `packages/backend/src/services/admin.service.ts:56-63`, `:76-93`
**Issue:** The shell redirect creates `filepath` before `pg_dump` starts. If `pg_dump`
fails (bad password, unwritable `BACKUP_DIR`, timeout at 300 s, disk full), the truncated
file stays; `2>/dev/null` discards the reason and `createBackup` returns success only when
the exit code is 0, but `listBackups()` filters purely on filename — so a 0-byte or
half-written `.sql` is presented to the admin as a backup, and a restore from it silently
loses data.
**Fix:** dump to `${filepath}.tmp`, `rename` to the final name only on exit code 0, and
`unlink` the temp file on failure; surface the captured stderr in the error.

### WR-05: `BACKUP_DIR` accepts empty and relative paths

**File:** `packages/backend/src/config/env.ts:14`
**Issue:** `BACKUP_DIR: z.string().default('/var/backups/cadence')` accepts `''` and
`backups`. Compose's `${BACKUP_DIR:-…}` masks the empty case, but a direct `docker run -e
BACKUP_DIR=` (or a Compose file without the fallback) makes `join('', filename)` relative to
`/app` — the backup is written into the container layer, outside the mounted volume, and is
destroyed on the next recreate while the admin UI still lists it.
**Fix:** `BACKUP_DIR: z.string().min(1).startsWith('/', 'BACKUP_DIR must be an absolute path').default('/var/backups/cadence'),`

### WR-06: Cron example writes a backup to a host path that does not exist under the new model

**File:** `docs/DEPLOYMENT.md:257`
**Issue:**
```bash
docker compose exec -T db pg_dump -U cadence cadence > /var/backups/cadence/cadence-backup-$(date +%Y%m%d-%H%M%S).sql
```
The redirect is executed by the **host** shell, but this phase moved backups into the
`cadence_backups` named volume — `/var/backups/cadence` no longer exists on the host (and
needs root to create), so the cron line fails with "No such file or directory" and writes a
0-byte file, or silently produces nothing. The line is also labelled "back up the
PostgreSQL volume directly", which it does not do.
**Fix:** point it at a host directory the operator owns, e.g.
```bash
mkdir -p ./backups
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > "./backups/cadence-backup-$(date +%Y%m%d-%H%M%S).sql"
```

### WR-07: CI compose contract does not assert the invariants the phase exists to protect

**File:** `.github/workflows/ci.yml:199-211`
**Issue:** The step asserts `web.profiles`, `depends_on.db.condition`, absence of
`backend.healthcheck`, and that `volumes.cadence_backups` exists. It does **not** assert
that `services.backend.environment.BACKUP_DIR` equals the volume target, nor that the
default `config --services` excludes `web` — the two properties Plan 11-03 verified by hand
and the exact drift the phase was written to prevent (an override that writes backups into
the container layer). A future edit can break either and CI stays green.
**Fix:** append to the `node -e` block:
```js
const mounts = c.services.backend.volumes || [];
const target = mounts.find((v) => v.source === 'cadence_backups')?.target;
if (target !== c.services.backend.environment.BACKUP_DIR) throw new Error('BACKUP_DIR and volume target diverged');
```
and add a step assertion `docker compose config --services | grep -qx backend && ! docker compose config --services | grep -qx web`.

### WR-08: `DB_PASSWORD` is interpolated into `DATABASE_URL` without URL-encoding

**File:** `docker-compose.yml:29` (docs: `docs/DEPLOYMENT.md:28`)
**Issue:** `DATABASE_URL: postgres://${DB_USER}:${DB_PASSWORD}@db:5432/${DB_NAME}` — a
password containing `@`, `:`, `/`, `#`, `?` or `%` produces an invalid or mis-parsed URI
(e.g. `p@ss` parses the host as `ss@db`). The app then exits at startup with a Zod
`DATABASE_URL` error that does not mention the real cause. Quick Deploy tells operators
`DB_PASSWORD=your-strong-db-password` with no encoding guidance.
**Fix:** document a URL-safe generator in `docs/DEPLOYMENT.md:28` and `.env.example:26`:
`DB_PASSWORD=$(openssl rand -hex 24)` (hex needs no encoding).

## Info

### IN-01: `.dockerignore` negation is dead config and `*.ts` silently drops root `.ts` files
**File:** `.dockerignore:9-10`
**Issue:** Docker's `*.ts` matches root-level files only (which is why the web build still
works), so `!packages/backend/src/**/*.ts` re-includes nothing. It also silently excludes
root `vitest.workspace.ts`. Intent is unclear to the next reader.
**Fix:** replace both lines with an explicit `**/*.ts` if the goal was to trim sources, or
delete the negation and add a comment that only root-level `.ts` files are excluded.

### IN-02: `LOG_DIR` still bypasses the validated env schema
**File:** `packages/backend/src/services/admin.service.ts:11`
**Issue:** `const LOG_DIR = process.env.LOG_DIR || '.'` sits one line below the new
`env.BACKUP_DIR` and contradicts the pattern this phase established (schema is the single
validation boundary, ASVS V5).
**Fix:** add `LOG_DIR: z.string().default('.')` to `env.ts` and read `env.LOG_DIR`.

### IN-03: Dead `try/catch` around `pool.totalCount`
**File:** `packages/backend/src/services/admin.service.ts:33-37`
**Issue:** `Pool.totalCount` is a plain numeric property in `pg` 8; the catch is unreachable
and the comment ("pool might not expose totalCount in all pg versions") is not true for the
pinned major.
**Fix:** `const poolTotalCount = pool.totalCount;`

### IN-04: Readiness is not a schema check
**File:** `packages/backend/src/routes/health.routes.ts:10`
**Issue:** `SELECT 1` proves connectivity only. A fresh stack with an unmigrated database
reports `200/"connected"` while every business endpoint 500s ("relation does not exist").
Docs order the migrate step before startup, so this is mitigated, but the health signal is
weaker than "ready".
**Fix:** if readiness must imply schema, probe a real table (e.g. `SELECT 1 FROM users LIMIT 1`) or compare `drizzle`'s migration ledger; otherwise document the limitation next to the 200 example.

### IN-05: Health response is cacheable
**File:** `packages/backend/src/routes/health.routes.ts:15`
**Issue:** No `Cache-Control` header; a reverse proxy in front of the app (the docs discuss
one) can serve a stale `200` after the database dies.
**Fix:** `res.set('Cache-Control', 'no-store');` before `res.status(...).json(...)`.

### IN-06: Asymmetric assertions in the readiness test
**File:** `packages/backend/src/tests/health.test.ts:38-48`
**Issue:** The 503 case asserts `timestamp`/`uptime`, the 200 case does not, so a regression
that drops them from the healthy body is invisible.
**Fix:** mirror the two `toBeTypeOf` assertions in the 200 case.

### IN-07: Pool test cannot detect a no-op listener
**File:** `packages/backend/src/tests/db-pool.test.ts:5-8`
**Issue:** `listenerCount('error') >= 1` passes for `pool.on('error', () => {})`. The
behaviour the plan wants ("logged via the structured logger and does not throw") is not
asserted.
**Fix:** `pool.emit('error', new Error('boom'))` inside `expect(...).not.toThrow()` with
`vi.spyOn(logger, 'error')` asserted to have been called.

### IN-08: `production-image-smoke` has no `timeout-minutes`
**File:** `.github/workflows/ci.yml:106`
**Issue:** Build + image run + two boot loops + compose resolve on a stock runner; a hung
`docker run` or DNS wait burns the default 6-hour job budget.
**Fix:** `timeout-minutes: 20` under `runs-on`.

### IN-09: Job display name no longer describes its scope
**File:** `.github/workflows/ci.yml:107`
**Issue:** `Production image migration smoke` now builds, inspects, boots, and asserts the
whole image plus the compose contract. The name is deliberately frozen for branch
protection (documented in 11-04), so this is a note, not a defect.
**Fix:** leave as-is; if the check name is ever re-registered, rename to
`Production image smoke`.

---

_Reviewed: 2026-12-03T14:25:00Z_
_Reviewer: the agent (gsd-code-reviewer)_
_Depth: standard_
