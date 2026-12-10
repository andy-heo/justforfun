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
  const expected = { team: null, winnerHeadline: null, rows: rankRoundResults(players, personal, 'higher') };
  assert.deepEqual(finishRound(players, personal, 'higher'), expected);
  const valid = { outcome: 'clear', headline: '작전 성공', score: 360, grade: 'A' };
  for (const invalid of [{ outcome: 'win' }, { headline: '가'.repeat(41) }, { headline: '줄\n바꿈' },
    { score: Infinity }, { score: '360' }, { grade: 'ABCDE' }]) {
    assert.deepEqual(finishRound(players, personal, 'higher', { team: { ...valid, ...invalid } }), expected);
  }
});

test('a crew headline keeps both crew members at the same place and reaches room history', () => {
  const crew = [...players, { id: 3, slot: 3 }, { id: 4, slot: 4 }];
  const scores = [
    { playerId: 1, score: 110, place: 2 }, { playerId: 2, score: 250, place: 1 },
    { playerId: 3, score: 110, place: 2 }, { playerId: 4, score: 250, place: 1 }
  ];
  const headline = '하늘 · 노을 팀이 이겼어요!';
  const { winnerHeadline, rows } = finishRound(crew, scores, 'higher', { winnerHeadline: ` ${headline} ` });
  assert.equal(winnerHeadline, headline);
  assert.deepEqual(roundWinners(rows).map(({ playerId }) => playerId), [2, 4]);
  assert.deepEqual(rows.map(rankText), ['공동 1위', '공동 1위', '공동 2위', '공동 2위']);
  const round = { game: '카누 젓기', winner: '하늘 · 노을', winnerHeadline, score: '250점' };
  assert.equal(roomRoundText(round), `${headline} · 250점`);
  assert.equal(roomRoundText(sharedRoomRounds([round])[0]), `${headline} · 250점`);
});

test('a winner headline must be short single-line text, with a competitive winner and no team verdict', () => {
  const headline = '하늘 · 노을 팀이 이겼어요!';
  for (const invalid of [null, 1, ' ', '두\n줄', '두\u2028줄', '이름\u0000', '🛶'.repeat(41)]) {
    assert.equal(finishRound(players, personal, 'higher', { winnerHeadline: invalid }).winnerHeadline, null);
  }
  const longHeadline = '🛶'.repeat(40);
  assert.equal(finishRound(players, personal, 'higher', { winnerHeadline: longHeadline }).winnerHeadline, longHeadline);
  assert.equal(finishRound([players[1]], personal, 'higher', { winnerHeadline: headline }).winnerHeadline, null);
  const noScores = personal.map((row) => ({ ...row, score: null }));
  assert.equal(finishRound(players, noScores, 'higher', { winnerHeadline: headline }).winnerHeadline, null);
  const team = { outcome: 'clear', headline: '작전 성공!', score: 360, grade: 'A' };
  const outcome = finishRound(players, personal, 'higher', { team, winnerHeadline: headline });
  assert.equal(outcome.winnerHeadline, null);
  assert.equal(roomRoundText({ team: outcome.team, score: '360점' }), '작전 성공! · 360점 · A');
});
