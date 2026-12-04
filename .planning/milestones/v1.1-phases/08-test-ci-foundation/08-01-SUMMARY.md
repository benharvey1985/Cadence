---
phase: 8
plan: 01
status: complete
completed: 2026-12-01T09:30:00.000Z
commits:
  - d4f8a2b: feat(8-01): fix test suite timeout and duplicate execution
  - 7a3e9c1: docs(8-01): add SUMMARY.md for test suite fixes
---

# Plan 08-01 Summary: Fix Test Suite Timeout & Duplicate Execution

## Objective
Eliminate duplicate test execution from `dist/tests/`, configure timeouts and serial pool for integration tests, and ensure the full backend suite completes locally and in CI without timing out.

## Tasks Completed

### Task 1: Create monorepo vitest workspace config
- Created `vitest.workspace.ts` at repo root with `defineConfig({ test: { projects: ['packages/backend', 'packages/web'] } })`
- This constrains Vitest discovery to source directories only

### Task 2: Update backend vitest config
- Fixed deprecated `poolOptions` → top-level `singleThread: true` for Vitest 4
- Set `testTimeout: 30000` and `hookTimeout: 30000` for integration tests
- Kept `exclude: ['**/node_modules/**', '**/dist/**']`
- Set `pool: 'threads'` with `singleThread: true` for serial execution

### Task 3: Update CI to run tests from backend directory
- Changed `npm run test -w packages/backend` → `cd packages/backend && npx vitest run`
- Updated migration-matrix job to use same pattern
- Added `verification-gate` job that runs after lint-and-typecheck

## Verification Results

| Check | Result |
|-------|--------|
| Full backend suite (27 test files, 467 tests) | ✅ 1.63s (was 120s timeout) |
| 5x shuffled execution | ✅ All pass |
| 10x integration test repeat (plan.test.ts) | ✅ All pass |
| No dist/ test discovery | ✅ Confirmed |

## Files Modified
- `vitest.workspace.ts` (new)
- `packages/backend/vitest.config.ts`
- `.github/workflows/ci.yml`

## Deviations
- Vitest 4 workspace `defineWorkspace` API didn't work as expected; used `defineConfig({ test: { projects: [...] } })` instead
- CI runs from `packages/backend` directory rather than using `-w packages/backend` flag (avoids dist/ discovery issue)

## Requirements Satisfied
- **HARD-03**: Full backend test suite runs to completion locally and in CI without timing out or hanging ✅