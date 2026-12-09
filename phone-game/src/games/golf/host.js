import '../../platform/pixel.css'
import './golf.css'
import { holes, height, lie, slope } from './course.js'
import { clubs, chooseClub, distanceToCup, headingToCup, shotPath } from './physics.js'
import { clamp, swingLimits } from './swing.js'
import { createView } from './view.js'
import { createMapView } from './map.js'
import { impactLeadMs } from './animation.js'
import { artUrl } from './art.js'

const surfaceNames = { fairway:'페어웨이', rough:'러프', green:'그린', sand:'벙커', water:'물' }
const relative = n => n === 0 ? 'E' : n > 0 ? '+' + n : String(n)
const meters = n => Math.round(n) + ' m'
const make = (tag, cls, value) => Object.assign(document.createElement(tag),{className:cls,textContent:value ?? ''})

export function createGame(ctx) {
  const count = [3,6,9].includes(Number(ctx.options.holes)) ? Number(ctx.options.holes) : 3
  const root = make('div','golf-host pixel-ui')
  const canvas = make('canvas','golf-world')
  const header = make('header','golf-header pixel-panel')
  const name = make('h2','')
  const headerText = make('p','')
  header.append(name,headerText)
  const banner = make('p','golf-banner pixel-toast')
  const cards = make('div','golf-cards')
  const scorecard = make('section','golf-scorecard pixel-panel')
  scorecard.hidden = true
  const illustration = make('img','golf-intro-art')
  illustration.alt = ''
  illustration.src = artUrl('intro')
  root.append(canvas,illustration,header,banner,cards,scorecard)
  ctx.stage.append(root)
  let view
  try { view = createView(canvas,ctx.players) }
  catch {
    const replacement = make('canvas','golf-world')
    canvas.replaceWith(replacement)
    view = createMapView(replacement,ctx.players)
  }
  const states = ctx.players.map(player => {
    const card = make('article','golf-card pixel-panel')
    card.style.setProperty('--player-color',player.color)
    const slot = 'P'+player.slot
    const badge = make('span','pixel-badge pixel-player',player.name === slot ? slot : slot+' · '+player.name)
    const data = make('strong','')
    const note = make('span','')
    card.append(badge,data,note)
    cards.append(card)
    return { player, card, data, note, ready:ctx.demo, scores:[] }
  })
  const byId = new Map(states.map(state=>[state.player.id,state]))
  let phase = ctx.demo ? 'intro' : 'setup'
  let holeIndex = 0
  let hole
  let round = 0
  let wind
  let now = performance.now()
  let last = now
  let expires = now + (ctx.demo ? 1150 : 20000)
  let lastUpdate = -Infinity
  let frame
  let focus = 0
  let flightAt = 0
  let impactPlayed = false
  let disposed = false

  function loadHole() {
    hole = holes[holeIndex]
    const angle = Math.random()*Math.PI*2
    const strength = .8+Math.random()*2.7
    wind = ctx.options.wind === 'off' || ctx.demo ? [0,0] : [Math.sin(angle)*strength,Math.cos(angle)*strength]
    const direction = ['↑','↗','→','↘','↓','↙','←','↖'][Math.round((Math.atan2(wind[0],wind[1])*4/Math.PI+8)%8)%8]
    name.textContent = hole.name
    headerText.textContent = (holeIndex+1)+' / '+count+'홀  ·  PAR '+hole.par+'  ·  '+hole.distance+' m  ·  '+(Math.hypot(...wind) > 0 ? direction+' '+Math.hypot(...wind).toFixed(1)+' m/s' : '바람 없음')
    view.load(hole)
    for (const [i,state] of states.entries()) {
      const ball = { x:(i-(states.length-1)/2)*1.5,z:0 }
      Object.assign(state,{ball,display:{...ball,y:height(hole,ball.x,ball.z)},strokes:0,idleRounds:0,sunk:false,done:false,report:null,path:null})
      state.club = chooseClub(hole,ball)
      state.aim = headingToCup(hole,ball)
    }
    focus = 0
  }

  function startRound() {
    phase = 'aim'
    const idle = active().every(state=>state.idleRounds >= 2)
    expires = now + (ctx.demo ? 1550 : idle ? 4500 : 10500)
    round++
    focus = states.findIndex(s=>!s.done)
    for (const state of states) {
      if (state.done) continue
      state.shot = null
      state.path = null
      state.shotStart = null
      state.lockedAt = null
      state.pathIndex = 0
      state.aim = headingToCup(hole,state.ball)
      state.club = chooseClub(hole,state.ball)
      state.preview = null
    }
    update()
  }

  const active = () => states.filter(state=>!state.done)

  function lock(state,power,face) {
    state.shot = {power,face}
    state.lockedAt = now
    if (!ctx.demo) expires = Math.min(expires,now+4000)
    state.player.buzz(22)
    update()
  }

  function tone(high, low, duration, volume, when = 0) {
    const audio = ctx.audio
    if (audio?.state !== 'running') return
    const start = audio.currentTime + when
    const osc = audio.createOscillator(), gain = audio.createGain()
    osc.frequency.setValueAtTime(high,start)
    osc.frequency.exponentialRampToValueAtTime(low,start + duration)
    gain.gain.setValueAtTime(volume,start)
    gain.gain.exponentialRampToValueAtTime(.001,start+duration)
    osc.connect(gain).connect(audio.destination)
    osc.start(start)
    osc.stop(start+duration)
    osc.onended = () => { osc.disconnect(); gain.disconnect() }
  }

  function launch() {
    phase = 'flight'
    flightAt = now+impactLeadMs
    impactPlayed = false
    for (const state of active()) {
      state.strokes++
      if (!state.shot) {
        state.idleRounds++
        state.report = '시간이 다 됐어요 · +1타'
        continue
      }
      state.idleRounds = 0
      const {power,face} = state.shot
      state.shotStart = state.ball
      state.path = shotPath(hole,state.ball,state.aim,state.club,power,face,wind)
      state.pathIndex = 0
      state.report = Math.round(power*100)+'% · 페이스 '+Math.round(face)+'°'
      focus = states.indexOf(state)
    }
    update()
  }

  function finishFlight() {
    for (const state of active()) {
      const path = state.path
      if (path) {
        const {end,result,carry,roll} = path
        state.ball = end
        state.display = {...end,y:height(hole,end.x,end.z)}
        state.report += ' · 비행 '+meters(carry)+' · 굴림 '+meters(roll)
        if (result === 'cup') {
          state.sunk = true
          state.report += ' · 홀인!'
          state.player.buzz(95)
          tone(663,648,.16,.08)
          tone(880,850,.23,.07,.12)
        } else if (result === 'penalty') {
          state.strokes++
          state.report += ' · 벌타 +1'
          tone(144,46,.21,.05)
        } else {
          tone(320,193,.08,.04)
        }
      }
      state.strokes = Math.min(state.strokes,hole.par+5)
      state.done = state.sunk || state.strokes >= hole.par+5
      if (state.done && !state.sunk) state.report += ' · 타수 제한'
    }
    phase = 'review'
    flightAt = now
    expires = now + (ctx.demo ? 1400 : 2400)
    update()
  }

  function rank(early = false) {
    if (disposed) return
    ctx.finish(states.map(state=>{
      const scores = state.scores
      const total = scores.reduce((sum,strokes,i)=>sum+strokes-holes[i].par,0)
      const current = !early || scores.length > holeIndex || !state.strokes ? '' : ' · 이번 홀 '+state.strokes+'타'
      return { playerId:state.player.id, score:scores.length === count ? total : null,
        detail:scores.length+' / '+count+'홀 · '+relative(total)+current }
    }))
  }

  function showScorecard() {
    phase = 'card'
    expires = now + (ctx.demo ? 1700 : 4000)
    for (const state of states) state.scores.push(state.strokes)
    const table = make('table','')
    const tr = make('tr','')
    for (const label of ['선수',...holes.slice(0,holeIndex+1).map((_,i)=>String(i+1)),'합계']) tr.append(make('th','',label))
    table.append(tr)
    for (const state of states) {
      const row = make('tr','')
      const label = make('th','',state.player.name)
      label.style.color = state.player.color
      row.append(label)
      state.scores.forEach(value=>row.append(make('td','',value)))
      row.append(make('td','',relative(state.scores.reduce((sum,value,i)=>sum+value-holes[i].par,0))))
      table.append(row)
    }
    const art = make('img','golf-scorecard-art')
    art.alt = ''
    art.src = artUrl(holeIndex+1===count ? 'winner' : 'results')
    scorecard.replaceChildren(art,make('h2','',holeIndex+1+'홀 스코어카드'),table)
    scorecard.hidden = false
    update()
  }

  function bot(state) {
    const distance = distanceToCup(hole,state.ball)
    state.club = chooseClub(hole,state.ball)
    const green = state.club === 3
    const heading = headingToCup(hole,state.ball)
    let best
    for (let angle = -3; angle <= 3; angle++) {
      for (let i = 1; i <= 16; i++) {
        const power = i/16
        const aim = heading + angle*(green ? .056 : .07)
        const path = shotPath(hole,state.ball,aim,state.club,power,0,wind)
        const remaining = path.result === 'cup' ? -1 : distanceToCup(hole,path.end)+(path.result === 'penalty' ? distance : 0)
        if (!best || remaining < best.remaining) best = { power, aim, remaining }
      }
    }
    state.aim = best.aim
    lock(state,best.power,0)
  }

  function sync(state) {
    const [sx,sz] = slope(hole,state.ball.x,state.ball.z)
    const steepness = Math.hypot(sx,sz)
    const downhill = Math.atan2(-sx,-sz)-headingToCup(hole,state.ball)
    const grade = state.club === 3 && steepness > .015
      ? ['↑','↗','→','↘','↓','↙','←','↖'][Math.round((downhill*4/Math.PI+16)%8)%8]+' '+Math.round(steepness*100)+'%' : ''
    state.grade = grade
    state.player.send({
      type:'golf', phase, round, ready:state.ready, locked:!!state.shot || state.done,
      calibration:state.calibration,
      hole:holeIndex+1, club:state.club, distance:Math.round(distanceToCup(hole,state.ball)),
      lie:surfaceNames[lie(hole,state.ball.x,state.ball.z)], grade,
      report:state.report, seconds:Math.max(0,Math.ceil((expires-now)/1000))
    })
  }

  function update() {
    lastUpdate = now
    illustration.hidden = phase !== 'setup' && phase !== 'intro'
    const remaining = Math.max(0,Math.ceil((expires-now)/1000))
    banner.textContent = ({
      setup:'폰을 꽉 잡아요 · 주변을 살피고 작게 휘둘러요',
      intro:'폰을 꽉 잡아요 · 작게 휘둘러요',
      aim:'각자 스윙해요 · '+remaining+'초',
      flight:now < flightAt ? '스윙해요' : '공이 움직여요',
      review:'이번 샷을 확인해요',
      card:'스코어카드를 확인해요'
    })[phase]
    for (const state of states) {
      sync(state)
      state.card.classList.toggle('golf-focus',states[focus] === state)
      const dist = meters(distanceToCup(hole,state.ball))
      state.data.textContent = phase === 'setup' ? (state.ready ? '준비됐어요' : '자세를 맞춰요') :
        state.sunk ? '홀인 · '+state.strokes+'타' :
        state.strokes+'타 · '+dist+' · '+surfaceNames[lie(hole,state.ball.x,state.ball.z)]
      state.note.textContent = phase === 'setup' ? '폰에서 연습 스윙을 해요' :
        phase === 'aim' && !state.done ?
          clubs[state.club].name+' · '+(state.shot ? '스윙했어요' : state.preview ? '연습 '+Math.round(state.preview.power*100)+'% · 비행 '+meters(state.preview.carry)+' · 굴림 '+meters(state.preview.roll) : state.grade ? '내리막 '+state.grade : '스윙을 기다려요') :
          state.report ?? ''
    }
  }

  loadHole()
  const unsubscribe = ctx.onPadEvent((player,event) => {
    const state = byId.get(player.id)
    if (!state || !event) return
    if (event.type === 'sync') { sync(state); return }
    if (phase === 'setup' && event.type === 'ready') {
      state.ready = true
      if (event.touch === true) state.calibration = { touch:true }
      else if (Array.isArray(event.orientation) && event.orientation.length === 3 &&
        event.orientation.every(Number.isFinite) && Number.isFinite(event.reference)) {
        state.calibration = {
          orientation:event.orientation,
          reference:clamp(event.reference,swingLimits.minReference,swingLimits.maxReference)
        }
      }
      update()
      return
    }
    if (phase !== 'aim' || state.done || state.shot || event.round !== round) return
    if (event.type === 'aim' && Math.abs(event.direction) === 1) {
      state.aim += event.direction*swingLimits.aimStep*(state.club === 3 ? .5 : 1)
      focus = states.indexOf(state)
    }
    if (event.type === 'club' && Math.abs(event.direction) === 1) {
      state.club = (state.club + event.direction + clubs.length) % clubs.length
      focus = states.indexOf(state)
    }
    if (['swing','practice'].includes(event.type) && Number.isFinite(event.power) && Number.isFinite(event.face)) {
      const power = clamp(event.power,.07,1), face = clamp(event.face,-swingLimits.maxFace,swingLimits.maxFace)
      if (event.type === 'swing') lock(state,power,face)
      else {
        const path = shotPath(hole,state.ball,state.aim,state.club,power,face,wind)
        state.preview = { power, carry:path.carry, roll:path.roll }
        focus = states.indexOf(state)
      }
    }
    update()
  })
  const offEnd = ctx.onEnd(()=>rank(true))

  function tick(time) {
    now = time
    const frameMs = time-last
    const dt = clamp(frameMs/1000,.001,.1)
    last = time
    if (phase === 'setup' && (states.every(state=>state.ready) || now >= expires)) {
      phase = 'intro'
      expires = now+2100
    } else if (phase === 'intro' && now >= expires) startRound()
    else if (phase === 'aim') {
      if (!ctx.demo) {
        const practicing = states.findIndex(state=>!state.done && !state.shot &&
          state.player.input?.alive && Math.abs(state.player.input.values[0] ?? 0) > .38)
        if (practicing >= 0) focus = practicing
      }
      if (ctx.demo && expires-now < 250) for (const state of active()) if (!state.shot) bot(state)
      if (active().every(state=>state.shot) || now >= expires) launch()
    } else if (phase === 'flight') {
      const statesInFlight = states.filter(state=>state.path)
      if (!impactPlayed && now >= flightAt && statesInFlight.length) {
        impactPlayed = true
        tone(370,83,.13,.11)
        update()
      }
      for (const state of statesInFlight) {
        const points = state.path.points
        state.pathIndex = clamp(Math.floor((now-flightAt)*.134),0,points.length-1)
        state.display = points[state.pathIndex]
      }
      if (now >= flightAt && statesInFlight.every(state=>state.pathIndex+1 === state.path.points.length)) finishFlight()
    } else if (phase === 'review') {
      focus = Math.min(states.length-1,Math.floor((now-flightAt)/(2400/states.length)))
      if (now >= expires) {
        if (states.every(state=>state.done)) showScorecard()
        else startRound()
      }
    } else if (phase === 'card' && now >= expires) {
      if (holeIndex+1 === count && !ctx.demo) { rank(); return }
      holeIndex = (holeIndex+1)%count
      if (!holeIndex) states.forEach(state=>{state.scores=[]})
      scorecard.hidden = true
      loadHole()
      startRound()
    }
    if (now-lastUpdate >= 500) update()
    view.draw(states,focus,dt,frameMs,{phase,elapsed:now-flightAt,now})
    if (!disposed) frame = requestAnimationFrame(tick)
  }
  update()
  frame = requestAnimationFrame(tick)
  return { dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    unsubscribe()
    offEnd()
    view.dispose()
    root.remove()
  } }
}
