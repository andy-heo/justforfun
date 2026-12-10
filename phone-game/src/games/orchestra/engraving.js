// 차트의 초 단위를 사분음표 단위로 되돌려 악보를 만들어요.
const LETTERS = 'CDEFGAB';
const NATURALS = [0, 2, 4, 5, 7, 9, 11];
const CHROMATIC = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const DRUM_POSITIONS = { kick: 0, tom: 5, snare: 4, hat: 9, crash: 11 };
const VALUES = [
  [4, 1, 0], [3, 2, 1], [2, 2, 0], [1.5, 4, 1], [1, 4, 0],
  [.75, 8, 1], [.5, 8, 0], [.375, 16, 1], [.25, 16, 0], [.125, 32, 0]
];

export function treblePitch(midi, spelling = CHROMATIC[midi % 12]) {
  const letter = LETTERS.indexOf(spelling[0]);
  const accidental = spelling[1] === '#' ? 1 : spelling[1] === 'b' ? -1 : 0;
  const octave = (midi - NATURALS[letter] - accidental) / 12 - 1;
  return { step: (octave - 4) * 7 + letter - 2, letter: spelling[0], accidental };
}

function chordHeads(midis, chord) {
  const root = LETTERS.indexOf(chord[0]);
  const intervals = chord.endsWith('7') ? [0, 4, 6, 2, 4] : [0, 4, 0, 2, 4];
  return midis.map((midi, i) => {
    const letter = (root + intervals[i]) % 7;
    const delta = ((midi - NATURALS[letter] + 6) % 12) - 6;
    return treblePitch(midi + 12, LETTERS[letter] + (delta === 1 ? '#' : delta === -1 ? 'b' : ''));
  });
}

function keyFor(song, lift) {
  if (song.beats !== 3) return [];
  return lift ? [{ letter: 'F', step: 8 }, { letter: 'C', step: 5 }, { letter: 'G', step: 9 }]
    : [{ letter: 'F', step: 8 }];
}

function noteValue(beats) {
  const [length, denominator, dots] = VALUES.find(([length]) => length <= beats);
  return { length, denominator, dots };
}

function spellSpan(at, length, meter, rest) {
  if (rest && at === 0 && length === meter) return [{ at, length, denominator: 1, dots: 0, fullRest: true }];
  const spans = [];
  const end = at + length;
  while (at < end) {
    let boundary = end;
    const half = meter === 4 ? 2 : meter;
    if (at % 1) boundary = Math.min(boundary, Math.ceil(at));
    else if (at % half && (rest || at + length > half)) boundary = Math.min(boundary, at < half ? half : meter);
    const value = noteValue(boundary - at);
    spans.push({ ...value, at });
    at += value.length;
  }
  return spans;
}

export function beamGroups(events) {
  const groups = [];
  let group = [];
  for (const event of events) {
    const prev = group.at(-1);
    if (event.rest || event.denominator < 8 || prev &&
      (Math.floor(prev.at) !== Math.floor(event.at) || prev.at + prev.length !== event.at)) {
      if (group.length > 1) groups.push(group);
      group = [];
    }
    if (!event.rest && event.denominator >= 8) group.push(event);
  }
  if (group.length > 1) groups.push(group);
  return groups;
}

export function buildNotation(chart, instrument) {
  const { song, spb, bars, beatsPerBar: meter } = chart;
  const written = Array.from({ length: bars }, (_, index) => {
    const lift = song.lift?.[Math.floor(index / song.chords.length)] ?? 0;
    const original = song.chords[index % song.chords.length];
    const root = NATURALS[LETTERS.indexOf(original[0])];
    const chord = lift ? CHROMATIC[(root + lift) % 12] + original.slice(1) : original;
    return { index, key: keyFor(song, lift), chord, attacks: [], events: [] };
  });

  for (const note of chart.parts[instrument]) {
    if (note.bass) continue;
    // 표기할 때만 잔향을 다음 타격과 분리해요.
    const start = Math.round(note.t / spb * 8) / 8;
    const measure = written[Math.floor(start / meter)];
    const at = start % meter;
    const previous = measure.attacks.at(-1);
    const spelling = CHROMATIC[note.midi % 12];
    const heads = instrument === 'drum'
      ? [{ step: DRUM_POSITIONS[note.voice], cross: note.voice === 'hat' || note.voice === 'crash' }]
      : instrument === 'guitar' ? chordHeads(note.midi, measure.chord)
      : [treblePitch(note.midi, note.midi % 12 === 8 && measure.key.length === 3 ? 'G#' : spelling)];
    for (const head of heads) head.note = note;
    if (previous?.at === at) previous.heads.push(...heads);
    else measure.attacks.push({ at, heads, dur: note.dur ? Math.round(note.dur / spb * 8) / 8 : 1, dir: note.dir });
  }

  for (const measure of written) {
    let cursor = 0;
    const accidentals = new Map();
    const rest = (end) => {
      for (const span of spellSpan(cursor, end - cursor, meter, true)) measure.events.push({ ...span, rest: true });
    };
    measure.attacks.forEach((attack, index) => {
      const end = measure.attacks[index + 1]?.at ?? meter;
      rest(attack.at);
      const length = Math.min(attack.dur, end - attack.at);
      const spans = spellSpan(attack.at, length, meter, false);
      const heads = attack.heads.map((head) => {
        const previous = accidentals.get(head.step) ?? Number(measure.key.some(({ letter }) => letter === head.letter));
        accidentals.set(head.step, head.accidental);
        return { ...head, mark: head.letter && previous !== head.accidental ? ['♭', '♮', '♯'][head.accidental + 1] : null };
      });
      spans.forEach((span, i) => measure.events.push({
        ...span, heads: i ? heads.map((head) => ({ ...head, mark: null })) : heads, dir: i ? null : attack.dir,
        tie: i < spans.length - 1, continuation: i > 0
      }));
      cursor = attack.at + length;
    });
    rest(meter);
    measure.beams = beamGroups(measure.events);
    delete measure.attacks;
  }
  return { instrument, meter, measures: written };
}

export function scorePages(score, size) {
  const pages = [];
  let page = [];
  for (const measure of score.measures) {
    if (page.length === size || page.length && measure.key.length !== page[0].key.length) {
      pages.push(page);
      page = [];
    }
    page.push(measure);
  }
  if (page.length) pages.push(page);
  return pages;
}
