import { windowsFor } from './judge.js';

export const PIANO_COLORS = ['#ffd178', '#81e2bc', '#f29f9b', '#98c3ff'];
export const FEEDBACK_MS = { tap: 8, offbeat: 24, good: 13, perfect: 32, miss: 42 };
export const FINALE_HAPTICS = { S: [18, 75, 28, 150, 42], A: [18, 75, 28, 150, 42], B: [26, 120, 26], C: [26, 120, 26], D: [55, 125, 15] };
export const FINALE_TITLES = { S: '완벽한 합주!', A: '산타 오케스트라!', B: '코러스가 빛났어요!',
  C: '다음엔 더 잘 맞출 수 있어요', D: '다시 해 봐요!', '–': '연주가 끝났어요' };
export const STREAKS = [10, 20, 25, 50];
const SECTION_NAMES = ['첫 소절', '이어지는 가락', '후렴', '마지막 소절'];
const GOALS = [
  {
    label: '합주 등급 A를 받아요', endOnly: true,
    result({ letter, value }) {
      const met = letter === 'A' || letter === 'S';
      const gap = value >= .84 ? 'A까지 한 등급 차이' : `A까지 ${Math.ceil((.84 - value) * 100)}%p 차이`;
      return { met, detail: `합주 ${letter} · 정확도 ${Math.round(value * 100)}%` + (met ? '' : ' · ' + gap) };
    }
  },
  {
    label: '한 명이라도 20콤보를 이어요',
    result(_, scores) {
      const best = Math.max(0, ...scores.map((score) => score.maxCombo));
      return { met: best >= 20, detail: best >= 20 ? `최고 ${best} 콤보` : `최고 ${best}/20 콤보 · ${20 - best}개 차이` };
    }
  },
  {
    label: '한 명이라도 놓친 음 없이 연주해요',
    result(_, scores) {
      const closest = Math.min(...scores.filter((score) => score.expected > 0)
        .map((score) => Math.max(0, score.expected - score.perfect - score.good)));
      return {
        met: closest === 0,
        detail: closest === 0 ? '한 악기의 모든 음을 맞췄어요' : Number.isFinite(closest) ? `가장 가까운 악기 · ${closest}음 차이` : '연주를 시작해 봐요'
      };
    }
  }
];

const bests = new Map();
let round = 0;
export function nextGoal() { return GOALS[round++ % GOALS.length]; }
export const starsFor = (grade) => ({ S: 3, A: 3, B: 2, C: 1 })[grade] ?? 0;
export const FINAL_REPORT_SLACK = .34;

// 마지막 음의 늦은 입력과 길게 누른 음의 보고를 받은 뒤 결과를 열어요.
export function finaleDeadline(chart) {
  return Object.entries(chart.parts).reduce((end, [instrument, notes]) => {
    const lastTap = notes.findLast((note) => !note.auto);
    const reportedAt = lastTap ? lastTap.t + windowsFor(chart.difficulty, instrument).good + FINAL_REPORT_SLACK : 0;
    const releaseAt = Math.max(0, ...notes.filter((note) => note.hold).map((note) => note.t + note.dur));
    return Math.max(end, reportedAt, releaseAt + .19);
  }, chart.duration + .19);
}

export function teamResult(finished, grade, points) {
  if (!finished) return { outcome: 'stopped', headline: '여기까지 연주했어요', score: null, grade: null };
  const total = points.reduce((sum, score) => sum + score, 0);
  const cleared = total > 0 && starsFor(grade) >= 2;
  const headline = cleared ? FINALE_TITLES[grade] : total === 0
    ? '한 박자부터 다시 해 봐요!' : `합주 등급 ${grade} · 다시 해 봐요!`;
  return { outcome: cleared ? 'clear' : 'failed', headline,
    score: Math.round(total / Math.max(1, points.length)), grade: grade === '–' ? null : grade };
}

export function roomBest(room, song, grade, value) {
  const key = room + '/' + song;
  const best = bests.get(key);
  if (!best || value > best.value) bests.set(key, { grade, value });
  return bests.get(key);
}

export const readRoomBest = (room, song) => bests.get(room + '/' + song);

export function songSections(chart) {
  const { song, bars, duration } = chart;
  if (song.sections) return song.sections.map(({ bar, label }) => ({ bar, label, t: bar / bars * duration }));
  const refrain = song.highlight.startBar - 1;
  const marks = refrain ? [0, Math.floor(refrain / 2), refrain, Math.floor((bars + refrain) / 2)]
    : [0, 1, 2, 3].map((i) => Math.floor(i * bars / 4));
  return marks.map((bar, i) => ({ bar, t: bar / bars * duration, label: SECTION_NAMES[i] }));
}

export function scoreAwards(parts) {
  const people = parts.filter((part) => part.owner && !part.bot && part.score.counted);
  const owners = new Map();
  if (people.length < 2) return owners;
  for (const [label, value] of [
    ['정확도 왕', (part) => part.score.accuracy],
    ['콤보 왕', (part) => part.score.maxCombo],
    ['연속 완벽', (part) => part.score.bestPerfect]
  ]) {
    const best = Math.max(...people.map(value));
    if (best <= 0) continue;
    for (const part of people.filter((person) => value(person) === best)) {
      const awards = owners.get(part.owner.id) ?? [];
      awards.push(label);
      owners.set(part.owner.id, awards);
    }
  }
  return owners;
}
