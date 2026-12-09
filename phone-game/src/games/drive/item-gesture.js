import { wrapAngle } from './car.js';

const windowMs = 750;
const steeringLimit = .23;

export function itemShake(state, { count, angle, now, armed }) {
  const increment = count - state.count;
  const steered = !Number.isFinite(angle) || Number.isFinite(state.angle) &&
    Math.abs(wrapAngle(angle - state.angle)) > steeringLimit;
  state.count = count;
  if (!armed || steered || now - state.at > windowMs || increment < 0 || increment > 1) {
    state.at = -Infinity;
    state.angle = null;
  }
  if (!armed || steered || increment !== 1) return false;
  if (state.angle !== null) {
    state.at = -Infinity;
    state.angle = null;
    return true;
  }
  state.at = now;
  state.angle = angle;
  return false;
}
