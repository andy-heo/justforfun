import { angle, clamp, gripAt, steeringLock } from './physics.js';
import { TUNE } from './tuning.js';

export const aiCount = (grid, players) => grid === 'none' ? 0 : grid === 'few' ? 3 : Math.max(0, 12 - players);
export const GRID_MODES = [
  { id: 'qualifying', name: '퀄리파잉' }, { id: 'random', name: '랜덤 순서' }, { id: 'together', name: '동시 출발' }
];
export function lapCount(option) {
  const number = Number(option);
  return [1, 2, 3, 5].includes(number) ? number : 3;
}

export function lapProgress(distance, samples, laps) {
  return Math.floor(clamp(distance / samples, 0, laps) * 10) / 10;
}

export function lapProgressText(distance, samples, laps) {
  return `${laps}바퀴 중 ${lapProgress(distance, samples, laps).toFixed(1)}바퀴`;
}

export function raceResults(order, samples, laps, started) {
  return order.flatMap((entry, i) => {
    if (!entry.player) return [];
    const place = i + 1;
    const score = started ? scoreFor(entry) : null;
    const time = started ? entry.finishedAt : null;
    const leader = order[0].finishedAt;
    const gap = time === null || leader === null ? 0 : time - leader;
    const detail = time === null ? lapProgressText(started ? entry.timer.distance : 0, samples, laps) :
      lapText(time) + (gap > 0 ? ` · 선두 +${gap.toFixed(2)}초` : '');
    const best = score === null ? '' : ` · 최고 랩 ${lapText(entry.timer.best)}`;
    const penalty = entry.timer.penalty ? ` · ${trackLimitText(entry.timer.penalty)}` : '';
    const status = score === null ? '종료 시 순위 · ' : '';
    return [{ playerId: entry.player.id, place, score, detail, recap: `${order.length}대 중 ${place}위 · ${status}${detail}${penalty}${best}` }];
  });
}

export const trackLimitText = (seconds) => `코스 이탈 +${seconds}초`;

export function timingGap(track, ahead, behind) {
  if (!ahead || !behind) return null;
  if (ahead.finishedAt !== null && behind.finishedAt !== null) return behind.finishedAt - ahead.finishedAt;
  const speed = Math.max(12, (ahead.car.speed + behind.car.speed) / 2);
  return Math.max(0, (ahead.timer.distance - behind.timer.distance) * track.spacing / speed);
}

export const gridModeFor = (id) => GRID_MODES.find((mode) => mode.id === id) ?? GRID_MODES[1];

export const gridPosition = (track, order) => ({
  index: track.size - 4 - 4 * Math.floor(order / 2) - order % 2,
  lateral: order % 2 ? 3.45 : -3.45
});

export function startingPosition(track, order, mode, humans) {
  if (mode !== 'together') return gridPosition(track, order);
  if (order >= humans) return gridPosition(track, order - humans + 2);
  return { index: track.size - 4, lateral: (order - (humans - 1) / 2) * 3.45 };
}

export function qualifyingOrder(entries) {
  return [...entries].sort((a, b) => (a.qualTime ?? Infinity) - (b.qualTime ?? Infinity) ||
    b.timer.distance - a.timer.distance || a.grid - b.grid);
}

export function startingOrder(entries, mode, random = Math.random) {
  if (mode === 'qualifying') return qualifyingOrder(entries);
  const order = [...entries];
  if (mode === 'random') {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  return order;
}

export function raceOrder(entries) {
  return [...entries].sort((a, b) => (a.finishPlace ?? Infinity) - (b.finishPlace ?? Infinity) ||
    b.timer.distance - a.timer.distance || a.grid - b.grid);
}

export function classifyFinishers(entries, finishers, time) {
  for (const entry of finishers) entry.finishedAt = time + entry.timer.penalty;
  entries.filter((entry) => entry.finishedAt !== null)
    .sort((a, b) => a.finishedAt - b.finishedAt || (a.finishPlace ?? Infinity) - (b.finishPlace ?? Infinity) ||
      b.timer.distance - a.timer.distance || a.grid - b.grid)
    .forEach((entry, index) => { entry.finishPlace = index + 1; });
}

export function raceComplete(humans, clock, firstFinish, laps) {
  return humans.every((entry) => entry.finishPlace !== null) ||
    clock >= laps * TUNE.maxSecondsPerLap ||
    (firstFinish !== null && clock - firstFinish >= TUNE.finishWindow);
}

export const scoreFor = (entry) => entry.scorable && entry.timer.best !== null ? Math.round(entry.timer.best * 1000) : null;

export function lapText(seconds) {
  if (seconds === null) return '—';
  const ms = Math.round(Math.max(0, seconds) * 1000);
  return `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}

export function speedPlan(track, machine) {
  const targets = new Float32Array(track.size);
  for (let i = 0; i < track.size; i++) {
    const back = (i - 3 + track.size) % track.size;
    const front = (i + 3) % track.size;
    const curvature = Math.abs(angle(track.heading(front) - track.heading(back))) / (6 * track.spacing);
    const cornerSpeed = Math.sqrt(machine.grip * .78 / Math.max(.0001, curvature - machine.aero * .78));
    targets[i] = Math.min(machine.speed * .94, cornerSpeed);
  }
  // 코너 속도에 맞춰 직선에서 미리 제동해요.
  for (let i = track.size * 2 - 1; i >= 0; i--) {
    const index = i % track.size;
    const next = targets[(index + 1) % track.size];
    targets[index] = Math.min(targets[index], Math.sqrt(next ** 2 + 2 * 25 * track.spacing));
  }
  return targets;
}

export function aiControls(track, entry, grid, time) {
  const { car, index, lateral, machine, pace, targets } = entry;
  const speed = Math.max(0, car.speed);
  const look = 6 + speed * .33;
  const ahead = (index + Math.round(look / track.spacing)) % track.size;
  const fromGrid = Math.max(0, 1 - time / 4);
  let lane = entry.gridLateral * fromGrid + entry.line * (1 - fromGrid);
  let target = targets[(index + 2) % track.size] * pace;
  for (const other of grid) {
    if (entry === other || other.finishPlace !== null) continue;
    const gap = ((other.index - index + track.size) % track.size) * track.spacing;
    if (gap < 2 || gap > 25 || Math.abs(other.lateral - lane) > 3) continue;
    lane = clamp(other.lateral + (other.lateral > 0 ? -3.7 : 3.7), -4.6, 4.6);
    if (Math.abs(lateral - other.lateral) < 2.9 && gap < 15) {
      target = Math.min(target, Math.max(4, other.car.speed + (gap - 7) * 1.7));
    }
  }
  entry.aiLane ??= entry.gridLateral;
  entry.aiLane += clamp(lane - entry.aiLane, -.04, .04);
  const [x, z] = track.point(ahead, entry.aiLane);
  const error = angle(car.heading - Math.atan2(x - car.x, z - car.z));
  const lock = steeringLock(gripAt(machine, speed), speed);
  const steer = Math.abs(error) > Math.PI / 2 ? Math.sign(error) :
    Math.atan(2 * TUNE.wheelbase * Math.sin(error) / Math.max(4, Math.hypot(x - car.x, z - car.z))) / lock;
  return { steer: clamp(steer, -1, 1), gas: clamp((target - speed) / 6, 0, 1), brake: clamp((speed - target - 1) / 7, 0, 1) };
}
