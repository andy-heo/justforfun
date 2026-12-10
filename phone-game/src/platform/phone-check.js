const steps = ['기울이기', '흔들기', '화면 누르기'];

export class PhoneCheck {
  #zero;
  #passed = [false, false, false];

  observe(orientation, shakes, tapped) {
    if (orientation) {
      this.#zero ??= [...orientation];
      const distance = (angle, zero) => Math.abs(((angle - zero + 540) % 360) - 180);
      if (Math.hypot(distance(orientation[1], this.#zero[1]), distance(orientation[2], this.#zero[2])) >= 18) {
        this.#passed[0] = true;
      }
    }
    if (shakes > 0) this.#passed[1] = true;
    if (tapped) this.#passed[2] = true;
  }

  display(list) {
    for (const [i, name] of steps.entries()) {
      const item = list.children[i];
      if (item.dataset.done === String(this.#passed[i])) continue;
      item.dataset.done = String(this.#passed[i]);
      item.textContent = this.#passed[i] ? `✓ ${name}` : `${i + 1}. ${name}`;
    }
    return this.#passed.every(Boolean);
  }
}
