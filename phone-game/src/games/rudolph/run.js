import { RUN_LIMIT, clamp, clearanceHeight, iceLag, regionIndex, speedAt } from './course.js';
import { JUMP_LENGTH, STUMBLE_LENGTH, animationValues, duckLevel, skeletonFor, verticalShape } from './motion.js';

export { RUN_LIMIT, courseFromSeed, obstacleProgress, tempo, speedAt, distanceAt } from './course.js';
export { EXIT_LENGTH, JUMP_LENGTH, STUMBLE_LENGTH } from './motion.js';

export const DUCK_LENGTH = .55;
export const INVULNERABILITY = .96;
const LANDING_BUFFER = .20;
export const actionLead = (kind, contact = 0) => {
  const lead = kind === 'jump' ? .36 : .28;
  return lead + iceLag(contact - lead);
};

export function newRunner() {
  return {
    hearts: 3, ended: null, jumpAt: -Infinity, duckAt: -Infinity, duckFrom: 0, duckUntil: -Infinity,
    releaseAt: -Infinity, hitAt: -Infinity, held: false, clears: 0, near: 0, gifts: 0, combo: 0, villageStreak: 0
  };
}

function startDuck(runner, time) {
  runner.duckFrom = duckLevel(runner, time);
  runner.duckAt = time + iceLag(time);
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
    runner.jumpAt = time + iceLag(time);
    runner.duckUntil = -Infinity;
    return true;
  }
  if (action === 'duck') {
    if (!runner.held && time >= runner.duckUntil) startDuck(runner, time);
    runner.duckUntil = time + iceLag(time) + DUCK_LENGTH;
    return true;
  }
  return false;
}

export function landingInputTime(runner, action, time) {
  if (runner.ended !== null || (action !== 'jump' && action !== 'duck')) return null;
  const landing = runner.jumpAt + JUMP_LENGTH;
  const remaining = landing - time;
  return remaining > 0 && remaining <= LANDING_BUFFER ? landing : null;
}

export function runnerPose(runner, time) {
  if (time < runner.hitAt + STUMBLE_LENGTH) return 'hit';
  if (time < runner.jumpAt + JUMP_LENGTH) return 'jump';
  if (duckLevel(runner, time) > .38) return 'duck';
  return 'run';
}

export function resolveObstacle(runner, obstacle) {
  const { at, kind, type } = obstacle;
  if (runner.ended !== null || at < runner.hitAt + INVULNERABILITY) return 'ignored';
  const impact = animationValues(runner, at);
  const { bottom, top } = verticalShape(skeletonFor(impact));
  const height = clearanceHeight(obstacle);
  const margin = kind === 'jump' ? bottom - height : height - top;
  if (type === 'gift') {
    if (margin < 0) return 'miss';
    runner.gifts++;
    if (runner.hearts < 3) runner.hearts++;
    return 'gift';
  }
  if (margin >= 0) {
    runner.clears++;
    runner.combo++;
    if (regionIndex(at) === 1) runner.villageStreak++;
    if (margin < 6) {
      runner.near++;
      return 'near';
    }
    return 'pass';
  }
  runner.combo = 0;
  runner.villageStreak = 0;
  runner.hitFrom = impact;
  runner.hitAt = at;
  runner.jumpAt = -Infinity;
  runner.duckUntil = -Infinity;
  if (--runner.hearts === 0) {
    runner.ended = at;
    return 'out';
  }
  return 'hit';
}

export function scoreTime(runner, elapsed) {
  return Math.round(clamp(runner.ended ?? elapsed, 0, RUN_LIMIT) * 100) / 100;
}

// 표시되는 0.01초 안쪽에서 통과 수를 우선하고, 같을 땐 아슬아슬한 통과를 비교해요.
export function scoreRank(runner, elapsed) {
  return scoreTime(runner, elapsed) + (runner.clears * 256 + runner.near) * 7e-8;
}

export function passStat(runner, opponents, elapsed) {
  const tied = opponents.filter((other) => other !== runner && scoreTime(other,elapsed) === scoreTime(runner,elapsed));
  const rankedByNear = tied.some((other) => other.clears === runner.clears && other.near !== runner.near);
  const rankedByPasses = tied.some((other) => other.clears !== runner.clears);
  return {
    primary: `통과 ${runner.clears}개${!rankedByNear && rankedByPasses ? '로 순위' : ''}`,
    near: `아슬아슬 ${runner.near}번${rankedByNear ? '으로 순위' : ''}`
  };
}

export function raceOrder(a, b, time) {
  const live = Number(a.ended !== null) - Number(b.ended !== null);
  if (live) return live;
  if (a.ended !== null) return scoreRank(b, time) - scoreRank(a, time);
  return b.hearts - a.hearts || b.clears - a.clears || b.near - a.near || b.gifts - a.gifts;
}

export function applyPressure(course, next, time) {
  const obstacle = course.slice(next).find((item) => item.at >= time + 2.4 && item.kind === 'jump' && item.type !== 'gift' && !item.pressure);
  if (obstacle) obstacle.pressure = true;
  return obstacle;
}

export function villageChain(chain, playerId, time) {
  if (regionIndex(time) !== 1 || time - chain.awardedAt < 6) return null;
  const partner = chain.playerId;
  const connected = partner !== playerId && time >= chain.at && time - chain.at <= 1.05;
  chain.at = time;
  chain.playerId = playerId;
  if (!connected) return null;
  chain.awardedAt = time;
  return [partner, playerId];
}

export function roundOutcome(count, clears, score, leadingScore) {
  if (count === 1) return clears ? 'solo' : 'practice';
  if (!clears) return 'practice';
  return score === leadingScore ? 'win' : 'finish';
}

export function clockText(time) {
  const tenths = Math.floor(time * 10 + 1e-6);
  return `${String(Math.floor(tenths / 600)).padStart(2, '0')}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
}

export function speedText(time) {
  return `${Math.round(speedAt(time) * 3.6)} km/h`;
}
