import { wheelAngle } from '../../shared/steering.js';

export const rules = {
  duration: 82, length: 68, edge: 6.3, beat: .36, repeat: .36,
  sideDead: .14, drag: 1.26, stroke: { sign: -1, trigger: 3.5, min: .032, max: .18, cooldown: .36 }
};
export const rocks = [
  [16, -2.2], [27, 3.2], [38, -3.5], [49, .55], [59, -2.4]
];
export const courses = { river: { offset: 0, current: .39 }, rapids: { offset: 1.15, current: .64 }, canyon: { offset: -.85, current: .48 } };
export const hazardsFor = (course, seed = 0) => rocks.map(([s, x], i) => [
  s + Math.sin(seed * 2.1 + i * 3.04) * (seed ? 1.5 : 0),
  x + (i % 2 ? 1 : -1) * course.offset + (seed ? Math.sin(seed * 2 + i * 5.14) * .48 : 0)
]);
export const raceScore = boat => Math.round(boat.s * 10) + (boat.score === null ? 0 : 1000 + Math.max(0, Math.round((rules.duration - boat.score) * 10)));
export function compareBoats(a, b) {
  if (a.score !== null && b.score !== null) return a.score - b.score;
  if (a.score !== null || b.score !== null) return a.score !== null ? -1 : 1;
  return b.s - a.s;
}

export const boostGates = [[22, 0], [43, -1.05], [56, 1.05]];
export const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
export const center = (s, course = courses.river) => {
  const bend = 5.4 * Math.sin(s * .074) + 1.8 * Math.sin(s * .14);
  return bend + course.offset * 2.6 * Math.sin(s * .103) + (course === courses.canyon ? 2.5 * Math.sin(s * .18) : 0);
};
export const halfWidth = (s, course = courses.river) =>
  7.1 - (course === courses.canyon ? 1.15 + .95 * Math.sin(s * .19) ** 2 : 0);

export function paddleSide(o, zero) {
  if (!o) return 0;
  const angle = ([, b, g]) => wheelAngle(b, g);
  const delta = angle(o) - (zero ? angle(zero) : 0);
  const d = Math.atan2(Math.sin(delta), Math.cos(delta));
  return Math.abs(d) < rules.sideDead ? 0 : Math.sign(d);
}

export function crews(players) {
  return Array.from({ length: Math.ceil(players.length / 2) }, (_, i) => players.slice(i * 2, i * 2 + 2));
}

export const boatState = x => ({ x, s: 0, velocity: 0, yaw: 0, spin: 0, score: null, recent: null, strokes: 0, combos: 0, comboAt: -100, hitAt: -100, boostAt: -100, gates: 0 });

export function stroke(boat, side, player, t, pair) {
  if (boat.score !== null || Math.abs(side) !== 1) return false;
  boat.strokes++;
  boat.velocity = Math.min(5, boat.velocity + (pair ? .58 : 1.13));
  boat.spin += side * (pair ? .46 : .53);
  const previous = boat.recent;
  if (pair && previous && previous.player !== player && previous.side !== side && t - previous.t <= rules.beat) {
    boat.velocity = Math.min(5, boat.velocity + .31);
    boat.spin *= .24;
    boat.yaw *= .55;
    boat.recent = null;
    boat.comboAt = t;
    boat.combos++;
    return true;
  }
  boat.recent = { side, player, t };
  return false;
}

export function drift(boat, t, dt, course = courses.river, obstacles = rocks) {
  if (boat.score !== null) return false;
  boat.velocity *= Math.exp(-rules.drag * dt);
  boat.spin *= Math.exp(-1.4 * dt);
  boat.yaw = clamp(boat.yaw * Math.exp(-.67 * dt) + boat.spin * dt, -1.33, 1.33);
  const current = course.current + .16 * Math.sin(boat.s * .22);
  const old = boat.s;
  boat.s = Math.min(rules.length, boat.s + dt * (current + boat.velocity * Math.cos(boat.yaw)));
  const slide = Math.sin(boat.yaw) * boat.velocity + .24 * Math.sin(boat.s * .19);
  boat.x += slide * dt - (center(boat.s, course) - center(old, course)) * .37;
  const edge = halfWidth(boat.s, course) - .8;
  if (Math.abs(boat.x) > edge) {
    boat.x = Math.sign(boat.x) * edge;
    boat.velocity *= .91;
    boat.spin -= Math.sign(boat.x) * dt * 5;
  }
  let collision = false;
  for (const [s, x] of obstacles) {
    const longitudinal = (boat.s - s) / 2.94;
    if (Math.abs(longitudinal) >= 1) continue;
    const lateral = 1.67 * Math.sqrt(1 - longitudinal ** 2);
    if (Math.abs(boat.x - x) >= lateral) continue;
    const away = Math.sign(boat.x - x) || (x < 0 ? 1 : -1);
    const target = x + away * (lateral + .06);
    boat.x = Math.abs(target) <= edge ? target : clamp(x - away * (lateral + .06), -edge, edge);
    if (t - boat.hitAt < .34) continue;
    boat.hitAt = t;
    boat.spin -= away * .48;
    boat.velocity *= .48;
    collision = true;
  }
  if (course === courses.canyon) for (const [s, x] of boostGates) {
    if (old < s && boat.s >= s && Math.abs(boat.x - x) < 1.45) {
      boat.velocity = Math.min(5, boat.velocity + 1.8);
      boat.boostAt = t;
      boat.gates++;
    }
  }
  if (boat.s >= rules.length) boat.score = t;
  return collision;
}
