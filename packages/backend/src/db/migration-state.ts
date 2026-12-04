import type { Client } from 'pg';
import type { MigrationLedgerRow } from './migration-files';
import { MIGRATION_SCHEMA, MIGRATION_TABLE } from './migration-files';
import type { PublicSchemaManifest } from './schema-manifest';

// Fixed two-int advisory-lock key shared by migrate and adopt on every database.
export const MIGRATION_LOCK_NAMESPACE = 1128483653; // "CADE"
export const MIGRATION_LOCK_KEY = 1;

export async function withMigrationAdvisoryLock<T>(
  client: Client,
  operation: () => Promise<T>,
): Promise<T> {
  await client.query('SELECT pg_advisory_lock($1::int, $2::int)', [
    MIGRATION_LOCK_NAMESPACE,
    MIGRATION_LOCK_KEY,
  ]);

  let failed = false;
  try {
    return await operation();
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock($1::int, $2::int)', [
        MIGRATION_LOCK_NAMESPACE,
        MIGRATION_LOCK_KEY,
      ]);
    } catch (unlockError) {
      if (!failed) throw unlockError;
    }
  }
}

export async function assertSupportedLedgerLocation(client: Client): Promise<void> {
  const result = await client.query<{ schema_name: string }>(
    `SELECT n.nspname AS schema_name
     FROM pg_catalog.pg_class c
     JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relname = $1 AND n.nspname <> $2
     ORDER BY n.nspname
     LIMIT 1`,
    [MIGRATION_TABLE, MIGRATION_SCHEMA],
  );
  const unsupported = result.rows[0];
  if (unsupported) {
    throw new Error(
      `Unsupported Drizzle ledger ${unsupported.schema_name}.${MIGRATION_TABLE}; only ${MIGRATION_SCHEMA}.${MIGRATION_TABLE} is supported`,
    );
  }
}

export async function readDrizzleLedger(client: Client): Promise<MigrationLedgerRow[] | null> {
  const relation = await client.query<{ kind: string }>(
    `SELECT c.relkind::text AS kind
     FROM pg_catalog.pg_class c
     JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = $1 AND c.relname = $2`,
    [MIGRATION_SCHEMA, MIGRATION_TABLE],
  );
  const relationRow = relation.rows[0];
  if (!relationRow) return null;
  if (relationRow.kind !== 'r') {
    throw new Error(`Unsupported non-table Drizzle ledger ${MIGRATION_SCHEMA}.${MIGRATION_TABLE}`);
  }
  const result = await client.query<{ id: number; hash: string; created_at: string }>(
    `SELECT id, hash, created_at
     FROM "${MIGRATION_SCHEMA}"."${MIGRATION_TABLE}"
     ORDER BY id`,
  );
  return result.rows.map((row) => ({ id: row.id, hash: row.hash, createdAt: row.created_at }));
}

export function quoteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

export async function lockCanonicalTables(
  client: Client,
  manifest: PublicSchemaManifest,
): Promise<void> {
  const tableNames = Object.keys(manifest.tables).sort();
  if (tableNames.length !== 13 || new Set(tableNames).size !== 13) {
    throw new Error('Frozen post-0001 schema must contain exactly 13 distinct public tables');
  }
  const tables = tableNames.map((name) => `public.${quoteIdentifier(name)}`).join(', ');
  await client.query(`LOCK TABLE ${tables} IN ACCESS EXCLUSIVE MODE`);
}

export async function createDrizzleLedger(client: Client): Promise<void> {
  await client.query(`CREATE SCHEMA "${MIGRATION_SCHEMA}"`);
  await client.query(
    `CREATE TABLE "${MIGRATION_SCHEMA}"."${MIGRATION_TABLE}" (
       id SERIAL PRIMARY KEY,
       hash text NOT NULL,
       created_at bigint
     )`,
  );
}
