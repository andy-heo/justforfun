import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChart, INSTRUMENTS } from '../src/games/orchestra/chart.js';
import { beamGroups, buildNotation, scorePages, treblePitch } from '../src/games/orchestra/engraving.js';
import { parseScore } from '../src/games/orchestra/notation.js';
import { DIFFICULTIES, SONGS } from '../src/games/orchestra/songs.js';

test('높은음자리표에서 같은 소리라도 음 이름에 따라 자리가 달라요', () => {
  assert.equal(treblePitch(60).step, -2); // 가운데 도
  assert.equal(treblePitch(64).step, 0); // 아래 첫 줄 미
  assert.equal(treblePitch(65).step, 1); // 첫 칸 파
  assert.equal(treblePitch(67).step, 2); // 둘째 줄 솔
  assert.equal(treblePitch(77).step, 8); // 맨 위 줄 파
  assert.equal(treblePitch(81).step, 10); // 위 덧줄 라
  assert.deepEqual(treblePitch(66), { step: 1, letter: 'F', accidental: 1 });
  assert.deepEqual(treblePitch(66, 'Gb'), { step: 2, letter: 'G', accidental: -1 });
});

test('온음표, 점이분음표, 점사분음표와 이음줄이 가락에서 나와요', () => {
  const jingle = buildNotation(buildChart('jingle-bells', 'hard'), 'piano');
  assert.equal(jingle.measures[11].events[0].denominator, 1);
  assert.deepEqual(jingle.measures[1].events.map(({ denominator, dots }) => [denominator, dots]), [[2, 1], [8, 0], [8, 0]]);
  assert.deepEqual(jingle.measures[10].events.map(({ denominator, dots }) => [denominator, dots]), [[4, 0], [4, 0], [4, 1], [8, 0]]);
  const joy = buildNotation(buildChart('joy-to-the-world', 'normal'), 'piano');
  const [first, second] = joy.measures[15].events.filter(({ heads }) => heads?.[0].note.midi === 72);
  assert.equal(first.tie, true);
  assert.equal(second.tie, false);
  assert.equal(first.heads[0].note.i, second.heads[0].note.i);
  assert.equal(first.length + second.length, 2);
});

test('연속된 짧은 음표는 같은 박 안에서만 묶고 쉼표에서 끊어요', () => {
  const at = (at, length = .5, rest = false) => ({ at, length, denominator: 4 / length, rest });
  const events = [at(0), at(.5), at(1, .25), at(1.25, .25, true), at(1.5), at(2), at(2.5)];
  assert.deepEqual(beamGroups(events).map((group) => group.map(({ at }) => at)), [[0, .5], [2, 2.5]]);
  const chart = buildChart('deck-the-halls', 'hard');
  const written = buildNotation(chart, 'piano');
  assert.deepEqual(written.measures[2].beams.map((group) => group.map(({ at }) => at)), [[0, .5], [1, 1.5]]);
  assert.equal(written.measures[10].events.find(({ at }) => at === .5).heads[0].mark, '♯');
});

test('세 박자 캐럴은 반복에서 조표와 코드도 올라가요', () => {
  const chart = buildChart('we-wish-you', 'normal');
  const guitar = buildNotation(chart, 'guitar');
  assert.equal(guitar.meter, 3);
  assert.equal(guitar.measures[0].chord, 'D');
  assert.deepEqual(guitar.measures[0].key.map(({ letter }) => letter), ['F']);
  assert.equal(guitar.measures[18].chord, 'E');
  assert.deepEqual(guitar.measures[18].key.map(({ letter }) => letter), ['F', 'C', 'G']);
  assert.ok(scorePages(guitar, 4).every((page) => page.every((bar) => bar.key.length === page[0].key.length)));
});

for (const song of SONGS) {
  test(song.id + '의 원본과 네 악보는 마디마다 박자가 맞아요', () => {
    for (const bar of song.melody.split('|').map((bar) => bar.trim()).filter(Boolean)) {
      assert.equal(parseScore(bar).length, song.beats);
    }
    for (const difficulty of DIFFICULTIES) {
      const chart = buildChart(song.id, difficulty.id);
      for (const { id } of INSTRUMENTS) {
        const written = buildNotation(chart, id);
        assert.equal(written.measures.length, song.chords.length * song.repeat);
        const noteIds = new Set();
        for (const { events } of written.measures) {
          let cursor = 0;
          for (const event of events) {
            assert.equal(event.at, cursor);
            cursor += event.length;
            for (const { note, step } of event.heads ?? []) {
              assert.ok(Number.isInteger(step), id + ' ' + note.i);
              noteIds.add(note.i);
            }
          }
          assert.equal(cursor, song.beats);
        }
        assert.deepEqual([...noteIds].sort((a, b) => a - b), chart.parts[id].filter((n) => !n.bass).map((n) => n.i));
      }
    }
  });
}
