import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// The health route calls db.execute directly, so mock the db module before app
// (and therefore the real pg pool) is imported.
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

describe('GET /api/health', () => {
  beforeEach(() => {
    dbExecute.mockReset();
    setMaintenance(false);
  });

  it('returns 200 connected/ok when the database probe succeeds', async () => {
    dbExecute.mockResolvedValue({ rows: [] });

    const res = await fetch(`http://localhost:${port}/api/health`);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.db).toBe('connected');
    expect(body.data.status).toBe('ok');
    expect(body.data.mode).toBe('normal');
    expect(body.error).toBeNull();
  });

  it('reports mode: maintenance at 200 while maintenance is active', async () => {
    dbExecute.mockResolvedValue({ rows: [] });
    setMaintenance(true);

    const res = await fetch(`http://localhost:${port}/api/health`);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.db).toBe('connected');
    expect(body.data.mode).toBe('maintenance');
    expect(body.error).toBeNull();
  });

  it('returns 503 error/degraded with the same envelope when the probe fails', async () => {
    dbExecute.mockRejectedValue(new Error('db down'));

    const res = await fetch(`http://localhost:${port}/api/health`);
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.data.db).toBe('error');
    expect(body.data.status).toBe('degraded');
    expect(body.data.timestamp).toBeTypeOf('string');
    expect(body.data.uptime).toBeTypeOf('number');
    expect(body.error).toBeNull();
  });
});
