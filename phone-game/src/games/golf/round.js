import {distanceToCup} from './physics.js'
export const relative = n => n === 0 ? 'E' : (n > 0 ? '+' : '−') + Math.abs(n)
export const turnReviewMs = 500
export const shortPutt = (club,distance) => club===3&&distance<6
export function settleHole(par,strokes,result,distance,challenge=false) {
  const limit=par*2
  const gimme=!challenge&&result==='stop'&&distance<=1&&strokes<limit
  const sunk=result==='cup'||gimme
  strokes=Math.min(limit,strokes+Number(result==='penalty'||gimme))
  return {strokes,gimme,sunk,pickup:!challenge&&!sunk&&strokes>=limit}
}
export function canopyClearance(camera,ball,plants) {
  const dx=ball.x-camera.x, dz=ball.z-camera.z
  const length=dx*dx+dz*dz
  let up=camera.y
  if(length<.01)return up
  for(const plant of plants) {
    const fromX=plant.x-camera.x, fromZ=plant.z-camera.z
    const t=(fromX*dx+fromZ*dz)/length
    const footprint=plant.w*.59+.3
    if(fromX*fromX+fromZ*fromZ<footprint*footprint)up=Math.max(up,plant.y+plant.h+.42)
    if(t<0||t>.75||Math.hypot(fromX-dx*t,fromZ-dz*t)>footprint)continue
    const top=plant.y+plant.h+.3
    const sight=camera.y+(ball.y-camera.y)*t
    if(sight<top&&sight>plant.y-.5)up=Math.max(up,Math.min(camera.y+12,(top-ball.y*t)/(1-t)))
  }
  return up
}
export function shotPlaybackRate(club,distance,points,near) {
  return club===3&&distance<10 ? Math.max(.145,(points-1)/1200) : near?.113:.17
}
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
export function holeAwards(values, mode, pot=1) {
  const best = Math.min(...values)
  const winners = values.filter(value=>value===best).length
  return { points:values.map(value=>value===best && (winners===1 || mode==='match') ? (mode==='skins'?pot:1/winners):0),
    pot:mode==='skins' && winners>1 ? pot+1:1 }
}
export function cupCall(strokes,par) {
  return strokes===1?'홀인원!':strokes<=par-3?'알바트로스!':strokes===par-2?'이글!':strokes===par-1?'버디!':strokes===par?'파!':'홀인!'
}
