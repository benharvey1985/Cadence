import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// The health route probes db.execute and metrics reads the pool getters, so
// mock the db module before app (and therefore the real pg pool) is imported.
const { dbExecute } = vi.hoisted(() => ({ dbExecute: vi.fn() }));

vi.mock('../db', () => ({
  db: { execute: dbExecute },
  pool: {
    on: vi.fn(),
    end: vi.fn(),
    totalCount: 2,
    idleCount: 1,
    waitingCount: 0,
    expiredCount: 0,
  },
}));

import { app } from '../app';
import { resetMetrics } from '../lib/metrics';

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

describe('GET /api/metrics', () => {
  beforeEach(() => {
    dbExecute.mockReset();
    dbExecute.mockResolvedValue({ rows: [] });
    resetMetrics();
  });

  it('serves the documented envelope with process, db and http signals', async () => {
    await fetch(`http://localhost:${port}/api/health`);
    // Response 'finish' (where the counter is recorded) can land a tick after
    // the client resolves; give it room before reading the aggregate.
    await new Promise((resolve) => setTimeout(resolve, 20));

    const res = await fetch(`http://localhost:${port}/api/metrics`);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.error).toBeNull();
    expect(Object.keys(body.data).sort()).toEqual(
      ['db', 'http', 'mode', 'process', 'since', 'uptimeSeconds'].sort(),
    );
    expect(body.data.mode).toBe('normal');
    expect(body.data.process).toBeTypeOf('object');
    expect(body.data.process.eventLoop).toBeTypeOf('object');
    expect(body.data.db.pool).toMatchObject({ total: 2, idle: 1, waiting: 0, expired: 0 });
    expect(body.data.db.probe).toBeTypeOf('object');

    const health = body.data.http.routes['/api/health'];
    expect(health).toBeDefined();
    expect(health.count).toBeGreaterThanOrEqual(1);
    expect(Object.keys(health.buckets)).toHaveLength(11);
    expect(body.data.http.requests).toBeGreaterThanOrEqual(1);
  });

  it('feeds the DB probe signal from the /api/health probe, not a second query', async () => {
    const before = (await (await fetch(`http://localhost:${port}/api/metrics`)).json()).data.db.probe;
    expect(before.lastCheckedAt).toBe('');

    await fetch(`http://localhost:${port}/api/health`);
    const after = (await (await fetch(`http://localhost:${port}/api/metrics`)).json()).data.db.probe;

    expect(after.lastCheckedAt).not.toBe('');
    expect(Number.isNaN(Date.parse(after.lastCheckedAt))).toBe(false);
    expect(after.ok).toBe(true);
    expect(after.lastLatencyMs).toBeGreaterThanOrEqual(0);

    dbExecute.mockRejectedValueOnce(new Error('db down'));
    await fetch(`http://localhost:${port}/api/health`);
    const failed = (await (await fetch(`http://localhost:${port}/api/metrics`)).json()).data.db.probe;

    expect(failed.ok).toBe(false);
    expect(failed.failures).toBeGreaterThanOrEqual(1);
  });

  it('counts itself out of the request total', async () => {
    const first = await (await fetch(`http://localhost:${port}/api/metrics`)).json();
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = await (await fetch(`http://localhost:${port}/api/metrics`)).json();

    // Two /api/metrics fetches must leave the counter unchanged.
    expect(second.data.http.requests).toBe(first.data.http.requests);
    expect(second.data.http.routes['/api/metrics']).toBeUndefined();
  });

  it('serializes no email, UUID or SQL text', async () => {
    await fetch(`http://localhost:${port}/api/health`);
    const res = await fetch(`http://localhost:${port}/api/metrics`);
    const text = await res.text();

    expect(text).not.toContain('@');
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(text.toLowerCase()).not.toContain('select ');
  });
});
