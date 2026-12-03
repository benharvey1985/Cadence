---
phase: "12"
slug: "ops-observability"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-03"
---

# Phase 12 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.1.10 |
| **Config file** | `packages/backend/vitest.config.ts` |
| **Quick run command** | `cd packages/backend && npx vitest run src/tests/<file>.test.ts` |
| **Full suite command** | `cd packages/backend && npx vitest run` |
| **Estimated runtime** | ~10 seconds (full suite) |

---

## Sampling Rate

- **After every task commit:** Run the task's targeted `npx vitest run src/tests/<file>.test.ts`
- **After every plan wave:** Run `cd packages/backend && npx vitest run`
- **Before `/gsd-verify-work`:** Full suite must be green, `npm run typecheck` clean, new CI upgrade job green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| TBD | TBD | 0 | OPS-01 | T-12-CR | restore prepare rejects traversal/missing/empty/wrong-format without touching the DB | unit | `npx vitest run src/tests/restore-prepare.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | 1 | OPS-01 | — | prepared restore returns the exact command and flips maintenance | unit | `npx vitest run src/tests/restore-prepare.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | 1 | OPS-01 | — | restore script aborts on snapshot failure / bad header / truncation / wrong confirmation / psql failure | unit (spawn + fake docker) | `npx vitest run src/tests/restore-script.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | 2 | OPS-01 | — | drop public+drizzle, restore dump, ledger preserved | integration (`RUN_DB_TESTS=1`) | `RUN_DB_TESTS=1 npx vitest run src/tests/restore.integration.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | 2 | OPS-01 | — | failed/invalid restore leaves current DB untouched | integration | same file — row counts before/after | ❌ W0 | ⬜ pending |
| TBD | TBD | 1 | OPS-02 | — | `upgrade.sh` aborts before migrate on backup failure; writes `.upgrade-state.json` | unit (spawn + fake docker) | `npx vitest run src/tests/upgrade-script.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | 2 | OPS-02 | — | `db:migrate:prod` upgrades a previous-release dump | CI e2e | `upgrade-from-fixture` job | ❌ W0 (job) | ⬜ pending |
| TBD | TBD | 1 | OPS-03 | — | `/api/metrics` shape, no PII keys, buckets sum to request count | unit | `npx vitest run src/tests/metrics.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | 1 | OPS-03 | — | route normalization avoids cardinality explosion | unit | same file | ❌ W0 | ⬜ pending |
| TBD | TBD | 1 | OPS-03 | — | maintenance guard: POST 503, GET 200, health/metrics exempt | unit | `npx vitest run src/tests/maintenance.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | 1 | OPS-03 | — | health body carries `mode` in both states | unit | `npx vitest run src/tests/health.test.ts` (extend) | ✅ extend | ⬜ pending |
| TBD | TBD | 1 | OPS-03 | — | `cadence.log` JSON lines rotate at threshold, `.1` keeps previous | unit | `npx vitest run src/tests/rotating-file-stream.test.ts` | ❌ W0 | ⬜ pending |
| TBD | TBD | 2 | OPS-03 | — | booted image serves `/api/metrics` + `/api/health` with DB signals | CI e2e | extend `production-image-smoke` | ✅ extend | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/backend/src/tests/maintenance.test.ts` — OPS-03 guard
- [ ] `packages/backend/src/tests/metrics.test.ts` — OPS-03 shape/normalization
- [ ] `packages/backend/src/tests/restore-prepare.test.ts` — OPS-01 validation
- [ ] `packages/backend/src/tests/restore-script.test.ts` — OPS-01 script exit codes (spawn + fake `docker`)
- [ ] `packages/backend/src/tests/upgrade-script.test.ts` — OPS-02 script exit codes
- [ ] `packages/backend/src/tests/rotating-file-stream.test.ts` — OPS-03 rotation
- [ ] `packages/backend/src/tests/restore.integration.test.ts` — gated by `RUN_DB_TESTS=1`
- [ ] `ci/fixtures/previous-release.sql` — OPS-02 fixture (generated once, committed)
- [ ] `.github/workflows/ci.yml` `upgrade-from-fixture` job — OPS-02 e2e

*No framework install needed (vitest present); no shared fixtures beyond a `mkdtemp` helper.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Host-side `docker compose run` volume/env inheritance for the restore command | OPS-01 | Needs a real Docker daemon; CI probe only | Run `scripts/restore.sh <fixture>` against a throwaway Compose stack and confirm the dump reaches `psql` |

*All other phase behaviors have automated verification.*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
