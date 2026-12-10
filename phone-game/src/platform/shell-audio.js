const phrases = {
  join: [[0, 523], [.075, 659], [.15, 784]],
  ready: [[0, 660], [.075, 880]],
  step: [[0, 784], [.08, 1047]],
  tick: [[0, 440]],
  start: [[0, 880], [.08, 1175]],
  win: [[0, 523], [.12, 659], [.24, 784], [.40, 1047], [.52, 1319]]
};

export function shellCue(audio, name) {
  if (audio?.state !== 'running') return;
  for (const [delay, frequency] of phrases[name] ?? []) {
    const at = audio.currentTime + delay;
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(.001, at);
    envelope.gain.exponentialRampToValueAtTime(.085, at + .018);
    envelope.gain.exponentialRampToValueAtTime(.001, at + .16);
    oscillator.connect(envelope).connect(audio.destination);
    oscillator.start(at);
    oscillator.stop(at + .17);
  }
}
