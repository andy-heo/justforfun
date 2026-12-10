export const rules = {
  duration: 76, early: .16, late: .145, lead: .10, decision: .23, history: .30, latency: .45,
  repeat: .28, airTime: .49, motionOffset: .045,
  flick: { trigger: 3.4, min: .032, max: .18, cooldown: .28 }
};

export function nextBeat(previous, index) {
  const base = Math.max(.76, 1.74 - previous * .014);
  const lap = Math.floor(index / 13);
  const pattern = (index + lap * 3) % 13;
  if (previous >= 25 && (index % 6 === 1 || index % 6 === 2)) return { at: previous + base * .74, interval: base * .74, kind: 'double', changed: true };
  const kind = pattern === 5 || pattern === 6 ? 'double' : pattern === 8 ? 'pause' : pattern === 11 ? 'fake' : 'normal';
  const interval = kind === 'double' ? base * .65 : kind === 'pause' ? base + .8 : kind === 'fake' ? base + .46 : base;
  return { at: previous + interval, interval, kind };
}

export function ropeProgress(t, beat) {
  const x = Math.max(0, Math.min(1, 1 - (beat.at - t) / beat.interval));
  if (beat.kind === 'pause') return x < .4 ? x * .65 : .26 + (x - .4) * .74 / .6;
  if (beat.kind === 'fake') {
    if (x < .4) return 1.6 * x;
    if (x < .65) return .64 - (x - .4) * .64;
    return .48 + (x - .65) * .52 / .35;
  }
  return x;
}

export function judgeJump(jumps, crossing) {
  const target = crossing - rules.lead;
  const closest = jumps
    .filter(t => Math.abs(t - target) <= rules.history)
    .reduce((pick, t) => pick === null || Math.abs(t - target) < Math.abs(pick - target) ? t : pick, null);
  if (closest === null) return 'miss';
  if (closest < target - rules.early) return 'early';
  if (closest > target + rules.late) return 'late';
  return 'clean';
}

export function scoreBeat(state, verdicts) {
  if (verdicts.every(v => v === 'clean')) {
    state.streak++;
    state.best = Math.max(state.best, state.streak);
    return true;
  }
  state.streak = 0;
  return false;
}

export const gradeFor = best => best >= 25 ? '★★★' : best >= 10 ? '★★' : best >= 4 ? '★' : null;

export function teamResult(best, completed) {
  return { outcome: !completed ? 'stopped' : best >= 4 ? 'clear' : 'failed',
    headline: !completed ? '이번 판을 마쳤어요' : best >= 4 ? '팀 기록을 세웠어요!' : '다시 박자를 맞춰요', score: best, grade: gradeFor(best) };
}
