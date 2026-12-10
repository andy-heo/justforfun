import { tempo } from './course.js';

function voice(audio, bus, voices, at, frequency, endFrequency, length, volume, shape) {
  const osc = audio.createOscillator();
  const envelope = audio.createGain();
  osc.type = shape;
  osc.frequency.setValueAtTime(frequency, at);
  osc.frequency.exponentialRampToValueAtTime(endFrequency, at + length);
  envelope.gain.setValueAtTime(.0001, at);
  envelope.gain.exponentialRampToValueAtTime(volume, at + Math.min(.012, length / 4));
  envelope.gain.exponentialRampToValueAtTime(.0001, at + length);
  osc.connect(envelope).connect(bus);
  osc.start(at);
  osc.stop(at + length + .008);
  voices.add(osc);
  osc.onended = () => {
    voices.delete(osc);
    osc.disconnect();
    envelope.disconnect();
  };
}

const G = 'triangle', S = 'sine', Q = 'square';
const effects = {
  jump: [[0,430,570,.12,.115,G],[.052,690,820,.145,.095,S]],
  duck: [[0,310,98,.23,.15,G],[.02,89,57,.15,.064,S]],
  land: [[0,119,46,.15,.16,S],[.018,263,192,.065,.036,G]],
  hit: [[0,136,42,.29,.42,S],[.025,320,93,.15,.11,G],[.055,917,782,.16,.08,G],[.114,659,410,.27,.054,G]],
  pass: [[0,1220,950,.09,.072,S]],
  near: [[0,650,780,.12,.097,G],[.06,1080,1170,.16,.078,S]],
  gift: [[0,523,530,.19,.105,G],[.076,784,822,.23,.10,G],[.141,1047,1055,.26,.087,S]],
  chain: [[0,659,665,.22,.092,G],[.054,784,789,.26,.09,G],[.13,988,992,.23,.093,S],[.19,1319,1326,.34,.074,S]],
  miss: [[0,343,188,.20,.084,S]],
  out: [[0,447,401,.16,.105,G],[.11,349,301,.22,.095,G],[.23,261,234,.33,.087,S]],
  win: [[0,523,523,.24,.108,G],[.106,659,659,.24,.104,G],[.19,784,784,.22,.097,G],[.295,1047,1047,.38,.122,S]],
  loss: [[0,440,416,.22,.108,G],[.12,294,266,.38,.109,S]],
  cheer: [[0,829,910,.11,.078,G],[.08,938,1068,.21,.068,S]],
  pressure: [[0,217,167,.26,.123,Q],[.15,353,264,.24,.091,G]]
};

export function winterBeat(audio, offline = false) {
  let next = 0;
  let step = 0;
  const voices = new Set();
  let bus, limiter, snowNoise;
  const lastPlayed = new Map();
  const melody = [392,0,523,587,0,659,523,0,349,0,440,523,0,587,440,0];
  function ready() {
    if (!audio || (!offline && audio.state !== 'running')) return false;
    if (!bus) {
      bus = audio.createGain();
      bus.gain.value = .53;
      limiter = audio.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.knee.value = 8;
      limiter.ratio.value = 12;
      limiter.attack.value = .003;
      limiter.release.value = .12;
      bus.connect(limiter).connect(audio.destination);
    }
    return true;
  }

  function play(name, when = audio?.currentTime ?? 0) {
    if (!effects[name] || !ready()) return;
    if (when - (lastPlayed.get(name) ?? -Infinity) < .055) return;
    lastPlayed.set(name, when);
    for (const [offset, ...note] of effects[name]) voice(audio, bus, voices, when + offset, ...note);
    if (name === 'land' || name === 'hit') crunch(when,.11,.08, name === 'hit' ? 650 : 1100);
  }

  function crunch(at, length, loudness, cutoff) {
    if (!snowNoise) {
      snowNoise = audio.createBuffer(1, Math.ceil(audio.sampleRate * .6), audio.sampleRate);
      const samples = snowNoise.getChannelData(0);
      let seed = 731, smoothed = 0;
      for (let i=0; i<samples.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        smoothed = smoothed*.72 + (seed/2147483648-1)*.28;
        samples[i] = smoothed;
      }
    }
    const sample = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const envelope = audio.createGain();
    sample.buffer = snowNoise;
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    envelope.gain.setValueAtTime(.0001,at);
    envelope.gain.linearRampToValueAtTime(loudness,at+.025);
    envelope.gain.exponentialRampToValueAtTime(.0001,at+length);
    sample.connect(filter).connect(envelope).connect(bus);
    sample.start(at);
    sample.stop(at+length);
    voices.add(sample);
    sample.onended = () => {
      voices.delete(sample);
      sample.disconnect();
      filter.disconnect();
      envelope.disconnect();
    };
  }
  return {
    play,
    tick(clock) {
      const interval = 30 / tempo(clock);
      if (next < clock - interval) next = clock;
      if (!ready()) return;
      while (next <= clock + .055) {
        const at = audio.currentTime + Math.max(0, next - clock);
        if (step % 2 === 0) voice(audio, bus, voices, at, 107, 50, .17, .16, S);
        const note = melody[step % melody.length];
        if (note) voice(audio, bus, voices, at, note, note, .25, .089, G);
        if (step % 4 === 3) voice(audio, bus, voices, at, 1910, 1220, .059, .041, S);
        if (step % 8 === 4) {
          voice(audio, bus, voices, at, 87, 87, .54, .045, S);
          crunch(at,.55,.043,245);
        }
        step++;
        next += interval;
      }
    },
    reset() {
      next = 0;
      step = 0;
    },
    dispose() {
      for (const voice of voices) voice.stop();
      bus?.disconnect();
      limiter?.disconnect();
    }
  };
}
