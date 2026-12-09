export class ClockEstimator {
  samples = [];
  add(sent, host, received) {
    const rtt = received - sent;
    if (!(rtt >= 0 && rtt < 2) || !Number.isFinite(host)) return false;
    this.samples.push({ at: received, rtt, offset: host - (sent + received) * .5 });
    this.samples = this.samples.filter(sample => received - sample.at <= 30).slice(-80);
    return true;
  }

  hostTime(now) {
    let best = null;
    let cost = Infinity;
    for (const sample of this.samples) {
      const pick = sample.rtt + (now - sample.at) * .002;
      if (pick < cost) {
        best = sample;
        cost = pick;
      }
    }
    return best ? now + best.offset : null;
  }
}
