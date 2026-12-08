import { angleDelta } from '../../platform/sensors.js';
import { upVector } from '../../shared/steering.js';

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const pitchOf = (o) => Number.isFinite(o?.[1]) ? o[1] : null;

export function gestureSettings([hold, up, down] = []) {
  const read = (sample) => sample?.skipped ? null : pitchOf(sample?.orientation);
  const neutral = read(hold);
  const size = (sample, sign) => {
    const value = read(sample);
    if (value === null || neutral === null) return null;
    const change = sign * angleDelta(value, neutral);
    return change >= 9 ? change : null;
  };
  const upward = size(up, 1);
  const downward = size(down, -1);
  return {
    neutral,
    up: clamp((upward ?? 26) * .47, 10, 22),
    down: clamp((downward ?? 26) * .47, 10, 22),
    low: clamp((downward ?? 26) * .55, 12, 26)
  };
}

export class GestureDetector {
  #neutral;
  #previous;
  #samples = [];
  #gravity = 0;
  #lastAction = -Infinity;
  #quietSince;
  #armed = true;
  #duckHold = null;
  #downAt = -Infinity;

  constructor(settings) {
    this.settings = settings;
    this.#neutral = settings.neutral;
  }

  update({ orientation, motion }, now) {
    const pitch = pitchOf(orientation);
    if (this.#neutral === null && pitch !== null) this.#neutral = pitch;
    const tilt = pitch === null ? 0 : angleDelta(pitch, this.#neutral);
    const up = pitch === null ? [0, 1, 0] : upVector(pitch, orientation[2] ?? 0);
    // 중력축에 맞춰 기기마다 다른 가속도 부호를 보정해요.
    const force = motion?.length === 3 && motion.every(Number.isFinite)
      ? motion.reduce((sum, value, index) => sum + value * up[index], 0)
      : null;
    const gap = now - (this.#previous ?? -Infinity);
    this.#previous = now;
    if (gap > 260) {
      this.#samples = [];
      this.#gravity = force ?? 0;
      this.#duckHold = null;
      this.#armed = true;
      this.#downAt = -Infinity;
    } else if (force !== null && Math.abs(this.#gravity) < 3) {
      this.#gravity = force;
    }
    const impulse = force === null || Math.abs(this.#gravity) < 3
      ? 0 : (force - this.#gravity) * Math.sign(this.#gravity);
    if (force !== null && Math.abs(impulse) < 3) this.#gravity += (force - this.#gravity) * .05;

    this.#samples = this.#samples.filter((sample) => now - sample.at <= 170);
    const deltas = pitch === null ? [] : this.#samples.map((sample) => angleDelta(pitch, sample.pitch));
    if (pitch !== null) this.#samples.push({ at: now, pitch });
    const tiltingUp = deltas.some((delta) => delta >= this.settings.up);
    const tiltingDown = deltas.some((delta) => delta <= -this.settings.down);
    const quiet = Math.abs(impulse) < 2.2 && deltas.every((delta) => Math.abs(delta) < 5);
    this.#quietSince = quiet ? (this.#quietSince ?? now) : null;
    if (pitch !== null && tilt <= -this.settings.low && now - this.#downAt <= 330) {
      this.#duckHold = 'tilt';
    }
    const releasedTilt = this.#duckHold === 'tilt' && (pitch === null || tilt > -this.settings.low * .5);
    const releasedMotion = this.#duckHold === 'motion' && now - this.#downAt >= 245
      && (impulse >= 4.1 || tiltingUp);
    if (releasedTilt || releasedMotion) {
      this.#duckHold = null;
      this.#samples = pitch === null ? [] : [{ at: now, pitch }];
      this.#downAt = -Infinity;
      this.#lastAction = now;
      this.#quietSince = null;
      this.#armed = false;
      return { action: releasedMotion && tiltingUp ? 'jump' : null, duckHeld: false };
    }

    let action = null;
    if (!this.#armed && now - this.#lastAction >= 245 && this.#quietSince !== null && now - this.#quietSince >= 45) {
      this.#armed = true;
    }
    if (this.#armed && !this.#duckHold) {
      if (tiltingDown || impulse <= -4.1) {
        action = 'duck';
        this.#downAt = now;
        if (tilt <= -this.settings.low) this.#duckHold = 'tilt';
        else if (impulse <= -4.1 && !tiltingDown) this.#duckHold = 'motion';
      } else if (tiltingUp || impulse >= 4.1) action = 'jump';
      if (action) {
        this.#lastAction = now;
        this.#armed = false;
      }
    }
    return { action, duckHeld: this.#duckHold !== null };
  }
}
