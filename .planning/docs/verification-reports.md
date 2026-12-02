# Verification Reports — Reference

How GSD produces and enforces `VERIFICATION.md` for completed phases.

---

## Production Mechanism

**Workflow:** `gsd-execute-phase` → `gsd-verify-work` (or `gsd-execute-phase` auto-runs verifier at end)

**Agent:** `gsd-verifier` subagent

**Output:** `VERIFICATION.md` in the phase directory (e.g., `.planning/phases/08-test-ci-foundation/08-VERIFICATION.md`)

**Completion Marker:** `## Verification Complete` (title-case)

---

## VERIFICATION.md Format

```markdown
# Phase 8 Verification

**Phase:** 8 — Test & CI Foundation
**Completed:** 2026-12-01
**Status:** passed

## Requirements Coverage
| REQ-ID | Plan | Status |
|--------|------|--------|
| HARD-03 | 08-01 | ✓ Verified |
| HARD-04 | 08-02 | ✓ Verified |
| HARD-05 | 08-03 | ✓ Verified |

## Success Criteria
1. [✓] Full backend test suite completes locally and in CI
2. [✓] Duplicate endpoint HTTP tests added
3. [✓] Phase 8 leaves VERIFICATION.md
4. [✓] CI blocks on suite/verification failure

## Deviations
None.
```

---

## Verification Process

The `gsd-verifier` agent:
1. Reads all `PLAN.md` files in the phase directory
2. Reads `ROADMAP.md` (phase goals + success criteria)
3. Reads `REQUIREMENTS.md` (requirement IDs mapped to this phase)
4. Reads `CONTEXT.md` (if exists — decisions from discuss-phase)
5. Reads `RESEARCH.md` (if exists — technical research)
6. Verifies:
   - All phase requirements covered by at least one plan
   - All success criteria from ROADMAP.md satisfied
   - All `must_haves` from plans implemented
   - All decisions from CONTEXT.md reflected in implementation
   - No uncovered requirements or decisions

---

## Manual Trigger

```bash
/gsd-verify-work 8
```

Or via GSD SDK:
```bash
gsd-sdk query verify-phase 8
```

---

## CI Gate: Verification Report Existence

**Job:** `verification-gate` in `.github/workflows/ci.yml`

**Runs after:** `lint-and-typecheck`

**Checks:**
1. Iterates `.planning/phases/*/` directories
2. For each **executed** phase (has at least one `*-PLAN.md` **and** at least one `*-SUMMARY.md`):
   - Verifies `*-VERIFICATION.md` exists
   - Verifies it reports a passed status in any accepted form: frontmatter `status: passed`, body `**Status:** passed`, or the literal `Status: passed`
3. Skips merely-planned phases (plans but no summaries) — they are not complete yet
4. Fails build if any required report is missing or not passed

**Example check script:**
```bash
node -e "
const fs = require('fs');
const path = require('path');
const phasesDir = '.planning/phases';
const dirs = fs.readdirSync(phasesDir).filter(d => fs.statSync(path.join(phasesDir, d)).isDirectory());
let missing = 0;
for (const dir of dirs) {
  const phaseDir = path.join(phasesDir, dir);
  const plans = fs.readdirSync(phaseDir).filter(f => f.endsWith('-PLAN.md'));
  const summaries = fs.readdirSync(phaseDir).filter(f => f.endsWith('-SUMMARY.md'));
  if (plans.length > 0 && summaries.length > 0) {
    const ver = fs.readdirSync(phaseDir).find(f => f.endsWith('-VERIFICATION.md'));
    if (!ver) {
      console.error('MISSING:', dir, 'has executed plans but no VERIFICATION.md');
      missing++;
    } else {
      const content = fs.readFileSync(path.join(phaseDir, ver), 'utf8');
      const passed =
        /(^|\n)status:\s*passed\s*($|\n)/i.test(content) ||
        /(^|\n)\*\*Status:\*\*\s*passed/i.test(content) ||
        content.includes('Status: passed');
      if (!passed) {
        console.error('FAILED:', dir, 'VERIFICATION.md does not report passed status');
        missing++;
      }
    }
  }
}
if (missing > 0) process.exit(1);
console.log('All executed phases have passing VERIFICATION.md');
"
```

---

## Integration with GSD Workflow

| Step | Artifact | Producer |
|------|----------|----------|
| Plan | `PLAN.md` | `gsd-planner` |
| Execute | `SUMMARY.md` + commits | `gsd-executor` |
| Verify | `VERIFICATION.md` | `gsd-verifier` |
| CI Gate | Build passes/fails | GitHub Actions |

---

## Notes for Future Phases

- **Prefer the verifier** — `VERIFICATION.md` should normally be produced by the verifier agent after execution. Backfilling by hand is acceptable only when the verifier was skipped at completion and the report cites live, re-runnable evidence (as done for Phases 8 and 9 on 2026-12-02).
- **The CI gate only checks for existence + a passed status** — detailed content is for human review
- **Planned-only phases are skipped** — a phase with plans but no summaries has not been executed and is not required to have a report
- **If verification fails:** Run `/gsd-verify-work <phase>` locally, review output, fix gaps, re-run

---

*Reference: `.planning/docs/verification-reports.md`*
*Generated: 2026-12-01 during Phase 8 execution*