---
status: complete
quick_id: 261204-mn8
completed: 2026-12-04
commit: 8b56c96
---

# Quick Task Summary: Public issue intake

## What shipped

- `.github/ISSUE_TEMPLATE/bug_report.yml` — required reproduction, expected behavior, area, version, browser/device and redacted logs, with search/redaction/latest-release checks.
- `.github/ISSUE_TEMPLATE/feature_request.yml` — problem, proposed solution, alternatives, area, contribution intent and scope checks.
- `.github/ISSUE_TEMPLATE/config.yml` — blank issues disabled; docs, deployment and private security links.
- `SECURITY.md` — supported versions, private advisory path, required report contents, best-effort response and scope.
- `CONTRIBUTING.md` — bug/feature instructions now point at the forms; new label taxonomy with type, triage, status and area labels.
- `README.md` — Contributing section before License.
- Repository settings: created `plans`, `sync` and `deployment` labels; enabled GitHub private vulnerability reporting.

## Verification

- All three issue-template YAML files parse and every body item has a valid type and label.
- `README.md` audit passes: 3 local images, SVG basics clean.
- `gh label list` shows the three new area labels.
- `GET /repos/benharvey1985/Cadence/private-vulnerability-reporting` returns `{"enabled":true}`.

## Notes

- GitHub Discussions are disabled, so setup questions route to the documentation links instead of a discussion.
- Security reports now have a private route; the public `security` label is reserved for non-sensitive hardening work.
- Issue forms only render from the default branch, so this needs the push to `main`.
