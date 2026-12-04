---
phase: "13"
slug: "sync-correctness"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-12-04"
---

# Phase 13 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| Mobile client → `POST /api/sync` | Authenticated push/pull; client-generated ids and rows | workout logs, plans, weeks, workouts, deleted ids |
| Pull response → another user's client | The scoping boundary that decides what a caller may see | all user plan/workout rows, tombstones |
| Delete paths → tombstones | Physical deletes must emit a tombstone in the same transaction | record ids, owner id |
| Migration runner → PostgreSQL | Timestamp conversion must not depend on session TimeZone | existing timestamps |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-13-01 | Tampering | `insertTombstones` | high | mitigate | owner from caller/plan row; conflict update sets only `deleted_at` | closed |
| T-13-02 | Info disclosure | `tombstonesSince` | high | mitigate | always `eq(user_id)`; index leads `user_id` | closed |
| T-13-03 | DoS | tombstone prune | medium | mitigate | age-only, startup-only, outside pull | closed |
| T-13-04 | Tampering | migration 0007 | medium | mitigate | explicit `USING … AT TIME ZONE 'UTC'` | closed |
| T-13-05 | Tampering | push `created` on existing id | high | mitigate | ownership lookup before update; foreign id → 400 | closed |
| T-13-06 | Tampering | push `deleted` ids | high | mitigate | user-scoped select/delete; foreign row survives | closed |
| T-13-07 | Repudiation | delete + tombstone order | medium | mitigate | tombstone and delete share one transaction | closed |
| T-13-08 | DoS | repeated push | low | accept | one ownership lookup + one update, bounded by caller batch | closed (accepted) |
| T-13-09 | Info disclosure | weeks/workouts pull | **critical** | mitigate | SQL subqueries rooted at `plans.user_id`; cross-user test both directions | closed |
| T-13-10 | Info disclosure | `tombstonesSince` | high | mitigate | `user_id` filter + index | closed |
| T-13-11 | Tampering | created/updated split | medium | mitigate | server `created_at` only; client timestamps stripped | closed |
| T-13-12 | DoS | unlimited pull | medium | mitigate | no LIMIT; window bounded by caller data; four cursor indexes | closed |
| T-13-13 | Tampering | plan cascade delete | high | mitigate | child ids enumerated, tombstones, delete — same transaction | closed |
| T-13-14 | Tampering | schedule regeneration | high | mitigate | tombstone removed weeks/workouts before delete; new ids for replacements | closed |
| T-13-15 | Repudiation | archive without bump | medium | mitigate | both archive loops set `updated_at = now()` | closed |
| T-13-16 | DoS | startup prune | low | accept | age-only, non-awaited, idempotent | closed (accepted) |
| T-13-SC ×4 | Tampering | package installs | high | mitigate | no dependency manifest change across the phase range | closed |

*Severity: critical > high > medium > low — only open threats at or above `security_block_on` count toward `threats_open`.*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-13-01 | T-13-08 | A repeated `created` costs one ownership lookup plus one update, bounded by the caller's own batch. | Plan 13-02 register | 2026-12-04 |
| AR-13-02 | T-13-16 | Startup prune is age-only and idempotent across replicas. | Plan 13-04 register | 2026-12-04 |

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-04 | 20 | 20 | 0 | gsd-security-auditor (ASVS L1, block_on high) |

---

## Sign-Off

- [x] All threats have a disposition
- [x] Accepted risks documented
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-04

---

## Known limitation (non-blocking)

T-13-03's plan register claims the prune uses the `(user_id, deleted_at)` index; the prune predicate has no `user_id`, so it scans the tombstone table. Bounded by the 90-day retention. Fix before tombstones grow large: add an index on `deleted_at` alone.
