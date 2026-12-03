---
phase: 11
slug: deployment-hardening
status: approved
nyquist_compliant: true
wave_0_complete: true
created: 2026-12-03
updated: 2026-12-03
---

# Phase 11 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Updated after plan revisions: task IDs and wave numbers now match `11-01-PLAN.md` … `11-04-PLAN.md`.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.1.10 (backend) + Node `fetch` for HTTP assertions; Docker/Compose CLI for image contracts |
| **Config file** | `packages/backend/vitest.config.ts` (setup: `packages/backend/src/tests/setup.ts`) |
| **Quick run command** | `cd packages/backend && npx vitest run src/tests/health.test.ts src/tests/db-pool.test.ts` |
| **Full suite command** | `cd packages/backend && npx vitest run` (baseline 515 passing / 49 skipped) |
| **Estimated runtime** | ~3s suite; ~2-3 min image build + smoke |

---

## Sampling Rate

- **After every task commit:** `cd packages/backend && npx vitest run <file the task touched>` (or the task's grep/YAML gate for build-only tasks)
- **After every plan wave:** `cd packages/backend && npx vitest run`
- **Before `/gsd-verify-work`:** full backend suite green + `docker build` succeeds + the extended `production-image-smoke` CI job green
- **Max feedback latency:** 30s for unit checks; image build is the known long pole

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | Covered By |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|------------|
| 11-01-01 | 01 | 1 | HARD-02 | T-11-02 | `/api/health` 200/connected/ok vs 503/error/degraded, same envelope | unit | `cd packages/backend && npx vitest run src/tests/health.test.ts` | 11-01 T1 (creates test) |
| 11-01-02 | 01 | 1 | HARD-02 | T-11-01 | Pool error listener keeps process alive across a DB restart | unit | `cd packages/backend && npx vitest run src/tests/db-pool.test.ts` | 11-01 T2 (creates test) |
| 11-02-01 | 02 | 1 | HARD-01 | T-11-09 | `BACKUP_DIR` schema-validated, default `/var/backups/cadence`, no hardcoded path | unit + grep | `cd packages/backend && npx vitest run src/tests/admin.test.ts && npx tsc --noEmit` | 11-02 T1 |
| 11-02-02 | 02 | 1 | HARD-01 | T-11-06 / T-11-07 | Four-stage image, backend-only runtime deps, SPA dist, `pg_dump`, UID 1001, writable backup dir | image build + assertions | `docker build --tag cadence-backend:local . && docker run --rm cadence-backend:local sh -ec '...'` (full command in 11-02 T2) | 11-02 T2 |
| 11-03-01 | 03 | 2 | HARD-02 | T-11-11 / T-11-12 | Compose: `web` dev-profiled, `db`→`backend` `service_healthy`, backup volume at `BACKUP_DIR` | contract | `docker compose config --format json` + `node -e` assertions (11-03 T1) | 11-03 T1 |
| 11-03-02 | 03 | 2 | HARD-02 | T-11-14 | Docs match shipped image: 503, dev profile, `down -v`, custom `BACKUP_DIR` ownership, blocking `execSync` | docs grep | grep chain in 11-03 T2 | 11-03 T2 |
| 11-04-01 | 04 | 3 | HARD-01 | T-11-05 | CI asserts image contents: no react/vite/typescript, no `.env`, SPA dist, `pg_dump`, UID 1001 | CI structural | `node -e "require('yaml').parse(...)"` + greps (11-04 T1) | 11-04 T1 |
| 11-04-02 | 04 | 3 | HARD-01 / HARD-02 | T-11-16 / T-11-17 | CI boots image: 200/connected + SPA + non-root; dead DB 503/error with process alive; compose contract | CI structural + runtime | YAML parse + greps for `set -euo pipefail`/`trap`/no `\|\| true` (11-04 T2); real gate is the PR job | 11-04 T2 |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `packages/backend/src/tests/health.test.ts` — owned by 11-01 Task 1
- [x] `packages/backend/src/tests/db-pool.test.ts` — owned by 11-01 Task 2
- [x] Extended `.github/workflows/ci.yml` `production-image-smoke` job — owned by 11-04 Tasks 1-2
- [x] No shared fixtures needed; existing `src/tests/setup.ts` env defaults suffice
- [x] Framework install: none (Vitest already present)

All Wave 0 gaps have an owning task in wave 1 or wave 3, so no separate Wave 0 execution step is required.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `docker compose up` starts only `db` + `backend`, both healthy | HARD-02 | Requires a running Docker daemon and a real Postgres volume | `docker compose up -d && docker compose ps` → `db` healthy, `backend` healthy, no `web` service; then `docker compose --profile dev up -d` shows `web` |
| Backup download round-trip inside the container | HARD-01 | Needs a live DB and a writable volume | `docker compose exec backend ls /var/backups/cadence` after triggering an admin backup; confirm the file persists across `docker compose restart backend` |
| Overriding `BACKUP_DIR` to a custom path | HARD-01 | Docker only seeds volume ownership for the default image path; a custom path needs pre-created ownership | With `BACKUP_DIR=/data/backups`, pre-create the dir with UID 1001 (bind mount or one-off root container) before starting; verify `docker compose exec backend test -w /data/backups` |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 30s for unit checks
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved (2026-12-03)
