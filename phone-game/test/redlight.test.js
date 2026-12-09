import test from 'node:test';
import assert from 'node:assert/strict';
import { Motion, runner, stepRunner } from '../src/games/redlight/logic.js';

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
