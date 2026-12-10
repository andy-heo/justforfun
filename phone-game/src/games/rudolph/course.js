export const RUN_LIMIT = 210;
export const ROCK_HEIGHT = 47;
export const BRANCH_HEIGHT = 92;
export const regions = [
  { start: 0, name: '달빛 숲', rule: '바위를 넘고 가지 아래로 숙여요' },
  { start: 60, name: '등불 마을', rule: '두 주자가 이어서 통과하면 함께 하트를 받아요' },
  { start: 112, name: '얼어붙은 호수', rule: '얼음에선 조금 먼저 움직여요' },
  { start: 165, name: '새벽 능선', rule: '날아드는 부엉이 아래로 숙여요' }
];

export function regionIndex(time) {
  return time >= regions[3].start ? 3 : time >= regions[2].start ? 2 : time >= regions[1].start ? 1 : 0;
}

export const iceLag = (time) => .065 * clamp(Math.min(time-regions[2].start, regions[3].start-time));

export const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);

export function dailySeed(day = utcDay()) {
  let value = 2166136261;
  for (const char of day) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
}

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const speedAt = (t) => 8 + .098 * t + 8.4 * -Math.expm1(-t / 35);
export const distanceAt = (t) => 16.4 * t + .049 * t * t + 294 * Math.expm1(-t / 35);
export const tempo = (t) => 91 + (speedAt(t) - 8) * 2.6;
export const strideAt = (t) => t * 1.65 + distanceAt(t) * .072;
export const sightDistanceAt = (t) => 31 + speedAt(t) * .69;
export const obstacleProgress = (distance, elapsed, travelled = distanceAt(elapsed)) =>
  (distance - travelled) / sightDistanceAt(elapsed);

export function courseFromSeed(seed, lane = 0) {
  let pool = (seed + Math.imul(lane + 1, 0x83ab9f41)) >>> 0;
  function random() {
    pool = (Math.imul(1664525, pool) + 1013904223) >>> 0;
    return pool / 4294967296;
  }
  const obstacles = [];
  let at = 3.42 + random() * .35;
  let direction;
  let repeated = 0;
  while (at < RUN_LIMIT - 1) {
    const index = obstacles.length;
    const gift = index > 3 && index % 7 === 5;
    const next = random() < .5 ? 'jump' : 'duck';
    const kind = repeated === 3 && next === direction ? (next === 'jump' ? 'duck' : 'jump') : next;
    repeated = kind === direction ? repeated + 1 : 1;
    direction = kind;
    const extra = index > 1 && random() < .31;
    const type = gift ? 'gift' : kind === 'jump' ? (extra ? 'stack' : 'rock')
      : regionIndex(at) === 3 && index % 3 !== 1 ? 'swoop' : (extra ? 'owl' : 'branch');
    obstacles.push({ type, kind, at, distance: distanceAt(at) });
    const ramp = clamp(at / 126);
    const quick = index > 5 && random() < .24 + ramp * .43;
    at += quick ? 1.03 + .36 * (1 - ramp) + random() * .14
      : 1.14 + .65 * (1 - ramp) + random() * (.21 + .32 * (1 - ramp));
  }
  return obstacles;
}

export function clearanceHeight({ type, kind, at, pressure }) {
  if (kind === 'jump') return (type === 'stack' ? 58 : ROCK_HEIGHT) + (pressure ? 5 : 0);
  return BRANCH_HEIGHT + (type === 'owl' ? 7 + 4 * Math.sin(at * 3.7) : type === 'swoop' ? 8 : 0);
}
