export const RUN_LIMIT = 210;
export const ROCK_HEIGHT = 47;
export const BRANCH_HEIGHT = 92;

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const speedAt = (t) => 7.2 + .105 * t + 3.8 * -Math.expm1(-t / 34);
export const distanceAt = (t) => 11 * t + .0525 * t * t + 129.2 * Math.expm1(-t / 34);
export const tempo = (t) => 85 + (speedAt(t) - 7.2) * 3.3;
export const strideAt = (t) => t * 1.78 + distanceAt(t) * .071;

// 속도가 높아질수록 시야를 넓혀요. 가장 빠른 구간에서도 1초 넘게 보여요.
export const sightDistanceAt = (time) => 24 + speedAt(time) * .54;
export const obstacleProgress = (distance, elapsed, travelled = distanceAt(elapsed)) =>
  (distance - travelled) / sightDistanceAt(elapsed);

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
  let at = 6.2;
  let previous;
  let repeats = 0;
  while (at < RUN_LIMIT - 1) {
    const ramp = 1 - Math.pow(7.2 / speedAt(at), 1.4);
    const combo = at > 30 && random() < ramp * .72;
    const alternate = obstacles.length < 3 || repeats >= 2 || random() < .73;
    const kind = alternate ? (previous === 'jump' ? 'duck' : 'jump') : previous;
    repeats = kind === previous ? repeats + 1 : 1;
    obstacles.push({ at, distance: distanceAt(at), kind });
    previous = kind;
    // 연속 장애물 사이에도 착지하고 다시 움직일 시간이 있어요.
    const recovery = combo ? 1.04 + .67 * (1 - ramp) : 1.02 + 3.06 * (1 - ramp);
    at += recovery + random() * (combo ? .26 : .61);
  }
  return obstacles;
}
