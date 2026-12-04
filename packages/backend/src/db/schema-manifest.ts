import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Client } from 'pg';

export type SchemaClient = Pick<Client, 'query'>;

export interface ColumnManifest {
  name: string;
  type: string;
  notNull: boolean;
  default: string | null;
  identity: string;
  generated: string;
}

export interface PrimaryKeyManifest {
  name: string;
  columns: string[];
}

export interface UniqueManifest {
  name: string;
  columns: string[];
  nullsNotDistinct: boolean;
  deferrable: boolean;
  initiallyDeferred: boolean;
}

export interface ForeignKeyManifest {
  name: string;
  columns: string[];
  referencedSchema: string;
  referencedTable: string;
  referencedColumns: string[];
  match: string;
  onUpdate: string;
  onDelete: string;
  deferrable: boolean;
  initiallyDeferred: boolean;
  validated: boolean;
}

export interface CheckManifest {
  name: string;
  expression: string;
  validated: boolean;
  noInherit: boolean;
}

export interface IndexManifest {
  name: string;
  method: string;
  isUnique: boolean;
  isPrimary: boolean;
  valid: boolean;
  ready: boolean;
  live: boolean;
  nullsNotDistinct: boolean;
  keys: string[];
  predicate: string | null;
  definition: string;
}

export interface TriggerManifest {
  name: string;
  definition: string;
  enabled: string;
}

export interface RlsPolicyManifest {
  name: string;
  command: string;
  permissive: boolean;
  roles: string[];
  usingExpression: string | null;
  checkExpression: string | null;
}

export interface TableManifest {
  kind: 'table' | 'partitioned' | 'foreign';
  options: string[];
  rls: {
    enabled: boolean;
    forced: boolean;
  };
  policies: RlsPolicyManifest[];
  columns: ColumnManifest[];
  primaryKeys: PrimaryKeyManifest[];
  uniques: UniqueManifest[];
  foreignKeys: ForeignKeyManifest[];
  checks: CheckManifest[];
  indexes: IndexManifest[];
  triggers: TriggerManifest[];
}

export interface ViewManifest {
  kind: 'view' | 'materializedView';
  options: string[];
  definition: string;
  columns: ColumnManifest[];
}

export interface PublicSchemaManifest {
  formatVersion: 1;
  postgresMajor: number;
  tables: Record<string, TableManifest>;
  views: Record<string, ViewManifest>;
}

interface RelationRow {
  name: string;
  kind: string;
  options: string[] | null;
  rls_enabled: boolean;
  rls_forced: boolean;
}

interface ColumnRow {
  table_name: string;
  name: string;
  type: string;
  not_null: boolean;
  default_value: string | null;
  identity: string;
  generated: string;
}

interface KeyConstraintRow {
  table_name: string;
  name: string;
  columns: string[];
  nulls_not_distinct?: boolean;
  deferrable?: boolean;
  initially_deferred?: boolean;
}

interface ForeignKeyRow {
  table_name: string;
  name: string;
  columns: string[];
  referenced_schema: string;
  referenced_table: string;
  referenced_columns: string[];
  match: string;
  on_update: string;
  on_delete: string;
  deferrable: boolean;
  initially_deferred: boolean;
  validated: boolean;
}

interface CheckRow {
  table_name: string;
  name: string;
  expression: string;
  validated: boolean;
  no_inherit: boolean;
}

interface IndexRow {
  table_name: string;
  name: string;
  method: string;
  is_unique: boolean;
  is_primary: boolean;
  valid: boolean;
  ready: boolean;
  live: boolean;
  nulls_not_distinct: boolean;
  keys: string[];
  predicate: string | null;
  definition: string;
}

interface TriggerRow {
  table_name: string;
  name: string;
  definition: string;
  enabled: string;
}

interface PolicyRow {
  table_name: string;
  name: string;
  command: string;
  permissive: boolean;
  roles: string[];
  using_expression: string | null;
  check_expression: string | null;
}

const TABLE_KINDS: Record<string, TableManifest['kind']> = {
  r: 'table',
  p: 'partitioned',
  f: 'foreign',
};

const VIEW_KINDS: Record<string, ViewManifest['kind']> = {
  v: 'view',
  m: 'materializedView',
};

const FK_ACTIONS: Record<string, string> = {
  a: 'no action',
  r: 'restrict',
  c: 'cascade',
  n: 'set null',
  d: 'set default',
};

const FK_MATCHES: Record<string, string> = {
  f: 'full',
  p: 'partial',
  s: 'simple',
};

const POLICY_COMMANDS: Record<string, string> = {
  '*': 'all',
  r: 'select',
  a: 'insert',
  w: 'update',
  d: 'delete',
};

function sortedRecord<T>(entries: Array<[string, T]>): Record<string, T> {
  return Object.fromEntries(entries.sort(([left], [right]) => left.localeCompare(right))) as Record<string, T>;
}

function getTable(
  tables: Record<string, TableManifest>,
  tableName: string,
  kind: TableManifest['kind'],
): TableManifest {
  const existing = tables[tableName];
  if (existing) return existing;
  const created: TableManifest = {
    kind,
    options: [],
    rls: { enabled: false, forced: false },
    policies: [],
    columns: [],
    primaryKeys: [],
    uniques: [],
    foreignKeys: [],
    checks: [],
    indexes: [],
    triggers: [],
  };
  tables[tableName] = created;
  return created;
}

/** Read only the public schema. Drizzle's metadata schema is deliberately excluded. */
export async function inspectPublicSchema(client: SchemaClient): Promise<PublicSchemaManifest> {
  const version = await client.query<{ server_version_num: string }>('SHOW server_version_num');
  const postgresMajor = Math.floor(Number(version.rows[0]!.server_version_num) / 10000);

  const relations = await client.query<RelationRow>(`
    SELECT c.relname AS name,
           c.relkind::text AS kind,
           c.reloptions,
           c.relrowsecurity AS rls_enabled,
           c.relforcerowsecurity AS rls_forced
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'f', 'v', 'm')
    ORDER BY c.relname
  `);

  const columns = await client.query<ColumnRow>(`
    SELECT parent.relname AS table_name,
           a.attname AS name,
           pg_catalog.format_type(a.atttypid, a.atttypmod) AS type,
           a.attnotnull AS not_null,
           pg_catalog.pg_get_expr(ad.adbin, ad.adrelid) AS default_value,
           a.attidentity::text AS identity,
           a.attgenerated::text AS generated
    FROM pg_catalog.pg_attribute a
    JOIN pg_catalog.pg_class parent ON parent.oid = a.attrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = parent.relnamespace
    LEFT JOIN pg_catalog.pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
    WHERE n.nspname = 'public'
      AND parent.relkind IN ('r', 'p', 'f', 'v', 'm')
      AND a.attnum > 0
      AND NOT a.attisdropped
    ORDER BY parent.relname, a.attnum
  `);

  const primaryKeys = await client.query<KeyConstraintRow>(`
    SELECT child.relname AS table_name,
           con.conname AS name,
           ARRAY(
             SELECT a.attname
             FROM unnest(con.conkey) WITH ORDINALITY AS key(attnum, ordinal)
             JOIN pg_catalog.pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = key.attnum
             ORDER BY key.ordinal
           )::text[] AS columns
    FROM pg_catalog.pg_constraint con
    JOIN pg_catalog.pg_class child ON child.oid = con.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = child.relnamespace
    WHERE n.nspname = 'public' AND con.contype = 'p'
    ORDER BY child.relname, con.conname
  `);

  const uniques = await client.query<KeyConstraintRow>(`
    SELECT child.relname AS table_name,
           con.conname AS name,
           ARRAY(
             SELECT a.attname
             FROM unnest(con.conkey) WITH ORDINALITY AS key(attnum, ordinal)
             JOIN pg_catalog.pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = key.attnum
             ORDER BY key.ordinal
           )::text[] AS columns,
           COALESCE(idx.indnullsnotdistinct, false) AS nulls_not_distinct,
           con.condeferrable AS deferrable,
           con.condeferred AS initially_deferred
    FROM pg_catalog.pg_constraint con
    JOIN pg_catalog.pg_class child ON child.oid = con.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = child.relnamespace
    LEFT JOIN pg_catalog.pg_index idx ON idx.indexrelid = con.conindid
    WHERE n.nspname = 'public' AND con.contype = 'u'
    ORDER BY child.relname, con.conname
  `);

  const foreignKeys = await client.query<ForeignKeyRow>(`
    SELECT child.relname AS table_name,
           con.conname AS name,
           ARRAY(
             SELECT a.attname
             FROM unnest(con.conkey) WITH ORDINALITY AS key(attnum, ordinal)
             JOIN pg_catalog.pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = key.attnum
             ORDER BY key.ordinal
           )::text[] AS columns,
           parent_ns.nspname AS referenced_schema,
           parent.relname AS referenced_table,
           ARRAY(
             SELECT a.attname
             FROM unnest(con.confkey) WITH ORDINALITY AS key(attnum, ordinal)
             JOIN pg_catalog.pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = key.attnum
             ORDER BY key.ordinal
           )::text[] AS referenced_columns,
           con.confmatchtype::text AS match,
           con.confupdtype::text AS on_update,
           con.confdeltype::text AS on_delete,
           con.condeferrable AS deferrable,
           con.condeferred AS initially_deferred,
           con.convalidated AS validated
    FROM pg_catalog.pg_constraint con
    JOIN pg_catalog.pg_class child ON child.oid = con.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = child.relnamespace
    JOIN pg_catalog.pg_class parent ON parent.oid = con.confrelid
    JOIN pg_catalog.pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
    WHERE n.nspname = 'public' AND con.contype = 'f'
    ORDER BY child.relname, con.conname
  `);

  const checks = await client.query<CheckRow>(`
    SELECT child.relname AS table_name,
           con.conname AS name,
           pg_catalog.pg_get_expr(con.conbin, con.conrelid) AS expression,
           con.convalidated AS validated,
           con.connoinherit AS no_inherit
    FROM pg_catalog.pg_constraint con
    JOIN pg_catalog.pg_class child ON child.oid = con.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = child.relnamespace
    WHERE n.nspname = 'public' AND con.contype = 'c'
    ORDER BY child.relname, con.conname
  `);

  const indexes = await client.query<IndexRow>(`
    SELECT child.relname AS table_name,
           index_class.relname AS name,
           am.amname AS method,
           idx.indisunique AS is_unique,
           idx.indisprimary AS is_primary,
           idx.indisvalid AS valid,
           idx.indisready AS ready,
           idx.indislive AS live,
           idx.indnullsnotdistinct AS nulls_not_distinct,
           ARRAY(
             SELECT pg_catalog.pg_get_indexdef(idx.indexrelid, key.ordinal, true)
             FROM generate_series(1, idx.indnatts) AS key(ordinal)
             ORDER BY key.ordinal
           ) AS keys,
           pg_catalog.pg_get_expr(idx.indpred, idx.indrelid) AS predicate,
           pg_catalog.pg_get_indexdef(idx.indexrelid) AS definition
    FROM pg_catalog.pg_index idx
    JOIN pg_catalog.pg_class child ON child.oid = idx.indrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = child.relnamespace
    JOIN pg_catalog.pg_class index_class ON index_class.oid = idx.indexrelid
    JOIN pg_catalog.pg_am am ON am.oid = index_class.relam
    WHERE n.nspname = 'public'
    ORDER BY child.relname, index_class.relname
  `);

  const triggers = await client.query<TriggerRow>(`
    SELECT child.relname AS table_name,
           trig.tgname AS name,
           pg_catalog.pg_get_triggerdef(trig.oid) AS definition,
           trig.tgenabled::text AS enabled
    FROM pg_catalog.pg_trigger trig
    JOIN pg_catalog.pg_class child ON child.oid = trig.tgrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = child.relnamespace
    WHERE n.nspname = 'public' AND NOT trig.tgisinternal
    ORDER BY child.relname, trig.tgname
  `);

  const policies = await client.query<PolicyRow>(`
    SELECT child.relname AS table_name,
           policy.polname AS name,
           policy.polcmd::text AS command,
           policy.polpermissive AS permissive,
           ARRAY(
             SELECT CASE WHEN policy_role.role_oid = 0 THEN 'PUBLIC' ELSE role.rolname END
             FROM unnest(policy.polroles) WITH ORDINALITY AS policy_role(role_oid, ordinal)
             LEFT JOIN pg_catalog.pg_roles role ON role.oid = policy_role.role_oid
             ORDER BY CASE WHEN policy_role.role_oid = 0 THEN 'PUBLIC' ELSE role.rolname END
           )::text[] AS roles,
           pg_catalog.pg_get_expr(policy.polqual, policy.polrelid) AS using_expression,
           pg_catalog.pg_get_expr(policy.polwithcheck, policy.polrelid) AS check_expression
    FROM pg_catalog.pg_policy policy
    JOIN pg_catalog.pg_class child ON child.oid = policy.polrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = child.relnamespace
    WHERE n.nspname = 'public'
    ORDER BY child.relname, policy.polname
  `);

  const tables: Record<string, TableManifest> = {};
  const views: Record<string, ViewManifest> = {};

  for (const relation of relations.rows) {
    const tableKind = TABLE_KINDS[relation.kind];
    if (tableKind) {
      const table = getTable(tables, relation.name, tableKind);
      table.options = [...(relation.options ?? [])].sort();
      table.rls = { enabled: relation.rls_enabled, forced: relation.rls_forced };
    } else {
      const viewKind = VIEW_KINDS[relation.kind];
      if (viewKind) {
        views[relation.name] = {
          kind: viewKind,
          options: [...(relation.options ?? [])].sort(),
          definition: '',
          columns: [],
        };
      }
    }
  }

  const viewDefinitions = await client.query<{ name: string; definition: string }>(`
    SELECT c.relname AS name, pg_catalog.pg_get_viewdef(c.oid, true) AS definition
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('v', 'm')
    ORDER BY c.relname
  `);
  for (const row of viewDefinitions.rows) {
    if (views[row.name]) views[row.name]!.definition = row.definition;
  }

  for (const column of columns.rows) {
    const value: ColumnManifest = {
      name: column.name,
      type: column.type,
      notNull: column.not_null,
      default: column.default_value,
      identity: column.identity,
      generated: column.generated,
    };
    if (tables[column.table_name]) tables[column.table_name]!.columns.push(value);
    if (views[column.table_name]) views[column.table_name]!.columns.push(value);
  }

  for (const row of primaryKeys.rows) {
    getTable(tables, row.table_name, 'table').primaryKeys.push({ name: row.name, columns: row.columns });
  }
  for (const row of uniques.rows) {
    getTable(tables, row.table_name, 'table').uniques.push({
      name: row.name,
      columns: row.columns,
      nullsNotDistinct: row.nulls_not_distinct ?? false,
      deferrable: row.deferrable ?? false,
      initiallyDeferred: row.initially_deferred ?? false,
    });
  }
  for (const row of foreignKeys.rows) {
    getTable(tables, row.table_name, 'table').foreignKeys.push({
      name: row.name,
      columns: row.columns,
      referencedSchema: row.referenced_schema,
      referencedTable: row.referenced_table,
      referencedColumns: row.referenced_columns,
      match: FK_MATCHES[row.match] ?? row.match,
      onUpdate: FK_ACTIONS[row.on_update] ?? row.on_update,
      onDelete: FK_ACTIONS[row.on_delete] ?? row.on_delete,
      deferrable: row.deferrable,
      initiallyDeferred: row.initially_deferred,
      validated: row.validated,
    });
  }
  for (const row of checks.rows) {
    getTable(tables, row.table_name, 'table').checks.push({
      name: row.name,
      expression: row.expression,
      validated: row.validated,
      noInherit: row.no_inherit,
    });
  }
  for (const row of indexes.rows) {
    getTable(tables, row.table_name, 'table').indexes.push({
      name: row.name,
      method: row.method,
      isUnique: row.is_unique,
      isPrimary: row.is_primary,
      valid: row.valid,
      ready: row.ready,
      live: row.live,
      nullsNotDistinct: row.nulls_not_distinct,
      keys: row.keys,
      predicate: row.predicate,
      definition: row.definition,
    });
  }
  for (const row of triggers.rows) {
    getTable(tables, row.table_name, 'table').triggers.push({
      name: row.name,
      definition: row.definition,
      enabled: row.enabled,
    });
  }
  for (const row of policies.rows) {
    getTable(tables, row.table_name, 'table').policies.push({
      name: row.name,
      command: POLICY_COMMANDS[row.command] ?? row.command,
      permissive: row.permissive,
      roles: row.roles,
      usingExpression: row.using_expression,
      checkExpression: row.check_expression,
    });
  }

  for (const table of Object.values(tables)) {
    table.columns.sort((left, right) => left.name.localeCompare(right.name));
    table.primaryKeys.sort((left, right) => left.name.localeCompare(right.name));
    table.uniques.sort((left, right) => left.name.localeCompare(right.name));
    table.foreignKeys.sort((left, right) => left.name.localeCompare(right.name));
    table.checks.sort((left, right) => left.name.localeCompare(right.name));
    table.indexes.sort((left, right) => left.name.localeCompare(right.name));
    table.triggers.sort((left, right) => left.name.localeCompare(right.name));
    table.policies.sort((left, right) => left.name.localeCompare(right.name));
  }
  for (const view of Object.values(views)) {
    view.columns.sort((left, right) => left.name.localeCompare(right.name));
  }

  return {
    formatVersion: 1,
    postgresMajor,
    tables: sortedRecord(Object.entries(tables)),
    views: sortedRecord(Object.entries(views)),
  };
}

export function loadCanonicalSchema(migrationsFolder: string): PublicSchemaManifest {
  const manifestPath = path.join(migrationsFolder, 'schema.post-0001.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as PublicSchemaManifest;
  if (manifest.formatVersion !== 1) {
    throw new Error(`Unsupported frozen schema manifest format: ${manifestPath}`);
  }
  if (!manifest.tables || typeof manifest.tables !== 'object' || Object.keys(manifest.tables).length !== 13) {
    throw new Error(`Frozen schema manifest must describe exactly 13 public tables: ${manifestPath}`);
  }
  if (!manifest.views || typeof manifest.views !== 'object') {
    throw new Error(`Frozen schema manifest is missing views: ${manifestPath}`);
  }
  return manifest;
}

export function schemaDifferences(actual: unknown, expected: unknown, prefix = 'schema'): string[] {
  if (Object.is(actual, expected)) return [];
  if (Array.isArray(actual) || Array.isArray(expected)) {
    if (!Array.isArray(actual) || !Array.isArray(expected)) {
      return [`${prefix}: expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`];
    }
    const differences: string[] = [];
    const length = Math.max(actual.length, expected.length);
    for (let index = 0; index < length; index += 1) {
      if (index >= actual.length) differences.push(`${prefix}[${index}]: missing; expected ${JSON.stringify(expected[index])}`);
      else if (index >= expected.length) differences.push(`${prefix}[${index}]: unexpected ${JSON.stringify(actual[index])}`);
      else differences.push(...schemaDifferences(actual[index], expected[index], `${prefix}[${index}]`));
    }
    return differences;
  }
  if (
    actual !== null &&
    expected !== null &&
    typeof actual === 'object' &&
    typeof expected === 'object'
  ) {
    const actualRecord = actual as Record<string, unknown>;
    const expectedRecord = expected as Record<string, unknown>;
    const keys = [...new Set([...Object.keys(actualRecord), ...Object.keys(expectedRecord)])].sort();
    return keys.flatMap((key) => {
      if (!(key in actualRecord)) return [`${prefix}.${key}: missing; expected ${JSON.stringify(expectedRecord[key])}`];
      if (!(key in expectedRecord)) return [`${prefix}.${key}: unexpected ${JSON.stringify(actualRecord[key])}`];
      return schemaDifferences(actualRecord[key], expectedRecord[key], `${prefix}.${key}`);
    });
  }
  return [`${prefix}: expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`];
}

export function assertSchemaMatches(
  actual: PublicSchemaManifest,
  expected: PublicSchemaManifest,
  phase: string,
): void {
  const differences = schemaDifferences(actual, expected);
  if (differences.length > 0) {
    throw new Error(`${phase} does not match frozen post-0001 schema:\n${differences.map((item) => `  - ${item}`).join('\n')}`);
  }
}
