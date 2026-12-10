// 네 가지 악기 소리를 Web Audio로 직접 만들어요. 녹음 파일은 쓰지 않아요.
import { karplusStrong, makeImpulse, makeRandom } from './dsp.js';
import { midiToFreq } from './notation.js';

export const GAME_VOLUME = .74;

export function createSynth(ac, { destination = ac.destination, volume = 1 } = {}) {
  const rate = ac.sampleRate;

  // 마지막 단: 살짝 눌러 주는 압축기 + 방 울림
  const master = ac.createGain();
  master.gain.value = .9;
  const compressor = ac.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 18;
  compressor.ratio.value = 4;
  compressor.attack.value = .004;
  compressor.release.value = .2;
  master.connect(compressor);
  const trim = ac.createGain();
  trim.gain.value = volume;
  compressor.connect(trim);
  trim.connect(destination);

  const bus = ac.createGain();
  bus.connect(master);
  const reverb = ac.createConvolver();
  const [left, right] = makeImpulse(rate, 1.7, 3.2);
  const impulse = ac.createBuffer(2, left.length, rate);
  impulse.copyToChannel(left, 0);
  impulse.copyToChannel(right, 1);
  reverb.buffer = impulse;
  const wet = ac.createGain();
  wet.gain.value = .2;
  bus.connect(reverb);
  reverb.connect(wet);
  wet.connect(master);

  // 잡음 재료 (드럼과 피아노 건반 소리에 써요)
  const random = makeRandom(11);
  const noise = ac.createBuffer(1, rate * 2, rate);
  const noiseData = noise.getChannelData(0);
  for (let i = 0; i < noiseData.length; i++) noiseData[i] = random() * 2 - 1;
  const noiseSource = (when, length, offset = 0) => {
    const source = ac.createBufferSource();
    source.buffer = noise;
    source.start(when, offset % .5, length);
    return source;
  };

  const out = (node) => { node.connect(bus); return node; };

  function envelope(when, peak, attack, decay, floor = .0005) {
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(peak, when + attack);
    gain.gain.exponentialRampToValueAtTime(floor, when + attack + decay);
    return gain;
  }

  function tone(type, freq, when, peak, attack, decay, target, endFreq) {
    const osc = ac.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, when + decay * .5);
    const gain = envelope(when, peak, attack, decay);
    osc.connect(gain);
    gain.connect(target);
    osc.start(when);
    osc.stop(when + attack + decay + .05);
    return { osc, gain };
  }

  // ── 피아노 ──────────────────────────────────────────────
  function piano(when, midi, vel = 1, dur = 1) {
    const freq = midiToFreq(midi);
    const high = Math.max(0, Math.min(1, (midi - 40) / 50));
    const ring = 2.4 - high * 1.5; // 높은 음일수록 빨리 사라져요
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800 + vel * 3200 + high * 1500;
    filter.Q.value = .4;
    const body = ac.createGain();
    body.gain.value = .34 * vel;
    filter.connect(body);
    out(body);
    const voices = [
      tone('triangle', freq, when, .8, .004, ring, filter),
      tone('triangle', freq * 1.004, when, .45, .004, ring * .9, filter),
      tone('sine', freq * 2, when, .32, .003, ring * .55, filter),
      tone('sine', freq * 3.01, when, .13, .002, ring * .3, filter),
      tone('sine', freq * 4.02, when, .06, .002, ring * .18, filter)
    ];
    // 해머가 현을 때리는 짧은 소리
    const hammer = noiseSource(when, .05, midi * .01);
    const band = ac.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = Math.min(5000, freq * 5);
    band.Q.value = 1.2;
    const tick = envelope(when, .08 * vel, .001, .035);
    hammer.connect(band);
    band.connect(tick);
    tick.connect(body);
    return {
      stop(at) {
        for (const { gain } of voices) {
          gain.gain.cancelScheduledValues(at);
          gain.gain.setTargetAtTime(0, at, .06);
        }
      }
    };
  }

  // ── 드럼 ────────────────────────────────────────────────
  function drum(when, voice, vel = 1) {
    const g = ac.createGain();
    g.connect(bus);
    if (voice === 'kick') {
      g.gain.value = 1.05 * vel;
      tone('sine', 150, when, 1, .002, .32, g, 42);
      tone('triangle', 900, when, .25, .001, .025, g, 200);
    } else if (voice === 'snare') {
      g.gain.value = .75 * vel;
      const hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1400;
      const n = envelope(when, .9, .001, .2);
      noiseSource(when, .3).connect(hp);
      hp.connect(n);
      n.connect(g);
      tone('triangle', 230, when, .55, .001, .11, g, 150);
      tone('sine', 340, when, .25, .001, .06, g, 200);
    } else if (voice === 'hat') {
      g.gain.value = .42 * vel;
      const hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7200;
      const n = envelope(when, 1, .001, .055);
      noiseSource(when, .1, .13).connect(hp);
      hp.connect(n);
      n.connect(g);
    } else if (voice === 'tom') {
      g.gain.value = .9 * vel;
      tone('sine', 210, when, 1, .002, .42, g, 105);
      tone('triangle', 420, when, .22, .001, .06, g, 200);
    } else if (voice === 'crash') {
      g.gain.value = .4 * vel;
      const hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4200;
      const n = envelope(when, .9, .002, 1.5);
      noiseSource(when, 1.6, .21).connect(hp);
      hp.connect(n);
      n.connect(g);
    }
  }

  // ── 기타 ────────────────────────────────────────────────
  const strings = new Map();
  function pluck(midi) {
    let buffer = strings.get(midi);
    if (!buffer) {
      const data = karplusStrong(midiToFreq(midi), rate, 1.7, { damping: .9965, bright: .5 });
      buffer = ac.createBuffer(1, data.length, rate);
      buffer.copyToChannel(data, 0);
      strings.set(midi, buffer);
    }
    return buffer;
  }

  function guitar(when, midis, dir = 'D', vel = 1) {
    const body = ac.createBiquadFilter();
    body.type = 'lowpass';
    body.frequency.value = 3600;
    const warm = ac.createBiquadFilter();
    warm.type = 'peaking';
    warm.frequency.value = 220;
    warm.gain.value = 5;
    warm.Q.value = .8;
    const gain = ac.createGain();
    gain.gain.value = .33 * vel;
    body.connect(warm);
    warm.connect(gain);
    out(gain);
    // 내려칠 때는 낮은 줄부터, 올려칠 때는 높은 줄부터 (위쪽 줄 몇 개만)
    const order = dir === 'D' ? midis : [...midis].reverse().slice(0, Math.max(3, midis.length - 1));
    order.forEach((midi, index) => {
      const source = ac.createBufferSource();
      source.buffer = pluck(midi);
      const string = ac.createGain();
      string.gain.value = dir === 'D' ? 1 : .75;
      source.connect(string);
      string.connect(body);
      source.start(when + index * .011);
    });
  }

  // ── 종 ──────────────────────────────────────────────────
  function bell(when, midi, vel = 1) {
    const freq = midiToFreq(midi);
    const g = ac.createGain();
    g.gain.value = .2 * vel;
    out(g);
    // 종소리는 배음이 정수배가 아니라서 맑고 반짝여요.
    for (const [ratio, level, decay] of [[1, 1, 2.2], [2, .55, 1.5], [2.76, .5, 1.1], [5.4, .3, .55], [8.93, .15, .3]]) {
      tone('sine', freq * ratio, when, level, .002, decay, g);
    }
    // 흔들 때 나는 짤랑 소리
    const hp = ac.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 6500;
    hp.Q.value = .9;
    const n = envelope(when, .07 * vel, .001, .09);
    noiseSource(when, .12, midi * .02).connect(hp);
    hp.connect(n);
    n.connect(bus);
  }

  // 박자 맞추기용 딱딱이 소리
  function click(when, accent = false) {
    const g = ac.createGain();
    g.gain.value = accent ? .5 : .36;
    g.connect(master);
    tone('triangle', accent ? 1900 : 1250, when, 1, .001, .05, g);
    tone('sine', accent ? 950 : 625, when, .5, .001, .08, g);
  }

  // 연주 음과 구분되는 작은 박자 표시와 끝인사예요.
  function cue(kind, when) {
    const pattern = {
      offbeat: [[228, 0, .032]], miss: [[95, 0, .032]], good: [[530, 0, .027]],
      perfect: [[940, 0, .033], [1410, .026, .018]],
      challenge: [[659, 0, .044], [880, .07, .042], [1175, .16, .05]],
      win: [[523, 0, .12], [659, .085, .10], [784, .17, .13], [1047, .31, .10]],
      loss: [[440, 0, .10], [330, .12, .09], [262, .24, .10]]
    }[kind];
    pattern?.forEach(([freq, dt, volume]) => tone('sine', freq, when + dt, volume, .003,
      kind === 'win' || kind === 'loss' ? .28 : kind === 'challenge' ? .16 : .072, master));
  }

  function play(instrument, note, when, vel = 1) {
    const level = (note.vel ?? 1) * vel;
    if (instrument === 'piano') return piano(when, note.midi, level, note.dur);
    if (instrument === 'drum') return drum(when, note.voice, level);
    if (instrument === 'guitar') return guitar(when, note.midi, note.dir, level);
    if (instrument === 'bell') return bell(when, note.midi, level);
    return null;
  }

  // 곡을 시작하기 전에 기타 줄 소리를 미리 만들어 두면 첫 소절이 끊기지 않아요.
  function prepare(notes) {
    for (const note of notes) if (Array.isArray(note.midi)) note.midi.forEach(pluck);
  }

  // 게임이 끝나면 남은 소리를 부드럽게 줄여요.
  function close() {
    master.gain.cancelScheduledValues(ac.currentTime);
    master.gain.setTargetAtTime(0, ac.currentTime, .05);
    setTimeout(() => { try { master.disconnect(); trim.disconnect(); } catch { /* 이미 끊겼어요 */ } }, 600);
  }

  return { play, click, cue, prepare, close, master, bus };
}
