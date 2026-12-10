import assert from 'node:assert/strict'
import test from 'node:test'
import game from '../src/games/golf/game.js'
import { holes, height, lie } from '../src/games/golf/course.js'
import { chooseClub, headingToCup, shotPath } from '../src/games/golf/physics.js'
import { SwingDetector } from '../src/games/golf/swing.js'
import { impactLeadMs, replaySwing } from '../src/games/golf/animation.js'
import { away,canopyClearance,countback,cupCall,holeAwards,relative,settleHole,shortPutt,shotPlaybackRate,turnReviewMs } from '../src/games/golf/round.js'

test('holes pick up at double par, count a one-metre gimme and preserve challenge mode',()=>{
  assert.deepEqual(settleHole(4,7,'stop',1),{strokes:8,gimme:true,sunk:true,pickup:false})
  assert.deepEqual(settleHole(4,8,'stop',.8),{strokes:8,gimme:false,sunk:false,pickup:true})
  assert.deepEqual(settleHole(3,5,'penalty',.5),{strokes:6,gimme:false,sunk:false,pickup:true})
  assert.deepEqual(settleHole(5,3,'cup',0),{strokes:3,gimme:false,sunk:true,pickup:false})
  assert.deepEqual(settleHole(3,1,'stop',.5,true),{strokes:1,gimme:false,sunk:false,pickup:false})
  assert.equal(settleHole(4,3,'stop',1.01).gimme,false)
  assert.equal(shortPutt(3,5.99),true)
  assert.equal(shortPutt(3,6),false)
  assert.equal(shortPutt(2,4),false)
  assert.equal(turnReviewMs,500)
})

test('follow camera clears a shrub in the sight line or around the camera',()=>{
  const camera={x:0,y:1,z:0}, ball={x:0,y:.1,z:9}
  const plant={x:0,y:0,z:4,h:2,w:2}
  assert.ok(canopyClearance(camera,ball,[plant])>3)
  assert.ok(canopyClearance(camera,ball,[{...plant,z:0}])>2)
  assert.equal(canopyClearance(camera,ball,[{...plant,x:5}]),camera.y)
})

test('putts inside ten metres finish playback within 1.5 seconds including anticipation',()=>{
  for(const points of [10,90,280])assert.ok((points-1)/shotPlaybackRate(3,9,points,true)+300<=1500)
  assert.equal(shotPlaybackRate(3,10,200,true),.113)
})
import { courseHoles } from '../src/games/golf/course.js'

test('turn order picks the farthest unfinished player with stable slot ties',()=>{
  const a={player:{slot:1},ball:{x:0,z:0},done:false}
  const b={player:{slot:2},ball:{x:0,z:100},done:false}
  const c={player:{slot:3},ball:{x:0,z:0},done:false}
  assert.equal(away(holes[0],[c,b,a]),a)
  a.done=c.done=true
  assert.equal(away(holes[0],[c,b,a]),b)
})

test('skins carry ties and countback breaks equal rounds without changing the displayed total',()=>{
  assert.deepEqual(holeAwards([4,4,5],'skins'),{points:[0,0,0],pot:2})
  assert.deepEqual(holeAwards([5,4,6],'skins',2),{points:[0,2,0],pot:1})
  assert.deepEqual(holeAwards([4,4,5],'match').points,[.5,.5,0])
  assert.ok(countback([2,4,5],[4,4,3])>0)
  assert.deepEqual([9,0,-2].map(relative),['+9','E','−2'])
  assert.equal(cupCall(1,3),'홀인원!')
})

test('each course has nine named holes and replay formats have separate rankings',()=>{
  for(const course of ['pine','coast','dune'])assert.equal(new Set(courseHoles(course).map(h=>h.name)).size,9)
  assert.notEqual(game.variant({course:'coast',holes:'3',mode:'pin'}),game.variant({course:'coast',holes:'3',mode:'drive'}))
})

const address = [8,-72,0]
const trace = [0,0,1,4,10,17,25,29,30,28,24,17,10,3,-4,-10,-16]
function run(detector, points, {touch=()=>true, frame=16, twist=0, putt=false}={}) {
  return points.flatMap((pitch,i)=>{
    const result = detector.sample([8+i*.04,address[1]+pitch,i>=12 ? twist : 0],i*frame,touch(i),putt)
    return result ? [result] : []
  })
}

test('only the return through address fires, and touch must be held throughout',()=>{
  const [hit,...extra] = run(new SwingDetector(address),trace,{twist:14})
  assert.ok(hit.live)
  assert.ok(hit.speed > 350 && hit.speed < 500)
  assert.ok(hit.face > 10 && hit.face < 18)
  assert.equal(extra.length,0)
  assert.equal(run(new SwingDetector(address),trace,{touch:()=>false})[0].live,false)
  assert.equal(run(new SwingDetector(address),trace,{touch:i=>i!==9})[0].live,false)
})

test('walking, grip adjustment, slow tilt and stale samples cannot record a swing',()=>{
  assert.deepEqual(run(new SwingDetector(address),Array.from({length:115},(_,i)=>6*Math.sin(i*.29))),[])
  assert.deepEqual(run(new SwingDetector(address),[0,1,0,7,-6,2,0],{twist:24}),[])
  const slow = trace.flatMap((offset,i)=>Array.from({length:10},(_,j)=>offset+((trace[i+1] ?? offset)-offset)*j/10))
  assert.deepEqual(run(new SwingDetector(address),slow),[])
  assert.deepEqual(run(new SwingDetector(address),trace,{frame:125}),[])
})

test('calibration changes power and a soft putt uses the smaller stroke window',()=>{
  const [hit] = run(new SwingDetector(address,200),trace.map(v=>v*.42),{putt:true,frame:23})
  assert.ok(hit.live)
  const slower = [0,0,2,6,12,20,24,24,21,17,13,9,5,1,-3,-7]
  const [strong] = run(new SwingDetector(address,180),slower)
  const [soft] = run(new SwingDetector(address,360),slower)
  assert.ok(strong.power > soft.power)
})

test('practice animation mirrors both sides of impact and the replay contacts the ball on cue',()=>{
  const detector=new SwingDetector(address)
  const poses=trace.map((pitch,i)=>{
    detector.sample([address[0],address[1]+pitch,0],i*16,false)
    return detector.motion
  })
  assert.ok(Math.max(...poses)>.65)
  assert.ok(poses.at(-1)<-.25)
  assert.equal(replaySwing(-impactLeadMs,1,false),0)
  assert.ok(replaySwing(-150,1,false)>.9)
  assert.equal(replaySwing(0,1,false),0)
  assert.ok(replaySwing(260,1,false)<-.9)
  assert.ok(Math.abs(replaySwing(260,1,true))<.5)
})

test('the course has nine playable greens, all par types and leaderboard variants by hole count',()=>{
  assert.equal(holes.length,9)
  assert.deepEqual(new Set(holes.map(h=>h.par)),new Set([3,4,5]))
  for (const hole of holes) {
    assert.equal(lie(hole,0,0),'fairway')
    assert.equal(lie(hole,hole.cupX,hole.distance),'green')
    assert.ok(Number.isFinite(height(hole,hole.cupX,hole.distance)))
  }
  assert.equal(game.variant({holes:'3',wind:'off'}),game.variant({holes:'3',wind:'on'}))
  assert.notEqual(game.variant({holes:'3'}),game.variant({holes:'9'}))
})

test('stronger shots carry farther, and wind and face angle move the landing',()=>{
  const hole=holes[0], tee={x:0,z:0}, aim=headingToCup(hole,tee)
  const soft=shotPath(hole,tee,aim,0,.5,0)
  const firm=shotPath(hole,tee,aim,0,.9,0)
  assert.ok(firm.carry > soft.carry)
  assert.ok(firm.roll > 0)
  const touchdown=firm.points[firm.landingIndex]
  assert.ok(firm.landingIndex>0)
  assert.equal(touchdown.y,height(hole,touchdown.x,touchdown.z))
  assert.deepEqual(firm,shotPath(hole,tee,aim,0,.9,0))
  assert.ok(shotPath(hole,tee,aim,0,.9,10).landing.x > firm.landing.x)
  assert.ok(shotPath(hole,tee,aim,0,.9,0,[3,0]).landing.x > firm.landing.x)
})

test('water takes a penalty and a slow putt near the pin drops',()=>{
  const pond=holes[1], tee={x:0,z:0}
  const wet=Array.from({length:15},(_,i)=>shotPath(pond,tee,.06,1,.35+i*.02,0)).find(path=>path.result==='penalty')
  assert.ok(wet)
  assert.deepEqual(wet.end,tee)
  const hole=holes[0], ball={x:hole.cupX,z:hole.distance-.85}
  assert.equal(chooseClub(hole,ball),3)
  const putt=shotPath(hole,ball,headingToCup(hole,ball),3,.115,0,[3,3])
  assert.equal(putt.carry,0)
  assert.equal(putt.landingIndex,0)
  assert.equal(putt.result,'cup')
  assert.ok(putt.roll>0)
})
