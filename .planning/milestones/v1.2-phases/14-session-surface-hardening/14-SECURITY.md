---
phase: "14"
slug: "session-surface-hardening"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-12-04"
---

# Phase 14 — Security

**Audit:** gsd-security-auditor, ASVS L1, block_on high — **31/31 threats closed, 0 open.**

## Key controls verified

| Area | Control | Evidence |
|---|---|---|
| CSRF | `Sec-Fetch-Site`/Origin gate on refresh/logout | `middleware/csrf.middleware.ts:15` |
| Refresh cookie | HttpOnly, SameSite=Lax, `COOKIE_SECURE` (default true in production); cookie mode returns access token only | `controllers/auth.controller.ts:33-36` |
| Rate limit | register/login limited; `/auth/refresh` exempt so reloads do not log out | `middleware/auth-rate-limit.ts` |
| Restore command | filename shell-quoted, confirmation passed via env, container-only `restore-apply.sh` | `services/restore.service.ts:32`, `scripts/restore.sh:68-77`, `scripts/restore-apply.sh:82` |
| Visibility | owner/friend/public/club comment matrix; private-club membership; club-only scoped by `activity_entries.club_id` | `services/club.service.ts:133-155`, visibility integration tests |
| Share idempotency | partial unique index + `onConflictDoNothing` | migration `0008` |

## Accepted / residual

- On-device and HTTPS browser checks are recorded as UAT (`14-HUMAN-UAT.md`), not automated.
- `cookie-parser` is an unused dependency; removal is a cleanup, not a security gap.
- `isOriginAllowed` allows a missing `Origin`; the `sec-fetch-site` check covers the practical case.

**Approval:** verified 2026-12-04
