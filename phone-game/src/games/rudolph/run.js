import { BRANCH_HEIGHT, ROCK_HEIGHT, RUN_LIMIT, clamp, speedAt } from './course.js';
import { JUMP_LENGTH, STUMBLE_LENGTH, animationValues, duckLevel, skeletonFor, verticalShape } from './motion.js';

export { RUN_LIMIT, courseFromSeed, obstacleProgress, tempo, speedAt, distanceAt } from './course.js';
export { EXIT_LENGTH, JUMP_LENGTH, STUMBLE_LENGTH } from './motion.js';

export const DUCK_LENGTH = .55;
export const INVULNERABILITY = .96;
export const actionLead = (kind) => kind === 'jump' ? .36 : .27;

export function newRunner() {
  return {
    hearts: 3, ended: null, jumpAt: -Infinity, duckAt: -Infinity, duckFrom: 0, duckUntil: -Infinity,
    releaseAt: -Infinity, hitAt: -Infinity, held: false
  };
}

function startDuck(runner, time) {
  runner.duckFrom = duckLevel(runner, time);
  runner.duckAt = time;
}

export function setRunnerHold(runner, held, time) {
  if (runner.held === held || runner.ended !== null) return;
  if (held && time >= runner.duckUntil) startDuck(runner, time);
  if (!held) runner.releaseAt = time;
  runner.held = held;
}

export function runnerAction(runner, action, time) {
  if (runner.ended !== null || time < runner.hitAt + STUMBLE_LENGTH || time < runner.jumpAt + JUMP_LENGTH) return false;
  if (action === 'jump') {
    runner.jumpFrom = animationValues(runner, time);
    runner.jumpAt = time;
    runner.duckUntil = -Infinity;
    return true;
  }
  if (action === 'duck') {
    if (!runner.held && time >= runner.duckUntil) startDuck(runner, time);
    runner.duckUntil = time + DUCK_LENGTH;
    return true;
  }
  return false;
}

export function runnerPose(runner, time) {
  if (time < runner.hitAt + STUMBLE_LENGTH) return 'hit';
  if (time < runner.jumpAt + JUMP_LENGTH) return 'jump';
  if (duckLevel(runner, time) > .38) return 'duck';
  return 'run';
}

export function meetObstacle(runner, obstacle) {
  const { at, kind } = obstacle;
  if (runner.ended !== null || at < runner.hitAt + INVULNERABILITY) return false;
  const impact = animationValues(runner, at);
  const { bottom, top } = verticalShape(skeletonFor(impact));
  const cleared = kind === 'jump' ? bottom >= ROCK_HEIGHT : top <= BRANCH_HEIGHT;
  if (cleared) return false;
  runner.hitFrom = impact;
  runner.hitAt = at;
  runner.jumpAt = -Infinity;
  runner.duckUntil = -Infinity;
  if (--runner.hearts === 0) runner.ended = at;
  return true;
}

export function scoreTime(runner, elapsed) {
  return Math.round(clamp(runner.ended ?? elapsed, 0, RUN_LIMIT) * 100) / 100;
}

export function clockText(time) {
  const tenths = Math.floor(time * 10 + 1e-6);
  return `${String(Math.floor(tenths / 600)).padStart(2, '0')}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
}

export function speedText(time) {
  return `${Math.round(speedAt(time) * 3.6)} km/h`;
}
