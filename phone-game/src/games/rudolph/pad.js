import { GestureDetector, gestureSettings } from './gesture.js';
import { STUMBLE_LENGTH, clockText } from './run.js';
import { glyph, healthMeter } from './ui.js';
import '../../platform/pixel.css';
import './rudolph.css';

const labels = {
  jump: ['jump', '뛰어요!'],
  duck: ['duck', '숙여요!'],
  hit: ['hit', '부딪혔어요!'],
  run: ['snow', '달리고 있어요']
};

export function createPad(ctx) {
  const panel = document.createElement('section');
  panel.className = 'rd-pad pixel-ui pixel-panel';
  panel.style.setProperty('--player-color', ctx.player.color);
  panel.innerHTML = `
    <header class="rd-pad-head">
      <div><small>가장 빠른 루돌프</small><span class="rd-player pixel-badge pixel-player"><strong></strong></span></div>
      ${healthMeter}
    </header>
    <div class="rd-pad-readout pixel-panel">
      <div class="rd-pad-icon pixel-badge">${glyph('snow')}</div>
      <p class="rd-pad-pose pixel-toast" role="status">출발을 기다려요</p>
      <time>00:00.0</time>
      <span class="rd-pad-speed pixel-badge">26 km/h</span>
    </div>
    <div class="rd-pad-actions">
      <button type="button" class="pixel-button" data-action="jump" data-tone="warning">${glyph('jump')} 뛰어요</button>
      <button type="button" class="pixel-button" data-action="duck" data-tone="primary">${glyph('duck')} 숙여요</button>
    </div>
    <button type="button" class="rd-cheer pixel-button" data-tone="primary" hidden>${glyph('snow')} 친구를 응원해요</button>
    <p class="rd-pad-hint">화면을 위아래로 밀어도 돼요</p>
  `;
  panel.querySelector('.rd-pad-head strong').textContent = ctx.player.name;
  const hearts = panel.querySelector('progress');
  const clock = panel.querySelector('time');
  const speed = panel.querySelector('.rd-pad-speed');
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
  let ready = false;
  let held = false;
  let frame;
  let flashUntil = 0;
  let stumbleUntil = 0;
  let lastGesture = -Infinity;
  let hostPose = 'run';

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
    if (!ready || out || performance.now() < stumbleUntil) return;
    if (source === 'touch') lastGesture = performance.now();
    if (!ctx.send({ type })) return;
    show(type);
    ctx.vibrate(type === 'jump' ? 24 : 16);
    flashUntil = performance.now() + 330;
  }

  function updateHeld(sensorDuck) {
    const next = ready && !out && (sensorDuck || [...pointers.values()].some(({ duck }) => duck));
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

  cheer.addEventListener('click', () => ctx.send({ type: 'cheer' }), options);
  const off = ctx.onMessage((event) => {
    if (!['status', 'hit', 'action', 'cheered'].includes(event.type)) return;
    ready = event.count === 0;
    out = event.out;
    hostPose = event.pose;
    if (hearts.value !== event.hearts) hearts.value = event.hearts;
    clock.textContent = clockText(event.time);
    speed.textContent = event.speed;
    cheer.hidden = !out;
    controls.hidden = out;
    if (event.type === 'hit') {
      ctx.vibrate(105);
      stumbleUntil = performance.now() + STUMBLE_LENGTH * 1000;
      flashUntil = performance.now() + 430;
      show('hit');
    } else if (event.type === 'cheered') {
      ctx.vibrate(23);
      flashUntil = performance.now() + 550;
      show('out', '응원을 보냈어요!', 'hit');
    } else if (!ready) {
      show('ready', `출발까지 ${event.count}초`, 'snow');
    }
  });

  function animate(now) {
    const move = sensors.update(ctx.sensors, now);
    for (const pointer of pointers.values()) {
      if (pointer.action !== 'duck' || pointer.swiped || pointer.held || now - pointer.at < 85) continue;
      pointer.held = true;
      pointer.duck = true;
      act('duck');
    }
    if (move.action && now - lastGesture > 310) act(move.action, 'motion');
    updateHeld(move.duckHeld);
    if (ready && now >= flashUntil) {
      if (out) show('out', '달리기를 마쳤어요', 'snow');
      else show(hostPose);
    }
    const message = out ? '친구에게 눈꽃을 보내요' : ctx.sensors.motion ? '폰을 위아래로 움직이거나 화면을 밀어요' : '화면을 위아래로 밀어도 돼요';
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
      ctx.setValues([0]);
      panel.remove();
    }
  };
}
