import { clamp, strideAt } from './course.js';

export const JUMP_LENGTH = .82;
export const DUCK_ENTER = .18;
export const DUCK_EXIT = .17;
export const STUMBLE_LENGTH = .39;
export const EXIT_LENGTH = 1.07;

const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => {
  const a = clamp(t);
  return a * a * (3 - 2 * a);
};
const point = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

// 등, 목, 고개, 꼬리와 네 발을 따로 움직여요.
const RUN_FEET = [
  [0, -31, 3, 70, 3],
  [.19, -52, 2, 55, 2],
  [.40, -76, 7, 25, 8],
  [.59, -52, 26, 46, 28],
  [.81, -17, 22, 80, 20],
  [1, -31, 3, 70, 3]
];
const DUCK_FEET = [
  [0, -26, 1, 73, 1],
  [.23, -54, 1, 52, 1],
  [.45, -69, 6, 27, 5],
  [.65, -47, 17, 44, 19],
  [.83, -16, 14, 79, 15],
  [1, -26, 1, 73, 1]
];
// 시간, 몸통 옆과 위, 기울기, 목과 머리 각도, 꼬리 각도, 뒤·앞 발 위치.
const JUMP = [
  [0, 0, 72, 0, .97, -.05, -.32, -36, 0, -53, 4, 62, 0, 48, 6],
  [.105, -8, 58, -.09, .79, .02, -.52, -43, 0, -58, 1, 56, 0, 43, 2],
  [.22, -1, 109, .29, 1.36, .05, -.10, -77, 47, -61, 59, 44, 81, 58, 86],
  [.39, 10, 151, .09, 1.08, .02, -.06, -39, 113, -61, 103, 62, 122, 41, 109],
  [.52, 14, 130, -.11, .95, -.20, -.20, -42, 81, -63, 78, 73, 86, 52, 84],
  [.66, 10, 79, -.25, .91, -.22, -.06, -62, 44, -51, 36, 70, 0, 54, 9],
  [.74, 6, 58, -.08, .80, -.14, -.34, -48, 5, -63, 14, 47, 0, 67, 1],
  [.82, 0, 72, 0, .97, -.05, -.32, -31, 0, -53, 9, 62, 0, 46, 4]
];
const STUMBLE = [
  [0, 0, 72, 0, .96, -.06, -.32, -36, 0, -57, 3, 62, 0, 45, 1],
  [.093, -14, 66, -.31, .74, -.39, -.75, -70, 23, -48, 9, 52, 0, 22, 3],
  [.19, -20, 52, -.26, .72, -.38, -.86, -56, 15, -76, 22, 48, 0, 48, 2],
  [.28, -11, 61, .16, .93, .18, -.28, -57, 0, -36, 0, 56, 17, 33, 5],
  [.39, 0, 72, 0, .97, -.06, -.32, -31, 0, -53, 3, 62, 0, 45, 1]
];
const EXIT = [
  [0, 0, 72, 0, .97, -.06, -.32, -31, 0, -53, 3, 62, 0, 45, 1],
  [.18, -19, 68, .08, 1.04, .10, -.13, -53, 0, -48, 10, 38, 1, 24, 12],
  [.42, -56, 67, .02, 1.14, -.10, -.23, -89, 0, -77, 12, -5, 5, -22, 1],
  [.68, -104, 65, -.01, .99, -.14, -.31, -128, 0, -137, 5, -57, 2, -72, 1]
];

function keyed(keys, time) {
  const i = keys.findIndex(([at]) => time <= at);
  if (i === 0) return keys[0].slice(1);
  if (i < 0) return keys.at(-1).slice(1);
  const a = keys[i - 1];
  const b = keys[i];
  const t = smooth((time - a[0]) / (b[0] - a[0]));
  return a.slice(1).map((v, j) => mix(v, b[j + 1], t));
}

function feet(keys, phase, index) {
  const row = keyed(keys, ((phase % 1) + 1) % 1);
  return row.slice(index * 2, index * 2 + 2);
}

function grounded(t, low, idle) {
  const phase = strideAt(t);
  const bob = idle ? Math.sin(t * 2.7) * 1.5 : Math.cos(phase * TAU) * 4;
  const lean = idle ? 0 : Math.sin(phase * TAU) * .065;
  const run = [0, 72 + bob, lean, .97 + lean, -.05 + lean, -.32 + lean * 1.8];
  const duck = [4, 47 + bob * .55, -.14 + lean * .47, .20 + lean * .48, -.19 + lean * .7, -.08 + lean];
  const result = run.map((v, i) => mix(v, duck[i], low));
  const offsets = [0, .16, .32, .43];
  for (let leg = 0; leg < 4; leg++) {
    const index = leg < 2 ? 0 : 1;
    const phaseAtFoot = phase + offsets[leg];
    const foot = idle ? (index ? [48 + leg * 5, 0] : [-51 + leg * 8, 0])
      : point(feet(RUN_FEET, phaseAtFoot, index), feet(DUCK_FEET, phaseAtFoot, index), low);
    result.push(...foot);
  }
  return result;
}

export function duckLevel(runner, time) {
  const since = time - runner.duckAt;
  if (since < 0 || !Number.isFinite(since)) return 0;
  const release = runner.held ? Infinity : Math.max(runner.duckUntil, runner.releaseAt);
  return mix(runner.duckFrom, 1, smooth(since / DUCK_ENTER)) * (1 - smooth((time - release) / DUCK_EXIT));
}

export function animationValues(runner, time, idle = false) {
  const base = grounded(time, duckLevel(runner, time), idle);
  const sinceHit = time - runner.hitAt;
  if (sinceHit >= 0 && sinceHit < STUMBLE_LENGTH) {
    const fall = keyed(STUMBLE, sinceHit);
    const previous = runner.hitFrom ?? base;
    const contact = previous.map((v, i) => mix(v, fall[i], smooth(sinceHit / .083)));
    return contact.map((v, i) => mix(v, base[i], smooth((sinceHit - .276) / .114)));
  }
  if (runner.ended !== null && time >= runner.ended) {
    const away = time - runner.ended - STUMBLE_LENGTH;
    const exit = keyed(EXIT, away);
    return base.map((v, i) => mix(v, exit[i], smooth(away / .15)));
  }
  const airborne = time - runner.jumpAt;
  if (airborne >= 0 && airborne < JUMP_LENGTH) {
    const key = keyed(JUMP, airborne);
    const from = runner.jumpFrom ?? base;
    return from.map((v, i) => mix(mix(v, key[i], smooth(airborne / .075)), base[i], smooth((airborne - .704) / .116)));
  }
  return base;
}

export function spectatorValues(time, sinceCheer) {
  const wave = Math.max(0, Math.sin(time * 3.6)) ** 1.8;
  const cheer = sinceCheer >= 0 && sinceCheer < .9 ? Math.sin(sinceCheer / .9 * Math.PI) : 0;
  const lift = wave * .37 + cheer * .63;
  const values = grounded(time, 0, true);
  values[1] += 11 * lift;
  values[2] += .24 * lift;
  values[3] += .34 * lift;
  values[4] += .28 * lift + .06 * Math.sin(time * 7);
  values[5] += .28 * Math.sin(time * 8);
  values[10] -= 18 * lift;
  values[11] += 23 * lift;
  values[12] -= 24 * lift;
  values[13] += 48 * lift;
  return values;
}

function polar([x, y], angle, length) {
  return [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
}

function legAt(hip, toe, direction) {
  const dx = toe[0] - hip[0];
  const dy = toe[1] - hip[1];
  const length = Math.hypot(dx, dy) || 1;
  const hock = Math.sqrt(Math.max(29 * 29 - (length / 2) ** 2, 9));
  return { hip, toe, knee: [(hip[0] + toe[0]) / 2 + dy / length * hock * direction,
    (hip[1] + toe[1]) / 2 - dx / length * hock * direction] };
}

export function skeletonFor(values) {
  const [x, y, pitch, neckAngle, headAngle, tailAngle] = values;
  const root = [x, y];
  const rear = polar(root, pitch + Math.PI, 42);
  const shoulder = polar(root, pitch, 39);
  const flank = polar(root, pitch + Math.PI / 2, 15);
  const neckBase = polar(shoulder, pitch + Math.PI / 2, 5);
  const poll = polar(neckBase, neckAngle, 37);
  const muzzle = polar(poll, headAngle - .17, 32);
  const ear = polar(poll, headAngle + 2.52, 24);
  const antlerBase = polar(poll, headAngle + 1.7, 7);
  const antlerAngle = headAngle + 1.25 + (neckAngle - 1) * .89;
  const antlerMid = polar(antlerBase, antlerAngle + .43, 19);
  const antlerTip = polar(antlerMid, antlerAngle, 21);
  const tail = polar(rear, tailAngle + Math.PI, 25);
  const legs = [rear, rear, shoulder, shoulder].map((joint, i) => {
    const near = i % 2 === 1;
    const hip = [joint[0] + (near ? -2 : 4), joint[1] - (near ? 9 : 13)];
    return legAt(hip, [values[6 + i * 2], values[7 + i * 2]], i < 2 ? 1 : -1);
  });
  return { root, rear, shoulder, flank, neckBase, poll, muzzle, ear, antlerBase, antlerMid, antlerTip, tail, legs };
}

export function verticalShape({ root, poll, muzzle, antlerTip, legs }) {
  return {
    bottom: Math.min(root[1] - 20, ...legs.map(({ toe }) => toe[1] - 3)),
    top: Math.max(root[1] + 19, poll[1] + 12, muzzle[1] + 8, antlerTip[1] + 4)
  };
}
