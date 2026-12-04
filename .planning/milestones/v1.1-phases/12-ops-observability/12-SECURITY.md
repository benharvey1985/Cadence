---
phase: "12"
slug: "ops-observability"
status: verified
threats_open: 0
asvs_level: 1
created: "2026-12-03"
---

# Phase 12 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| Admin client → admin API | JWT-authenticated `/api/admin/*`; a filename crosses into a destructive operation | backup filename, admin token |
| Host shell → container | `restore.sh` / `upgrade.sh` pass filenames and env as argv to `docker compose run` | filename, `DATABASE_URL`, `BACKUP_DIR` |
| Public internet → `/api/health`, `/api/metrics` | Unauthenticated, aggregate-only responses | status, counters, pool and process numbers |
| App process → PostgreSQL | Pool plus one-off `psql`/`pg_dump` with the connection URL | `DATABASE_URL`, full database contents |
| App process → `cadence_backups` / `cadence_logs` | Writable volumes under UID 1001 | SQL dumps; structured request logs |
| CI runner → committed fixture / built image | Seeded previous-release dump drives migrations | fixture SQL, image layers |

---

## Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-12-01 | Tampering | `validateBackupForRestore` filename | high | mitigate | absolute-path/basename/pattern rejection + resolved-prefix check + stat before read (`restore.service.ts`) | closed |
| T-12-02 | DoS | prepare endpoint | medium | mitigate | admin-auth only, bounded 64 B / 256 B reads, no temp copies, repeat prepare 503s via maintenance | closed |
| T-12-03 | Info disclosure | prepare response/logs | low | mitigate | basename + size only; no resolved path or `DATABASE_URL` in response or logs | closed |
| T-12-04 | Info disclosure | `/api/metrics` payload | high | mitigate | route-class aggregates only; UUID/numeric/token normalization; response test asserts no PII/SQL | closed |
| T-12-05 | DoS | route-class map | medium | mitigate | normalization + hard 50-class cap folding into `other` | closed |
| T-12-06 | Repudiation | request accounting | low | accept | best-effort in-process counters, not an audit record | closed (accepted) |
| T-12-07 | Info disclosure | `cadence.log` on disk | medium | mitigate | file 0640 owned by UID 1001; viewer behind admin auth; **pino `redact` now censors `authorization`, `cookie`, `set-cookie` before the durable sink** | closed |
| T-12-08 | DoS | synchronous rotation | low | accept | one rename per ~10 MB; line-sized writes | closed (accepted) |
| T-12-09 | Tampering | log stream injection | low | mitigate | pino JSON encoding; viewer parses JSON; non-JSON fallback display-only | closed |
| T-12-10 | Tampering/Elevation | filename to shell | high | mitigate | reject `/`, quoted argv only, no eval, no interpolation of user input | closed |
| T-12-11 | Tampering/Destruction | restore without undo | critical | mitigate | mandatory non-empty snapshot before apply, abort exit 4, single transaction + `ON_ERROR_STOP=1` | closed |
| T-12-12 | Info disclosure | `DATABASE_URL` | high | mitigate | URL expanded only inside the container; `redact()` on every captured stderr | closed |
| T-12-13 | Tampering | malicious/truncated dump | medium | mitigate | BACKUP_DIR-only, banner + tail sentinel, typed filename | closed |
| T-12-14 | Destruction | upgrade sequence | high | mitigate | verified non-empty pre-upgrade backup gates migrate; failure names the backup | closed |
| T-12-15 | Info disclosure | backup path/state + CI logs | medium | mitigate | no `DATABASE_URL` printed; state file holds digest, filename, timestamp only | closed |
| T-12-16 | Tampering | committed fixture | low | mitigate | deterministic `--restrict-key`, frozen migrations, CI asserts ledger + data rows | closed |
| T-12-17 | Info disclosure | restore command in the UI | low | mitigate | admin route/auth; response carries basename/size only | closed |
| T-12-18 | Tampering | client-side command construction | medium | mitigate | renders the server's `command` verbatim; no script path in the browser module | closed |
| T-12-19 | Repudiation | docs/script drift | medium | mitigate | docs reference only the shipped scripts; grep gates enforce names and removal of the old procedure | closed |
| T-12-20 | Info disclosure | committed upgrade state | low | mitigate | `.upgrade-state.json` gitignored; three non-secret keys only | closed |
| T-12-SC-01..07 | Tampering | package installs (one row per plan) | high | mitigate | no new runtime dependency; `git diff` of `package.json`/`package-lock.json` across the phase is empty | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above `security_block_on` count toward `threats_open`*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-12-01 | T-12-06 | Request counters are process-local telemetry; the structured log is the durable record. | Plan 12-02 register | 2026-12-03 |
| AR-12-02 | T-12-08 | Log rotation does one synchronous rename per ~10 MB; the pause is milliseconds and bounded. | Plan 12-03 register | 2026-12-03 |

*Accepted risks do not resurface in future audit runs.*

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-03 | 27 | 27 | 0 | gsd-security-auditor (ASVS L1, block_on high) |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-03
