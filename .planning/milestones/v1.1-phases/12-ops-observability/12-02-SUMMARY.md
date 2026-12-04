---
phase: 12-ops-observability
plan: 02
subsystem: api
tags: [express, metrics, observability, perf_hooks, pg-pool, ci-smoke, vitest]

requires:
  - phase: 12-ops-observability
    provides: maintenance guard with /api/health + /api/metrics allowlist, health `mode` field
  - phase: 11-deployment-hardening
    provides: single production image, 200/503 readiness contract, production-image-smoke job
provides:
  - public JSON GET /api/metrics with process, DB pool/probe and HTTP route-class aggregates
  - bounded route-class normalization (UUID/numeric -> :id, long token -> :token, 50-class cap -> other)
  - ci/assert-metrics.mjs wired into the production image smoke job
affects: [12-ops-observability docs plan (12-07), external uptime monitors, admin health UI]

actuals:
  tokens: 5414
  tasks: 3
  commits: 3
  plan_head_before: 03e8ea42922b1dc13d4e77eec2836b3112c9d001
  plan_head_after: c8e84ee

tech-stack:
  added: []
  patterns:
    - "Finish-only HTTP middleware captures the route class before routing, then records on res 'finish'"
    - "Single module-scoped metrics store with a bounded reservoir and a hard class cap"
    - "CI asserts the booted container's response body, never the workflow text"

key-files:
  created:
    - packages/backend/src/lib/metrics.ts
    - packages/backend/src/routes/metrics.routes.ts
    - packages/backend/src/tests/metrics.routes.test.ts
    - packages/backend/src/tests/metrics.test.ts
    - ci/assert-metrics.mjs
  modified:
    - packages/backend/src/routes/index.ts
    - packages/backend/src/app.ts
    - packages/backend/src/routes/health.routes.ts
    - .github/workflows/ci.yml

key-decisions:
  - "The HTTP middleware captures normalizePath(req.path) before next(): Express 5 rewrites req.url inside a mounted router, and res 'finish' can fire while the mount-relative path is still in place (found by the first test run)"
  - "Bucket indexing is the first boundary >= durationMs, with +Inf as the overflow key, so 11 keys always sum to the class count"
  - "The DB probe is measured around the existing /api/health SELECT 1; /api/metrics never adds a query and stays a pure read of in-process state"
  - "Pool counters read pg's totalCount/idleCount/waitingCount/expiredCount with a try/catch and ?? 0 fallback, matching AdminService.getHealth's defensive shape"
  - "CI asserts argv[2] response bodies through ci/assert-metrics.mjs; job id and display name are untouched for branch-protection stability"

patterns-established:
  - "Metrics record on response finish and skip their own endpoint, so the scrape never inflates the counters"
  - "Route classes are derived from the request path, never req.route, and are capped with an other bucket"

requirements-completed: [OPS-03]

coverage:
  - id: D1
    description: "GET /api/metrics is public, returns {data, error:null}, and exposes process (uptime/RSS/heap/event-loop), DB (pool + probe) and HTTP (requests/4xx/5xx/routes) aggregates"
    requirement: "OPS-03"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/metrics.routes.test.ts#GET /api/metrics"
        status: pass
      - kind: e2e
        ref: "docker run cadence-backend:12-02 + curl /api/metrics"
        status: pass
    human_judgment: false
  - id: D2
    description: "Route classes never contain UUIDs, numeric ids or long tokens; the map is capped at 50 classes with an other overflow and every class has exactly 11 buckets that sum to its count"
    requirement: "OPS-03"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/metrics.test.ts#normalizePath / getMetrics"
        status: pass
      - kind: e2e
        ref: "curl /api/plans/<uuid> then /api/metrics -> /api/plans/:id"
        status: pass
    human_judgment: false
  - id: D3
    description: "DB probe latency and failure counts come from the existing /api/health probe; /api/metrics performs no SQL and reports finite event-loop values even before the first sample"
    requirement: "OPS-03"
    verification:
      - kind: unit
        ref: "packages/backend/src/tests/metrics.test.ts#records database probe latency and failures"
        status: pass
      - kind: unit
        ref: "packages/backend/src/tests/health.test.ts#GET /api/health"
        status: pass
    human_judgment: false
  - id: D4
    description: "production-image-smoke curls the booted container's /api/metrics and fails on a bad envelope, missing pool/probe/event-loop objects, non-11 bucket sets, UUID route classes or an email key"
    requirement: "OPS-03"
    verification:
      - kind: e2e
        ref: "node ci/assert-metrics.mjs /tmp/metrics.json against the locally built image (exit 0), and exit 1 on the negative sample"
        status: pass
    human_judgment: false

# Metrics
duration: 4min
completed: 2026-12-03
status: complete
---

# Phase 12 Plan 02: Public JSON Metrics Summary

**A dependency-free public `/api/metrics` that reports process, DB pool/probe and bounded HTTP route-class aggregates, proven against a booted production image by a CI body assertion.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-12-03T19:06:46Z
- **Completed:** 2026-12-03T19:10:45Z
- **Tasks:** 3
- **Files modified:** 9 (5 created, 4 modified)

## Accomplishments

- `lib/metrics.ts` owns one `monitorEventLoopDelay` histogram, HTTP counters, a per-class bucket store and DB probe state; `getMetrics()` returns the D-14 shape with `since`, `uptimeSeconds` and `mode`.
- `GET /api/metrics` is public, uses the existing `{data,error}` envelope, and is exempt from the maintenance guard through plan 01's allowlist.
- The finish-only middleware records every other response by normalized route class and never writes to it; `/api/metrics` skips itself so polling cannot inflate the counters.
- `normalizePath()` collapses UUIDs and numeric segments to `:id` and long opaque tokens to `:token`, with a hard 50-class cap that folds overflow into `other` (T-12-04/T-12-05).
- `/api/health` now times its existing `SELECT 1` and calls `recordDbProbe`, so DB latency/failure data has a source without a second query in the public endpoint.
- `ci/assert-metrics.mjs` validates a captured response body (envelope, pool/probe/event-loop shape, 11-bucket invariant, no UUID route class, no `"email"` key) and `production-image-smoke` runs it against the healthy `cadence-ci` container.

## Task Commits

1. **Task 1: /api/metrics end to end with one recorded request** - `779ea08` (feat)
2. **Task 2: Normalization, buckets, and probe latency contract** - `3732ac1` (feat)
3. **Task 3: CI smoke asserts the booted image's /api/metrics body** - `c8e84ee` (feat)

**Plan metadata:** see the `docs(12-02)` commit that follows this file.

## Files Created/Modified

- `packages/backend/src/lib/metrics.ts` - event-loop histogram, HTTP counters, route classes, probe state, `normalizePath`, `getMetrics`, `resetMetrics`
- `packages/backend/src/routes/metrics.routes.ts` - `GET /` returning `{data: getMetrics(), error: null}`
- `packages/backend/src/routes/index.ts` - mounts `/metrics`
- `packages/backend/src/app.ts` - finish-only HTTP metrics middleware after `httpLogger`
- `packages/backend/src/routes/health.routes.ts` - `recordDbProbe` around the existing `SELECT 1`
- `packages/backend/src/tests/metrics.routes.test.ts` - envelope, 11 buckets, self-exclusion, no PII
- `packages/backend/src/tests/metrics.test.ts` - normalization table, 4xx/5xx, bucket sums, class cap, probe, event loop
- `ci/assert-metrics.mjs` - dependency-free body assertion for the image smoke job
- `.github/workflows/ci.yml` - `production-image-smoke` curls `/api/metrics` and runs the assertion

## Decisions Made

- The middleware captures the route class *before* `next()`: Express 5 temporarily rewrites `req.url` inside a mounted router, and `res` `'finish'` can fire before it is restored (observed on the first run — `/api/health` was recorded mount-relative and `/api/metrics` was counted).
- Buckets use "first boundary >= duration" with `+Inf` as the final key, giving 11 counters that always sum to `count`.
- Pool values use `?? 0` plus try/catch so a mocked or older pool cannot make the public endpoint throw.
- Health remains the only DB probe; the metrics endpoint performs no SQL, exactly as the plan and RESEARCH §5 require.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Middleware recorded the wrong route class and counted itself**
- **Found during:** Task 1 (`metrics.routes.test.ts` first run)
- **Issue:** The `res.on('finish')` handler read `req.path` at finish time. Express 5 mutates `req.url` while dispatching a mounted router, so the response was recorded as `/health` (not `/api/health`) and the `/api/metrics` skip check missed, counting the scrape.
- **Fix:** Capture `req.path` before `next()` (and skip there), then record with the captured value on finish.
- **Files modified:** `packages/backend/src/app.ts`
- **Verification:** `metrics.routes.test.ts` passes, including "counts itself out of the request total" and the `/api/health` class assertion.
- **Committed in:** `779ea08` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** No scope change; the fix is required for the counters to mean anything.

## Issues Encountered

- The plan's Task 3 verify only exercises the assertion script against synthetic bodies and greps the workflow. Docker 29.9.3 was available, so the built image was additionally booted against the local PG17 (`cadence-backend:12-02`, port 3200) and the real body asserted: `requests` = 3 for two health plus one `/api/plans/<uuid>` 401 (recorded as `/api/plans/:id`, `status4xx` = 1), `/api/metrics` excluded, real pool counters (`total: 1, idle: 1`), `probe.lastLatencyMs = 34.84`, finite event-loop values, 11 buckets. The temporary container was removed.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- The metrics shape is fixed and covered by tests plus a real-image assertion; external monitors can depend on it (D-13).
- Remaining Phase 12 work: 12-06 admin UI, 12-05 upgrade script/fixture/CI job, 12-07 docs — docs must describe `/api/metrics` and its public, aggregate-only contract.
- No new runtime dependencies were added.

---

*Phase: 12-ops-observability*
*Completed: 2026-12-03*

## Self-Check: PASSED

- All 5 created files exist on disk
- All 3 task commits (779ea08, 3732ac1, c8e84ee) are ancestors of HEAD
