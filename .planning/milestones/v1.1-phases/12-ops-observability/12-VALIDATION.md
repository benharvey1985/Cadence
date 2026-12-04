---
phase: "12"
slug: "ops-observability"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false)
status: validated
nyquist_compliant: false
wave_0_complete: true
created: "2026-12-03"
---

# Phase 12 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.1.10 |
| **Config file** | `packages/backend/vitest.config.ts` (web view-model test runs from `packages/web` on the hoisted root install) |
| **Quick run command** | `cd packages/backend && npx vitest run src/tests/<file>.test.ts` |
| **Full suite command** | `cd packages/backend && npx vitest run` |
| **DB-gated suite** | `RUN_DB_TESTS=1 DATABASE_URL=… npx vitest run src/tests/restore.integration.test.ts` |
| **Estimated runtime** | ~10 s (full backend suite) |

---

## Sampling Rate

- **After every task commit:** targeted `npx vitest run src/tests/<file>.test.ts`
- **After every plan wave:** `cd packages/backend && npx vitest run`
- **Before `/gsd-verify-work`:** full suite green, typecheck clean, CI `migration-matrix` + `upgrade-from-fixture` green
- **Max feedback latency:** 15 s

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 12-01-T1 | 12-01 | 1 | OPS-03 | T-12-02 | maintenance blocks mutations, health reports `mode` | unit | `npx vitest run src/tests/maintenance.test.ts src/tests/health.test.ts` | ✅ | ✅ green |
| 12-01-T2 | 12-01 | 1 | OPS-01 | T-12-01, T-12-03, T-12-13 | filename validation rejects traversal/short/truncated | unit | `npx vitest run src/tests/restore.service.test.ts` | ✅ | ✅ green |
| 12-01-T3 | 12-01 | 1 | OPS-01 | T-12-02, T-12-03 | prepare returns exact command, admin-only, idempotent | unit | `npx vitest run src/tests/restore-prepare.test.ts` | ✅ | ✅ green |
| 12-02-T1 | 12-02 | 2 | OPS-03 | T-12-04 | `/api/metrics` aggregate-only, public, no PII | unit | `npx vitest run src/tests/metrics.routes.test.ts` | ✅ | ✅ green |
| 12-02-T2 | 12-02 | 2 | OPS-03 | T-12-04, T-12-05 | normalization, 50-class cap, health-fed probe | unit | `npx vitest run src/tests/metrics.test.ts src/tests/metrics.routes.test.ts` | ✅ | ✅ green (gap filled) |
| 12-02-T3 | 12-02 | 2 | OPS-03 | T-12-04 | booted image body asserted in CI | CI e2e | `production-image-smoke` + `ci/assert-metrics.mjs` | ✅ | ✅ green (CI) |
| 12-03-T1 | 12-03 | 1 | OPS-03 | T-12-07, T-12-09 | rotation keeps one prior file, survives rename failure | unit | `npx vitest run src/tests/rotating-file-stream.test.ts` | ✅ | ✅ green |
| 12-03-T2 | 12-03 | 1 | OPS-03 | T-12-07 | LOG_DIR absolute + default, dual-write, viewer path | unit | `npx vitest run src/tests/logger.test.ts src/tests/admin-logs.test.ts src/tests/env-log-dir.test.ts` | ✅ | ✅ green (gaps filled) |
| 12-03-T3 | 12-03 | 1 | OPS-03 | T-12-07 | image dir writable by UID 1001, compose volume parity | command | `docker compose config` + `docker run … stat` | ✅ | ⚠️ manual-only (see below) |
| 12-04-T1 | 12-04 | 1 | OPS-01 | T-12-10, T-12-11 | snapshot → apply → restart; argv only | unit (spawn + fakes) | `npx vitest run src/tests/restore-script.test.ts` | ✅ | ✅ green |
| 12-04-T2 | 12-04 | 1 | OPS-01 | T-12-10, T-12-13 | exit codes 2/3/4/5/6/7 | unit (spawn + fakes) | `npx vitest run src/tests/restore-script.test.ts` | ✅ | ✅ green |
| 12-04-T3 | 12-04 | 1 | OPS-01 | T-12-11, T-12-13 | real dump restore, rollback, app-served data | integration (`RUN_DB_TESTS=1`) | `RUN_DB_TESTS=1 npx vitest run src/tests/restore.integration.test.ts` | ✅ | ✅ green (CI) |
| 12-05-T1 | 12-05 | 3 | OPS-02 | T-12-14, T-12-15 | backup gates migrate, env precedence, no build/pull | unit (spawn + fakes) | `npx vitest run src/tests/upgrade-script.test.ts` | ✅ | ✅ green |
| 12-05-T2 | 12-05 | 3 | OPS-02 | T-12-16 | fixture deterministic, banner + tail + ledger | artifact + CI | generator + CI job | ✅ | ✅ green (CI) |
| 12-05-T3 | 12-05 | 3 | OPS-02 | T-12-14, T-12-16 | seed → migrate → boot → health + BACKUP_DIR probe | CI e2e | `upgrade-from-fixture` | ✅ | ✅ green (CI) |
| 12-06-T1 | 12-06 | 2 | OPS-01 | T-12-17, T-12-18 | verbatim command, no browser-side assembly | unit | `cd packages/web && npx vitest run src/pages/admin/restore-panel.test.ts` | ✅ | ✅ green (interaction manual-only) |
| 12-06-T2 | 12-06 | 2 | OPS-01 | T-12-17 | error mapping + maintenance notice | unit | same file | ✅ | ✅ green (render manual-only) |
| 12-07-T1 | 12-07 | 4 | OPS-01, OPS-02, OPS-03 | T-12-19 | docs reference shipped scripts only | command (greps) | doc grep gate | ✅ | ✅ green |
| 12-07-T2 | 12-07 | 4 | OPS-02, OPS-03 | T-12-20 | LOG_DIR table, upgrade state ignored | command (greps) | doc grep + `git check-ignore` | ✅ | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `packages/backend/src/tests/maintenance.test.ts`
- [x] `packages/backend/src/tests/metrics.test.ts` + `metrics.routes.test.ts`
- [x] `packages/backend/src/tests/restore-prepare.test.ts` + `restore.service.test.ts`
- [x] `packages/backend/src/tests/restore-script.test.ts` + `upgrade-script.test.ts`
- [x] `packages/backend/src/tests/rotating-file-stream.test.ts` + `logger.test.ts`
- [x] `packages/backend/src/tests/admin-logs.test.ts` (added during validate-phase)
- [x] `packages/backend/src/tests/env-log-dir.test.ts` (added during validate-phase)
- [x] `packages/backend/src/tests/restore.integration.test.ts` (gated by `RUN_DB_TESTS=1`)
- [x] `ci/fixtures/previous-release.sql` + generator
- [x] `.github/workflows/ci.yml` `upgrade-from-fixture` job

*Existing infrastructure covers all automated phase requirements.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| 12-06 row click → prepare POST, clipboard write, banner render, disabled Create Backup | OPS-01 | `packages/web` has no jsdom/testing-library environment; the view model is unit-tested, the DOM wiring is not | Admin → Backups → Prepare restore → Copy; compare copied text to the API response; confirm banner and disabled button |
| 12-03 image `LOG_DIR` writable by UID 1001 and Compose volume parity | OPS-03 | Verified by `docker run` commands when executed, not a committed test or CI step | `docker run --rm cadence-backend:local stat -c '%u %a' /var/log/cadence`; `docker compose config` with `LOG_DIR` override |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or documented manual-only
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter — held at `false`: the two interactive/browser behaviors above have no automated check

**Approval:** validated 2026-12-03 (gsd-nyquist-auditor; 17/19 tasks automated, 2 manual-only)
