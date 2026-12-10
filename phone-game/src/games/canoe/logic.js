import { wheelAngle } from '../../shared/steering.js';

export const rules = {
  duration: 82, length: 68, edge: 6.3, beat: .36, repeat: .36,
  sideDead: .14, drag: 1.26, stroke: { sign: -1, trigger: 3.5, min: .032, max: .18, cooldown: .36 }
};
export const rocks = [
  [16, -2.2], [27, 3.2], [38, -3.5], [49, .55], [59, -2.4]
];
export const courses = { river: { offset: 0, current: .39 }, rapids: { offset: 1.15, current: .64 }, canyon: { offset: -.85, current: .48 } };
export const hazardsFor = course => rocks.map(([s, x], i) => [s, x + (i % 2 ? 1 : -1) * course.offset]);
export const raceScore = boat => Math.round(boat.s * 10) + (boat.score === null ? 0 : 1000 + Math.max(0, Math.round((rules.duration - boat.score) * 10)));
export const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
export const center = s => 5.4 * Math.sin(s * .074) + 1.8 * Math.sin(s * .14);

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

export const boatState = x => ({ x, s: 0, velocity: 0, yaw: 0, spin: 0, score: null, recent: null, strokes: 0, combos: 0, comboAt: -100, hitAt: -100 });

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
  boat.x += slide * dt - (center(boat.s) - center(old)) * .37;
  if (Math.abs(boat.x) > rules.edge) {
    boat.x = Math.sign(boat.x) * rules.edge;
    boat.velocity *= .91;
    boat.spin -= Math.sign(boat.x) * dt * 5;
  }
  let collision = false;
  if (t - boat.hitAt > 1.15 && obstacles.some(([s, x]) => Math.hypot((boat.s - s) * .50, boat.x - x) < 1.12)) {
    boat.hitAt = t;
    boat.x = clamp(boat.x + (boat.x < 0 ? -1 : 1) * 1.05, -rules.edge, rules.edge);
    boat.spin += .84;
    boat.velocity *= .38;
    collision = true;
  }
  if (boat.s >= rules.length) boat.score = t;
  return collision;
}
