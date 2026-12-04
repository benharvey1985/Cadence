---
phase: 12-ops-observability
plan: 03
subsystem: infra
tags: [pino, logging, rotation, docker, compose, zod, multistream]

requires:
  - phase: 11-deployment-hardening
    provides: validated env schema, single production image running as UID 1001, cadence_backups volume pattern
  - phase: 12-ops-observability
    provides: maintenance guard and health `mode` field (plan 01), so the logger change cannot regress readiness
provides:
  - createRotatingFileStream(): dependency-free size-based rotation with one previous file
  - production pino dual-write to stdout and LOG_DIR/cadence.log, stdout-only fallback
  - validated absolute LOG_DIR (default /var/log/cadence) shared by writer and admin viewer
  - image-owned log directory and cadence_logs compose volume at LOG_DIR
affects: [12-07 docs/CONFIGURATION.md and DEPLOYMENT.md log docs, admin log viewer, production-image-smoke CI]

actuals:
  tokens: 3082
  tasks: 3
  commits: 3
  plan_head_before: 6a848da660a0f9b905f3a6301e3c5e8a13acc80c
  plan_head_after: 4e6111fa708dc1ad8cbd3b63db94b942f7e53a62

tech-stack:
  added: []
  patterns:
    - "pino 10 destination is the positional second argument; a `stream` key inside options is silently ignored"
    - "Writable subclass that rotates synchronously after a whole chunk, so a pino line is never split"
    - "Stream factory returns undefined on an unusable directory; the caller degrades instead of throwing"

key-files:
  created:
    - packages/backend/src/lib/rotating-file-stream.ts
    - packages/backend/src/tests/rotating-file-stream.test.ts
    - packages/backend/src/tests/logger.test.ts
  modified:
    - packages/backend/src/lib/logger.ts
    - packages/backend/src/config/env.ts
    - packages/backend/src/services/admin.service.ts
    - Dockerfile
    - docker-compose.yml

key-decisions:
  - "Production only: the file sink is built when NODE_ENV === 'production', so test and dev runs never create /var/log/cadence or a stray cadence.log"
  - "The rotating stream is opened eagerly inside the factory's try/catch; a lazy open would move the failure into an async 'error' event after the factory had already returned a stream"
  - "The admin viewer now reads env.LOG_DIR, the same validated value pino writes to, so writer and reader cannot diverge"
  - "Compose mounts cadence_logs at ${LOG_DIR:-/var/log/cadence}, mirroring the existing BACKUP_DIR interpolation pattern"

patterns-established:
  - "Log rotation: append whole chunks, rename to .1 when the byte count reaches the cap, reopen and reset"
  - "Container-writable state directories are created and chowned in the runner stage before USER cadence"

requirements-completed: [OPS-03]

coverage:
  - id: D1
    description: "cadence.log rotates at the byte threshold with intact JSON lines and at most one .1 file"
    requirement: "OPS-03"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/rotating-file-stream.test.ts#createRotatingFileStream"
        status: pass
    human_judgment: false
  - id: D2
    description: "Production pino writes every line to stdout and to LOG_DIR/cadence.log as JSON"
    requirement: "OPS-03"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/logger.test.ts#dual-writes JSON lines to stdout and LOG_DIR/cadence.log in production"
        status: pass
    human_judgment: false
  - id: D3
    description: "A missing or unwritable LOG_DIR degrades to stdout-only with a warning instead of crashing at import"
    requirement: "OPS-03"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/logger.test.ts#degrades to stdout without throwing when LOG_DIR is not writable"
        status: pass
    human_judgment: false
  - id: D4
    description: "LOG_DIR is a validated absolute path (default /var/log/cadence); the image owns it as UID 1001 with mode 0640 files; the admin viewer reads env.LOG_DIR"
    requirement: "OPS-03"
    verification:
      - kind: automated_ui
        ref: "docker run --rm cadence-backend:local sh -ec 'test -d /var/log/cadence && test \"$(stat -c %u /var/log/cadence)\" = 1001'"
        status: pass
      - kind: other
        ref: "packages/backend/src/services/admin.service.ts:13 — const LOG_DIR = env.LOG_DIR"
        status: pass
    human_judgment: false
  - id: D5
    description: "docker compose mounts a named cadence_logs volume at LOG_DIR so logs survive a container recreate"
    requirement: "OPS-03"
    verification: []
    human_judgment: true
    rationale: "The compose model resolves and asserts statically, but volume persistence across a real recreate needs a running stack; VALIDATION.md lists host/compose inheritance as manual-only."
---

# Phase 12 Plan 03: Rotating production logs with a shared LOG_DIR Summary

**Dependency-free rotation to `LOG_DIR/cadence.log` plus a pino multistream that dual-writes JSON, backed by a validated `/var/log/cadence` that the image owns as UID 1001.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-12-03T18:47:03Z
- **Completed:** 2026-12-03T18:51:27Z
- **Tasks:** 3
- **Files modified:** 8 (3 created, 5 modified)

## Accomplishments

- `lib/rotating-file-stream.ts` wraps `node:fs` in a `Writable`: it appends each whole chunk, and once the byte count reaches the cap closes the handle, renames the file to `.1` (overwriting the previous generation), reopens, and resets — so a pino line is never split and exactly one previous file remains.
- `logger.ts` now branches on `NODE_ENV`: development keeps the colourised `pino-pretty` transport with no file, production builds `pino.multistream` over stdout and the rotating stream at 10 MB, and everything else stays plain stdout. An unusable `LOG_DIR` emits one warning and falls back to stdout instead of throwing at import.
- `LOG_DIR` is a Zod-validated absolute path defaulting to `/var/log/cadence`, and `admin.service.ts` reads `env.LOG_DIR` — the viewer and the writer now share one value, fixing the production viewer that previously looked in a root-owned CWD.
- The runner stage creates and chowns `/var/log/cadence`, and Compose passes `LOG_DIR` and mounts a named `cadence_logs` volume at the same path.

## Task Commits

Each task was committed atomically:

1. **Task 1: Rotating file stream with intact JSON lines** - `d05dd16` (feat)
2. **Task 2: LOG_DIR config, production dual-write, admin viewer path** - `497ec28` (feat)
3. **Task 3: Image and Compose provide a writable LOG_DIR** - `4e6111f` (feat)

**Plan metadata:** see the `docs(12-03)` commit that follows this file.

## Files Created/Modified

- `packages/backend/src/lib/rotating-file-stream.ts` - `RotatingFileStream` Writable + `createRotatingFileStream`
- `packages/backend/src/tests/rotating-file-stream.test.ts` - rotation boundaries, single `.1`, existing-file sizing, missing directory
- `packages/backend/src/tests/logger.test.ts` - production dual-write and unwritable-directory fallback
- `packages/backend/src/lib/logger.ts` - `buildLogger()` with dev transport / production multistream
- `packages/backend/src/config/env.ts` - `LOG_DIR` absolute-path schema entry
- `packages/backend/src/services/admin.service.ts` - viewer reads `env.LOG_DIR`
- `Dockerfile` - creates and chowns `/var/log/cadence`
- `docker-compose.yml` - `LOG_DIR` env, `cadence_logs` mount and named volume

## Decisions Made

- The file sink is production-only. Falling through to the file in `NODE_ENV=test` would write a real `/var/log/cadence/cadence.log` on every test run; test and dev stay stdout-only.
- The stream opens eagerly in the factory's `try`, so the `undefined` contract is decided before the caller receives anything. A lazy open would surface `EACCES` as an async `error` event on a stream the caller already trusts.
- `pino.multistream` is passed as the *second argument* to `pino()`; the plan's `pino({ stream })` shape is a silent no-op in pino 10 (see deviation 1).
- Compose reuses the `BACKUP_DIR` interpolation idiom for `LOG_DIR`, so an operator override moves both the env var and the volume target together.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] pino 10 ignores `stream` inside the options object**
- **Found during:** Task 2 (the dual-write test read an empty `cadence.log` while stdout had the line)
- **Issue:** The plan's key link specifies `pino({ level, stream: pino.multistream([...]) })`. In pino 10.3.1 `normalizeArgs` only reads the positional second argument (`pino(opts, stream)`); a `stream` key in `opts` is dropped, so pino silently built its own stdout SonicBoom and the file sink never received a byte. The test failed exactly as the `fails_when` clause predicts.
- **Fix:** Pass the multistream as the second argument: `pino({ level }, pino.multistream([...]))`, with a comment recording the version behaviour.
- **Files modified:** packages/backend/src/lib/logger.ts
- **Verification:** `logger.test.ts` dual-write case passes; `node` probe confirms the positional form writes to both destinations.
- **Committed in:** 497ec28 (Task 2 commit)

**2. [Rule 1 - Bug] Open the file in the factory, not on first write**
- **Found during:** Task 1 (design)
- **Issue:** The plan says "opens the file in append mode on first write". A lazy open inside `_write` cannot honour the factory's `Writable | undefined` contract: the factory must return a stream before the first write, so a later `EACCES`/`ENOENT` would arrive as an async `error` event and crash an unlistened stream — the exact import-time crash the plan forbids.
- **Fix:** `openSync`/`statSync` run in the constructor inside `createRotatingFileStream`'s `try`; any failure returns `undefined`.
- **Files modified:** packages/backend/src/lib/rotating-file-stream.ts
- **Verification:** the missing-directory test asserts `undefined`; the image probe confirms the same code creates files as UID 1001 with mode 0640.
- **Committed in:** d05dd16 (Task 1 commit)

---

**Total deviations:** 2 auto-fixed (2 bugs).
**Impact on plan:** No scope change. Deviation 1 was necessary for the plan's own dual-write truth to hold at all; deviation 2 makes the fallback contract synchronous and testable.

## Issues Encountered

- Docker was available on this host (`docker info` → 29.9.3), so the image assertions ran instead of being reported as a precondition failure.
- `docs/CONFIGURATION.md` still documents `LOG_DIR` as `.` and "does not affect pino output destination". Correcting it is plan 12-07's declared scope (`docs/CONFIGURATION.md`, `docs/DEPLOYMENT.md`), so it was not edited here.

## Verification

| Command | Result |
|---|---|
| `cd packages/backend && npx vitest run src/tests/logger.test.ts src/tests/rotating-file-stream.test.ts` | 2 files, 6 tests passed |
| `cd packages/backend && npm run typecheck` | exit 0 |
| `cd packages/backend && npx vitest run` (wave gate) | 37 files passed / 4 skipped, 551 tests passed / 49 skipped |
| `DB_PASSWORD=x JWT_SECRET=… docker compose config --format json` + contract node script | `log dir compose contract ok /var/log/cadence /var/log/cadence` |
| same with `LOG_DIR=/srv/cadence-logs` | `override ok /srv/cadence-logs` (env and mount target move together) |
| `docker build --tag cadence-backend:local .` | exit 0 |
| `docker run --rm cadence-backend:local sh -ec 'test -d /var/log/cadence && test "$(stat -c %u /var/log/cadence)" = 1001 && test -w /var/log/cadence'` | exit 0 |
| `docker run … node -e '<create stream and write>' && stat /var/log/cadence/probe.log` | `1001:1001 640 /var/log/cadence/probe.log` (T-12-07 mitigation proven in the image) |

## Threat Surface Scan

- T-12-07 (Information Disclosure): log files are created `0640` by UID 1001 — verified in the built image.
- T-12-08 (DoS): one synchronous rename per ~10 MB, after a whole chunk; accepted as planned.
- T-12-09 (Tampering): pino JSON-encodes messages; the viewer parses JSON and treats non-JSON as display-only (unchanged).
- T-12-SC: no dependency added; rotation is `node:fs` only.
- No new network endpoint, auth path, or trust boundary was introduced beyond the log volume.

## User Setup Required

None - the new `LOG_DIR` has a working default and the volume is created by Compose. Operators overriding `LOG_DIR` must point it at an absolute path they intend to persist.

## Next Phase Readiness

- Plan 12-07 owns the docs correction for `LOG_DIR` (default and "affects pino output").
- The viewer now tails the same file pino writes, so the admin log tab has data in production for the first time.
- `cadence.log.1` remains invisible to the viewer by design; operators read it with `docker compose exec backend cat "$LOG_DIR/cadence.log.1"` — a docs line for 12-07.

---
*Phase: 12-ops-observability*
*Completed: 2026-12-03*

## Self-Check: PASSED

- All 3 created files exist on disk
- All 3 task commits (d05dd16, 497ec28, 4e6111f) are ancestors of HEAD
