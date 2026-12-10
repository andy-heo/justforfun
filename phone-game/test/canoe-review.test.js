import test from 'node:test';
import assert from 'node:assert/strict';
import {boatState,courses,drift,hazardsFor,raceScore,rules,stroke} from '../src/games/canoe/logic.js';

test('a crew keeping a moderate alternating rhythm can finish before time', () => {
  for (const course of Object.values(courses)) {
    const b = boatState(-2.7);
    const dt = 1 / 60;
    for (let f = 0; f < rules.duration * 60 && b.score === null; f++) {
      if (f % 58 === 0) stroke(b, f % 116 ? 1 : -1, 1, f*dt, true);
      if (f % 58 === 12) stroke(b, f % 116 > 58 ? -1 : 1, 2, f*dt, true);
      drift(b, f*dt, dt, course, hazardsFor(course));
    }
    assert.ok(b.score > 32 && b.score < rules.duration, JSON.stringify(b));
  }
});
test('distance ranks timeouts behind all finishers', () => {
  assert.ok(raceScore({s:45,score:null}) > raceScore({s:30,score:null}));
  assert.ok(raceScore({s:rules.length,score:82}) > raceScore({s:rules.length,score:null}));
  assert.ok(raceScore({s:rules.length,score:40}) > raceScore({s:rules.length,score:41}));
});
