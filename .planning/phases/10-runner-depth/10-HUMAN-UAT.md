---
status: partial
phase: 10-runner-depth
source: [10-VERIFICATION.md]
started: 2026-12-02T08:45:00Z
updated: 2026-12-02T08:45:00Z
---

## Current Test

number: 1
name: Race goal "Ahead by" margin
expected: |
  With a target slower than the projection, the Plans page shows
  "Ahead by <non-zero duration>" (e.g. "Ahead by 3:40") — never "00:00".
awaiting: user response

## Tests

### 1. Race goal "Ahead by" margin
expected: Set a target slower than the projection, open Plans. Badge reads "Ahead by <non-zero duration>", no "00:00". Regression check for W-001 (fixed in 5853afa).
result: [pending]

### 2. Celebration toast appearance and one-shot acknowledgement
expected: After a PR/streak-triggering run, the dashboard shows one toast per milestone, announced politely, no auto-dismiss; dismissing and reloading does not bring it back.
result: [pending]

### 3. Two-account share flow
expected: Share a plan by email; the recipient sees an independent paused copy with a "Shared" badge; the sender's plan and workouts are unchanged.
result: [pending]

## Summary

total: 3
passed: 0
issues: 0
pending: 3
skipped: 0
blocked: 0

## Gaps
