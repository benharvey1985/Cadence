import 'dotenv/config';
import { Client } from 'pg';
import {
  defaultMigrationsFolder,
  expectedLedgerRows,
  ledgerRowsMatch,
  loadAdoptionMigrations,
  MIGRATION_SCHEMA,
  MIGRATION_TABLE,
} from './migration-files';
import {
  assertSupportedLedgerLocation,
  createDrizzleLedger,
  lockCanonicalTables,
  readDrizzleLedger,
  withMigrationAdvisoryLock,
} from './migration-state';
import { assertSchemaMatches, inspectPublicSchema, loadCanonicalSchema } from './schema-manifest';

export interface AdoptOptions {
  databaseUrl?: string;
  migrationsFolder?: string;
  confirmBackup?: boolean;
}

export interface AdoptResult {
  status: 'adopted' | 'already-adopted';
  migrationsFolder: string;
}

function databaseUrl(explicit?: string): string {
  const value = explicit ?? process.env.DATABASE_URL;
  if (!value) throw new Error('DATABASE_URL is required');
  return value;
}

async function rollback(client: Client, originalError: unknown): Promise<never> {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Preserve the error that caused the adoption transaction to fail.
  }
  throw originalError;
}

/** Stamp an exact unmanaged post-0001 database without replaying any DDL. */
export async function adoptDatabase(options: AdoptOptions = {}): Promise<AdoptResult> {
  if (!options.confirmBackup) {
    throw new Error('Adoption requires --confirm-backup after taking a verified backup');
  }

  const migrationsFolder = options.migrationsFolder ?? defaultMigrationsFolder();
  const migrations = loadAdoptionMigrations(migrationsFolder);
  const manifest = loadCanonicalSchema(migrationsFolder);
  const expectedLedger = expectedLedgerRows(migrations);

  const client = new Client({ connectionString: databaseUrl(options.databaseUrl), application_name: 'cadence-adopt' });
  try {
    await client.connect();
    return await withMigrationAdvisoryLock(client, async () => {
      await client.query('BEGIN');
      try {
        await assertSupportedLedgerLocation(client);
        const existingLedger = await readDrizzleLedger(client);
        if (existingLedger !== null) {
          if (existingLedger.length === 0) {
            throw new Error(`Unsupported empty Drizzle ledger ${MIGRATION_SCHEMA}.${MIGRATION_TABLE}; unmanaged adoption requires no Drizzle ledger`);
          }
          if (!ledgerRowsMatch(existingLedger, migrations)) {
            throw new Error(
              `Conflicting Drizzle ledger rows in ${MIGRATION_SCHEMA}.${MIGRATION_TABLE}; expected ${JSON.stringify(expectedLedger)}`,
            );
          }
        }

        const before = await inspectPublicSchema(client);
        assertSchemaMatches(before, manifest, 'Pre-adoption schema');

        await lockCanonicalTables(client, manifest);
        const after = await inspectPublicSchema(client);
        assertSchemaMatches(after, manifest, 'Post-lock schema');

        const lockedLedger = await readDrizzleLedger(client);
        if (existingLedger === null && lockedLedger !== null) {
          throw new Error(`Drizzle ledger appeared during adoption: ${MIGRATION_SCHEMA}.${MIGRATION_TABLE}`);
        }
        if (lockedLedger !== null && !ledgerRowsMatch(lockedLedger, migrations)) {
          throw new Error(`Drizzle ledger changed during adoption: ${MIGRATION_SCHEMA}.${MIGRATION_TABLE}`);
        }

        if (lockedLedger === null) {
          await createDrizzleLedger(client);
          for (const row of expectedLedger) {
            await client.query(
              `INSERT INTO "${MIGRATION_SCHEMA}"."${MIGRATION_TABLE}" (hash, created_at) VALUES ($1, $2)`,
              [row.hash, row.createdAt],
            );
          }
          const stampedLedger = await readDrizzleLedger(client);
          if (stampedLedger === null || !ledgerRowsMatch(stampedLedger, migrations)) {
            throw new Error('Adoption ledger verification failed');
          }
        }

        const postAdoption = await inspectPublicSchema(client);
        assertSchemaMatches(postAdoption, manifest, 'Post-adoption schema');
        await client.query('COMMIT');
        return {
          status: existingLedger === null ? 'adopted' : 'already-adopted',
          migrationsFolder,
        } satisfies AdoptResult;
      } catch (error) {
        return rollback(client, error);
      }
    });
  } finally {
    await client.end();
  }
}

function parseArguments(argv: readonly string[]): AdoptOptions {
  const options: AdoptOptions = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === '--confirm-backup') {
      options.confirmBackup = true;
    } else if (argument === '--migrations-folder' || argument === '--database-url') {
      const value = argv[++index];
      if (!value || value.startsWith('--')) throw new Error(`${argument} requires a value`);
      if (argument === '--migrations-folder') options.migrationsFolder = value;
      else options.databaseUrl = value;
    } else if (argument.startsWith('--migrations-folder=')) {
      options.migrationsFolder = argument.slice('--migrations-folder='.length);
    } else if (argument.startsWith('--database-url=')) {
      options.databaseUrl = argument.slice('--database-url='.length);
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }
  return options;
}

export async function adoptCli(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(
      'Usage: node dist/db/adopt.js --confirm-backup [--migrations-folder <path>] [--database-url <url>]',
    );
    return;
  }
  const result = await adoptDatabase(parseArguments(argv));
  console.log(result.status === 'adopted' ? 'Adoption complete.' : 'Already adopted; no changes.');
}

if (require.main === module) {
  adoptCli().catch((error: unknown) => {
    console.error(`Adoption failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
