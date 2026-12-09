import '../../platform/pixel.css'
import './golf.css'
import { clubs } from './physics.js'
import { clamp, SwingDetector, swingLimits } from './swing.js'

export function createPad(ctx) {
  const panel = document.createElement('section')
  panel.className = 'golf-pad pixel-ui pixel-panel'
  panel.style.setProperty('--player-color',ctx.player.color)
  panel.innerHTML = `
    <header><strong>솔바람 골프</strong><span class="pixel-badge pixel-player"></span></header>
    <p class="golf-pad-status pixel-toast" role="status">코스를 여는 중이에요</p>
    <div class="golf-setup" hidden>
      <div class="golf-pose" aria-hidden="true"><span></span></div>
      <progress class="pixel-meter" max="3" value="0" aria-label="자세 맞추기"></progress>
      <button type="button" class="pixel-button golf-calibrate" data-tone="primary">이 자세로 잡았어요</button>
      <button type="button" class="pixel-button golf-skip">터치로 할게요</button>
    </div>
    <div class="golf-controls" hidden>
      <div class="golf-club">
        <button type="button" class="pixel-button" data-action="club" data-direction="-1" aria-label="이전 클럽">‹</button>
        <span></span>
        <button type="button" class="pixel-button" data-action="club" data-direction="1" aria-label="다음 클럽">›</button>
      </div>
      <div class="golf-aim">
        <button type="button" class="pixel-button" data-action="aim" data-direction="-1">← 왼쪽</button>
        <button type="button" class="pixel-button" data-action="aim" data-direction="1">오른쪽 →</button>
      </div>
      <div class="golf-power">
        <label for="golf-power">힘 조절</label>
        <input id="golf-power" type="range" min="7" max="100" value="70">
        <output></output>
      </div>
      <progress class="pixel-meter golf-preview" max="100" value="0" aria-label="스윙 힘"></progress>
      <button type="button" class="pixel-button golf-shot" data-tone="primary">눌러서 스윙해요</button>
      <button type="button" class="pixel-button golf-mode">터치로 바꿔요</button>
      <small class="golf-hint"></small>
    </div>`
  const $ = selector => panel.querySelector(selector)
  $('.pixel-player').textContent = 'P'+ctx.player.slot
  const status = $('.golf-pad-status')
  const setup = $('.golf-setup')
  const calibrate = $('.golf-calibrate')
  const shot = $('.golf-shot')
  const mode = $('.golf-mode')
  const meter = $('.golf-preview')
  const slider = $('#golf-power')
  const output = $('output')
  const abort = new AbortController()
  const eventOptions = {signal:abort.signal}
  const hold = ctx.player.calibration?.find(step=>step.kind==='hold')
  let detector = hold?.orientation && !hold.skipped ? new SwingDetector(hold.orientation) : null
  let zero = hold?.orientation
  let touch = !detector
  let held = false
  let state
  let stage = 0
  let frame
  let flashUntil = 0
  let waiting = false
  let readySent = false
  let lastPoseAt = -Infinity
  let lastPose = ''

  function send(type,values={}) {
    return ctx.send({type,round:state?.round,...values})
  }

  function render() {
    if (!state) return
    setup.hidden = state.phase !== 'setup' || state.ready
    $('.golf-controls').hidden = ['setup','intro','card'].includes(state.phase)
    const play = state.phase === 'aim' && !state.locked && !waiting
    shot.disabled = !play
    panel.querySelectorAll('[data-action]').forEach(button=>{button.disabled=!play})
    $('.golf-club span').textContent = clubs[state.club]?.name ?? ''
    $('.golf-hint').textContent = state.distance+' m · '+state.lie+(state.grade ? ' · 내리막 '+state.grade : '')
    $('.golf-power').hidden = !touch
    mode.hidden = !detector
    mode.textContent = touch ? '모션으로 바꿔요' : '터치로 바꿔요'
    shot.textContent = touch ? '공을 쳐요' : held ? '그대로 스윙해요' : '엄지를 누른 채 스윙해요'
    if (performance.now() < flashUntil) return
    status.textContent = ({
      setup:state.ready || readySent ? '준비됐어요' : [
        '폰을 꽉 잡고 아래로 향해요', '엄지를 떼고 작게 연습 스윙해요', '화면을 가볍게 눌러요'
      ][stage],
      intro:'폰을 꽉 잡아요 · 주변을 살펴요',
      aim:state.locked || waiting ? '다른 스윙을 기다려요' : state.hole+'홀 · '+state.seconds+'초 안에 스윙해요',
      flight:'공이 움직여요',
      review:state.report ?? '결과를 확인해요',
      card:'화면에서 스코어카드를 봐요'
    })[state.phase]
  }

  function ready() {
    if (!send('ready',{touch,orientation:zero,reference:detector?.reference})) return
    readySent = true
    render()
  }

  calibrate.addEventListener('click',()=>{
    if (stage === 2) { ready(); return }
    if (stage !== 0 || !ctx.sensors.orientation) return
    zero = [...ctx.sensors.orientation]
    detector = new SwingDetector(zero)
    touch = false
    stage = 1
    $('.golf-setup progress').value = 1
    calibrate.disabled = true
    calibrate.textContent = '연습 스윙을 기다려요'
    setup.dataset.step = 'swing'
    render()
  },eventOptions)
  $('.golf-skip').addEventListener('click',()=>{touch=true; ready()},eventOptions)
  mode.addEventListener('click',()=>{touch=!touch; held=false; detector?.reset(); render()},eventOptions)
  panel.addEventListener('click',event=>{
    const button = event.target.closest('[data-action]')
    if (button) send(button.dataset.action,{direction:Number(button.dataset.direction)})
  },eventOptions)
  slider.addEventListener('input',()=>{ output.value=slider.value+'%' },eventOptions)
  output.value = slider.value+'%'

  function move(power,face,live) {
    if (state?.phase !== 'aim' || state.locked || waiting) return
    if (!send(live ? 'swing' : 'practice',{power,face})) return
    meter.value = Math.round(power*100)
    if (live) {
      waiting = true
      flashUntil = 0
      ctx.vibrate(18)
    } else {
      flashUntil = performance.now()+1300
      status.textContent = '연습 '+meter.value+'% · 페이스 '+Math.round(face)+'°'
    }
    render()
  }

  shot.addEventListener('pointerdown',event=>{
    if (touch || shot.disabled || event.button !== 0) return
    held = true
    shot.setPointerCapture(event.pointerId)
    render()
  },eventOptions)
  function release() { if (held) { held=false; render() } }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) shot.addEventListener(event,release,eventOptions)
  document.addEventListener('visibilitychange',release,eventOptions)
  shot.addEventListener('click',()=>{if (touch) move(Number(slider.value)/100,0,true)},eventOptions)

  const off = ctx.onMessage(event=>{
    if (event.type !== 'golf') return
    if (!state && event.calibration) {
      const { orientation, reference } = event.calibration
      if (orientation) detector = new SwingDetector(orientation,reference)
      touch = !!event.calibration.touch
    }
    if (state?.round !== event.round) {
      waiting = false
      flashUntil = 0
      meter.value = 0
      detector?.reset()
      held = false
    }
    state = event
    render()
  })
  ctx.root.append(panel)
  send('sync')

  function tick(now) {
    if (detector && !touch && (state?.phase === 'aim' || state?.phase === 'setup' && stage === 1)) {
      const entering = state.phase === 'setup'
      const result = detector.sample(ctx.sensors.orientation,now,held,!entering && state.club === 3)
      if (result && entering) {
        detector.reference = clamp(result.speed,swingLimits.minReference,swingLimits.maxReference)
        stage = 2
        calibrate.disabled = false
        calibrate.textContent = '준비됐어요'
        $('.golf-setup progress').value = 3
        setup.dataset.step = ''
        ctx.vibrate(20)
        render()
      } else if (result) move(result.power,result.face,result.live)
    }
    if (now-lastPoseAt >= 33) {
      const motion = !touch && state?.phase === 'aim' ? Math.round((detector?.motion ?? 0)*100)/100 : 0
      const pose = motion+' '+Number(held)
      if (pose !== lastPose) {
        lastPose = pose
        ctx.setValues([motion,Number(held)])
      }
      lastPoseAt = now
    }
    if (flashUntil && now >= flashUntil) { flashUntil=0; render() }
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
  return { dispose() {
    cancelAnimationFrame(frame)
    abort.abort()
    off()
    ctx.setValues([])
    panel.remove()
  } }
}
