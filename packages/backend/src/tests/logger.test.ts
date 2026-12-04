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

  it('redacts authorization, cookie and set-cookie headers before they reach the log file', async () => {
    const logDir = await mkdtemp(join(tmpdir(), 'cadence-logger-redact-'));
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('LOG_DIR', logDir);
    vi.stubEnv('LOG_LEVEL', 'info');

    const { logger } = await import('../lib/logger');
    logger.info(
      {
        req: { headers: { authorization: 'Bearer SECRET-JWT', cookie: 'session=SECRET-COOKIE' } },
        res: { headers: { 'set-cookie': 'refresh=SECRET-REFRESH' } },
      },
      'request line',
    );
    await new Promise((resolve) => setImmediate(resolve));

    const raw = await readFile(join(logDir, 'cadence.log'), 'utf-8');
    expect(raw).not.toContain('SECRET-JWT');
    expect(raw).not.toContain('SECRET-COOKIE');
    expect(raw).not.toContain('SECRET-REFRESH');
    expect(raw).toContain('[redacted]');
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
