---
schema_version: 1
open_count: 2
waived_count: 0
fixed_count: 0
total_count: 2
last_updated: 2026-12-04T08:35:29.805Z
---

# Broken Windows Ledger

> Cross-phase defect register. With `workflow.windows_enforce` enabled, `/gsd-ship` blocks while `open_count > 0`.
> Waive with `gsd-tools windows waive <id> "<reason>"` (reason required).
> Mark fixed with `gsd-tools windows fixed <id>`.

| id | phase | kind | file | line | description | status | reason | recorded_at | resolved_at |
|----|-------|------|------|------|-------------|--------|--------|-------------|-------------|
| 1 | 12 | unrun-verify | packages/backend/src/tests/restore.integration.test.ts |  | restore integration suite skipped on this host (no psql/pg_dump on PATH); needs CI or cadence-backend:ci to execute | open |  | 2026-12-03T19:05:11.129Z |  |
| 2 | 13 | deviation | packages/backend/src/services/plan.service.ts |  | Schedule-relevant edits on legacy/intermediate/advanced plans still insert null currentStage into plan_revisions NOT NULL columns | open |  | 2026-12-04T08:35:29.805Z |  |

````json
[
  {
    "id": 1,
    "kind": "unrun-verify",
    "phase": "12",
    "file": "packages/backend/src/tests/restore.integration.test.ts",
    "line": null,
    "description": "restore integration suite skipped on this host (no psql/pg_dump on PATH); needs CI or cadence-backend:ci to execute",
    "status": "open",
    "reason": "",
    "recorded_at": "2026-12-03T19:05:11.129Z",
    "resolved_at": null,
    "milestone": "v1.1"
  },
  {
    "id": 2,
    "kind": "deviation",
    "phase": "13",
    "file": "packages/backend/src/services/plan.service.ts",
    "line": null,
    "description": "Schedule-relevant edits on legacy/intermediate/advanced plans still insert null currentStage into plan_revisions NOT NULL columns",
    "status": "open",
    "reason": "",
    "recorded_at": "2026-12-04T08:35:29.805Z",
    "resolved_at": null,
    "milestone": "v1.2"
  }
]
````
