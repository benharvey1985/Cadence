<!-- generated-by: gsd-doc-writer -->
# Cadence API Reference

## Overview

Cadence exposes a RESTful JSON API at the `/api` prefix. The API follows a consistent response envelope and uses JWT Bearer tokens for authenticated endpoints.

### Base URL

```
http://localhost:3000/api
```

In production, the base URL is determined by the deployment host. All paths documented below are relative to the `/api` prefix.

### Response Envelope

Every response conforms to the shape:

```json
{
  "data": { ... } | null,
  "error": { "code": "string", "message": "string", "details": ... } | null
}
```

Successful responses set `data` to the payload and `error` to `null`. Error responses set `data` to `null` and populate `error` with a machine-readable `code`, a human-readable `message`, and optionally a `details` object (e.g., field-level validation errors).

### Authentication

Most endpoints require a JWT access token sent via the `Authorization` header:

```
Authorization: Bearer <access_token>
```

- **Access token expiry**: 15 minutes (configurable via `JWT_ACCESS_EXPIRES_IN`).
- **Refresh token expiry**: 7 days (configurable via `JWT_REFRESH_EXPIRES_IN`).
- Tokens are signed using HS256 (`jose` library).
- Admin-protected endpoints require the additional `adminAuth` middleware, which checks `req.user.isAdmin`.

---

## Authentication

### POST /auth/register

Create a new user account.

| Field    | Type   | Required | Description                        |
| -------- | ------ | -------- | ---------------------------------- |
| email    | string | yes      | Valid email address                |
| password | string | yes      | Minimum 8 characters               |
| name     | string | no       | Display name                       |

**Auth required**: No

**Response** `201 Created`:

```json
{
  "data": {
    "user": { "id": "uuid", "email": "...", "name": "..." },
    "accessToken": "string",
    "refreshToken": "string"
  },
  "error": null
}
```

### POST /auth/login

Authenticate with email and password.

| Field    | Type   | Required | Description    |
| -------- | ------ | -------- | -------------- |
| email    | string | yes      | Valid email    |
| password | string | yes      | User password  |

**Auth required**: No

**Response** `200 OK`:

```json
{
  "data": {
    "user": { "id": "uuid", "email": "...", "name": "..." },
    "accessToken": "string",
    "refreshToken": "string"
  },
  "error": null
}
```

### POST /auth/refresh

Obtain a new access token using a valid refresh token.

| Field        | Type   | Required | Description        |
| ------------ | ------ | -------- | ------------------ |
| refreshToken | string | yes      | Valid refresh token |

**Auth required**: No

**Response** `200 OK`:

```json
{
  "data": {
    "accessToken": "string",
    "refreshToken": "string"
  },
  "error": null
}
```

### POST /auth/logout

Invalidate a refresh token.

| Field        | Type   | Required | Description        |
| ------------ | ------ | -------- | ------------------ |
| refreshToken | string | yes      | Token to invalidate |

**Auth required**: No

**Response** `200 OK`:

```json
{
  "data": null,
  "error": null
}
```

### GET /auth/me

Return the currently authenticated user's profile.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": {
    "id": "uuid",
    "email": "string",
    "name": "string"
  },
  "error": null
}
```

---

## Training Plan Templates

### GET /templates

List all available training plan templates.

**Auth required**: No

**Response** `200 OK`:

```json
{
  "data": [
    {
      "id": "uuid",
      "name": "5K Beginner",
      "description": "...",
      "durationWeeks": 8,
      "daysPerWeek": 3
    }
  ],
  "error": null
}
```

### GET /templates/:id

Get a single template by ID.

**Auth required**: No

**Response** `200 OK`:

```json
{
  "data": {
    "id": "uuid",
    "name": "string",
    "description": "string",
    "durationWeeks": 8,
    "daysPerWeek": 3,
    "weeks": [ ... ]
  },
  "error": null
}
```

---

## Training Plans

All plan endpoints require authentication.

### POST /plans

Create a custom training plan from a template.

| Field             | Type   | Required | Description                              |
| ----------------- | ------ | -------- | ---------------------------------------- |
| templateId        | string | yes      | UUID of the base template                |
| name              | string | no       | Custom plan name (max 100)               |
| raceDate          | string | yes      | ISO date string                          |
| daysPerWeek       | number | yes      | 2-7                                      |
| durationWeeks     | number | yes      | 4-52                                     |
| experienceLevel   | string | no       | `beginner`, `intermediate`, or `advanced` |
| preferredLongRunDay | number | no     | 0 (Sunday) - 6 (Saturday)                |
| targetRacePace    | string | no       | e.g. `"5:00 /km"`                        |

**Auth required**: Yes

**Response** `201 Created`:

```json
{
  "data": {
    "id": "uuid",
    "name": "string",
    "weeks": [ ... ]
  },
  "error": null
}
```

### GET /plans

List the authenticated user's plans.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": [ { "id": "uuid", "name": "...", "status": "active" } ],
  "error": null
}
```

### GET /plans/:id

Get a single plan with full workout schedule.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": {
    "id": "uuid",
    "name": "string",
    "weeks": [ ... ],
    "workouts": [ ... ]
  },
  "error": null
}
```

### GET /plans/:id/projection

Project the race-day finish time from recent runs, plus race-day pacing guidance derived from the stored target pace or target time.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": {
    "planId": "uuid",
    "asOfDate": "2026-12-02",
    "targetDistanceKm": 21.1,
    "targetRaceTimeSeconds": 6300,
    "targetRaceTime": "1:45:00",
    "raceDayPacing": {
      "targetPacePerKm": "4:59/km",
      "targetPacePerMile": "8:01/mi",
      "evenSplits": [ { "km": 1, "split": "4:59/km", "cumulative": "4:59" } ],
      "negativeSplitGuidance": {
        "firstHalfPace": "5:06/km",
        "secondHalfPace": "4:51/km",
        "rationale": "Negative split strategy: ..."
      },
      "effortZones": { "start": "RPE 4-5, conversational", "middle": "RPE 6-7, controlled", "finish": "RPE 8-9, hard" },
      "nutritionCues": [ { "km": 5, "cue": "Energy gel + water" } ]
    },
    "projection": { "method": "riegel", "sufficient": true, "projectedSeconds": 6180 },
    "comparison": { "status": "ahead", "deltaSeconds": 120 }
  },
  "error": null
}
```

`raceDayPacing` is `null` when the plan has neither a target pace nor a target time.

### PUT /plans/:id

Update a plan's name or status.

| Field  | Type   | Required | Description                                 |
| ------ | ------ | -------- | ------------------------------------------- |
| name   | string | no       | New plan name (max 100)                     |
| status | string | no       | `active`, `completed`, or `archived`        |

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": { "id": "uuid", "name": "string", "status": "active" },
  "error": null
}
```

### DELETE /plans/:id

Delete a plan and its associated workouts.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": null,
  "error": null
}
```

---

## Workout Logs

All workout log endpoints require authentication.

### POST /workouts

Log a completed workout.

| Field             | Type   | Required | Description                           |
| ----------------- | ------ | -------- | ------------------------------------- |
| planWorkoutId     | string | no       | UUID linking to a scheduled workout   |
| date              | string | yes      | ISO date string                       |
| distanceKm        | number | yes      | Positive number                       |
| durationMinutes   | number | yes      | Positive integer                      |
| perceivedEffort   | number | no       | 1-10 RPE scale                        |
| notes             | string | no       | Max 1000 characters                   |
| heartRateAvg      | number | no       | Positive integer                      |
| heartRateMax      | number | no       | Positive integer                      |
| elevationGain     | number | no       | Integer                               |
| temperature       | number | no       | Integer (Celsius)                     |
| weatherConditions | string | no       | Max 50 characters                     |
| routeName         | string | no       | Max 100 characters                    |
| shoes             | string | no       | Max 100 characters                    |

**Auth required**: Yes

**Response** `201 Created`:

```json
{
  "data": { "id": "uuid", "date": "2026-07-18", "distanceKm": 5.0, "durationMinutes": 30 },
  "error": null
}
```

### GET /workouts/weekly

Get workout logs for the current week (or a specified week).

Query parameters:
- `weekStart` (optional) — ISO date string for the start of the week.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": [ { "id": "uuid", "date": "2026-07-18", "distanceKm": 5.0 } ],
  "error": null
}
```

### GET /workouts/:id

Get a single workout log.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": { "id": "uuid", "date": "2026-07-18", "distanceKm": 5.0, "durationMinutes": 30, "notes": "..." },
  "error": null
}
```

### PUT /workouts/:id

Update a workout log. Accepts any subset of the create fields.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": { "id": "uuid", "distanceKm": 6.0 },
  "error": null
}
```

### DELETE /workouts/:id

Delete a workout log.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": null,
  "error": null
}
```

---

## Comments

Nested under workout logs.

### GET /workouts/:workoutLogId/comments

List comments for a workout log.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": [ { "id": "uuid", "body": "Great run!", "authorId": "uuid", "createdAt": "..." } ],
  "error": null
}
```

### POST /workouts/:workoutLogId/comments

Add a comment to a workout log.

| Field | Type   | Required | Description         |
| ----- | ------ | -------- | ------------------- |
| body  | string | yes      | Max 1000 characters |

**Auth required**: Yes

**Response** `201 Created`:

```json
{
  "data": { "id": "uuid", "body": "Great run!" },
  "error": null
}
```

### DELETE /workouts/:workoutLogId/comments/:id

Delete a comment. Only the comment author can delete.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": null,
  "error": null
}
```

---

## Dashboard

### GET /dashboard

Aggregated stats for the authenticated user.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": {
    "thisWeek": { "distanceKm": 25.0, "durationMinutes": 180, "workoutCount": 4 },
    "totalDistanceKm": 340.0,
    "activePlan": { "id": "uuid", "name": "5K Plan" },
    "recentWorkouts": [ ... ]
  },
  "error": null
}
```

---

## Clubs

All club endpoints require authentication.

### POST /clubs

Create a new club.

| Field       | Type    | Required | Description       |
| ----------- | ------- | -------- | ----------------- |
| name        | string  | yes      | Max 100 characters |
| description | string  | no       | Max 500 characters |
| isPublic    | boolean | no       | Default false     |

**Auth required**: Yes

**Response** `201 Created`:

```json
{
  "data": { "id": "uuid", "name": "Morning Runners", "isPublic": true },
  "error": null
}
```

### GET /clubs

List clubs the authenticated user is a member of.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": [ { "id": "uuid", "name": "...", "memberCount": 12 } ],
  "error": null
}
```

### GET /clubs/:id

Get club details including member list. Member objects contain only `id` and `name`; email addresses are never returned.

A public club is visible to any authenticated user. A private club is visible only to its members; a non-member receives `404 CLUB_NOT_FOUND`, identical to a missing club, so club ids cannot be enumerated.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": {
    "id": "uuid",
    "name": "Morning Runners",
    "description": "...",
    "members": [ { "id": "uuid", "name": "...", "totalDistanceKm": 120 } ]
  },
  "error": null
}
```

### PUT /clubs/:id

Update club details. Only club admins can update.

| Field       | Type    | Required | Description        |
| ----------- | ------- | -------- | ------------------ |
| name        | string  | no       | Max 100 characters |
| description | string  | no       | Max 500 characters |
| isPublic    | boolean | no       |                    |

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": { "id": "uuid", "name": "Updated Name" },
  "error": null
}
```

### DELETE /clubs/:id

Delete a club. Only club admins can delete.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": null,
  "error": null
}
```

### POST /clubs/:id/members

Join a club (or accept an invitation).

**Auth required**: Yes

**Response** `201 Created`:

```json
{
  "data": { "clubId": "uuid", "userId": "uuid" },
  "error": null
}
```

### DELETE /clubs/:id/members/:userId

Remove a member from a club. A member may remove themselves (leave); removing any other member requires a club admin. The last remaining admin cannot leave (`400 LAST_ADMIN`).

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": null,
  "error": null
}
```

### GET /clubs/:id/leaderboard

Get the club's distance leaderboard for the current month.

A public club's leaderboard is readable by any authenticated user. A private club's leaderboard returns `404 CLUB_NOT_FOUND` to non-members. Entries contain no email address (`userEmail` was removed). Runs whose outcome is `skipped` do not count; legacy runs with a `null` outcome still do.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": [
    { "userId": "uuid", "name": "Alice", "totalDistanceKm": 240.5 },
    { "userId": "uuid", "name": "Bob", "totalDistanceKm": 180.2 }
  ],
  "error": null
}
```

---

## Friends

All friend endpoints require authentication.

### POST /friends/request

Send a friend request.

| Field       | Type   | Required | Description           |
| ----------- | ------ | -------- | --------------------- |
| addresseeId | string | yes      | UUID of target user   |

**Auth required**: Yes

**Response** `201 Created`:

```json
{
  "data": { "id": "uuid", "status": "pending" },
  "error": null
}
```

### PUT /friends/:id/accept

Accept an incoming friend request.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": { "id": "uuid", "status": "accepted" },
  "error": null
}
```

### PUT /friends/:id/reject

Reject an incoming friend request.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": { "id": "uuid", "status": "rejected" },
  "error": null
}
```

### GET /friends

List accepted friends.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": [ { "id": "uuid", "name": "...", "totalDistanceKm": 100 } ],
  "error": null
}
```

### GET /friends/pending

List pending friend requests (incoming).

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": [ { "id": "uuid", "from": { "id": "uuid", "name": "...", "email": "..." } } ],
  "error": null
}
```

### DELETE /friends/:id

Unfriend or cancel a friend request.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": null,
  "error": null
}
```

---

## Feed

### GET /feed

Get the activity feed for the authenticated user (friends' recent workouts).

Visibility rules:
- `public` entries from the viewer's friends and from members of the viewer's clubs.
- `club-only` entries whose `club_id` is one of the viewer's clubs.
- `private` entries are never returned.

`club-only` visibility is decided by the entry's own `club_id`, not by any shared club membership.

Query parameters:
- `cursor` (optional) — Opaque cursor for pagination.
- `limit` (optional) — Number of items to return.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": [
    {
      "type": "workout",
      "workoutLog": { "id": "uuid", "distanceKm": 10.0, "date": "..." },
      "user": { "id": "uuid", "name": "Alice" },
      "createdAt": "..."
    }
  ],
  "error": null,
  "meta": { "cursor": "..." }
}
```

---

## Messages

All message endpoints require authentication.

### GET /messages/conversations

List the authenticated user's conversations.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": [
    {
      "userId": "uuid",
      "name": "Bob",
      "lastMessage": { "body": "See you at the run", "createdAt": "..." },
      "unreadCount": 2
    }
  ],
  "error": null
}
```

### GET /messages/:userId

Get the message thread with a specific user.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": [
    {
      "id": "uuid",
      "senderId": "uuid",
      "receiverId": "uuid",
      "body": "Hey, nice run today!",
      "createdAt": "...",
      "readAt": "..."
    }
  ],
  "error": null
}
```

### POST /messages

Send a direct message.

| Field      | Type   | Required | Description         |
| ---------- | ------ | -------- | ------------------- |
| receiverId | string | yes      | UUID of recipient   |
| body       | string | yes      | Max 2000 characters |

**Auth required**: Yes

**Response** `201 Created`:

```json
{
  "data": { "id": "uuid", "body": "Hey, nice run today!", "createdAt": "..." },
  "error": null
}
```

### PUT /messages/:id/read

Mark a message as read.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": { "id": "uuid", "readAt": "..." },
  "error": null
}
```

---

## Sync (WatermelonDB)

### POST /sync

Synchronize local database changes with the server. Used by the mobile app's WatermelonDB integration.

The request body carries a WatermelonDB push payload (`changes`, or `null` for a pull-only
request) plus the cursor from the previous response (`lastPulledAt`, ISO-8601 or `null`).

**Sync tables** — exactly these four; there is no `comments` table in the sync protocol:

| Table | Deletable through push |
|-------|------------------------|
| `workout_logs` | yes |
| `plans` | no (read-only through sync; manage plans through the plan endpoints) |
| `plan_weeks` | no (read-only through sync) |
| `plan_workouts` | no (read-only through sync) |

**Pull** — `changes[table].created` holds rows whose server `created_at` is newer than
`lastPulledAt`; `updated` holds every other changed row; `deleted` is an array of ids only
(no record bodies). `lastPulledAt: null` returns the whole caller dataset. Pull is not
paginated: one response carries the caller's entire delta.

**Cursor** — `timestamp` is the database clock minus a 10 s overlap window, so a row committed
while a pull is in flight is re-delivered on the next pull rather than lost. Clients must send
the returned `timestamp` back unchanged; a cursor in the future is clamped to the database
clock, an unparseable one is rejected with `400 INVALID_LAST_PULLED_AT`.

**Push** — a `created` record whose id already exists on the server is applied as an update,
which makes a retried push idempotent. Pushing changes for `plans`, `plan_weeks` or
`plan_workouts` is rejected (`403 PLAN_SYNC_READ_ONLY`); those tables are server-generated.

**Retention** — deletion tombstones are kept for 90 days and pruned on server startup by age
only. A device that has been offline longer than 90 days must re-download its data.

**Auth required**: Yes

**Response** `200 OK`:

```json
{
  "data": {
    "changes": {
      "workout_logs": { "created": [], "updated": [], "deleted": [] },
      "plans": { "created": [], "updated": [], "deleted": [] },
      "plan_weeks": { "created": [], "updated": [], "deleted": [] },
      "plan_workouts": { "created": [], "updated": [], "deleted": [] }
    },
    "timestamp": "2026-07-18T12:00:00Z"
  },
  "error": null
}
```

---

## Admin

All admin endpoints require authentication and the admin role (`isAdmin: true`).

### GET /admin/health

System health check with database status.

**Auth required**: Yes (Admin)

**Response** `200 OK`:

```json
{
  "data": {
    "status": "ok",
    "timestamp": "2026-07-18T12:00:00Z",
    "db": "connected",
    "uptime": 12345.6
  },
  "error": null
}
```

### POST /admin/backup

Create a database backup.

**Auth required**: Yes (Admin)

**Response** `201 Created`:

```json
{
  "data": { "id": "uuid", "createdAt": "...", "sizeBytes": 1024000 },
  "error": null
}
```

### GET /admin/backups

List available database backups.

**Auth required**: Yes (Admin)

**Response** `200 OK`:

```json
{
  "data": [ { "id": "uuid", "createdAt": "...", "sizeBytes": 1024000 } ],
  "error": null
}
```

### GET /admin/logs

Retrieve application logs.

Query parameters:
- `level` (optional) — Filter by log level (`info`, `warn`, `error`, `debug`).
- `limit` (optional) — Number of log entries to return.

**Auth required**: Yes (Admin)

**Response** `200 OK`:

```json
{
  "data": {
    "entries": [
      { "timestamp": "...", "level": "info", "message": "..." }
    ],
    "total": 100
  },
  "error": null
}
```

### GET /admin/users

List all registered users.

**Auth required**: Yes (Admin)

**Response** `200 OK`:

```json
{
  "data": [
    { "id": "uuid", "email": "...", "name": "...", "isAdmin": false, "isActive": true, "createdAt": "..." }
  ],
  "error": null
}
```

### PUT /admin/users/:id/disable

Toggle a user's active status.

**Auth required**: Yes (Admin)

**Response** `200 OK`:

```json
{
  "data": { "id": "uuid", "isActive": false },
  "error": null
}
```

### DELETE /admin/users/:id

Delete a user account and associated data.

**Auth required**: Yes (Admin)

**Response** `200 OK`:

```json
{
  "data": null,
  "error": null
}
```

---

## Error Codes

| HTTP Status | Code              | Description                               | Trigger                                         |
| ----------- | ----------------- | ----------------------------------------- | ----------------------------------------------- |
| 400         | `VALIDATION_ERROR` | Request body failed schema validation    | Zod validation failure; `details` contains field errors |
| 401         | `UNAUTHORIZED`     | Missing or invalid authorization header   | No `Bearer` token provided                      |
| 401         | `TOKEN_EXPIRED`    | Access token is expired or malformed      | Token signature invalid or past expiry          |
| 403         | `FORBIDDEN`        | Insufficient permissions                  | Non-admin user accessing admin endpoint         |
| 500         | `INTERNAL_ERROR`   | Unexpected server error                   | Unhandled exception (logged server-side)        |

Error responses use the standard envelope:

```json
{
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data",
    "details": {
      "email": ["Invalid email address"],
      "password": ["Password must be at least 8 characters"]
    }
  }
}
```

---

## Rate Limiting

No rate limiting middleware is currently configured. Requests are not throttled by the application layer.
<!-- VERIFY: Rate limiting may be enforced at the infrastructure level (reverse proxy, load balancer, or API gateway) in production deployments. -->

---

## Pagination

Paginated endpoints (feed, friends) accept `cursor` and `limit` query parameters. When more results are available, a `meta.cursor` value is returned in the response. Pass this value back as the `cursor` query parameter on the next request to retrieve the next page.
