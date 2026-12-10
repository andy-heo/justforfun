import assert from 'node:assert/strict';
import test from 'node:test';
import { parTone, scoreStandingText, scoreText, variantChoices } from '../src/platform/record-format.js';

test('score units distinguish laps, survival and points', () => {
  assert.equal(scoreText(125678, { unit: 'ms', better: 'lower' }), '2:05.68');
  assert.equal(scoreText(59.999, { unit: 's', better: 'lower' }), '1:00.00');
  assert.equal(scoreText(9.423, { unit: 's', better: 'higher' }), '9.42초');
  assert.equal(scoreText(1234, { unit: 'pts', better: 'higher' }), '1,234점');
  assert.equal(scoreText(0, { unit: 'pts', better: 'higher' }), '0점');
  assert.equal(scoreText(null, { unit: 's', better: 'lower' }), '기록 없음');
});

test('par scores use signed whole strokes and a tone based on the displayed value', () => {
  const par = { unit: 'par', better: 'lower' };
  for (const [score, expected, tone] of [
    [-2, '−2', 'under'],
    [0, 'E', 'even'],
    [12, '+12', 'over'],
    [-1.86, '−2', 'under'],
    [-0.1, 'E', 'even'],
    [11.75, '+12', 'over'],
    [null, '기록 없음', null]
  ]) {
    assert.equal(scoreText(score, par), expected);
    assert.equal(parTone(score, par), tone);
  }
  assert.equal(scoreStandingText('3위', 12, par), '3위 · +12');
  assert.equal(parTone(12, { unit: 'pts' }), null);
});

test('variant labels use the names of the options that partition records', () => {
  const game = {
    options: [
      { id: 'song', choices: [{ id: 'song-a', name: '첫 곡' }, { id: 'song-b', name: '둘째 곡' }] },
      { id: 'difficulty', choices: [{ id: 'normal', name: '보통' }, { id: 'hard', name: '어려움' }] }
    ],
    variant: ({ song }) => song
  };
  assert.deepEqual([...variantChoices(game, { song: 'song-a', difficulty: 'normal' })], [
    ['song-a', '첫 곡'], ['song-b', '둘째 곡']
  ]);
  assert.equal(variantChoices({ ...game, variant: () => 'default' }, {}).get('default'), '기본 기록');
});
