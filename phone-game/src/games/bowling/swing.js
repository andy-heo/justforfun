import { swing as t } from './tuning.js';

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const angle = (a, b) => ((a - b + 540) % 360) - 180;
const deadzone = (n, d) => Math.sign(n) * Math.max(0, Math.abs(n) - d);

export function addSample(trace, time, orientation) {
  if (!orientation || orientation.some(n => !Number.isFinite(n))) return;
  trace.push([time, ...orientation]);
  while (trace[0][0] < time - t.recordMs) trace.shift();
}

export function readSwing(trace, release, calibration) {
  const first = trace[0];
  const last = trace.at(-1);
  if (!first || last[0] - first[0] < t.minMs || release - last[0] > t.releaseMs) return null;
  if (trace.some((s, i) => i && s[0] - trace[i - 1][0] > t.maxGapMs)) return null;
  const pitch = trace.map(s => angle(s[2], first[2]));
  const sign = calibration?.sign ?? Math.sign(pitch.find(v => Math.abs(v) >= t.minArc) ?? 0);
  if (!sign) return null;
  const arc = pitch.map(v => v * sign);
  const peak = Math.max(...arc);
  const turn = arc.indexOf(peak);
  if (turn < 2 || peak < Math.max(t.minArc, (calibration?.arc ?? 0) * t.arcRatio) ||
      peak - arc.at(-1) < Math.max(t.minForward, (calibration?.arc ?? 0) * t.forwardRatio)) return null;
  // 엄지를 뗄 때의 속도와 회전만 공에 전달해요.
  const recent = trace.findIndex(s => s[0] >= last[0] - t.releaseMs);
  const from = Math.max(turn, recent);
  const duration = last[0] - trace[from][0];
  const rate = duration ? (arc[from] - arc.at(-1)) * 1000 / duration : 0;
  if (rate < Math.max(t.minRate, (calibration?.rate ?? 0) * t.rateRatio)) return null;
  const reference = calibration?.heading ?? first[1];
  const start = trace[Math.max(0, recent - 1)];
  const roll = angle(last[3], start[3]) * 1000 / Math.max(1, last[0] - start[0]);
  return {
    heading: clamp(deadzone(-angle(last[1], reference), t.headingDeadzone), -t.headingLimit, t.headingLimit),
    hook: clamp(deadzone(roll - (calibration?.roll ?? 0), t.rollDeadzone) / t.hookScale, -1, 1),
    speed: clamp(6.9 * Math.sqrt(rate / (calibration?.rate ?? t.stockRate)), t.minSpeed, t.maxSpeed),
    sign, rate, arc: peak, roll, zero: last[1],
    path: trace.filter((_, i) => i % 4 === 0 || i === trace.length - 1)
      .map(s => [-angle(s[1], reference), angle(s[2], first[2])])
  };
}

export function tilt(orientation, zero) {
  if (!orientation || !zero) return 0;
  return clamp(deadzone(angle(orientation[2], zero[2]), t.tiltDeadzone) / t.tiltRange, -1, 1);
}
