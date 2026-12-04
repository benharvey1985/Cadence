# Phase 11: Deployment Hardening - Context

**Gathered:** 2026-12-03
**Status:** Ready for planning

<domain>
## Phase Boundary

Production Docker images contain only what they run, and Docker Compose gates startup on real health. Concretely: one multi-stage Alpine backend image that also builds and serves the web SPA, a Compose stack where health checks actually gate dependents and unhealthy services are surfaced, an image that can execute its own admin backup feature, and CI that proves the image boots and answers. No new product features, no restore UX, no registry publishing.

</domain>

<decisions>
## Implementation Decisions

### Image topology
- **D-01:** Production is a **single container**: the backend image builds `packages/web`, copies `packages/web/dist` into the runtime stage, and the existing SPA-serving block in `packages/backend/src/app.ts` serves it on `:3000`. No separate production web/nginx image — this matches the single-port model already documented in `docs/DEPLOYMENT.md`.
- **D-02:** The existing `web` Compose service (Vite dev server on `:5173`) stays in `docker-compose.yml` but moves behind a `profiles: [dev]` profile (and `Dockerfile.web` is treated as a dev-only target). A plain `docker compose up` must start only `db` + `backend`.
- **D-03:** The runtime stage must not install web dependencies. Runtime `node_modules` is backend-only (workspace-scoped production install or equivalent pruning); the web package contributes only its built `dist`.

### Backups in the production image
- **D-04:** Admin backups must work inside the container: install `postgresql-client` in the runtime stage (for `pg_dump`), create `/var/backups/cadence` owned by the non-root user, mount a named volume there in Compose, and make the path overridable through an env var (`BACKUP_DIR`, default `/var/backups/cadence`). Restore UX, retention, and validation stay in Phase 12.

### CI image validation
- **D-05:** Add a CI job that runs on pull requests: build the production image, boot it against a PostgreSQL 17 service container, then assert (a) `GET /api/health` is 200 with `db: "connected"`, (b) `GET /` returns the SPA HTML, and (c) the container process is non-root. Any failed assertion fails the job.

### the agent's Discretion
- **Health contract (HARD-02) was not discussed.** Recommended default for the planner: make `/api/health` a readiness check that returns **503** when the database probe fails (keep the existing JSON body/fields), use it as the Compose healthcheck for `backend`, and keep `depends_on: service_healthy` for `db → backend`. Preserve the admin health page behavior (it should treat a 503 as "unhealthy", not crash). Timeouts/`start_period`/retries are implementation detail — pick values that tolerate a slow first migration/start.
- Image tagging, registry/publishing, multi-arch builds, and image-size budgets are out of scope unless the planner needs a tag to make Compose work locally.
- Whether the dev web profile is health-gated on `backend` is cosmetic; omit gating if it complicates the dev loop.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Deployment contract
- `docs/DEPLOYMENT.md` — the published single-port model (backend serves the SPA), quick-deploy sequence, migration-from-one-off-container flow, and the `curl /api/health` expectation. Docs and code must end up agreeing.
- `docs/CONFIGURATION.md` — env var table (including the backup path section) that must stay accurate after `BACKUP_DIR` and image changes.
- `.planning/REQUIREMENTS.md` §Deployment Hardening — HARD-01, HARD-02 and their traceability rows.

### Images and Compose
- `Dockerfile` — current multi-stage backend build; the `runner` stage is the base to harden (web build stage, prod-only deps, postgresql-client, backup dir).
- `docker-compose.yml` — `db` healthcheck + `depends_on: service_healthy` already exist; `web` service needs a `dev` profile; backend needs its own health gating/volume.
- `Dockerfile.web` — becomes a dev-only target; decide whether to rename or leave as-is with a comment.
- `.dockerignore` — must not exclude the web build inputs (`packages/web/src`, `index.html`, etc.) once the image builds the SPA.

### Application integration points
- `packages/backend/src/app.ts` — SPA static serving and `/{*path}` fallback gated on `NODE_ENV === 'production'` and the presence of `packages/web/dist`; the copy path in the image must match this relative location.
- `packages/backend/src/routes/health.routes.ts` — current always-200 health response; readiness semantics land here.
- `packages/backend/src/services/admin.service.ts` — `BACKUP_DIR = '/var/backups/cadence'` and the `pg_dump` shell-out that the image must support.
- `packages/backend/src/config/env.ts` — Zod env schema; add `BACKUP_DIR` here if it becomes configurable.
- `packages/web/vite.config.ts` — build `outDir: dist`, `/api` dev proxy (only the dev profile uses the proxy).

### CI conventions
- `.github/workflows/ci.yml` — existing jobs (typecheck/vitest, verification gate, migration matrix) and the Node 22 + npm cache style the new image job must follow.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- Backend `Dockerfile` already has `deps` → `builder` → `runner` Alpine stages, a 1001/cadence non-root user, and a Node-based `HEALTHCHECK` — extend it rather than rewrite.
- `db` healthcheck in `docker-compose.yml` (`pg_isready`, 5s interval) is the pattern to copy for `backend`/`web`.
- `app.ts` already implements the production static + SPA fallback; the missing piece is only that the image never produces `packages/web/dist`.
- `/api/health` already probes the DB with `SELECT 1` and reports `db: 'connected' | 'error'`; only the status code and its consumers need aligning.

### Established Patterns
- npm workspaces at the repo root; single `package-lock.json`. Runtime dependency installation must be workspace-scoped to avoid shipping React/Vite into the API image.
- CI uses `actions/setup-node@v4` with `cache: npm` and `npm ci --frozen-lockfile`; the new job should use the official `docker/setup-buildx-action` + `docker/build-push-action` pattern (build, no push).
- Migrations run from a one-off container (`docker compose run --rm --entrypoint npm backend run db:migrate:prod -w packages/backend`), not at app startup — the health check must not assume migrations have run before the first probe beyond `start_period`.

### Integration Points
- `Dockerfile` builder must add a web build stage and copy its `dist` into the same relative path the backend resolves (`packages/web/dist` next to `packages/backend/dist`).
- `docker-compose.yml`: backend healthcheck (or reliance on image `HEALTHCHECK`), `depends_on` conditions, the `dev` profile for `web`, and the `cadence_backups` named volume.
- `admin.service.ts` reads/writes the backup directory synchronously — the mounted volume must be writable by UID 1001 or the endpoints 500.

</code_context>

<specifics>
## Specific Ideas

- Keep the documented deploy story unchanged from the operator's point of view: `docker compose build backend`, start `db`, migrate, start `backend`, `curl :3000/api/health`. The hardening should make that story true rather than introduce a second port or a reverse-proxy requirement.
- The image should answer "did the SPA ship?" without inspecting the image: `GET /` on a booted container returns the app HTML.

</specifics>

<deferred>
## Deferred Ideas

- Backup restore, retention/pruning, and backup validation — Phase 12.
- Image publishing to GHCR, versioned tags, multi-arch (amd64+arm64) builds — release engineering, not this phase.
- Metrics/structured-log endpoint surface — Phase 12.
- Health-contract discussion was offered and skipped by the user; the planner owns the decision using the recommended readiness default above.

</deferred>

---

*Phase: 11-deployment-hardening*
*Context gathered: 2026-12-03*
