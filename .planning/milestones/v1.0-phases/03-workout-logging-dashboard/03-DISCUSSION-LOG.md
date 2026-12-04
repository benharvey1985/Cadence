# Phase 3: Workout Logging + Dashboard - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-17
**Phase:** 03-workout-logging-dashboard
**Areas discussed:** UI Approach, Workout Logging Model, Progress & Dashboard Metrics, Personal Records System, Weekly 7-Day View

---

## UI Approach

| Option | Description | Selected |
|--------|-------------|----------|
| Simple web UI (React + Vite) | Lightweight SPA served from monorepo packages/web/ | ✓ |
| API-only | Endpoints only, no UI until Phase 4 mobile | |
| Start React Native early | Bootstrap mobile app now — risks Phase 4 scope bleed | |

**User's choice:** Simple web UI (React + Vite)
**Notes:** User chose React + Vite as `packages/web/` in monorepo. Not HTMX or server-rendered. Mobile remains Phase 4.

---

## Workout Logging Model

| Option | Description | Selected |
|--------|-------------|----------|
| Both planned + free-form | Log against planned workouts OR standalone logs | ✓ |
| Log against planned only | Only planned workouts can be logged | |

**User's choice:** Both planned + free-form

Follow-up on schema:
| Option | Description | Selected |
|--------|-------------|----------|
| New workout_logs table | Separate table with optional FK to plan_workouts | ✓ |
| Extend plan_workouts | Add actual columns to existing table | |

**User's choice:** New workout_logs table with optional FK

Follow-up on field set:
| Option | Description | Selected |
|--------|-------------|----------|
| Required only | distance, duration, pace, effort, notes | |
| Extended | All above + HR, elevation, temp, weather, route, shoes | ✓ |

**User's choice:** Extended fields

Follow-up on planned workout logging UX:
| Option | Description | Selected |
|--------|-------------|----------|
| Quick-mark + optional detail | Tap planned workout → prefilled form | ✓ |
| Log form with planned reference | Separate form, planned data shown for reference | |

**User's choice:** Quick-mark + optional detail

Follow-up on free-form UX:
| Option | Description | Selected |
|--------|-------------|----------|
| Same form, no plan connection | Same logging form, no prefilled values | ✓ |
| Separate quick-log button | Dedicated shorter form for quick logging | |

**User's choice:** Same form, no plan connection

---

## Progress & Dashboard Metrics

| Option | Description | Selected |
|--------|-------------|----------|
| Real-time from workout_logs | Compute metrics on every dashboard request | ✓ |
| Pre-computed aggregates | Store in separate tables, update on log | |

**User's choice:** Real-time from workout_logs

Follow-up on streak logic:
| Option | Description | Selected |
|--------|-------------|----------|
| Simple consecutive days | No grace days | |
| Streak with grace days | 1-2 grace days per month | ✓ |

**User's choice:** Running streak with grace days

Follow-up on pace trends:
| Option | Description | Selected |
|--------|-------------|----------|
| Rolling average per week | Average pace per week over 8-12 weeks | ✓ |
| Pace by workout type | Separate trends per type | |

**User's choice:** Rolling average per week

Follow-up on monthly mileage:
| Option | Description | Selected |
|--------|-------------|----------|
| Static bar chart | Last 6-12 months | |
| Bar chart + weekly breakdown | Click month to expand to weeks | ✓ |

**User's choice:** Bar chart + weekly breakdown

Follow-up on dashboard layout:
| Option | Description | Selected |
|--------|-------------|----------|
| Metrics row + recent activity + charts | Scrolling single-page layout | ✓ |
| Tabbed dashboard | Tabbed: Overview, Trends, Records | |

**User's choice:** Metrics row + recent activity + charts

---

## Personal Records System

| Option | Description | Selected |
|--------|-------------|----------|
| Computed on demand | Query all workouts, find best pace | ✓ |
| Dedicated PR records | Stored table with auto/manual updates | |

**User's choice:** Computed on demand

Follow-up on PR distances:
| Option | Description | Selected |
|--------|-------------|----------|
| Standard race distances | 5K, 10K, Half, Marathon ±5% tolerance | ✓ |
| Standard + any distance | All unique logged distances | |

**User's choice:** Standard race distances only

---

## Weekly 7-Day View

| Option | Description | Selected |
|--------|-------------|----------|
| Calendar grid | Days as columns with workout info | ✓ |
| Vertical list grouped by day | Day headers with workout cards | |

**User's choice:** Calendar grid

Follow-up on navigation:
| Option | Description | Selected |
|--------|-------------|----------|
| Week picker + inline marking | Forward/back arrows, inline done/skipped | ✓ |
| Infinite scroll by week | Scroll up/down for prev/next weeks | |

**User's choice:** Week picker + inline marking

Follow-up on planned vs actual display:
| Option | Description | Selected |
|--------|-------------|----------|
| Inline in each day cell | Actual values beneath planned, color-coded | ✓ |
| Expandable detail per day | Compact view, tap to expand | |

**User's choice:** Inline in each day cell

---

## the agent's Discretion

- Exact Vite + React project setup under `packages/web/`
- Dashboard chart library (Recharts, Chart.js, etc.)
- Zod schemas for workout log validation
- API endpoint structure for workout logs CRUD + dashboard
- Drizzle schema for `workout_logs` table
- Date navigation UX details (week boundaries)
- Streak grace day algorithm specifics
- Pace tolerance for PR matching

## Deferred Ideas

- Rule-based plan adjustment from workout data (D-24 schema exists, logic deferred)
- React Native mobile app (Phase 4)
- GPX file import (out of scope)
- Heart rate zone analysis (not in requirements)
