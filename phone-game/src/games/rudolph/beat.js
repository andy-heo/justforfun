import { tempo } from './run.js';

export function winterBeat(audio) {
  let next = 0;
  let step = 0;
  let bus;
  const voices = new Set();

  function tone(frequency, at, length, volume, shape, falling = frequency) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = shape;
    osc.frequency.setValueAtTime(frequency, at);
    osc.frequency.exponentialRampToValueAtTime(falling, at + length);
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, at + length);
    osc.connect(gain).connect(bus);
    voices.add(osc);
    osc.onended = () => {
      voices.delete(osc);
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(at);
    osc.stop(at + length + .01);
  }

  function ready() {
    if (audio?.state !== 'running') return false;
    if (!bus) {
      bus = audio.createGain();
      bus.gain.value = .28;
      bus.connect(audio.destination);
    }
    return true;
  }

  return {
    tick(clock) {
      const interval = 30 / tempo(clock);
      if (next < clock - interval) next = clock;
      if (!ready()) return;
      while (next <= clock + .06) {
        const at = audio.currentTime + Math.max(0, next - clock);
        if (step % 2 === 0) tone(102, at, .15, .20, 'sine', 49);
        const melody = [392, 0, 523.25, 587.33, 0, 659.25, 523.25, 0, 349.23, 0, 440, 523.25, 0, 587.33, 440, 0];
        const note = melody[step % melody.length];
        if (note) tone(note, at, .21, .037, 'triangle');
        if (step % 4 === 3) tone(1510, at, .074, .021, 'sine', 876);
        step++;
        next += interval;
      }
    },
    hit() {
      if (ready()) tone(185, audio.currentTime, .17, .07, 'triangle', 77);
    },
    reset() {
      next = 0;
      step = 0;
    },
    dispose() {
      for (const voice of voices) voice.stop();
      bus?.disconnect();
    }
  };
}
