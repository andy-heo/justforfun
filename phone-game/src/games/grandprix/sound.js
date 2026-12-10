import { telemetry } from './display.js';
import { clamp } from './physics.js';

const REV_VOICES = [
  { hz: 32, harmonics: [1,.60,.33,.18,.10,.08], grit: .16 },
  { hz: 44, harmonics: [.78,.90,.54,.42,.26,.16], grit: .27 },
  { hz: 58, harmonics: [.76,1,.72,.59,.36,.32], grit: .35 },
  { hz: 72, harmonics: [.44,.94,.86,.60,.53,.39], grit: .46 }
];

const TUNES = [
  [45,48,52,55,52,48,43,47], [50,53,57,60,62,57,48,52],
  [48,51,55,58,55,51,46,50], [42,45,49,54,49,45,40,47],
  [43,47,50,55,53,50,41,45], [46,50,53,57,55,53,45,48],
  [47,50,54,59,57,54,45,49]
];

export function engineBlend(rpm) {
  const position = clamp(rpm, 0, 1) * 3;
  return REV_VOICES.map((_, i) => Math.sqrt(Math.max(0, 1 - Math.abs(i - position))));
}

function noiseLoop(audio) {
  const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  const out = buffer.getChannelData(0);
  let noise = 629;
  for (let i = 0; i < out.length; i++) {
    noise = (Math.imul(noise, 1664525) + 1013904223) | 0;
    out[i] = (noise >>> 0) / 2 ** 31 - 1;
  }
  return buffer;
}

function motorLoop(audio, voice, noise) {
  const buffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const out = buffer.getChannelData(0);
  const grit = noise.getChannelData(0);
  const weight = voice.harmonics.reduce((sum, value) => sum + value, voice.grit);
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    const crank = t * Math.PI * 2;
    let cycle = 0;
    for (let h = 0; h < voice.harmonics.length; h++) {
      cycle += Math.sin(crank * voice.hz * (h + 1) + h * .42) * voice.harmonics[h];
    }
    const limiter = voice.hz === 72 ? .78 + .22 * Math.cos(crank * 39) : 1;
    out[i] = (cycle * limiter * (.85 + .15 * Math.sin(crank * 13)) + grit[i] * voice.grit) / weight;
  }
  return buffer;
}

export function createSound(audio, circuit = { seed: 0 }) {
  if (!audio) return { engine() {}, cue() {}, dispose() {} };
  const bus = audio.createGain();
  const guard = audio.createDynamicsCompressor();
  guard.threshold.value = -14;
  guard.knee.value = 12;
  guard.ratio.value = 5;
  guard.attack.value = .004;
  guard.release.value = .15;
  bus.gain.value = .74;
  bus.connect(guard).connect(audio.destination);
  const active = new Set();
  const noise = noiseLoop(audio);
  function loop(buffer, kind, frequency, q = .7) {
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    const filter = audio.createBiquadFilter();
    filter.type = kind;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    gain.gain.value = 0;
    source.buffer = buffer;
    source.loop = true;
    source.connect(filter).connect(gain).connect(bus);
    source.start();
    return { source, filter, gain: gain.gain };
  }
  const motors = REV_VOICES.map((voice) => loop(motorLoop(audio, voice, noise), 'lowpass', 940));
  const wind = loop(noise, 'bandpass', 370, .46);
  const squeal = loop(noise, 'bandpass', 1510, 4.2);
  const rumble = loop(noise, 'lowpass', 165);
  const voices = [...motors, wind, squeal, rumble];
  let beatAt = 0;
  let beat = 0;
  let music = false;
  const track = ['switchyard','sunreach','moonharbor','glassline','breakwater','ember-dunes','cedar-summit'].indexOf(circuit.id);
  const melody = TUNES[Math.max(0,track)];
  const tempo = .24 + circuit.seed % 6 * .012;
  const trackGain = audio.createGain();
  trackGain.gain.value = 0;
  trackGain.connect(bus);

  function transient(at, seconds, gain, setup, output = bus) {
    const envelope = audio.createGain();
    envelope.gain.setValueAtTime(.0001, at);
    envelope.gain.exponentialRampToValueAtTime(Math.max(.001, gain), at + Math.min(.009, seconds * .14));
    envelope.gain.exponentialRampToValueAtTime(.0001, at + seconds);
    envelope.connect(output);
    const { source, filter } = setup(at, envelope);
    active.add(source);
    source.onended = () => { active.delete(source); source.disconnect(); filter?.disconnect(); envelope.disconnect(); };
    source.start(at);
    source.stop(at + seconds + .01);
  }
  function tone(from, to, seconds, gain, kind, at, output) {
    transient(at, seconds, gain, (start, envelope) => {
      const source = audio.createOscillator();
      source.type = kind;
      source.frequency.setValueAtTime(from, start);
      source.frequency.exponentialRampToValueAtTime(to, start + seconds * .85);
      source.connect(envelope);
      return { source };
    }, output);
  }
  function burst(from, to, seconds, gain, q, at, output) {
    transient(at, seconds, gain, (start, envelope) => {
      const source = audio.createBufferSource();
      const filter = audio.createBiquadFilter();
      source.buffer = noise;
      filter.type = 'bandpass';
      filter.Q.value = q;
      filter.frequency.setValueAtTime(from, start);
      filter.frequency.exponentialRampToValueAtTime(to, start + seconds * .9);
      source.connect(filter).connect(envelope);
      return { source, filter };
    }, output);
  }
  function score(key, at, gain = .1, gap = .09) {
    key.forEach((note, i) => tone(note, note * .98, .20, gain, 'triangle', at + i * gap));
  }
  const cue = (name, power = 1, at = audio.currentTime) => {
    if (audio.state !== 'running' && !audio.startRendering) return;
    const gain = clamp(power, .27, 1.25);
    switch (name) {
      case 'throttle': tone(104, 196, .15, .073, 'triangle', at); break;
      case 'brake': burst(740, 330, .13, .11, 2, at); break;
      case 'kerb': burst(335, 120, .105, .23 * gain, 1.1, at); break;
      case 'wall':
        burst(2300, 200, .38, .63 * gain, .65, at);
        tone(210, 53, .26, .20 * gain, 'triangle', at);
        tone(860, 270, .23, .095 * gain, 'square', at + .018);
        break;
      case 'contact': burst(2850, 950, .13, .28 * gain, 2.3, at); tone(310, 110, .09, .075, 'triangle', at); break;
      case 'shift': burst(1550, 850, .07, .09, 1.4, at); tone(215, 168, .065, .072, 'sawtooth', at); break;
      case 'pass': burst(470, 2830, .35, .22, .9, at); burst(2260, 400, .29, .15, .9, at + .125); break;
      case 'dust': burst(1780, 350, .25, .14, .65, at); break;
      case 'assist': score([415,554], at, .070, .10); break;
      case 'reset': score([330,495,660], at, .095, .066); break;
      case 'light': tone(432, 418, .18, .14, 'sine', at); break;
      case 'go':
        tone(862, 805, .36, .16, 'triangle', at);
        burst(960, 390, 1.48, .19, .51, at);
        break;
      case 'lap': score([587,785], at); break;
      case 'qualify': score([494,622,740], at); break;
      case 'win': score([465,587,698,932], at, .14, .105); burst(1070, 420, 1.8, .28, .6, at); break;
      case 'finish': score([392,494,587], at, .115); burst(860, 380, 1.45, .21, .67, at); break;
      case 'miss': score([392,294,220], at, .104, .13); break;
      case 'garage': tone(530, 710, .09, .065, 'triangle', at); break;
    }
  };
  return {
    cue,
    engine(entry, moving, now = audio.currentTime) {
      const { speed, revs, gear } = telemetry(entry.car, entry.machine);
      const gas = entry.controls.gas;
      const rpm = clamp(.09 + (revs / 8) * .53 + speed / 460 + gas * .13, 0, 1);
      engineBlend(rpm).forEach((level, i) => {
        const voice = motors[i];
        voice.source.playbackRate.setTargetAtTime(.64 + rpm * .95 + (typeof gear === 'number' ? gear - 1 : 0) * .031, now, .04);
        voice.filter.frequency.setTargetAtTime(620 + rpm * 1100 + gas * 450, now, .07);
        voice.gain.setTargetAtTime(moving ? level * (.065 + gas * .06) : 0, now, .078);
      });
      wind.filter.frequency.setTargetAtTime(230 + speed * 2.6, now, .09);
      wind.gain.setTargetAtTime(moving ? (speed / 275) ** 1.72 * .13 : 0, now, .11);
      squeal.filter.frequency.setTargetAtTime(1250 + speed * 2.9, now, .06);
      squeal.gain.setTargetAtTime(moving ? clamp((Math.abs(entry.car.slip) - 1.9) / 10, 0, .19) : 0, now, .058);
      rumble.gain.setTargetAtTime(moving && entry.surface !== 'road' ? Math.min(.16, speed * .0016) : 0, now, .075);
      if (moving !== music) {
        trackGain.gain.setTargetAtTime(moving ? .46 : 0, now, .16);
        music = moving;
        if (moving) beatAt = now;
      }
      if (!music || audio.state !== 'running' && !audio.startRendering) return;
      if (beatAt < now - .18) beatAt = now;
      while (beatAt <= now + .13) {
        const note = 440 * 2 ** ((melody[beat % melody.length] - 69) / 12);
        tone(note, note * .995, tempo * 1.16, .088, 'triangle', beatAt, trackGain);
        if (beat % 2 === 0) tone(90, 42, .13, .21, 'sine', beatAt, trackGain);
        if (beat % 2 === 1) burst(4740, 2110, .11, .073, 1.4, beatAt, trackGain);
        beat++;
        beatAt += tempo;
      }
    },
    dispose() {
      for (const { source, filter } of voices) { source.stop(); source.disconnect(); filter.disconnect(); }
      for (const source of active) source.stop();
      trackGain.disconnect();
      bus.disconnect();
      guard.disconnect();
    }
  };
}
