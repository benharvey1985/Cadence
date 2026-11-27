import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

export const MIGRATION_SCHEMA = 'drizzle';
export const MIGRATION_TABLE = '__drizzle_migrations';
export const FROZEN_0000_HASH = 'a5f3e326672bf4a4a8de8b736a33058790f4d2a9dd82cca3fc990602e55e2387';
export const FROZEN_0000_WHEN = 1784307177350;
export const FROZEN_0001_HASH = '9b83a77b3572c708c5a88f149f04324214026c17b7fdf5369e0b26f9abc710ea';
export const FROZEN_0001_WHEN = 1795733261152;
export const ADOPTION_MIGRATION_TAGS = ['0000_fair_tinkerer', '0001_robust_killraven'] as const;
export const FROZEN_MIGRATION_COUNT = ADOPTION_MIGRATION_TAGS.length;

export interface MigrationFile {
  idx: number;
  when: number;
  tag: string;
  sql: string;
  rawSql: Buffer;
  hash: string;
  statements: string[];
}

interface JournalEntry {
  idx: number;
  version: string;
  when: number;
  tag: string;
  breakpoints: boolean;
}

interface Journal {
  version: string;
  dialect: string;
  entries: JournalEntry[];
}

export function defaultMigrationsFolder(): string {
  // dist/db -> packages/backend/migrations (also correct when run through tsx from src/db).
  return path.resolve(__dirname, '../../migrations');
}

export function loadMigrationFiles(migrationsFolder: string): MigrationFile[] {
  const journalPath = path.join(migrationsFolder, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as Journal;

  if (journal.version !== '7' || journal.dialect !== 'postgresql') {
    throw new Error(`Unsupported migration journal format in ${journalPath}`);
  }
  if (!Array.isArray(journal.entries) || journal.entries.length === 0) {
    throw new Error(`Migration journal has no entries: ${journalPath}`);
  }

  const seenTags = new Set<string>();
  let previousWhen = -1;
  const migrations = journal.entries.map((entry, index) => {
    if (!Number.isSafeInteger(entry.idx) || entry.idx !== index) {
      throw new Error(`Migration journal idx must strictly increase from zero at entry ${index}`);
    }
    if (!Number.isSafeInteger(entry.when) || entry.when <= previousWhen) {
      throw new Error(`Migration journal when must strictly increase at entry ${index}`);
    }
    if (!/^\d{4}_[A-Za-z0-9_-]+$/.test(entry.tag) || seenTags.has(entry.tag)) {
      throw new Error(`Invalid or duplicate migration tag: ${entry.tag}`);
    }
    if (typeof entry.breakpoints !== 'boolean') {
      throw new Error(`Migration journal breakpoints must be boolean for ${entry.tag}`);
    }

    seenTags.add(entry.tag);
    previousWhen = entry.when;
    const rawSql = readFileSync(path.join(migrationsFolder, `${entry.tag}.sql`));
    const sql = rawSql.toString('utf8');
    return {
      idx: entry.idx,
      when: entry.when,
      tag: entry.tag,
      sql,
      rawSql,
      hash: createHash('sha256').update(rawSql).digest('hex'),
      statements: sql.split('--> statement-breakpoint'),
    };
  });

  const frozenPrefix: Array<{ tag: string; when: number; hash: string }> = [
    { tag: ADOPTION_MIGRATION_TAGS[0], when: FROZEN_0000_WHEN, hash: FROZEN_0000_HASH },
    { tag: ADOPTION_MIGRATION_TAGS[1], when: FROZEN_0001_WHEN, hash: FROZEN_0001_HASH },
  ];
  if (
    migrations.length < frozenPrefix.length ||
    frozenPrefix.some((expected, index) => {
      const migration = migrations[index]!;
      return migration.idx !== index || migration.tag !== expected.tag ||
        migration.when !== expected.when || migration.hash !== expected.hash;
    })
  ) {
    throw new Error('Frozen 0000/0001 migration prefix tags, timestamps, or SHA-256 hashes do not match the canonical baseline');
  }

  return migrations;
}

export function loadAdoptionMigrations(migrationsFolder: string): MigrationFile[] {
  const migrations = loadMigrationFiles(migrationsFolder);
  // Adoption deliberately stamps only the frozen prefix. Later additive migrations
  // are applied by db:migrate after the unmanaged post-0001 database is adopted.
  return migrations.slice(0, FROZEN_MIGRATION_COUNT);
}

export interface MigrationLedgerRow {
  id: number;
  hash: string;
  createdAt: string;
}

export function expectedLedgerRows(migrations: readonly MigrationFile[]): Array<{ hash: string; createdAt: number }> {
  return migrations.map((migration) => ({ hash: migration.hash, createdAt: migration.when }));
}

export function ledgerRowsMatch(
  rows: readonly MigrationLedgerRow[],
  migrations: readonly MigrationFile[],
): boolean {
  const expected = expectedLedgerRows(migrations);
  return (
    rows.length === expected.length &&
    rows.every(
      (row, index) =>
        row.hash === expected[index]!.hash && String(row.createdAt) === String(expected[index]!.createdAt),
    )
  );
}
