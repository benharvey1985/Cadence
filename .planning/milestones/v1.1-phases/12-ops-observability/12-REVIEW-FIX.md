---
phase: 12
fixed_at: 2026-12-03T19:49:00Z
review_path: .planning/phases/12-ops-observability/12-REVIEW.md
iteration: 1
findings_in_scope: 9
fixed: 9
skipped: 0
status: all_fixed
---

# Phase 12: Code Review Fix Report

**Fixed at:** 2026-12-03T19:49:00Z
**Source review:** `.planning/phases/12-ops-observability/12-REVIEW.md`
**Iteration:** 1

**Summary:**
- Findings in scope: 9 (3 critical + 6 warning; the 8 Info findings were out of scope)
- Fixed: 9
- Skipped: 0

## Fixed Issues

### CR-01: Rotation failure crashes the process and permanently stops file logging

**Files modified:** `packages/backend/src/lib/rotating-file-stream.ts`, `packages/backend/src/lib/logger.ts`, `packages/backend/src/tests/rotating-file-stream.test.ts`
**Commit:** `2ef55b0`
**Applied fix:** `_write` no longer reports errors (a reported error is what pino's multistream turns into an unlistened `'error'` that aborts the process). A failed write is swallowed and reported once on stdout; a failed rotation reopens the descriptor and keeps appending to the current file, so logging continues and the next write retries. `autoDestroy: false` keeps the stream usable after any error, `_final` tolerates an already-closed fd, and `logger.ts` attaches a last-resort `'error'` listener. Test makes the directory read-only mid-stream, asserts no error event, that later writes land, and that rotation resumes once the directory is writable.
**Status:** fixed: requires human verification (failure-path logic; the automated test covers "survives + later writes land" but not every errno).

### CR-02: `upgrade.sh` can lose the only rollback backup when `BACKUP_DIR` is set in `.env`

**Files modified:** `scripts/lib/common.sh`, `scripts/upgrade.sh`, `scripts/restore.sh`, `packages/backend/src/tests/upgrade-script.test.ts`, `packages/backend/src/tests/restore-script.test.ts`, `docs/DEPLOYMENT.md`
**Commit:** `077d37b`
**Applied fix:** `load_compose_env` loads `$ROOT/.env` with Compose's precedence (an exported value wins), both scripts call it before defaulting `BACKUP_DIR`/`PORT`, and the `-e BACKUP_DIR=…` overrides are gone so the container reads the same value Compose interpolates into the volume mount target. `require_persistent_backup_dir` proves the path survives `--rm` (touch a probe in one one-off container, read it from a second) and aborts with exit 4 before any snapshot is taken. Tests cover `.env` loading, shell precedence, a missing `.env`, and assert no `-e BACKUP_DIR` reaches the container.

### CR-03: Backup filename is interpolated unquoted into the copy-paste command (shell injection)

**Files modified:** `packages/backend/src/services/restore.service.ts`, `packages/backend/src/controllers/admin.controller.ts`, `packages/backend/src/tests/restore.service.test.ts`, `packages/backend/src/tests/restore-prepare.test.ts`, `docs/DEPLOYMENT.md`
**Commit:** `ca65a0a`
**Applied fix:** `shellQuote()` single-quotes the filename (POSIX `'\''` escaping) and `validateBackupForRestore` rejects names outside `[A-Za-z0-9._-]`, so a file dropped into the backup volume cannot become shell syntax. Tests cover the quote helper, rejection of `;`/`$(…)`/spaces/backticks/quotes/`&`, and that the route quotes a hostile name.

### WR-01: CI never proves `restore.integration` — the suite silently skips

**Files modified:** `.github/workflows/ci.yml`
**Commit:** `7bd887e`
**Applied fix:** `migration-matrix` installs `postgresql-client-17` from the PGDG repo (ubuntu-latest ships psql 16) and the run captures `--reporter=json --outputFile`, failing the job when `numPendingTests + numTodoTests > 0`. Verified locally that the JSON reporter reports the skip count (3 pending on this host, no psql).

### WR-02: New CI job has no `timeout-minutes`

**Files modified:** `.github/workflows/ci.yml`
**Commit:** `52ca714`
**Applied fix:** every job is bounded — lint/typecheck 15, verification gate 10, migration matrix 20, production image smoke 30, upgrade-from-fixture 25.

### WR-03: API and script disagree on which dump headers are acceptable

**Files modified:** `packages/backend/src/services/restore.service.ts`, `packages/backend/src/tests/restore.service.test.ts`
**Commit:** `b2ddafb`
**Applied fix:** deleted the unreachable `\restrict`-first branch (also IN-01) so the API requires the pg_dump banner first, exactly like `restore.sh`'s first-64-bytes check; the test that encoded the divergence now asserts rejection. The committed fixture (`ci/fixtures/previous-release.sql`) is banner-first, confirming pg_dump 17's order.

### WR-04: A live read connection can abort the restore at the 30 s lock timeout

**Files modified:** `scripts/restore.sh`, `packages/backend/src/tests/restore-script.test.ts`, `docs/DEPLOYMENT.md`
**Commit:** `3aaa067`
**Applied fix:** the script stops the backend before the apply (the pool is the only client that can reconnect and take `ACCESS SHARE`), restarts it on success, on rollback, and on INT/TERM, and polls `/api/health` after the restart instead of sampling once. Tests assert stop → apply → start ordering and that a failed apply still restarts the backend.
**Status:** fixed: requires human verification (ordering/state logic around the trap).

### WR-05: Maintenance mode also blocks login/refresh, so "reads keep working" expires with the access token

**Files modified:** `packages/backend/src/lib/maintenance.ts`, `packages/backend/src/tests/maintenance.test.ts`
**Commit:** `a58efbd`
**Applied fix:** `/api/auth/login` and `/api/auth/refresh` joined `ALWAYS_ALLOWED`; a test asserts neither returns 503 during maintenance and the "flag cleared" case now uses `POST /api/plans`.

### WR-06: A legitimately empty backup reports failure after the destructive apply

**Files modified:** `scripts/restore.sh`, `packages/backend/src/tests/restore-script.test.ts`, `docs/DEPLOYMENT.md`
**Commit:** `de5a0f0`
**Applied fix:** the dump's own `public.users` COPY row count is read during validation (before anything destructive, exit 3 if unreadable), and the post-check requires `count(*) >= expected` instead of `> 0`. Verified the awk program against `ci/fixtures/previous-release.sql` (1 row). Tests cover empty-dump → exit 0 and lost-rows → exit 7.
**Status:** fixed: requires human verification (ordering logic: the abort now happens before the apply).

## Skipped Issues

None.

## Verification

Run from the **main checkout** after fast-forwarding `main` to the fix branch (the fix worktree had no `node_modules`; see the `#2825` note below).

| Command | Exit | Result |
|---|---|---|
| `npm run typecheck` | 0 | clean |
| `npm test` | 0 | 41 files / 594 tests passed, 52 skipped (integration suites needing `psql`/Docker) |
| `npm run build -w packages/web` | 0 | built in 390 ms |
| `bash -n scripts/lib/common.sh scripts/restore.sh scripts/upgrade.sh` | 0 | parse clean |
| YAML parse of `.github/workflows/ci.yml` | 0 | 5 jobs, all with `timeout-minutes` |

Per-fix verification: each finding's test file was run in the fix worktree immediately after the edit (all green before commit).

**Where the gates ran:** in the main checkout, not the isolated worktree. The worktree was created under `.claude/worktrees/` per the isolation contract and has no `node_modules`, so the gates are reproducible from the main checkout at `de5a0f0`.

## Phase invariants preserved

- Maintenance still blocks mutations only; `/api/health` and `/api/metrics` remain public, and only the two credential endpoints were added.
- No PII added to metrics; no new runtime dependency.
- The backup path is still never logged together with the password; captured stderr still passes through `redact`.
- The restore apply is still a single half-open transaction with `lock_timeout`, and the API still never executes SQL.

---

_Fixed: 2026-12-03T19:49:00Z_
_Fixer: the agent (gsd-code-fixer)_
_Iteration: 1_
