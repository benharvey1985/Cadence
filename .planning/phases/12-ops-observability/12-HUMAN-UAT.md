---
status: resolved
phase: 12-ops-observability
source: [12-VERIFICATION.md]
started: 2026-12-03T19:45:00Z
updated: 2026-12-03T23:45:00Z
---

## Current Test

[awaiting human testing]

## Tests

### 1. Live restore against a real Compose volume
expected: prepare a restore, run `./scripts/restore.sh <filename>`, then `GET /api/plans` serves the seeded data; the pre-restore snapshot remains in the volume and the backend reports healthy.
result: passed (2026-12-03) — prepare returned `./scripts/restore.sh <file>` + `mode: maintenance`; POST during maintenance → 503 `MAINTENANCE`; `restore.sh` exit 0; marker user present before restore was gone after; plans 11 and ledger 5 preserved; `cadence-backup-prerestore-20261203T232712Z.sql` (187,474 B) in the volume; health back to `mode: normal`; `GET /api/plans` 200 and `GET /api/admin/users` served 23 restored rows.

### 2. First CI run of the migration matrix
expected: `postgresql-client-17` installs, `restore.integration` and `migration.integration` execute (pending + todo = 0), proving SC1 "app serves restored data" and the in-transaction rollback.
result: passed (2026-12-03, run 47228759668) — `Migration matrix (fresh/legacy/adoption/drift/no-op)` success with "Migration and restore integration (no skips)"; `Production image migration smoke` and `Upgrade from previous-release fixture` (build → seed → migrate → ledger → boot/health/SPA → BACKUP_DIR probe) also success. Only `Verification gate` failed, correctly, because Phase 12 is not `passed` yet.

### 3. Browser clipboard check
expected: Prepare restore → Copy command; the copied text equals the shell-quoted API response, the maintenance banner appears, and Create Backup is disabled while prepared.
result: passed (2026-12-03) — approved by the user after the browser check

## Summary

total: 3
passed: 3
issues: 0
pending: 0
skipped: 0
blocked: 0

## Gaps
