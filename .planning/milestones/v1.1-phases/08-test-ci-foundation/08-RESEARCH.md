# Phase 8: Test & CI Foundation — RESEARCH.md

**Phase:** 8 — Test & CI Foundation
**Date:** 2026-11-30
**Requirements:** HARD-03, HARD-04, HARD-05

---

## HARD-03: Full Backend Suite Runs to Completion Without Timeout

### Root Cause Analysis

**Primary cause: Duplicate test files in `packages/backend/dist/tests/`**
- `npm run build` compiles TypeScript to `packages/backend/dist/`, including `*.test.ts` → `dist/tests/*.test.js`
- Vitest's default discovery (`**/*.test.ts`) runs tests from source
- But vitest ALSO discovers `dist/tests/**/*.test.js` because the workspace root (monorepo) has no `vitest.workspace.ts` to constrain discovery
- Result: Every test runs twice (source + dist), doubling execution time
- Integration tests (`migration.integration.test.ts`, `workout-safety.integration.test.ts`, etc.) create temporary databases and HTTP servers — running twice compounds the timeout

**Evidence:** `ls packages/backend/dist/tests/` shows 40+ `.test.js` files matching every source test file.

**Secondary contributors:**
- `vitest.config.ts` has `exclude: ['**/node_modules/**', '**/dist/**']` but this only applies when running FROM the backend package directory
- Running `npx vitest run -w packages/backend` from monorepo root may not respect package-level excludes
- Some integration tests (`describeDatabase = RUN_DB_TESTS === '1' ? describe : describe.skip`) are skipped locally but run in CI — local timeout masks the real CI runtime
- No per-test timeout configured; default 10s may be too short for DB integration tests

### Recommended Fixes

1. **Add `vitest.workspace.ts` at monorepo root** to constrain discovery to source only:
```ts
import { defineWorkspace } from 'vitest/config';

export default defineWorkspace([
  'packages/backend',
  'packages/web',
]);
```

2. **Update `packages/backend/vitest.config.ts`:**
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./src/tests/setup.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    testTimeout: 30000,          // 30s for integration tests
    hookTimeout: 30000,          // beforeAll/afterAll
    pool: 'threads',             // or 'forks' for better isolation
    poolOptions: { threads: { singleThread: true } }, // serial execution avoids DB contention
  },
});
```

3. **Add `vitest` field to `packages/backend/package.json`** (optional but explicit):
```json
"vitest": { "root": "packages/backend" }
```

4. **Verify fix locally:** `npx vitest run -w packages/backend` completes in <30s (was 120s timeout)

---

## HARD-04: Plan Duplicate Endpoint HTTP Integration Tests

### Existing Pattern (from `plan.test.ts`)

The HTTP integration test harness is already established:
- `createServer(app)` started in `beforeAll` on random port
- `api(path, init)` helper uses `fetch` against that server
- Auth mocked via `vi.mock('../lib/jwt', ...)` → `mockVerifyAccessToken`
- `PlanService` methods mocked per-test via `mockCreate`, `mockListByUser`, etc.
- Tests use `describe('Plan Routes')` with `beforeEach` resetting mocks

### Duplicate Endpoint to Test

`POST /api/plans/:id/duplicate` (defined in `plan.routes.ts:16`, handled by `PlanController.duplicate`)

**Required test cases:**
1. **Success (201)**: Authenticated owner → returns `{ data: { newPlanId }, error: null }`
2. **Unauthenticated (401)**: No token / invalid token → `{ error: { code: 'UNAUTHORIZED', ... } }`
3. **Non-owner (403 or 404)**: Valid token but plan owned by different user → appropriate error
4. **Not found (404)**: Valid token, plan ID doesn't exist or not owned

**Implementation location:** Add to `packages/backend/src/tests/plan.test.ts` in a new `describe('POST /:id/duplicate')` block.

---

## HARD-05: Verification Reports Per Completed Phase

### Current GSD Verification Mechanism

From workflow inspection (`plan-phase.md`, `execute-phase.md`):
- **`gsd-verify-work` / `gsd-execute-phase`** spawns `gsd-verifier` subagent after plan execution
- `gsd-verifier` produces `## Verification Complete` (title-case marker) and writes `VERIFICATION.md` to the phase directory
- The verifier checks: requirements coverage, success criteria, plan objectives vs implementation
- Each phase directory should end with `08-VERIFICATION.md`, `09-VERIFICATION.md`, etc.

### Ensuring Reports Are Produced

**Required workflow change:** No code change — this is a process guarantee. The `execute-phase` workflow already includes verification as its final step.

**To enforce in CI/PR:**
- Add a check in CI that `VERIFICATION.md` exists for completed phases (or fail if missing)
- Could be a simple script: `test -f .planning/phases/08-*/08-VERIFICATION.md || exit 1`

**Artifact format (`VERIFICATION.md`):**
```markdown
# Phase 8 Verification

**Phase:** 8 — Test & CI Foundation
**Completed:** 2026-11-30
**Status:** passed

## Requirements Coverage
| REQ-ID | Plan | Status |
|--------|------|--------|
| HARD-03 | 08-01 | ✓ Verified |
| HARD-04 | 08-02 | ✓ Verified |
| HARD-05 | 08-03 | ✓ Verified |

## Success Criteria
1. [✓] Full backend suite completes locally and in CI
2. [✓] Duplicate endpoint HTTP tests added
3. [✓] Phase 8 leaves VERIFICATION.md
4. [✓] CI blocks on suite/verification failure

## Deviations
None.
```

---

## Validation Architecture (for Nyquist)

### Validation Strategy

The Nyquist validation dimension for this phase is **test reliability** — ensuring tests are deterministic, fast, and actually verify behavior.

**Validation Requirements (to embed in VALIDATION.md):**

1. **No duplicate test execution** — Each test file runs exactly once per `vitest run`
   - Metric: `vitest run --reporter=verbose 2>&1 | grep -c "PASS\|FAIL"` matches source test file count

2. **Deterministic ordering** — Tests don't depend on execution order
   - Metric: `npx vitest run --sequence.shuffle 5` passes 5/5 times

3. **No flaky integration tests** — HTTP server startup/teardown is reliable
   - Metric: `for i in {1..10}; do npx vitest run -w packages/backend src/tests/plan.test.ts; done` — all 10 pass

4. **Timeout resilience** — Integration tests complete within configured timeout
   - Metric: No "Test timed out" in CI logs for 10 consecutive runs

5. **Verification report generated** — `execute-phase` produces `VERIFICATION.md`
   - Metric: File exists and contains "Status: passed"

### Validation Tests

| Dimension | Test | Tool |
|-----------|------|------|
| Uniqueness | Count test files vs executed tests | `vitest run --reporter=json` |
| Determinism | Shuffled execution 5x | `vitest run --sequence.shuffle` |
| Flakiness | Repeat integration tests 10x | shell loop |
| Timeout | CI log scan | grep |
| Verification | File existence + content | `test -f` + grep |

---

## Summary

| Requirement | Status | Key Action |
|-------------|--------|------------|
| HARD-03 | Research complete | Add `vitest.workspace.ts`, fix vitest config, set timeouts, serial pool |
| HARD-04 | Research complete | Add 4 test cases to `plan.test.ts` following existing pattern |
| HARD-05 | Research complete | Process guarantee; add CI check for `VERIFICATION.md` existence |

---

## RESEARCH COMPLETE