# Phase 4: Mobile Shell - Context

**Gathered:** 2026-07-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Build a React Native (Expo) mobile app that reimplements the Phase 3 web UI for iOS and Android. This phase delivers login, weekly view, workout logging, and a dashboard with charts — all consuming the same backend API as the web app. Offline sync is Phase 5.

**Requirements:** MOB-01, MOB-02, MOB-03
</domain>

<decisions>
## Implementation Decisions

### Mobile Framework (locked from initial decisions)
- **D-01:** React Native via Expo SDK 55+ (managed workflow, not bare)
- **D-02:** Mobile app lives at `packages/mobile/` in the monorepo
- **D-03:** Expo Router for file-based navigation (React Navigation underneath)
- **D-04:** Zustand + TanStack Query for state management
- **D-05:** Victory Native 41.x for charts (mobile-native SVG rendering via Skia)

### Navigation & Screens
- **D-06:** Bottom tab navigation with 3 tabs: Weekly View, Log Workout, Dashboard
- **D-07:** Auth screen as a modal/overlay before accessing tabs — JWT token stored in Expo SecureStore
- **D-08:** Login screen reuses existing backend auth endpoints (`POST /api/auth/login`, `/register`, `/refresh`)

### API Client
- **D-09:** Native `fetch` wrapper (no axios) — mirrors the web SPA's `api/client.ts` pattern
- **D-10:** Auth token injected as Bearer header; auto-refresh on 401 via TanStack Query retry + refresh token

### Screens (Replicating Phase 3 Web Functionality)
- **D-11:** Weekly View screen — flat list or section list of 7 days with planned workouts, done/skip actions, week picker
- **D-12:** Log Workout screen — form for logging (distance, duration, pace, effort, notes), supports planned-prefill and free-form
- **D-13:** Dashboard screen — scrollable page with metrics row, Victory Native BarChart (mileage), LineChart (pace), streak, PRs, recent activity
- **D-14:** All screens use the same backend endpoints as Phase 3 (`/api/workouts/*`, `/api/dashboard`)

### Offline & Persistence
- **D-15:** No offline support in this phase — Phase 5 adds WatermelonDB sync
- **D-16:** TanStack Query's built-in cache provides basic stale-while-revalidate (no persistent storage)

### the agent's Discretion
- Exact theme/styling approach (Tailwind via NativeWind, vanilla RN styles, or StyleSheet)
- Component splitting strategy
- File structure within `packages/mobile/src/`
- Loading/error/empty state design patterns
- Chart configuration details (colors, axis labels, sizing)
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements & Roadmap
- `.planning/ROADMAP.md` § Phase 4 — Phase goal, success criteria, dependency info
- `.planning/REQUIREMENTS.md` § Mobile Apps — MOB-01 through MOB-03 definitions

### Phase 3 Web UI (blueprint for mobile)
- `.planning/phases/03-workout-logging-dashboard/03-CONTEXT.md` — D-25 through D-42 decisions (UI patterns to replicate)
- `.planning/phases/03-workout-logging-dashboard/03-RESEARCH.md` — Recharts/backend patterns

### Existing Backend API Endpoints (consumed by mobile)
- `packages/backend/src/routes/workout-log.routes.ts` — POST /api/workouts, GET /api/workouts/weekly
- `packages/backend/src/routes/dashboard.routes.ts` — GET /api/dashboard
- `packages/backend/src/routes/auth.routes.ts` — POST /api/auth/login, /register, /refresh

### Project Level
- `.planning/STATE.md` § Active Decisions — Locked tech choices
- `.planning/PROJECT.md` — Core value, constraints

### Web SPA Patterns (analog for mobile)
- `packages/web/src/api/client.ts` — API client pattern (replicate for mobile)
</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- Backend API: All Phase 3 endpoints are ready — no new backend work needed for Phase 4 MVP
- Phase 3 web components: UI patterns to replicate, not code to share (different framework)

### Established Patterns
- API client: Token injection, JSON handling, error normalization from `packages/web/src/api/client.ts`
- Workout form: Validation and field structure from Phase 2/3 Zod schemas

### Integration Points
- New `packages/mobile/` added to monorepo workspaces
- Root `package.json` may need npm workspace entry for `packages/mobile`
- No backend changes required — all API consumption only
</code_context>

<specifics>
## Specific Ideas

- Expo Router for file-based routing (similar to Next.js/Remix conventions)
- Login should feel like the web flow — email + password, JWT stored in SecureStore
- Charts should match web layout (bar chart mileage top, line chart pace below)
- Bottom tab bar with icons (not text only)

</specifics>

<deferred>
## Deferred Ideas

- Offline sync with WatermelonDB — Phase 5
- Mobile push notifications — not in requirements
- GPX import / run tracking with GPS — not in requirements
- Dark mode — not in scope

</deferred>

---

*Phase: 04-mobile-shell*
*Context gathered: 2026-07-18*
