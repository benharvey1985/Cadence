# Phase 2: Training Plan Engine - Context

**Gathered:** 2026-07-17
**Status:** Ready for planning

<domain>
## Phase Boundary

Build the training plan templates, customization workflow, and rule-based schedule generation on the backend. This phase delivers the data model, API endpoints, and business logic for PLAN-01 through PLAN-05. Users can browse pre-built templates (5K, 10K, Half Marathon, Marathon, Custom), customize a plan with race date and preferences, and receive a full periodized training schedule stored in the database.

**Requirements:** PLAN-01, PLAN-02, PLAN-03, PLAN-04, PLAN-05
</domain>

<decisions>
## Implementation Decisions

### Template Storage Strategy
- **D-12:** Templates stored as PostgreSQL seed data, not TypeScript constants. Each template defines the full week-by-week workout structure with per-week config (workout slots, mileage targets, long run distances).
- **D-13:** Custom template generates a generic periodized schedule from user parameters (distance, duration, days/week), then the user fine-tunes individual weeks. No blank slate or clone-from-existing approach.
- **D-14:** Seed data pattern must be established in this phase (Drizzle seed scripts) for template data.

### Periodization Rules Engine
- **D-15:** Standard percentage splits: Base ~40% of duration, Build ~35%, Peak ~15%, Taper ~10%.
- **D-16:** Each periodization phase adjusts three variables: weekly mileage volume, workout intensity (pace zones), and long run distance.
- **D-17:** Progression rules defined as JSON config per template — phase multipliers, weekly progression rates, intensity zone mapping. Not hardcoded functions. This lets new templates be added without code changes.

### Schedule Generation Timing
- **D-18:** Generate all weeks upfront when the plan is finalized. All ~N weeks written to the database at creation time. NO on-demand week-by-week generation.

### Workout Types & Progression
- **D-19:** Five workout types: Easy Run, Tempo Run, Interval Session, Long Run, Rest Day.
- **D-20:** Intensity modeled as per-type pace zones stored in the template config (not as percentages of goal pace). Each template defines pace zones for each workout type.
- **D-21:** Weekly distribution uses rule-based variation — workout types follow a template-defined pattern but the system rotates specific days (e.g., some weeks long run Saturday, some Sunday) rather than fixed day-of-week assignments.

### Custom Plan Parameters
- **D-22:** Required fields: race date, training days per week, duration (weeks).
- **D-23:** Optional preferences: target race pace, experience level (beginner/intermediate/advanced), preferred long run day, rest day preference.

### Rule-Based Plan Adjustment (Data Model)
- **D-24:** The schedule data model must support future rule-based adjustment (Phase 3+ when workout logging exists). Specifically: track which weeks were originally generated vs. adjusted, and store adjustment metadata. The actual adjustment logic is NOT implemented in this phase — only the data model affordances.

### the agent's Discretion
- Exact Drizzle schema design for templates, plans, and generated weeks
- API endpoint structure (RESTful routes for templates CRUD, plan CRUD, generation)
- Seed data content for each template (the actual week-by-week workout plans)
- Validation rules for plan parameters
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & Roadmap
- `.planning/ROADMAP.md` § Phase 2 — Phase goal, success criteria, dependency info
- `.planning/REQUIREMENTS.md` § Training Plans — PLAN-01 through PLAN-05 definitions
- `.planning/PROJECT.md` — Project context, core value, constraints, key decisions

### Tech Stack & State
- `.planning/STATE.md` § Active Decisions — Previously locked tech choices (Express 5, Drizzle ORM, PostgreSQL 17, jose 6.x, bcrypt cost 12)

### Phase 1 Patterns (MUST follow)
- `.planning/phases/01-backend-foundation-auth/01-CONTEXT.md` — All D-01 through D-11 decisions (response envelope, error handling, UUID PKs, feature-based structure, Zod + dotenv config)

### Existing Code
- `packages/backend/src/routes/index.ts` — Route registration entry point (add plan routes here)
- `packages/backend/src/middleware/auth.middleware.ts` — authenticate() middleware for protected plan endpoints
- `packages/backend/src/middleware/validate.middleware.ts` — validate() middleware pattern for Zod schemas
- `packages/backend/src/config/schemas.ts` — Pattern for validation schemas with exported types
- `packages/backend/src/db/schema/users.ts` — Existing Drizzle schema for reference (UUID PK, timestamps)
- `packages/backend/src/db/index.ts` — Drizzle client setup with pg Pool
- `packages/backend/src/services/auth.service.ts` — Service layer pattern (static methods, db access)

### No external specs
— Requirements fully captured in decisions and documents above.
</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `packages/backend/src/middleware/auth.middleware.ts` — authenticate() middleware for auth-gated plan endpoints (all plan CRUD requires auth)
- `packages/backend/src/middleware/validate.middleware.ts` — validate() middleware for Zod request body validation
- `packages/backend/src/middleware/error.middleware.ts` — AppError class + errorHandler for consistent error responses
- `packages/backend/src/lib/logger.ts` — pino structured logger
- `packages/backend/src/config/env.ts` — dotenv + Zod env validation pattern
- `packages/backend/src/config/schemas.ts` — Zod schema definitions + TypeScript type export pattern

### Established Patterns
- Routes → validate() → Controller → Service → DB (see auth.routes.ts → auth.controller.ts → auth.service.ts)
- Static controller classes delegating to service methods
- Response envelope: `{ data, error, meta }` (see auth.controller.ts)
- UUID primary keys: `uuid('id').defaultRandom()` for all tables
- Zod schemas in `config/schemas.ts` with `z.infer<>` type exports
- Service methods: `static async` with direct `db.insert().returning()` and `db.select().from().where()`

### Integration Points
- `packages/backend/src/routes/index.ts` — Register new plan route group with `router.use('/plans', planRouter)`
- `packages/backend/src/db/schema/index.ts` — Export new schema tables (templates, plans, plan-weeks, workouts)
- Seed data pattern — must be established (Drizzle seed scripts, no existing seed infra)
</code_context>

<specifics>
## Specific Ideas

- Templates pre-filled with week-by-week data, not computed on the fly
- Rule-based variation in weekly distribution (not fixed day patterns)
- Plan adjustment metadata baked into schema from the start, even though adjustment logic ships later
</specifics>

<deferred>
## Deferred Ideas

### Adaptive Plan Adjustment
- Rule-based plan adjustment based on user's workout logging progress was discussed. The actual adjustment logic (shifting future weeks when user is ahead/behind plan) is deferred to a later phase when workout logging (Phase 3) exists. The data model in this phase should support it (track original vs. adjusted weeks, store adjustment events).

### ML-Powered Optimization
- Explicitly Out of Scope per REQUIREMENTS.md. If adaptive ML-based plan optimization is desired, it belongs in its own future phase.

None — discussion stayed within phase scope.
</deferred>

---

*Phase: 02-training-plan-engine*
*Context gathered: 2026-07-17*
