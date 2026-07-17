import 'dotenv/config';

// Set test-friendly environment variables for tests that use env config
process.env.DATABASE_URL ??= 'postgres://cadence:changeme@localhost:5432/cadence_test';
process.env.JWT_SECRET ??= 'test-jwt-secret-that-is-at-least-32-characters-long';
process.env.NODE_ENV ??= 'test';
process.env.LOG_LEVEL ??= 'warn';
