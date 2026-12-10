import './golf.css'
import { courseHoles, height, lie, slope } from './course.js'
import { chooseClub, distanceToCup, headingToCup, shotPath } from './physics.js'
import { clamp, swingLimits } from './swing.js'
import { createView } from './view.js'
import { createMapView } from './map.js'
import { contactHoldMs, impactLeadMs } from './animation.js'
import { artUrl } from './art.js'
import { avatarIcon } from '../../platform/player-avatar.js'
import { away, countback, cupCall, dailyWind, holeAwards, relative, settleHole, shortPutt, shotPlaybackRate, turnReviewMs } from './round.js'
import { cue } from './sound.js'
import { drawHoleMap } from './overview.js'

const surfaceNames = { fairway:'페어웨이', rough:'러프', green:'그린', sand:'벙커', water:'물' }
const meters = n => Math.round(n) + ' m'
const make = (tag, cls, value) => Object.assign(document.createElement(tag),{className:cls,textContent:value ?? ''})

export function createGame(ctx) {
  const holes=courseHoles(ctx.options.course)
  const mode=ctx.options.mode??'stroke'
  const challenge=mode==='pin'||mode==='drive'
  const clock=ctx.options.clock==='on'
  const date=new Intl.DateTimeFormat('sv',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format()
  const clean=ctx.presentation==='hero'||ctx.presentation==='clean'
  const count = [3,6,9].includes(Number(ctx.options.holes)) ? Number(ctx.options.holes) : 3
  const root = make('div','golf-host')
  const canvas = make('canvas','golf-world')
  const header = make('header','golf-header')
  const name = make('h2','')
  const headerText = make('p','')
  header.append(name,headerText)
  const banner = make('p','golf-banner')
  const leadboard=make('div','golf-leaders')
  const reactions=make('div','golf-reactions')
  const shotReaction=make('aside','golf-shot-reaction')
  const reactionPortrait=make('i','')
  const reactionLabel=make('strong','')
  shotReaction.append(reactionPortrait,reactionLabel)
  shotReaction.hidden=true
  const confetti=make('div','golf-confetti')
  for(let i=0;i<28;i++){
    const piece=make('i','')
    piece.style.cssText='--x:'+(i*137.5%100)+'%;--twist:'+(i*67%360)+'deg;--delay:'+(i%7)*24+'ms;--ink:'+['#eac061','#b9ecba','#f58a74','#7cccca'][i%4]
    confetti.append(piece)
  }
  const cards = make('div','golf-cards')
  const scorecard = make('section','golf-scorecard')
  scorecard.hidden = true
  const illustration = make('img','golf-intro-art')
  illustration.alt = ''
  illustration.src = artUrl('intro')
  const overview=make('canvas','golf-overview')
  overview.width=290
  overview.height=360
  overview.setAttribute('aria-label','홀 지도')
  root.append(canvas,illustration,overview,header,banner,leadboard,cards,scorecard,reactions,confetti,shotReaction)
  if(clean) root.dataset.presentation=ctx.presentation
  ctx.stage.append(root)
  let view
  try { view = createView(canvas,ctx.players) }
  catch {
    const replacement = make('canvas','golf-world')
    canvas.replaceWith(replacement)
    view = createMapView(replacement,ctx.players)
  }
  const states = ctx.players.map(player => {
    const card = make('article','golf-card')
    card.style.setProperty('--player-color',player.color)
    const slot = 'P'+player.slot
    const badge = make('span','golf-player-name',player.name === slot ? slot : slot+' · '+player.name)
    const data = make('strong','')
    const note = make('span','')
    badge.prepend(avatarIcon(player.avatar))
    card.append(badge,data,note)
    cards.append(card)
    return { player, card, data, note, ready:ctx.demo, scores:[], points:0, metric:[] }
  })
  const byId = new Map(states.map(state=>[state.player.id,state]))
  let phase = ctx.demo ? 'intro' : 'setup'
  let holeIndex = 0
  let hole
  let round = 0
  let wind
  let now = performance.now()
  let last = now
  let expires = now + (ctx.presentation==='hero'?6000:ctx.demo?1150:20000)
  let lastUpdate = -Infinity
  let frame
  let focus = 0
  let flightAt = 0
  let impactPlayed = false
  let disposed = false
  let pot=1, celebration='', landingPlayed=false, progress=0
  let reactionUntil=0
  const turn=()=>states[focus]
  const sound=(key,power)=>{if(ctx.audio?.state==='running')cue(ctx.audio,key,power)}
  function feel(state,key,power=1) {
    sound(key,power)
    state.player.send({type:'golf-feel',key,power})
  }

  function loadHole() {
    hole = holes[holeIndex]
    if(mode==='pin') hole={...hole,distance:Math.min(110,hole.distance),bend:0,cupX:0,water:[],sand:[]}
    const angle = Math.random()*Math.PI*2
    const strength = .8+Math.random()*2.7
    wind = ctx.options.wind === 'off' || ctx.demo ? [0,0] : ctx.options.wind==='daily'
      ? dailyWind(date,ctx.options.course??'pine',holeIndex) : [Math.sin(angle)*strength,Math.cos(angle)*strength]
    const direction = ['↑','↗','→','↘','↓','↙','←','↖'][Math.round((Math.atan2(wind[0],wind[1])*4/Math.PI+8)%8)%8]
    name.textContent = hole.name
    headerText.textContent = (holeIndex+1)+' / '+count+'홀  ·  PAR '+hole.par+'  ·  '+hole.distance+' m  ·  '+(Math.hypot(...wind) > 0 ? direction+' '+Math.hypot(...wind).toFixed(1)+' m/s' : '바람 없음')
    view.load(hole)
    celebration=''
    for (const [i,state] of states.entries()) {
      const ball = { x:(i-(states.length-1)/2)*1.5,z:0 }
      Object.assign(state,{ball,display:{...ball,y:height(hole,ball.x,ball.z)},strokes:0,sunk:false,done:false,report:null,path:null})
      state.club = chooseClub(hole,ball)
      state.aim = headingToCup(hole,ball)
    }
    focus = 0
  }

  function startRound() {
    phase = 'aim'
    expires = ctx.demo ? now+1550 : clock ? now+20000 : Infinity
    round++
    focus = states.indexOf(away(hole,states))
    celebration=''
    for (const state of states) {
      state.shot = null
      state.path = null
      state.shotStart = null
      state.lockedAt = null
      state.pathIndex = 0
      state.landedAt = null
      state.aim = headingToCup(hole,state.ball)
      state.club = chooseClub(hole,state.ball)
      state.preview = null
    }
    if(!ctx.demo) feel(turn(),'ready')
    update()
  }

  function lock(state,power,face) {
    state.shot = {power,face}
    state.lockedAt = now
    feel(state,'select')
    update()
  }

  function launch() {
    phase = 'flight'
    flightAt = now+(turn().club===3?300:impactLeadMs)
    impactPlayed = false
    landingPlayed=false
    progress=0
    for (const state of [turn()]) {
      state.strokes++
      const {power,face} = state.shot
      state.lastPower=power
      state.shotStart = state.ball
      state.shortPutt=shortPutt(state.club,distanceToCup(hole,state.ball))
      state.path = shotPath(hole,state.ball,state.aim,state.club,power,face,wind)
      state.pathIndex = 0
      state.report = Math.round(power*100)+'% · 페이스 '+Math.round(face)+'°'
      focus = states.indexOf(state)
    }
    update()
  }

  function finishFlight() {
    for (const state of [turn()]) {
      const path = state.path
      if (path) {
        const {end,result,carry,roll} = path
        state.ball = end
        state.display = {...end,y:height(hole,end.x,end.z)}
        state.report += ' · 비행 '+meters(carry)+' · 굴림 '+meters(roll)
        const {strokes,sunk,gimme,pickup}=settleHole(hole.par,state.strokes,result,distanceToCup(hole,end),challenge)
        Object.assign(state,{strokes,sunk,gimme,done:challenge||sunk||pickup})
        const surface=lie(hole,end.x,end.z)
        state.reaction=sunk||result==='stop'&&['green','fairway'].includes(surface) ? 1 : -1
        if (sunk) {
          celebration=gimme?'기브 · +1타':cupCall(strokes,hole.par)
          state.report += ' · '+celebration
          feel(state,'cup')
        } else if (result === 'penalty') {
          state.report += ' · 벌타 +1'
          feel(state,'miss')
        }
        if(pickup)state.report+=' · 더블 파 · 픽업'
        state.pickup=pickup
      }
      if(challenge) state.attempt=mode==='pin'
        ? Math.round(distanceToCup(hole,state.ball)*100)
        : Math.max(0,35000-Math.round((path.result==='penalty'?0:path.carry+path.roll)*100))
    }
    phase = 'review'
    flightAt = now
    expires = now + turnReviewMs
    const good=turn().reaction>0
    const atlas=['golfer-poses','golfer-poses-alt','golfer-veteran','golfer-braids'][focus]
    reactionPortrait.style.backgroundImage=`url("${artUrl(atlas)}")`
    shotReaction.dataset.good=String(good)
    reactionLabel.textContent=good?'좋은 샷!':'아쉬운 샷'
    reactionUntil=now+1150
    update()
  }

  function rank(early = false) {
    if (disposed) return
    const value=state=>challenge?state.metric.reduce((a,b)=>a+b,0):
      mode==='match'||mode==='skins'?Math.round((count-state.points)*100):state.scores.reduce((sum,v,i)=>sum+v-holes[i].par,0)
    const ranked=[...states].sort((a,b)=>value(a)-value(b)||(!challenge&&mode==='stroke'?countback(a.scores,b.scores):0))
    ctx.finish(ranked.map((state)=>{
      const scores = state.scores
      const total=value(state)
      const place=1+ranked.findIndex(other=>value(other)===total&&(challenge||mode!=='stroke'||countback(other.scores,scores)===0))
      const allTied=ranked.every(other=>value(other)===total&&countback(other.scores,scores)===0)
      const recap=challenge?(mode==='pin'?'핀 거리 합 ':'장타 거리 차이 ')+(total/100).toFixed(1)+' m':
        mode==='match'||mode==='skins'?'획득 '+state.points+' · '+scores.length+' / '+count+'홀':
        scores.length+' / '+count+'홀 · '+(early?'지금 ':'파 대비 ')+relative(total)+(allTied&&states.length>1?' · 동타':'')+
        (early&&state.strokes&&scores.length<=holeIndex?' · 진행 중 '+state.strokes+'타':'')
      feel(state,place===1&&scores.length===count?'win':'loss')
      return {playerId:state.player.id,score:scores.length===count?total:null,place,recap,detail:recap}
    }))
  }

  function showScorecard() {
    phase = 'card'
    expires = now + (ctx.demo ? 1700 : 2800)
    for (const state of states) state.scores.push(state.strokes)
    if(challenge) for(const state of states) state.metric.push(state.attempt)
    if(mode==='match'||mode==='skins'){
      const awards=holeAwards(states.map(s=>s.strokes),mode,pot)
      states.forEach((state,i)=>{state.points+=awards.points[i]})
      pot=awards.pot
    }
    const table = make('table','')
    const tr = make('tr','')
    for (const label of ['선수',...holes.slice(0,holeIndex+1).map((_,i)=>String(i+1)),...(challenge?[]:['추이']),'합계']) tr.append(make('th','',label))
    table.append(tr)
    for (const state of states) {
      const row = make('tr','')
      const label = make('th','',state.player.name)
      label.style.color = state.player.color
      row.append(label)
      state.scores.forEach((value,i)=>row.append(make('td','',challenge?
        ((mode==='drive'?35000-state.metric[i]:state.metric[i])/100).toFixed(1):value)))
      if(!challenge){
        const trend=make('td','')
        const bars=make('div','golf-trend')
        bars.setAttribute('aria-label',state.scores.join(', ')+'타')
        state.scores.forEach((value,i)=>{
          const bar=make('i','')
          bar.style.height=(value*3+3)+'px'
          bar.style.background=value<holes[i].par?'#88e1af':value>holes[i].par?'#f1ac8b':'#f0d38c'
          bars.append(bar)
        })
        trend.append(bars)
        row.append(trend)
      }
      row.append(make('td','',challenge?
        (state.metric.reduce((sum,value)=>sum+(mode==='drive'?35000-value:value),0)/100).toFixed(1)+' m':
        mode==='skins'||mode==='match'?state.points:relative(state.scores.reduce((sum,value,i)=>sum+value-holes[i].par,0))))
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
      caddie:state.club!==3&&Math.sin(state.aim)*wind[0]+Math.cos(state.aim)*wind[1] < -1.6?'맞바람 · 한 클럽 길게':'',
      report:state.report, lastPower:state.lastPower, seconds:clock?Math.max(0,Math.ceil((expires-now)/1000)):null,
      mine:turn()===state, turnName:turn()?.player.name, turnAvatar:turn()?.player.avatar,
      turnColor:turn()?.player.color, wind:Math.hypot(...wind).toFixed(1), celebration
    })
  }

  function update() {
    lastUpdate = now
    illustration.hidden = phase !== 'intro' || clean
    overview.hidden = !['setup','aim'].includes(phase) || clean
    if(!overview.hidden)drawHoleMap(overview,hole,states,wind)
    const current=turn()
    shotReaction.hidden=clean||phase==='card'||now>=reactionUntil
    const total=state=>state.scores.reduce((sum,value,i)=>sum+value-holes[i].par,0)
    const tally=state=>challenge?(state.metric.length?(state.metric.reduce((sum,value)=>sum+(mode==='drive'?35000-value:value),0)/100).toFixed(0)+' m':'—'):
      mode==='skins'||mode==='match'?String(state.points):relative(total(state))
    banner.hidden=clean||phase==='card'
    banner.dataset.celebration=String(Boolean(celebration))
    confetti.hidden=!celebration
    banner.textContent = ({
      setup:states.filter(state=>state.ready).length+' / '+states.length+' 준비 · 연습 스윙',
      intro:'솔바람 골프 · '+hole.name,
      aim:current?.player.name+' 차례',
      flight:current?.player.name+(now < flightAt ? ' · 스윙' : progress>=(current?.path?.landingIndex||Infinity)?' · 착지':' · 볼 추적'),
      review:celebration || (current?.pickup?'더블 파 · 픽업':current?.path?.result==='penalty'?'해저드 · +1타':'샷 결과'),
      card:'홀 스코어'
    })[phase]
    if(current&&['aim','flight','review'].includes(phase))banner.prepend(avatarIcon(current.player.avatar))
    leadboard.replaceChildren(...[...states].sort((a,b)=>total(a)-total(b)).map(state=>{
      const chip=make('span','',tally(state))
      chip.style.color=total(state)<0?'#83edc1':total(state)>0?'#ffc6a5':'#fff6dc'
      chip.prepend(avatarIcon(state.player.avatar))
      return chip
    }))
    for (const state of states) {
      sync(state)
      state.card.classList.toggle('golf-focus',states[focus] === state)
      state.data.textContent = tally(state)
      state.note.textContent = phase==='setup' ? (state.ready?'좋아요!':'연습 중') :
        state.sunk?'홀인':meters(distanceToCup(hole,state.ball))
    }
  }

  loadHole()
  const unsubscribe = ctx.onPadEvent((player,event) => {
    const state = byId.get(player.id)
    if (!state || !event) return
    if (event.type === 'sync') { sync(state); return }
    if (ctx.paused) return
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
      feel(state,'ready')
      update()
      return
    }
    if(event.type==='cheer' && state!==turn() && now-(state.lastCheer??-Infinity)>1500 && phase!=='setup') {
      state.lastCheer=now
      const emoji=make('span','', '🙌')
      emoji.prepend(avatarIcon(state.player.avatar))
      reactions.append(emoji)
      setTimeout(()=>emoji.remove(),1300)
      feel(state,'cheer')
      return
    }
    if (phase !== 'aim' || state!==turn() || state.done || state.shot || event.round !== round) return
    if (event.type==='backswing') {sound('back');return}
    if (event.type==='short-drag') {sound('miss');return}
    if (event.type==='aim-angle' && Number.isFinite(event.angle)) {
      state.aim=headingToCup(hole,state.ball)+clamp(event.angle,-1.1,1.1)
    }
    if (event.type === 'aim' && Math.abs(event.direction) === 1) {
      state.aim += event.direction*swingLimits.aimStep*(state.club === 3 ? .5 : 1)
      focus = states.indexOf(state)
      sound('select')
    }
    if (event.type === 'club' && Math.abs(event.direction) === 1) {
      state.club = (state.club + event.direction + 4) % 4
      focus = states.indexOf(state)
      sound('select')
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
    if(ctx.paused) {
      expires+=Math.max(0,frameMs)
      flightAt+=Math.max(0,frameMs)
      frame=requestAnimationFrame(tick)
      return
    }
    if (phase === 'setup' && states.every(state=>state.ready || state.player.connected===false)) {
      phase = 'intro'
      expires = now+2100
    } else if (phase === 'intro' && now >= expires) startRound()
    else if (phase === 'aim') {
      const player=turn()
      player.disconnectedAt=player.player.connected===false?(player.disconnectedAt??now):null
      if (!player.shot && (now >= expires || now-(player.disconnectedAt??now)>9000)) {
        if(ctx.demo) bot(turn())
        else lock(turn(),turn().club===3?.19:.51,0)
      }
      if (turn().shot) launch()
    } else if (phase === 'flight') {
      const statesInFlight = states.filter(state=>state.path)
      if (!impactPlayed && now >= flightAt && statesInFlight.length) {
        impactPlayed = true
        feel(turn(),turn().club===3?'putt':'hit',turn().shot.power)
        update()
      }
      for (const state of statesInFlight) {
        if(now < flightAt+contactHoldMs)continue
        const points = state.path.points
        const near=distanceToCup(hole,state.display)<20
        const baseRate=shotPlaybackRate(state.club,distanceToCup(hole,state.shotStart),points.length,near)
        const landing=state.path.landingIndex
        const rate=landingPlayed?Math.max(baseRate,(points.length-1-landing)/500):baseRate
        progress+=Math.max(0,frameMs)*rate
        state.pathIndex = clamp(Math.floor(progress),0,points.length-1)
        state.display = points[state.pathIndex]
        if(!landingPlayed&&state.path.landingIndex>0&&state.pathIndex>=state.path.landingIndex){
          landingPlayed=true
          state.landedAt=now
          const surface=lie(hole,state.path.landing.x,state.path.landing.z)
          feel(state,surface==='water'?'water':surface==='sand'?'sand':'land')
        }
      }
      if (now >= flightAt && statesInFlight.every(state=>state.pathIndex+1 === state.path.points.length)) finishFlight()
    } else if (phase === 'review') {
      if (now >= expires) {
        if (states.every(state=>state.done)) showScorecard()
        else startRound()
      }
    } else if (phase === 'card' && now >= expires) {
      if (holeIndex+1 === count && !ctx.demo) { rank(); return }
      holeIndex = (holeIndex+1)%count
      if (!holeIndex) states.forEach(state=>{state.scores=[];state.metric=[];state.points=0})
      scorecard.hidden = true
      loadHole()
      startRound()
    }
    if (now-lastUpdate >= 500) update()
    view.draw(states,focus,dt,frameMs,{phase,elapsed:now-flightAt,now,celebration,presentation:ctx.presentation,active:turn()?.player.id})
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
