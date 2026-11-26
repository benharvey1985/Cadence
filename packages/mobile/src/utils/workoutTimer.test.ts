import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatElapsedTime,
  getElapsedMilliseconds,
  toDurationMinutes,
} from './workoutTimer';

test('elapsed time includes accumulated time while paused', () => {
  assert.equal(getElapsedMilliseconds(65_000, null, 200_000), 65_000);
});

test('elapsed time uses wall-clock time while running', () => {
  assert.equal(getElapsedMilliseconds(65_000, 100_000, 165_000), 130_000);
});

test('elapsed time does not go backwards when the clock moves backwards', () => {
  assert.equal(getElapsedMilliseconds(65_000, 100_000, 90_000), 65_000);
});

test('elapsed time clamps invalid accumulated time', () => {
  assert.equal(getElapsedMilliseconds(-1, null, 200_000), 0);
});

test('formats elapsed time as hours, minutes, and seconds', () => {
  assert.equal(formatElapsedTime(0), '00:00:00');
  assert.equal(formatElapsedTime(65_000), '00:01:05');
  assert.equal(formatElapsedTime(3_600_000), '01:00:00');
  assert.equal(formatElapsedTime(36_000_000), '10:00:00');
});

test('converts elapsed milliseconds to decimal minutes', () => {
  assert.equal(toDurationMinutes(90_000), '1.50');
  assert.equal(toDurationMinutes(30_000), '0.50');
  assert.equal(toDurationMinutes(0), '0.00');
  assert.equal(toDurationMinutes(-1), '0.00');
});
