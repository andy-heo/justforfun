import { avatarIcon } from '../../platform/player-avatar.js';
import { GestureDetector, gestureSettings } from './gesture.js';
import { STUMBLE_LENGTH, clockText } from './run.js';
import { glyph, healthMeter, markResultView, paintHearts } from './ui.js';
import '../../platform/pixel.css';
import './rudolph.css';

const labels = {
  jump: ['jump', '뛰어요!'],
  duck: ['duck', '숙여요!'],
  hit: ['hit', '부딪혔어요!'],
  run: ['snow', '달리고 있어요']
};

const pulses = {
  jump: [[0,24]], duck: [[0,13],[51,13]], land: [[0,18]], hit: [[0,74],[102,50]],
  pass: [[0,9]], near: [[0,12],[40,19]], gift: [[0,17],[68,25],[131,38]],
  miss: [[0,42]], out: [[0,98],[130,48],[209,45]],
  win: [[0,20],[62,27],[136,38],[228,66]], loss: [[0,58],[118,38]], cheer: [[0,20],[59,12]],
  pressure: [[0,50],[85,12]], chain: [[0,18],[60,19],[130,39]]
};

export function createPad(ctx) {
  markResultView(ctx.root.closest('#pad-content'));
  const panel = document.createElement('section');
  panel.className = 'rd-pad pixel-ui pixel-panel';
  panel.style.setProperty('--player-color', ctx.player.color);
  panel.innerHTML = `
    <header class="rd-pad-head">
      <div><small>가장 빠른 루돌프</small><span class="rd-player pixel-badge pixel-player"><strong></strong></span></div>
      ${healthMeter}
    </header>
    <div class="rd-pad-readout pixel-panel">
      <div class="rd-telegraph" aria-hidden="true"><div class="rd-arrow">${glyph('jump')}</div></div>
      <div class="rd-pad-gifts pixel-badge" aria-label="받은 선물 0개">${glyph('gift')} <strong>0</strong></div>
      <div class="rd-pad-icon pixel-badge">${glyph('snow')}</div>
      <p class="rd-pad-pose pixel-toast" role="status">출발을 기다려요</p>
      <time>00:00.0</time>
      <span class="rd-pad-speed pixel-badge">26 km/h</span>
      <small class="rd-pad-place"></small>
      <div class="rd-pad-recap" hidden><strong></strong><small></small></div>
      <small class="rd-pad-best" hidden></small>
    </div>
    <div class="rd-pad-actions">
      <button type="button" class="pixel-button" data-action="jump" data-tone="warning">${glyph('jump')} 뛰어요</button>
      <button type="button" class="pixel-button" data-action="duck" data-tone="primary">${glyph('duck')} 숙여요</button>
    </div>
    <button type="button" class="rd-cheer pixel-button" data-tone="primary" hidden>${glyph('snow')} 친구를 응원해요</button>
    <p class="rd-pad-hint">화면을 위아래로 밀어도 돼요</p>
  `;
  panel.querySelector('.rd-pad-head strong').textContent = ctx.player.name;
  panel.querySelector('.rd-player').prepend(avatarIcon(ctx.player.avatar));
  const hearts = panel.querySelector('progress');
  const clock = panel.querySelector('time');
  const speed = panel.querySelector('.rd-pad-speed');
  const position = panel.querySelector('.rd-pad-place');
  const summary = panel.querySelector('.rd-pad-recap');
  const gifts = panel.querySelector('.rd-pad-gifts');
  const giftNumber = gifts.querySelector('strong');
  const records = panel.querySelector('.rd-pad-best');
  const arrow = panel.querySelector('.rd-telegraph .rd-glyph');
  const title = panel.querySelector('.rd-pad-pose');
  const icon = panel.querySelector('.rd-pad-icon .rd-glyph');
  const hint = panel.querySelector('.rd-pad-hint');
  const controls = panel.querySelector('.rd-pad-actions');
  const cheer = panel.querySelector('.rd-cheer');
  const sensors = new GestureDetector(gestureSettings(ctx.player.calibration));
  const events = new AbortController();
  const options = { signal: events.signal };
  const pointers = new Map();
  let out = false;
  let solo = false;
  let ready = false;
  let held = false;
  let frame;
  let flashUntil = 0;
  let stumbleUntil = 0;
  let lastGesture = -Infinity;
  let hostPose = 'run';
  let incoming = null;
  let paused = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let result = false;
  let vibration = [];

  function buzz(pattern) {
    if (!pulses[pattern]) return;
    for (const pulse of vibration) clearTimeout(pulse);
    vibration = pulses[pattern].map(([at, ms]) => setTimeout(() => ctx.vibrate(ms), at));
  }

  function show(pose, text, mark) {
    if (panel.dataset.pose !== pose) {
      panel.dataset.pose = pose;
      title.dataset.tone = pose === 'hit' || pose === 'jump' ? 'warning' : 'primary';
    }
    const [symbol, label] = labels[pose] ?? labels.run;
    if (icon.dataset.glyph !== (mark ?? symbol)) icon.dataset.glyph = mark ?? symbol;
    if (title.textContent !== (text ?? label)) title.textContent = text ?? label;
  }

  function act(type, source = 'touch') {
    if (!ready || out || result || ctx.paused || performance.now() < stumbleUntil) return;
    if (source === 'touch') lastGesture = performance.now();
    if (!ctx.send({ type })) return;
    show(type);
    buzz(type);
    flashUntil = performance.now() + 330;
  }

  function updateHeld(sensorDuck) {
    const next = ready && !out && !ctx.paused && !result && (sensorDuck || [...pointers.values()].some(({ duck }) => duck));
    if (next === held) return;
    held = next;
    ctx.setValues([Number(held)]);
  }

  panel.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('.rd-cheer')) return;
    const button = event.target.closest('[data-action]');
    const type = button?.dataset.action;
    (button ?? panel).setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, action: type, at: performance.now() });
  }, options);

  panel.addEventListener('pointermove', (event) => {
    const origin = pointers.get(event.pointerId);
    if (!origin) return;
    const dy = event.clientY - origin.y;
    if (Math.abs(dy) < 35 || Math.abs(dy) <= Math.abs(event.clientX - origin.x)) return;
    const type = dy < 0 ? 'jump' : 'duck';
    if (origin.swiped) return;
    origin.swiped = true;
    origin.duck = type === 'duck';
    if (!(origin.held && origin.action === type)) act(type);
  }, options);

  panel.addEventListener('pointerup', ({ pointerId }) => {
    const origin = pointers.get(pointerId);
    pointers.delete(pointerId);
    if (origin?.action && !origin.swiped && !origin.held) act(origin.action);
  }, options);
  for (const type of ['pointercancel', 'lostpointercapture']) {
    panel.addEventListener(type, ({ pointerId }) => pointers.delete(pointerId), options);
  }
  panel.addEventListener('click', (event) => {
    const type = event.target.closest('[data-action]')?.dataset.action;
    if (type && event.detail === 0) act(type);
  }, options);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    pointers.clear();
    updateHeld(false);
  }, options);

  cheer.addEventListener('click', () => { if (!ctx.paused && !result) ctx.send({ type: 'cheer' }); }, options);

  function flash(tone, shake = false) {
    panel.dataset.flash = tone;
    panel.classList.remove('rd-flashing');
    void panel.offsetWidth;
    panel.classList.add('rd-flashing');
    if (shake && !reduced) panel.animate([{}, { translate:'-7px 0' }, { translate:'6px 0' }, { translate:'-4px 0' }, { translate:'0 0' }],
      { duration:300, easing:'steps(2,end)' });
  }
  const off = ctx.onMessage((event) => {
    if (!['status','hit','out','pass','near','gift','miss','land','pressure','result','cheered','chain'].includes(event.type) || result) return;
    ready = event.count === 0;
    out = event.out;
    solo = event.solo;
    hostPose = event.pose;
    incoming = event.cue;
    paintHearts(hearts, event.hearts);
    const giftCount = event.gifts ?? 0;
    if (giftNumber.textContent !== String(giftCount)) {
      giftNumber.textContent = giftCount;
      gifts.setAttribute('aria-label', `받은 선물 ${giftCount}개`);
    }
    clock.textContent = clockText(event.time);
    speed.textContent = event.speed;
    position.textContent = [event.solo ? '' : event.rank + '위', event.combo >= 2 ? event.combo + '연속' : ''].filter(Boolean).join(' · ');
    cheer.hidden = !out || solo;
    controls.hidden = out;
    if (event.type === 'result') {
      result = true;
      controls.hidden = true;
      cheer.hidden = true;
      hint.hidden = true;
      position.textContent = event.solo ? '생존 기록' : event.rank + '위';
      summary.querySelector('strong').textContent = event.passes ?? '';
      summary.querySelector('small').textContent = event.detail;
      summary.hidden = false;
      if (event.solo) clock.textContent = event.seconds.toFixed(2) + '초';
      records.textContent = event.solo ? event.comparison
        : '내 최고 ' + event.personalBest.toFixed(2) + '초 · 이 방 최고 ' + event.roomBest.toFixed(2) + '초';
      records.hidden = false;
      const headline = event.outcome === 'practice' ? (event.coach || '첫 장애물에 다시 도전해요')
        : event.outcome === 'win' ? '우승했어요!' : event.best ? '내 기록을 넘었어요!' : '경주를 마쳤어요';
      show('result', headline, 'snow');
      flash(event.best || event.outcome === 'win' ? 'gold' : 'mint');
      buzz(event.outcome === 'win' ? 'win' : event.outcome === 'finish' || event.outcome === 'practice' ? 'loss' : 'land');
    } else if (event.type === 'hit' || event.type === 'out') {
      buzz(event.type);
      stumbleUntil = performance.now() + STUMBLE_LENGTH * 1000;
      flashUntil = performance.now() + 430;
      show('hit');
      flash('red', true);
    } else if (event.type === 'cheered') {
      buzz('cheer');
      flashUntil = performance.now() + 550;
      show('out', '응원을 보냈어요!', 'hit');
    } else if (event.type === 'gift' || event.type === 'near' || event.type === 'chain') {
      buzz(event.type);
      flashUntil = performance.now() + 420;
      flash(event.type === 'near' ? 'mint' : 'gold');
      show(event.type, event.type === 'gift' ? '선물 +1!' : event.type === 'chain'
        ? (event.soloChain ? '세 번 연속! ♥' : '함께 통과! ♥') : '아슬아슬!', 'snow');
    } else if (event.type === 'pressure') {
      buzz('pressure');
      flashUntil = performance.now() + 380;
      show('gift', '눈폭탄이 와요!', 'hit');
    } else if (event.type !== 'status') {
      if (event.type === 'pass') flash('mint');
      buzz(event.type);
    } else if (!ready) {
      show('ready', `출발까지 ${event.count}초`, 'snow');
    }
  });

  function animate(now) {
    if (paused !== Boolean(ctx.paused)) {
      paused = Boolean(ctx.paused);
      if (paused) {
        pointers.clear();
        updateHeld(false);
      }
      for (const button of controls.querySelectorAll('button')) button.disabled = paused;
      cheer.disabled = paused;
    }
    const direction = !paused && ready && !out && !result && incoming?.direction;
    if (direction) {
      if (panel.dataset.cue !== direction) panel.dataset.cue = direction;
      if (arrow.dataset.glyph !== direction) arrow.dataset.glyph = direction;
    } else if (panel.hasAttribute('data-cue')) panel.removeAttribute('data-cue');
    const move = sensors.update(ctx.sensors, now);
    for (const pointer of pointers.values()) {
      if (pointer.action !== 'duck' || pointer.swiped || pointer.held || now - pointer.at < 85) continue;
      pointer.held = true;
      pointer.duck = true;
      act('duck');
    }
    if (move.action && now - lastGesture > 310) act(move.action, 'motion');
    updateHeld(move.duckHeld);
    if (paused && !result) show('paused', '잠시 쉬어요', 'snow');
    else if (ready && !result && now >= flashUntil) {
      if (out) show('out', '달리기를 마쳤어요', 'snow');
      else if (incoming && hostPose === 'run') {
        show(`cue-${incoming.direction}`, incoming.gift ? '선물이 와요!' :
          incoming.direction === 'jump' ? '곧 뛰어요!' : '곧 숙여요!', incoming.direction);
      }
      else show(hostPose);
    }
    const message = out ? (solo ? '기록을 확인하고 있어요' : '친구에게 눈꽃을 보내요')
      : ctx.sensors.motion ? '폰을 위아래로 움직이거나 화면을 밀어요' : '화면을 위아래로 밀어도 돼요';
    if (hint.textContent !== message) hint.textContent = message;
    frame = requestAnimationFrame(animate);
  }
  ctx.root.append(panel);
  ctx.send({ type: 'sync' });
  frame = requestAnimationFrame(animate);
  return {
    dispose() {
      cancelAnimationFrame(frame);
      events.abort();
      off();
      for (const pulse of vibration) clearTimeout(pulse);
      ctx.setValues([0]);
      panel.remove();
    }
  };
}
