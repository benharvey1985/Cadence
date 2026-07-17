# Feature Landscape

**Domain:** Self-hosted running training platform
**Researched:** 2026-07-17

## Table Stakes

Features users expect. Missing = product feels incomplete.

| Feature | Why Expected | Complexity | Notes |
|---|---|---|---|
| Email/password registration & login | Every app needs auth. Self-hosted means no OAuth expectations initially. | Low | jose + bcrypt + Zod validation. Standard pattern. Defer OAuth (Google/Apple) to post-MVP. |
| Training plan templates (5K, 10K, Half, Marathon) | Direct competitor Runna offers these. Users expect pre-built plans to start immediately. | Medium | Rule-based generation, not ML. Need domain logic for periodization (base → build → peak → taper). |
| Plan customization (race date, days/week, duration) | Rigid plans don't fit real schedules. Users need to shift workouts, skip days, adjust paces. | Medium | Pushes back on the generation engine — must support "regenerate from this point" when user modifies a plan mid-cycle. |
| Workout logging (distance, duration, pace, effort, notes) | Core logging functionality. The fundamental data entry point. | Low | CRUD with timestamps. WatermelonDB will sync these. |
| Planned vs actual comparison | Users need to see if they hit their targets. The gap drives behavior. | Low | Side-by-side display. Simple query joining planned workouts with logged workouts. |
| Weekly view (7-day plan) | The primary daily interface. Users want to see "what's today's workout" at a glance. | Low | React Native FlatList with days as sections. Syncs from plan data. |
| Mark workouts done/skipped | Quick status tracking without full log entry. | Low | Toggle state. Optimistic update with TanStack Query. |
| Monthly mileage total | Standard running metric. Users track volume for injury prevention. | Low | Aggregate query. Bar chart in Victory Native. |
| Pace trends over time | Users want to see if they're getting faster. The primary progress signal. | Medium | Line chart with rolling average. Needs to handle varied workout types (easy vs tempo vs intervals — paces aren't comparable). |
| Personal records (PRs) | Essential for runner motivation. Fastest 5K, 10K, Half, Marathon. | Low | Query best pace for each distance category from workout logs. |
| Docker Compose deployment | Self-hosted requirement. Single `docker compose up` to get running. | Low | Multi-stage Dockerfile + compose.yml with api, db services. Standard pattern. |
| Basic admin panel (user list, server health) | Self-hosted admin needs visibility. | Low | Simple status dashboard. DB connection check, memory usage, user count. |

## Differentiators

Features that set Cadence apart from Runna/TrainingPeaks/Strava. Not expected, but valued.

| Feature | Value Proposition | Complexity | Notes |
|---|---|---|---|
| **Self-hosted, data stays on your server** | The primary differentiator. Privacy-first alternative to SaaS platforms that monetize training data. | N/A (architectural) | This is the core value proposition. Everything else supports it. |
| **No subscription, no ads, MIT licensed** | Free forever. No hidden costs, no feature gating. | N/A (business model) | Deploy on a $5/month VPS and share with your running club. |
| **Offline-first mobile** | Run on trails, in tunnels, on airplanes. Log workouts without connectivity. | High | WatermelonDB sync. Highest-risk feature but a genuine differentiator — most running apps fail here. |
| **Running clubs/groups** | Small clubs can self-host for their team. Leaderboards, group challenges, shared plans. | Medium | Multi-tenant within a single deployment. Admin invites members. |
| **Activity feed** | Social motivation without the privacy cost. See club members' workouts (opt-in). | Medium | Feed aggregation from workout logs. Privacy-controlled (visible to club only). |
| **Streak tracking (consecutive running days)** | Powerful behavioral motivator. Users don't want to lose the streak. | Low | Simple date calculation from workout logs. |
| **Planned vs actual across multiple plans** | See improvement across training cycles, not just within one plan. | Medium | Cross-plan aggregation. Users who complete multiple marathon plans can compare them. |

## Anti-Features

Features to explicitly NOT build.

| Anti-Feature | Why Avoid | What to Do Instead |
|---|---|---|
| SaaS/cloud platform | Contradicts self-hosted value proposition. Would create maintenance burden and privacy concerns. | Stay self-hosted only. Provide great Docker Compose experience. |
| AI coaching / ML plan optimization | Scope creep. Requires training data, models, GPU inference. Not viable for self-hosted on $5 VPS. | Rule-based plan generation is adequate for MVP. Consider ML as a future phase only if community contributes it. |
| Smartwatch/HRM integration | Massive device fragmentation (Garmin, Apple, Coros, Polar, Wahoo). Each requires proprietary API integration. | Defer to Phase 3+. Mobile apps can import FIT/GPX files as a stopgap. |
| Premium tiers | MIT license forbids this. The project is free forever. | Accept donations or GitHub Sponsors for sustainability, never paywall features. |
| Multi-language support | Premature. Adds i18n complexity before core features are validated. | Defer until the product-market fit is confirmed. |
| Plugin/extension system | Premature abstraction. Plugin APIs designed before use cases exist will be wrong. | Defer. Build modular features that could later be extracted to plugins. |

## Feature Dependencies

```
Auth (AUTH-*) → Everything (all features require authenticated user)
Plan templates (PLAN-01) → Plan customization (PLAN-02) → Schedule generation (PLAN-03) → Progress tracking (PLAN-04)
Plan (PLAN-*) → Workout logging (WRK-*) (workouts reference a plan)
Workout logging (WRK-*) → Planned vs actual (WRK-02) → Progress charts (DASH-*)
Workout logging (WRK-*) → Personal records (WRK-03) → Streak tracking (DASH-03)
Backend API → Mobile apps (MOB-*) (mobile consumes API)
Backend API → Offline sync (MOB-04) (sync protocol depends on API shape)
User accounts → Social features (COMM-*) (friends, clubs, messaging reference users)
```

## MVP Recommendation (Phase 1-2)

Prioritize:
1. **Auth** — Registration, login, JWT refresh. Everything depends on this.
2. **Training plan templates** — 5K, 10K, Half Marathon, Marathon. The product's reason for existence.
3. **Plan customization** — Race date, days per week. Without this, plans are useless.
4. **Workout logging** — Distance, duration, pace, effort. The primary data entry.
5. **Weekly view** — The daily interface. Shows planned workouts, log button.
6. **Monthly mileage + pace trends** — The minimum viable progress tracking.
7. **Docker Compose** — Must work from day one. Every deployment uses this.

Defer:
- **Social features** (COMM-*): Not needed for MVP. A single runner gets value without them.
- **Offline-first** (MOB-04): Defer to Phase 2 (mid-project). Build the API and mobile screens first, then add sync.
- **Admin** (ADMIN-*): Defer to final phase. Self-hosters can survive without admin UI initially.
- **Personal records** (WRK-03): Low effort but not MVP-critical. Can be added mid-Phase 1.

## Sources

- Runna app (competitor training plans and feature set)
- TrainingPeaks (planned vs actual, periodization patterns)
- Strava (social features, activity feed patterns)
- OpenAthlete (open-source training platform reference): https://github.com/openathleteorg/openathlete
- Project requirements (PROJECT.md — Cadence requirements)
