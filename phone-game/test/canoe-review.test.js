import test from 'node:test';
import assert from 'node:assert/strict';
import {boatState,compareBoats,courses,drift,hazardsFor,raceScore,rules,stroke} from '../src/games/canoe/logic.js';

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

test('rock contact separates the occupied hull even during impact cooldown', () => {
  const boat = boatState(0);
  boat.s = 16;
  boat.hitAt = 1;
  assert.equal(drift(boat, 1.05, 1 / 60, courses.river, [[16, 0]]), false);
  assert.ok(Math.abs(boat.x) >= 1.66);
});

test('crew place uses finish order even when two leaderboard scores round to the same number', () => {
  const first = { s: rules.length, score: 40.123 };
  const second = { s: rules.length, score: 40.139 };
  assert.equal(raceScore(first), raceScore(second));
  assert.ok(compareBoats(first, second) < 0);
  assert.ok(compareBoats(second, {s: rules.length, score: null}) < 0);
});
