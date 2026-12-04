import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Client } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder, loadMigrationFiles } from '../db/migration-files';

// Every client is phase-scoped: terminate-backends.sql kills every backend on the
// database except psql's own, so a client that survives a phase is dead afterwards.
const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;

const MIGRATIONS_FOLDER = defaultMigrationsFolder();
const MIGRATIONS = loadMigrationFiles(MIGRATIONS_FOLDER);
// packages/backend/migrations -> repo root, independent of the test runner's cwd.
const REPO_ROOT = resolve(dirname(MIGRATIONS_FOLDER), '..', '..');
const TERMINATE_SQL = readFileSync(resolve(REPO_ROOT, 'scripts/sql/terminate-backends.sql'), 'utf8');
const RESTORE_SQL = readFileSync(resolve(REPO_ROOT, 'scripts/sql/restore-apply.sql'), 'utf8');

const USER_ID = '11111111-1111-4111-8111-111111111111';
const TEMPLATE_ID = '22222222-2222-4222-8222-222222222222';
const PLAN_ID = '33333333-3333-4333-8333-333333333333';
const WORKOUT_ID = '44444444-4444-4444-8444-444444444444';
const PLAN_NAME = 'Restored Base Plan';
const SEEDED_EMAIL = 'restore@example.test';
const MARKER_EMAIL = 'restore-marker@example.test';

const RUNNER_HINT =
  'run this suite in cadence-backend:ci (its psql/pg_dump ship with the postgres:17-alpine service) or with a PostgreSQL 17.6+ client';

interface Compatibility {
  skipReason?: string;
}

let compatibility: Compatibility = { skipReason: 'runner compatibility was not checked' };

interface TemporaryDatabase {
  name: string;
  url: string;
}

async function openClient(url: string, phase: string): Promise<Client> {
  const client = new Client({
    connectionString: url,
    application_name: `cadence-restore-test-${phase}`,
  });
  await client.connect();
  return client;
}

async function withTemporaryDatabase(
  operation: (database: TemporaryDatabase) => Promise<void>,
): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required when RUN_DB_TESTS=1');

  const databaseName = `cadence_restore_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const adminUrl = new URL(connectionString);
  adminUrl.pathname = '/postgres';
  const databaseUrl = new URL(connectionString);
  databaseUrl.pathname = `/${databaseName}`;
  const admin = new Client({
    connectionString: adminUrl.toString(),
    application_name: 'cadence-restore-test-admin',
  });
  await admin.connect();

  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${databaseName}" TEMPLATE template0`);
    created = true;

    const probe = await openClient(databaseUrl.toString(), 'version');
    try {
      const version = await probe.query<{ server_version_num: string }>('SHOW server_version_num');
      const major = Math.floor(Number(version.rows[0]!.server_version_num) / 10000);
      if (major !== 17) {
        throw new Error(`Restore integration tests require PostgreSQL 17; received major ${major}`);
      }
    } finally {
      await probe.end();
    }

    await operation({ name: databaseName, url: databaseUrl.toString() });
  } finally {
    if (created) await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
    await admin.end();
  }
}

function binaryMissing(name: string): boolean {
  const result = spawnSync(name, ['--version'], { encoding: 'utf8' });
  return Boolean(result.error) || result.status !== 0;
}

function binaryVersion(name: string): { major: number; minor: number } | undefined {
  const result = spawnSync(name, ['--version'], { encoding: 'utf8' });
  const match = String(result.stdout ?? '').match(/(\d+)\.(\d+)/);
  if (!match) return undefined;
  return { major: Number(match[1]), minor: Number(match[2]) };
}

async function readServerVersion(connectionString: string): Promise<{ major: number; minor: number }> {
  const client = new Client({
    connectionString,
    application_name: 'cadence-restore-test-compat',
  });
  await client.connect();
  try {
    const result = await client.query<{ server_version_num: string }>('SHOW server_version_num');
    const num = Number(result.rows[0]!.server_version_num);
    return { major: Math.floor(num / 10000), minor: num % 10000 };
  } finally {
    await client.end();
  }
}

async function checkRunner(): Promise<Compatibility> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return { skipReason: 'restore integration: DATABASE_URL is not set' };

  if (binaryMissing('psql')) {
    return { skipReason: `restore integration: psql not found on PATH — ${RUNNER_HINT}` };
  }
  if (binaryMissing('pg_dump')) {
    return { skipReason: `restore integration: pg_dump not found on PATH — ${RUNNER_HINT}` };
  }

  const host = binaryVersion('pg_dump');
  if (!host) {
    return { skipReason: `restore integration: could not read the host pg_dump version — ${RUNNER_HINT}` };
  }

  const server = await readServerVersion(connectionString);
  if (host.major < server.major) {
    return {
      skipReason: `restore integration: host pg_dump ${host.major}.${host.minor} is older than server ${server.major}.${server.minor} — ${RUNNER_HINT}`,
    };
  }

  const help = spawnSync('pg_dump', ['--help'], { encoding: 'utf8' });
  if (!`${help.stdout}${help.stderr}`.includes('--restrict-key')) {
    return {
      skipReason: `restore integration: host pg_dump ${host.major}.${host.minor} has no --restrict-key (needs 17.6+; server ${server.major}.${server.minor}) — ${RUNNER_HINT}`,
    };
  }

  return {};
}

async function seedRestorableData(client: Client): Promise<void> {
  await client.query(
    `INSERT INTO plan_templates
       (id, slug, version, generator_version, name, distance_km, default_duration_weeks, default_days_per_week, config)
     VALUES ($1, 'restore-test-5k', 1, 'restore-test', 'Restore Test 5K', '5.00', 4, 3, '{}'::jsonb)`,
    [TEMPLATE_ID],
  );
  await client.query(
    'INSERT INTO users (id, email, password_hash, name) VALUES ($1, $2, $3, $4)',
    [USER_ID, SEEDED_EMAIL, 'seed-hash', 'Restore Runner'],
  );
  await client.query(
    `INSERT INTO plans (id, user_id, template_id, name, race_date, start_date, days_per_week, duration_weeks)
     VALUES ($1, $2, $3, $4, '2027-01-01', '2026-11-01', 3, 4)`,
    [PLAN_ID, USER_ID, TEMPLATE_ID, PLAN_NAME],
  );
  await client.query(
    `INSERT INTO workout_logs (id, user_id, date, distance_km, duration_minutes)
     VALUES ($1, $2, '2026-11-02', '5.00', 30)`,
    [WORKOUT_ID, USER_ID],
  );
}

function dumpDatabase(url: string, file: string): void {
  const result = spawnSync(
    'pg_dump',
    ['--format=plain', '--no-owner', '--no-privileges', '--restrict-key=cadencetest', '-f', file, url],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    throw new Error(`pg_dump failed (${result.status}): ${result.stderr}`);
  }
}

function applyRestore(url: string, dumpPath: string) {
  const terminate = spawnSync(
    'psql',
    ['-X', '-v', 'ON_ERROR_STOP=1', '-d', url, '-c', TERMINATE_SQL],
    { encoding: 'utf8' },
  );
  const restore = spawnSync(
    'psql',
    [
      '-X',
      '-v',
      'ON_ERROR_STOP=1',
      '--single-transaction',
      '-d',
      url,
      '-c',
      'SET lock_timeout = 30000',
      '-c',
      RESTORE_SQL,
      '-f',
      dumpPath,
    ],
    { encoding: 'utf8' },
  );
  return {
    terminateStatus: terminate.status,
    terminateStderr: terminate.stderr,
    restoreStatus: restore.status,
    restoreStderr: restore.stderr,
  };
}

describeDatabase('restore integration (PostgreSQL 17)', () => {
  beforeAll(async () => {
    compatibility = await checkRunner();
  });

  it(
    'restores a plain dump over the live schema, including the drizzle ledger',
    async (context) => {
      if (compatibility.skipReason) {
        context.skip(true, compatibility.skipReason);
        return;
      }

      await withTemporaryDatabase(async (database) => {
        const dir = mkdtempSync(join(tmpdir(), 'cadence-restore-int-'));
        const dumpPath = join(dir, 'dump.sql');
        try {
          await runMigrations({ databaseUrl: database.url });
          const seedClient = await openClient(database.url, 'seed');
          try {
            await seedRestorableData(seedClient);
          } finally {
            await seedClient.end();
          }

          dumpDatabase(database.url, dumpPath);

          const markerClient = await openClient(database.url, 'marker');
          try {
            await markerClient.query(
              'INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)',
              [randomUUID(), MARKER_EMAIL, 'marker-hash'],
            );
          } finally {
            await markerClient.end();
          }

          const applied = applyRestore(database.url, dumpPath);
          expect(applied.terminateStatus, applied.terminateStderr).toBe(0);
          expect(applied.restoreStatus, applied.restoreStderr).toBe(0);

          const verify = await openClient(database.url, 'verify');
          try {
            const marker = await verify.query<{ count: number }>(
              'SELECT count(*)::int AS count FROM users WHERE email = $1',
              [MARKER_EMAIL],
            );
            expect(marker.rows[0]!.count).toBe(0);

            const user = await verify.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [USER_ID]);
            expect(user.rows).toEqual([{ email: SEEDED_EMAIL }]);

            const plan = await verify.query<{ name: string }>('SELECT name FROM plans WHERE id = $1', [PLAN_ID]);
            expect(plan.rows).toEqual([{ name: PLAN_NAME }]);

            const workout = await verify.query<{ count: number }>(
              'SELECT count(*)::int AS count FROM workout_logs WHERE id = $1',
              [WORKOUT_ID],
            );
            expect(workout.rows[0]!.count).toBe(1);

            const ledger = await verify.query<{ count: number }>(
              'SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations',
            );
            expect(ledger.rows[0]!.count).toBe(MIGRATIONS.length);

            const users = await verify.query<{ count: number }>('SELECT count(*)::int AS count FROM users');
            expect(users.rows[0]!.count).toBeGreaterThan(0);

            const owner = await verify.query<{ owns: boolean }>(
              `SELECT current_user = pg_get_userbyid(nspowner) AS owns
               FROM pg_namespace WHERE nspname = 'public'`,
            );
            expect(owner.rows[0]!.owns).toBe(true);
          } finally {
            await verify.end();
          }
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      });
    },
    60_000,
  );

  it(
    'rolls back completely when the dump is truncated mid-file',
    async (context) => {
      if (compatibility.skipReason) {
        context.skip(true, compatibility.skipReason);
        return;
      }

      await withTemporaryDatabase(async (database) => {
        const dir = mkdtempSync(join(tmpdir(), 'cadence-restore-int-'));
        const dumpPath = join(dir, 'truncated.sql');
        try {
          await runMigrations({ databaseUrl: database.url });
          const seedClient = await openClient(database.url, 'seed');
          try {
            await seedRestorableData(seedClient);
          } finally {
            await seedClient.end();
          }

          dumpDatabase(database.url, dumpPath);

          const beforeClient = await openClient(database.url, 'before');
          const before = await readCounts(beforeClient).finally(() => beforeClient.end());

          const markerClient = await openClient(database.url, 'marker');
          try {
            await markerClient.query(
              'INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)',
              [randomUUID(), MARKER_EMAIL, 'marker-hash'],
            );
          } finally {
            await markerClient.end();
          }

          // Cut inside the first table definition so psql fails on incomplete SQL.
          const dump = readFileSync(dumpPath, 'utf8');
          const cutAt = dump.indexOf('CREATE TABLE ');
          const truncated = cutAt >= 0 ? dump.slice(0, cutAt + 40) : dump.slice(0, Math.floor(dump.length / 2));
          writeFileSync(dumpPath, truncated);

          const applied = applyRestore(database.url, dumpPath);
          expect(applied.terminateStatus, applied.terminateStderr).toBe(0);
          expect(applied.restoreStatus, applied.restoreStderr).not.toBe(0);

          const verify = await openClient(database.url, 'verify');
          try {
            const marker = await verify.query<{ count: number }>(
              'SELECT count(*)::int AS count FROM users WHERE email = $1',
              [MARKER_EMAIL],
            );
            expect(marker.rows[0]!.count).toBe(1);

            const after = await readCounts(verify);
            expect(after).toEqual({
              users: before.users + 1,
              plans: before.plans,
              workouts: before.workouts,
              ledger: before.ledger,
            });
          } finally {
            await verify.end();
          }
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      });
    },
    60_000,
  );

  it(
    'boots the app against the restored database and serves a seeded plan',
    async (context) => {
      if (compatibility.skipReason) {
        context.skip(true, compatibility.skipReason);
        return;
      }

      await withTemporaryDatabase(async (database) => {
        const dir = mkdtempSync(join(tmpdir(), 'cadence-restore-int-'));
        const dumpPath = join(dir, 'dump.sql');
        const originalDatabaseUrl = process.env.DATABASE_URL;
        try {
          await runMigrations({ databaseUrl: database.url });
          const seedClient = await openClient(database.url, 'seed');
          try {
            await seedRestorableData(seedClient);
          } finally {
            await seedClient.end();
          }

          dumpDatabase(database.url, dumpPath);

          const clobberClient = await openClient(database.url, 'clobber');
          try {
            await clobberClient.query(
              'INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)',
              [randomUUID(), MARKER_EMAIL, 'marker-hash'],
            );
          } finally {
            await clobberClient.end();
          }

          const applied = applyRestore(database.url, dumpPath);
          expect(applied.terminateStatus, applied.terminateStderr).toBe(0);
          expect(applied.restoreStatus, applied.restoreStderr).toBe(0);

          // env.ts parses once at import time, so the app must be imported only now,
          // after DATABASE_URL points at the restored database.
          process.env.DATABASE_URL = database.url;
          const [{ app }, { pool }, { signAccessToken }] = await Promise.all([
            import('../app'),
            import('../db'),
            import('../lib/jwt'),
          ]);

          const server = createServer(app);
          await new Promise<void>((resolve) => server.listen(0, () => resolve()));
          try {
            const port = (server.address() as AddressInfo).port;
            const token = await signAccessToken({ sub: USER_ID, email: SEEDED_EMAIL, isAdmin: false });
            const response = await fetch(`http://localhost:${port}/api/plans`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            const body = await response.json();

            expect(response.status).toBe(200);
            expect(body.error).toBeNull();
            expect(body.data.map((plan: { name: string }) => plan.name)).toContain(PLAN_NAME);
          } finally {
            await new Promise<void>((resolve) => server.close(() => resolve()));
            await pool.end();
          }
        } finally {
          if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
          else process.env.DATABASE_URL = originalDatabaseUrl;
          rmSync(dir, { recursive: true, force: true });
        }
      });
    },
    60_000,
  );
});

async function readCounts(client: Client) {
  const counts = await client.query<{ users: number; plans: number; workouts: number; ledger: number }>(`
    SELECT
      (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM plans) AS plans,
      (SELECT count(*)::int FROM workout_logs) AS workouts,
      (SELECT count(*)::int FROM drizzle.__drizzle_migrations) AS ledger
  `);
  return counts.rows[0]!;
}
