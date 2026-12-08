export const RUN_LIMIT = 150;
export const JUMP_LENGTH = .62;
export const DUCK_LENGTH = .39;
export const STUMBLE_LENGTH = .28;
export const INVULNERABILITY = .87;

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const difficulty = (time) => clamp(time / 127);
export const tempo = (time) => 93 + 60 * difficulty(time);

function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function courseFromSeed(seed) {
  const random = randomFrom(seed);
  const obstacles = [];
  let at = 4.8;
  let previous;
  while (at < RUN_LIMIT - .5) {
    const level = difficulty(at);
    const combo = random() < .14 + level * .68 ? (level > .48 && random() < level * .62 ? 3 : 2) : 1;
    for (let i = 0; i < combo && at < RUN_LIMIT - .5; i++) {
      const kind = (previous && random() < .7)
        ? (previous === 'jump' ? 'duck' : 'jump')
        : (random() < .5 ? 'jump' : 'duck');
      obstacles.push({ at, kind });
      previous = kind;
      if (i + 1 < combo) at += 1.36 - .58 * level + random() * .16;
    }
    at += 2.58 - 1.43 * level + random() * .42;
  }
  return obstacles;
}

export function obstacleProgress(at, elapsed) {
  return (at - elapsed) / (3.7 - 1.85 * difficulty(at));
}

export function newRunner() {
  return { hearts: 3, ended: null, jumpAt: -Infinity, duckUntil: -Infinity, hitAt: -Infinity };
}

export function runnerAction(runner, action, time) {
  if (runner.ended !== null || time < runner.hitAt + STUMBLE_LENGTH) return false;
  if (action === 'jump' && time >= runner.jumpAt + JUMP_LENGTH) {
    runner.jumpAt = time;
    runner.duckUntil = -Infinity;
    return true;
  }
  if (action === 'duck' && time >= runner.jumpAt + JUMP_LENGTH) {
    runner.duckUntil = time + DUCK_LENGTH;
    return true;
  }
  return false;
}

export function runnerPose(runner, time, held = false) {
  const airborne = time - runner.jumpAt;
  if (airborne >= 0 && airborne < JUMP_LENGTH) return 'jump';
  if (time < runner.hitAt + STUMBLE_LENGTH) return 'hit';
  if (held || time < runner.duckUntil) return 'duck';
  return 'run';
}

export function meetObstacle(runner, obstacle, held = false) {
  const { at, kind } = obstacle;
  if (runner.ended !== null || at < runner.hitAt + INVULNERABILITY) return false;
  const sinceJump = at - runner.jumpAt;
  const cleared = kind === 'jump' ? sinceJump >= .075 && sinceJump <= .54
    : runnerPose(runner, at, held) === 'duck';
  if (cleared) return false;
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
