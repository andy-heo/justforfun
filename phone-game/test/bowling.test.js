import test from 'node:test';
import assert from 'node:assert/strict';
import { rackAfter, scoresheet, partialScore } from '../src/games/bowling/scoring.js';
import { addSample, readSwing } from '../src/games/bowling/swing.js';
import { newBall, newRack, stepLane, STEP, HEAD } from '../src/games/bowling/lane.js';

test('perfect games and spare games count the correct bonus deliveries', () => {
  for (const [count, maximum] of [[10, 300], [5, 150]]) {
    const frames = Array.from({ length: count }, (_, i) => i + 1 === count ? [10, 10, 10] : [10]);
    assert.equal(scoresheet(frames).total, maximum);
    assert.equal(partialScore(frames), maximum);
    const spares = frames.map((_, i) => i + 1 === count ? [5, 5, 5] : [5, 5]);
    assert.equal(scoresheet(spares).total, count * 15);
    assert.deepEqual(scoresheet(spares).cells.at(-1).marks, [5, '/', 5]);
  }
});

test('a mixed regulation scorecard and incomplete strike bonus', () => {
  const frames = [[10], [7, 3], [9, 0], [10], [0, 8], [8, 2], [0, 6], [10], [10], [10, 8, 1]];
  assert.equal(scoresheet(frames).total, 167);
  assert.equal(partialScore(frames), 167);
  const waiting = scoresheet([[10], [10], [], [], []]);
  assert.equal(waiting.total, 0);
  assert.deepEqual(waiting.cells[0], { marks: ['X'], running: null });
  assert.equal(partialScore([[10], [10], [], [], []]), 30);
});

test('last frame retains spare fill pins and racks fresh strikes', () => {
  assert.equal(rackAfter([10, 4], true), 6);
  assert.equal(rackAfter([10, 10], true), 10);
  assert.equal(rackAfter([4, 6], true), 10);
  assert.equal(rackAfter([4, 5], true), null);
  assert.equal(rackAfter([10, 4, 6], true), null);
  assert.equal(rackAfter([10], false), null);
  const frames = [[], [], [], [], [10, 4, 6]];
  assert.deepEqual(scoresheet(frames).cells.at(-1).marks, ['X', 4, '/']);
  assert.deepEqual(scoresheet([[], [0, 10]]).cells.at(-1).marks, ['–', '/']);
});

function trace(pitch, heading = () => 357, roll = () => 0, length = 640) {
  const samples = [];
  for (let ms = 0; ms <= length; ms += 16) addSample(samples, ms, [heading(ms), 48 + pitch(ms), roll(ms)]);
  return samples;
}
const swing = ms => ms < 360 ? 43 * (1 - Math.cos(Math.PI * ms / 360)) / 2 : 43 - .153 * (ms - 360);

test('straight practice swing becomes the neutral, natural-strength delivery', () => {
  const samples = trace(swing);
  const practice = readSwing(samples, 646);
  assert.ok(practice);
  assert.equal(Math.abs(practice.hook), 0);
  const calibration = { sign: practice.sign, rate: practice.rate, arc: practice.arc, heading: practice.zero, roll: practice.roll };
  const delivery = readSwing(samples, 646, calibration);
  assert.equal(delivery.speed, 6.9);
  assert.equal(Math.abs(delivery.heading), 0);
  const bent = readSwing(trace(swing, ms => ms < 520 ? 357 : 9, ms => Math.max(0, ms - 490) * .12), 646, calibration);
  assert.ok(bent.heading < 0);
  assert.ok(bent.hook > 0);
  assert.ok(bent.path.length > 5);
});

test('ignores walking, grip shifts, slow tilts, paused releases and sensor gaps', () => {
  assert.equal(readSwing(trace(ms => 7 * Math.sin(ms / 90)), 646), null);
  assert.equal(readSwing(trace(ms => ms > 490 ? 30 : 0), 646), null);
  assert.equal(readSwing(trace(ms => 40 * Math.sin(ms / 350)), 646), null);
  assert.equal(readSwing(trace(ms => swing(Math.min(ms, 500))), 646), null);
  assert.equal(readSwing(trace(swing), 800), null);
  assert.equal(readSwing(trace(swing).filter(s => s[0] < 400 || s[0] > 530), 646), null);
  assert.ok(readSwing(trace(ms => -swing(ms)), 646));
});

function bowl(aim, bumpers = false, hook = 0, nudge = 0) {
  const rack = newRack();
  const ball = newBall({ x: 0, aim, hook, speed: 8.05 });
  for (let t = 0; t < 4; t += STEP) stepLane(ball, rack, STEP, bumpers, nudge);
  return { ball, rack, pins: rack.filter(p => p.down).length };
}
test('lane supports pocket strikes, split leftovers, gutters and bumper rebounds', () => {
  assert.equal(bowl(.054 / HEAD).pins, 10);
  const straight = bowl(0);
  assert.ok(straight.pins > 0 && straight.pins < 10);
  assert.equal(bowl(.08).pins, 0);
  assert.ok(bowl(.08).ball.gutter);
  assert.equal(bowl(.08, true).ball.gutter, false);
});
test('hook and small nudges bend the ball in their signed direction', () => {
  const targetX = (hook, nudge) => {
    const ball = newBall({ x: 0, aim: 0, hook, speed: 8 });
    const rack = newRack();
    while (ball.z < HEAD - .3) stepLane(ball, rack, STEP, false, nudge);
    return ball.x;
  };
  assert.equal(targetX(0, 0), 0);
  assert.ok(targetX(.7, 0) > 0);
  assert.equal(targetX(.7, 0), -targetX(-.7, 0));
  assert.ok(targetX(0, 1) > .03 && targetX(0, 1) < .25);
});
