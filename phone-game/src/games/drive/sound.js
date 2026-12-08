const marks = {
  tick: [333,.10,330,'triangle'], go: [520,.29,920,'triangle'],
  use: [450,.16,840,'square'], pickup: [540,.19,970,'sine'], boost: [180,.26,470,'sawtooth'],
  block: [700,.18,400,'triangle'], hit: [95,.21,39,'sawtooth'], bump: [117,.12,50,'triangle'],
  haze: [520,.29,215,'sine'], stall: [165,.22,81,'square'], finish: [560,.5,1030,'triangle']
};

export function raceSound(audio) {
  let engine, engineGain, filter;
  function start() {
    if (!audio || engine || audio.state !== 'running') return;
    engine = audio.createOscillator();
    engineGain = audio.createGain();
    filter = audio.createBiquadFilter();
    filter.frequency.value = 205;
    engineGain.gain.value = 0;
    engine.type = 'sawtooth';
    engine.connect(filter).connect(engineGain).connect(audio.destination);
    engine.start();
  }
  function update(speed, racing) {
    start();
    if (!engine || audio.state !== 'running') return;
    engine.frequency.setTargetAtTime(37 + Math.abs(speed) * 2.4,audio.currentTime,.11);
    engineGain.gain.setTargetAtTime(racing ? .045 : 0,audio.currentTime,.12);
  }
  function play(id) {
    const mark = marks[id];
    if (!mark || audio?.state !== 'running') return;
    const [start,duration,end,type] = mark;
    const at = audio.currentTime;
    const tone = audio.createOscillator(), gain = audio.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(start,at);
    tone.frequency.exponentialRampToValueAtTime(end,at+duration);
    gain.gain.setValueAtTime(.001,at);
    gain.gain.exponentialRampToValueAtTime(type === 'triangle' ? .14 : .058,at+.018);
    gain.gain.exponentialRampToValueAtTime(.001,at+duration);
    tone.connect(gain).connect(audio.destination);
    tone.start(at);
    tone.stop(at+duration+.016);
  }
  function dispose() {
    engine?.stop();
    engine?.disconnect();
    engineGain?.disconnect();
    filter?.disconnect();
  }
  return { update, play, dispose };
}
