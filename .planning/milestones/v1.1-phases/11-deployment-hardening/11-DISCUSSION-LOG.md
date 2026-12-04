# Phase 11: Deployment Hardening - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-03
**Phase:** 11-deployment-hardening
**Areas discussed:** Image topology, Backups in the production image, CI image validation

---

## Image topology

| Option | Description | Selected |
|--------|-------------|----------|
| Single backend image serves the SPA | One image builds packages/web, copies dist, backend serves SPA on :3000; matches docs/DEPLOYMENT.md | ✓ |
| Two production containers | nginx/Caddy static web image + API-only backend | |

**User's choice:** Single backend image serves the SPA
**Notes:** No reverse proxy, one port to expose and health-gate.

---

## Dev web service

| Option | Description | Selected |
|--------|-------------|----------|
| Keep it, dev-only Compose profile | Vite service behind `profiles: [dev]`; plain `docker compose up` starts db + backend | ✓ |
| Remove it from Compose entirely | Delete web service + Dockerfile.web; host-side `npm run dev -w packages/web` | |
| Leave as is | Only harden the backend image | |

**User's choice:** Keep it, dev-only Compose profile
**Notes:** Contributors opt in with `--profile dev`; production stays single-container.

---

## Backups in the production image

| Option | Description | Selected |
|--------|-------------|----------|
| Make admin backups work in-container | postgresql-client, /var/backups/cadence owned by non-root, named volume, env override | ✓ |
| Binary + permissions only, no volume | Backups written inside the container and lost on recreate | |
| Defer all of it to Phase 12 | Keep images lean; Phase 12 owns pg_dump, volume, restore | |

**User's choice:** Make admin backups work in-container
**Notes:** Restore UX and retention remain Phase 12.

---

## CI image validation

| Option | Description | Selected |
|--------|-------------|----------|
| Build + boot + smoke assertions | On PR: build image, boot with PG17 service, assert health 200/db connected, `/` returns SPA, non-root UID | ✓ |
| Build only | Docker build both targets, no runtime assertions | |
| Smoke job on main only | Keep PRs fast | |
| No CI image changes | Rely on local builds | |

**User's choice:** Build + boot + smoke assertions
**Notes:** Fails the PR if the image cannot serve the app or runs as root.

---

## the agent's Discretion

- Health contract (HARD-02) was offered but not selected. Planner owns it with the recommended default: DB-aware readiness returning 503, preserved JSON body, Compose healthcheck + `depends_on: service_healthy`.
- Compose healthcheck intervals/`start_period`/retries, image tagging, whether the dev web profile is gated on backend.

## Deferred Ideas

- Restore/retention/validation → Phase 12.
- GHCR publishing, versioned tags, multi-arch builds → release engineering, not this phase.
- Metrics/structured-log endpoint surface → Phase 12.
