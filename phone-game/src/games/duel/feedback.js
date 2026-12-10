const cueNotes = {
  slash: [[340, 130, .14, .15, 'sawtooth']], guard: [[700, 940, .07, .08, 'square']],
  miss: [[240, 105, .17, .15, 'triangle']], dodge: [[420, 760, .16, .12, 'triangle']],
  block: [[990, 502, .20, .17, 'triangle'], [1660, 1360, .13, .10, 'sine']],
  hit: [[170, 45, .24, .23, 'sine'], [350, 120, .09, .09, 'triangle']],
  counter: [[620, 880, .22, .14, 'triangle'], [115, 44, .24, .14, 'sine']],
  power: [[144, 32, .34, .24, 'sine'], [880, 330, .18, .16, 'sawtooth']],
  splash: [[135, 36, .45, .12, 'sine']], cheer: [[580, 870, .15, .12, 'sine']],
  win: [[440, 440, .21, .12, 'triangle'], [554, 554, .21, .12, 'triangle', .13], [740, 740, .40, .15, 'triangle', .26]],
  loss: [[281, 235, .22, .13, 'triangle'], [205, 134, .42, .14, 'triangle', .17]]
};

const noise = { slash: [.16, 2350, .12], miss: [.19, 530, .17], block: [.14, 2430, .12], hit: [.12, 410, .09],
  power: [.26, 1060, .17], counter: [.17, 1340, .11], splash: [.67, 1160, .19], dodge: [.14, 1620, .10] };

export const haptics = {
  slash: 19, guard: 12, miss: [18, 30, 25], dodge: [11, 20, 20],
  block: [31, 30, 38], hit: 105, landed: 28, counter: [25, 26, 67], power: [37, 28, 75],
  win: [35, 45, 48, 55, 94], loss: [145, 75, 64], cheer: [14, 25, 14], ready: [19, 36, 28]
};

export const stickers = ['🔥', '👏', '😮', '🌊'];

export function duelAudio(audio) {
  if (!audio) return { play() {}, breeze() {}, dispose() {} };
  const mix = audio.createGain();
  const compressor = audio.createDynamicsCompressor();
  mix.gain.value = 1.25;
  compressor.threshold.value = -13;
  compressor.ratio.value = 9;
  mix.connect(compressor).connect(audio.destination);
  const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  const values = buffer.getChannelData(0);
  let seed = 8922;
  for (let i = 0; i < values.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    values[i] = seed / 0x80000000 - 1;
  }
  let bed;

  function texture(at, seconds, frequency, volume, loop = false) {
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const envelope = audio.createGain();
    source.buffer = buffer;
    source.loop = loop;
    filter.type = loop ? 'lowpass' : 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = .55;
    envelope.gain.setValueAtTime(.001, at);
    envelope.gain.linearRampToValueAtTime(volume, at + (loop ? .65 : .012));
    if (!loop) envelope.gain.exponentialRampToValueAtTime(.001, at + seconds);
    source.connect(filter).connect(envelope).connect(mix);
    source.start(at, loop ? 0 : (at * .97) % .85);
    if (!loop) source.stop(at + seconds);
    return source;
  }

  return {
    play(kind, variation = 0) {
      if (audio.state !== 'running' && typeof audio.startRendering !== 'function') return;
      const at = audio.currentTime;
      const pitch = kind === 'block' ? [1, .92, 1.12][variation % 3] : 1;
      for (const [start, end, seconds, volume, shape, delay = 0] of cueNotes[kind] ?? []) {
        const osc = audio.createOscillator();
        const envelope = audio.createGain();
        osc.type = shape;
        osc.frequency.setValueAtTime(start * pitch, at + delay);
        osc.frequency.exponentialRampToValueAtTime(end * pitch, at + delay + seconds);
        envelope.gain.setValueAtTime(.001, at + delay);
        envelope.gain.linearRampToValueAtTime(volume, at + delay + .008);
        envelope.gain.exponentialRampToValueAtTime(.001, at + delay + seconds);
        osc.connect(envelope).connect(mix);
        osc.start(at + delay);
        osc.stop(at + delay + seconds);
      }
      if (noise[kind]) texture(at, ...noise[kind]);
    },
    breeze() {
      if (!bed && audio.state === 'running') bed = texture(audio.currentTime, 0, 255, .047, true);
    },
    dispose() {
      bed?.stop();
      mix.disconnect();
      compressor.disconnect();
    }
  };
}
