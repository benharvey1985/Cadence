import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../db', () => ({
  db: {},
  pool: { totalCount: 0, idleCount: 0, waitingCount: 0, expiredCount: 0 },
}));

import {
  BUCKET_KEYS,
  getMetrics,
  normalizePath,
  recordDbProbe,
  recordHttp,
  resetMetrics,
} from '../lib/metrics';

beforeEach(() => {
  resetMetrics();
});

describe('normalizePath', () => {
  it.each([
    ['/api/health', '/api/health'],
    ['/api/metrics', '/api/metrics'],
    ['/api/admin/backups', '/api/admin/backups'],
    ['/api/plans/9f8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', '/api/plans/:id'],
    ['/api/plans/9F8B7C6D-5E4F-4A3B-8C2D-1E0F9A8B7C6D', '/api/plans/:id'],
    ['/api/workouts/123/comments', '/api/workouts/:id/comments'],
    ['/api/plans/123?include=schedule', '/api/plans/:id'],
    [`/api/plans/${'a'.repeat(64)}`, '/api/plans/:token'],
    ['/api/plans/abc123', '/api/plans/abc123'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizePath(input)).toBe(expected);
  });
});

describe('getMetrics', () => {
  it('counts 4xx and 5xx separately and keeps requests in step', () => {
    recordHttp('/api/health', 200, 1);
    recordHttp('/api/plans/:id', 404, 2);
    recordHttp('/api/plans/:id', 500, 3);

    const metrics = getMetrics();

    expect(metrics.http.requests).toBe(3);
    expect(metrics.http.status4xx).toBe(1);
    expect(metrics.http.status5xx).toBe(1);
    const successes = metrics.http.requests - metrics.http.status4xx - metrics.http.status5xx;
    expect(successes).toBe(1);
  });

  it('always reports 11 buckets per class and they sum to the class count', () => {
    const durations = [1, 6, 30, 60, 120, 300, 600, 1200, 3000, 6000, 9000];
    for (const duration of durations) {
      recordHttp('/api/plans/:id', 200, duration);
    }

    const route = getMetrics().http.routes['/api/plans/:id'];

    expect(Object.keys(route.buckets)).toEqual(BUCKET_KEYS);
    expect(Object.keys(route.buckets)).toHaveLength(11);
    expect(route.count).toBe(durations.length);
    const bucketTotal = Object.values(route.buckets).reduce((sum, value) => sum + value, 0);
    expect(bucketTotal).toBe(route.count);
  });

  it('folds route classes past the 50-class cap into other', () => {
    for (let i = 0; i < 50; i += 1) {
      recordHttp(`/api/class-${i}`, 200, 1);
    }
    for (let i = 0; i < 5; i += 1) {
      recordHttp(`/api/overflow-${i}`, 200, 1);
    }

    const { routes } = getMetrics().http;
    const keys = Object.keys(routes);

    expect(keys).toContain('/api/class-0');
    expect(keys).toContain('other');
    expect(keys).toHaveLength(51);
    expect(routes.other.count).toBe(5);
  });

  it('reports finite event-loop values after a reset', () => {
    const { eventLoop } = getMetrics().process;

    for (const value of [eventLoop.meanMs, eventLoop.maxMs, eventLoop.p99Ms]) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
    }
  });

  it('records database probe latency and failures', () => {
    recordDbProbe(true, 12.345);
    let probe = getMetrics().db.probe;
    expect(probe.ok).toBe(true);
    expect(probe.lastLatencyMs).toBe(12.35);
    expect(probe.failures).toBe(0);
    expect(Number.isNaN(Date.parse(probe.lastCheckedAt))).toBe(false);

    recordDbProbe(false, 30);
    probe = getMetrics().db.probe;
    expect(probe.ok).toBe(false);
    expect(probe.failures).toBe(1);
  });

  it('reports maintenance mode without changing the envelope shape', () => {
    expect(getMetrics().mode).toBe('normal');
    expect(getMetrics().db.pool).toMatchObject({ total: 0, idle: 0, waiting: 0, expired: 0 });
  });
});
