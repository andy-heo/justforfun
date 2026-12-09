import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHighlight } from '../src/games/orchestra/highlight.js';
import { SONGS } from '../src/games/orchestra/songs.js';

for (const song of SONGS) {
  test(song.id + ' 미리듣기는 마디 시작부터 곡 안의 8–12초를 연주해요', () => {
    const clip = buildHighlight(song.id);
    const bar = song.beats * clip.chart.spb;
    assert.ok(Number.isInteger(song.highlight.startBar) && song.highlight.startBar > 1);
    assert.ok(Number.isInteger(song.highlight.bars) && song.highlight.bars > 0);
    assert.ok(clip.firstBar + clip.bars <= clip.chart.bars);
    assert.ok(Math.abs(clip.start / bar - clip.firstBar) < 1e-9);
    assert.ok(Math.abs(clip.duration / bar - clip.bars) < 1e-9);
    assert.ok(8 <= clip.duration && clip.duration <= 12);
    assert.ok(clip.start + clip.duration <= clip.chart.duration + 1e-9);

    const end = (clip.firstBar + clip.bars) * song.beats * clip.chart.spb;
    for (const [id, notes] of Object.entries(clip.parts)) {
      const expected = clip.chart.parts[id].filter(({ t }) => t >= clip.start && t < end);
      assert.ok(notes.length > 0);
      assert.deepEqual(notes, expected.map((note) => ({ ...note, t: note.t - clip.start })));
    }
    assert.ok(clip.parts.piano.some((note) => note.bass));
    assert.ok(clip.parts.piano.some((note) => !note.bass));
    assert.ok(clip.parts.drum.some((note) => note.auto));
  });
}
