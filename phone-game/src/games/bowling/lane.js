import { clamp } from './swing.js';

export const HEAD = 18.3;
export const EDGE = .527;
export const RADIUS = .108;
const PIN = .0645;
export const STEP = 1 / 240;

export function newRack() {
  return Array.from({ length: 4 }, (_, row) =>
    Array.from({ length: row + 1 }, (_, col) => ({
      x: (col - row / 2) * .3048, z: HEAD + row * .264,
      vx: 0, vz: 0, tip: 0, spin: 0, axis: 0, down: false, ball: false
    }))).flat();
}

export function newBall({ x, aim, speed, hook }) {
  return { x, z: 0, vx: Math.sin(aim) * speed, vz: Math.cos(aim) * speed, hook, gutter: false, ball: true };
}

function collide(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const distance = Math.hypot(dx, dz);
  const radius = (a.ball ? RADIUS : PIN) + PIN;
  if (distance > radius) return 0;
  const nx = distance ? dx / distance : 0;
  const nz = distance ? dz / distance : 1;
  const inverse = a.ball ? .22 : 1;
  const overlap = (radius - distance) / (1 + inverse);
  a.x -= nx * overlap * inverse;
  a.z -= nz * overlap * inverse;
  b.x += nx * overlap;
  b.z += nz * overlap;
  const speed = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (speed <= 0) return 0;
  const j = speed * 1.54 / (1 + inverse);
  a.vx -= nx * j * inverse;
  a.vz -= nz * j * inverse;
  b.vx += nx * j;
  b.vz += nz * j;
  return j;
}

export function stepLane(ball, rack, dt, bumpers, nudge) {
  let impact = 0;
  if (ball.gutter) {
    ball.x += (Math.sign(ball.x) * .638 - ball.x) * dt * 12;
    ball.vx = 0;
  } else if (ball.z < HEAD - .35) {
    const dry = clamp((ball.z - 9) / 7, 0, 1);
    ball.vx += (ball.hook * dry * .33 + nudge * .09) * dt;
  }
  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;
  ball.vz *= 1 - .021 * dt;
  if (!ball.gutter && ball.z < HEAD - .25 && Math.abs(ball.x) > EDGE + (bumpers ? -RADIUS : .02)) {
    if (bumpers) {
      ball.x = Math.sign(ball.x) * (EDGE - RADIUS);
      ball.vx *= -.67;
    } else ball.gutter = true;
  }

  for (const pin of rack) {
    const friction = Math.exp(-(pin.down ? 2.9 : 4.2) * dt);
    pin.x += pin.vx * dt;
    pin.z += pin.vz * dt;
    pin.vx *= friction;
    pin.vz *= friction;
    if (pin.down) pin.tip = Math.min(Math.PI / 2, pin.tip + pin.spin * dt);
    if (Math.abs(pin.x) > .76) pin.vx = -Math.sign(pin.x) * Math.abs(pin.vx) * .45;
    if (pin.z > 19.7) pin.vz = -Math.abs(pin.vz) * .42;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < rack.length; i++) {
      const pin = rack[i];
      if (!ball.gutter && ball.z > HEAD - .25 && ball.z < 19.6) impact = Math.max(impact, collide(ball, pin));
      for (let j = i + 1; j < rack.length; j++) impact = Math.max(impact, collide(pin, rack[j]));
      const speed = Math.hypot(pin.vx, pin.vz);
      if (speed > .30 && !pin.down) {
        pin.down = true;
        pin.axis = Math.atan2(pin.vx, pin.vz);
        pin.spin = Math.max(4, Math.min(12, speed * 4));
      }
    }
  }
  return impact;
}

export const snapshot = (ball, rack) => ({
  ball: { ...ball }, rack: rack.map(pin => ({ ...pin }))
});
