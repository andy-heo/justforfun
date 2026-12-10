export const haptics={select:[14], back:[18], hit:[38], putt:[20,12,7], land:[12,34,9], sand:[15,22,10,20,7], water:[32,24,14,32,8], miss:[44,38,32], cup:[26,35,56], win:[30,35,38,35,75], loss:[60,35,22], cheer:[16,25,16], ready:[24,24,38]}
const mixes=new WeakMap()
function output(audio) {
  if(!mixes.has(audio)) {
    const mix=audio.createWaveShaper()
    mix.curve=Float32Array.from({length:513},(_,i)=>.92*Math.tanh((i-256)/256))
    mix.connect(audio.destination)
    mixes.set(audio,mix)
  }
  return mixes.get(audio)
}
const cues={
 select:[[680,420,.07,.12,0]],back:[[460,620,.09,.13,0]],hit:[[720,106,.11,.28,0],[240,72,.09,.2,0]],
 putt:[[930,640,.055,.22,0]],land:[[156,91,.09,.19,0],[126,76,.065,.1,.13]],
 sand:[[400,85,.18,.12,0]],water:[[490,130,.21,.16,0],[860,410,.13,.11,.065]],
 miss:[[210,136,.15,.16,0],[155,95,.19,.11,.13]],cup:[[1350,720,.12,.22,0],[1080,820,.23,.16,.11]],
 win:[[523,523,.15,.16,0],[659,659,.16,.16,.11],[784,784,.23,.18,.22]],
 loss:[[392,350,.22,.14,0],[294,230,.25,.12,.14]],cheer:[[810,1070,.12,.13,0]],ready:[[480,680,.12,.12,0],[760,950,.14,.13,.08]]
}
export function cue(audio,key,power=1,start=audio?.currentTime) {
  if (!audio || !Number.isFinite(start)) return
  for (const [hi,lo,length,volume,offset] of cues[key]??[]) {
    const at=start+offset
    const osc=audio.createOscillator(), gain=audio.createGain()
    osc.type=key==='hit'||key==='sand'?'triangle':'sine'
    osc.frequency.setValueAtTime(hi,at)
    osc.frequency.exponentialRampToValueAtTime(lo,at+length)
    gain.gain.setValueAtTime(.001,at)
    gain.gain.linearRampToValueAtTime(volume*(.6+.4*power),at+.006)
    gain.gain.exponentialRampToValueAtTime(.001,at+length)
    osc.connect(gain).connect(output(audio))
    osc.onended=()=>{osc.disconnect();gain.disconnect()}
    osc.start(at)
    osc.stop(at+length)
  }
}
