import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardEntries, maskName, parseResultsBody, rankRows } from '../worker/rank.js';

test('maskName keeps first and last character', () => {
  assert.equal(maskName('김민수'), '김*수');
  assert.equal(maskName('이서'), '이*');
  assert.equal(maskName('Alex'), 'A**x');
  assert.equal(maskName('남궁민수'), '남**수');
  assert.equal(maskName('김'), '*');
  assert.equal(maskName(''), '*');
  assert.equal(maskName(null), '*');
  assert.equal(maskName('  박지훈  '), '박*훈');
  assert.equal(maskName('Alexander the Great'), 'A****t', 'long names show at most four stars');
  assert.equal(maskName('😀😀😀'), '😀*😀', 'counts characters, not UTF-16 units');
});

const row = (sub, score, at = 1) => ({ sub, name: `이름-${sub}`, picture: `https://img.example/${sub}.png`, score, at });

test('ranking: higher is better', () => {
  const ranked = rankRows([row('a', 10), row('b', 30), row('c', 20)], 'higher');
  assert.deepEqual(ranked.map((r) => [r.sub, r.rank]), [['b', 1], ['c', 2], ['a', 3]]);
});

test('ranking: lower is better', () => {
  const ranked = rankRows([row('a', 10), row('b', 30), row('c', 20)], 'lower');
  assert.deepEqual(ranked.map((r) => [r.sub, r.rank]), [['a', 1], ['c', 2], ['b', 3]]);
});

test('ranking: ties share a rank, earlier result listed first, next rank skips', () => {
  const ranked = rankRows([row('a', 5, 300), row('b', 5, 100), row('c', 9, 200), row('d', 1, 50)], 'higher');
  assert.deepEqual(ranked.map((r) => [r.sub, r.rank]), [['c', 1], ['b', 2], ['a', 2], ['d', 4]]);
});

test('board entries: members see names and pictures, guests see masks and no pictures', () => {
  const rows = [row('kim', 3), row('lee', 9)];
  rows[0].name = '김민수';
  rows[1].name = '이서';
  const member = boardEntries(rows, 'higher', { member: true, viewerSub: 'kim' });
  assert.deepEqual(member.map((e) => [e.rank, e.name, e.me]), [[1, '이서', false], [2, '김민수', true]]);
  assert.ok(member.every((e) => e.picture));
  const guest = boardEntries(rows, 'higher', { member: false, viewerSub: 'kim' });
  assert.deepEqual(guest.map((e) => [e.name, e.picture, e.me]), [['이*', null, false], ['김*수', null, false]]);
  assert.equal(JSON.stringify(guest).includes('이서'), false);
  assert.equal(JSON.stringify(guest).includes('img.example'), false);
  assert.equal('sub' in guest[0], false, 'sub never leaves the server');
});

test('board entries: top list is limited but the viewer is always shown with the real rank', () => {
  const rows = Array.from({ length: 30 }, (_, i) => row(`u${i}`, 100 - i));
  const entries = boardEntries(rows, 'higher', { member: true, viewerSub: 'u25', limit: 20 });
  assert.equal(entries.length, 21);
  assert.deepEqual(entries.at(-1).rank, 26);
  assert.equal(entries.at(-1).me, true);
  assert.equal(boardEntries(rows, 'higher', { member: true, viewerSub: null, limit: 20 }).length, 20);
});

const valid = () => ({ game: 'rudolph', variant: 'default', better: 'higher', results: [{ pad: 1, score: 12.5 }] });

test('results body validation', () => {
  assert.deepEqual(parseResultsBody(valid()), valid());
  assert.equal(parseResultsBody({ ...valid(), variant: undefined }).variant, 'default');
  assert.equal(parseResultsBody({ ...valid(), better: 'lower' }).better, 'lower');
  const bad = [
    null, 'x', [], {},
    { ...valid(), game: 'UPPER' }, { ...valid(), game: 'a'.repeat(25) }, { ...valid(), game: 'a b' }, { ...valid(), game: '' },
    { ...valid(), variant: 'v'.repeat(41) }, { ...valid(), variant: 5 }, { ...valid(), variant: 'a\nb' },
    { ...valid(), better: 'best' }, { ...valid(), better: undefined },
    { ...valid(), results: 'x' }, { ...valid(), results: [] },
    { ...valid(), results: [1, 2, 3, 4, 1].map((pad) => ({ pad, score: 1 })) },
    { ...valid(), results: [{ pad: 1, score: 1 }, { pad: 1, score: 2 }] },
    { ...valid(), results: [{ pad: 0, score: 1 }] }, { ...valid(), results: [{ pad: 5, score: 1 }] },
    { ...valid(), results: [{ pad: 1.5, score: 1 }] }, { ...valid(), results: [{ pad: '1', score: 1 }] },
    { ...valid(), results: [{ pad: 1, score: NaN }] }, { ...valid(), results: [{ pad: 1, score: Infinity }] },
    { ...valid(), results: [{ pad: 1, score: '3' }] }, { ...valid(), results: [{ pad: 1, score: 1e10 }] },
    { ...valid(), results: [null] }
  ];
  for (const body of bad) assert.equal(parseResultsBody(body), null, JSON.stringify(body)?.slice(0, 70));
  assert.equal(parseResultsBody({ ...valid(), variant: 'v'.repeat(40), game: 'a-1'.repeat(8) }) !== null, true, 'limits are inclusive');
  assert.equal(parseResultsBody({ ...valid(), results: [1, 2, 3, 4].map((pad) => ({ pad, score: -pad })) }).results.length, 4);
});
