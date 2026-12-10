import { BUTTON } from '../../shared/protocol.js';
import { upVector, wheelAngle } from '../../shared/steering.js';
import { avatarIcon } from '../../platform/player-avatar.js';
import { itemShake } from './item-gesture.js';
import { ITEMS } from './items.js';
import { mountRaceResults } from './race-results.js';
import '../../platform/pixel.css';
import './pedals.css';

const patterns = {
  launch:[31,42], go:[62], pickup:[25,33,58], boost:[160,85,144], hit:[106,46,83],
  haze:[34,21,52,18], block:[69,31], bump:[20], reset:[48,56], stall:[90,22],
  strike:[36,68], miss:[63,18], cone:[71], wash:[72,35,26], time:[18,18,50],
  win:[47,47,165], silver:[56,56,82], bronze:[36,94], finish:[50,90], loss:[105,28]
};
const celebrations = {
  pickup:['아이템 획득','#ffe785',510],
  boost:['부스트!', '#63e9ff',510],
  hit:['충돌!', '#ff785e',380],
  finish:['결승!', '#ffdc81',680]
};

export function createPad(ctx) {
  const panel = document.createElement('section');
  panel.className = 'drive-controls pixel-ui';
  panel.style.setProperty('--player-color', ctx.player.color);
  panel.innerHTML = `<header class="drive-status pixel-panel"><strong class="drive-slot pixel-badge pixel-player"></strong>
    <span class="drive-position">출발을 기다려요</span><span class="drive-progress">
      <span class="drive-lap"></span><progress class="pixel-meter" max="1" value="0" aria-label="경주 진행률"></progress>
    </span><div class="drive-speed"><span><strong>0</strong> km/h</span>
      <meter min="0" max="169" value="0" aria-label="카트 속도"></meter></div></header>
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
      <p class="drive-hint"><span>⚡ 흔들기 ×2</span><span>⟲ 두 페달 꾹</span></p>
      <p class="drive-confirm" role="status" hidden></p>
    </div>
    <div class="drive-finish" hidden role="status"><span></span><strong></strong><small></small></div>
    <div class="drive-event" aria-hidden="true"><span></span></div>`;
  const $ = selector => panel.querySelector(selector);
  const status = $('.drive-position'), lap = $('.drive-lap'), itemButton = $('.drive-item'), touch = $('.drive-touch');
  const progress = $('.pixel-meter'), glyph = $('.drive-item b'), label = $('.drive-item span');
  const aim = $('.drive-aim'), hint = $('.drive-hint'), confirmation = $('.drive-confirm');
  const finish = $('.drive-finish');
  const eventLayer = $('.drive-event'), eventText = $('.drive-event span');
  const speed = $('.drive-speed strong'), speedMeter = $('.drive-speed meter');
  const buttons = Object.fromEntries([...panel.querySelectorAll('[data-control]')].map(button => [button.dataset.control,button]));
  const pedals = { gas: BUTTON.B, brake: BUTTON.A, drift: BUTTON.CENTER };
  const pointers = new Map(), keys = new Set();
  const abort = new AbortController();
  const events = { signal: abort.signal };
  const shake = { count:ctx.sensors.shakes, angle:null, at:-Infinity };
  let held = new Set(), rear = false, aimChosen = false, item = null, raceReady = false, fallback = false;
  let pendingUntil = 0, noteTimer, frame, previousRank = null, hintUntil = 0, podiumShown = false;
  let rankMark = '', rankUntil = 0;
  let buzzTimers = [], buzzPriority = 0, buzzUntil = 0;
  let eventAnimation, textAnimation;
  const slot = $('.drive-slot');
  slot.append(avatarIcon(ctx.player.avatar),document.createTextNode(`P${ctx.player.slot}`));
  slot.setAttribute('aria-label',ctx.player.name);

  function celebrate(action,item) {
    const cue = celebrations[action];
    if (!cue) return;
    const [caption,color,duration] = cue;
    const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
    eventLayer.style.setProperty('--drive-flash',ITEMS[item]?.color ?? color);
    eventLayer.dataset.event = action;
    eventText.textContent = caption;
    eventAnimation?.cancel();
    textAnimation?.cancel();
    eventAnimation = eventLayer.animate([
      { opacity:reduced ? .22 : .82 },{ opacity:.34,offset:.29 },{ opacity:0 }
    ],{ duration,easing:'ease-out' });
    textAnimation = eventText.animate([
      { transform:reduced ? 'none' : 'scale(.83)', opacity:.9 },
      { transform:'none', opacity:1,offset:.42 },{ opacity:0 }
    ],{ duration,easing:'ease-out' });
  }

  function pulse(list, priority = 1) {
    const now = performance.now();
    if (!list || ctx.paused || now < buzzUntil && priority < buzzPriority) return;
    buzzTimers.forEach(clearTimeout);
    buzzTimers = [];
    buzzPriority = priority;
    let delay = 0;
    for (const duration of list) {
      if (!delay) ctx.vibrate(duration);
      else buzzTimers.push(setTimeout(() => { if (!ctx.paused) ctx.vibrate(duration); },delay));
      delay += duration+35;
    }
    buzzUntil = now+delay;
  }

  function renderItem() {
    const metadata = ITEMS[item];
    itemButton.disabled = !metadata || !raceReady || ctx.paused || performance.now() < pendingUntil;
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
    if (ctx.paused) return;
    if (control === 'aim') {
      aimChosen = true;
      setAim(!rear);
      ctx.send({ type:'aim' });
      pulse([18]);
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
      if (down) pulse(control === 'gas' ? [9] : control === 'brake' ? [23] : [13,13],0);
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
    if (event.button !== 0 || ctx.paused) return;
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
    if (ctx.paused || !control || control === 'aim' || control === 'item' || !['Space','Enter'].includes(event.code)) return;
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
    if (ctx.paused && held.size) clearContacts();
    if (hintUntil && now > hintUntil) hint.hidden = true;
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
      armed:held.has('gas') && !itemButton.disabled && !ctx.paused })) activate('item');
    frame = requestAnimationFrame(sample);
  }

  const unsub = ctx.onMessage(message => {
    if (message?.type === 'kart-results') {
      mountRaceResults(message.summary,message.ownId);
      return;
    }
    if (message?.type === 'kart-feedback') {
      celebrate(message.action,message.item);
      pulse(patterns[message.action],['hit','boost','pickup'].includes(message.action) ? 2 : 1);
      return;
    }
    if (message?.type === 'kart-finished') {
      showFinish(message.place,message.time,message.record,message.lap,message.laps);
      return;
    }
    if (message?.type === 'kart-item-used') {
      item = null;
      pendingUntil = 0;
      renderItem();
      hint.hidden = true;
      confirmation.hidden = false;
      confirmation.textContent = `${ITEMS[message.item]?.name ?? '아이템'} · 사용했어요!`;
      pulse([48,17]);
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => { confirmation.hidden = true; hint.hidden = performance.now() >= hintUntil; },1250);
      return;
    }
    if (message?.type !== 'kart') return;
    if (item !== message.item) {
      item = message.item;
      pendingUntil = 0;
      if (!aimChosen) setAim(item === 'foam');
      if (item) itemButton.animate([
        { transform:'scale(.94)',filter:'brightness(1.85)' },
        { transform:'scale(1.035)',offset:.58 },
        { transform:'scale(1)' }
      ],{ duration:320 });
    }
    const now = performance.now();
    if (!hintUntil) hintUntil = now+5000;
    if (message.done) showFinish(message.rank,message.time);
    raceReady = (!message.phase || message.phase === 'go') && !message.done && !podiumShown;
    renderItem();
    const position = `${message.rank}위`;
    const rise = previousRank === null ? 0 : previousRank-message.rank;
    if (rise) {
      rankMark = rise > 0 ? ' ↑' : ' ↓';
      rankUntil = now+620;
    }
    if (!message.phase) previousRank = message.rank;
    status.textContent = message.phase === 'grid' ? (message.launch ? '지금 가속해요!' : `${message.number}초 뒤 출발해요`) :
      message.phase === 'go' ? '출발!' : message.done ? `${position}로 완주했어요` : position+(now < rankUntil ? rankMark : '');
    lap.textContent = `${message.lap} / ${message.laps} 바퀴`;
    progress.value = message.progress ?? 0;
    const kmh = Number.isFinite(message.speed) ? message.speed : 0;
    speed.textContent = kmh;
    speedMeter.value = kmh;
  });

  function showFinish(place,time,record,lap,laps) {
    if (podiumShown) return;
    podiumShown = true;
    clearContacts();
    finish.dataset.medal = place <= 3 ? String(place) : '';
    finish.children[0].textContent = ['🏆','🥈','🥉'][place-1] ?? '⚑';
    finish.children[1].textContent = `${place}위`;
    finish.children[2].textContent = time ? `${time}${record ? ' · 신기록!' : ''}` : `미완주 · ${lap}/${laps}바퀴`;
    finish.hidden = false;
    celebrate('finish');
    pulse(patterns[time ? ['win','silver','bronze'][place-1] ?? 'finish' : 'loss'],3);
  }

  ctx.root.append(panel);
  frame = requestAnimationFrame(sample);
  return {
    dispose() {
      cancelAnimationFrame(frame);
      clearTimeout(noteTimer);
      buzzTimers.forEach(clearTimeout);
      eventAnimation?.cancel();
      textAnimation?.cancel();
      clearContacts();
      ctx.setValues([]);
      unsub();
      abort.abort();
      panel.remove();
    }
  };
}
