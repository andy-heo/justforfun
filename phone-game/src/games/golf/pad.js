import './golf.css'
import {clubs} from './physics.js'
import {clamp,SwingDetector,swingLimits} from './swing.js'
import {avatarIcon} from '../../platform/player-avatar.js'
import {haptics} from './sound.js'

export function createPad(ctx) {
  const panel=document.createElement('section')
  panel.className='golf-pad'
  panel.style.setProperty('--player-color',ctx.player.color)
  panel.innerHTML=`
    <header><span class="golf-pad-avatar"></span><span class="golf-pad-name"></span><span class="golf-clock" hidden></span></header>
    <p class="golf-pad-status" role="status">코스를 여는 중…</p>
    <section class="golf-setup" hidden>
      <div class="golf-pose" aria-hidden="true"><span></span></div>
      <p>폰을 꽉 쥐고 끝을 아래로 향해요.</p>
      <p>주변을 살핀 뒤 작게 연습 스윙을 해요.</p>
      <button class="golf-skip" type="button">터치로 시작</button>
    </section>
    <section class="golf-spectator" hidden><div></div><strong></strong><button type="button">👏 응원하기</button></section>
    <section class="golf-controls" hidden>
      <div class="golf-club"><button type="button" data-club="-1" aria-label="이전 클럽">‹</button><div><span></span><strong></strong></div><button type="button" data-club="1" aria-label="다음 클럽">›</button></div>
      <div class="golf-aim" role="slider" tabindex="0" aria-label="샷 방향" aria-valuemin="-63" aria-valuemax="63" aria-valuenow="0"><img alt="" /><small>좌우로 밀어 조준</small></div>
      <button class="golf-shot" type="button"><svg viewBox="0 0 240 118" aria-hidden="true"><path d="M 18 100 A 104 104 0 0 1 222 100" pathLength="100"/><path class="golf-ghost" d="M 18 100 A 104 104 0 0 1 222 100" pathLength="100"/><path class="golf-band" d="M 18 100 A 104 104 0 0 1 222 100" pathLength="100"/><path class="golf-arc" d="M 18 100 A 104 104 0 0 1 222 100" pathLength="100"/></svg><strong>0%</strong><span></span></button>
      <button type="button" class="golf-mode"></button>
      <small class="golf-hint"></small>
    </section>`
  const $=s=>panel.querySelector(s)
  $('.golf-pad-avatar').append(avatarIcon(ctx.player.avatar))
  $('.golf-pad-name').textContent=ctx.player.name
  $('.golf-aim img').src=new URL('./assets/art/metal.webp',import.meta.url).href
  const shot=$('.golf-shot'), aim=$('.golf-aim'), status=$('.golf-pad-status')
  const abort=new AbortController(), options={signal:abort.signal}
  let state, detector, zero, touch=!ctx.sensors.orientation, held=false, waiting=false
  let drag=null, aimDrag=null, angle=0, power=0, frame, warmed=false, addressSince=0
  let lastPose='', lastAt=-Infinity, lastStatus='', sweet=false
  let beat=[]
  function buzz(key,power=1) {
    beat.forEach(clearTimeout)
    beat=[]
    const pattern=key==='hit'?[Math.round(17+power*45)]:key==='putt'
      ? [Math.round(12+power*15),12,7] : haptics[key]??[17]
    let at=0
    pattern.forEach((time,i)=>{
      if(i%2===0){
        if(at===0)ctx.vibrate(time)
        else beat.push(setTimeout(()=>ctx.vibrate(time),at))
      }
      at+=time
    })
  }
  const send=(type,data={})=>ctx.send({type,round:state?.round,...data})
  const canPlay=()=>state?.phase==='aim'&&state.mine&&!state.locked&&!waiting&&!ctx.paused
  function meter(value) {
    power=clamp(value,0,1)
    shot.style.setProperty('--arc',String(Math.round(power*100)))
    $('.golf-shot strong').textContent=Math.round(power*100)+'%'
    const inBand=held&&touch&&power>=.74&&power<=.87
    if(inBand&&!sweet){buzz('back');send('backswing')}
    sweet=inBand
    shot.dataset.sweet=String(inBand)
    $('.golf-shot span').textContent=inBand?'놓아요!':touch?'아래로 당겼다 놓아요':held?'작게 스윙해요':'엄지를 누르고 스윙해요'
  }
  function render() {
    if(!state)return
    const play=canPlay(), setup=state.phase==='setup'
    const watching=!setup&&!state.mine
    $('.golf-setup').hidden=!setup||state.ready
    $('.golf-controls').hidden=setup||watching
    $('.golf-spectator').hidden=!watching
    const clock=$('.golf-clock')
    clock.hidden=!(play&&state.seconds!==null)
    clock.textContent=(state.seconds??0)+'초'
    clock.style.setProperty('--progress',String((state.seconds??0)*18)+'deg')
    if(watching&&lastStatus!==state.turnAvatar){
      $('.golf-spectator div').replaceChildren(avatarIcon(state.turnAvatar))
      lastStatus=state.turnAvatar
    }
    $('.golf-spectator strong').textContent=state.turnName??''
    shot.disabled=!play
    panel.querySelectorAll('[data-club]').forEach(button=>button.disabled=!play)
    $('.golf-club span').textContent=clubs[state.club]?.name??''
    $('.golf-club strong').textContent=state.distance+' m'
    $('.golf-hint').textContent=[state.lie,state.grade?'내리막 '+state.grade:'',state.wind!=='0.0'?'바람 '+state.wind+' m/s':'',state.caddie,state.report].filter(Boolean).join(' · ')
    $('.golf-mode').hidden=!detector
    $('.golf-mode').textContent=touch?'모션으로 바꿔요':'터치로 바꿔요'
    $('.golf-shot span').textContent=sweet?'놓아요!':touch?'아래로 당겼다 놓아요':held?'작게 스윙해요':'엄지를 누르고 스윙해요'
    shot.style.setProperty('--last',String(Math.round((state.lastPower??0)*100)))
    status.textContent=setup?(state.ready?'좋아요! 준비됐어요':'주소 자세 · 연습 스윙'):
      ctx.paused?'잠시 멈췄어요':watching?'구경해요 · '+state.turnName+'님 차례':
      state.celebration||({aim:'내 차례 · '+state.hole+'홀',flight:'샷을 따라가요',review:'샷 결과',card:'홀 스코어',intro:'출발 준비'})[state.phase]
  }
  function ready(touchMode) {
    touch=touchMode
    send('ready',{touch,orientation:zero,reference:detector?.reference})
  }
  function move(strength,face,live) {
    if(!canPlay()||!send(live?'swing':'practice',{power:strength,face}))return
    meter(strength)
    if(live)waiting=true
    render()
  }
  panel.addEventListener('click',event=>{
    const club=event.target.closest('[data-club]')
    if(club){send('club',{direction:Number(club.dataset.club)});buzz('select')}
    if(event.target.closest('.golf-skip'))ready(true)
    if(event.target.closest('.golf-spectator button'))send('cheer')
    if(event.target.closest('.golf-mode')){touch=!touch;detector?.reset();render()}
  },options)
  function setAim(next) {
    angle=clamp(next,-1.1,1.1)
    aim.style.setProperty('--aim',angle+'rad')
    aim.setAttribute('aria-valuenow',String(Math.round(angle*57.3)))
    send('aim-angle',{angle})
  }
  aim.addEventListener('pointerdown',e=>{
    if(!canPlay())return
    aimDrag={x:e.clientX,start:angle,id:e.pointerId}
    aim.setPointerCapture(e.pointerId)
  },options)
  aim.addEventListener('pointermove',e=>{
    if(aimDrag?.id===e.pointerId)setAim(aimDrag.start+(e.clientX-aimDrag.x)/145)
  },options)
  for(const type of ['pointerup','pointercancel'])aim.addEventListener(type,()=>{aimDrag=null},options)
  aim.addEventListener('keydown',e=>{
    if(!canPlay()||!['ArrowLeft','ArrowRight'].includes(e.key))return
    e.preventDefault()
    setAim(angle+(e.key==='ArrowLeft'?-.06:.06))
  },options)
  shot.addEventListener('pointerdown',e=>{
    if(!canPlay())return
    held=true
    drag={x:e.clientX,y:e.clientY,id:e.pointerId}
    shot.setPointerCapture(e.pointerId)
  },options)
  shot.addEventListener('pointermove',e=>{
    if(!touch||drag?.id!==e.pointerId)return
    meter((e.clientY-drag.y)/Math.max(75,shot.clientHeight*.68))
  },options)
  shot.addEventListener('pointerup',e=>{
    if(touch&&drag?.id===e.pointerId){
      if(power>=.10)move(power,clamp((e.clientX-drag.x)*.18,-24,24),true)
      else {buzz('miss');send('short-drag')}
    }
    drag=null
    held=false
    sweet=false
    shot.dataset.sweet='false'
    if(!waiting)meter(0)
  },options)
  shot.addEventListener('pointercancel',()=>{held=false;drag=null;meter(0)},options)
  shot.addEventListener('click',e=>{if(touch&&e.detail===0&&canPlay())move(.55,0,true)},options)

  const off=ctx.onMessage(event=>{
    if(event.type==='golf-feel'){buzz(event.key,event.power);return}
    if(event.type!=='golf')return
    if(!state&&event.calibration){
      zero=event.calibration.orientation
      if(zero)detector=new SwingDetector(zero,event.calibration.reference)
      touch=!!event.calibration.touch||!detector
    }
    if(state?.round!==event.round){
      waiting=held=false
      drag=null
      angle=0
      aim.style.setProperty('--aim','0rad')
      meter(0)
      detector?.reset()
    }
    state=event
    render()
  })
  ctx.root.append(panel)
  send('sync')
  function tick(now){
    const setup=state?.phase==='setup'&&!state.ready
    const orientation=ctx.sensors.orientation
    if(setup&&orientation&&!detector){
      if(orientation[1]<-32) {
        if(!addressSince)addressSince=now
        if(now-addressSince>430){zero=[...orientation];detector=new SwingDetector(zero);touch=false;status.textContent='연습 스윙을 해요'}
      }else addressSince=0
    }
    if(detector&&!touch&&(setup||canPlay())){
      const result=detector.sample(orientation,now,held,!setup&&state.club===3)
      const progress=clamp(detector.motion??0,0,1)
      if(!touch&&!waiting&&power!==progress)meter(progress)
      if(progress>.61&&!warmed){warmed=true;buzz('back');if(!setup)send('backswing')}
      if(progress<.15)warmed=false
      if(result&&setup){detector.reference=clamp(result.speed,swingLimits.minReference,swingLimits.maxReference);ready(false)}
      else if(result)move(result.power,result.face,result.live)
    }
    if(now-lastAt>33){
      const motion=!touch&&canPlay()?Math.round((detector?.motion??0)*100)/100:0
      const stamp=motion+' '+held
      if(stamp!==lastPose){lastPose=stamp;ctx.setValues([motion,Number(held)])}
      lastAt=now
    }
    frame=requestAnimationFrame(tick)
  }
  frame=requestAnimationFrame(tick)
  return {dispose(){cancelAnimationFrame(frame);beat.forEach(clearTimeout);off();abort.abort();ctx.setValues([]);panel.remove()}}
}
