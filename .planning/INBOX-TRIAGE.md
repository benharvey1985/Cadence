# GSD Inbox Triage

**Repo:** benharvey1985/Cadence
**Date:** 2026-07-18
**Flags:** none

---

## Summary

| Item | Count |
|------|-------|
| Open issues | 1 |
| Open PRs | 0 |

### Breakdown

| Type | Issues | PRs |
|------|--------|-----|
| Bug | 1 | 0 |
| Feature | 0 | 0 |
| Enhancement | 0 | 0 |
| Unclassified | 0 | 0 |
| No linked issue | — | 0 |

### Gate Violations

None — no open PRs.

---

## Issues

### #4 — Bug — "Register form shows 'An unexpected error occurred' when submitting"

**Author:** benharvey1985
**Labels:** `bug` `needs-triage`
**Created:** 2026-07-18 (0 days ago)

**Review against CONTRIBUTING.md bug report guidelines:**
| Field | Status |
|-------|--------|
| Clear, descriptive title | ✅ |
| Steps to reproduce | ✅ |
| Expected vs actual behavior | ✅ |
| Screenshots or logs | ❌ (minor) |
| Environment details | ✅ |

**Score:** 80% — MOSTLY COMPLETE
**Missing:** Screenshots (minor)

**Labels:** `bug` + `needs-triage` ✓

---

## PRs

None open.

---

## Fix Applied

**Root cause:** `Register.tsx` called `login(email, password)` (a redundant HTTP POST to `/api/auth/login`) after the register response. The login call was unawaited, and a race with `navigate('/dashboard')` could leave partial auth state, causing the catch block to fire with "An unexpected error occurred" / "Registration failed".

**Fix:** Removed the redundant `login()` call. Tokens from the register response are already stored — AuthProvider validates them on mount.

---

## Report

**Reviewed:** 1 issue, 0 PRs
**Gate violations:** 0
**Ready to merge:** 0
**Needing attention:** 0
**Stale (30+ days):** 0
