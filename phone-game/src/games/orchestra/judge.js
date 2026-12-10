// 판정과 점수. 폰이 판정하고 호스트가 같은 규칙으로 점수를 모아요.

export const WINDOW_SCALE = { piano: 1, drum: 1, guitar: 1.25, bell: 1.6 };

export function windowsFor(difficulty, instrument) {
  const scale = WINDOW_SCALE[instrument] ?? 1;
  return { perfect: difficulty.perfect * scale, good: difficulty.good * scale };
}

// 한 악기의 사람이 쳐야 할 음표를 지켜보며, 친 시각과 가장 가까운 음표를 찾아 줘요.
// state: 0 기다림, 1 맞춤, 2 놓침, 3 컴퓨터가 치거나 제외
export class PartJudge {
  constructor(notes, windows) {
    this.notes = notes;
    this.windows = windows;
    this.state = new Uint8Array(notes.length);
    notes.forEach((note, i) => { if (note.auto) this.state[i] = 3; });
  }

  // time: 박자 보정이 끝난 노래 시각(초). lane/dir 은 악기에 따라 있을 때만 비교해요.
  hit(time, lane = null, dir = null) {
    const { good, perfect } = this.windows;
    let best = -1;
    let bestGap = Infinity;
    for (let i = 0; i < this.notes.length; i++) {
      const note = this.notes[i];
      if (note.t - time > good) break;
      if (this.state[i] !== 0) continue;
      if (lane !== null && note.lane !== lane) continue;
      const gap = Math.abs(note.t - time);
      if (gap <= good && gap < bestGap) { best = i; bestGap = gap; }
    }
    if (best < 0) return null;
    const note = this.notes[best];
    let grade = bestGap <= perfect ? 'perfect' : 'good';
    if (dir !== null && note.dir && note.dir !== dir) grade = 'good';
    this.state[best] = 1;
    return { i: best, grade, dt: time - note.t };
  }

  // 시간이 지나도 못 친 음표를 놓친 것으로 처리하고 번호를 돌려줘요.
  sweep(now, slack = 0) {
    const missed = [];
    for (let i = 0; i < this.notes.length; i++) {
      if (this.notes[i].t + this.windows.good + slack >= now) break;
      if (this.state[i] === 0) { this.state[i] = 2; missed.push(i); }
    }
    return missed;
  }

  // 새로 고친 폰이나 대신 연주할 때: 이미 지나간 음표는 판정하지 않아요.
  skipPast(now) {
    for (let i = 0; i < this.notes.length; i++) {
      if (this.notes[i].t + this.windows.good >= now) break;
      if (this.state[i] === 0) this.state[i] = 3;
    }
  }

  // 컴퓨터가 대신 연주하는 동안 아직 판정이 남은 음표를 제외하고(4), 폰이 돌아오면 되살려요.
  forfeitFrom(time) {
    for (let i = 0; i < this.notes.length; i++) {
      if (this.notes[i].t >= time && this.state[i] === 0) this.state[i] = 4;
    }
  }

  restoreFrom(time) {
    for (let i = 0; i < this.notes.length; i++) {
      if (this.notes[i].t >= time && this.state[i] === 4) this.state[i] = 0;
    }
  }
}

export const COMBO_CAP = 20;
export const comboMultiplier = (combo) => 1 + Math.min(combo, COMBO_CAP) * .025;
const POINTS = { perfect: 100, good: 60 };
const ACCURACY = { perfect: 1, good: .6 };

// 한 사람의 점수. 곡을 끝까지 완벽하게 쳤을 때가 10만 점이에요.
export class Score {
  perfect = 0;
  good = 0;
  miss = 0;
  combo = 0;
  maxCombo = 0;
  earned = 0;
  perfectStreak = 0;
  bestPerfect = 0;

  constructor(expected = 0) { this.expected = expected; }

  add(grade, { broken = false } = {}) {
    if (grade === 'miss') {
      this.miss++;
      this.combo = 0;
      this.perfectStreak = 0;
      return 0;
    }
    const used = broken && grade === 'perfect' ? 'good' : grade;
    this[used]++;
    this.perfectStreak = used === 'perfect' ? this.perfectStreak + 1 : 0;
    this.bestPerfect = Math.max(this.bestPerfect, this.perfectStreak);
    const gained = POINTS[used] * comboMultiplier(this.combo);
    this.earned += gained;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    return gained;
  }

  // 길게 누르는 음표를 도중에 놓쳤을 때: 완벽을 좋음으로 낮춰요.
  downgrade() {
    if (this.perfect === 0) return;
    this.perfect--;
    this.good++;
    this.perfectStreak = 0;
    this.earned = Math.max(0, this.earned - 40);
  }

  get counted() { return this.perfect + this.good + this.miss; }

  get accuracy() {
    return this.counted ? (this.perfect * ACCURACY.perfect + this.good * ACCURACY.good) / this.counted : 0;
  }

  // 지금까지 센 음표 기준으로 낼 수 있었던 최고점 대비 점수 비율 (0~1).
  get ratio() {
    const total = Math.max(this.expected, this.counted);
    const correct = this.perfect + this.good * .6;
    return total ? (correct * .92 + this.maxCombo * .08) / total : 0;
  }

  total(difficulty) {
    return Math.round(100000 * this.ratio * (difficulty?.factor ?? 1));
  }
}

export function idealTotal(count) {
  let sum = 0;
  for (let i = 0; i < count; i++) sum += POINTS.perfect * comboMultiplier(i);
  return sum;
}

// 합주 게이지: 최근에 친 음표들의 평균. 0~1.
export function meterStep(meter, grade) {
  const value = grade === 'miss' ? 0 : ACCURACY[grade];
  return meter + (value - meter) * .09;
}

export const GRADES = [['S', .93], ['A', .84], ['B', .7], ['C', .52], ['D', 0]];

export function ensembleGrade(scores) {
  const counted = scores.reduce((sum, score) => sum + score.counted, 0);
  if (!counted) return { letter: '–', value: 0 };
  const played = scores.filter((score) => score.counted);
  const value = played.reduce((sum, score) => sum + score.accuracy, 0) / played.length;
  // 한 명이라도 너무 못 맞추면 한 단계 아래로 내려가요.
  const weakest = Math.min(...scores.filter((score) => score.counted).map((score) => score.accuracy));
  let index = GRADES.findIndex(([, min]) => value >= min);
  if (weakest < value - .3 && index < GRADES.length - 1) index++;
  return { letter: GRADES[index][0], value };
}
