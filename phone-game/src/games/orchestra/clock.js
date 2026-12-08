// 호스트 시계 맞추기와 박자 맞추기 계산.

// 폰 시계 → 호스트 시계 차이(offset)를 여러 번의 왕복에서 추정해요.
// 왕복이 가장 짧은 표본이 가장 믿을 만해서 그것을 쓰되, 오래된 표본은 조금씩 감점해요(시계가 서서히 어긋나니까).
export class ClockEstimator {
  constructor({ window = 30, agePenalty = .002 } = {}) {
    this.window = window;
    this.agePenalty = agePenalty;
    this.samples = [];
  }

  // sent, received: 폰 시계(초). host: 호스트가 답을 만든 시계(초).
  add(sent, host, received) {
    const rtt = received - sent;
    if (!(rtt >= 0) || rtt > 5) return false;
    this.samples.push({ at: received, rtt, offset: host - (sent + received) / 2 });
    this.samples = this.samples.filter((sample) => received - sample.at <= this.window).slice(-80);
    return true;
  }

  best(now) {
    let pick = null;
    let bestCost = Infinity;
    for (const sample of this.samples) {
      const cost = sample.rtt + (now - sample.at) * this.agePenalty;
      if (cost < bestCost) { bestCost = cost; pick = sample; }
    }
    return pick;
  }

  get count() { return this.samples.length; }
  get ready() { return this.samples.length >= 3; }
  get offset() { return this.best(this.samples.at(-1)?.at ?? 0)?.offset ?? 0; }
  get rtt() { return this.best(this.samples.at(-1)?.at ?? 0)?.rtt ?? Infinity; }
}

// 박자 맞추기: 친 시각들과 컴퓨터가 낸 소리 시각들을 짝지어 평균 어긋남을 구해요.
// 양수 = 소리보다 늦게 침. 이상한 값은 중앙값에서 먼 것부터 버려요.
export function estimateLatency(taps, clicks, interval, { maxAbs = .4 } = {}) {
  const used = new Set();
  const gaps = [];
  for (const tap of taps) {
    let pick = -1;
    let best = interval * .5;
    clicks.forEach((click, index) => {
      const gap = Math.abs(tap - click);
      if (!used.has(index) && gap < best) { best = gap; pick = index; }
    });
    if (pick >= 0) { used.add(pick); gaps.push(tap - clicks[pick]); }
  }
  if (gaps.length < 3) return { ok: false, latency: 0, n: gaps.length, spread: 0 };
  const sorted = [...gaps].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const kept = gaps.filter((gap) => Math.abs(gap - median) <= .12);
  if (kept.length < 3) return { ok: false, latency: 0, n: kept.length, spread: 0 };
  const mean = kept.reduce((a, b) => a + b, 0) / kept.length;
  const spread = Math.sqrt(kept.reduce((a, b) => a + (b - mean) ** 2, 0) / kept.length);
  return {
    ok: Math.abs(mean) <= maxAbs && spread <= .12,
    latency: Math.max(-maxAbs, Math.min(maxAbs, mean)),
    n: kept.length,
    spread
  };
}
