# Deferred Items — Phase 14, Plan 02

Out-of-scope failures discovered while running the full Playwright suite for the
first time in this environment (browsers were not installed). None are caused by
the SEC-01 client/helper change; all are stale specs or mocks against app code
that moved earlier. Do not fix as part of 14-02.

| Spec | Failure | Likely cause |
|------|---------|--------------|
| `e2e/specs/weekly.spec.ts:7` | `getByText('Week of')` never appears | `WeeklyView.tsx` renders the plan name / "Weekly training", never "Week of"; assertion is stale |
| `e2e/specs/weekly.spec.ts:31` | `Rest day` not found | Same page crash: `DayCell` calls `formatWorkoutType(undefined)` on the stale `createMockWeeklyData()` shape (`Cannot read properties of undefined (reading 'replace')`), unmounting the tree |
| `e2e/specs/navigation.spec.ts:15` | Feed link click times out after `/week` | Consequence of the same weekly-page crash: the React tree unmounts, so the nav disappears |
| `e2e/specs/admin.spec.ts:89` | expects `/toggle-active`, request is `/admin/users/:id/disable` | Admin UI now calls `disable`/`enable`; assertion predates it |

`e2e/specs/auth.spec.ts` (13 tests) is green, including the new reload test.
