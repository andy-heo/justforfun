import assert from 'node:assert/strict';
import test from 'node:test';
import { upVector } from '../src/shared/steering.js';
import { bladeSample, detectSlash, guardAngle, lineAngle, newDetector, quantize, slashThreshold } from '../src/games/duel/motion.js';
import { blockedBy, dodge, holdGuard, leagueOrder, leaguePoints, leagueTiebreak, makeRound, modeFor, points, scheduleRounds, stats, stepRound, swing } from '../src/games/duel/match.js';

test('tied league scores use wins, counters, clean hits and then original room order', () => {
  const a = { stats: { ...stats(), wins: 2, hits: 3, counters: 1 } };
  const b = { stats: { ...stats(), wins: 2, hits: 5 } };
  assert.deepEqual([b, a].sort(leagueOrder), [a, b]);
  assert.deepEqual(leagueTiebreak([a, b]), { points: 6, metric: 'counters', winnerValue: 1, runnerValue: 0 });
  b.stats.counters = 1;
  assert.equal(leagueTiebreak([b, a]).metric, 'hits');
  b.stats.hits = 3;
  assert.equal(leagueTiebreak([b, a].sort(leagueOrder)).metric, 'seat');
  b.stats.wins = 1;
  assert.equal(leagueTiebreak([a, b]), null);
  b.predictions = 3;
  assert.equal(leagueTiebreak([a, b]).metric, 'wins');
});

function trace(samples) {
  let state = newDetector();
  return samples.flatMap(([o, r], index) => {
    const result = detectSlash(state, bladeSample({ o, r }), index * 16);
    state = result.state;
    return result.slash ? [result.slash.line] : [];
  });
}

test('가로, 세로, 대각선의 칼끝 방향을 중력으로 읽어요', () => {
  const rates = [8, 35, 89, 142, 211, 190, 127, 65, 22, 5];
  for (const [line, [vertical, lateral]] of [[0, [0, 1]], [2, [1, 0]], [1, [1, 1]], [3, [1, -1]]]) {
    for (const direction of [-1, 1]) {
      assert.deepEqual(trace(rates.map((speed, i) => {
        const orientation = [i * 39 % 360, 5 + i * .54, -77 + i * .65];
        const [x, , z] = upVector(orientation[1], orientation[2]);
        const scale = speed * direction / Math.hypot(x, z);
        return [orientation, [(-x * vertical - z * lateral) * scale, (z * vertical - x * lateral) * scale, 0]];
      })), [line]);
    }
  }
});

test('걷기, 자세 바꾸기, 손잡이 돌리기와 한 샘플 튐을 무시해요', () => {
  const orientation = [0, 15, -85];
  assert.deepEqual(trace(Array.from({ length: 150 }, (_, i) => [
    orientation, [32 * Math.sin(i / 8), 24 * Math.cos(i / 5), 15]
  ])), []);
  assert.deepEqual(trace(Array.from({ length: 50 }, (_, i) => [
    [i * 3, 12 + i, -78], [39, 29, 55]
  ])), []);
  assert.deepEqual(trace(Array.from({ length: 12 }, (_, i) => [orientation, [i === 5 ? 245 : 18, 12, 0]])), []);
  assert.deepEqual(trace(Array.from({ length: 20 }, () => [orientation, [17, 20, 272]])), []);
});

test('가드는 방위각이 달라져도 같고 보정으로 감도를 정해요', () => {
  assert.equal(guardAngle([2, 30, -76]), guardAngle([275, 30, -76]));
  assert.equal(quantize(guardAngle([271, 0, -88])), 0);
  assert.equal(quantize(guardAngle([15, 85, 0])), 2);
  assert.equal(guardAngle([62, 0, 0]), null);
  assert.equal(slashThreshold(12, [205, 187]), .55 * 187);
  assert.equal(slashThreshold(12, [110, 87]), 80);
  assert.equal(slashThreshold(65, [203, 277]), 160);
});

const roster = () => [1, 2].map(id => ({ id, stats: stats() }));
test('직각 가드는 공격을 막고 반격에는 밀려나요', () => {
  const round = makeRound(roster());
  const [a, b] = round.fighters;
  assert.equal(blockedBy(lineAngle(0), 2), true);
  assert.equal(blockedBy(lineAngle(0), 0), false);
  holdGuard(b, lineAngle(0), round.time);
  assert.equal(swing(round, a, 2), true);
  stepRound(round, .2, kind => assert.equal(kind, 'block'));
  assert.equal(b.depth, 1.1);
  assert.equal(swing(round, a, 0), false);
  assert.equal(swing(round, b, 0), true);
  stepRound(round, .2, kind => assert.equal(kind, 'counter'));
  assert.equal(b.entry.stats.hits, 1);
});

test('가드를 오래 잡으면 강타로 막는 상대를 물에 빠뜨려요', () => {
  const round = makeRound(roster());
  const [a, b] = round.fighters;
  holdGuard(a, lineAngle(0), round.time);
  holdGuard(b, lineAngle(0), round.time);
  b.depth = 4.2;
  stepRound(round, .8, assert.fail);
  swing(round, a, 2);
  stepRound(round, .2, assert.fail);
  stepRound(round, .3, kind => assert.equal(kind, 'power'));
  assert.equal(round.winner, a);
  assert.equal(round.ringout, true);
  assert.ok(points(a.entry.stats) > 108);
  stepRound(round, 30, assert.fail);
  assert.equal(a.entry.stats.wins, 1);
});

test('입력이 없을 때도 시간 제한으로 라운드가 끝나요', () => {
  const round = makeRound(roster());
  stepRound(round, 24, assert.fail);
  assert.ok(round.winner);
  assert.equal(round.ringout, false);
  assert.deepEqual([1, 2, 3, 4].map(modeFor), ['solo', 'duel', 'ladder', 'ladder']);
});

test('회피 시간에는 공격이 빗나가고 회피를 연속으로 쓸 수 없어요', () => {
  const round = makeRound(roster());
  const [a, b] = round.fighters;
  assert.equal(dodge(round, b), true);
  assert.equal(dodge(round, b), false);
  assert.equal(b.stamina, 71);
  swing(round, a, 0);
  stepRound(round, .2, kind => assert.equal(kind, 'miss'));
  assert.equal(b.depth, 1.1);
  assert.equal(a.entry.stats.hits, 0);
  assert.ok(a.vulnerable > round.time);
});

test('안전선, 파도, 흔들배가 서로 다른 방식으로 거리를 바꿔요', () => {
  const narrow = makeRound(roster(), 1);
  narrow.fighters[1].depth = 4.8;
  stepRound(narrow, 8, assert.fail);
  assert.equal(narrow.winner, narrow.fighters[0]);
  assert.equal(narrow.ringout, true);
  const surf = makeRound(roster(), 2);
  const [a, b] = surf.fighters;
  holdGuard(b, 0, 0);
  stepRound(surf, 6, assert.fail);
  assert.ok(a.depth > b.depth);
  const rocking = makeRound(roster(), 3);
  rocking.fighters[0].depth = 4;
  stepRound(rocking, 1, assert.fail);
  assert.ok(rocking.fighters[0].depth > 4);
  assert.ok(rocking.tilt > 0);
});

test('파쇄형은 균형형보다 느리지만 더 멀리 밀어요', () => {
  const base = makeRound(roster());
  const weighted = makeRound(roster());
  weighted.fighters[0].entry.kit = 1;
  for (const round of [base, weighted]) swing(round, round.fighters[0], 0);
  assert.ok(weighted.fighters[0].attack.impact > base.fighters[0].attack.impact);
  for (const round of [base, weighted]) stepRound(round, .25, () => {});
  assert.ok(weighted.fighters[1].depth > base.fighters[1].depth);
});

test('네 명이 서로 한 번씩 만나고 첫 두 판에 모두 참가해요', () => {
  const players = Array.from({ length: 4 }, (_, id) => ({ id }));
  const rounds = scheduleRounds(players);
  assert.equal(rounds.length, 6);
  assert.equal(new Set(rounds.map(pair => pair.map(player => player.id).join(':'))).size, 6);
  assert.equal(new Set(rounds.slice(0, 2).flat()).size, 4);
  assert.deepEqual(players.map(player => rounds.filter(pair => pair.includes(player)).length), [3, 3, 3, 3]);
  assert.equal(scheduleRounds(players.slice(0, 3)).length, 3);
});

test('승점으로 최종 순위를 정하고 동점에서는 승수와 유효타를 확인해요', () => {
  const a = { stats: { wins: 1, hits: 5 }, predictions: 2 };
  const b = { stats: { wins: 2, hits: 3 }, predictions: 0 };
  assert.equal(leaguePoints(a), 5);
  assert.deepEqual([a, b].sort(leagueOrder), [b, a]);
  a.predictions = 3;
  assert.deepEqual([a, b].sort(leagueOrder), [b, a]);
});
