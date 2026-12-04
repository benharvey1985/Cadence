# Phase 12: Ops & Observability - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-03
**Phase:** 12-ops-observability
**Areas discussed:** Restore execution path, Restore safety net, Upgrade automation, Metrics + logs

---

## Restore execution path

| Option | Description | Selected |
|--------|-------------|----------|
| API prepares, CLI applies | API validates the backup and returns a ready-to-run command; never drops the live schema itself | ✓ |
| API restores in-process | Endpoint runs psql against the live DB from inside the container | |
| CLI script only | No API change; a host script the operator runs | |

**User's choice:** API prepares, CLI applies
**Notes:** Keeps the API's own pool out of the schema being replaced; the command shown is generated from validation so docs and API cannot diverge.

| Option | Description | Selected |
|--------|-------------|----------|
| Full maintenance mode | Mutating routes 503, reads keep working, health reports maintenance | ✓ |
| Read-only mode | Writes rejected but sessions stay alive | |
| No gating | App keeps serving normally during restore | |

**User's choice:** Full maintenance mode

| Option | Description | Selected |
|--------|-------------|----------|
| Ship `scripts/restore.sh` | One tested entry point: validate, snapshot, psql, clear errors | ✓ |
| Return raw compose command | Full compose string interpolated by the API | |
| Download link only | Admin downloads the .sql and follows docs | |

**User's choice:** Ship `scripts/restore.sh`

| Option | Description | Selected |
|--------|-------------|----------|
| Web admin UI shows the command | Backups list gains "Prepare restore", command + copy button + banner | ✓ |
| API + CLI only | No UI change | |
| Disabled UI button | Discoverable but cannot execute | |

**User's choice:** Web admin UI shows the command

---

## Restore safety net

| Option | Description | Selected |
|--------|-------------|----------|
| Always snapshot first | Fresh pg_dump before any change; abort if it fails or is empty | ✓ |
| Snapshot only with a flag | Default fast, `--snapshot` opts in | |
| No pre-restore snapshot | Trust the chosen backup and disk | |

**User's choice:** Always snapshot first

| Option | Description | Selected |
|--------|-------------|----------|
| Cheap structural checks | Path inside BACKUP_DIR, size > 0, pg_dump header | ✓ |
| Dry-run into a temp DB | Full restore into `cadence_restore_check` first | |
| Exist + size only | Any non-empty file accepted | |

**User's choice:** Cheap structural checks

| Option | Description | Selected |
|--------|-------------|----------|
| Single transaction in place | `psql --single-transaction -v ON_ERROR_STOP=1` around drop/create schema | ✓ |
| Temp DB then swap | Restore to `cadence_restore`, rename via superuser | |
| Straight psql, no transaction | Fastest; partial restore possible on failure | |

**User's choice:** Single transaction in place

| Option | Description | Selected |
|--------|-------------|----------|
| Typed filename confirmation | Show size/mtime and newest-workout comparison, require exact filename | ✓ |
| `--yes` flag only | Proceed when flagged | |
| No confirmation | Validated + snapshotted is enough | |

**User's choice:** Typed filename confirmation

---

## Upgrade automation

| Option | Description | Selected |
|--------|-------------|----------|
| `scripts/upgrade.sh` | Backup → migrate in one-off container → restart → health poll | ✓ |
| Makefile targets | `make upgrade` / `make rollback` | |
| Docs only | Keep manual safe-cutover steps | |

**User's choice:** `scripts/upgrade.sh`

| Option | Description | Selected |
|--------|-------------|----------|
| Backup + migrate + restart + health | Operator supplies the image; script owns the risky sequence | ✓ |
| Full pipeline | Also `git pull` and `docker compose build` | |
| Add automatic rollback | Restore snapshot and redeploy previous image on failure | |

**User's choice:** Backup + migrate + restart + health

| Option | Description | Selected |
|--------|-------------|----------|
| Write a state file | `.upgrade-state.json` with digest, backup filename, timestamp; prints rollback steps | ✓ |
| Print instructions only | Echo backup path and rollback commands | |
| No rollback artifact | Exit non-zero with the backup path in the message | |

**User's choice:** Write a state file

| Option | Description | Selected |
|--------|-------------|----------|
| Add an upgrade CI job | Seed PG17 from a previous-release dump, migrate from the image, boot, assert health + SPA | ✓ |
| Rely on migration tests | Existing fresh/adoption/no-op coverage only | |
| Manual only | Document a rehearsal before each release | |

**User's choice:** Add an upgrade CI job

---

## Metrics + logs

| Option | Description | Selected |
|--------|-------------|----------|
| JSON endpoint, no dependency | `GET /api/metrics` in the existing envelope | ✓ |
| Prometheus text via prom-client | Exposition format, new dependency | |
| Both formats | JSON + Prometheus from one collector | |

**User's choice:** JSON endpoint, no dependency

| Option | Description | Selected |
|--------|-------------|----------|
| Public, aggregate only | No auth, counters and pool numbers only | ✓ |
| Admin-authenticated | Requires admin JWT | |
| Public summary + admin detail | Two shapes | |

**User's choice:** Public, aggregate only

| Option | Description | Selected |
|--------|-------------|----------|
| Process + DB + HTTP | Uptime/memory/loop lag, pool stats, request counts and route-class latency | ✓ |
| Process + DB only | No HTTP middleware | |
| HTTP + process only | No pool introspection | |

**User's choice:** Process + DB + HTTP

| Option | Description | Selected |
|--------|-------------|----------|
| Dual-write + rotation | stdout + `cadence.log`, ~10 MB rotate keeping one previous | ✓ |
| stdout only, ring buffer | Admin viewer serves an in-memory tail | |
| File only | Skip stdout; `docker logs` empty | |

**User's choice:** Dual-write + rotation

---

## the agent's Discretion

- Maintenance-mode mechanism and how it clears.
- Metric bucket boundaries and route-class classification.
- Script test approach and exact bash structure.
- Response shape of the prepared restore command.
- Log rotation implementation without a new dependency.

## Deferred Ideas

- Backup retention/pruning policy.
- Automatic rollback after a failed upgrade.
- Prometheus/Grafana export.
- Restore dry-run into a temporary database.
- Per-route latency in the public metrics payload.
