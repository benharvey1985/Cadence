# Security policy

Cadence stores training and account data on your own server. A vulnerability can
expose that data or the host it runs on, so please report it privately.

## Supported versions

Cadence is self-hosted and fixes land on `main` first, then the latest release
tag. Security fixes are applied to the latest minor release; older tags are
best-effort only.

| Version | Supported |
| --- | --- |
| 1.3.x | Yes |
| < 1.3 | No — upgrade to the latest release |

## Reporting a vulnerability

**Do not open a public issue.** Use GitHub private vulnerability reporting:

<https://github.com/benharvey1985/Cadence/security/advisories/new>

If that link is unavailable, open a normal issue that says only "security
report — please contact me" and a maintainer will open a private channel. Do not
put exploit details, credentials or user data in the public issue.

Please include:

- The affected version, tag or commit.
- How Cadence is deployed (Docker Compose, reverse proxy, TLS, single host).
- A reproduction or proof of concept, with secrets and personal data removed.
- The impact you believe it has (data exposure, privilege escalation, denial of
  service, host compromise, and so on).
- Any suggested fix or mitigation.

## What to expect

This is a volunteer, MIT-licensed project with no bug bounty and no guaranteed
response time. We aim to acknowledge a report within five working days, confirm
or reject it, prepare a fix and coordinate disclosure with you. Please give us a
reasonable window before publishing details.

## Scope

In scope:

- Authentication, session handling and authorization boundaries.
- SQL injection, XSS, SSRF, path traversal and unsafe deserialization.
- Exposure of secrets, refresh cookies, backups or another user's data.
- Docker image, migration and restore-path safety.
- Offline sync visibility and deletion behavior.

Out of scope:

- Findings that require a compromised host, admin account or physical access.
- Missing rate limits without a demonstrated impact.
- Public dependency advisories with no exploitable path in Cadence — open a
  normal bug if Cadence is affected.
- Self-hosted deployments that expose the app over plain HTTP by choice; the
  deployment docs cover TLS and cookie settings.
