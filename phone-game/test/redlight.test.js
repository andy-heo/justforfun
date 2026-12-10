import test from 'node:test';
import assert from 'node:assert/strict';
import { compareRaceResults, Motion, RunCadence, runner, stepRunner } from '../src/games/redlight/logic.js';

test('조용한 센서와 느린 자세 변경은 잡히지 않아요', () => {
  const motion = new Motion();
  const state = runner();
  for (let i = 0; i < 120; i++) {
    const a = i / 100;
    const energy = motion.sample({ a: [9.81 * Math.sin(a), 0, 9.81 * Math.cos(a) + .3 * Math.sin(i)], r: [0, 17, 0] }, 1 / 60);
    stepRunner(state, energy, 'red', i / 60, 1 / 60, false);
  }
  assert.equal(state.caught, 0);
});

test('유예 뒤에도 흔들면 한 번 잡혀요', () => {
  const state = runner();
  for (let i = 0; i < 80; i++) stepRunner(state, 1, 'red', i / 60, 1 / 60, false);
  assert.equal(state.caught, 1);
});

test('왕복 횟수가 잦으면 빨라지고 놓으면 천천히 멈춰요', () => {
  const cadence = new RunCadence();
  assert.equal(cadence.sample(0, 0), 0);
  const slow = cadence.sample(1, .55);
  const fast = cadence.sample(2, .77);
  assert.ok(fast > slow);
  assert.equal(cadence.sample(2, 1.5), 0);
});

test('a catch in the first ten metres preserves the five-metre checkpoint', () => {
  const state = runner();
  state.distance = 8;
  for (let i = 0; i < 24; i++) stepRunner(state, 1, 'red', 1 + i / 60, 1 / 60, false);
  assert.equal(state.distance, 5);
});

test('race placements share ties at the precision shown on result cards', () => {
  assert.equal(compareRaceResults({ score: null, distance: 28.81, caught: 10 },
    { score: null, distance: 28.82, caught: 10 }), 0);
  assert.ok(compareRaceResults({ score: null, distance: 28.81, caught: 9 },
    { score: null, distance: 28.82, caught: 10 }) < 0);
});
