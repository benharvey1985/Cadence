---
phase: 12-ops-observability
plan: 07
subsystem: infra
tags: [docs, deployment, restore, upgrade, metrics, logging, docker-compose, gitignore]

requires:
  - phase: 11-deployment-hardening
    provides: single production image, BACKUP_DIR contract, /api/health readiness gating
  - phase: 12-ops-observability
    provides: scripts/restore.sh and scripts/upgrade.sh (plans 04/05), /api/metrics + maintenance mode + health `mode` (plans 01–03), pino dual-write and LOG_DIR (plan 06)
provides:
  - docs/DEPLOYMENT.md — one restore procedure (prepare + ./scripts/restore.sh) with guarantees, limits and exit codes
  - docs/DEPLOYMENT.md — ./scripts/upgrade.sh cutover with .upgrade-state.json rollback and the retained schema-classification contract
  - docs/DEPLOYMENT.md — /api/metrics shape, health `mode`, and cadence.log rotation/dual-write
  - docs/CONFIGURATION.md — LOG_DIR default /var/log/cadence, absolute-path rule, cadence_logs volume
  - .gitignore — upgrade state under an explicit Upgrade state comment
affects: [OPS-01/02/03 verification, operator runbooks, future deployment docs]

actuals:
  tokens: 6400
  tasks: 2
  commits: 2
  plan_head_before: 6f185ef502945f7aebc06eaa537e0ae9f086ccd2
  plan_head_after: 9fc4985f2ae74d530bec23ec455a0035cf79084c

tech-stack:
  added: []
  patterns:
    - "Operator docs transcribe exit codes from the script headers, not from memory"
    - "Docs name exactly one apply path per operation; the API prepare response and the prose show the same command"
    - "Anchors are preserved when restructuring a section so existing links (#updating, #safe-cutover) keep resolving"

key-files:
  created: []
  modified:
    - docs/DEPLOYMENT.md
    - docs/CONFIGURATION.md
    - .gitignore

key-decisions:
  - "Kept the `### Safe cutover` heading for the upgrade.sh flow so `#safe-cutover` links (Troubleshooting) still resolve; the manual sequence became the script's numbered contract plus rollback"
  - "Kept the full classification query and fresh/managed/unmanaged rules as a 'What the script does not classify' subsection rather than deleting them, because db:migrate:prod refuses drift without explaining it"
  - "Documented the read-error window as a limit, not as a guarantee: maintenance blocks writes, but the apply holds ACCESS EXCLUSIVE and terminates other backends"
  - "Stated restore/upgrade exit codes as tables copied from the script headers (2/3/4/5/6/7 and 2/4/5/6/7/8)"

patterns-established:
  - "Docs mirror shipped command strings verbatim (./scripts/restore.sh <filename>, --no-build, .upgrade-state.json)"
  - "Stale claims are replaced rather than appended: the old LOG_DIR '.' row and the second drop/psql procedure are gone"

requirements-completed: [OPS-01, OPS-02, OPS-03]

coverage:
  - id: D1
    description: "Restoring a backup documents only prepare (admin UI or POST /api/admin/restore/prepare) plus ./scripts/restore.sh <filename>, with snapshot, single-transaction, maintenance-until-restart guarantees, limits and exit codes; no second drop/psql procedure"
    requirement: "OPS-01"
    verification:
      - kind: other
        ref: "grep -q './scripts/restore.sh' docs/DEPLOYMENT.md && grep -q 'maintenance' ... -> gate exit 0; grep -n 'DROP SCHEMA public CASCADE' -> only the prose sentence describing the script"
        status: pass
    human_judgment: false
  - id: D2
    description: "Updating documents ./scripts/upgrade.sh: supplied image (no git pull/build), backup -> one-off db:migrate:prod -> up --no-deps --no-build -> health poll, .upgrade-state.json, exit codes and rollback; classification/adoption/no-op text retained"
    requirement: "OPS-02"
    verification:
      - kind: other
        ref: "grep -q './scripts/upgrade.sh' docs/DEPLOYMENT.md -> exit 0; grep -n 'git pull' docs/DEPLOYMENT.md -> no match"
        status: pass
    human_judgment: false
  - id: D3
    description: "Monitoring documents health `mode` (normal/maintenance), public /api/metrics fields and guarantees, and pino dual-write with ~10 MB rotation to cadence.log.1 plus the viewer visibility caveat"
    requirement: "OPS-03"
    verification:
      - kind: other
        ref: "grep -q '/api/metrics' docs/DEPLOYMENT.md && grep -q 'cadence.log.1' docs/DEPLOYMENT.md -> exit 0"
        status: pass
    human_judgment: false
  - id: D4
    description: "CONFIGURATION shows LOG_DIR as an absolute validated path defaulting to /var/log/cadence with the cadence_logs volume, and .upgrade-state.json is ignored"
    requirement: "OPS-03"
    verification:
      - kind: other
        ref: "grep -q '/var/log/cadence' docs/CONFIGURATION.md && grep -q 'cadence_logs' ... && grep -qx '.upgrade-state.json' .gitignore -> exit 0; git check-ignore -v .upgrade-state.json -> .gitignore:27"
        status: pass
    human_judgment: false

duration: 2min
completed: 2026-12-03
status: complete
---

# Phase 12 Plan 07: Operator Docs Aligned with the Shipped Scripts and Surfaces Summary

**`docs/DEPLOYMENT.md` and `docs/CONFIGURATION.md` now teach exactly what shipped: prepare + `./scripts/restore.sh`, `./scripts/upgrade.sh` with `.upgrade-state.json` rollback, public `/api/metrics`, health `mode`, and pino dual-writing to a rotating `LOG_DIR/cadence.log` defaulting to `/var/log/cadence`.**

## Performance

- **Duration:** 2 min
- **Started:** 2026-12-03T19:25:39Z
- **Completed:** 2026-12-03T19:27:33Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments

- Replaced the manual drop/recreate restore with the shipped path: prepare via the admin **Backups** page or `POST /api/admin/restore/prepare`, then `./scripts/restore.sh <filename>` with typed confirmation. The section now states the pre-restore snapshot name (`cadence-backup-prerestore-<UTC>.sql`), the single `psql --single-transaction` apply, maintenance-until-restart, the post-restore check, the honest read-error window, and exit codes 2/3/4/5/6/7.
- Replaced the manual cutover (including `git pull` and `build --no-cache`) with `./scripts/upgrade.sh`: verified backup, migration from the supplied image in a one-off container, `up -d --no-deps --no-build backend`, health polling, `.upgrade-state.json`, exit codes 2/4/5/6/7/8, and explicit rollback steps. The 13-table classification and fresh/managed/unmanaged/no-op contract are retained under "What the script does not classify" and "Verify the no-op".
- Monitoring now documents health `mode` in both the 200 and 503 bodies, the public `/api/metrics` payload (process, event loop, pool, probe, route classes, buckets) with its no-auth/no-PII/no-cardinality contract, and pino's dual-write with ~10 MB rotation to `cadence.log.1` plus how to read the rotated file.
- `docs/CONFIGURATION.md` no longer claims `LOG_DIR` defaults to `.` or is viewer-only: it is an absolute validated path defaulting to `/var/log/cadence`, feeds both the file sink and the viewer, is created/chowned for UID 1001, and is mounted through the `cadence_logs` volume. The Compose env/mount lists and the env-schema bullets match.
- `.upgrade-state.json` is ignored under an explicit `# Upgrade state` comment.

## Task Commits

Each task was committed atomically:

1. **Task 1: Rewrite restore, upgrade, and monitoring docs** - `5e7a44a` (docs)
2. **Task 2: Configuration table and upgrade-state ignore** - `9fc4985` (docs)

**Plan metadata:** see the `docs(12-07)` commit that follows this file.

## Files Created/Modified

- `docs/DEPLOYMENT.md` — restore procedure, upgrade cutover + rollback, classification/no-op contract, health `mode`, `/api/metrics`, log dual-write/rotation
- `docs/CONFIGURATION.md` — `LOG_DIR` row and validation bullet, Compose `LOG_DIR`/`cadence_logs`, output/rotation/viewer sections
- `.gitignore` — `# Upgrade state` comment above the existing `.upgrade-state.json` rule

## Decisions Made

- Preserved the `### Safe cutover` heading so the existing `#safe-cutover` link from Troubleshooting still resolves; the manual numbered sequence was replaced by the script's numbered contract and a rollback list.
- Kept the classification query and rules. The script relies on `db:migrate:prod`'s drift checks, which fail closed without explaining why, so the operator still needs the diagnostic query for unfamiliar databases.
- Wrote the exit-code tables from the script headers (`restore.sh`: 2/3/4/5/6/7; `upgrade.sh`: 2/4/5/6/7/8) rather than inventing a generic "non-zero".
- Described maintenance precisely: writes return `503 MAINTENANCE` and health/metrics stay reachable, but reads can fail during the apply because it terminates other backends and holds `ACCESS EXCLUSIVE` — the docs no longer imply reads are continuously available.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- `.upgrade-state.json` was already present in `.gitignore` from plan 12-05; Task 2 relabeled it under `# Upgrade state` and the `grep -qx` gate plus `git check-ignore -v` confirm the rule.
- The repository's default branch is `main` and the orchestrator dispatched this as a sequential executor on the main working tree. Commits were made normally on `main` with hooks enabled (no hooks are installed), consistent with plans 12-01…12-06 in this phase.

## Verification

| Command | Result |
|---|---|
| `grep -q './scripts/restore.sh' && grep -q './scripts/upgrade.sh' && grep -q '/api/metrics' && grep -q 'cadence.log.1' && grep -q 'maintenance' docs/DEPLOYMENT.md` | exit 0 |
| `grep -q '/var/log/cadence' && grep -q 'cadence_logs' && grep -q 'absolute' docs/CONFIGURATION.md && grep -qx '.upgrade-state.json' .gitignore` | exit 0 |
| `git check-ignore -v .upgrade-state.json` | `.gitignore:27:.upgrade-state.json` |
| `grep -n 'DROP SCHEMA public CASCADE' docs/DEPLOYMENT.md` | one match — the prose describing the script, not a second procedure |
| `grep -rn 'docker compose exec -T db psql\|docker compose stop backend\|git pull\|admin API only' docs/` | no matches |
| `grep -n 'current working directory\|does not affect pino' docs/*.md` | no matches (stale `LOG_DIR` claims removed) |

## Threat Surface Scan

- T-12-19 (docs/script drift): the restore section names only `./scripts/restore.sh` and the upgrade section only `./scripts/upgrade.sh`; the greps above enforce those names and the absence of `git pull` and the old manual drop/recreate procedure.
- T-12-20 (committed upgrade state): `.upgrade-state.json` is ignored and `git check-ignore` resolves it to `.gitignore:27`; the documented contents are image ID, backup filename and timestamp, with no connection string.
- T-12-SC: docs-only; no installs, no dependency added.
- No new endpoint, auth path or schema surface was documented that the code does not already expose.

## User Setup Required

None - documentation only.

## Next Phase Readiness

- OPS-01/02/03 now have an operator-facing contract that matches the code; the phase is ready for `/gsd-verify-work`.
- Any future change to `restore.sh`/`upgrade.sh` exit codes or the `/api/metrics` shape must update these sections in the same change, or the grep gates in this plan's acceptance stop representing the docs.

---
*Phase: 12-ops-observability*
*Completed: 2026-12-03*

## Self-Check: PASSED

- All 3 modified files exist on disk
- Both task commits (`5e7a44a`, `9fc4985`) are ancestors of HEAD
