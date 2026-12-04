-- Executed by scripts/restore.sh as the first `-c` of a `psql --single-transaction`.
-- `public` is recreated because pg_dump never emits CREATE SCHEMA public.
-- `drizzle` is dropped because pg_dump emits `CREATE SCHEMA drizzle;` unconditionally,
-- which would otherwise collide with the live ledger (schema "drizzle" already exists).
DROP SCHEMA IF EXISTS public CASCADE;
DROP SCHEMA IF EXISTS drizzle CASCADE;
CREATE SCHEMA public;
