import test from 'node:test';
import assert from 'node:assert/strict';
import { Impulse } from '../src/games/logroll/impulse.js';
import { balancer, stepBalance, tilt, rules } from '../src/games/logroll/logic.js';

test('가만히 걷거나 천천히 기울이면 뛰지 않아요', () => {
  const motion = new Impulse();
  for (let i = 0; i < 150; i++) {
    const a = i * .005;
    assert.equal(motion.sample([Math.sin(a)*9.8, 0, Math.cos(a)*9.8 + Math.sin(i*.2)*1.1], i / 60, rules.hop), false);
  }
});

test('가볍고 빠른 위 움직임을 한 번 받아요', () => {
  const motion = new Impulse();
  const trace = [9.8, 9.8, 13.6, 14.3, 13.9, 11.4, 9.7, 8, 8, 9.8];
  assert.equal(trace.filter((z,i) => motion.sample([0,0,z], i/60,rules.hop)).length, 1);
});

test('자세만으로 기울기를 읽어요. 오래 놓치면 물에 빠져요', () => {
  assert.equal(tilt([230,0,-90]), tilt([0,0,-90]));
  const safe = balancer();
  const out = balancer();
  for (let i=0;i<180;i++) {
    stepBalance(safe, -.8, .8, 1/60, i/60);
    stepBalance(out, 0, .8, 1/60, i/60);
  }
  assert.equal(safe.score, null);
  assert.ok(out.score > 0);
});
