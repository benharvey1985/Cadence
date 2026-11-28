# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Runners, running clubs, teams, coaches, and privacy-conscious individuals who self-host Cadence and want control over their training data.

## Product Purpose

Cadence lets runners create training plans, log workouts, track progress, and connect with running clubs. The web app is the primary setup and dashboard surface for a self-hosted deployment.

## Positioning

An MIT-licensed, self-hosted running platform with no subscriptions, ads, tracking, or external account requirement. Training data stays on the user's server.

## Operating Context

A user registers on the web, chooses a training template, customizes race date and weekly availability, then follows the generated schedule in the weekly calendar and dashboard. The same account also has iOS and Android apps with offline sync.

## Capabilities and Constraints

- Express 5 + TypeScript + Drizzle ORM + PostgreSQL backend.
- React 19 + Vite web client.
- Existing template listing and transactional plan-generation APIs.
- Plans support 2–7 training days per week and 4–52 weeks; the beginner 5K time pathway uses three fixed sessions.
- Self-hosted with Docker Compose; PostgreSQL is required.
- Zero external calls, tracking, or analytics.

## Brand Commitments

- Name: Cadence.
- Free forever and MIT licensed.
- Privacy-first, locally controlled, community-maintained.
- Simple, maintainable, and cross-platform.

## Evidence on Hand

- `Cadence Project Brief.md` defines the product vision and core workflows.
- `.planning/PROJECT.md` records validated requirements and constraints.
- Six seeded templates: 5K Beginner, 10K Beginner, Half Marathon, Marathon, Custom, and Beginner 5K Time.

## Product Principles

1. Get runners from signup to a usable training schedule quickly.
2. Keep training data private and under the operator's control.
3. Prefer clear, familiar tools over coaching claims or hype.
4. Reuse the existing plan engine rather than duplicating scheduling logic.
