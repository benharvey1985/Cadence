# Phase 7: Admin + Polish - Context

**Gathered:** 2026-07-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Admin interface for self-hosters: user management, server health dashboard, database backups, and log viewer. Admin is a role on the users table — first user registered is admin.

**Requirements:** ADMIN-01, ADMIN-02, ADMIN-03, ADMIN-04
</domain>

<decisions>
## Implementation Decisions

### Admin Role
- **D-01:** Admin role as a boolean column on users table (`isAdmin` default false)
- **D-02:** First registered user auto-assigned admin role (via registration logic)
- **D-03:** Admin routes under `/api/admin/*` with admin-auth middleware

### User Management
- **D-04:** GET /api/admin/users — list all users with status/pagination
- **D-05:** PUT /api/admin/users/:id/disable — disable user (set isActive = false)
- **D-06:** DELETE /api/admin/users/:id — hard delete (admin confirmation)
- **D-07:** Cannot disable/delete your own account

### Server Health
- **D-08:** GET /api/admin/health — returns: db status (SELECT 1), memory usage (process.memoryUsage()), connection pool size (pgPool.totalCount), uptime, version
- **D-09:** Health data is real-time, not cached

### Database Backups
- **D-10:** POST /api/admin/backup — triggers pg_dump via child_process, saves to /var/backups/cadence/
- **D-11:** GET /api/admin/backups — lists available backup files with timestamps/sizes
- **D-12:** Backups run in background, return immediately with job ID

### Log Viewer
- **D-13:** GET /api/admin/logs?level=error&limit=50 — tail recent logs from pino log file
- **D-14:** Logs filtered by level (error/warn/info/debug), paginated

### UI
- **D-15:** Admin pages under /admin route on web SPA (admin-only access)
- **D-16:** Dashboard: server health cards, recent errors, backup list
- **D-17:** Users table with disable/delete actions
- **D-18:** Admin nav only visible to users with isAdmin=true
- **D-19:** Mobile admin not in scope (Phase 4 deferred — admin is web-only)

### the agent's Discretion
- Admin UI styling and component layout
- Backup retention policy
- Log file path configuration
- Rate limiting on admin endpoints
</decisions>

<canonical_refs>
- `.planning/REQUIREMENTS.md` § Admin — ADMIN-01 through ADMIN-04
- `packages/backend/src/db/schema/users.ts` — User schema (add isAdmin column)
- `packages/web/src/pages/Dashboard.tsx` — Card layout pattern
</canonical_refs>

<deferred>
- Server health alerting / notifications — Phase 8 (future)
- Automated scheduled backups — not in requirements
- Audit log for admin actions — not in requirements
- Mobile admin — not in scope
</deferred>

---

*Phase: 07-admin-polish*
*Context gathered: 2026-07-18*
