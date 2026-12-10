import test from 'node:test';
import assert from 'node:assert/strict';
import { INSTRUMENTS, playable } from '../src/games/orchestra/chart.js';
import { finaleDeadline, FINALE_TITLES, nextGoal, scoreAwards, songSections, starsFor, teamResult } from '../src/games/orchestra/concert.js';
import { buildNotation } from '../src/games/orchestra/engraving.js';
import orchestra from '../src/games/orchestra/game.js';
import { ensembleGrade, Score, windowsFor } from '../src/games/orchestra/judge.js';
import { buildSetlist, MEDLEY, totalNotes } from '../src/games/orchestra/setlist.js';
import { DIFFICULTIES, SONGS } from '../src/games/orchestra/songs.js';

test('The team verdict reports a retry for zero points and low grades without losing individual points', () => {
  assert.deepEqual(teamResult(true, 'D', [0, 0, 0, 0]), {
    outcome: 'failed', headline: '한 박자부터 다시 해 봐요!', score: 0, grade: 'D'
  });
  assert.deepEqual(teamResult(true, 'C', [79000, 25000]), {
    outcome: 'failed', headline: '합주 등급 C · 다시 해 봐요!', score: 52000, grade: 'C'
  });
  assert.deepEqual(teamResult(true, 'A', [90000, 94000]), {
    outcome: 'clear', headline: FINALE_TITLES.A, score: 92000, grade: 'A'
  });
  assert.deepEqual(teamResult(false), {
    outcome: 'stopped', headline: '여기까지 연주했어요', score: null, grade: null
  });
});

test('Finale deadlines protect the last tap and hold and close within 0.8 s of the last ensemble attack', () => {
  for (const id of [...SONGS.map(({ id }) => id), MEDLEY]) {
    for (const { id: difficulty } of DIFFICULTIES) {
      const chart = buildSetlist(id, difficulty).at(-1);
      const deadline = finaleDeadline(chart);
      let latestAttack = 0;
      for (const [role, notes] of Object.entries(chart.parts)) {
        latestAttack = Math.max(latestAttack, notes.at(-1).t);
        const tap = playable(notes).at(-1);
        assert.ok(deadline > tap.t + windowsFor(chart.difficulty, role).good);
        assert.ok(notes.every((note) => !note.hold || deadline > note.t + note.dur));
      }
      assert.ok(deadline - latestAttack < .8, `${id} ${difficulty}`);
    }
  }
});

test('Challenges report actual margins and only award a complete miss-free part', () => {
  const [gradeGoal, comboGoal, cleanGoal] = [nextGoal(), nextGoal(), nextGoal()];
  assert.equal(gradeGoal.endOnly, true);
  assert.equal(gradeGoal.result({ letter: 'B', value: .8 }).met, false);
  assert.match(gradeGoal.result({ letter: 'B', value: .8 }).detail, /4%p/);
  assert.equal(gradeGoal.result({ letter: 'A', value: .86 }).met, true);
  const score = new Score(20);
  for (let i = 0; i < 19; i++) score.add('perfect');
  assert.match(comboGoal.result(null, [score]).detail, /19\/20.+1개 차이/);
  assert.equal(cleanGoal.result(null, [score]).met, false);
  score.add('good');
  assert.equal(comboGoal.result(null, [score]).met, true);
  assert.equal(cleanGoal.result(null, [score]).met, true);
});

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

test('Ranked awards need two human performances', () => {
  const makePart = (id, hits, bot = false) => {
    const score = new Score(25);
    for (let i = 0; i < 25; i++) score.add(i < hits ? 'perfect' : 'miss');
    return { owner: { id }, bot, score };
  };
  const solo = makePart(1, 8);
  const accompaniment = makePart(2, 25, true);
  assert.equal(scoreAwards([solo, accompaniment]).size, 0);
  const second = makePart(3, 17);
  assert.deepEqual(scoreAwards([solo, accompaniment, second]).get(3), ['정확도 왕', '콤보 왕', '연속 완벽']);
});

test('Jingle Bells has a separate two-minute chart with a quieter bridge and a coda', () => {
  const [short] = buildSetlist('jingle-bells', 'normal');
  const [full] = buildSetlist('jingle-bells-full', 'normal');
  const sections = songSections(full);
  assert.equal(short.duration, 48);
  assert.equal(full.duration, 120);
  assert.equal(full.bars, 60);
  assert.deepEqual(sections.map(({ bar }) => bar), [0, 8, 24, 32, 40, 56]);
  assert.equal(orchestra.ownsStartSequence, true);
  assert.notEqual(orchestra.variant({ song: short.song.id }), orchestra.variant({ song: full.song.id }));
  for (const instrument of ['drum', 'guitar']) {
    const notes = full.parts[instrument];
    const count = (start, end) => notes.filter(({ t }) => t >= start && t < end).length;
    assert.ok(count(48, 64) < count(32, 48));
    assert.ok(count(104, 120) > count(48, 64));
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
  assert.deepEqual(new Set(program.map(({ song }) => song.id)), new Set(SONGS.filter((song) => !song.full).map((song) => song.id)));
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

test('Short arrangements have four increasing section markers inside their scores', () => {
  for (const song of SONGS) {
    if (song.full) continue;
    const [chart] = buildSetlist(song.id, 'normal');
    const marks = songSections(chart);
    assert.equal(marks.length, 4);
    assert.equal(marks[0].t, 0);
    assert.ok(marks.every((mark, i) => !i || marks[i - 1].t < mark.t));
    assert.ok(marks.at(-1).t < chart.duration);
  }
});
