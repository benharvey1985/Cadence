---
phase: 02
slug: training-plan-engine
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-07-17
completed: 2026-07-17
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest ^4.1.10 |
| **Config file** | Embedded in package.json scripts (Phase 1 setup) |
| **Quick run command** | `npm test` |
| **Full suite command** | `npm test` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npm test`
- **After every plan wave:** Run `npm test`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 1 | 1 | PLAN-01 | — | N/A (GET templates is public) | integration | `npx vitest run src/tests/template.test.ts` | ✅ 4 tests | ✅ green |
| 02-01-02 | 1 | 1 | PLAN-02 | T-02-01 | Zod validates plan params; plan creation requires auth | integration | `npx vitest run src/tests/plan.test.ts` | ✅ 15 tests | ✅ green |
| 02-02-01 | 2 | 1 | PLAN-03 | — | N/A (pure computation) | unit | `npx vitest run src/tests/generation.test.ts` | ✅ 6 tests | ✅ green |
| 02-02-02 | 2 | 1 | PLAN-04 | T-02-02 | Plan queries filtered by req.user.id | integration | `npx vitest run src/tests/plan.test.ts` | ✅ 15 tests | ✅ green |
| 02-02-03 | 2 | 1 | PLAN-05 | — | N/A (aggregate query) | unit | `npx vitest run src/tests/plan.test.ts` | ✅ 15 tests | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [x] `src/tests/template.test.ts` — covers PLAN-01 (GET /api/templates) — 4 tests ✓
- [x] `src/tests/plan.test.ts` — covers PLAN-02, PLAN-04, PLAN-05 (plan CRUD + progress) — 15 tests ✓
- [x] `src/tests/generation.test.ts` — covers PLAN-03 (unit test, no HTTP server needed) — 6 tests ✓
- [ ] `src/tests/conftest.mocks.ts` — shared mock factories — not needed (mocks inline per test pattern)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Template seed data accuracy | PLAN-01 | Seed data content correctness requires human review | Run seed, query `GET /api/templates`, verify 5 templates return with correct metadata |
| Periodization splits look reasonable | PLAN-03 | Qualitative check — tools can't assess training plan validity | Generate plans at various distances, review week-by-week output |

All phase behaviors have automated verification for the core logic. Seed data content and periodization quality are verified manually.

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references
- [x] No watch-mode flags
- [x] Feedback latency < 15s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** completed — 56 tests, 6 files, all green ✓
