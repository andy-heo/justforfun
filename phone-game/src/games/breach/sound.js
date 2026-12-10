const NOTES = [
  [55, 65.41, 73.42, 82.41],
  [55, 61.74, 73.42, 82.41],
  [49, 58.27, 65.41, 73.42],
  [55, 69.30, 73.42, 92.50]
];

export const HAPTICS = {
  fire: [34], miss: [20, 22, 14], hit: [43], weak: [36, 26, 60], blocked: [27, 31, 27],
  kill: [65, 36, 24], civilian: [70, 38, 28], reload: [24, 38, 41],
  empty: [13, 27, 13], chamber: [21, 21, 31], round: [31], charge: [24], link: [41, 28, 48],
  hold: [47], warning: [20, 58, 29], damage: [91, 45, 36], down: [110, 55, 80],
  revive: [29, 38, 51, 43, 57], cover: [31, 30, 44], clear: [42, 48, 74, 50, 107],
  fail: [110, 70, 75], recenter: [22], mode: [20, 28, 24], help: [26, 36, 62]
};

const TONES = {
  fire: [[150, 38, .14, 'sine', .32, 0], [91, 42, .074, 'triangle', .12, .012]],
  miss: [[420, 180, .092, 'sine', .051, .045]],
  hit: [[250, 62, .15, 'triangle', .24, .018], [622, 263, .086, 'sine', .072, .024]],
  weak: [[487, 780, .14, 'sine', .18, .02], [1036, 656, .22, 'triangle', .10, .069]],
  blocked: [[850, 306, .16, 'triangle', .13, .01], [351, 145, .12, 'triangle', .15, .082]],
  shield: [[170, 28, .30, 'triangle', .26, .06], [452, 176, .18, 'sine', .097, .14]],
  runner: [[760, 89, .24, 'triangle', .19, .05], [431, 73, .24, 'square', .045, .11]],
  sentry: [[1290, 580, .16, 'sine', .13, .04], [666, 172, .30, 'triangle', .14, .10]],
  civilian: [[234, 147, .21, 'sine', .16, .035], [207, 139, .20, 'triangle', .13, .13]],
  reload: [[155, 45, .132, 'triangle', .29, 0], [1020, 585, .075, 'triangle', .19, .027], [617, 741, .14, 'sine', .12, .095]],
  round: [[373, 208, .063, 'triangle', .19, 0], [1200, 720, .041, 'triangle', .07, .012]],
  charge: [[385, 612, .066, 'sine', .135, 0], [162, 103, .063, 'triangle', .086, 0]],
  link: [[440, 610, .12, 'triangle', .10, 0], [700, 860, .11, 'sine', .10, .09]],
  chamber: [[358, 618, .088, 'triangle', .13, 0], [195, 135, .094, 'sine', .11, .085]],
  empty: [[262, 133, .081, 'triangle', .17, 0]],
  warning: [[278, 360, .087, 'square', .07, 0], [361, 422, .11, 'sine', .12, .15]],
  damage: [[104, 33, .27, 'triangle', .32, 0]],
  down: [[120, 53, .36, 'sawtooth', .12, 0], [220, 52, .55, 'sine', .17, .15]],
  revive: [[262, 329, .17, 'sine', .13, 0], [415, 587, .19, 'triangle', .14, .10], [784, 988, .31, 'sine', .17, .22]],
  cover: [[554, 740, .12, 'sine', .12, .045], [932, 1109, .19, 'triangle', .11, .14]],
  wave: [[349, 466, .17, 'triangle', .17, 0], [523, 698, .24, 'sine', .12, .11]],
  clear: [[349, 440, .27, 'triangle', .19, 0], [523, 657, .32, 'triangle', .18, .17], [698, 880, .47, 'sine', .22, .34]],
  fail: [[184, 145, .35, 'triangle', .17, 0], [135, 71, .48, 'sine', .23, .18], [86, 42, .50, 'triangle', .12, .34]],
  recenter: [[342, 470, .09, 'sine', .12, 0]],
  mode: [[585, 418, .12, 'triangle', .13, 0]],
  help: [[400, 522, .12, 'triangle', .09, 0], [760, 858, .14, 'sine', .11, .12]],
  intro: [[49, 52, .39, 'triangle', .22, 0], [97, 110, .39, 'sine', .12, .09]]
};

const TEXTURES = {
  fire: [1550, .119, .43, 'lowpass'], hit: [1400, .093, .13, 'bandpass'],
  shield: [1400, .28, .14, 'lowpass'], runner: [840, .17, .12, 'bandpass'],
  sentry: [2360, .18, .10, 'bandpass'], blocked: [2500, .12, .15, 'highpass'],
  empty: [3590, .052, .19, 'highpass'], damage: [855, .20, .23, 'lowpass'],
  down: [540, .33, .165, 'bandpass'], reload: [3360, .12, .19, 'highpass'],
  round: [2680, .045, .19, 'highpass'], charge: [1800, .058, .09, 'bandpass'],
  intro: [3100, .37, .11, 'bandpass']
};

export function createAudio(context, output = context?.destination) {
  const noop = () => {};
  if (!context) return { play: noop, ratchet: noop, music: noop, dispose: noop };
  const master = context.createDynamicsCompressor();
  master.threshold.value = -19;
  master.knee.value = 15;
  master.ratio.value = 8;
  master.attack.value = .004;
  master.release.value = .18;
  const limiter = context.createGain();
  limiter.gain.value = .76;
  master.connect(limiter).connect(output);
  const bed = context.createGain();
  bed.gain.value = .22;
  bed.connect(master);
  const noise = context.createBuffer(1, Math.ceil(context.sampleRate * .45), context.sampleRate);
  const data = noise.getChannelData(0);
  let seed = 1270;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed / 2147483648 - 1;
  }
  let sequence = 0;
  let floorWas = -1;
  let nextBeat = 0;
  let lastShot = 0;
  let duckUntil = -Infinity;

  function envelope(node, to, start, length, volume, attack = .013) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(length * .42, attack));
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    node.connect(gain).connect(to);
    return gain;
  }

  function tone(into, when, from, end, length, type, volume, delay = 0) {
    const start = when + delay;
    const node = context.createOscillator();
    node.type = type;
    node.frequency.setValueAtTime(from, start);
    node.frequency.exponentialRampToValueAtTime(end, start + length);
    const gain = envelope(node, into, start, length, volume);
    node.onended = () => { node.disconnect(); gain.disconnect(); };
    node.start(start);
    node.stop(start + length + .004);
  }

  function play(effect, when = context.currentTime, manual = false, pitch = 1) {
    if (!manual && context.state !== 'running') return;
    const variation = effect === 'fire' ? [.91, 1, 1.09][lastShot++ % 3] : pitch;
    for (const [from, end, length, type, volume, delay] of TONES[effect] ?? []) {
      tone(master, when, from * variation, end * variation, length, type, volume, delay);
    }
    const texture = TEXTURES[effect];
    if (texture) {
      const [frequency, duration, amount, type] = texture;
      const source = context.createBufferSource();
      source.buffer = noise;
      source.playbackRate.value = variation;
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency * variation;
      filter.Q.value = .79;
      source.connect(filter);
      const gain = envelope(filter, master, when, duration, amount, .006);
      source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
      source.start(when, 0);
      source.stop(when + duration + .006);
    }
    if (effect === 'damage' || effect === 'down' || effect === 'clear' || effect === 'fail') {
      duckUntil = when + .66;
      bed.gain.cancelScheduledValues(when);
      bed.gain.setTargetAtTime(.065, when, .045);
      bed.gain.setTargetAtTime(.22, duckUntil, .2);
    }
  }

  function ratchet(effect, count, goal, delay = 0, when = context.currentTime, manual = false) {
    const pitch = .76 * 2 ** ((count - 1) / (goal - 1) * .94);
    play(effect, when + delay, manual, pitch);
  }

  function music(floor, active, when = context.currentTime, manual = false) {
    if ((!manual && context.state !== 'running') || !active) return;
    if (floorWas !== floor || nextBeat < when - .24) {
      floorWas = floor;
      nextBeat = when + .04;
      sequence = 0;
    }
    while (nextBeat < when + .14) {
      const note = NOTES[floor][Math.floor(sequence / 4) % 4];
      const beat = sequence % 8;
      if (beat === 0 || beat === 3 || beat === 6) tone(bed, nextBeat, note * (beat === 3 ? 2 : 1), note, .42, 'triangle', .32);
      if (beat % 2 === 1) tone(bed, nextBeat, note * (beat === 5 ? 6 : 4), note * 3, .24, 'sine', .21);
      if (beat === 0 || beat === 4) tone(bed, nextBeat, 108, 36, .16, 'sine', .22);
      sequence++;
      nextBeat += [.31, .285, .27, .243][floor];
    }
  }

  return { play, ratchet, music, dispose() { bed.disconnect(); master.disconnect(); limiter.disconnect(); } };
}
