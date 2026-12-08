import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LatencyWindow } from '../src/shared/latency.js';

test('One-way latency is half the round trip, over the most recent samples only', () => {
  const window = new LatencyWindow(3);
  assert.equal(window.average, null);
  assert.equal(window.worst, null);
  for (const roundTrip of [100, 10, 20, 30]) window.add(roundTrip);
  assert.equal(window.count, 3);
  assert.equal(window.average, 10);
  assert.equal(window.worst, 15);
  window.clear();
  assert.equal(window.average, null);
});
