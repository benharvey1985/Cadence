---
phase: 14-session-surface-hardening
plan: 05
subsystem: ops
tags: [upgrade, restore, docker, compose, pg_dump, psql, vitest, ci]

requires:
  - phase: 12
    provides: "scripts/restore.sh single apply path, admin prepare endpoint, .upgrade-state.json"
provides:
  - "upgrade.sh records the running backend container's image id via compose ps -q + docker inspect"
  - "scripts/restore-apply.sh: container-only validate/snapshot/terminate/apply/post-check with 2/3/4/5/6/7 exits"
  - "Dockerfile runner ships /app/scripts read-only with executable shell scripts and both SQL files"
  - "RESTORE_APPLY_SCRIPT + restoreCommand(): container-only prepared command from any docker-compose.yml directory"
  - "restore.sh host orchestrator: typed confirmation, stop, delegate, restart always, propagate exit code"
affects: [14-06, DEPLOYMENT]

actuals:
  tokens: 13518
  tasks: 3
  commits: 3
  plan_head_before: 4ad11665ab4518483f8606377709d94ffcb4092b
  plan_head_after: 96b1b7fa12361daaa8581ed34e4df16b83dc4af7

tech-stack:
  added: []
  patterns:
    - "Ask the running container (compose ps -q + docker inspect {{.Image}}), never the Compose model's rendering order"
    - "One destructive implementation, two entry points: host orchestrator and the in-image script"
    - "Confirmation crosses the container boundary as an environment value, never as interpolated shell"

key-files:
  created:
    - scripts/restore-apply.sh
    - packages/backend/src/tests/restore-apply-script.test.ts
  modified:
    - scripts/upgrade.sh
    - scripts/restore.sh
    - Dockerfile
    - packages/backend/src/services/restore.service.ts
    - packages/backend/src/controllers/admin.controller.ts
    - packages/backend/src/tests/upgrade-script.test.ts
    - packages/backend/src/tests/restore-script.test.ts
    - packages/backend/src/tests/restore.service.test.ts
    - packages/backend/src/tests/restore-prepare.test.ts
    - .github/workflows/ci.yml
    - docs/DEPLOYMENT.md

key-decisions:
  - "restore-apply.sh is POSIX sh with set -eu, not bash: the image is alpine (no bash) and the command invokes it with --entrypoint sh; pipefail does not exist in sh"
  - "The host script propagates the apply container's 3/4/5/6/7 unchanged instead of re-mapping them, so one exit-code table stays true"
  - "Dockerfile keeps cadence:nodejs ownership but chmods ./scripts a-w: ownership made the runtime user able to create/overwrite scripts (T-14-19)"
  - "restore.sh keeps the typed-filename prompt; the prepared command does not prompt because the admin prepare step is the confirmation"
  - "No new dependency; restore-apply uses only postgresql-client already in the image, and upgrade.sh still avoids jq"

patterns-established:
  - "Test every exit code of an in-image shell script with fake psql/pg_dump on PATH, and assert call order from one argv log"
  - "Prove the built image's contents locally with `docker run --rm <tag> sh -ec`, including a negative write test"

requirements-completed: [OPS-04]

coverage:
  - id: D1
    description: "upgrade.sh records the image id of the container actually running, not a Compose-model guess"
    requirement: OPS-04
    verification:
      - "upgrade-script.test.ts asserts ps -q backend is used and config --images is absent; state.image === DIGEST"
  - id: D2
    description: "restore-apply.sh validates, snapshots, applies atomically with lock_timeout and post-checks with no docker/compose/TTY/curl"
    requirement: OPS-04
    verification:
      - "restore-apply-script.test.ts: 12 tests covering 2/3/4/5/6/7 and terminate-before-apply order"
  - id: D3
    description: "The production image contains executable restore.sh/restore-apply.sh plus both SQL files, unwritable by UID 1001"
    requirement: OPS-04
    verification:
      - "Local docker build + docker run assertions; CI image-contents step asserts the same four paths"
  - id: D4
    description: "The prepared command works from a directory with docker-compose.yml but no repository scripts"
    requirement: OPS-04
    verification:
      - "restore.service.test.ts and restore-prepare.test.ts assert the exact container-only command"
  - id: D5
    description: "Host restore stops the backend, restarts on every outcome and propagates failure"
    requirement: OPS-04
    verification:
      - "restore-script.test.ts asserts stop < apply < up, RESTORE_CONFIRM, redaction, propagation and restart failure"
---

# Phase 14 Plan 05: Deterministic upgrade image and container-only restore Summary

Upgrade now records the image id of the container that is actually running, and a backup is applied by `scripts/restore-apply.sh` inside a one-off container from the production image, so the prepared admin command works from a bare `docker-compose.yml` directory while the host script stops and restarts the backend around it.

## Performance

- **Duration:** ~6 min
- **Tasks:** 3/3
- **Files:** 13 changed (2 created)
- **Commits:** 3

## Accomplishments

- `upgrade.sh` resolves `compose ps -q backend | head -n 1`, reads `docker inspect --format '{{.Image}}'`, then `docker image inspect --format '{{.Id}}'`; the order-dependent `compose config --images` lookup is gone (T-14-17).
- `scripts/restore-apply.sh` is the single destructive implementation: filename shape (2), `RESTORE_CONFIRM` match (5), header+sentinel validation and users-count parse (3), pre-restore snapshot (4), terminate outside the transaction then one `psql --single-transaction` with `lock_timeout = 30000` (6), and the dump-count post-check where 0 passes (7).
- The runner stage copies `scripts/` to `/app/scripts`, makes it `a+rX,a-w` and `+x` for `*.sh`, so UID 1001 can read and run but not modify the scripts (T-14-19, T-14-20).
- `restore.sh` is now a host orchestrator: usage/filename checks, `require_docker`, `require_persistent_backup_dir`, typed confirmation, `compose stop`, `compose run --rm --no-deps -T -e RESTORE_CONFIRM=… --entrypoint sh backend /app/scripts/restore-apply.sh`, restart on every outcome, exit-code propagation, health poll and the migration-ledger hint.
- `RESTORE_APPLY_SCRIPT` and `restoreCommand()` replace the repo-relative constant; the controller emits one copyable command that stops, applies from the image, restarts and exits with the apply status.
- Docs, the upgrade rollback steps, the admin JSON example and the CI image-content step agree with the new commands.

## Task Commits

Each task was committed atomically:

1. **Task 1: deterministic image recording** — `9f8d9c7` (fix)
2. **Task 2: container-only apply + image contents** — `2b2dcbb` (feat)
3. **Task 3: delegate host restore, prepared command, tests/docs/CI** — `96b1b7f` (feat)

## Files Created/Modified

- `scripts/restore-apply.sh` — new container-only apply (POSIX sh)
- `packages/backend/src/tests/restore-apply-script.test.ts` — new exit-code and ordering proof
- `scripts/upgrade.sh` — running-container image id; container-only rollback steps
- `scripts/restore.sh` — host orchestrator only
- `Dockerfile` — ship `/app/scripts` read-only/executable
- `packages/backend/src/services/restore.service.ts` — `RESTORE_APPLY_SCRIPT`, `restoreCommand`
- `packages/backend/src/controllers/admin.controller.ts` — uses `restoreCommand`
- `packages/backend/src/tests/{upgrade-script,restore-script,restore.service,restore-prepare}.test.ts` — updated fakes and exact strings
- `.github/workflows/ci.yml` — image-contents assertions
- `docs/DEPLOYMENT.md` — container-only restore instructions, JSON example, rollback

## Decisions Made

- **POSIX sh, not bash.** The plan said bash + `set -euo pipefail`, but the image is `node:22-alpine` (no bash) and every entry point invokes the script with `sh`. `set -eu` gives the same fail-fast behavior; `pipefail` would be a no-op syntax error in busybox sh. Documented as a Rule 3 deviation.
- **Propagate, don't remap.** The host returns the apply container's status verbatim, so the documented 3/4/5/6/7 table describes both paths.
- **`a-w` on the script tree.** The plan asked for `cadence:nodejs` ownership plus `a+rX`; that left the runtime user able to create and overwrite scripts. A `touch` probe in the built image failed the threat check, so ownership stays and write is removed from all.
- **No prompt in the prepared command.** The admin prepare step already flips maintenance and shows the exact filename; the typed prompt remains only on `./scripts/restore.sh`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] restore-apply.sh must be POSIX sh**
- **Found during:** Task 2
- **Issue:** the plan specified `#!/usr/bin/env bash` with `set -euo pipefail`, but the production image is alpine without bash and the delegated command is `--entrypoint sh`.
- **Fix:** wrote the script as POSIX sh with `set -eu`; all diagnostics, exit codes and ordering are unchanged.
- **Files modified:** `scripts/restore-apply.sh`
- **Commit:** `2b2dcbb`

**2. [Rule 2 - Security] runtime user could write /app/scripts**
- **Found during:** Task 3 image verification
- **Issue:** `COPY --chown=cadence:nodejs scripts` plus `chmod -R a+rX` left the directory owned and writable by UID 1001, contradicting T-14-19.
- **Fix:** `chmod -R a+rX,a-w` before `chmod +x ./scripts/*.sh`; verified in the built image that `touch /app/scripts/x` and appending to `restore-apply.sh` both fail as UID 1001.
- **Files modified:** `Dockerfile`
- **Commit:** `96b1b7f`

**3. [Rule 1 - Bug] fixed a test fixture that matched the header check via the sentinel**
- **Found during:** Task 2
- **Issue:** the "wrong header" fixture still contained the phrase `PostgreSQL database dump complete`, so the 64-byte header grep matched and the script passed.
- **Fix:** used a genuinely foreign dump header; the case now exits 3.
- **Files modified:** `packages/backend/src/tests/restore-apply-script.test.ts`
- **Commit:** `2b2dcbb` (before the commit was made)

## Verification

- `cd packages/backend && npx vitest run src/tests/restore-script.test.ts src/tests/restore-apply-script.test.ts src/tests/restore.service.test.ts src/tests/restore-prepare.test.ts src/tests/upgrade-script.test.ts` → 51 passed.
- `cd packages/backend && npx tsc --noEmit` → exit 0.
- `cd packages/backend && npx vitest run` → 640 passed / 70 skipped (baseline 631/70; +12 new, −3 moved out of restore-script).
- `docker build --tag cadence-backend:14-05 .` → exit 0; `docker run --rm cadence-backend:14-05 sh -ec ...` proved both scripts executable, both SQL files present, UID 1001, and the tree unwritable.
- `bash -n scripts/restore.sh`, `bash -n scripts/upgrade.sh`, `sh -n scripts/restore-apply.sh` → all clean.

## Auth Gates

None.

## Known Stubs

None.

## Issues Encountered

- `expect(result.argv).toContain('pg_dump')` initially failed because the fake logged only its arguments; the fake now prefixes `pg_dump` to its log line.

## User Setup Required

None. CI's existing `production-image-smoke` job now performs the image-content assertions; the local build was additionally verified.

## Next Phase Readiness

- OPS-04's two halves are complete: deterministic upgrade state and a restore that works without a repository checkout.
- 14-06 can rely on `/app/scripts/restore-apply.sh` and the container-only prepared command string.

## Self-Check: PASSED

- Files verified: `scripts/restore-apply.sh`, `packages/backend/src/tests/restore-apply-script.test.ts`, `scripts/restore.sh`, `scripts/upgrade.sh`, `Dockerfile`, `docs/DEPLOYMENT.md` all exist.
- Commits verified: `9f8d9c7`, `2b2dcbb`, `96b1b7f` are ancestors of HEAD.
- Full backend suite green (640 passed / 70 skipped) and `tsc --noEmit` clean.
