// 악보 글자 읽기: "C5/1 E5/.5 r/1" 처럼 적은 음표를 박자(beat) 단위 목록으로 바꿔요.
const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function noteToMidi(name) {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!match) throw new Error(`알 수 없는 음 이름: ${name}`);
  return 12 * (Number(match[3]) + 1) + STEPS[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0);
}

export const midiToFreq = (midi) => 440 * 2 ** ((midi - 69) / 12);

export function parseScore(text) {
  let beat = 0;
  const notes = [];
  for (const token of text.replaceAll('|', ' ').split(/\s+/).filter(Boolean)) {
    const [name, length = '1'] = token.split('/');
    const dur = Number(length);
    if (!(dur > 0)) throw new Error(`박자가 올바르지 않아요: ${token}`);
    if (name !== 'r') notes.push({ start: beat, dur, midi: noteToMidi(name) });
    beat += dur;
  }
  return { notes, length: beat };
}

// 코드 이름(C, Am, G7)을 기타 소리(낮은 음부터)와 종 음, 피아노 저음으로 바꿔요.
const ROOTS = { C: 48, D: 50, E: 52, F: 41, G: 43, A: 45, B: 47 };

export function parseChord(name) {
  const match = /^([A-G])(m|7)?$/.exec(name);
  if (!match) throw new Error(`알 수 없는 코드: ${name}`);
  const root = ROOTS[match[1]];
  const quality = match[2] ?? '';
  const third = quality === 'm' ? 3 : 4;
  const guitar = quality === '7'
    ? [root, root + 7, root + 10, root + 16, root + 19]
    : [root, root + 7, root + 12, root + third + 12, root + 19];
  const pc = root % 12;
  return {
    name, guitar, pc,
    bass: 36 + pc,
    bell: [72 + pc, 72 + pc + third, 72 + pc + 7, 84 + pc]
  };
}
