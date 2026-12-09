import { BUTTON } from '../../shared/protocol.js';
import { upVector, wheelAngle } from '../../shared/steering.js';
import { itemShake } from './item-gesture.js';
import { ITEMS } from './items.js';
import '../../platform/pixel.css';
import './pedals.css';

export function createPad(ctx) {
  const panel = document.createElement('section');
  panel.className = 'drive-controls pixel-ui';
  panel.style.setProperty('--player-color', ctx.player.color);
  panel.innerHTML = `<header class="drive-status pixel-panel"><strong class="drive-slot pixel-badge pixel-player"></strong>
    <span class="drive-position">출발을 기다려요</span><span class="drive-progress">
      <span class="drive-lap"></span><progress class="pixel-meter" max="1" value="0" aria-label="경주 진행률"></progress>
    </span></header>
    <div class="drive-buttons">
      <div class="drive-left">
        <div class="drive-tools">
          <button type="button" class="drift pixel-button" data-control="drift" data-tone="warning">드리프트</button>
          <button type="button" class="drive-aim pixel-button" data-control="aim" aria-label="뒤로 던져요" aria-pressed="false">↑ 앞</button>
        </div>
        <button type="button" class="drive-item pixel-button" data-control="item" disabled><b aria-hidden="true">◇</b><span>아이템 없음</span></button>
        <button type="button" class="brake pixel-button" data-control="brake">브레이크</button>
      </div>
      <button type="button" class="gas pixel-button" data-control="gas" data-tone="primary">가속</button>
    </div>
    <div class="drive-touch" hidden>
      <button type="button" class="pixel-button" data-control="left" aria-label="왼쪽으로 조향">◀</button>
      <button type="button" class="pixel-button" data-control="right" aria-label="오른쪽으로 조향">▶</button>
    </div>
    <div class="drive-help">
      <p class="drive-hint">가속 중 두 번 흔들어도 써요. 두 페달을 꾹 누르면 돌아와요.</p>
      <p class="drive-confirm" role="status" hidden></p>
    </div>`;
  const $ = selector => panel.querySelector(selector);
  const status = $('.drive-position'), lap = $('.drive-lap'), itemButton = $('.drive-item'), touch = $('.drive-touch');
  const progress = $('.pixel-meter'), glyph = $('.drive-item b'), label = $('.drive-item span');
  const aim = $('.drive-aim'), hint = $('.drive-hint'), confirmation = $('.drive-confirm');
  const buttons = Object.fromEntries([...panel.querySelectorAll('[data-control]')].map(button => [button.dataset.control,button]));
  const pedals = { gas: BUTTON.B, brake: BUTTON.A, drift: BUTTON.CENTER };
  const pointers = new Map(), keys = new Set();
  const abort = new AbortController();
  const events = { signal: abort.signal };
  const shake = { count:ctx.sensors.shakes, angle:null, at:-Infinity };
  let held = new Set(), rear = false, aimChosen = false, item = null, raceReady = false, fallback = false;
  let pendingUntil = 0, noteTimer, frame;
  $('.drive-slot').textContent = `P${ctx.player.slot}`;

  function renderItem() {
    const metadata = ITEMS[item];
    itemButton.disabled = !metadata || !raceReady || performance.now() < pendingUntil;
    itemButton.dataset.ready = String(!itemButton.disabled);
    glyph.textContent = metadata?.icon ?? '◇';
    label.textContent = metadata?.name ?? '아이템 없음';
    itemButton.style.setProperty('--item',metadata?.color ?? 'var(--qa-edge)');
  }

  function setAim(value) {
    rear = value;
    aim.setAttribute('aria-pressed',String(rear));
    aim.textContent = rear ? '↓ 뒤' : '↑ 앞';
  }

  function activate(control, wasBraking = false) {
    if (control === 'aim') {
      aimChosen = true;
      setAim(!rear);
      ctx.vibrate(12);
    }
    if (control !== 'item' || itemButton.disabled) return;
    if (ctx.send({ type:'item', item, rear:rear || held.has('brake') || wasBraking })) {
      pendingUntil = performance.now() + 900;
      renderItem();
    }
  }

  function sync() {
    const previous = held;
    held = new Set([...pointers.values(),...keys].filter(Boolean));
    for (const [control,bit] of Object.entries(pedals)) {
      const down = held.has(control);
      if (down === previous.has(control)) continue;
      buttons[control].classList.toggle('down',down);
      ctx.setButton(bit,down);
      if (down) ctx.vibrate(12);
    }
    if (fallback && (held.has('left') !== previous.has('left') || held.has('right') !== previous.has('right'))) {
      ctx.setValues([Number(held.has('right')) - Number(held.has('left'))]);
    }
    for (const side of ['left','right']) buttons[side].classList.toggle('down',fallback && held.has(side));
  }

  function controlAt(x,y) {
    const button = document.elementFromPoint(x,y)?.closest('[data-control]');
    return button && panel.contains(button) ? button.dataset.control : null;
  }

  function movePointer(id,control) {
    const previous = pointers.get(id);
    if (previous === control) return;
    pointers.set(id,control);
    sync();
    activate(control,previous === 'brake');
  }

  panel.addEventListener('pointerdown',event => {
    if (event.button !== 0) return;
    const control = controlAt(event.clientX,event.clientY);
    if (!control) return;
    event.preventDefault();
    panel.setPointerCapture(event.pointerId);
    movePointer(event.pointerId,control);
  },events);
  panel.addEventListener('pointermove',event => {
    if (pointers.has(event.pointerId)) movePointer(event.pointerId,controlAt(event.clientX,event.clientY));
  },events);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) panel.addEventListener(type,event => {
    if (type === 'lostpointercapture' && event.target !== panel) return;
    if (pointers.delete(event.pointerId)) sync();
  },events);

  panel.addEventListener('keydown',event => {
    const control = event.target.dataset.control;
    if (!control || control === 'aim' || control === 'item' || !['Space','Enter'].includes(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    keys.add(control);
    sync();
  },events);
  panel.addEventListener('keyup',event => {
    if (['Space','Enter'].includes(event.code) && keys.delete(event.target.dataset.control)) sync();
  },events);
  panel.addEventListener('focusout',event => {
    if (keys.delete(event.target.dataset.control)) sync();
  },events);
  panel.addEventListener('click',event => {
    if (event.detail === 0) activate(event.target.closest('[data-control]')?.dataset.control);
  },events);
  panel.addEventListener('contextmenu',event => event.preventDefault(),events);

  function clearContacts() {
    for (const id of pointers.keys()) if (panel.hasPointerCapture(id)) panel.releasePointerCapture(id);
    pointers.clear();
    keys.clear();
    sync();
  }
  addEventListener('blur',clearContacts,events);
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) clearContacts();
  },events);

  const skipped = ctx.player.calibration.some(step => step.skipped);
  function sample(now) {
    const orientation = ctx.sensors.orientation;
    const nextFallback = skipped || !orientation;
    if (nextFallback !== fallback) {
      fallback = nextFallback;
      touch.hidden = !fallback;
      for (const [id,control] of pointers) if (control === 'left' || control === 'right') pointers.set(id,null);
      keys.delete('left');
      keys.delete('right');
      sync();
      ctx.setValues(fallback ? [0] : []);
    }
    let angle = null;
    if (!fallback) {
      const [x,y] = upVector(orientation[1],orientation[2]);
      if (Math.hypot(x,y) >= .38) angle = wheelAngle(orientation[1],orientation[2]);
    }
    if (pendingUntil && now >= pendingUntil) {
      pendingUntil = 0;
      renderItem();
    }
    if (itemShake(shake,{ count:ctx.sensors.shakes, angle, now,
      armed:held.has('gas') && !itemButton.disabled })) activate('item');
    frame = requestAnimationFrame(sample);
  }

  const unsub = ctx.onMessage(message => {
    if (message?.type === 'kart-item-used') {
      item = null;
      pendingUntil = 0;
      renderItem();
      hint.hidden = true;
      confirmation.hidden = false;
      confirmation.textContent = `${ITEMS[message.item]?.name ?? '아이템'} · 사용했어요!`;
      ctx.vibrate(48);
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => { confirmation.hidden = true; hint.hidden = false; },1250);
      return;
    }
    if (message?.type !== 'kart') return;
    if (item !== message.item) {
      item = message.item;
      pendingUntil = 0;
      if (!aimChosen) setAim(item === 'foam');
    }
    raceReady = (!message.phase || message.phase === 'go') && !message.done;
    renderItem();
    const position = `${message.rank}위`;
    status.textContent = message.phase === 'grid' ? (message.launch ? '지금 가속해요!' : `${message.number}초 뒤 출발해요`) :
      message.phase === 'go' ? '출발!' : message.done ? `${position}로 완주했어요` : position;
    lap.textContent = `${message.lap} / ${message.laps} 바퀴`;
    progress.value = message.progress ?? 0;
  });

  ctx.root.append(panel);
  frame = requestAnimationFrame(sample);
  return {
    dispose() {
      cancelAnimationFrame(frame);
      clearTimeout(noteTimer);
      clearContacts();
      ctx.setValues([]);
      unsub();
      abort.abort();
      panel.remove();
    }
  };
}
