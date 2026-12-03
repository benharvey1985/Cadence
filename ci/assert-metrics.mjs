#!/usr/bin/env node
// Asserts a captured /api/metrics response body. Dependency-free on purpose:
// it runs in CI against whatever the booted container actually served.
// Usage: node ci/assert-metrics.mjs /tmp/metrics.json

import { readFileSync } from 'node:fs';

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const BUCKET_COUNT = 11;
const POOL_KEYS = ['total', 'idle', 'waiting', 'expired'];

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

const file = process.argv[2];
if (!file) {
  console.error('usage: node ci/assert-metrics.mjs <path-to-response-body>');
  process.exit(1);
}

let raw;
try {
  raw = readFileSync(file, 'utf8');
} catch (error) {
  console.error(`cannot read ${file}: ${error.message}`);
  process.exit(1);
}

const violations = [];
let parsed;
try {
  parsed = JSON.parse(raw);
} catch (error) {
  violations.push(`body is not JSON: ${error.message}`);
}

const metrics = parsed?.data;
if (parsed?.error !== null) {
  violations.push('envelope error is not null');
}
if (!isObject(metrics)) {
  violations.push('data is not an object');
}

const http = metrics?.http;
const db = metrics?.db;
const processSignals = metrics?.process;

if (!isObject(http)) violations.push('data.http is not an object');
if (!isObject(db)) violations.push('data.db is not an object');
if (!isObject(processSignals)) violations.push('data.process is not an object');

if (isObject(http)) {
  if (!(typeof http.requests === 'number' && http.requests >= 1)) {
    violations.push('data.http.requests is missing or < 1');
  }
  if (!isObject(http.routes)) {
    violations.push('data.http.routes is not an object');
  } else {
    for (const [routeClass, route] of Object.entries(http.routes)) {
      if (UUID_RE.test(routeClass)) {
        violations.push(`route class leaks a UUID: ${routeClass}`);
      }
      if (!isObject(route?.buckets)) {
        violations.push(`route ${routeClass} has no buckets object`);
        continue;
      }
      const bucketKeys = Object.keys(route.buckets);
      if (bucketKeys.length !== BUCKET_COUNT) {
        violations.push(`route ${routeClass} has ${bucketKeys.length} buckets, expected ${BUCKET_COUNT}`);
      }
    }
  }
}

if (isObject(db)) {
  if (!isObject(db.pool)) {
    violations.push('data.db.pool is not an object');
  } else {
    for (const key of POOL_KEYS) {
      if (!(key in db.pool)) violations.push(`data.db.pool.${key} is missing`);
    }
  }
  if (!isObject(db.probe)) violations.push('data.db.probe is not an object');
}

if (isObject(processSignals) && !isObject(processSignals.eventLoop)) {
  violations.push('data.process.eventLoop is not an object');
}

if (raw.includes('"email"')) {
  violations.push('body contains an "email" key');
}

if (violations.length > 0) {
  console.error(`/api/metrics assertion failed (${violations.length} violation(s)):`);
  for (const violation of violations) console.error(`  - ${violation}`);
  console.error('--- response body ---');
  console.error(raw);
  process.exit(1);
}

const routeCount = Object.keys(http.routes).length;
console.log(`metrics ok: ${http.requests} request(s) across ${routeCount} route class(es)`);
