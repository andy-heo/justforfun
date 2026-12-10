import assert from 'node:assert/strict';
import test from 'node:test';
import { INSTRUMENTS, buildChart, playable } from '../src/games/orchestra/chart.js';
import { ClockEstimator, estimateLatency } from '../src/games/orchestra/clock.js';
import { karplusStrong, makeImpulse, peak } from '../src/games/orchestra/dsp.js';
import game from '../src/games/orchestra/game.js';
import { PartJudge, Score, comboMultiplier, ensembleGrade, idealTotal, meterStep, windowsFor } from '../src/games/orchestra/judge.js';
import { noteToMidi, parseChord, parseScore } from '../src/games/orchestra/notation.js';
import { planBot } from '../src/games/orchestra/bot.js';
import { DIFFICULTIES, SONGS } from '../src/games/orchestra/songs.js';
import { StrumDetector } from '../src/games/orchestra/strum.js';

test('notation: pitches and lengths', () => {
  assert.equal(noteToMidi('C4'), 60);
  assert.equal(noteToMidi('F#4'), 66);
  assert.equal(noteToMidi('Bb3'), 58);
  const score = parseScore('C4/1 r/.5 D4/1.5 | E4/1');
  assert.equal(score.length, 4);
  assert.deepEqual(score.notes.map((n) => n.start), [0, 1.5, 3]);
  assert.throws(() => parseScore('H4/1'));
  assert.equal(parseChord('Am').guitar[3] - parseChord('Am').guitar[2], 3);
  assert.equal(parseChord('C').guitar[3] - parseChord('C').guitar[2], 4);
  assert.throws(() => parseChord('Z'));
});

test('songs: every song fills whole bars and has four parts', () => {
  assert.ok(SONGS.length >= 3);
  for (const song of SONGS) {
    const score = parseScore(song.melody);
    assert.equal(score.length % song.beats, 0, `${song.id} 마디가 맞지 않아요`);
    assert.equal(song.chords.length, score.length / song.beats);
    for (const difficulty of DIFFICULTIES) {
      const chart = buildChart(song.id, difficulty.id);
      for (const { id } of INSTRUMENTS) {
        const notes = chart.parts[id];
        assert.ok(notes.length > 10, `${song.id}/${id}`);
        assert.ok(playable(notes).length > 4, `${song.id}/${id}/${difficulty.id} 사람이 칠 음표`);
        notes.forEach((note, i) => {
          assert.equal(note.i, i);
          assert.ok(note.t >= 0 && note.t <= chart.duration);
          if (i) assert.ok(note.t >= notes[i - 1].t);
        });
      }
      assert.ok(chart.duration > 25, `${song.id} 너무 짧아요: ${chart.duration}`);
    }
  }
});

test('chart: easy has fewer playable notes than hard, same notes overall', () => {
  for (const song of SONGS) {
    const easy = buildChart(song.id, 'easy');
    const hard = buildChart(song.id, 'hard');
    for (const { id } of INSTRUMENTS) {
      assert.equal(easy.parts[id].length, hard.parts[id].length);
      assert.ok(playable(easy.parts[id]).length <= playable(hard.parts[id]).length);
    }
    assert.ok(playable(easy.parts.drum).length < playable(hard.parts.drum).length);
  }
});

test('chart: piano lanes, holds, drum lanes, guitar directions', () => {
  const chart = buildChart('joy-to-the-world', 'hard');
  const piano = playable(chart.parts.piano);
  assert.ok(piano.every((note) => note.lane >= 0 && note.lane < 4));
  assert.ok(new Set(piano.map((note) => note.lane)).size === 4);
  assert.ok(piano.some((note) => note.hold));
  const drum = playable(chart.parts.drum);
  assert.ok(drum.every((note) => note.lane >= 0 && note.lane < 4));
  assert.ok(chart.parts.guitar.every((note) => note.midi.length >= 4 && ['D', 'U'].includes(note.dir)));
  for (const part of [piano, drum]) {
    for (let i = 1; i < part.length; i++) assert.ok(part[i].t - part[i - 1].t > .05 || part[i].lane !== part[i - 1].lane);
  }
});

test('judge: perfect, good, miss and lanes', () => {
  const windows = windowsFor(DIFFICULTIES[1], 'piano');
  const notes = [{ i: 0, t: 1, lane: 0 }, { i: 1, t: 1.5, lane: 1 }, { i: 2, t: 2, lane: 0, auto: true }];
  const judge = new PartJudge(notes, windows);
  assert.equal(judge.hit(1.02, 1), null, '다른 길은 맞지 않아요');
  assert.equal(judge.hit(1.02, 0).grade, 'perfect');
  assert.equal(judge.hit(1.02, 0), null, '같은 음표는 한 번만');
  assert.equal(judge.hit(1.5 + .1, 1).grade, 'good');
  assert.equal(judge.hit(2, 0), null, '컴퓨터가 치는 음표는 제외');
  const second = new PartJudge(notes, windows);
  assert.deepEqual(second.sweep(1.1), []);
  assert.deepEqual(second.sweep(1.6), [0]);
  assert.deepEqual(second.sweep(5), [1]);
});

test('judge: guitar direction mismatch downgrades; nearest note wins', () => {
  const judge = new PartJudge([{ i: 0, t: 1, dir: 'D' }, { i: 1, t: 1.1, dir: 'U' }], windowsFor(DIFFICULTIES[2], 'guitar'));
  const result = judge.hit(1.09, null, 'D');
  assert.equal(result.i, 1);
  assert.equal(result.grade, 'good');
});

test('judge: skipPast and forfeitFrom', () => {
  const judge = new PartJudge([{ i: 0, t: 1 }, { i: 1, t: 5 }, { i: 2, t: 9 }], windowsFor(DIFFICULTIES[1], 'bell'));
  judge.skipPast(6);
  assert.deepEqual([...judge.state], [3, 3, 0]);
  judge.forfeitFrom(0);
  assert.deepEqual(judge.sweep(100), []);
});

test('score: combo, ratio, grades', () => {
  const score = new Score();
  for (let i = 0; i < 100; i++) score.add('perfect');
  assert.equal(score.ratio, 1);
  assert.equal(score.total(DIFFICULTIES[2]), 100000);
  assert.equal(score.total(DIFFICULTIES[0]), 70000);
  score.add('miss');
  assert.equal(score.combo, 0);
  assert.equal(score.maxCombo, 100);
  assert.ok(score.ratio < 1);
  const sloppy = new Score();
  for (let i = 0; i < 50; i++) sloppy.add(i % 2 ? 'good' : 'miss');
  assert.ok(sloppy.total() < score.total());
  assert.ok(sloppy.accuracy < .35);
  assert.equal(comboMultiplier(1000), 1.5);
  assert.ok(idealTotal(10) > 1000);
  const broken = new Score();
  broken.add('perfect', { broken: true });
  assert.equal(broken.good, 1);
});

test('ensemble grade and meter', () => {
  const great = new Score();
  const poor = new Score();
  for (let i = 0; i < 40; i++) { great.add('perfect'); poor.add(i % 4 ? 'miss' : 'perfect'); }
  assert.equal(ensembleGrade([great, great]).letter, 'S');
  assert.notEqual(ensembleGrade([great, poor]).letter, 'S');
  assert.equal(ensembleGrade([new Score()]).letter, '–');
  let meter = 0;
  for (let i = 0; i < 80; i++) meter = meterStep(meter, 'perfect');
  assert.ok(meter > .95);
  for (let i = 0; i < 80; i++) meter = meterStep(meter, 'miss');
  assert.ok(meter < .05);
});

test('clock: keeps the lowest-round-trip sample and ages old ones', () => {
  const clock = new ClockEstimator();
  const truth = 100;
  const sample = (at, up, down) => clock.add(at, at + up + truth, at + up + down);
  sample(0, .05, .09);
  sample(1, .02, .02);
  sample(2, .08, .03);
  assert.equal(clock.ready, true);
  assert.ok(Math.abs(clock.offset - truth) < .001);
  assert.ok(Math.abs(clock.rtt - .04) < 1e-9);
  assert.equal(clock.add(5, 6, 4), false);
  const old = new ClockEstimator({ agePenalty: .01 });
  old.add(0, 100.01, .02);
  old.add(25, 135.05, 25.1);
  assert.ok(old.best(25.1).rtt > .05);
});

test('estimateLatency: finds constant offset, rejects strays and noise', () => {
  const clicks = Array.from({ length: 8 }, (_, i) => 10 + i * .6);
  const taps = clicks.slice(2).map((c, i) => c + .08 + (i % 2 ? .01 : -.01));
  taps.push(11.3);
  const result = estimateLatency(taps, clicks, .6);
  assert.equal(result.ok, true);
  assert.ok(Math.abs(result.latency - .08) < .02);
  assert.equal(estimateLatency([10.1, 10.7], clicks, .6).ok, false);
  const early = estimateLatency(clicks.map((c) => c - .05), clicks, .6);
  assert.ok(early.latency < -.04);
});

test('strum detector: threshold, direction, repeated strokes', () => {
  const strum = new StrumDetector({ threshold: 20 });
  assert.equal(strum.move(100), null);
  strum.down(100);
  assert.equal(strum.move(110), null);
  assert.equal(strum.move(125), 'D');
  assert.equal(strum.move(130), null);
  assert.equal(strum.move(100), 'U');
  assert.equal(strum.move(79), 'U');
  strum.up();
  assert.equal(strum.move(0), null);
});

test('dsp: plucked string rings out, deterministic', () => {
  const a = karplusStrong(196, 44100, .5);
  const b = karplusStrong(196, 44100, .5);
  assert.deepEqual(a, b);
  assert.ok(peak(a) > .2 && peak(a) <= 1.01);
  const early = peak(a.slice(0, 2000));
  const late = peak(a.slice(a.length - 3000, a.length - 500));
  assert.ok(late < early);
  const [left, right] = makeImpulse(8000, .3);
  assert.equal(left.length, 2400);
  assert.notDeepEqual(left, right);
});

test('bot: hits most notes with small timing error', () => {
  const chart = buildChart('jingle-bells', 'normal');
  const plan = planBot(chart.parts.piano, { skill: .9, jitter: .03, seed: 5 });
  assert.equal(plan.length, playable(chart.parts.piano).length);
  const hits = plan.filter((item) => item.dt !== null);
  assert.ok(hits.length / plan.length > .8 && hits.length < plan.length);
  assert.ok(hits.every((item) => Math.abs(item.dt) < .1));
  assert.deepEqual(plan, planBot(chart.parts.piano, { skill: .9, jitter: .03, seed: 5 }));
});

test('game metadata follows the contract', () => {
  assert.equal(game.id, 'orchestra');
  assert.deepEqual(game.roles.map((r) => r.id), ['piano', 'drum', 'guitar', 'bell']);
  assert.ok(game.roles.every((r) => r.limit === 1));
  assert.equal(game.variant({ song: 'deck-the-halls' }), 'deck-the-halls');
  assert.equal(game.variant({ song: '???' }), SONGS[0].id);
  for (const option of game.options) assert.ok(option.choices.some((c) => c.id === option.default));
  assert.ok(game.variant({ song: SONGS[0].id }).length <= 40);
});

test('songs: corrected melodies keep their bar counts and opening notes', () => {
  const bars = Object.fromEntries(SONGS.map((song) => [song.id, parseScore(song.melody).length / song.beats]));
  assert.deepEqual(bars, { 'jingle-bells': 24, 'joy-to-the-world': 19, 'deck-the-halls': 16, 'we-wish-you': 9, 'jingle-bells-full': 60 });
  const joy = parseScore(SONGS.find((s) => s.id === 'joy-to-the-world').melody).notes;
  assert.deepEqual(joy.slice(0, 3).map((n) => [n.midi, n.dur]), [[noteToMidi('C5'), 2], [noteToMidi('B4'), 1.5], [noteToMidi('A4'), .5]]);
  assert.equal(joy.length, 57);
  const deck = parseScore(SONGS.find((s) => s.id === 'deck-the-halls').melody).notes;
  assert.ok(deck.some((n) => n.midi === noteToMidi('F#4')), 'phrase d has F#');
  assert.deepEqual(deck.slice(-3).map((n) => n.midi), ['E4', 'D4', 'C4'].map(noteToMidi));
});

test('songs: each bar chord shares a pitch class with the strong-beat melody notes', () => {
  for (const song of SONGS) {
    const { notes } = parseScore(song.melody);
    const strong = song.beats === 4 ? [0, 2] : [0];
    song.chords.forEach((name, bar) => {
      const chord = new Set(parseChord(name).guitar.map((m) => m % 12));
      const heard = notes
        .filter((n) => strong.some((beat) => n.start === bar * song.beats + beat))
        .map((n) => n.midi % 12);
      if (!heard.length) return;
      assert.ok(heard.some((pc) => chord.has(pc)), `${song.id} bar ${bar + 1}: ${name} vs ${heard}`);
    });
  }
});

test('songs: short and full arrangements stay within their intended lengths', () => {
  for (const song of SONGS) {
    const chart = buildChart(song.id, 'normal');
    assert.ok(chart.duration >= 30 && chart.duration <= (song.full ? 125 : 90), `${song.id} ${chart.duration}`);
    for (const { id } of INSTRUMENTS) assert.ok(chart.parts[id].at(-1).t < chart.duration);
  }
});
