import { monitorEventLoopDelay } from 'node:perf_hooks';
import { pool } from '../db';
import { isMaintenance } from './maintenance';

// D-13/D-14: public, aggregate-only, dependency-free. The shape below is the
// contract — no ids, emails, parameterized routes or SQL text may ever enter it.
export const BUCKET_BOUNDARIES_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
export const BUCKET_KEYS = [...BUCKET_BOUNDARIES_MS.map(String), '+Inf'];

const MAX_ROUTE_CLASSES = 50;
const DURATION_RESERVOIR = 256;
const OVERFLOW_CLASS = 'other';

interface RouteStat {
  count: number;
  totalMs: number;
  durations: number[];
  buckets: number[];
}

const eventLoop = monitorEventLoopDelay({ resolution: 20 });
eventLoop.enable();

let since = new Date().toISOString();
let requests = 0;
let status4xx = 0;
let status5xx = 0;
const routeClasses = new Map<string, RouteStat>();

let probe: { ok: boolean; lastLatencyMs: number; lastCheckedAt: string; failures: number } = {
  ok: true,
  lastLatencyMs: 0,
  lastCheckedAt: '',
  failures: 0,
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_RE = /^\d+$/;
const LONG_TOKEN_RE = /^[A-Za-z0-9_-]{24,}$/;

/**
 * Collapse client-controlled path segments into stable route classes so the
 * public payload can never grow by id. UUID -> :id, numeric -> :id, long
 * opaque token -> :token (RESEARCH §5, Pitfall 7).
 */
export function normalizePath(path: string): string {
  const clean = path.split('?')[0];
  return clean
    .split('/')
    .map((segment) => {
      if (!segment) return segment;
      if (UUID_RE.test(segment)) return ':id';
      if (NUMERIC_RE.test(segment)) return ':id';
      if (segment.length >= 24 && LONG_TOKEN_RE.test(segment)) return ':token';
      return segment;
    })
    .join('/');
}

function bucketIndex(durationMs: number): number {
  const index = BUCKET_BOUNDARIES_MS.findIndex((boundary) => durationMs <= boundary);
  return index === -1 ? BUCKET_KEYS.length - 1 : index;
}

function statFor(routeClass: string): RouteStat {
  const existing = routeClasses.get(routeClass);
  if (existing) return existing;

  // Hard cap: anything new past the limit folds into one class instead of
  // growing the map with attacker-chosen keys (T-12-05).
  const key = routeClasses.size >= MAX_ROUTE_CLASSES ? OVERFLOW_CLASS : routeClass;
  const overflow = routeClasses.get(key);
  if (overflow) return overflow;

  const created: RouteStat = {
    count: 0,
    totalMs: 0,
    durations: [],
    buckets: BUCKET_KEYS.map(() => 0),
  };
  routeClasses.set(key, created);
  return created;
}

export function recordHttp(routeClass: string, statusCode: number, durationMs: number): void {
  requests += 1;
  if (statusCode >= 500) status5xx += 1;
  else if (statusCode >= 400) status4xx += 1;

  const stat = statFor(routeClass);
  stat.count += 1;
  stat.totalMs += durationMs;
  stat.buckets[bucketIndex(durationMs)] += 1;

  // Bounded reservoir so percentiles stay meaningful without unbounded memory.
  if (stat.durations.length < DURATION_RESERVOIR) {
    stat.durations.push(durationMs);
  }
}

export function recordDbProbe(ok: boolean, latencyMs: number): void {
  probe = {
    ok,
    lastLatencyMs: round(latencyMs),
    lastCheckedAt: new Date().toISOString(),
    failures: ok ? probe.failures : probe.failures + 1,
  };
}

function round(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index];
}

function eventLoopMs(value: number): number {
  // Histogram values are nanoseconds; mean is NaN before the first sample.
  return Number.isFinite(value) ? round(value / 1e6) : 0;
}

function poolSnapshot(): { total: number; idle: number; waiting: number; expired: number } {
  try {
    return {
      total: pool.totalCount ?? 0,
      idle: pool.idleCount ?? 0,
      waiting: pool.waitingCount ?? 0,
      expired: pool.expiredCount ?? 0,
    };
  } catch {
    // Same defensive shape as AdminService.getHealth: metrics must never throw.
    return { total: 0, idle: 0, waiting: 0, expired: 0 };
  }
}

export function getMetrics() {
  const mem = process.memoryUsage();

  const routes: Record<string, { count: number; avgMs: number; p95Ms: number; buckets: Record<string, number> }> =
    {};
  for (const [routeClass, stat] of routeClasses) {
    routes[routeClass] = {
      count: stat.count,
      avgMs: stat.count === 0 ? 0 : round(stat.totalMs / stat.count),
      p95Ms: round(percentile(stat.durations, 0.95)),
      buckets: Object.fromEntries(BUCKET_KEYS.map((key, index) => [key, stat.buckets[index]])),
    };
  }

  return {
    since,
    uptimeSeconds: Math.floor(process.uptime()),
    mode: isMaintenance() ? 'maintenance' : 'normal',
    process: {
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      eventLoop: {
        meanMs: eventLoopMs(eventLoop.mean),
        maxMs: eventLoopMs(eventLoop.max),
        p99Ms: eventLoopMs(eventLoop.percentile(99)),
      },
    },
    db: {
      pool: poolSnapshot(),
      probe: { ...probe },
    },
    http: {
      requests,
      status4xx,
      status5xx,
      routes,
    },
  };
}

export function resetMetrics(): void {
  since = new Date().toISOString();
  requests = 0;
  status4xx = 0;
  status5xx = 0;
  routeClasses.clear();
  probe = { ok: true, lastLatencyMs: 0, lastCheckedAt: '', failures: 0 };
  eventLoop.reset();
}
