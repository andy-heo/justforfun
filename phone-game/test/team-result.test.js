import assert from 'node:assert/strict';
import { test } from 'node:test';
import { finishRound } from '../src/platform/team-result.js';
import { rankRoundResults, rankText, roomRoundText, roundWinners, sharedRoomRounds } from '../src/platform/room-history.js';

const players = [{ id: 1, slot: 1 }, { id: 2, slot: 2 }];
const personal = [
  { playerId: 1, score: 110, place: 2, recap: '구조 3회' },
  { playerId: 2, score: 250, place: 1, recap: '명중 12회' }
];

test('team clear replaces the podium with a team verdict and keeps personal scores', () => {
  const verdict = { outcome: 'clear', headline: '작전 성공!', score: 360, grade: 'A' };
  const { team, rows } = finishRound(players, personal, 'higher', { team: verdict });
  assert.deepEqual(team, verdict);
  assert.deepEqual(rows.map(({ playerId, score, recap }) => [playerId, score, recap]),
    [[1, 110, '구조 3회'], [2, 250, '명중 12회']]);
  assert.deepEqual(rows.map(rankText), ['', '']);
  assert.deepEqual(roundWinners(rows), []);
  const [history] = sharedRoomRounds([{ game: '타워 브리치', team, score: '360점' }]);
  assert.deepEqual(history.team, verdict);
  assert.equal(roomRoundText(history), '작전 성공! · 360점 · A');
});

test('a failed team round may carry a team score without a grade', () => {
  const verdict = { outcome: 'failed', headline: '작전 실패', score: 0, grade: null };
  const { team, rows } = finishRound(players, personal, 'higher', { team: verdict });
  assert.deepEqual(team, verdict);
  assert.deepEqual(roundWinners(rows), []);
});

test('a team verdict still appears when no personal scores were recorded', () => {
  const verdict = { outcome: 'stopped', headline: '작전 중단', score: null, grade: null };
  const scores = personal.map((row) => ({ ...row, score: null }));
  const { team, rows } = finishRound(players, scores, 'higher', { team: verdict });
  assert.deepEqual(team, verdict);
  assert.equal(rows.length, 2);
  assert(rows.every(({ score, place }) => score === null && place === null));
  assert.deepEqual(rows.map(rankText), ['', '']);
});

test('omitted and invalid team descriptors keep individual standings', () => {
  const expected = { team: null, rows: rankRoundResults(players, personal, 'higher') };
  assert.deepEqual(finishRound(players, personal, 'higher'), expected);
  const valid = { outcome: 'clear', headline: '작전 성공', score: 360, grade: 'A' };
  for (const invalid of [{ outcome: 'win' }, { headline: '가'.repeat(41) }, { headline: '줄\n바꿈' },
    { score: Infinity }, { score: '360' }, { grade: 'ABCDE' }]) {
    assert.deepEqual(finishRound(players, personal, 'higher', { team: { ...valid, ...invalid } }), expected);
  }
});
