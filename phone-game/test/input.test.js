import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PadInput } from '../src/shared/input.js';
import { holdSide, steerFromTilt, upVector, wheelAngle } from '../src/shared/steering.js';

const state = (n, b = 0) => ({ t: 's', n, o: [0, 0, 0], a: null, r: null, b });
const degrees = (radians) => radians * 180 / Math.PI;

test('Late or duplicated packets are dropped, and a restarted phone is accepted again', () => {
  const input = new PadInput();
  assert.equal(input.accept(state(5)), 0);
  assert.equal(input.accept(state(5)), null);
  assert.equal(input.accept(state(3)), null);
  assert.equal(input.accept(state(6)), 0);
  assert.equal(input.accept({ t: 's', n: 7 }), null);
  for (let n = 7; n < 1000; n++) input.accept(state(n));
  assert.equal(input.accept(state(1)), 0, 'a big drop in the counter means the pad page reloaded');
  assert.equal(input.received, 996);
});

test('Newly pressed buttons are reported once', () => {
  const input = new PadInput();
  assert.equal(input.accept(state(1, 1)), 1);
  assert.equal(input.accept(state(2, 3)), 2);
  assert.equal(input.accept(state(3, 3)), 0);
  assert.equal(input.accept(state(4, 0)), 0);
  assert.equal(input.accept(state(5, 1)), 1);
});

test('Values and shakes survive packet loss, counter wrap and a quick reload', () => {
  const input = new PadInput();
  assert.equal(input.alive, false);
  input.accept({ ...state(2), e: 1, k: 65534, v: [.7] });
  assert.equal(input.alive, true);
  assert.deepEqual(input.values, [.7]);
  input.accept({ ...state(6), e: 1, k: 2 });
  assert.equal(input.shakes, 65538);
  assert.deepEqual(input.values, []);
  input.accept({ ...state(1), e: 2, k: 1 });
  assert.equal(input.shakes, 65539);
  assert.equal(input.accept({ ...state(7), e: 1, k: 3 }), null);
  input.disconnect();
  assert.equal(input.alive, false);
  input.accept({ ...state(3), e: 2, k: 4 }, performance.now() - 501);
  assert.equal(input.shakes, 65542);
  assert.equal(input.alive, false);
});

test('A phone lying flat reads straight up, matching the +9.8 the accelerometer shows', () => {
  const [x, y, z] = upVector(0, 0);
  assert.ok(Math.abs(x) < 1e-9 && Math.abs(y) < 1e-9 && Math.abs(z - 1) < 1e-9);
  assert.equal(holdSide(0, 0), null);
  assert.equal(steerFromTilt(0, 0), 0);
  assert.equal(steerFromTilt(3, 2), 0, 'small wobbles of a flat phone must not steer');
});

test('Held like a wheel, turning clockwise steers right whichever way round the phone is', () => {
  // gamma -90: the right edge of the phone points up (top of the phone in the left hand).
  assert.equal(holdSide(0, -90), 'ccw');
  assert.ok(Math.abs(degrees(wheelAngle(20, -90)) - 20) < 1e-6);
  assert.ok(Math.abs(degrees(wheelAngle(-20, -90)) + 20) < 1e-6);
  // gamma 90: the left edge points up (top of the phone in the right hand).
  assert.equal(holdSide(0, 90), 'cw');
  assert.ok(Math.abs(degrees(wheelAngle(-20, 90)) - 20) < 1e-6);
  assert.ok(Math.abs(degrees(wheelAngle(20, 90)) + 20) < 1e-6);
});

test('Steering has a small dead zone and reaches full lock at 40 degrees', () => {
  assert.equal(steerFromTilt(1, -90), 0);
  assert.ok(Math.abs(steerFromTilt(21, -90) - .5) < 1e-6);
  assert.equal(steerFromTilt(40, -90), 1);
  assert.equal(steerFromTilt(70, -90), 1);
  assert.equal(steerFromTilt(-55, -90), -1);
});

test('Tipping the wheel back toward the driver does not change the steering angle', () => {
  // The phone leans back 40 degrees while turned 20 degrees clockwise.
  const lean = 40 * Math.PI / 180;
  const turn = 20 * Math.PI / 180;
  const up = [Math.cos(turn) * Math.cos(lean), Math.sin(turn) * Math.cos(lean), Math.sin(lean)];
  const beta = degrees(Math.asin(up[1]));
  const gamma = degrees(Math.atan2(-up[0], up[2]));
  assert.ok(Math.abs(degrees(wheelAngle(beta, gamma)) - 20) < 1e-6);
});
