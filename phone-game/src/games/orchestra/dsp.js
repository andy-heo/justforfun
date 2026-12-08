// 소리 재료를 만드는 순수 함수들 (Web Audio 없이도 시험할 수 있어요).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const makeRandom = rng;

// 줄을 튕긴 소리 (Karplus-Strong): 짧은 잡음을 되먹임 필터로 돌려서 기타 줄 소리를 만들어요.
export function karplusStrong(freq, sampleRate, seconds, { damping = .996, bright = .55, seed = 7 } = {}) {
  const random = rng(seed + Math.round(freq));
  const period = Math.max(2, Math.round(sampleRate / freq));
  const length = Math.floor(sampleRate * seconds);
  const out = new Float32Array(length);
  const ring = new Float32Array(period);
  let low = 0;
  for (let i = 0; i < period; i++) {
    // 밝기를 줄이려고 잡음을 한 번 걸러요.
    low += (random() * 2 - 1 - low) * (bright * .9 + .1);
    ring[i] = low;
  }
  let at = 0;
  for (let i = 0; i < length; i++) {
    const next = (at + 1) % period;
    const value = ring[at];
    out[i] = value;
    ring[at] = (value + ring[next]) * .5 * damping;
    at = next;
  }
  // 끝을 부드럽게 닫아요.
  const fade = Math.min(length, 400);
  for (let i = 0; i < fade; i++) out[length - 1 - i] *= i / fade;
  return out;
}

// 방 울림(잔향) 재료: 점점 사라지는 잡음.
export function makeImpulse(sampleRate, seconds, decay = 3, seed = 3) {
  const random = rng(seed);
  const length = Math.floor(sampleRate * seconds);
  const channels = [new Float32Array(length), new Float32Array(length)];
  for (const data of channels) {
    for (let i = 0; i < length; i++) data[i] = (random() * 2 - 1) * (1 - i / length) ** decay;
  }
  return channels;
}

export const peak = (samples) => samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
