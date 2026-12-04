import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { describe, expect, it } from 'vitest';
import { adoptDatabase } from '../db/adopt';
import { runMigrations } from '../db/migrate';
import { seedTemplates } from '../db/seed';
import * as schema from '../db/schema';
import { BEGINNER_5K_CONFIG } from '../services/beginner-plan';
import {
  defaultMigrationsFolder,
  FROZEN_0000_HASH,
  FROZEN_0000_WHEN,
  FROZEN_0001_HASH,
  FROZEN_0001_WHEN,
  ledgerRowsMatch,
  loadAdoptionMigrations,
  loadMigrationFiles,
  type MigrationLedgerRow,
} from '../db/migration-files';
import {
  inspectPublicSchema,
  loadCanonicalSchema,
  schemaDifferences,
  type PublicSchemaManifest,
} from '../db/schema-manifest';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;
const MIGRATIONS_FOLDER = defaultMigrationsFolder();
const MIGRATIONS = loadMigrationFiles(MIGRATIONS_FOLDER);
const ADOPTION_MIGRATIONS = loadAdoptionMigrations(MIGRATIONS_FOLDER);
const FROZEN_SCHEMA = loadCanonicalSchema(MIGRATIONS_FOLDER);
const POST_0008_SCHEMA = JSON.parse(
  readFileSync(`${MIGRATIONS_FOLDER}/schema.post-0008.json`, 'utf8'),
) as PublicSchemaManifest;

interface TemporaryDatabase {
  name: string;
  url: string;
  client: Client;
}

async function withTemporaryDatabase(
  operation: (database: TemporaryDatabase) => Promise<void>,
): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required when RUN_DB_TESTS=1');

  const databaseName = `cadence_migration_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const adminUrl = new URL(connectionString);
  adminUrl.pathname = '/postgres';
  const databaseUrl = new URL(connectionString);
  databaseUrl.pathname = `/${databaseName}`;
  const admin = new Client({ connectionString: adminUrl.toString(), application_name: 'cadence-migration-test-admin' });
  await admin.connect();

  let created = false;
  let client: Client | undefined;
  try {
    await admin.query(`CREATE DATABASE "${databaseName}" TEMPLATE template0`);
    created = true;
    client = new Client({ connectionString: databaseUrl.toString(), application_name: 'cadence-migration-test' });
    await client.connect();
    const version = await client.query<{ server_version_num: string }>('SHOW server_version_num');
    const major = Math.floor(Number(version.rows[0]!.server_version_num) / 10000);
    if (major !== 17) throw new Error(`Migration integration tests require PostgreSQL 17; received major ${major}`);

    await operation({ name: databaseName, url: databaseUrl.toString(), client });
  } finally {
    await client?.end();
    if (created) await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
    await admin.end();
  }
}

async function readLedger(client: Client): Promise<MigrationLedgerRow[] | null> {
  const relation = await client.query<{ present: boolean }>(`
    SELECT EXISTS (
      SELECT 1 FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'drizzle' AND c.relname = '__drizzle_migrations'
    ) AS present
  `);
  if (!relation.rows[0]!.present) return null;
  const rows = await client.query<{ id: number; hash: string; created_at: string }>(
    'SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id',
  );
  return rows.rows.map((row) => ({ id: row.id, hash: row.hash, createdAt: row.created_at }));
}

async function expectCanonicalLedger(client: Client): Promise<void> {
  const rows = await readLedger(client);
  expect(rows).not.toBeNull();
  expect(ledgerRowsMatch(rows!, MIGRATIONS)).toBe(true);
  expect(rows!.map(({ hash, createdAt }) => ({ hash, createdAt }))).toEqual([
    { hash: FROZEN_0000_HASH, createdAt: String(FROZEN_0000_WHEN) },
    { hash: FROZEN_0001_HASH, createdAt: String(FROZEN_0001_WHEN) },
    { hash: MIGRATIONS[2]!.hash, createdAt: String(MIGRATIONS[2]!.when) },
    { hash: MIGRATIONS[3]!.hash, createdAt: String(MIGRATIONS[3]!.when) },
    { hash: MIGRATIONS[4]!.hash, createdAt: String(MIGRATIONS[4]!.when) },
    { hash: MIGRATIONS[5]!.hash, createdAt: String(MIGRATIONS[5]!.when) },
    { hash: MIGRATIONS[6]!.hash, createdAt: String(MIGRATIONS[6]!.when) },
    { hash: MIGRATIONS[7]!.hash, createdAt: String(MIGRATIONS[7]!.when) },
    { hash: MIGRATIONS[8]!.hash, createdAt: String(MIGRATIONS[8]!.when) },
  ]);
}

async function expectFrozenLedger(client: Client): Promise<void> {
  const rows = await readLedger(client);
  expect(rows).not.toBeNull();
  expect(ledgerRowsMatch(rows!, ADOPTION_MIGRATIONS)).toBe(true);
  expect(rows!.map(({ hash, createdAt }) => ({ hash, createdAt }))).toEqual([
    { hash: FROZEN_0000_HASH, createdAt: String(FROZEN_0000_WHEN) },
    { hash: FROZEN_0001_HASH, createdAt: String(FROZEN_0001_WHEN) },
  ]);
}

async function installMigrationFiles(client: Client, migrations: typeof MIGRATIONS): Promise<void> {
  for (const migration of migrations) {
    for (const statement of migration.statements) {
      if (statement.trim()) await client.query(statement);
    }
  }
}

async function createAndStampLedger(client: Client, migrations: typeof MIGRATIONS): Promise<void> {
  await client.query('CREATE SCHEMA drizzle');
  await client.query(`CREATE TABLE drizzle.__drizzle_migrations (
    id SERIAL PRIMARY KEY,
    hash text NOT NULL,
    created_at bigint
  )`);
  for (const migration of migrations) {
    await client.query(
      'INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)',
      [migration.hash, migration.when],
    );
  }
}

async function installGenuine0000(client: Client): Promise<void> {
  for (const statement of MIGRATIONS[0]!.statements) {
    if (statement.trim()) await client.query(statement);
  }
  await client.query('CREATE SCHEMA drizzle');
  await client.query(`CREATE TABLE drizzle.__drizzle_migrations (
    id SERIAL PRIMARY KEY,
    hash text NOT NULL,
    created_at bigint
  )`);
  await client.query(
    'INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)',
    [FROZEN_0000_HASH, FROZEN_0000_WHEN],
  );
}

async function makeUnmanagedCurrentDatabase(database: TemporaryDatabase): Promise<void> {
  // Adoption accepts only the frozen post-0001 shape, even though 0002 now exists.
  await installMigrationFiles(database.client, ADOPTION_MIGRATIONS);
}

async function makeManagedFrozenDatabase(database: TemporaryDatabase): Promise<void> {
  await installMigrationFiles(database.client, ADOPTION_MIGRATIONS);
  await createAndStampLedger(database.client, ADOPTION_MIGRATIONS);
}

async function seedLegacyData(client: Client): Promise<void> {
  await client.query(
    `INSERT INTO users (id, email, password_hash, name)
     VALUES ($1, $2, $3, $4)`,
    ['00000000-0000-4000-8000-000000000001', 'legacy@example.test', 'legacy-hash', 'Legacy Runner'],
  );
  await client.query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '7 days')`,
    ['00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'legacy-token-hash'],
  );
}

async function seedLegacyPlanData(client: Client): Promise<void> {
  await client.query(
    `INSERT INTO plan_templates (id, name, distance_km, default_duration_weeks, default_days_per_week, config)
     VALUES ($1, 'Legacy 5K', '5.00', 8, 3, '{}'::jsonb)`,
    ['00000000-0000-4000-8000-000000000010'],
  );
  await client.query(
    `INSERT INTO plans (id, user_id, template_id, name, race_date, days_per_week, duration_weeks, created_at)
     VALUES ($1, $2, $3, 'Legacy Plan', '2026-06-01', 3, 8, '2025-01-02 23:30:00')`,
    [
      '00000000-0000-4000-8000-000000000011',
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000010',
    ],
  );
  await client.query(
    `INSERT INTO plan_weeks (id, plan_id, week_number, phase)
     VALUES ($1, $2, 1, 'base')`,
    ['00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000011'],
  );
  await client.query(
    `INSERT INTO plan_workouts (id, plan_week_id, day_index, workout_type, distance_km)
     VALUES ($1, $2, 1, 'easy_run', '5.00')`,
    ['00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000012'],
  );
  await client.query(
    `INSERT INTO workout_logs (id, user_id, plan_workout_id, date, distance_km, duration_minutes)
     VALUES ($1, $2, $3, '2025-01-06', '5.00', 30)`,
    [
      '00000000-0000-4000-8000-000000000014',
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000013',
    ],
  );
}

describeDatabase('migration integration (PostgreSQL 17)', () => {
  it(
    'fresh: migrates an empty database through 0000, 0001, 0002, 0003, 0004, 0005, 0006, 0007, and 0008',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });

        const actual = await inspectPublicSchema(database.client);
        expect(schemaDifferences(actual, POST_0008_SCHEMA)).toEqual([]);
        expect(Object.keys(actual.tables)).toHaveLength(17);
        expect(actual.tables.sync_tombstones).toBeDefined();
        expect(actual.tables.sync_tombstones!.primaryKeys).toEqual([
          {
            name: 'sync_tombstones_table_name_record_id_pk',
            columns: ['table_name', 'record_id'],
          },
        ]);
        expect(
          actual.tables.sync_tombstones!.foreignKeys.find(
            (foreignKey) => foreignKey.columns.join(',') === 'user_id',
          ),
        ).toMatchObject({ referencedTable: 'users', onDelete: 'cascade' });
        const workoutLogTimestamps = actual.tables.workout_logs!.columns.filter(
          (column) => column.name === 'created_at' || column.name === 'updated_at',
        );
        expect(workoutLogTimestamps.map((column) => column.type)).toEqual([
          'timestamp with time zone',
          'timestamp with time zone',
        ]);
        expect(
          Object.values(actual.tables).flatMap((table) => table.indexes.map((index) => index.name)),
        ).toEqual(expect.arrayContaining([
          'plans_user_updated_at_idx',
          'workout_logs_user_updated_at_idx',
          'plan_weeks_plan_updated_at_idx',
          'plan_workouts_week_updated_at_idx',
        ]));
        expect(actual.tables.milestone_celebrations).toBeDefined();
        expect(
          actual.tables.milestone_celebrations!.uniques.some(
            (constraint) => constraint.name === 'milestone_celebrations_user_kind_key_unique',
          ),
        ).toBe(true);
        expect(actual.tables.plans!.columns.map((column) => column.name)).toEqual(
          expect.arrayContaining([
            'target_race_time_seconds',
            'shared_from_plan_id',
            'shared_from_user_id',
          ]),
        );
        // 0008: the partial unique index is what makes concurrent shares idempotent.
        expect(actual.tables.plans!.indexes).toEqual(expect.arrayContaining([
          expect.objectContaining({
            name: 'plans_user_shared_from_unique',
            isUnique: true,
            keys: ['user_id', 'shared_from_plan_id'],
            predicate: expect.stringContaining('shared_from_plan_id IS NOT NULL'),
          }),
        ]));
        const activityEntries = actual.tables.activity_entries!;
        expect(activityEntries.columns.map((column) => column.name)).toEqual(
          expect.arrayContaining(['club_id']),
        );
        expect(activityEntries.indexes).toEqual(expect.arrayContaining([
          expect.objectContaining({ name: 'activity_entries_club_id_idx', keys: ['club_id'] }),
        ]));
        expect(
          activityEntries.foreignKeys.find((foreignKey) => foreignKey.columns.join(',') === 'club_id'),
        ).toMatchObject({ referencedTable: 'clubs', referencedColumns: ['id'], onDelete: 'set null' });
        expect(
          activityEntries.checks.find((check) => check.name === 'activity_entries_club_only_requires_club')?.expression,
        ).toContain("'club-only'");
        await expectCanonicalLedger(database.client);

        const testDb = drizzle({ client: database.client, schema });
        await seedTemplates(testDb);
        await seedTemplates(testDb);
        const templates = await database.client.query<{ slug: string; version: number; generator_version: string }>(
          'SELECT slug, version, generator_version FROM plan_templates ORDER BY slug',
        );
        expect(templates.rows).toHaveLength(10);
        expect(templates.rows).toEqual(expect.arrayContaining([
          { slug: '5k-beginner-distance', version: 1, generator_version: 'legacy' },
          { slug: '10k-beginner-distance', version: 1, generator_version: 'legacy' },
          { slug: 'half-marathon-distance', version: 1, generator_version: 'legacy' },
          { slug: 'marathon-distance', version: 1, generator_version: 'legacy' },
          { slug: 'custom-distance', version: 1, generator_version: 'legacy' },
          { slug: 'beginner-5k-time', version: 1, generator_version: 'beginner-5k-v1' },
        ]));
        const beginner = await database.client.query<{ config: unknown }>(
          "SELECT config FROM plan_templates WHERE slug = 'beginner-5k-time'",
        );
        expect(beginner.rows[0]!.config).toEqual(BEGINNER_5K_CONFIG);
      });
    },
    30_000,
  );

  it(
    'managed legacy: applies 0001, 0002, 0003, and 0004 to a genuine 0000 journal without losing seeded data',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await installGenuine0000(database.client);
        await seedLegacyData(database.client);
        for (const statement of ADOPTION_MIGRATIONS[1]!.statements) {
          if (statement.trim()) await database.client.query(statement);
        }
        await database.client.query(
          'INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)',
          [FROZEN_0001_HASH, FROZEN_0001_WHEN],
        );
        await seedLegacyPlanData(database.client);
        const before = await readLedger(database.client);
        expect(before).toHaveLength(2);
        expect(before![0]!.hash).toBe(FROZEN_0000_HASH);
        expect(before![0]!.createdAt).toBe(String(FROZEN_0000_WHEN));
        expect(before![1]!.hash).toBe(FROZEN_0001_HASH);
        expect(before![1]!.createdAt).toBe(String(FROZEN_0001_WHEN));

        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });

        const actual = await inspectPublicSchema(database.client);
        expect(schemaDifferences(actual, POST_0008_SCHEMA)).toEqual([]);
        await expectCanonicalLedger(database.client);
        const user = await database.client.query<{
          email: string;
          name: string;
          is_admin: boolean;
          is_active: boolean;
        }>('SELECT email, name, is_admin, is_active FROM users WHERE id = $1', [
          '00000000-0000-4000-8000-000000000001',
        ]);
        expect(user.rows).toEqual([
          { email: 'legacy@example.test', name: 'Legacy Runner', is_admin: false, is_active: true },
        ]);
        const tokens = await database.client.query<{ token_hash: string }>(
          'SELECT token_hash FROM refresh_tokens WHERE user_id = $1',
          ['00000000-0000-4000-8000-000000000001'],
        );
        expect(tokens.rows).toEqual([{ token_hash: 'legacy-token-hash' }]);
        const template = await database.client.query<{ slug: string; version: number; generator_version: string }>(
          'SELECT slug, version, generator_version FROM plan_templates WHERE id = $1',
          ['00000000-0000-4000-8000-000000000010'],
        );
        expect(template.rows).toEqual([{ slug: 'legacy-5k-distance', version: 1, generator_version: 'legacy' }]);
        const plan = await database.client.query<{
          start_date: string;
          schedule_version: number;
          generator_version: string;
          rules_snapshot: unknown;
          current_stage: number | null;
          time_zone: string;
        }>('SELECT start_date::text AS start_date, schedule_version, generator_version, rules_snapshot, current_stage, time_zone FROM plans WHERE id = $1', [
          '00000000-0000-4000-8000-000000000011',
        ]);
        expect(plan.rows).toEqual([{
          start_date: '2025-01-02',
          schedule_version: 1,
          generator_version: 'legacy',
          rules_snapshot: null,
          current_stage: null,
          time_zone: 'UTC',
        }]);
        const log = await database.client.query<{
          outcome_version: number;
          outcome: string | null;
          soreness: number | null;
          pain_flag: boolean | null;
          illness_flag: boolean | null;
        }>('SELECT outcome_version, outcome, soreness, pain_flag, illness_flag FROM workout_logs WHERE id = $1', [
          '00000000-0000-4000-8000-000000000014',
        ]);
        expect(log.rows).toEqual([{
          outcome_version: 0,
          outcome: null,
          soreness: null,
          pain_flag: null,
          illness_flag: null,
        }]);
      });
    },
    30_000,
  );

  it(
    'unmanaged adoption: stamps only frozen 0000/0001, then db:migrate applies 0002, 0003, and 0004',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await makeUnmanagedCurrentDatabase(database);
        await seedLegacyData(database.client);
        expect(await readLedger(database.client)).toBeNull();

        await expect(
          adoptDatabase({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER }),
        ).rejects.toThrow('--confirm-backup');
        expect(await readLedger(database.client)).toBeNull();

        const result = await adoptDatabase({
          databaseUrl: database.url,
          migrationsFolder: MIGRATIONS_FOLDER,
          confirmBackup: true,
        });
        expect(result.status).toBe('adopted');
        const frozen = await inspectPublicSchema(database.client);
        expect(schemaDifferences(frozen, FROZEN_SCHEMA)).toEqual([]);
        await expectFrozenLedger(database.client);

        const secondAdopt = await adoptDatabase({
          databaseUrl: database.url,
          migrationsFolder: MIGRATIONS_FOLDER,
          confirmBackup: true,
        });
        expect(secondAdopt.status).toBe('already-adopted');
        expect(await inspectPublicSchema(database.client)).toEqual(frozen);
        await expectFrozenLedger(database.client);

        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });
        const migrated = await inspectPublicSchema(database.client);
        expect(schemaDifferences(migrated, POST_0008_SCHEMA)).toEqual([]);
        await expectCanonicalLedger(database.client);
        const users = await database.client.query<{ count: string }>('SELECT count(*)::text AS count FROM users');
        expect(users.rows).toEqual([{ count: '1' }]);
      });
    },
    30_000,
  );

  it(
    'preflight: duplicate planned-workout logs abort 0002 with remediation and roll back',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await makeManagedFrozenDatabase(database);
        await seedLegacyData(database.client);
        await seedLegacyPlanData(database.client);
        await database.client.query(
          `INSERT INTO workout_logs (id, user_id, plan_workout_id, date, distance_km, duration_minutes)
           VALUES ($1, $2, $3, '2025-01-07', '4.00', 25)`,
          [
            '00000000-0000-4000-8000-000000000015',
            '00000000-0000-4000-8000-000000000001',
            '00000000-0000-4000-8000-000000000013',
          ],
        );
        const beforeShape = await inspectPublicSchema(database.client);
        const beforeLedger = await readLedger(database.client);

        await expect(
          runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER }),
        ).rejects.toThrow('duplicate non-null workout_logs.plan_workout_id');
        await expect(
          runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER }),
        ).rejects.toThrow('Remediation: review and merge/delete duplicate legacy logs');
        expect(await inspectPublicSchema(database.client)).toEqual(beforeShape);
        expect(await readLedger(database.client)).toEqual(beforeLedger);
      });
    },
    30_000,
  );

  it(
    'preflight: normalized template slug collisions abort 0002 with remediation and roll back',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await makeManagedFrozenDatabase(database);
        await seedLegacyData(database.client);
        await database.client.query(
          `INSERT INTO plan_templates (id, name, distance_km, default_duration_weeks, default_days_per_week, config)
           VALUES ($1, 'Same Name', '5.00', 8, 3, '{}'::jsonb)`,
          ['00000000-0000-4000-8000-000000000020'],
        );
        await database.client.query(
          `INSERT INTO plan_templates (id, name, distance_km, default_duration_weeks, default_days_per_week, config)
           VALUES ($1, ' same-name! ', '10.00', 10, 4, '{}'::jsonb)`,
          ['00000000-0000-4000-8000-000000000021'],
        );
        const beforeShape = await inspectPublicSchema(database.client);
        const beforeLedger = await readLedger(database.client);

        await expect(
          runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER }),
        ).rejects.toThrow('normalized plan_templates slug collision');
        await expect(
          runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER }),
        ).rejects.toThrow('Remediation: rename colliding templates');
        expect(await inspectPublicSchema(database.client)).toEqual(beforeShape);
        expect(await readLedger(database.client)).toEqual(beforeLedger);
      });
    },
    30_000,
  );

  it(
    '0002 constraints: validates checks and enforces prescriptions, outcome matrix, and active locks',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });
        const userId = randomUUID();
        await database.client.query(
          'INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)',
          [userId, 'constraints@example.test', 'hash'],
        );
        const template = await database.client.query<{ id: string }>(
          "SELECT id FROM plan_templates WHERE slug = 'beginner-5k-time'",
        );
        const plan = await database.client.query<{ id: string }>(
          `INSERT INTO plans (user_id, template_id, name, race_date, start_date, days_per_week, duration_weeks)
           VALUES ($1, $2, 'Constraint Plan', '2027-01-01', '2026-11-01', 3, 4) RETURNING id`,
          [userId, template.rows[0]!.id],
        );
        const planId = plan.rows[0]!.id;
        const week = await database.client.query<{ id: string }>(
          "INSERT INTO plan_weeks (plan_id, week_number, phase) VALUES ($1, 1, 'base') RETURNING id",
          [planId],
        );
        const workout = await database.client.query<{ id: string }>(
          `INSERT INTO plan_workouts (plan_week_id, day_index, workout_type, planned_duration_minutes, prescription)
           VALUES ($1, 1, 'run_walk', 28, $2::jsonb) RETURNING id`,
          [week.rows[0]!.id, JSON.stringify({
            schemaVersion: 1,
            stageIndex: 0,
            segments: [{ type: 'walk', durationSeconds: 300 }],
          })],
        );
        const planWorkoutId = workout.rows[0]!.id;
        const distanceWorkout = await database.client.query<{ id: string }>(
          "INSERT INTO plan_workouts (plan_week_id, day_index, workout_type) VALUES ($1, 3, 'run_walk') RETURNING id",
          [week.rows[0]!.id],
        );
        const distanceWorkoutId = distanceWorkout.rows[0]!.id;
        const outcomeWorkout = await database.client.query<{ id: string }>(
          "INSERT INTO plan_workouts (plan_week_id, day_index, workout_type) VALUES ($1, 5, 'run_walk') RETURNING id",
          [week.rows[0]!.id],
        );
        const outcomeWorkoutId = outcomeWorkout.rows[0]!.id;

        await expect(database.client.query(
          "UPDATE plan_workouts SET planned_duration_minutes = 0 WHERE id = $1",
          [planWorkoutId],
        )).rejects.toThrow('plan_workouts_planned_duration_positive_check');
        await expect(database.client.query(
          "UPDATE plan_workouts SET prescription = '{\"schemaVersion\":1,\"stageIndex\":9,\"segments\":[]}'::jsonb WHERE id = $1",
          [planWorkoutId],
        )).rejects.toThrow('plan_workouts_prescription_shape_check');

        await database.client.query(
          `INSERT INTO workout_logs (user_id, plan_workout_id, date, duration_minutes, outcome_version, outcome, perceived_effort, soreness, pain_flag, illness_flag, extra_walk_breaks, actual_workout_type)
           VALUES ($1, $2, '2026-11-02', 28, 1, 'completed', 3, 1, false, false, 0, 'run_walk')`,
          [userId, planWorkoutId],
        );
        await expect(database.client.query(
          `INSERT INTO workout_logs (user_id, plan_workout_id, date, distance_km, duration_minutes, outcome_version, outcome, perceived_effort, soreness, pain_flag, illness_flag, extra_walk_breaks, actual_workout_type)
           VALUES ($1, $2, '2026-11-02', -0.01, 28, 1, 'completed', 3, 1, false, false, 0, 'run_walk')`,
          [userId, distanceWorkoutId],
        )).rejects.toThrow('workout_logs_v1_completed_or_partial_check');
        await database.client.query(
          `INSERT INTO workout_logs (user_id, plan_workout_id, date, distance_km, duration_minutes, outcome_version, outcome, perceived_effort, soreness, pain_flag, illness_flag, extra_walk_breaks, actual_workout_type)
           VALUES ($1, $2, '2026-11-02', 0, 28, 1, 'completed', 3, 1, false, false, 0, 'run_walk')`,
          [userId, distanceWorkoutId],
        );
        await expect(database.client.query(
          `INSERT INTO workout_logs (user_id, plan_workout_id, date, distance_km, duration_minutes)
           VALUES ($1, $2, '2026-11-02', '5.00', 28)`,
          [userId, planWorkoutId],
        )).rejects.toThrow('workout_logs_one_log_per_plan_workout');
        await expect(database.client.query(
          `INSERT INTO workout_logs (user_id, date, duration_minutes, outcome_version, outcome)
           VALUES ($1, '2026-11-03', 20, 0, 'completed')`,
          [userId],
        )).rejects.toThrow('workout_logs_v0_check_in_fields_null_check');
        await expect(database.client.query(
          `INSERT INTO workout_logs (user_id, plan_workout_id, date, duration_minutes, outcome_version, outcome, perceived_effort, soreness, pain_flag, illness_flag, extra_walk_breaks, actual_workout_type)
           VALUES ($1, $2, '2026-11-03', 20, 1, 'partial', 3, NULL, false, false, 0, 'run_walk')`,
          [userId, outcomeWorkoutId],
        )).rejects.toThrow('workout_logs_v1_completed_or_partial_check');
        await expect(database.client.query(
          `INSERT INTO workout_logs (user_id, plan_workout_id, date, duration_minutes, outcome_version, outcome, skip_reason, pain_flag, illness_flag)
           VALUES ($1, $2, '2026-11-04', 1, 1, 'skipped', 'schedule', false, false)`,
          [userId, outcomeWorkoutId],
        )).rejects.toThrow('workout_logs_v1_skipped_check');
        await expect(database.client.query(
          `INSERT INTO workout_logs (user_id, plan_workout_id, date, duration_minutes, outcome_version, outcome, perceived_effort, soreness, pain_flag, illness_flag, extra_walk_breaks, actual_workout_type)
           VALUES ($1, $2, '2026-11-03', 20, 1, NULL, 3, 1, false, false, 0, 'run_walk')`,
          [userId, outcomeWorkoutId],
        )).rejects.toThrow('workout_logs_v1_outcome_allowed_check');
        await expect(database.client.query(
          `INSERT INTO workout_logs (user_id, date, duration_minutes, outcome_version, outcome, perceived_effort, soreness, pain_flag, illness_flag, extra_walk_breaks, actual_workout_type)
           VALUES ($1, '2026-11-03', 20, 1, 'completed', 3, 1, false, false, 0, 'run_walk')`,
          [userId],
        )).rejects.toThrow('workout_logs_v1_requires_plan_workout_check');

        await database.client.query(
          "INSERT INTO plan_safety_locks (plan_id, status, reason_code) VALUES ($1, 'active', 'pain')",
          [planId],
        );
        await expect(database.client.query(
          "INSERT INTO plan_safety_locks (plan_id, status, reason_code) VALUES ($1, 'active', 'illness')",
          [planId],
        )).rejects.toThrow('plan_safety_locks_one_active_per_plan');
        await expect(database.client.query(
          "INSERT INTO plan_safety_locks (plan_id, status, reason_code) VALUES ($1, 'cleared', 'pain')",
          [planId],
        )).rejects.toThrow('plan_safety_locks_cleared_fields_check');
        await database.client.query(
          "INSERT INTO plan_safety_locks (plan_id, status, reason_code, cleared_at, cleared_by_user_id) VALUES ($1, 'cleared', 'pain', NOW(), $2)",
          [planId, userId],
        );
        const clearerId = randomUUID();
        await database.client.query(
          'INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)',
          [clearerId, 'deleted-clearer@example.test', 'hash'],
        );
        const clearedLock = await database.client.query<{ id: string }>(
          "INSERT INTO plan_safety_locks (plan_id, status, reason_code, cleared_at, cleared_by_user_id) VALUES ($1, 'cleared', 'fatigue', NOW(), $2) RETURNING id",
          [planId, clearerId],
        );
        await database.client.query('DELETE FROM users WHERE id = $1', [clearerId]);
        const afterClearerDeletion = await database.client.query<{ status: string; cleared_by_user_id: string | null }>(
          'SELECT status, cleared_by_user_id FROM plan_safety_locks WHERE id = $1',
          [clearedLock.rows[0]!.id],
        );
        expect(afterClearerDeletion.rows).toEqual([{ status: 'cleared', cleared_by_user_id: null }]);

        const unvalidated = await database.client.query<{ count: string }>(`
          SELECT count(*)::text AS count
          FROM pg_catalog.pg_constraint
          WHERE connamespace = 'public'::regnamespace
            AND conname IN (
              'plan_safety_locks_plan_id_plans_id_fk',
              'plan_safety_locks_source_log_id_workout_logs_id_fk',
              'plan_safety_locks_cleared_by_user_id_users_id_fk',
              'plan_safety_locks_status_check',
              'plan_safety_locks_cleared_fields_check',
              'plan_workouts_planned_duration_positive_check',
              'plan_workouts_prescription_shape_check',
              'workout_logs_outcome_version_range_check',
              'workout_logs_v0_check_in_fields_null_check',
              'workout_logs_v1_outcome_allowed_check',
              'workout_logs_v1_requires_plan_workout_check',
              'workout_logs_v1_flags_and_ranges_check',
              'workout_logs_v1_completed_or_partial_check',
              'workout_logs_v1_skipped_check'
            )
            AND NOT convalidated
        `);
        expect(unvalidated.rows).toEqual([{ count: '0' }]);
      });
    },
    30_000,
  );

  it(
    '0003 constraints: enforces revision uniqueness, action/version/stage validity, and FK behavior',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });
        const testDb = drizzle({ client: database.client, schema });
        await seedTemplates(testDb);
        const userId = randomUUID();
        const actorUserId = randomUUID();
        await database.client.query(
          'INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3), ($4, $5, $6)',
          [userId, 'revision-owner@example.test', 'hash', actorUserId, 'revision-actor@example.test', 'hash'],
        );
        const template = await database.client.query<{ id: string }>(
          "SELECT id FROM plan_templates WHERE slug = 'beginner-5k-time'",
        );
        const plan = await database.client.query<{ id: string }>(
          `INSERT INTO plans (user_id, template_id, name, race_date, start_date, days_per_week, duration_weeks)
           VALUES ($1, $2, 'Revision Plan', '2027-01-01', '2026-11-01', 3, 12) RETURNING id`,
          [userId, template.rows[0]!.id],
        );
        const planId = plan.rows[0]!.id;
        const revisionValues = [
          planId,
          actorUserId,
          1,
          2,
          'beginner-5k-v1',
          'beginner-5k-v1',
          'progress',
          JSON.stringify(['THREE_GREEN_SESSIONS']),
          '2026-11-06',
          0,
          1,
          JSON.stringify([]),
          JSON.stringify([]),
          'a'.repeat(64),
          'b'.repeat(64),
          JSON.stringify({ futureWorkoutDiff: [] }),
          'request-1',
          'c'.repeat(64),
        ];
        const insertRevision = (values: unknown[]) => database.client.query(
          `INSERT INTO plan_revisions (
             plan_id, actor_user_id, from_schedule_version, to_schedule_version,
             generator_version, rules_version, action, reason_codes, as_of_date,
             current_stage_before, current_stage_after, source_workout_ids, source_log_ids,
             preview_fingerprint, evidence_fingerprint, changes, idempotency_key, request_hash
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12::jsonb, $13::jsonb, $14, $15, $16::jsonb, $17, $18)`,
          values,
        );

        await insertRevision(revisionValues);
        await expect(insertRevision([
          ...revisionValues.slice(0, 16),
          'request-2',
          'd'.repeat(64),
        ])).rejects.toThrow('plan_revisions_plan_id_to_schedule_version_unique');
        await expect(insertRevision([
          ...revisionValues.slice(0, 2),
          2,
          3,
          ...revisionValues.slice(4),
        ])).rejects.toThrow('plan_revisions_plan_id_idempotency_key_unique');
        await expect(insertRevision([
          ...revisionValues.slice(0, 6),
          'hold',
          ...revisionValues.slice(7, 16),
          'request-3',
          'e'.repeat(64),
        ])).rejects.toThrow('plan_revisions_action_check');
        await expect(insertRevision([
          ...revisionValues.slice(0, 3),
          4,
          ...revisionValues.slice(4, 16),
          'request-4',
          'f'.repeat(64),
        ])).rejects.toThrow('plan_revisions_schedule_versions_check');
        await expect(insertRevision([
          ...revisionValues.slice(0, 10),
          0,
          ...revisionValues.slice(11, 16),
          'request-5',
          '1'.repeat(64),
        ])).rejects.toThrow('plan_revisions_stages_check');

        await database.client.query('DELETE FROM users WHERE id = $1', [actorUserId]);
        const afterActorDeletion = await database.client.query<{ actor_user_id: string | null }>(
          'SELECT actor_user_id FROM plan_revisions WHERE plan_id = $1',
          [planId],
        );
        expect(afterActorDeletion.rows).toEqual([{ actor_user_id: null }]);
        await database.client.query('DELETE FROM plans WHERE id = $1', [planId]);
        const afterPlanDeletion = await database.client.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM plan_revisions WHERE plan_id = $1',
          [planId],
        );
        expect(afterPlanDeletion.rows).toEqual([{ count: '0' }]);
        await expectCanonicalLedger(database.client);
      });
    },
    30_000,
  );

  it(
    'drift rejection: rolls back shape, RLS, policy, ledger, and public-ledger drift',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await makeUnmanagedCurrentDatabase(database);
        await database.client.query('ALTER TABLE users ADD COLUMN drift_marker text');
        const driftedShape = await inspectPublicSchema(database.client);
        expect(schemaDifferences(driftedShape, FROZEN_SCHEMA).length).toBeGreaterThan(0);

        await expect(
          adoptDatabase({
            databaseUrl: database.url,
            migrationsFolder: MIGRATIONS_FOLDER,
            confirmBackup: true,
          }),
        ).rejects.toThrow('Pre-adoption schema does not match frozen post-0001 schema');
        expect(await inspectPublicSchema(database.client)).toEqual(driftedShape);
        expect(await readLedger(database.client)).toBeNull();
      });

      await withTemporaryDatabase(async (database) => {
        await makeUnmanagedCurrentDatabase(database);
        await database.client.query('ALTER TABLE users ENABLE ROW LEVEL SECURITY');
        const driftedShape = await inspectPublicSchema(database.client);
        expect(schemaDifferences(driftedShape, FROZEN_SCHEMA)).toContain(
          'schema.tables.users.rls.enabled: expected false, received true',
        );

        await expect(
          adoptDatabase({
            databaseUrl: database.url,
            migrationsFolder: MIGRATIONS_FOLDER,
            confirmBackup: true,
          }),
        ).rejects.toThrow('Pre-adoption schema does not match frozen post-0001 schema');
        expect(await inspectPublicSchema(database.client)).toEqual(driftedShape);
        expect(await readLedger(database.client)).toBeNull();
      });

      await withTemporaryDatabase(async (database) => {
        await makeUnmanagedCurrentDatabase(database);
        await database.client.query(
          'CREATE POLICY adoption_drift ON users FOR ALL TO PUBLIC USING (true) WITH CHECK (true)',
        );
        const driftedShape = await inspectPublicSchema(database.client);
        expect(driftedShape.tables.users!.policies).toEqual([
          {
            name: 'adoption_drift',
            command: 'all',
            permissive: true,
            roles: ['PUBLIC'],
            usingExpression: 'true',
            checkExpression: 'true',
          },
        ]);
        expect(schemaDifferences(driftedShape, FROZEN_SCHEMA)).toEqual(
          expect.arrayContaining([expect.stringContaining('schema.tables.users.policies[0]: unexpected')]),
        );

        await expect(
          adoptDatabase({
            databaseUrl: database.url,
            migrationsFolder: MIGRATIONS_FOLDER,
            confirmBackup: true,
          }),
        ).rejects.toThrow('Pre-adoption schema does not match frozen post-0001 schema');
        expect(await inspectPublicSchema(database.client)).toEqual(driftedShape);
        expect(await readLedger(database.client)).toBeNull();
      });

      await withTemporaryDatabase(async (database) => {
        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });
        await database.client.query("UPDATE drizzle.__drizzle_migrations SET hash = 'conflicting-hash' WHERE id = 1");
        const beforeShape = await inspectPublicSchema(database.client);
        const beforeLedger = await readLedger(database.client);

        await expect(
          adoptDatabase({
            databaseUrl: database.url,
            migrationsFolder: MIGRATIONS_FOLDER,
            confirmBackup: true,
          }),
        ).rejects.toThrow('Conflicting Drizzle ledger rows');
        expect(await inspectPublicSchema(database.client)).toEqual(beforeShape);
        expect(await readLedger(database.client)).toEqual(beforeLedger);
      });

      await withTemporaryDatabase(async (database) => {
        await makeUnmanagedCurrentDatabase(database);
        await database.client.query(`CREATE TABLE public.__drizzle_migrations (
          id SERIAL PRIMARY KEY,
          hash text NOT NULL,
          created_at bigint
        )`);
        await database.client.query(
          'INSERT INTO public.__drizzle_migrations (hash, created_at) VALUES ($1, $2)',
          ['unsupported-public-ledger', FROZEN_0000_WHEN],
        );
        const beforePublicLedger = await database.client.query(
          'SELECT id, hash, created_at FROM public.__drizzle_migrations ORDER BY id',
        );

        await expect(
          adoptDatabase({
            databaseUrl: database.url,
            migrationsFolder: MIGRATIONS_FOLDER,
            confirmBackup: true,
          }),
        ).rejects.toThrow('Unsupported Drizzle ledger public.__drizzle_migrations');
        const afterPublicLedger = await database.client.query(
          'SELECT id, hash, created_at FROM public.__drizzle_migrations ORDER BY id',
        );
        expect(afterPublicLedger.rows).toEqual(beforePublicLedger.rows);
        expect(await readLedger(database.client)).toBeNull();
      });
    },
    60_000,
  );

  it(
    'second-run no-op: migrate leaves the post-0008 schema and journal unchanged after 0005, 0006, 0007, and 0008',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });
        const initialShape = await inspectPublicSchema(database.client);
        const initialLedger = await readLedger(database.client);
        expect(schemaDifferences(initialShape, POST_0008_SCHEMA)).toEqual([]);
        await expectCanonicalLedger(database.client);

        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });
        expect(await inspectPublicSchema(database.client)).toEqual(initialShape);
        expect(await readLedger(database.client)).toEqual(initialLedger);
      });
    },
    30_000,
  );
});
