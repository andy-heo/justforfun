import { BUTTON } from '../../shared/protocol.js';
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
      <div class="drive-pedal-side"><button type="button" class="drift pixel-button" data-tone="warning">드리프트</button>
        <button type="button" class="brake pixel-button">브레이크</button></div>
      <div class="drive-loadout">
        <button type="button" class="drive-item pixel-button" disabled><b aria-hidden="true">◇</b><span>아이템 없음</span></button>
        <div class="drive-aim" role="group" aria-label="아이템 방향"><button type="button" class="pixel-button" data-rear="false" aria-pressed="true">↑ 앞</button>
          <button type="button" class="pixel-button" data-rear="true" aria-pressed="false">↓ 뒤</button></div>
      </div>
      <div class="drive-pedal-side drive-throttle"><button type="button" class="gas pixel-button" data-tone="primary">가속</button></div>
    </div>
    <div class="drive-touch" hidden><button type="button" class="pixel-button" aria-label="왼쪽으로 조향">◀</button>
      <button type="button" class="pixel-button" aria-label="오른쪽으로 조향">▶</button></div>
    <p class="drive-hint">두 페달을 함께 누르고 있으면 코스로 돌아와요.</p>`;
  const $ = selector => panel.querySelector(selector);
  const status = $('.drive-position'), lap = $('.drive-lap'), itemButton = $('.drive-item'), touch = $('.drive-touch');
  const progress = $('.pixel-meter'), itemGlyph = $('.drive-item b'), itemLabel = $('.drive-item span');
  const aims = [...panel.querySelectorAll('[data-rear]')];
  const abort = new AbortController();
  const events = { signal: abort.signal };
  const resetters = [];
  let rear = false, heldItem = null, touchActive = false, aimChosen = false;
  $('.drive-slot').textContent = `P${ctx.player.slot}`;

  function hold(button, start, stop) {
    let pointer = null, keyboard = false;
    const sync = () => {
      const down = pointer !== null || keyboard;
      button.classList.toggle('down',down);
      if (down) start();
      else stop();
    };
    button.addEventListener('pointerdown',e => {
      if (e.button !== 0 || pointer !== null) return;
      e.preventDefault();
      pointer = e.pointerId;
      button.setPointerCapture(pointer);
      sync();
    },events);
    for (const type of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(type,e => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      sync();
    },events);
    button.addEventListener('keydown', e => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      e.preventDefault();
      if (keyboard) return;
      keyboard = true;
      sync();
    },events);
    button.addEventListener('keyup', e => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      keyboard = false;
      sync();
    },events);
    resetters.push(() => { pointer = null; keyboard = false; sync(); });
  }

  for (const [selector,bit] of [['.brake',BUTTON.A],['.gas',BUTTON.B],['.drift',BUTTON.CENTER]]) {
    hold($(selector), () => { ctx.setButton(bit,true); ctx.vibrate(12); }, () => ctx.setButton(bit,false));
  }
  const steering = new Set();
  [...touch.children].forEach((button,i) => {
    const direction = i * 2 - 1;
    const sync = () => ctx.setValues(touchActive ? [[...steering].reduce((sum,value) => sum+value,0)] : []);
    hold(button, () => { steering.add(direction); sync(); }, () => { steering.delete(direction); sync(); });
  });
  const updateTouch = () => {
    const fallback = !ctx.sensors.orientation || ctx.player.calibration.some(step => step.skipped);
    if (fallback === touchActive) return;
    touchActive = fallback;
    touch.hidden = !fallback;
    steering.clear();
    ctx.setValues(fallback ? [0] : []);
  };
  updateTouch();
  const sensorTimer = setInterval(updateTouch,450);
  addEventListener('blur',() => resetters.forEach(reset => reset()),events);
  panel.addEventListener('contextmenu',event => event.preventDefault(),events);

  function aim(value) {
    rear = value;
    aims.forEach(button => button.setAttribute('aria-pressed',String((button.dataset.rear === 'true') === rear)));
  }
  aims.forEach(button => button.addEventListener('click',() => {
    aimChosen = true;
    aim(button.dataset.rear === 'true');
    ctx.vibrate(12);
  },events));
  itemButton.addEventListener('click',() => {
    if (heldItem && ctx.send({ type: 'item', rear })) itemButton.disabled = true;
  },events);
  const unsub = ctx.onMessage(message => {
    if (message?.type !== 'kart') return;
    const item = ITEMS[message.item];
    if (message.item !== heldItem) {
      heldItem = message.item;
      if (!aimChosen) aim(message.item === 'foam');
    }
    itemButton.disabled = !item || Boolean(message.phase) || message.done;
    itemButton.dataset.ready = String(!itemButton.disabled);
    itemGlyph.textContent = item?.icon ?? '◇';
    itemLabel.textContent = item?.name ?? '아이템 없음';
    itemButton.style.setProperty('--item',item?.color ?? 'var(--qa-edge)');
    const position = `${message.rank}위`;
    status.textContent = message.phase === 'grid' ? (message.launch ? '지금 가속해요!' : `${message.number}초 뒤 출발해요`) :
      message.phase === 'go' ? '출발!' : message.done ? `${position}로 완주했어요` : position;
    lap.textContent = `${message.lap} / ${message.laps} 바퀴`;
    progress.value = message.progress ?? 0;
  });

  ctx.root.append(panel);
  return {
    dispose() {
      clearInterval(sensorTimer);
      resetters.forEach(reset => reset());
      ctx.setValues([]);
      unsub();
      abort.abort();
      panel.remove();
    }
  };
}
