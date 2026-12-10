import test from 'node:test';
import assert from 'node:assert/strict';
import { Impulse } from '../src/games/logroll/impulse.js';
import { rules, boatState, crews, drift, paddleSide, stroke } from '../src/games/canoe/logic.js';

test('홀수는 혼자 타고, 다른 친구가 반대쪽을 맞춰 저으면 빨라져요', () => {
  assert.deepEqual(crews([1,2,3]), [[1,2],[3]]);
  const b = boatState(0);
  assert.equal(stroke(b,-1,'a',1,true), false);
  assert.equal(stroke(b,1,'b',1.22,true), true);
  const unpaired = boatState(0);
  stroke(unpaired,-1,'a',1,true);
  stroke(unpaired,-1,'b',1.22,true);
  assert.ok(b.velocity > unpaired.velocity);
  assert.equal(b.combos, 1);
  assert.equal(stroke(b,1,'b',1.5,true), false);
});

test('같은 쪽만 저으면 돌아가고, 보정된 좌우는 요에 흔들리지 않아요', () => {
  const b = boatState(0);
  for (let i=0; i<120; i++) {
    if (i % 30 === 0) stroke(b,1,'a',i/60,false);
    drift(b,i/60,1/60);
  }
  assert.ok(b.yaw > .3 && b.x > .2);
  assert.equal(paddleSide([55,-20,-90],[90,0,-90]), -1);
});

test('아래로 빠르게 저을 때만 횟수를 세요', () => {
  const d = new Impulse();
  let strokes = 0;
  for (let i=0; i<120; i++) {
    const shake = 9.8 + Math.sin(i*.23)*1.45;
    strokes += Number(d.sample([0,0,shake],i/60,rules.stroke));
  }
  assert.equal(strokes, 0);
  const trace = [9.8,9.8,5.4,4.8,5.3,6.2,9.7,11,10,9.8];
  assert.equal(trace.filter((z,i) => d.sample([0,0,z],2+i/60,rules.stroke)).length, 1);
});
