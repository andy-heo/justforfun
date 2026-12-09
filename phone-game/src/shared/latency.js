// 왕복 시간(ms) 최근 값들을 모아 편도 지연을 추정한다. 편도 = 왕복 / 2.
export class LatencyWindow {
  #samples = [];
  #size;

  constructor(size = 20) {
    this.#size = size;
  }

  add(roundTrip) {
    this.#samples.push(roundTrip);
    if (this.#samples.length > this.#size) this.#samples.shift();
  }

  clear() {
    this.#samples.length = 0;
  }

  get count() {
    return this.#samples.length;
  }

  get average() {
    if (!this.#samples.length) return null;
    return this.#samples.reduce((sum, value) => sum + value, 0) / this.#samples.length / 2;
  }

  get worst() {
    return this.#samples.length ? Math.max(...this.#samples) / 2 : null;
  }
}

// 폰에서 직접 연결은 보통 10~20ms, 중계는 여기에 약 40ms가 더 걸려요.
export function linkQuality(delayMs, rate) {
  if (delayMs >= 80 || (rate !== null && rate < 20)) return 'poor';
  if (delayMs === null || rate === null) return 'checking';
  return delayMs < 35 && rate >= 40 ? 'good' : 'okay';
}
