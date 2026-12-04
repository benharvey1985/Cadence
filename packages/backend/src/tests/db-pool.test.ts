import { describe, it, expect } from 'vitest';
import { pool } from '../db';

// Importing ../db constructs the shared pool; no connection or query is issued.
describe('shared pg pool', () => {
  it('registers an error listener so idle-client errors cannot crash the process', () => {
    expect(pool.listenerCount('error')).toBeGreaterThanOrEqual(1);
  });
});
