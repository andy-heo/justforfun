import test from 'node:test';
import assert from 'node:assert/strict';
import { ClockEstimator } from '../src/games/jumprope/clock.js';
import { teamResult, judgeJump, nextBeat, ropeProgress, scoreBeat } from '../src/games/jumprope/logic.js';
import { Impulse } from '../src/games/logroll/impulse.js';
import { rules } from '../src/games/jumprope/logic.js';

test('짧은 왕복 샘플을 써서 폰에서 뛴 시각을 맞춰요', () => {
  const clock = new ClockEstimator();
  clock.add(28, 122.100, 28.19);
  clock.add(29, 123.015, 29.030);
  clock.add(29.5, 123.511, 29.520);
  const hostTime = clock.hostTime(30);
  assert.ok(Math.abs(hostTime - 124) < .002);
  assert.equal(judgeJump([hostTime], 124.1), 'clean');
  assert.equal(judgeJump([hostTime - .22], 124.1), 'early');
  assert.equal(judgeJump([hostTime + .21], 124.1), 'late');
  assert.equal(judgeJump([], 124.1), 'miss');
});

test('함께 성공하면 기록을 올리고, 걸려도 최고 기록을 남겨요', () => {
  const state = { streak: 0, best: 0 };
  assert.equal(scoreBeat(state, ['clean','clean']), true);
  assert.equal(scoreBeat(state, ['clean','late']), false);
  assert.deepEqual(state, { streak: 0, best: 1 });
  for (const index of [0,5,8,11]) {
    const b = nextBeat(24,index);
    assert.ok(b.at > 24);
    assert.equal(ropeProgress(b.at,b),1);
  }
});

test('그립을 고치는 짧은 흔들림이나 천천히 돌리기는 무시해요', () => {
  const d = new Impulse();
  const trace = [9.8,9.8,14.1,9.8,9.75,10.1,9.81];
  assert.ok(trace.every((z,i) => !d.sample([0,0,z],i/60,rules.flick)));
  for (let i=0;i<120;i++) {
    const a=i*.008;
    assert.equal(d.sample([9.8*Math.sin(a),9.8*Math.cos(a),0],1+i/60,rules.flick),false);
  }
});

test('team results distinguish finishing, falling short and a host stop', () => {
  assert.deepEqual(teamResult(12, true), { outcome: 'clear', headline: '팀 기록을 세웠어요!', score: 12, grade: '★★' });
  assert.deepEqual(teamResult(0, true), { outcome: 'failed', headline: '다시 박자를 맞춰요', score: 0, grade: null });
  assert.equal(teamResult(12, false).outcome, 'stopped');
});
