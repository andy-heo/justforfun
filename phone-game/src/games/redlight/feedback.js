const cues = {
  input: ['triangle', [530, 710], .065],
  turn: ['square', [330, 185], .095],
  hit: ['sawtooth', [185, 72], .11],
  miss: ['triangle', [320, 230, 155], .12],
  win: ['sine', [523, 659, 784, 1047], .13],
  launch: ['triangle', [230, 390], .095],
  wave: ['sine', [260, 410, 620], .11],
  late: ['triangle', [230, 370], .18],
  sync: ['sine', [480, 680, 910], .09]
};
export const haptic = { input: [18], turn: [32, 40, 55], hit: [48, 25, 115], miss: [135, 35, 30],
  late: [45, 55, 70], win: [55, 45, 55, 45, 115], launch: [26, 25, 30], wave: [100], sync: [22, 28, 40] };

export function playCue(audio, key) {
  const [type, notes, duration] = cues[key];
  if (!audio || audio.state !== 'running') return;
  const at = audio.currentTime;
  const gain = audio.createGain();
  const voice = audio.createOscillator();
  voice.type = type;
  notes.forEach((note, i) => voice.frequency.setValueAtTime(note, at + i * duration / notes.length));
  gain.gain.setValueAtTime(.001, at);
  gain.gain.exponentialRampToValueAtTime(type === 'sawtooth' || type === 'square' ? .043 : .078, at + .009);
  gain.gain.exponentialRampToValueAtTime(.001, at + duration);
  voice.connect(gain).connect(audio.destination);
  voice.start(at);
  voice.stop(at + duration + .01);
  voice.onended = () => { voice.disconnect(); gain.disconnect(); };
}
export function signal(p, key) { p.send?.({ type: 'feedback', key }); }
export function vibrate(ctx, event) {
  if (event?.type === 'feedback' && haptic[event.key]) navigator.vibrate?.(haptic[event.key]);
}
