# Domain Pitfalls

**Domain:** Self-hosted running training platform
**Researched:** 2026-07-17

## Critical Pitfalls

### Pitfall 1: Offline Sync Conflict Resolution Design

**Risk: HIGH**

**What goes wrong:** Two users (coach and athlete) edit the same workout plan. Both edits happen offline. When both sync, whose version wins? A naive last-write-wins strategy can silently delete changes.

**Why it happens:** WatermelonDB's default sync protocol uses server-timestamp-based last-write-wins. This works for single-user scenarios (the athlete's own workout logs) but breaks for shared resources (club training plans, shared comments).

**Consequences:**
- Lost edits that users can't recover
- Users lose trust in the app's data integrity
- The entire offline-first value proposition is undermined

**Prevention:**
- Design the sync protocol with per-table conflict resolution from the start, not as an afterthought
- For single-writer data (my workouts, my profile): last-write-wins is fine
- For multi-writer data (club plans, comments): implement a server-side merge strategy
- Consider operational transforms for collaborative editing (out of scope for MVP — flag as defer)

**Detection:**
- Manual testing: edit a record offline on two devices, sync both, check which version survives
- WatermelonDB's debug mode logs sync operations — inspect conflict resolution outcomes

### Pitfall 2: Express 4 Pattern Habits Carried Into Express 5

**Risk: MEDIUM**

**What goes wrong:** Code written using Express 4 patterns (async handler wrappers, `res.json(status, body)`, `res.redirect('back')`, inline route regex) silently fails or behaves differently in Express 5.

**Why it happens:** Express 5 has breaking changes that are easy to miss. The API looks the same but behaves differently in subtle ways. Developers (especially community contributors) may write Express 4 patterns from memory or from outdated tutorials.

**Consequences:**
- Async error handling: unhandled promise rejections that Express 5 does handle might mask bugs that Express 4 would have crashed on
- Path matching: routes using `*` wildcards or `:id?` optional params break silently
- `req.query` is readonly — mutating it throws in strict mode
- `res.json(status, body)` two-argument form is removed

**Prevention:**
- Add an ESLint rule or codemod that flags Express 4-only patterns
- Document Express 5 migration rules in CONTRIBUTING.md
- Use `npx codemod@latest @expressjs/v5-migration-recipe` on PRs that touch routes
- Write integration tests that verify route matching behavior

**Detection:**
- CI runs on Node.js 22 + Express 5. Any Express 4 pattern that doesn't work will fail the test suite.
- Express 5 ships a migration guide: https://expressjs.com/en/guide/migrating-5.html

### Pitfall 3: Training Plan Generation Logic Coupled With Database Schema

**Risk: HIGH**

**What goes wrong:** The training plan generation algorithm (base/build/peak/taper periodization, pace zone calculations, long run progression) is intertwined with the database schema. Changing either breaks both.

**Why it happens:** It's tempting to compute training paces and store them as derived columns in the plan_schedule table, then reference them in the generation logic. This creates a bidirectional dependency: the schema can't change without breaking generation, and generation changes require schema migrations.

**Consequences:**
- Adding a new plan type (e.g., "return to running after injury") requires schema changes
- Fixing an algorithm bug (e.g., long run distances progressing too fast) requires a data migration to recalculate existing plans
- Hampers iteration on the training logic

**Prevention:**
- Store parameters (plan type, race date, days per week, target pace) in the plan table
- Generate scheduled workouts on-the-fly from parameters, not pre-computed
- Use a pure function for generation: `generatePlan(params): Workout[]` — no database access in the generator
- The generated workouts are cached in a `plan_schedule` table for performance, but can be regenerated at any time

```typescript
// CORRECT: Generation is a pure function
function generatePlan(params: PlanParams): ScheduledWorkout[] {
  // Pure computation from params
  // No database reads, no database writes
  return schedule;
}

// Service layer handles persistence
const schedule = generatePlan(plan.params);
await db.insert(planSchedule).values(schedule);
```

**Detection:**
- Unit tests on `generatePlan()` should pass without a database connection
- If you need a database to test plan generation, the coupling exists

## Moderate Pitfalls

### Pitfall 4: JWT Secret Management in Self-Hosted Deployments

**Risk: MEDIUM**

**What goes wrong:** Self-hosted users don't read documentation thoroughly. They deploy Cadence with the default JWT secret from `.env.example`, making all tokens forgeable.

**Why it happens:** The default JWT secret in the example configuration is convenient for development but dangerous in production. Self-hosted deployments often skip the "change the secrets" step.

**Prevention:**
- Fail loudly at startup with a clear error message if JWT_SECRET is the default value
- Generate a random secret on first run if none is provided
- Document this as step 1 in deployment instructions
- Add a health check endpoint that warns about default secrets

**Detection:**
- Startup check: compare `process.env.JWT_SECRET` against known defaults, fail with actionable message
- Health endpoint: expose a `warnings` array for deployment misconfigurations

### Pitfall 5: PostgreSQL Connection Pool Exhaustion

**Risk: MEDIUM**

**What goes wrong:** WatermelonDB's sync protocol creates multiple concurrent connections during push/pull. Combined with TanStack Query's prefetching and background refetches, connection count can spike and exhaust the pool.

**Why it happens:** The default Drizzle/node-postgres pool size is 10. A single sync cycle might trigger 5-6 simultaneous queries (workouts, plans, profiles, streaks, PRs recalculations), easily hitting the pool ceiling.

**Prevention:**
- Configure `max: 20` for the Drizzle connection pool (PostgreSQL 17 on 1GB RAM handles this)
- Set `idleTimeoutMillis: 30000` to release idle connections
- Monitor pool utilization via `pg_stat_activity` or a `/health/db` endpoint
- For very constrained deployments (512MB RAM), configure `max: 10`

**Detection:**
- Monitor `pg_stat_activity` for `waiting: true` states
- Log pool wait times — if queries are waiting for a connection, increase pool size

### Pitfall 6: WatermelonDB Schema Version Migrations

**Risk: MEDIUM**

**What goes wrong:** The WatermelonDB schema on users' phones gets out of sync with the server schema. Upgrading the app creates a migration failure that corrupts local data.

**Why it happens:** WatermelonDB uses schema version numbers. If the mobile app adds a column to the workouts table without incrementing the schema version, the migration doesn't run. If the version is incremented but the migration function has a bug, all local data is lost.

**Prevention:**
- Follow WatermelonDB's migration guide strictly: https://watermelondb.dev/docs/Advanced/Migrations
- Every schema change increments the version number AND adds a migration function
- Test migrations on real data volumes (not just empty databases)
- Keep a `schemaVersion` API endpoint that the mobile app checks on startup. If the server schema is newer than the local schema, force a full resync.

**Detection:**
- Add a `schemaVersion` property to WatermelonDB models. Log the version at app startup.
- Migration failures should be caught and surfaced in the UI with a "reset local data" fallback.

### Pitfall 7: Docker Image Size for Self-Hosted Deployments

**Risk: MEDIUM**

**What goes wrong:** A naive Dockerfile produces a 1.2GB image. A $5/month VPS with 25GB disk fills up after 20 image versions. The user runs out of disk, PostgreSQL crashes, data loss.

**Why it happens:** Single-stage Dockerfiles copy `node_modules` (including dev dependencies, TypeScript source, etc.) into the production image.

**Prevention:**
- Use three-stage Dockerfile (deps → builder → runner) as documented in STACK.md
- Use `npm ci --production` in the final stage (or copy only `node_modules` from builder)
- Run as non-root user
- Use `node:22-alpine` base image (~120MB) — final image should be ~200MB
- Add `.dockerignore` to exclude `node_modules`, `.git`, `*.ts` (compiled already), test files

**Detection:**
- Run `docker images` and check image size. If >400MB, review the Dockerfile.
- CI should fail if the production image exceeds 300MB.

## Minor Pitfalls

### Pitfall 8: Timezone Handling in Training Data

**What goes wrong:** A user in New York logs a workout at 6:00 AM local time. The server stores it as UTC. The streak calculation counts it on the wrong day.

**Prevention:** Store all timestamps in UTC in PostgreSQL. Let the mobile app convert to local timezone for display. Store the user's IANA timezone string (`America/New_York`) in the user profile. All date calculations (streaks, weekly calendars) convert via the user's timezone.

### Pitfall 9: npm CI vs npm Install in Docker Builds

**What goes wrong:** `npm install` in Docker builds produces different `node_modules` across builds if `package-lock.json` is not checked in. This causes "works on my machine" bugs in self-hosted deployments.

**Prevention:** Always commit `package-lock.json`. Use `npm ci` (not `npm install`) in Docker builds. `npm ci` installs exact versions from the lockfile and fails if the lockfile is out of date with `package.json`.

### Pitfall 10: Missing Health Checks in Docker Compose

**What goes wrong:** The API container starts before PostgreSQL is ready. The API crashes with a connection refused error. Docker restarts the API. PostgreSQL finally starts. The API connects. But during the crash window, the API might be in a bad state.

**Prevention:** Add health checks to both `postgres` and `api` services in `docker-compose.yml`. The API uses `depends_on` with `condition: service_healthy`. PostgreSQL uses `pg_isready` for its health check.

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|---|---|---|
| Phase 1: Backend skeleton | Using Express 4 patterns in an Express 5 codebase | Add ESLint rules. Use codemod. Train via CONTRIBUTING.md. |
| Phase 1: Drizzle setup | Schema-first DSL confusion (thinking Prisma when writing Drizzle) | Drizzle uses `pgTable()` not `model`. Document the difference. |
| Phase 2: Mobile shell | Choosing React Navigation v6 (stable but outdated) instead of v7 | Pin `@react-navigation/*@^7` in package.json. |
| Phase 3: Training plans | Coupling generation logic with database schema (Pitfall 3) | Pure function pattern. No database access in generator. |
| Phase 4: Workout logging | Storing paces as computed strings instead of raw seconds/km | Store `pace_min_per_km` as integer (seconds). Format for display. Raw data enables aggregate calculations. |
| Phase 5: Offline sync | Sync conflict resolution bugs (Pitfall 1) | Start with single-writer tables only. Validate with dual-device testing. |
| Phase 5: Offline sync | Schema version mismatch between server and mobile (Pitfall 6) | Expose schema version endpoint. Force resync on mismatch. |
| Phase 6: Social features | Real-time messaging without a proper WebSocket or polling strategy | For MVP, HTTP polling every 30s is fine. Don't add a WebSocket server until message latency is a problem. |
| Deployment | Default secrets in production (Pitfall 4) | Startup check + documentation. Automatically generate secrets on first run. |

## Sources

- Express 5 migration guide: https://expressjs.com/en/guide/migrating-5.html
- WatermelonDB sync protocol docs: https://watermelondb.dev/docs/Sync/Implementation
- WatermelonDB migration guide: https://watermelondb.dev/docs/Advanced/Migrations
- Docker multi-stage build best practices: https://docs.docker.com/build/building/multi-stage/
- JSON Web Token algorithm confusion attacks: https://auth0.com/blog/critical-vulnerabilities-in-json-web-token-libraries/
- Drizzle ORM PostgreSQL docs: https://orm.drizzle.team/docs/quick-postgresql/node-postgres
