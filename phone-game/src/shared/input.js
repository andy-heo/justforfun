import { isState } from './protocol.js';

// 폰 한 대에서 온 값 중 최신 것만 남긴다.
export class PadInput {
  state = null;
  buttons = 0;
  values = [];
  shakes = 0;
  seen = 0;
  received = 0;
  #order = -1;
  #epoch;
  #shakeCount = 0;

  get alive() {
    return this.state !== null && performance.now() - this.seen <= 500;
  }

  disconnect() {
    this.seen = -Infinity;
    this.buttons = 0;
    this.values = [];
  }

  // 받아들이면 방금 새로 눌린 버튼(비트)을, 버리면 null을 돌려준다.
  accept(message, now = performance.now()) {
    if (!isState(message)) return null;
    // 페이지 번호로 새로 고침과 늦게 도착한 패킷을 구분해요.
    if (this.#epoch !== undefined && (message.e === undefined || message.e < this.#epoch)) return null;
    const restarted = message.e !== this.#epoch
      || (message.e === undefined && this.#order - message.n >= 600);
    if (!restarted && message.n <= this.#order) return null;
    if (restarted) {
      this.#epoch = message.e;
      this.#shakeCount = 0;
      this.buttons = 0;
    }
    this.#order = message.n;
    this.received++;
    this.seen = now;
    const pressed = message.b & ~this.buttons;
    this.buttons = message.b;
    this.values = message.v ?? [];
    if (message.k !== undefined) {
      this.shakes += (message.k - this.#shakeCount) & 65535;
      this.#shakeCount = message.k;
    }
    this.state = message;
    return pressed;
  }
}
