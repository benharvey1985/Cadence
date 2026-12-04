import 'dotenv/config';
import { Client } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { defaultMigrationsFolder, loadMigrationFiles, MIGRATION_SCHEMA, MIGRATION_TABLE } from './migration-files';
import { assertSupportedLedgerLocation, withMigrationAdvisoryLock } from './migration-state';

export interface MigrateOptions {
  databaseUrl?: string;
  migrationsFolder?: string;
}

export interface MigrateResult {
  migrationsFolder: string;
}

function databaseUrl(explicit?: string): string {
  const value = explicit ?? process.env.DATABASE_URL;
  if (!value) throw new Error('DATABASE_URL is required');
  return value;
}

/** Apply migrations with Drizzle's production migrator on a dedicated client. */
export async function runMigrations(options: MigrateOptions = {}): Promise<MigrateResult> {
  const migrationsFolder = options.migrationsFolder ?? defaultMigrationsFolder();
  loadMigrationFiles(migrationsFolder); // Fail before connecting if frozen files/journal are invalid.

  const client = new Client({ connectionString: databaseUrl(options.databaseUrl), application_name: 'cadence-migrate' });
  try {
    await client.connect();
    await withMigrationAdvisoryLock(client, async () => {
      await assertSupportedLedgerLocation(client);
      const db = drizzle({ client });
      await migrate(db, {
        migrationsFolder,
        migrationsSchema: MIGRATION_SCHEMA,
        migrationsTable: MIGRATION_TABLE,
      });
    });
    return { migrationsFolder };
  } finally {
    await client.end();
  }
}

function parseArguments(argv: readonly string[]): MigrateOptions {
  const options: MigrateOptions = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === '--help' || argument === '-h') {
      throw new Error('Usage: node dist/db/migrate.js [--migrations-folder <path>] [--database-url <url>]');
    }
    if (argument === '--migrations-folder' || argument === '--database-url') {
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

export async function migrateCli(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('Usage: node dist/db/migrate.js [--migrations-folder <path>] [--database-url <url>]');
    return;
  }
  const result = await runMigrations(parseArguments(argv));
  console.log(`Migrations complete from ${result.migrationsFolder}`);
}

if (require.main === module) {
  migrateCli().catch((error: unknown) => {
    console.error(`Migration failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
