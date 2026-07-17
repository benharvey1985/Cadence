# Phase 2: Training Plan Engine - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-17
**Phase:** 02-training-plan-engine
**Areas discussed:** Template Storage Strategy, Periodization Rules Engine, Schedule Generation Timing, Workout Types & Progression, Custom Plan Parameters

---

## Template Storage Strategy

| Option | Description | Selected |
|--------|-------------|----------|
| DB seed data | Store template configs as JSON in PostgreSQL, seed via migration | ✓ |
| TypeScript constants | Define as TypeScript objects/functions in code | |

**User's choice:** DB seed data
**Notes:** After choosing DB seed data, user confirmed full week-by-week data per template (not minimal per-week config). Custom template generated from parameters (blank periodized plan), not clone-from-existing.

Follow-up on template storage:
| Option | Description | Selected |
|--------|-------------|----------|
| Minimal + per-week config | Template stores parameters, weeks computed on use | |
| Full week-by-week data | Template stores all weeks with pre-defined workout slots | ✓ |

**User's choice:** Full week-by-week data

Follow-up on custom template:
| Option | Description | Selected |
|--------|-------------|----------|
| Blank slate | User starts from empty | |
| Clone + edit | Custom starts as copy of existing template | |
| User freeform | User suggested adaptive/progress-based tailoring | |

**User's choice:** User described adaptive/progress-based tailoring with fine-tuning
**Notes:** Clarified this as rule-based adjustment (in scope) vs ML-powered (deferred). User chose rule-based adjustment. Custom template then confirmed as "Generated from parameters" (blank periodized plan based on distance/duration/days/week).

---

## Periodization Rules Engine

| Option | Description | Selected |
|--------|-------------|----------|
| Standard percentage splits | Base ~40%, Build ~35%, Peak ~15%, Taper ~10% | ✓ |
| Per-template phase mapping | Each template explicitly defines phase boundaries | |

**User's choice:** Standard percentage splits

Follow-up on phase variables:
| Option | Description | Selected |
|--------|-------------|----------|
| Mileage + long run only | Volume and long run distance adjust | |
| Mileage + intensity + long run | Volume, pace zones, AND long run adjust | ✓ |

**User's choice:** Mileage + intensity + long run

Follow-up on rules structure:
| Option | Description | Selected |
|--------|-------------|----------|
| Config-driven | JSON/config object per template, easy to tweak | ✓ |
| Formula-driven | Pure functions, precise but less flexible | |

**User's choice:** Config-driven

---

## Schedule Generation Timing

| Option | Description | Selected |
|--------|-------------|----------|
| Generate all upfront | All 12-24+ weeks written to DB at creation | ✓ |
| Generate week-by-week | Compute on demand as user progresses | |

**User's choice:** Generate all upfront

---

## Workout Types & Progression

| Option | Description | Selected |
|--------|-------------|----------|
| Easy + Long Run + Rest only | Minimal set | |
| Full set: Easy, Tempo, Intervals, Long Run, Rest | Real running plans | ✓ |

**User's choice:** Full set

Follow-up on intensity logic:
| Option | Description | Selected |
|--------|-------------|----------|
| Per-type pace zones | Pace zones stored per template | ✓ |
| Relative to goal pace | All computed as % of goal race pace | |

**User's choice:** Per-type pace zones

Follow-up on weekly distribution:
| Option | Description | Selected |
|--------|-------------|----------|
| Fixed pattern per template | Same days each week | |
| Rule-based with variation | Rotates specific days for variety | ✓ |

**User's choice:** Rule-based with variation

---

## Custom Plan Parameters

| Option | Description | Selected |
|--------|-------------|----------|
| Required only | Race date, days/week, duration | |
| Required + optional preferences | Add target pace, long run day, rest day, experience level | ✓ |

**User's choice:** Required + optional preferences

Follow-up on specific optional fields:
| Option | Description | Selected |
|--------|-------------|----------|
| Target pace + experience level | Two optional fields | |
| All of the above | Target pace, experience level, long run day, rest day | ✓ |

**User's choice:** All of the above

---

## the agent's Discretion

- Exact Drizzle schema design (tables, columns, relations)
- API endpoint structure for template browsing, plan CRUD, generation
- Seed data content for the 5 pre-built templates
- Validation rules for plan parameters
- Seed pattern implementation (how seed scripts run)

## Deferred Ideas

- Rule-based plan adjustment based on user progress — deferred to Phase 3+ when workout logging provides the data. Data model support planned now (adjustment metadata), logic ships later.
