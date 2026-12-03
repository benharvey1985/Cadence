// Seeds a scratch PostgreSQL 17 database with the frozen previous release
// (0000 + 0001) and one user/plan/workout, so generate-previous-release.sh can
// pg_dump it. Run only through that wrapper: it owns the throwaway container.
import { Client } from 'pg';
import {
  FROZEN_0000_HASH,
  FROZEN_0000_WHEN,
  FROZEN_0001_HASH,
  FROZEN_0001_WHEN,
  loadAdoptionMigrations,
} from '../../packages/backend/src/db/migration-files';

const connectionString = process.env.DATABASE_URL;
const migrationsFolder = process.env.MIGRATIONS_FOLDER;
if (!connectionString) throw new Error('DATABASE_URL is required');
if (!migrationsFolder) throw new Error('MIGRATIONS_FOLDER is required');

// Fixed timestamps keep the dump byte-stable across regenerations. The defaults
// are now(), which would churn the committed fixture on every run.
const SEEDED_AT = '2025-01-01 00:00:00';

async function main(): Promise<void> {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    for (const migration of loadAdoptionMigrations(migrationsFolder)) {
      for (const statement of migration.statements) {
        if (statement.trim()) await client.query(statement);
      }
    }

    await client.query('CREATE SCHEMA drizzle');
    await client.query(`CREATE TABLE drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )`);
    await client.query(
      'INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2), ($3, $4)',
      [FROZEN_0000_HASH, FROZEN_0000_WHEN, FROZEN_0001_HASH, FROZEN_0001_WHEN],
    );

    await client.query(
      `INSERT INTO users (id, email, password_hash, name, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $5)`,
      [
        '00000000-0000-4000-8000-000000000001',
        'legacy@example.test',
        'legacy-hash',
        'Legacy Runner',
        SEEDED_AT,
      ],
    );
    await client.query(
      `INSERT INTO plan_templates (id, name, distance_km, default_duration_weeks, default_days_per_week, config, created_at, updated_at)
       VALUES ($1, 'Legacy 5K', '5.00', 8, 3, '{}'::jsonb, $2, $2)`,
      ['00000000-0000-4000-8000-000000000010', SEEDED_AT],
    );
    await client.query(
      `INSERT INTO plans (id, user_id, template_id, name, race_date, days_per_week, duration_weeks, created_at, updated_at)
       VALUES ($1, $2, $3, 'Legacy Plan', '2026-06-01', 3, 8, $4, $4)`,
      [
        '00000000-0000-4000-8000-000000000011',
        '00000000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000010',
        SEEDED_AT,
      ],
    );
    await client.query(
      `INSERT INTO plan_weeks (id, plan_id, week_number, phase, created_at, updated_at)
       VALUES ($1, $2, 1, 'base', $3, $3)`,
      ['00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000011', SEEDED_AT],
    );
    await client.query(
      `INSERT INTO plan_workouts (id, plan_week_id, day_index, workout_type, distance_km, created_at, updated_at)
       VALUES ($1, $2, 1, 'easy_run', '5.00', $3, $3)`,
      ['00000000-0000-4000-8000-000000000013', '00000000-0000-4000-8000-000000000012', SEEDED_AT],
    );
    await client.query(
      `INSERT INTO workout_logs (id, user_id, plan_workout_id, date, distance_km, duration_minutes, created_at, updated_at)
       VALUES ($1, $2, $3, '2025-01-06', '5.00', 30, $4, $4)`,
      [
        '00000000-0000-4000-8000-000000000014',
        '00000000-0000-4000-8000-000000000001',
        '00000000-0000-4000-8000-000000000013',
        SEEDED_AT,
      ],
    );
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
