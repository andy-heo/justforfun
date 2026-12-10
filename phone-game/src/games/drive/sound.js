const themes = {
  mesa:    { bpm:132, root:43, lead:'triangle', harmony:[0,5,7,3], line:[0,7,12,10,7,3,5,3] },
  frost:   { bpm:120, root:46, lead:'sine', harmony:[0,3,8,5], line:[12,7,15,14,12,19,17,15] },
  neon:    { bpm:146, root:36, lead:'sawtooth', harmony:[0,10,3,5], line:[0,12,7,10,3,15,10,7] },
  coast:   { bpm:125, root:48, lead:'triangle', harmony:[0,9,5,7], line:[0,4,7,9,12,9,7,4] },
  caldera: { bpm:138, root:38, lead:'square', harmony:[0,3,1,5], line:[0,7,1,12,3,10,1,7] },
  attic:   { bpm:142, root:48, lead:'sine', harmony:[0,5,2,7], line:[12,7,4,7,16,14,12,9] }
};

function scale(note) { return 440 * 2 ** ((note - 69)/12); }

export function raceSound(audio, course = 'mesa') {
  const theme = themes[course] ?? themes.mesa;
  if (!audio) return { play() {}, update() {}, dispose() {} };
  const mix = audio.createGain();
  mix.gain.value = .59;
  const limiter = audio.createDynamicsCompressor();
  Object.assign(limiter.threshold,{ value:-9 });
  limiter.ratio.value = 12;
  limiter.attack.value = .003;
  limiter.release.value = .12;
  mix.connect(limiter).connect(audio.destination);
  const noise = audio.createBuffer(1,Math.ceil(audio.sampleRate*2),audio.sampleRate);
  const samples = noise.getChannelData(0);
  let seed = 71;
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
    samples[i] = seed/2147483648 - 1;
  }
  const active = new Set();
  let nextBeat = 0, tick = 0, engine, engineGain, engineFilter, tyre, tyreGain, tyreFilter;

  function route(source, destination, at, duration) {
    active.add(source);
    source.onended = () => { source.disconnect(); active.delete(source); };
    source.connect(destination);
    source.start(at);
    if (duration) source.stop(at+duration+.03);
  }
  function envelope(at,duration,volume,destination = mix) {
    const amp = audio.createGain();
    amp.gain.setValueAtTime(.0001,at);
    amp.gain.exponentialRampToValueAtTime(volume,at+Math.min(.018,duration*.2));
    amp.gain.exponentialRampToValueAtTime(.0001,at+duration);
    amp.connect(destination);
    return amp;
  }
  function tone(at,duration,start,end,volume,type = 'triangle',destination = mix) {
    const osc = audio.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(start,at);
    osc.frequency.exponentialRampToValueAtTime(end,at+duration);
    const gain = envelope(at,duration,volume,destination);
    route(osc,gain,at,duration);
    osc.addEventListener('ended',() => gain.disconnect(),{ once:true });
  }
  function hiss(at,duration,low,high,volume,type = 'bandpass') {
    const source = audio.createBufferSource();
    source.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = type;
    filter.Q.value = .76;
    filter.frequency.setValueAtTime(low,at);
    filter.frequency.exponentialRampToValueAtTime(high,at+duration);
    const gain = envelope(at,duration,volume);
    filter.connect(gain);
    route(source,filter,at,duration);
    source.addEventListener('ended',() => { filter.disconnect(); gain.disconnect(); },{ once:true });
  }
  const chord = (at,notes,step = .075,root = 60) => notes.forEach((note,i) =>
    tone(at+i*step,.32,scale(root+note),scale(root+note),.145,i % 2 ? 'sine' : 'triangle'));

  function play(id) {
    if (audio.state !== 'running') return;
    const t = audio.currentTime;
    switch (id) {
      case 'tick': return tone(t,.105,360,285,.16);
      case 'ready': return chord(t,[0,7],.056,68);
      case 'go': return chord(t,[0,5,12],.054,65);
      case 'gas': return tone(t,.095,85,141,.054,'sawtooth');
      case 'brake': return hiss(t,.14,1670,390,.11);
      case 'drift': return hiss(t,.20,1020,2600,.105);
      case 'aim': return tone(t,.085,713,512,.09,'sine');
      case 'use': return tone(t,.18,720,1080,.14);
      case 'miss': return chord(t,[7,4,1],.06,53);
      case 'strike': return chord(t,[0,8],.057,64);
      case 'pickup': return chord(t,[0,4,7,14],.067,72);
      case 'boost':
        hiss(t,.55,280,3900,.41);
        return tone(t,.34,82,280,.22,'sawtooth');
      case 'hit':
        hiss(t,.26,3400,230,.35,'lowpass');
        tone(t,.31,137,42,.43,'sine');
        return tone(t+.045,.135,407,85,.20,'triangle');
      case 'bump': return tone(t,.135,112,41,.22,'sine');
      case 'cone':
        tone(t,.10,259,115,.16,'triangle');
        return hiss(t+.04,.12,920,210,.13);
      case 'wash': return hiss(t,.49,340,1100,.25,'lowpass');
      case 'haze':
        hiss(t,.59,2400,455,.24);
        return chord(t,[12,7,4],.12,52);
      case 'block': return chord(t,[12,5,12],.05,64);
      case 'reset': return chord(t,[0,2,7],.065,56);
      case 'stall': return tone(t,.32,165,48,.19,'square');
      case 'finish': return chord(t,[0,7,9,12],.125,61);
      case 'win':
        hiss(t,.9,570,1400,.15);
        return chord(t,[0,4,7,12,16,19,24],.11,60);
      case 'loss': return chord(t,[12,9,7,5],.128,58);
    }
  }

  function start() {
    engineGain = audio.createGain();
    engineGain.gain.value = 0;
    engineFilter = audio.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 210;
    engineFilter.Q.value = 1.7;
    engineFilter.connect(engineGain).connect(mix);
    engine = ['sawtooth','triangle'].map(type => {
      const osc = audio.createOscillator();
      osc.type = type;
      route(osc,engineFilter,audio.currentTime);
      return osc;
    });
    tyre = audio.createBufferSource();
    tyre.buffer = noise;
    tyre.loop = true;
    tyreFilter = audio.createBiquadFilter();
    tyreFilter.type = 'bandpass';
    tyreFilter.Q.value = 2.7;
    tyreGain = audio.createGain();
    tyreGain.gain.value = 0;
    tyreFilter.connect(tyreGain).connect(mix);
    route(tyre,tyreFilter,audio.currentTime);
  }

  function music(now) {
    const interval = 60/theme.bpm/4;
    if (!nextBeat || nextBeat < now) nextBeat = now + .045;
    while (nextBeat < now+.125) {
      const beat = tick % 16, bar = Math.floor(tick/16);
      const root = theme.root+theme.harmony[Math.floor(bar/2)%theme.harmony.length];
      const phrase = bar%8 < 4 ? 0 : 12;
      if (beat % 4 === 0) tone(nextBeat,.16,119,44,.20,'sine');
      if (beat === 4 || beat === 12) hiss(nextBeat,.13,2280,720,.10);
      if (beat % 2 === 0) hiss(nextBeat,.055,8350,6150,.049);
      if ([0,3,6,8,11,14].includes(beat)) {
        const note = scale(root+(beat >= 8 ? 7 : 0));
        tone(nextBeat,.18,note,note,.13,'triangle');
      }
      if ([0,2,5,7,8,10,13,15].includes(beat)) {
        const note = scale(root+12+theme.line[(beat+bar)%theme.line.length]+phrase);
        tone(nextBeat,.14,note,note,.071,theme.lead);
        if (beat === 0 || beat === 8) tone(nextBeat,.27,note*.5,note*.5,.061,'sine');
      }
      nextBeat += interval;
      tick = (tick+1) % (Math.round(90 * theme.bpm / 60 / 4) * 16);
    }
  }

  function update(car, mode) {
    if (audio.state !== 'running') return;
    if (!engine) start();
    const now = audio.currentTime, driving = mode === 'race', revving = mode === 'grid' && car?.rev;
    const speed = Math.abs(car?.speed ?? 0), gear = Math.min(3,Math.floor(speed/11));
    const pitch = revving ? 86 + Math.sin(now*21)*14 : 42+gear*12+(speed-gear*11)*3.4;
    engine.forEach((voice,i) => voice.frequency.setTargetAtTime(pitch*(i ? 1.503 : 1),now,.065));
    engineFilter.frequency.setTargetAtTime(185+speed*9+(car?.boost ? 230 : 0),now,.08);
    engineGain.gain.setTargetAtTime(driving || revving ? .065+Math.min(.048,speed*.0011) : 0,now,.10);
    tyreFilter.frequency.setTargetAtTime(car?.drifting ? 1190+Math.abs(car?.slip ?? 0)*120 : 450+speed*19,now,.08);
    tyreGain.gain.setTargetAtTime(driving ? car?.drifting ? .32 : car?.surface === false ? .14 : .011 : 0,now,.08);
    if (mode === 'grid' || driving) music(now);
  }
  function dispose() {
    for (const node of active) { try { node.stop(); } catch {} }
    [engineGain,engineFilter,tyre,tyreGain,tyreFilter,mix,limiter].forEach(node => node?.disconnect());
  }
  return { update, play, dispose };
}
