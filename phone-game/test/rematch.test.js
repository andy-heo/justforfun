import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rememberCalibration, reuseCalibration } from '../src/platform/rematch.js';

const game = { id: 'example', pose: 'gun', calibration: [{ kind: 'aim-center' }, { kind: 'tap' }] };
const epoch = 123;
const steps = () => [
  { kind: 'aim-center', skipped: false, orientation: [2, 0, 0], zero: [2, 0, 0] },
  { kind: 'tap', skipped: false }
];

test('rematch reuses a full game and a matching first step across games on the same phone page', () => {
  const saved = rememberCalibration(game, epoch, steps());
  assert.deepEqual(reuseCalibration(saved, game, epoch), steps());
  assert.equal(reuseCalibration(saved, game, epoch + 1), null);
  assert.deepEqual(reuseCalibration(saved, { ...game, id: 'other' }, epoch), steps().slice(0, 1));
  assert.equal(reuseCalibration(saved, { ...game, pose: 'flat' }, epoch), null);
  assert.deepEqual(reuseCalibration(null, { ...game, calibration: [] }, epoch), []);
});

test('a hold can be reused at a different duration, but skips and opposite directions cannot', () => {
  const hold = { id: 'orchestra', pose: 'upright', calibration: [{ kind: 'hold', seconds: .8 }] };
  const jump = { id: 'jumprope', pose: 'upright', calibration: [{ kind: 'hold', seconds: 1 }, { kind: 'flick', direction: 'up' }] };
  const pose = [{ kind: 'hold', orientation: [0, 90, 0] }];
  assert.deepEqual(reuseCalibration(rememberCalibration(hold, epoch, pose), jump, epoch), pose);
  assert.equal(reuseCalibration(rememberCalibration(hold, epoch, [{ kind: 'hold', skipped: true }]), jump, epoch), null);
  const flick = { ...hold, calibration: [{ kind: 'flick', direction: 'up' }] };
  const stored = rememberCalibration(flick, epoch, [{ kind: 'flick', orientation: [0, 70, 0] }]);
  assert.equal(reuseCalibration(stored, { ...jump, calibration: [{ kind: 'flick', direction: 'down' }] }, epoch), null);
});

test('only completed steps with usable data or an explicit touch fallback are cached', () => {
  assert.equal(rememberCalibration(game, epoch, steps().slice(0, 1)), null);
  assert.equal(rememberCalibration(game, undefined, steps()), null);
  assert.equal(rememberCalibration(game, epoch, steps().reverse()), null);
  const [aim, tap] = steps();
  assert.equal(rememberCalibration(game, epoch, [{ ...aim, zero: null }, tap]), null);
  const skipped = [{ kind: 'aim-center', skipped: true }, tap];
  assert.deepEqual(reuseCalibration(rememberCalibration(game, epoch, skipped), game, epoch), skipped);
});

test('game changes to its calibration copies do not carry into a rematch', () => {
  const original = steps();
  const saved = rememberCalibration(game, epoch, original);
  original[0].zero[0] = 37;
  const fresh = reuseCalibration(saved, game, epoch);
  fresh[1].kind = 'swipe';
  assert.deepEqual(reuseCalibration(saved, game, epoch), steps());
});
