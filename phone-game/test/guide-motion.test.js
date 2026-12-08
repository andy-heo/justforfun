import assert from 'node:assert/strict';
import test from 'node:test';
import { CalibrationStep } from '../src/platform/calibration.js';
import { calibrationDemo, mirrorWheel, poses } from '../src/platform/guide-motion.js';
import { ShakeDetector } from '../src/platform/sensors.js';

const cases = [
  ...Object.keys(poses).map((pose) => [pose, { kind: 'hold', seconds: .85 }]),
  ['wheel', { kind: 'turn', direction: 'left' }],
  ['wheel', { kind: 'turn', direction: 'right' }],
  ['gun', { kind: 'aim-center', seconds: .65 }],
  ['gun', { kind: 'shake', count: 3 }],
  ['upright', { kind: 'tap' }],
  ...['left', 'right', 'up', 'down'].map((direction) => ['flat', { kind: 'swipe', direction }]),
  ['upright', { kind: 'flick', direction: 'up' }],
  ['upright', { kind: 'flick', direction: 'down' }]
];

for (const [pose, step] of cases) {
  test(`guide completes ${pose} ${step.kind} ${step.direction ?? ''}`.trim(), () => {
    const demo = calibrationDemo(pose, step);
    for (const dt of [12, 16, 20, 25, 33, 50]) {
      for (const motionSensor of [true, false]) {
        const model = new CalibrationStep(step, pose, 0);
        const shakes = new ShakeDetector();
        for (let time = 0; time <= demo.duration; time += dt) {
          const { orientation, acceleration, linear, touch } = demo.sample(time);
          if (touch?.released) model.gesture(touch.dx, touch.dy);
          model.sample(orientation, shakes.update(acceleration, time, motionSensor ? linear : null), time);
        }
        assert.equal(model.progress, 1, `${dt} ms between samples, linear sensor ${motionSensor}`);
        if (step.kind === 'shake') assert.equal(shakes.count, step.count);
      }
    }
  });
}

test('both wheel grips complete the same player-relative turn', () => {
  for (const direction of ['left', 'right']) {
    const step = { kind: 'turn', direction };
    const frame = calibrationDemo('wheel', step).sample(600);
    const model = new CalibrationStep(step, 'wheel', 0);
    assert.equal(model.sample(mirrorWheel(frame.orientation), 0, 600), 1);
  }
});

test('flick detection accepts the shown motion regardless of polling phase', () => {
  const step = { kind: 'flick', direction: 'up' };
  const demo = calibrationDemo('upright', step);
  for (let offset = 0; offset < 50; offset++) {
    const model = new CalibrationStep(step, 'upright', 0);
    for (let time = offset; time <= 650; time += 50) model.sample(demo.sample(time).orientation, 0, time);
    assert.equal(model.progress, 1, `offset ${offset} ms`);
  }
});
