import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// The health probe calls db.execute directly, so mock the db module before app
// (and therefore the real pg pool) is imported — same pattern as health.test.ts.
const { dbExecute } = vi.hoisted(() => ({ dbExecute: vi.fn() }));

vi.mock('../db', () => ({
  db: { execute: dbExecute },
  pool: { on: vi.fn(), end: vi.fn(), totalCount: 0 },
}));

import { app } from '../app';
import { setMaintenance } from '../lib/maintenance';

let server: Server;
let port: number;

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => {
      port = (server.address() as AddressInfo).port;
      resolve();
    });
  });
});

afterAll(() => {
  server?.close();
});

beforeEach(() => {
  dbExecute.mockReset();
  dbExecute.mockResolvedValue({ rows: [] });
});

afterEach(() => {
  // The flag is module state; never let one test leak into the next.
  setMaintenance(false);
});

const url = (path: string) => `http://localhost:${port}${path}`;

describe('maintenance guard', () => {
  it('passes everything through while maintenance is off', async () => {
    const res = await fetch(url('/api/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    expect(res.status).not.toBe(503);
  });

  it('blocks mutations with 503 MAINTENANCE in the {data,error} envelope', async () => {
    setMaintenance(true);

    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await fetch(url('/api/plans'), {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'DELETE' ? undefined : JSON.stringify({}),
      });
      const body = await res.json();

      expect(res.status, `${method} /api/plans`).toBe(503);
      expect(body.data).toBeNull();
      expect(body.error.code).toBe('MAINTENANCE');
      expect(body.error.message).toContain('Restore in progress');
    }
  });

  it('still allows GET, HEAD and OPTIONS', async () => {
    setMaintenance(true);

    const get = await fetch(url('/api/plans'));
    expect(get.status).not.toBe(503);

    const head = await fetch(url('/api/health'), { method: 'HEAD' });
    expect(head.status).toBe(200);

    // cors() answers the preflight before the guard runs, which is the point.
    const options = await fetch(url('/api/plans'), { method: 'OPTIONS' });
    expect(options.status).not.toBe(503);
  });

  it('exempts /api/health and /api/metrics even for non-safe methods', async () => {
    setMaintenance(true);

    const health = await fetch(url('/api/health'));
    expect(health.status).toBe(200);
    expect((await health.json()).data.mode).toBe('maintenance');

    // /api/metrics is not mounted yet; the assertion is that the guard let the
    // request reach routing (404) instead of short-circuiting with 503.
    const metrics = await fetch(url('/api/metrics'), { method: 'POST' });
    expect(metrics.status).toBe(404);
  });

  it('exempts the credential endpoints so reads survive token expiry (WR-05)', async () => {
    setMaintenance(true);

    for (const path of ['/api/auth/login', '/api/auth/refresh']) {
      const res = await fetch(url(path), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      // Bad credentials are fine; a 503 is not.
      expect(res.status, path).not.toBe(503);
    }
  });

  it('restores normal behaviour when the flag is cleared', async () => {
    setMaintenance(true);
    expect((await fetch(url('/api/plans'), { method: 'POST' })).status).toBe(503);

    setMaintenance(false);

    const res = await fetch(url('/api/auth/login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).not.toBe(503);
  });
});
