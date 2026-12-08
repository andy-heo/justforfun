import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aimFromOrientation, ShakeDetector } from '../src/platform/sensors.js';
import { CalibrationStep } from '../src/platform/calibration.js';

test('Three deliberate shakes per second count with or without linear acceleration', () => {
  for (const linear of [false, true]) {
    const detector = new ShakeDetector();
    for (let time = 0; time < 2000; time += 8) {
      const age = time % (1000 / 3);
      const x = age > 30 && age < 84 ? 11 : age >= 106 && age < 160 ? -11 : 0;
      detector.update([x, 0, 9.8], time, linear ? [x, 0, 0] : null);
    }
    assert.equal(detector.count, 6);
  }
});

test('Walking jitter and a slow tilt do not count as deliberate shaking', () => {
  const detector = new ShakeDetector();
  for (let time = 0; time < 8000; time += 12) {
    const tilt = time < 4000 ? 0 : Math.min(Math.PI / 2, (time - 4000) / 2000);
    const jitter = Math.sin(time / 60) * 2.3;
    detector.update([jitter, Math.sin(tilt) * 9.8, Math.cos(tilt) * 9.8], time);
  }
  assert.equal(detector.count, 0);
});

test('Aim follows the top of the phone, handles heading wrap and can recenter', () => {
  const zero = [355, 0, 0];
  assert.deepEqual(aimFromOrientation(zero, zero), { x: 0, y: 0 });
  const pose = [5, 60, 30];
  const aim = aimFromOrientation(pose, zero);
  assert.equal(aim.x, -10 / 35);
  assert.equal(aim.y, -1);
  assert.deepEqual(aimFromOrientation(pose, pose), { x: 0, y: 0 });
  assert.deepEqual(aimFromOrientation(null, zero), { x: 0, y: 0 });
  assert.deepEqual(aimFromOrientation([350, -90, 10], [30, 0, 0]), { x: 1, y: 1 });
});

test('Hold must stay stable and a swipe must travel in the specified direction', () => {
  const hold = new CalibrationStep({ kind: 'hold', seconds: .5 }, 'wheel', 0);
  assert.equal(hold.sample([0, 0, -90], 0, 0), 0);
  assert.equal(hold.sample([0, 1, -90], 0, 250), .5);
  assert.equal(hold.sample([0, 14, -90], 0, 400), 0);
  assert.equal(hold.sample([0, 14, -90], 0, 900), 1);
  const swipe = new CalibrationStep({ kind: 'swipe', direction: 'left' }, 'gun', 0);
  swipe.gesture(50, 0);
  assert.equal(swipe.progress, 0);
  swipe.gesture(-45, 60);
  assert.equal(swipe.progress, 0);
  swipe.gesture(-45, 10);
  assert.equal(swipe.progress, 1);
});
