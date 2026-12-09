import { calibrationLimits as limits } from './calibration.js';
import { shakeLimits } from './sensors.js';
import { upVector } from '../shared/steering.js';

export const RAD = Math.PI / 180;
export const turnDegrees = limits.turnRadians / RAD + 4;
export const poses = {
  upright: [0, 82, 0], wheel: [90, 0, -90], gun: [0, 0, 0], flat: [0, 0, 0]
};
const clamp = (value) => Math.max(0, Math.min(1, value));
const ease = (value) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const ramp = (time, start, duration) => ease((time - start) / duration);
const directions = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
export const shakePeriod = 2 * shakeLimits.reversalWindow;
const shakeSpeed = 2 * Math.PI / (shakePeriod / 1000);
const shakeTravel = 2.4 * shakeLimits.force / (shakeSpeed * shakeSpeed);

export function deviceRight([alpha, beta, gamma]) {
  const a = alpha * RAD, b = beta * RAD, g = gamma * RAD;
  const ca = Math.cos(a), sa = Math.sin(a), sb = Math.sin(b), cb = Math.cos(b);
  const sg = Math.sin(g), cg = Math.cos(g);
  return [ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg];
}

export const mirrorWheel = ([alpha, beta, gamma]) => [alpha + 180, -beta, -gamma];

export function calibrationDemo(pose, step) {
  const { kind, direction } = step;
  const resting = [...poses[kind === 'aim-center' ? 'gun' : pose]];
  const stationary = kind === 'hold' || kind === 'aim-center';
  const sign = direction === 'down' || direction === 'left' ? -1 : 1;
  if (kind === 'flick' && pose === 'upright') resting[1] = sign > 0 ? 64 : 84;
  const holdMs = (step.seconds ?? limits.holdSeconds) * 1000;
  const shakeMs = (step.count ?? 1) * shakePeriod;
  const flickMs = limits.flickWindow * .37;
  const duration = stationary ? holdMs + 800 : kind === 'shake' ? shakeMs + 850 : 1650;

  function sample(time) {
    const orientation = [...resting];
    let x = 0, force = 0, touch;
    if (kind === 'turn') {
      const amount = ramp(time, 220, 360) - ramp(time, 1030, 400);
      orientation[1] += sign * turnDegrees * amount;
    } else if (kind === 'flick') {
      const amount = ramp(time, 310, flickMs) - ramp(time, 860, 530);
      orientation[1] += sign * (limits.flickDegrees + 6) * amount;
    } else if (kind === 'shake' && time >= 150 && time < 150 + shakeMs) {
      const theta = shakeSpeed * (time - 150) / 1000;
      x = shakeTravel * (Math.cos(theta) - 1);
      force = -shakeTravel * shakeSpeed * shakeSpeed * Math.cos(theta);
    } else if (kind === 'tap' || kind === 'swipe') {
      const stroke = kind === 'swipe' ? limits.swipeDistance + 12 : 0;
      const end = kind === 'swipe' ? 850 : 525;
      const [dx, dy] = directions[direction] ?? [0, 0];
      const travel = stroke * ramp(time, 525, end - 525 || 1);
      const contact = ramp(time, 300, 190) - ramp(time, end, 180);
      touch = { dx: dx * travel, dy: dy * travel, contact, direction, released: time >= end };
    }
    const linear = deviceRight(orientation).map((axis) => axis * force);
    const acceleration = upVector(orientation[1], orientation[2]).map((axis, i) => axis * 9.8 + linear[i]);
    return { orientation, linear, acceleration, x, touch };
  }
  return { duration, sample };
}
