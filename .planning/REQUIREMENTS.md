# Requirements: v1.2 Hardening II

**Goal:** Finish the ponytail audit — make offline sync correct and close the remaining security, scale and lean findings from `.planning/v1.1-MILESTONE-AUDIT.md` and the audit report.

## Sync correctness

- [x] **SYNC-01**: A workout deleted on one device is removed on the other after a sync (tombstones, not silence).
- [x] **SYNC-02**: Pull cannot lose records: per-table cursor advances only past rows actually returned, and week/workout queries are user-scoped in SQL.
- [x] **SYNC-03**: Pull reports `created` vs `updated` correctly; WatermelonDB applies edits instead of treating them as inserts.

## Session hardening

- [x] **SEC-01**: Web refresh token lives in an httpOnly, SameSite cookie (not `localStorage`); access token stays short-lived.
- [x] **SEC-02**: Comment, club and feed visibility rules are enforced server-side and covered by tests (audit W3, W4, W5).
- [x] **SEC-03**: Plan-sharing idempotency is enforced by a unique index, not check-then-insert (audit W6).

## Operator and lean

- [x] **OPS-04**: `upgrade.sh` records the backend image deterministically (audit W1); the prepared restore command works from a container-only checkout (W9).
- [ ] **LEAN-01**: Orphan routes are either wired to a caller or removed (audit W8); race-day pacing reaches a user surface or is documented as API-only (W2).
- [x] **LEAN-02**: Club leaderboard excludes skipped runs (W7); Phase 10 verification frontmatter/body agree (W10).

## Traceability

| Requirement | Phase | Status |
|---|---|---|
| SYNC-01..03 | Phase 13 | Complete |
| SEC-01..03 | Phase 14 | Pending |
| OPS-04, LEAN-01..02 | Phase 14 | Pending |

**Coverage:** v1.2 requirements: 8 total, 8 mapped, 0 unmapped.
