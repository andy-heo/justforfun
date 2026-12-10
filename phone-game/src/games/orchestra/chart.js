// 곡 데이터 → 악기별 악보(차트). 호스트와 폰이 같은 함수로 만들어서 번호가 항상 같아요.
import { parseChord, parseScore } from './notation.js';
import { difficultyById, songById } from './songs.js';

export const INSTRUMENTS = [
  { id: 'piano', name: '피아노', short: '피' },
  { id: 'drum', name: '드럼', short: '드' },
  { id: 'guitar', name: '기타', short: '기' },
  { id: 'bell', name: '종', short: '종' }
];
export const DRUM_VOICES = ['hat', 'snare', 'kick', 'tom'];
export const DRUM_NAMES = { hat: '하이햇', snare: '스네어', kick: '킥', tom: '탐' };
export const PIANO_LANES = 4;

// 박 위치별 연주 규칙: [박, 소리, 난이도(0=쉬움에도 포함, 1=보통부터, 2=어려움에서만)]
const DRUM_GROOVES = {
  rock: [[0, 'kick', 0], [.5, 'hat', 2], [1, 'snare', 1], [1.5, 'hat', 2], [2, 'kick', 0], [2.5, 'hat', 2], [3, 'snare', 1], [3.5, 'hat', 2]],
  quiet: [[0, 'kick', 0], [1, 'hat', 1], [2, 'hat', 2], [3, 'snare', 0]],
  waltz: [[0, 'kick', 0], [1, 'hat', 1], [1.5, 'hat', 2], [2, 'snare', 0], [2.5, 'hat', 2]]
};
const GUITAR_PATTERNS = {
  folk: [[0, 'D', 0], [1, 'D', 1], [1.5, 'U', 2], [2, 'D', 0], [2.5, 'U', 1], [3, 'D', 1], [3.5, 'U', 2]],
  quiet: [[0, 'D', 0], [1.5, 'U', 1], [2, 'D', 0], [3.5, 'U', 2]],
  waltz: [[0, 'D', 0], [1, 'D', 1], [1.5, 'U', 2], [2, 'D', 0], [2.5, 'U', 2]]
};
const BELL_BEATS = {
  4: [[0, 0], [1, 1], [2, 0], [3, 1]],
  3: [[0, 0], [1, 1], [2, 1]]
};

function melodyLevel(note) {
  const onBeat = Number.isInteger(note.start);
  if (onBeat && note.dur >= 1) return 0;
  if (note.dur >= .5 && (onBeat || note.dur >= 1)) return 1;
  return note.dur >= .5 ? 1 : 2;
}

export function buildChart(songId, difficultyId) {
  const song = songById(songId);
  const difficulty = difficultyById(difficultyId);
  const level = difficulty.level;
  const spb = 60 / song.bpm;
  const score = parseScore(song.melody);
  const chunkBeats = score.length;
  const bars = Math.round(chunkBeats / song.beats);
  if (song.chords.length !== bars) throw new Error(`${song.id}: 마디 ${bars}개에 코드 ${song.chords.length}개`);
  const chords = song.chords.map(parseChord);
  const repeat = song.repeat ?? 1;
  const parts = Object.fromEntries(INSTRUMENTS.map(({ id }) => [id, []]));

  // 피아노 길 배정: 음 높낮이 순서를 4개 길에 고르게 나눠요 (가락의 오르내림이 그대로 보여요).
  const pitches = [...new Set(score.notes.map((note) => note.midi))].sort((a, b) => a - b);
  const laneOf = (midi) => Math.min(PIANO_LANES - 1, Math.floor(pitches.indexOf(midi) * PIANO_LANES / pitches.length));

  for (let rep = 0; rep < repeat; rep++) {
    const lift = song.lift?.[rep] ?? 0;
    const base = rep * chunkBeats;
    for (const note of score.notes) {
      const lv = melodyLevel(note);
      parts.piano.push({
        t: (base + note.start) * spb, dur: note.dur * spb, midi: note.midi + lift,
        lane: laneOf(note.midi), hold: note.dur >= 2, auto: lv > level, vel: .9
      });
    }
    for (let bar = 0; bar < bars; bar++) {
      const chord = chords[bar];
      const at = base + bar * song.beats;
      const time = (beat) => (at + beat) * spb;
      const phrase = bar % 4 === 0;
      const quiet = song.sections?.findLast((section) => section.bar <= bar)?.quiet;
      // 피아노 왼손 저음과 드럼 심벌은 언제나 컴퓨터가 쳐요.
      parts.piano.push({ t: time(0), dur: song.beats * spb, midi: chord.bass + lift, lane: 0, auto: true, bass: true, vel: .5 });
      if (song.beats === 4) parts.piano.push({ t: time(2), dur: 2 * spb, midi: chord.bass + 7 + lift, lane: 0, auto: true, bass: true, vel: .38 });
      if (phrase && !quiet) parts.drum.push({ t: time(0), lane: -1, voice: 'crash', auto: true, vel: .8 });
      const fill = !quiet && bar % 4 === 3;
      for (const [beat, voice, lv] of DRUM_GROOVES[quiet ? 'quiet' : song.drums]) {
        if (fill && beat >= song.beats - 1.5 && voice !== 'kick') continue;
        parts.drum.push({ t: time(beat), lane: DRUM_VOICES.indexOf(voice), voice, auto: lv > level, vel: quiet ? .56 : beat % 1 ? .6 : .9 });
      }
      if (fill) {
        const start = song.beats - 1.5;
        for (const [beat, voice, lv] of [[start, 'snare', 0], [start + .5, 'tom', 1], [start + 1, 'tom', 1]]) {
          if (beat >= song.beats) continue;
          parts.drum.push({ t: time(beat), lane: DRUM_VOICES.indexOf(voice), voice, auto: lv > level, vel: .85 });
        }
      }
      for (const [beat, dir, lv] of GUITAR_PATTERNS[quiet ? 'quiet' : song.guitar]) {
        parts.guitar.push({ t: time(beat), dur: spb, midi: chord.guitar.map((m) => m + lift), dir, auto: lv > level, vel: quiet ? .52 : dir === 'D' ? .85 : .6 });
      }
      BELL_BEATS[song.beats].forEach(([beat, lv], index) => {
        const pitch = chord.bell[(bar + index) % chord.bell.length] + lift;
        parts.bell.push({ t: time(beat), dur: spb * 2, midi: pitch, auto: lv > level, vel: beat === 0 ? 1 : .8 });
      });
    }
  }
  const beatsTotal = chunkBeats * repeat;
  for (const id of Object.keys(parts)) {
    parts[id].sort((a, b) => a.t - b.t || (a.lane ?? 0) - (b.lane ?? 0));
    parts[id].forEach((note, i) => { note.i = i; });
  }
  return {
    song, difficulty, spb, beatsPerBar: song.beats, bars: bars * repeat,
    countIn: song.beats * spb, duration: beatsTotal * spb, parts
  };
}

// 사람이 쳐야 하는 음표만 (컴퓨터가 치는 음표는 빼요).
export const playable = (notes) => notes.filter((note) => !note.auto);
