import { isState } from './protocol.js';

// 폰 한 대에서 온 값 중 최신 것만 남긴다.
export class PadInput {
  state = null;
  buttons = 0;
  seen = 0;
  received = 0;
  #order = 0;

  // 받아들이면 방금 새로 눌린 버튼(비트)을, 버리면 null을 돌려준다.
  accept(message, now = performance.now()) {
    if (!isState(message)) return null;
    // 직접 연결은 순서가 뒤바뀔 수 있다. 늦게 온 옛 값은 버리고, 순번이 크게 줄면 폰이 다시 시작한 것으로 본다.
    if (message.n <= this.#order && this.#order - message.n < 600) return null;
    this.#order = message.n;
    this.received++;
    this.seen = now;
    const pressed = message.b & ~this.buttons;
    this.buttons = message.b;
    this.state = message;
    return pressed;
  }
}
