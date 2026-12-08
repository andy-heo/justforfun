const RAD = Math.PI / 180;
const clamp = (value) => Math.max(-1, Math.min(1, value));
export const shakeLimits = { force: 5.2, cooldown: 185, reversalWindow: 170, minReversal: 35 };

export function angleDelta(value, zero) {
  return ((value - zero + 540) % 360) - 180;
}

// 폰의 위쪽 모서리는 좌우로 비틀어도 같은 곳을 가리켜요.
export function aimFromOrientation(orientation, zero, range = 35) {
  if (!orientation || !zero) return { x: 0, y: 0 };
  const angles = ([alpha, beta]) => [
    alpha + (Math.cos(beta * RAD) < 0 ? 180 : 0),
    Math.asin(Math.sin(beta * RAD)) / RAD
  ];
  const [yaw, pitch] = angles(orientation);
  const [yawZero, pitchZero] = angles(zero);
  return {
    x: clamp(-angleDelta(yaw, yawZero) / range) || 0,
    y: clamp(-angleDelta(pitch, pitchZero) / range) || 0
  };
}

export class ShakeDetector {
  count = 0;
  #gravity;
  #last = -Infinity;
  #lastShake = -Infinity;
  #stroke;

  // 빠르고 강한 왕복만 세어요. 한 번 센 뒤 같은 왕복을 다시 세지 않아요.
  update(acceleration, now = performance.now(), linear = null) {
    if (!acceleration?.every(Number.isFinite)) return this.count;
    const gap = now - this.#last;
    this.#last = now;
    if (gap > 250) {
      this.#gravity = [...acceleration];
      this.#stroke = null;
    }
    const mix = 1 - Math.exp(-Math.max(0, Math.min(gap, 70)) / 105);
    const dynamic = acceleration.map((value, i) => {
      this.#gravity[i] += (value - this.#gravity[i]) * mix;
      return value - this.#gravity[i];
    });
    const force = linear?.every(Number.isFinite) ? linear : dynamic;
    const strength = Math.hypot(...force);
    if (strength < shakeLimits.force || now - this.#lastShake < shakeLimits.cooldown) return this.count;
    if (!this.#stroke || now - this.#stroke.time > shakeLimits.reversalWindow) {
      this.#stroke = { force, time: now, strength };
    } else {
      const dot = force.reduce((sum, value, i) => sum + value * this.#stroke.force[i], 0);
      if (dot < -.52 * strength * this.#stroke.strength && now - this.#stroke.time >= shakeLimits.minReversal) {
        this.count++;
        this.#lastShake = now;
        this.#stroke = null;
      }
    }
    return this.count;
  }
}
