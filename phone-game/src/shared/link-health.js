import { LatencyWindow, linkQuality } from './latency.js';

export const linkSilenceMs = 550;
export const linkReportMs = 500;
export const reportSilenceMs = 2500;

export class PadLinkHealth {
  #latency = { direct: new LatencyWindow(3), relay: new LatencyWindow(3) };
  #started;
  #seen = null;
  #count = 0;
  #rate = null;
  #rateAt;
  #presence = null;

  constructor(now = performance.now()) {
    this.#started = this.#rateAt = now;
  }

  receive(now = performance.now()) {
    this.#seen = now;
    this.#count++;
  }

  latency(path, rtt) {
    if (Number.isFinite(rtt) && rtt >= 0) this.#latency[path]?.add(rtt);
  }

  presence({ hidden, sensors }) {
    if (typeof hidden === 'boolean' && typeof sensors === 'boolean') this.#presence = { hidden, sensors };
  }

  read({ connected, direct, sensors }, now = performance.now()) {
    if (now - this.#rateAt >= 1000) {
      this.#rate = Math.round(this.#count * 1000 / (now - this.#rateAt));
      this.#rateAt = now;
      this.#count = 0;
    }
    const silentMs = Math.max(0, Math.round(now - (this.#seen ?? this.#started)));
    const delay = this.#latency[direct ? 'direct' : 'relay'].average;
    let state = linkQuality(delay, this.#rate);
    if (this.#presence?.hidden) state = 'asleep';
    else if (!connected || silentMs > linkSilenceMs) state = 'offline';
    else if (this.#seen !== null && !(this.#presence?.sensors ?? sensors) && now - this.#started > 1500) state = 'sensors';
    return Object.freeze({ state, delayMs: delay === null ? null : Math.round(delay), rate: this.#rate, direct, silentMs });
  }
}
