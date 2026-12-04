import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// env.ts parses process.env at import and exits the process on failure, so the
// only honest way to test the schema is to load it in a child process.
const BACKEND_ROOT = resolve(__dirname, '..', '..');

const BASE_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: 'postgres://u:p@localhost:5432/cadence_test',
  JWT_SECRET: '0123456789abcdef0123456789abcdef',
};

function loadEnv(logDir: string) {
  return spawnSync(
    'npx',
    ['--no-install', 'tsx', '-e', "import('./src/config/env.ts').then(() => console.log('LOADED'))"],
    {
      cwd: BACKEND_ROOT,
      env: { ...BASE_ENV, LOG_DIR: logDir },
      encoding: 'utf8',
    },
  );
}

describe('LOG_DIR config validation', () => {
  it('rejects a relative LOG_DIR at load time', () => {
    const result = loadEnv('relative/logs');

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('LOG_DIR must be an absolute path');
  });

  it('accepts an absolute LOG_DIR', () => {
    const result = loadEnv('/var/log/cadence');

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('LOADED');
  });
});
