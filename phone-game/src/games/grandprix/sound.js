import { telemetry } from './display.js';

export function createSound(audio) {
  if (!audio) return { engine() {}, tone() {}, dispose() {} };
  const motor = audio.createOscillator();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  motor.type = 'sawtooth';
  filter.type = 'lowpass';
  filter.frequency.value = 480;
  gain.gain.value = 0;
  motor.connect(filter).connect(gain).connect(audio.destination);
  motor.start();
  const tones = new Set();
  return {
    engine(entry, moving) {
      const { speed, revs } = telemetry(entry.car, entry.machine);
      const now = audio.currentTime;
      motor.frequency.setTargetAtTime(44 + speed * .19 + revs * 12, now, .045);
      filter.frequency.setTargetAtTime(225 + speed * 1.1 + entry.controls.gas * 155, now, .08);
      gain.gain.setTargetAtTime(moving ? .016 + entry.controls.gas * .031 : 0, now, .12);
    },
    tone(hz, seconds = .12, type = 'sine') {
      if (audio.state !== 'running') return;
      const wave = audio.createOscillator();
      const volume = audio.createGain();
      const now = audio.currentTime;
      wave.type = type;
      wave.frequency.setValueAtTime(hz, now);
      volume.gain.setValueAtTime(.085, now);
      volume.gain.exponentialRampToValueAtTime(.001, now + seconds);
      wave.connect(volume).connect(audio.destination);
      tones.add(wave);
      wave.onended = () => { tones.delete(wave); wave.disconnect(); volume.disconnect(); };
      wave.start(now);
      wave.stop(now + seconds);
    },
    dispose() {
      motor.stop();
      motor.disconnect();
      filter.disconnect();
      gain.disconnect();
      for (const wave of tones) wave.stop();
    }
  };
}
