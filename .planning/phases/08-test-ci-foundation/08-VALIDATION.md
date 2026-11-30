---
phase: 8
slug: test-ci-foundation
date: 2026-11-30
validation_version: 1
nyquist_enabled: true
---

# Phase 8 Validation Strategy

**Phase:** 8 — Test & CI Foundation
**Goal:** Trustworthy test suite, HTTP coverage for duplicate endpoint, verification reports per phase.

---

## Validation Architecture

### Dimension 1: Test Uniqueness (No Duplicate Execution)

**Requirement:** Each test file executes exactly once per `vitest run`.

**Validation Test:**
```bash
# Count source test files
SOURCE_COUNT=$(find packages/backend/src/tests -name '*.test.ts' | wc -l)
# Count executed tests from vitest JSON reporter
EXEC_COUNT=$(npx vitest run -w packages/backend --reporter=json 2>/dev/null | jq '.testFiles | length')
# Assert equality
test "$SOURCE_COUNT" -eq "$EXEC_COUNT"
```

**Pass Criteria:** `SOURCE_COUNT == EXEC_COUNT` (no dist/ duplicates)

---

### Dimension 2: Deterministic Execution (Order Independence)

**Requirement:** Test results don't depend on execution order.

**Validation Test:**
```bash
for seed in {1..5}; do
  npx vitest run -w packages/backend --sequence.shuffle --sequence.seed=$seed || exit 1
done
```

**Pass Criteria:** All 5 shuffled runs pass.

---

### Dimension 3: Integration Test Flakiness

**Requirement:** HTTP server startup/teardown and DB operations are reliable.

**Validation Test:**
```bash
for i in {1..10}; do
  npx vitest run -w packages/backend src/tests/plan.test.ts || exit 1
done
```

**Pass Criteria:** 10/10 consecutive passes.

---

### Dimension 4: Timeout Resilience

**Requirement:** All tests complete within configured timeouts.

**Validation Test:**
```bash
# In CI: scan logs for timeout messages
# Locally: verify testTimeout and hookTimeout are respected
npx vitest run -w packages/backend --reporter=verbose 2>&1 | grep -i "timeout" && exit 1 || true
```

**Pass Criteria:** Zero timeout messages in 10 consecutive CI runs.

---

### Dimension 5: Verification Report Generation

**Requirement:** Each completed phase produces a `VERIFICATION.md` with `status: passed`.

**Validation Test:**
```bash
# After execute-phase completes
test -f ".planning/phases/08-test-ci-foundation/08-VERIFICATION.md"
grep -q "Status: passed" .planning/phases/08-test-ci-foundation/08-VERIFICATION.md
```

**Pass Criteria:** File exists and contains `Status: passed`.

---

## Coverage Mapping

| Requirement | Validation Dimensions |
|-------------|----------------------|
| HARD-03 (full suite completes) | 1, 2, 3, 4 |
| HARD-04 (duplicate HTTP tests) | 1, 3 |
| HARD-05 (verification reports) | 5 |

---

## CI Integration

Add to `.github/workflows/ci.yml` (lint-and-typecheck job):

```yaml
- name: Validate test uniqueness
  run: |
    SOURCE=$(find packages/backend/src/tests -name '*.test.ts' | wc -l)
    EXEC=$(npx vitest run -w packages/backend --reporter=json 2>/dev/null | jq '.testFiles | length')
    test "$SOURCE" -eq "$EXEC"

- name: Validate verification report
  run: |
    # After execute-phase would run in a future phase
    # For now just check the pattern works
    echo "Verification gate: VERIFICATION.md must exist for completed phases"
```

---

## Acceptance Thresholds

| Dimension | Threshold |
|-----------|-----------|
| Uniqueness | 100% (exact match) |
| Determinism | 5/5 shuffled runs pass |
| Flakiness | 10/10 repeats pass |
| Timeout | 0 timeout messages in 10 CI runs |
| Verification | File exists + "Status: passed" |

---