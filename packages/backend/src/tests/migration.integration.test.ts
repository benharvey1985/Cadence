import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { describe, expect, it } from 'vitest';
import { adoptDatabase } from '../db/adopt';
import { runMigrations } from '../db/migrate';
import {
  defaultMigrationsFolder,
  FROZEN_0000_HASH,
  FROZEN_0000_WHEN,
  ledgerRowsMatch,
  loadAdoptionMigrations,
  type MigrationLedgerRow,
} from '../db/migration-files';
import { inspectPublicSchema, loadCanonicalSchema, schemaDifferences } from '../db/schema-manifest';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;
const MIGRATIONS_FOLDER = defaultMigrationsFolder();
const MIGRATIONS = loadAdoptionMigrations(MIGRATIONS_FOLDER);
const CANONICAL_SCHEMA = loadCanonicalSchema(MIGRATIONS_FOLDER);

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
    { hash: MIGRATIONS[1]!.hash, createdAt: String(MIGRATIONS[1]!.when) },
  ]);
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
  await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });
  await database.client.query('DROP SCHEMA drizzle CASCADE');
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

describeDatabase('migration integration (PostgreSQL 17)', () => {
  it(
    'fresh: migrates an empty database through 0000 and 0001',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });

        const actual = await inspectPublicSchema(database.client);
        expect(schemaDifferences(actual, CANONICAL_SCHEMA)).toEqual([]);
        expect(Object.keys(actual.tables)).toHaveLength(13);
        await expectCanonicalLedger(database.client);
      });
    },
    30_000,
  );

  it(
    'managed legacy: applies 0001 to a genuine 0000 journal without losing seeded data',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await installGenuine0000(database.client);
        await seedLegacyData(database.client);
        const before = await readLedger(database.client);
        expect(before).toHaveLength(1);
        expect(before![0]!.hash).toBe(FROZEN_0000_HASH);
        expect(before![0]!.createdAt).toBe(String(FROZEN_0000_WHEN));

        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });

        const actual = await inspectPublicSchema(database.client);
        expect(schemaDifferences(actual, CANONICAL_SCHEMA)).toEqual([]);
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
      });
    },
    30_000,
  );

  it(
    'unmanaged adoption: stamps the exact frozen 13-table schema',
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
        const actual = await inspectPublicSchema(database.client);
        expect(schemaDifferences(actual, CANONICAL_SCHEMA)).toEqual([]);
        await expectCanonicalLedger(database.client);
        const users = await database.client.query<{ count: string }>('SELECT count(*)::text AS count FROM users');
        expect(users.rows).toEqual([{ count: '1' }]);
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
        expect(schemaDifferences(driftedShape, CANONICAL_SCHEMA).length).toBeGreaterThan(0);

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
        expect(schemaDifferences(driftedShape, CANONICAL_SCHEMA)).toContain(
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
        expect(schemaDifferences(driftedShape, CANONICAL_SCHEMA)).toEqual(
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
    'second-run no-op: migrate and adopt leave the frozen schema and journal unchanged',
    async () => {
      await withTemporaryDatabase(async (database) => {
        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });
        const initialShape = await inspectPublicSchema(database.client);
        const initialLedger = await readLedger(database.client);
        expect(schemaDifferences(initialShape, CANONICAL_SCHEMA)).toEqual([]);

        await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });
        expect(await inspectPublicSchema(database.client)).toEqual(initialShape);
        expect(await readLedger(database.client)).toEqual(initialLedger);

        const firstAdopt = await adoptDatabase({
          databaseUrl: database.url,
          migrationsFolder: MIGRATIONS_FOLDER,
          confirmBackup: true,
        });
        expect(firstAdopt.status).toBe('already-adopted');
        expect(await inspectPublicSchema(database.client)).toEqual(initialShape);
        expect(await readLedger(database.client)).toEqual(initialLedger);

        const secondAdopt = await adoptDatabase({
          databaseUrl: database.url,
          migrationsFolder: MIGRATIONS_FOLDER,
          confirmBackup: true,
        });
        expect(secondAdopt.status).toBe('already-adopted');
        expect(await inspectPublicSchema(database.client)).toEqual(initialShape);
        expect(await readLedger(database.client)).toEqual(initialLedger);
      });
    },
    30_000,
  );
});
