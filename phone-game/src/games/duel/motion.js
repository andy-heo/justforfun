import { upVector } from '../../shared/steering.js';
import { motion as t } from './tuning.js';

export const lines = ['horizontal', 'rising', 'vertical', 'falling'];
export const labels = ['가로', '오른쪽 위', '세로', '왼쪽 위'];
export const glyphs = ['━', '╱', '┃', '╲'];
export const lineAngle = (line) => line * Math.PI / 4;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const quantize = (angle) => ((Math.round(angle * 4 / Math.PI) % 4) + 4) % 4;

export function guardAngle(orientation) {
  if (!orientation) return null;
  const [x, y, z] = upVector(orientation[1], orientation[2]);
  if (Math.hypot(x, y) < t.minimumProjection) return null;
  // 중력과 폰의 긴 변이 이루는 각도로 가드 방향을 읽어요.
  return Math.atan2(y, Math.hypot(x, z) * (-Math.sign(x) || 1));
}

export function bladeSample(packet) {
  if (!packet?.r || !packet.o) return null;
  const [alpha, beta, gamma] = packet.r;
  const [x, , z] = upVector(packet.o[1], packet.o[2]);
  // 회전축과 폰 윗변(y)의 외적으로 칼끝의 이동을 구해요.
  const speed = Math.hypot(alpha, beta);
  const projection = Math.hypot(x, z);
  if (speed < Math.abs(gamma) * t.twistFraction) return { speed: 0, line: null };
  if (!speed || projection < t.minimumProjection) return { speed, line: null };
  const vertical = (-alpha * x + beta * z) / projection;
  const lateral = (-alpha * z - beta * x) / projection;
  const alignment = Math.abs(vertical) / speed;
  const line = alignment > t.verticalAlignment ? 2 :
    alignment < t.horizontalAlignment ? 0 : vertical * lateral > 0 ? 1 : 3;
  return { speed, line };
}

export function slashThreshold(noise, peaks) {
  const weakest = peaks.length ? Math.min(...peaks) * t.taughtFraction : t.onset;
  return clamp(Math.max(weakest, noise * t.noiseMultiplier), t.floor, t.ceiling);
}

export const newDetector = () => ({ at: null, arc: null, lock: 0, armed: true });

export function detectSlash(state, sample, at, onset = t.onset) {
  const dt = state.at === null ? 16 : at - state.at;
  const next = { ...state, at };
  if (!sample || dt > t.gapMs) return { state: { ...next, arc: null, armed: false } };
  if (dt <= 0) return { state };
  const { speed, line } = sample;
  if (speed < t.release) return { state: { ...next, arc: null, armed: true } };
  if (!next.armed || at < next.lock) return { state: next };
  const entry = state.arc ?? (speed >= onset ? { start: at, peak: 0, votes: [0, 0, 0, 0] } : null);
  if (!entry) return { state: next };
  if (at - entry.start > t.maxMs) return { state: { ...next, arc: null, armed: false } };
  const votes = [...entry.votes];
  if (line !== null) votes[line] += speed * dt / 1000;
  const peak = Math.max(entry.peak, speed);
  const best = votes.indexOf(Math.max(...votes));
  if (at - entry.start >= t.minMs && votes[best] >= t.minTravel) {
    return { state: { ...next, arc: null, armed: false, lock: at + t.cooldownMs }, slash: { line: best, peak } };
  }
  return { state: { ...next, arc: { ...entry, peak, votes } } };
}
