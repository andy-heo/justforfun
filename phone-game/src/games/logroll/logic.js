import { wheelAngle, upVector } from '../../shared/steering.js';

export const rules = {
  duration: 78, stompCooldown: 6, hopTime: .55, fallAt: 1, angleDead: .035, turnRange: .58,
  hop: { trigger: 3.35, min: .033, max: .18, cooldown: .38 }
};
export function compareMatch(a, b) {
  return b.wins - a.wins || b.stomps - a.stomps || b.best - a.best || b.balance - a.balance;
}

export const clamp = (v, a = -1, b = 1) => Math.min(b, Math.max(a, v));
const angle = o => o ? wheelAngle(o[1], o[2]) : 0;

export function tilt(o, calibration = []) {
  if (!o || Math.hypot(...upVector(o[1], o[2]).slice(0, 2)) < .38) return 0;
  const base = angle(calibration.find(s => s.kind === 'hold')?.orientation);
  const raw = angle(o) - base;
  const delta = Math.atan2(Math.sin(raw), Math.cos(raw));
  const taught = calibration.filter(s => s.kind === 'turn')[delta > 0 ? 1 : 0]?.orientation;
  const range = taught ? clamp(Math.abs(angle(taught) - base), .28, .9) : rules.turnRange;
  return Math.sign(delta) * clamp((Math.abs(delta) - rules.angleDead) / range, 0, 1);
}

export function rollAt(t) {
  return (.31 + t * .012 + Math.max(0, t - 52) * .016) * Math.sin(t * (.88 + t * .01)) + .18 * Math.sin(t * 2.1);
}

export function stepBalance(player, input, roll, dt, t) {
  if (player.score !== null) return false;
  const target = clamp(roll + input);
  if (t - player.hopAt > rules.hopTime) player.lean += (target - player.lean) * dt * 4;
  player.samples += dt;
  player.strain += Math.abs(player.lean) * dt;
  const strain = Math.max(0, Math.abs(player.lean) - .24);
  player.risk = clamp(player.risk + dt * (strain * 3.1 - .34), 0, rules.fallAt);
  if (player.risk < rules.fallAt) return false;
  player.score = t;
  return true;
}

export const balancer = () => ({ lean: 0, risk: 0, samples: 0, strain: 0, waves: 0, score: null, hopAt: -Infinity, stompAt: -Infinity });
