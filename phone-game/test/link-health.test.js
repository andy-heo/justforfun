import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkQuality } from '../src/shared/latency.js';
import { PadLinkHealth } from '../src/shared/link-health.js';

test('link quality applies the lab delay and packet thresholds to either path', () => {
  assert.equal(linkQuality(20, 60), 'good');
  assert.equal(linkQuality(55, 60), 'okay');
  assert.equal(linkQuality(20, 20), 'okay');
  assert.equal(linkQuality(79, 20), 'okay');
  assert.equal(linkQuality(80, 60), 'poor');
  assert.equal(linkQuality(12, 19), 'poor');
  assert.equal(linkQuality(null, 60), 'checking');
});

test('link reports track received rate, path-specific one-way delay, and elapsed silence', () => {
  const health = new PadLinkHealth(0);
  const connected = { connected: true, direct: true, sensors: true };
  health.latency('relay', 110);
  health.latency('direct', 40);
  for (let i = 0; i < 60; i++) health.receive(16 * i);
  assert.deepEqual(health.read(connected, 1000), { state: 'good', delayMs: 20, rate: 60, direct: true, silentMs: 56 });
  assert.equal(health.read({ ...connected, direct: false }, 1000).state, 'okay');
  const stalled = health.read(connected, 1900);
  assert.equal(stalled.state, 'offline');
  assert.equal(stalled.silentMs, 956);
  assert.equal(Object.isFrozen(stalled), true);
  health.receive(1970);
  assert.equal(health.read(connected, 1980).state, 'good');
});

test('sensor silence and sleeping are distinct from missing controller packets', () => {
  const health = new PadLinkHealth(0);
  const connected = { connected: true, direct: false, sensors: true };
  health.receive(1800);
  health.presence({ hidden: false, sensors: false });
  assert.equal(health.read(connected, 1850).state, 'sensors');
  health.presence({ hidden: true, sensors: false });
  assert.equal(health.read({ ...connected, connected: false }, 2500).state, 'asleep');
  health.presence({ hidden: false, sensors: true });
  assert.equal(health.read(connected, 2500).state, 'offline');
});
