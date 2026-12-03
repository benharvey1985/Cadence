import { afterEach, describe, expect, it, vi } from 'vitest';
import { access, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The logger reads the validated env at import time, so each case stubs the
// environment and re-imports the module from a clean registry.
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('logger', () => {
  it('dual-writes JSON lines to stdout and LOG_DIR/cadence.log in production', async () => {
    const logDir = await mkdtemp(join(tmpdir(), 'cadence-logger-'));
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('LOG_DIR', logDir);
    vi.stubEnv('LOG_LEVEL', 'info');

    const { logger } = await import('../lib/logger');
    logger.info({ marker: 'dual-write' }, 'production log line');
    await new Promise((resolve) => setImmediate(resolve));

    const entries = (await readFile(join(logDir, 'cadence.log'), 'utf-8'))
      .split('\n')
      .filter(Boolean)
      .map((raw) => JSON.parse(raw));

    expect(entries.some((e) => e.msg === 'production log line' && e.marker === 'dual-write')).toBe(
      true,
    );
  });

  it('degrades to stdout without throwing when LOG_DIR is not writable', async () => {
    const logDir = join(tmpdir(), `cadence-missing-${Date.now()}`, 'logs');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('LOG_DIR', logDir);
    vi.stubEnv('LOG_LEVEL', 'info');

    const { logger } = await import('../lib/logger');
    expect(() => logger.info('fallback line')).not.toThrow();

    await expect(access(join(logDir, 'cadence.log'))).rejects.toThrow();
  });
});
