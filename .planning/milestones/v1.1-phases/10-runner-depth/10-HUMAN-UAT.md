---
status: complete
phase: 10-runner-depth
source: [10-VERIFICATION.md]
started: 2026-12-02T08:45:00Z
updated: 2026-12-02T10:15:00Z
---

## Current Test

[all tests complete — 3/3 passed via Playwright MCP against local dev stack]

## Tests

### 1. Race goal "Ahead by" margin
expected: Set a target slower than the projection, open Plans. Badge reads "Ahead by <non-zero duration>", no "00:00". Regression check for W-001 (fixed in 5853afa).
result: pass
evidence: Plan "UAT Race Goal" (10K, target 1:10:00, projection 47:57) renders Target 1:10:00 / Projected 47:57 / "Ahead by 22:03" in the Race goal region. |4200 − 2877| = 1323s = 22:03.

### 2. Celebration toast appearance and one-shot acknowledgement
expected: After a PR/streak-triggering run, the dashboard shows one toast per milestone, announced politely, no auto-dismiss; dismissing and reloading does not bring it back.
result: pass
evidence: Region "Milestone celebrations" renders article "New 5K personal record" with "23:00 · 4:36/km" and a "Dismiss: New 5K personal record" button. After dismissing, the toast is gone and does not reappear after a dashboard reload (celebration seenAt persisted).

### 3. Two-account share flow
expected: Share a plan by email; the recipient sees an independent paused copy with a "Shared" badge; the sender's plan and workouts are unchanged.
result: pass
evidence: Account B (uat-b@example.com) shows the shared plan with "Shared" + "paused" badges and the "Shared with you" fallback line, plus Share/Resume actions. Sender's source plan remains active with 8 weeks, 3 workout logs, and 1 PR; no source mutation.

## Summary

total: 3
passed: 3
issues: 0
pending: 0
skipped: 0
blocked: 0

## Gaps

### G-01 (product, not a code defect) — share rewrites the race date
Sharing sets the recipient copy's `startDate` to the next beginner start date and `raceDate = startDate + durationWeeks*7 − 1` (plan.service.ts:530-531, as specified by 10-03-PLAN). For a source plan targeting a fixed race date (2027-03-01), the recipient copy targets 2027-01-30 — the calendar goal silently moves. Source plan/timeline are unaffected. Needs a product decision (preserve `source.raceDate` and rebase weeks onto it, or surface the changed date in the share UI).

### G-02 (minor) — repeat shares create duplicate copies
Two POSTs of the same plan to the same recipient produce two independent copies with no dedupe or confirmation. Arguably correct ("each share is a new copy"), but it is easy to double-submit. Not a regression; no idempotency key on the endpoint.

### Observation — `Shared by {name}` never renders
`sharedFromUser` id is stored but no API relation/join is returned, so the UI-SPEC state degrades to the contracted "Shared with you" fallback (already logged for Phase 11 in 10-05-SUMMARY).
