const motifs = {
  grab: [360], adjust: [535], roll: [100,78], impact: [240], pins: [330,412],
  miss: [205,137], gutter: [220,167,102], cheer: [610,790], practice: [397,520],
  spare: [440,554,660], strike: [392,494,587,784,988], turkey: [392,494,587,784,988,1175],
  winner: [349,440,523,698,880], loss: [349,293]
};
export function createSound(audio) {
  if (!audio) return () => {};
  const master=audio.createDynamicsCompressor();
  master.threshold.value=-12;
  master.ratio.value=6;
  master.connect(audio.destination);
  let seed=711;
  function noise(seconds, impact) {
    const buffer=audio.createBuffer(1,Math.floor(audio.sampleRate*seconds),audio.sampleRate);
    const samples=buffer.getChannelData(0);
    let filtered=0;
    for(let i=0;i<samples.length;i++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const t=i/audio.sampleRate, raw=seed/2147483648-1;
      filtered+=(raw-filtered)*.17;
      samples[i]=impact ? (raw*.63+Math.sin(t*410*Math.PI*2)*.37)*Math.exp(-t*48)
        : filtered*Math.sin(Math.PI*t/seconds)**.6*(.73+.27*Math.sin(t*57));
    }
    return buffer;
  }
  const clack=noise(.14,true), crowd=noise(.93,false);
  function play(kind,strength=1,now=audio.currentTime) {
    const tones=motifs[kind];
    if (!tones) return;
    const impact=kind==='impact', big=['strike','turkey','winner'].includes(kind);
    if(impact || big) {
      const gain=audio.createGain(), source=audio.createBufferSource();
      gain.gain.value=impact ? .22*strength : .35;
      source.buffer=impact ? clack : crowd;
      source.connect(gain).connect(master);
      source.start(now);
    }
    tones.forEach((hz,i)=>{
      const start=now+i*(big?.078:.094), end=start+(impact?.095:big?.34:kind==='gutter'?.26:.15);
      const osc=audio.createOscillator(), gain=audio.createGain();
      osc.type=['impact','gutter','roll'].includes(kind)?'triangle':'sine';
      osc.frequency.setValueAtTime(hz,start);
      osc.frequency.exponentialRampToValueAtTime(hz*(impact?.3:kind==='gutter'?.55:.99),end);
      gain.gain.setValueAtTime(.0001,start);
      gain.gain.exponentialRampToValueAtTime(.085*strength,start+.009);
      gain.gain.exponentialRampToValueAtTime(.0001,end);
      osc.connect(gain).connect(master);
      osc.start(start); osc.stop(end);
    });
  }
  play.dispose=()=>master.disconnect();
  return play;
}
