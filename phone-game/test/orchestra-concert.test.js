import test from 'node:test';
import assert from 'node:assert/strict';
import { INSTRUMENTS, playable } from '../src/games/orchestra/chart.js';
import { FINALE_TITLES, songSections, starsFor } from '../src/games/orchestra/concert.js';
import { buildNotation } from '../src/games/orchestra/engraving.js';
import orchestra from '../src/games/orchestra/game.js';
import { ensembleGrade, Score } from '../src/games/orchestra/judge.js';
import { buildSetlist, MEDLEY, totalNotes } from '../src/games/orchestra/setlist.js';
import { SONGS } from '../src/games/orchestra/songs.js';

test('Full score is the default and both displays use the same leaderboard variant', () => {
  const display = orchestra.options.find(({ id }) => id === 'display');
  assert.equal(display.default, 'score');
  assert.deepEqual(display.choices.map(({ id }) => id), ['score', 'stage']);
  for (const song of [...SONGS.map(({ id }) => id), MEDLEY]) {
    for (const { id } of display.choices) {
      assert.equal(orchestra.variant({ song, display: id }), orchestra.variant({ song }));
    }
  }
});

test('Scores compare courses with different numbers of notes by accuracy and streak fraction', () => {
  const short = new Score(50);
  const long = new Score(100);
  for (let i = 0; i < 100; i++) {
    const grade = i < 60 ? 'perfect' : 'miss';
    long.add(grade);
    if (i % 2 === 0) short.add(grade);
  }
  assert.equal(short.total(), long.total());
  assert.equal(short.total(), 60000);
  const partial = new Score(100);
  partial.add('perfect');
  assert.equal(partial.total(), 1000);
  assert.ok(partial.total() < short.total());

  const perfect = new Score(10);
  for (let i = 0; i < 10; i++) perfect.add('perfect');
  assert.equal(ensembleGrade([long, perfect]).value, .8);
  assert.equal(FINALE_TITLES.D, '다시 해 봐요!');
  assert.deepEqual(['D', 'C', 'B', 'A', 'S'].map(starsFor), [0, 1, 2, 3, 3]);
});

test('Four excerpts retain their arrangements while the medley gets faster', () => {
  const program = buildSetlist(MEDLEY, 'normal');
  assert.equal(program.length, 4);
  assert.equal(new Set(program.map(({ song }) => song.id)).size, SONGS.length);
  assert.deepEqual(program.map(({ song }) => song.bpm), [112, 120, 128, 136]);
  assert.ok(program.reduce((sum, chart) => sum + chart.duration, 0) < 45);
  for (const { id } of INSTRUMENTS) {
    assert.equal(totalNotes(program, id), program.reduce((sum, chart) => sum + playable(chart.parts[id]).length, 0));
    for (const chart of program) {
      assert.ok(chart.parts[id].every((note, i) => note.i === i && note.t >= 0 && note.t < chart.duration));
      assert.equal(buildNotation(chart, id).measures.length, chart.bars);
    }
  }
});

test('Every song has four increasing section markers inside its score', () => {
  for (const song of SONGS) {
    const [chart] = buildSetlist(song.id, 'normal');
    const marks = songSections(chart);
    assert.equal(marks.length, 4);
    assert.equal(marks[0].t, 0);
    assert.ok(marks.every((mark, i) => !i || marks[i - 1].t < mark.t));
    assert.ok(marks.at(-1).t < chart.duration);
  }
});
