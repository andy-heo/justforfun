import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comparePersonalBest, countedRoomRoundText, groupRoomRounds, partialResult, phoneResultHeadline, rankRoundResults, rankText, roomLeader, roomRoundText, roundWinners, sharedRoomRounds, soloScoredResult } from '../src/platform/room-history.js';
import { personalBestScope } from '../worker/session.js';

test('a lone ranked player has a result rather than a win', () => {
  const solo = { rank: 1, score: 20, place: 6 };
  assert.deepEqual(roundWinners([solo]), []);
  assert.deepEqual(roundWinners([solo, { score: null }]), []);
  assert.equal(rankText(solo), '6위');
  assert.equal(rankText({ ...solo, place: null }), '');
  assert.deepEqual(roundWinners([solo, { rank: 2, score: 10 }]), [solo]);
  assert.equal(rankText({ rank: 1, tied: true, competitive: true }), '공동 1위');
});

test('a solo early finish keeps the official standing and lap progress without declaring a winner', () => {
  const players = [{ id: 1, slot: 1 }];
  const rows = rankRoundResults(players, [
    { playerId: 1, score: null, place: 12, recap: '12대 중 12위 · 0.42 / 3 바퀴' }
  ], 'lower');
  assert.deepEqual(partialResult(rows[0]), { headline: '12대 중 12위', recap: '0.42 / 3 바퀴' });
  assert.deepEqual(roundWinners(rows), []);
  assert.deepEqual(partialResult({ ...rows[0], recap: '12위 · 1 / 3 바퀴' }),
    { headline: '12위', recap: '1 / 3 바퀴' });
  assert.deepEqual(partialResult({ score: null, recap: '출발 전에 마쳤어요 · 연습 주행' }),
    { headline: '출발 전에 마쳤어요', recap: '연습 주행' });
  assert.equal(partialResult({ score: null, detail: '출발 전 종료' }), null);
  assert.equal(partialResult({ ...rows[0], score: 0 }), null);
});

test('solo records lead with a formatted score and keep a meaningful finish among AI opponents', () => {
  assert.deepEqual(soloScoredResult({ score: 113, place: 1 }, { unit: 'pts' }), { headline: '113점', rank: '' });
  assert.deepEqual(soloScoredResult({ score: 0, place: 1 }, { unit: 'par' }), { headline: 'E', rank: '' });
  assert.deepEqual(soloScoredResult({ score: 60750, place: 12 }, { unit: 'ms' }), { headline: '1:00.75', rank: '12위' });
  assert.equal(soloScoredResult({ score: null, place: 12 }, { unit: 'ms' }), null);
});

test('phone results lead with place and formatted score across units', () => {
  const row = { competitive: true, rank: 2, place: 2 };
  for (const [unit, better, score, expected] of [
    ['pts', 'higher', 222, '2위 · 222점'], ['ms', 'lower', 59983, '2위 · 0:59.98'],
    ['s', 'higher', 22.45, '2위 · 22.45초'], ['s', 'lower', 59.983, '2위 · 0:59.98'],
    ['par', 'lower', 11, '2위 · +11'], ['', 'higher', 50, '2위 · 50']
  ]) assert.equal(phoneResultHeadline({ ...row, score }, { unit, better }), expected);
  assert.equal(phoneResultHeadline({ ...row, rank: 1, tied: true, score: 250 }, { unit: 'pts' },
    { winnerHeadline: '하늘 팀이 이겼어요!' }), '하늘 팀이 이겼어요!');
  assert.equal(phoneResultHeadline({ score: 250 }, { unit: 'pts' }, { team: { headline: '작전 성공!' } }), '작전 성공!');
});

test('a placed partial finish leads with the rank and first recap segment', () => {
  const format = { unit: 's', better: 'lower' };
  assert.equal(phoneResultHeadline({ score: null, place: 12, recap: '12대 중 12위 · 2바퀴 중 0.2바퀴 · 코스 이탈 +1초' }, format),
    '12대 중 12위 · 2바퀴 중 0.2바퀴');
  assert.equal(phoneResultHeadline({ score: 47.93, place: 12 }, format, { solo: true }), '0:47.93 · 12위');
  assert.equal(phoneResultHeadline({ score: null }, format), '이번에는 기록이 없어요');
  assert.equal(phoneResultHeadline(null, format), '다음 판에 함께해요');
});

test('room history counts only adjacent identical displayed lines and preserves counts for phones', () => {
  const breach = { game: '타워 브리치', gameId: 'breach', team: { headline: '작전 실패' }, score: '0점' };
  const bowling = { game: '미드나이트 볼링', gameId: 'bowling', holder: '하늘', score: '113점' };
  const history = [...Array(19).fill(breach), bowling, breach, { ...breach, score: '750점' }];
  const expected = ['작전 실패 · 0점 ×19', '하늘 · 113점', '작전 실패 · 0점', '작전 실패 · 750점'];
  assert.deepEqual(groupRoomRounds(history).map(countedRoomRoundText), expected);
  assert.deepEqual(groupRoomRounds(sharedRoomRounds(history)).map(countedRoomRoundText), expected);
  assert.equal(history.length, 22);
});

test('Bowling’s explicit placements break a score tie in the shared result', () => {
  const players = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const results = rankRoundResults(players, [
    { playerId: 1, score: 148, place: 2 },
    { playerId: 2, score: 148, place: 1 },
    { playerId: 3, score: 121, place: 3 }
  ], 'higher');
  assert.deepEqual(results.map(({ playerId, rank }) => [playerId, rank]), [[2, 1], [1, 2], [3, 3]]);
  assert.deepEqual(roundWinners(results).map(({ playerId }) => playerId), [2]);
  assert.deepEqual(results.map(rankText), ['1위', '2위', '3위']);
});

test('Golf uses countback places without changing equal par scores', () => {
  const players = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const results = rankRoundResults(players, [
    { playerId: 1, score: -2, place: 2 },
    { playerId: 2, score: -2, place: 1 },
    { playerId: 3, score: 12, place: 3 }
  ], 'lower');
  assert.deepEqual(results.map(({ playerId, score, rank }) => [playerId, score, rank]),
    [[2, -2, 1], [1, -2, 2], [3, 12, 3]]);
  assert.deepEqual(roundWinners(results).map(({ playerId }) => playerId), [2]);
  assert.deepEqual(results.map(rankText), ['1위', '2위', '3위']);
});

test('a partial Golf row follows scored rows and keeps an explicit place without a par total', () => {
  const players = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  const results = rankRoundResults(players, [
    { playerId: 1, score: 12 },
    { playerId: 2, score: null, place: 4 },
    { playerId: 3, score: 0 },
    { playerId: 4, score: -2 }
  ], 'lower');
  assert.deepEqual(results.map(({ playerId, score }) => [playerId, score]), [[4, -2], [3, 0], [1, 12], [2, null]]);
  assert.equal(rankText(results.at(-1)), '4위');
  assert.equal(results.at(-1).rank, null);
});

test('Golf room history displays par and chooses the best result by its numeric score', () => {
  const golf = { id: 'golf', score: { unit: 'par', better: 'lower' } };
  const base = { game: '솔바람 골프', gameId: golf.id, variant: 'pine-bay-3' };
  const rounds = [
    { ...base, holder: '구름', scoreValue: 12, score: '12' },
    { ...base, holder: '노을', scoreValue: -2, score: '-2' }
  ];
  assert.equal(roomLeader(rounds, golf, base.variant), rounds[1]);
  assert.equal(roomRoundText(rounds[0], golf.score), '구름 · +12');
  assert.deepEqual(sharedRoomRounds(rounds, () => golf.score).map((row) => row.score), ['+12', '−2']);
});

test('results rank by score when places are omitted and keep partial finishes unranked', () => {
  const players = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  const results = rankRoundResults(players, [
    { playerId: 1, score: 32, detail: '1위 · 예선 순위' },
    { playerId: 2, score: 27 },
    { playerId: 3, score: 27 },
    { playerId: 4, score: null, place: 4 }
  ], 'lower');
  assert.deepEqual(results.map(({ playerId }) => playerId), [2, 3, 1, 4]);
  assert.deepEqual(results.map(rankText), ['공동 1위', '공동 1위', '3위', '4위']);
  assert.equal(results.at(-1).rank, null);
});

test('explicit ties reserve their places and unplaced results fill the rest by score', () => {
  const players = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  const results = rankRoundResults(players, [
    { playerId: 1, score: 210 },
    { playerId: 2, score: 190, place: 1 },
    { playerId: 3, score: 170, place: 1 },
    { playerId: 4, score: 185 }
  ], 'higher');
  assert.deepEqual(results.map(({ playerId, rank }) => [playerId, rank]), [[2, 1], [3, 1], [1, 3], [4, 4]]);
  assert.deepEqual(roundWinners(results).map(({ playerId }) => playerId), [2, 3]);
});

test('unfinished placements sort all unscored results without declaring a winner', () => {
  const players = [1, 2, 3, 4].map((id) => ({ id, slot: id }));
  const rows = rankRoundResults(players, [12, 11, 1, 3].map((place, i) => ({
    playerId: i + 1, score: null, place
  })), 'lower');
  assert.deepEqual(rows.map(({ playerId }) => playerId), [3, 4, 2, 1]);
  assert.deepEqual(rows.map(rankText), ['1위', '3위', '11위', '12위']);
  assert.deepEqual(roundWinners(rows), []);
});

test('scored results lead, followed by unscored placements and then players without a place', () => {
  const players = [1, 2, 3, 4].map((id) => ({ id, slot: id }));
  const rows = rankRoundResults(players, [
    { playerId: 1, score: null, place: 4 },
    { playerId: 2, score: 32 },
    { playerId: 3, score: null },
    { playerId: 4, score: null, place: 2 }
  ], 'higher');
  assert.deepEqual(rows.map(({ playerId }) => playerId), [2, 4, 1, 3]);
  assert.deepEqual(rows.map(rankText), ['', '2위', '4위', '']);
});

test('unscored results with no place keep their slot order and show no rank', () => {
  const players = [{ id: 1, slot: 3 }, { id: 2, slot: 2 }, { id: 3, slot: 1 }];
  const rows = rankRoundResults(players, [], 'higher');
  assert.deepEqual(rows.map(({ playerId }) => playerId), [3, 2, 1]);
  assert.deepEqual(rows.map(rankText), ['', '', '']);
});

test('personal scores belong to the tab, account and variant, and compare to the previous best', () => {
  const storage = new Map([['quest-best:rudolph:default', JSON.stringify({ best: 210 })]]);
  globalThis.localStorage = { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) };
  const game = { id: 'rudolph', score: { better: 'higher' } };
  const score = (tab, account, run, value, variant = 'default') => comparePersonalBest(game, variant, run, value, { tab, account });
  assert.deepEqual(score('one', null, 'a', 3), { previous: null, improved: true });
  assert.deepEqual(score('one', null, 'b', 6), { previous: 3, improved: true });
  assert.deepEqual(score('one', null, 'b', 6), { previous: 3, improved: true });
  assert.deepEqual(score('two', null, 'c', 2), { previous: null, improved: true });
  assert.deepEqual(score('one', 'account-a', 'c', 2), { previous: null, improved: true });
  assert.deepEqual(score('one', 'account-b', 'c', 2), { previous: null, improved: true });
  assert.deepEqual(score('one', null, 'c', 2, 'hard'), { previous: null, improved: true });
  assert.equal(score(undefined, null, 'a', 1), null);
});

test('the opaque account scope is stable only for the same account and tab', async () => {
  const secret = 'test-session-secret';
  const first = await personalBestScope(secret, 'tab-one', 'actual-subject');
  assert.match(first, /^[\w-]{43}$/);
  assert.equal(first, await personalBestScope(secret, 'tab-one', 'actual-subject'));
  assert.notEqual(first, await personalBestScope(secret, 'tab-two', 'actual-subject'));
  assert.notEqual(first, await personalBestScope(secret, 'tab-one', 'other-subject'));
});

test('the host shares room results without controller identities or personal bests', () => {
  assert.deepEqual(sharedRoomRounds([{
    game: 'Kart', gameId: 'drive', winner: '민준', holder: '민준', score: '0:59.37',
    winnerKey: 'private-tab-id', best: 56, bestScope: 'private-account-scope', scoreValue: 59.37
  }]), [{
    game: 'Kart', gameId: 'drive', winner: '민준', holder: '민준', score: '0:59.37'
  }]);
});
