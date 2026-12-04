---
status: testing
phase: 01-backend-foundation-auth
source: 01-01-SUMMARY.md, 01-02-SUMMARY.md
started: 2026-07-18T12:48:00Z
updated: 2026-07-18T12:48:00Z
---

## Current Test

number: 1
name: Cold Start Smoke Test
expected: |
  Docker Compose stack starts cleanly: `db` (postgres:17-alpine) becomes healthy, `backend` server boots without errors, and `GET /api/health` returns `{ data: { status: "ok", db: "connected", ... }, error: null }` with HTTP 200.
awaiting: user response

## Tests

### 1. Cold Start Smoke Test
expected: Docker Compose starts cleanly, health endpoint returns `{"status":"ok","db":"connected"}`
result: [pending]

### 2. Health Check
expected: `GET /api/health` returns 200 `{ data: { status: "ok", timestamp, db: "connected", uptime }, error: null }` — confirms DB connectivity
result: [pending]

### 3. Register User
expected: `POST /api/auth/register` with `{ email, password, name? }` returns 201 `{ data: { user, accessToken, refreshToken }, error: null }`
result: [pending]

### 4. Duplicate Email Registration
expected: `POST /api/auth/register` with same email returns 409 `{ error: { code: "EMAIL_EXISTS" } }`
result: [pending]

### 5. Login Success
expected: `POST /api/auth/login` with valid credentials returns 200 `{ data: { user, accessToken, refreshToken }, error: null }`
result: [pending]

### 6. Login Invalid Credentials
expected: `POST /api/auth/login` with wrong password returns 401 `{ error: { code: "INVALID_CREDENTIALS" } }` — same message for non-existent email
result: [pending]

### 7. Refresh Token
expected: `POST /api/auth/refresh` with valid refresh token returns 200 `{ data: { accessToken, refreshToken }, error: null }`
result: [pending]

### 8. Refresh Token Reuse
expected: `POST /api/auth/refresh` with an already-used refresh token returns 401 `{ error: { code: "TOKEN_REUSE" } }` — family rotation kicks in
result: [pending]

### 9. Logout
expected: `POST /api/auth/logout` with valid refresh token returns 200 `{ data: { message: "Logged out successfully" }, error: null }`
result: [pending]

### 10. Protected Route (Unauthenticated)
expected: `GET /api/auth/me` (or any protected route) without `Authorization` header returns 401 `{ error: { code: "UNAUTHORIZED" } }`
result: [pending]

### 11. Protected Route (Authenticated)
expected: Same route with `Authorization: Bearer <accessToken>` returns 200 `{ data: { id, email } }` — confirms middleware populates `req.user`
result: [pending]

## Summary

total: 11
passed: 0
issues: 0
pending: 11
skipped: 0

## Gaps

[none yet]
