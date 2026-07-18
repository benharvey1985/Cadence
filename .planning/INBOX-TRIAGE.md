===================================================================
  GSD INBOX TRIAGE — benharvey1985/Cadence — 2026-07-18
===================================================================

META
----
Issue/PR Templates: NONE — `.github/ISSUE_TEMPLATE/` and `.github/PULL_REQUEST_TEMPLATE/` do not exist.
This means no formal template compliance checks can be performed.
Review is based on body completeness heuristics only.

SUMMARY
-------
Open issues: 23    Open PRs: 0
  Bugs:        15   (including 4 mobile)
  Enhancements: 8
  Unclassified: 0

GATE VIOLATIONS (action required)
----------------------------------
None — no open PRs.

ISSUES NEEDING ATTENTION
------------------------
All issues are well-formed: each has a clear title, severity, description, affected files,
and fix required. No issues are missing critical sections.

  #5  [enhancement] Backend should auto-migrate database schema on startup
    Score: ~80% complete
    Age: 6 days
    Labels: enhancement, needs-triage, needs-review ✓
    Notes: Has triage+review labels but no linked PR. Well-described with ACs.

  #9  [bug] Auth tokens stored in localStorage (XSS vulnerability)
    Score: ~85% complete
    Age: 1 day
    Labels: bug, auth, security
    Notes: Already fixed by commit 2c72b05 (not yet pushed). Should be closed.

  #11 [bug] Mobile auth broken — backend no longer returns tokens in response body
    Score: ~90% complete
    Age: <1 day
    Labels: bug, mobile → needs-triage

  #12 [bug] Mobile refresh endpoint expects tokens in response body
    Score: ~90% complete
    Age: <1 day
    Labels: bug, mobile → needs-triage (blocks on #11)

  #13 [bug] AdminUsers.tsx always calls /disable endpoint
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #14 [bug] Hardcoded /api/auth/refresh URL bypasses API_BASE
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #15 [bug] Retry response JSON parsing throws uncaught SyntaxError
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #16 [bug] Mobile restoreSession doesn't validate token against server
    Score: ~90% complete
    Age: <1 day
    Labels: bug, mobile → needs-triage

  #17 [bug] loggingIds never cleaned up on quick-done/skip success
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #18 [bug] isSkipped detection uses strict equality with type mismatch
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #19 [bug] user.name always set to null from /auth/me
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #20 [bug] Logout leaves stale cookies if API call fails
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #21 [enhancement] /auth/me error silently swallowed — no user feedback
    Score: ~85% complete
    Age: <1 day
    Labels: enhancement → needs-review

  #22 [bug] Clubs page has double navigation on card click
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #23 [bug] DayCell uses window.location.href instead of React Router
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #24 [enhancement] ProtectedRoute has no error state rendering
    Score: ~85% complete
    Age: <1 day
    Labels: enhancement → needs-review

  #25 [bug] Mobile refresh sends refresh token in body — backend changed
    Score: ~90% complete
    Age: <1 day
    Labels: bug, mobile → needs-triage (blocks on #11)

  #26 [bug] Unused function getWeeksInMonth in MileageChart.tsx
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #27 [bug] Inconsistent distanceKm typing across components
    Score: ~90% complete
    Age: <1 day
    Labels: bug → needs-triage

  #28 [enhancement] Missing explicit credentials: 'include' on fetch calls
    Score: ~85% complete
    Age: <1 day
    Labels: enhancement → needs-review

  #29 [enhancement] AuthContext /auth/me fires on every mount with no dedup
    Score: ~85% complete
    Age: <1 day
    Labels: enhancement → needs-review

  #30 [enhancement] AuthContext /auth/me response type omits name field
    Score: ~85% complete
    Age: <1 day
    Labels: enhancement → needs-review

  #31 [enhancement] Repetitive error-parsing pattern — should be extracted
    Score: ~85% complete
    Age: <1 day
    Labels: enhancement → needs-review

READY TO MERGE
--------------
None — no open PRs.

STALE ITEMS (>30 days, no activity)
------------------------------------
None.

===================================================================
