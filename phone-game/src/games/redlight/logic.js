export const rules = {
  duration: 75, grace: .36, confirm: .11, distance: 29, maxSpeed: 1.75, checkpoint: 5,
  accelFloor: 1.3, spinFloor: 25, accelSpan: 6, spinSpan: 115, decay: .09,
  catchEnergy: .23, cadenceFast: .25, cadenceSlow: .68, cadenceHold: .29, cadenceFade: .36
};
export const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
export const runner = () => ({ distance: 0, caught: 0, out: false, score: null, over: 0, flash: 0, speed: 0, caughtThisTurn: false });

export class Motion {
  energy = 0;
  noiseAccel = 0;
  noiseSpin = 0;
  sample(packet, dt, holding = false) {
    const magnitude = packet?.a ? Math.abs(Math.hypot(...packet.a) - 9.81) : 0;
    const spin = packet?.r ? Math.hypot(...packet.r) : 0;
    if (holding && packet) {
      this.noiseAccel = Math.max(this.noiseAccel, Math.min(1.7, magnitude));
      this.noiseSpin = Math.max(this.noiseSpin, Math.min(30, spin));
    }
    const impulse = clamp(Math.max((magnitude - Math.max(rules.accelFloor, this.noiseAccel * 1.3)) / rules.accelSpan,
      (spin - Math.max(rules.spinFloor, this.noiseSpin * 1.3)) / rules.spinSpan));
    this.energy += (impulse - this.energy) * (1 - Math.exp(-dt / rules.decay));
    return this.energy;
  }
}

export class RunCadence {
  count = null;
  at = -Infinity;
  effort = 0;

  sample(total, time) {
    if (!Number.isInteger(total)) return 0;
    if (this.count !== null && total > this.count) {
      const gap = (time - this.at) / (total - this.count);
      const pace = clamp((rules.cadenceSlow - gap) / (rules.cadenceSlow - rules.cadenceFast));
      this.effort = .43 + .48 * pace;
      this.at = time;
    }
    this.count = total;
    const age = time - this.at - rules.cadenceHold;
    return this.effort * clamp(1 - age / rules.cadenceFade);
  }
}

export function stepRunner(state, energy, phase, since, dt, eliminate) {
  state.flash = Math.max(0, state.flash - dt);
  state.speed = 0;
  if (state.out || state.score !== null) return false;
  if (phase === 'go') {
    state.over = 0;
    state.caughtThisTurn = false;
    state.speed = rules.maxSpeed * clamp((energy - .08) / .79);
    if (state.distance >= rules.distance) state.speed = 0;
    state.distance = Math.min(rules.distance, state.distance + state.speed * dt);
  } else if (since > rules.grace && !state.caughtThisTurn) {
    state.over = energy > rules.catchEnergy ? state.over + dt : 0;
    if (state.over >= rules.confirm) {
      state.caught++;
      state.out = eliminate;
      state.distance = eliminate ? 0 : Math.floor(state.distance / rules.checkpoint) * rules.checkpoint;
      state.flash = .85;
      state.caughtThisTurn = true;
      return true;
    }
  }
  return false;
}

export function compareRaceResults(a, b) {
  if (a.score !== null || b.score !== null) {
    if (a.score === null || b.score === null) return a.score === null ? 1 : -1;
    return Math.round(a.score * 100) - Math.round(b.score * 100);
  }
  return Math.round(b.distance * 10) - Math.round(a.distance * 10) || a.caught - b.caught;
}
