export class Impulse {
  gravity = null;
  last = -Infinity;
  active = null;

  sample(a, time, { sign = 1, trigger = 3.5, settle = 1.2, min = .035, max = .18, cooldown = .27 } = {}) {
    if (!a) { this.active = null; this.gravity = null; return false; }
    if (!this.gravity) { this.gravity = [...a]; return false; }
    const norm = Math.hypot(...this.gravity);
    const projected = norm > 4 ? sign * (a.reduce((dot, item, i) => dot + item * this.gravity[i], 0) / norm - norm) : 0;
    if (!this.active && Math.abs(projected) < trigger) {
      this.gravity = this.gravity.map((value, i) => value + (a[i] - value) * .065);
    }
    if (time - this.last < cooldown) return false;
    if (!this.active && projected >= trigger) this.active = { at: time };
    if (!this.active) return false;
    const elapsed = time - this.active.at;
    if (elapsed > max) this.active = null;
    else if (projected < settle) {
      this.active = null;
      if (elapsed >= min) { this.last = time; return true; }
    }
    return false;
  }
}
