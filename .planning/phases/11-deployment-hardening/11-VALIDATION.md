---
phase: 11
slug: deployment-hardening
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-12-03
---

# Phase 11 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 4.1.10 (backend) + Node `fetch` for HTTP assertions; Docker/Compose CLI for image contracts |
| **Config file** | `packages/backend/vitest.config.ts` (setup: `packages/backend/src/tests/setup.ts`) |
| **Quick run command** | `cd packages/backend && npx vitest run src/tests/health.test.ts` |
| **Full suite command** | `cd packages/backend && npx vitest run` (baseline 515 passing / 49 skipped) |
| **Estimated runtime** | ~3s suite; ~2-3 min image build + smoke |

---

## Sampling Rate

- **After every task commit:** `cd packages/backend && npx vitest run src/tests/health.test.ts` (or the file the task touched)
- **After every plan wave:** `cd packages/backend && npx vitest run`
- **Before `/gsd-verify-work`:** full backend suite green + `docker build` succeeds + the CI image-smoke job green
- **Max feedback latency:** 30s for unit checks; image build is the known long pole

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 11-01-01 | 01 | 1 | HARD-02 | T-11-AVAIL-01 | Health stays 503 (not a crash) when Postgres dies | unit | `cd packages/backend && npx vitest run src/tests/health.test.ts` | ❌ W0 | ⬜ pending |
| 11-02-01 | 02 | 2 | HARD-01 | T-11-SUPPLY-01 | Runtime deps backend-only; no react/vite/typescript in image | CI image assertion | `docker run --rm $IMG sh -ec '! test -d node_modules/react && ! test -d node_modules/vite && ! test -d node_modules/typescript'` | ❌ W0 (CI) | ⬜ pending |
| 11-02-02 | 02 | 2 | HARD-01 | T-11-ESCAPE-01 | Non-root UID 1001 and `pg_dump` present | CI image assertion | `test "$(docker run --rm $IMG id -u)" = 1001 && docker run --rm $IMG pg_dump --version` | ❌ W0 (CI) | ⬜ pending |
| 11-02-03 | 02 | 2 | HARD-01 | — | SPA served from the image at `/` and deep links | CI smoke | `curl -fsS localhost:3000/ \| grep -q 'id="root"'` | ❌ W0 (CI) | ⬜ pending |
| 11-03-01 | 03 | 3 | HARD-02 | T-11-CONFIG-01 | Compose gates db→backend, web dev-profiled, backup volume present | contract | `docker compose config --format json` + node assertions | ❌ W0 (CI) | ⬜ pending |
| 11-03-02 | 03 | 3 | HARD-02 | T-11-LEAK-01 | `.env` not baked into image layers; only backup volume writable | CI image assertion | `docker run --rm $IMG sh -ec 'test ! -f .env'`; volume mount check | ❌ W0 (CI) | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/backend/src/tests/health.test.ts` — 200/503 contract for HARD-02
- [ ] Extend `.github/workflows/ci.yml` `Production image migration smoke` with the build/boot/assertions above — HARD-01/HARD-02
- [ ] No shared fixtures needed; existing `src/tests/setup.ts` env defaults suffice
- [ ] Framework install: none (Vitest already present)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `docker compose up` starts only `db` + `backend`, both healthy | HARD-02 | Requires a running Docker daemon and a real Postgres volume | `docker compose up -d && docker compose ps` → `db` healthy, `backend` healthy, no `web` service; then `docker compose --profile dev up -d` shows `web` |
| Backup download round-trip inside the container | HARD-01 | Needs a live DB and a writable volume | `docker compose exec backend ls /var/backups/cadence` after triggering an admin backup; confirm file persists across `docker compose restart backend` |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s for unit checks
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
