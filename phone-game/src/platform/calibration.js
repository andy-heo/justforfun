import { angleDelta } from './sensors.js';
import { upVector, wheelAngle } from '../shared/steering.js';

const directions = { left: '왼쪽', right: '오른쪽', up: '위', down: '아래' };
export const calibrationLimits = {
  stableDegrees: 9, holdSeconds: .8, turnRadians: .42, flickDegrees: 23,
  flickWindow: 230, tapDistance: 24, swipeDistance: 38
};
export const poseText = {
  upright: '화면이 나를 보게 폰을 세워 잡아요.',
  wheel: '폰을 가로로 잡고 양손으로 핸들처럼 들어요.',
  gun: '화면이 위로 오게 잡고 폰 끝으로 모니터를 가리켜요.',
  flat: '화면이 하늘을 보도록 폰을 평평하게 놓아요.'
};

export function stepText(step) {
  const direction = directions[step.direction];
  switch (step.kind) {
    case 'hold': return '그 자세로 잠깐 멈춰요';
    case 'turn': return `핸들을 ${direction}으로 돌려요`;
    case 'aim-center': return '모니터 가운데를 가리켜요';
    case 'shake': return `폰을 ${step.count ?? 1}번 흔들어요`;
    case 'tap': return '화면을 가볍게 눌러요';
    case 'swipe': return `화면을 ${direction}으로 밀어요`;
    case 'flick': return `폰 끝을 ${direction}로 빠르게 튕겨요`;
  }
}

export function matchesPose(pose, orientation) {
  const [x, y, z] = upVector(orientation[1], orientation[2]);
  if (pose === 'wheel') return Math.abs(x) > .67;
  if (pose === 'upright') return y > .7;
  return z > .7;
}

export class CalibrationStep {
  progress = 0;
  #anchor;
  #samples = [];
  #since;
  #shakeStart;

  constructor(step, pose, shakes) {
    this.step = step;
    this.pose = pose;
    this.#shakeStart = shakes;
  }

  sample(orientation, shakes, now) {
    const limits = calibrationLimits;
    const { kind, seconds, direction, count } = this.step;
    if (this.progress === 1) return 1;
    if (kind === 'shake') this.progress = Math.min(1, (shakes - this.#shakeStart) / (count ?? 1));
    if (!orientation) return this.progress;
    const sign = direction === 'left' || direction === 'down' ? -1 : 1;
    if (kind === 'hold' || kind === 'aim-center') {
      const pose = kind === 'aim-center' ? 'gun' : this.pose;
      if (!matchesPose(pose, orientation)) {
        this.#anchor = null;
        this.progress = 0;
      } else {
        if (!this.#anchor || orientation.some((value, i) => Math.abs(angleDelta(value, this.#anchor[i])) > limits.stableDegrees)) {
          this.#anchor = [...orientation];
          this.#since = now;
        }
        this.progress = Math.min(1, (now - this.#since) / ((seconds ?? limits.holdSeconds) * 1000));
      }
    }
    if (kind === 'turn') {
      const angle = wheelAngle(orientation[1], orientation[2]);
      this.progress = matchesPose('wheel', orientation) ? Math.min(1, Math.max(0, sign * angle / limits.turnRadians)) : 0;
    }
    if (kind === 'flick') {
      while (this.#samples.length && now - this.#samples[0].time > limits.flickWindow) this.#samples.shift();
      const moved = this.#samples.reduce((best, { beta }) => Math.max(best, sign * angleDelta(orientation[1], beta)), 0);
      this.progress = Math.min(1, moved / limits.flickDegrees);
      this.#samples.push({ beta: orientation[1], time: now });
    }
    return this.progress;
  }

  gesture(dx, dy) {
    const { kind, direction } = this.step;
    if (kind === 'tap' && Math.hypot(dx, dy) < calibrationLimits.tapDistance) this.progress = 1;
    if (kind === 'swipe') {
      const distance = { left: -dx, right: dx, up: -dy, down: dy }[direction];
      const across = direction === 'left' || direction === 'right' ? dy : dx;
      if (distance >= calibrationLimits.swipeDistance && distance > Math.abs(across)) this.progress = 1;
    }
  }
}
