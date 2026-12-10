import {distanceToCup} from './physics.js'
export const relative = n => n === 0 ? 'E' : (n > 0 ? '+' : '−') + Math.abs(n)
export function dailyWind(date,course,holeIndex) {
  const seed = `${date}/${course}/${holeIndex}`
  let hash = 2166136261
  for (const character of seed) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619)
  const angle = (hash & 65535) * (Math.PI * 2 / 65536)
  const strength = .8 + (hash >>> 16) * (2.7 / 65536)
  return [Math.sin(angle) * strength, Math.cos(angle) * strength]
}
export function away(hole, players) {
  return players.filter(p=>!p.done).sort((a,b)=>distanceToCup(hole,b.ball)-distanceToCup(hole,a.ball)||a.player.slot-b.player.slot)[0]
}
export function countback(a,b) {
  const total = s=>s.reduce((n,x)=>n+x,0)
  return total(a)-total(b) || total(a.slice(-3))-total(b.slice(-3)) ||
    a.slice().reverse().reduce((result,value,i)=>result||value-(b.at(-i-1)??0),0)
}
export function rankedStroke(total,scores) {
  const recent=scores.slice(-3).reduce((sum,value)=>sum+value,0)
  const sequence=scores.reduce((key,value)=>(key+value)/16,0)
  return total+(recent+sequence)/512
}
export function holeAwards(values, mode, pot=1) {
  const best = Math.min(...values)
  const winners = values.filter(value=>value===best).length
  return { points:values.map(value=>value===best && (winners===1 || mode==='match') ? (mode==='skins'?pot:1/winners):0),
    pot:mode==='skins' && winners>1 ? pot+1:1 }
}
export function cupCall(strokes,par) {
  return strokes===1?'홀인원!':strokes<=par-3?'알바트로스!':strokes===par-2?'이글!':strokes===par-1?'버디!':strokes===par?'파!':'홀인!'
}
