import { buildChart, playable } from './chart.js';

export const MEDLEY = 'medley';
export const MEDLEY_TITLE = '캐럴 메들리';
const MEDLEY_SONGS = ['deck-the-halls', 'joy-to-the-world', 'jingle-bells', 'we-wish-you'];

export function buildSetlist(songId, difficultyId) {
  if (songId !== MEDLEY) return [buildChart(songId, difficultyId)];
  // 후렴만 이어서 약 40초 동안 조금씩 빠르게 연주해요.
  return MEDLEY_SONGS.map((id, index) => {
    const chart = buildChart(id, difficultyId);
    const { song } = chart;
    const { startBar, bars } = song.highlight;
    const bpm = 112 + index * 8;
    const spb = 60 / bpm;
    const first = startBar - 1;
    const beat = first * song.beats;
    const begin = beat * chart.spb;
    const until = (beat + bars * song.beats) * chart.spb;
    const shift = song.lift?.[Math.floor(first / song.chords.length)] ?? 0;
    const scale = spb / chart.spb;
    const parts = Object.fromEntries(Object.entries(chart.parts).map(([inst, notes]) => [inst,
      notes.filter((n) => n.t >= begin && n.t < until)
        .map((n, i) => ({ ...n, i, t: (n.t - begin) * scale, ...(n.dur ? { dur: n.dur * scale } : {}) }))
    ]));
    const duration = bars * song.beats * spb;
    return {
      ...chart, spb, bars, parts, countIn: song.beats * spb, duration, end: duration + 1.6,
      song: { ...song, bpm, chords: song.chords.slice(first % song.chords.length, first % song.chords.length + bars),
        lift: [shift], highlight: { startBar: 1, bars } }
    };
  });
}

export const totalNotes = (setlist, instrument) =>
  setlist.reduce((sum, chart) => sum + playable(chart.parts[instrument]).length, 0);
