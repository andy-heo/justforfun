import { avatarIcon } from '../../platform/player-avatar.js';
import { MAGAZINE, RELOAD, REVIVE, SHOT_INTERVAL } from './rules.js';
import { HAPTICS } from './sound.js';
import './pad.css';

const limit = (value) => Math.max(-1, Math.min(1, value));
const xy = (node, [x, y]) => {
  node.style.left = `${(x + 1) * 50}%`;
  node.style.top = `${(y + 1) * 50}%`;
};
const MESSAGES = {
  hit: '명중', weak: '약점 명중', miss: '빗나갔어요', kill: '로봇 정지', blocked: '렌즈를 노려요',
  civilian: '구조 대상을 피하세요', reload: '장전 완료', empty: '장전 중', damage: '피격', down: '지원이 필요해요',
  revive: '복귀 · 실드 가동', cover: '팀원이 엄호했어요', mode: '조준 모드 변경', recenter: '가운데 맞춤', help: '팀원 구조 완료',
  hold: '길게 눌러 연결해요', chamber: '탄창을 열었어요', link: '구조가 연결됐어요',
  'practice-timeout': '연습 시간이 끝나서 새 탄창을 받았어요.'
};

export function createPad(ctx) {
  const seat = ctx.player;
  const calibration = seat.calibration ?? [];
  const panel = document.createElement('section');
  panel.className = 'breach-controller';
  panel.style.setProperty('--slot', seat.color);
  panel.innerHTML = `
    <header class="bc-top">
      <span class="bc-slot"></span><div class="bc-name"><small>타워 브리치</small><strong></strong></div>
      <b class="bc-score">0점</b>
    </header>
    <div class="bc-stats">
      <div><span>체력 <b class="bc-hp">–</b></span><progress class="bc-hp-bar" aria-label="체력"></progress></div>
      <div><span>탄창 <b class="bc-ammo">–</b></span><div class="bc-pips" aria-hidden="true"></div></div>
    </div>
    <div class="bc-range">
      <div class="bc-warning" role="status" hidden>
        <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" pathLength="1"></circle></svg>
        <b>내가 조준당하고 있어요</b>
      </div>
      <button type="button" class="bc-trigger" aria-label="발사">
        <span class="bc-radar" aria-hidden="true">
          <svg class="bc-trail" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline /></svg>
          <i class="bc-dot"></i><span class="bc-targets"></span>
        </span>
        <span class="bc-readout"><span class="bc-charge-strip" aria-hidden="true"></span><strong></strong><span class="bc-hint"></span></span>
      </button>
      <progress class="bc-recovery-meter" hidden></progress>
      <div class="bc-notice" role="status" hidden></div>
    </div>
    <footer class="bc-tools">
      <button type="button" class="bc-mode"></button>
      <button type="button" class="bc-center">가운데 맞춤</button>
      <button type="button" class="bc-reload">재장전</button>
    </footer>`;
  const $ = (query) => panel.querySelector(query);
  const slot = `P${seat.slot}`;
  const name = seat.displayName || seat.name || slot;
  const marker = $('.bc-slot');
  marker.textContent = slot;
  if (seat.avatar) {
    marker.classList.add('bc-slot-chosen');
    marker.prepend(avatarIcon(seat.avatar));
  }
  $('.bc-name strong').textContent = name === slot ? '구조팀' : name;
  ctx.root.append(panel);
  const area = $('.bc-trigger');
  const range = $('.bc-range');
  const radar = $('.bc-radar');
  const dot = $('.bc-dot');
  const trail = $('.bc-trail polyline');
  const dots = $('.bc-targets');
  const count = $('.bc-recovery-meter');
  const notice = $('.bc-notice');
  const meters = $('.bc-pips');
  const warning = $('.bc-warning');
  const circle = warning.querySelector('circle');
  const strip = $('.bc-charge-strip');
  const reload = $('.bc-reload');
  const options = new AbortController();
  const listen = { signal: options.signal };
  const pulses = [];
  let toastTimer, flashTimer;
  let ready = false;
  const sim = new URLSearchParams(location.search).get('sim') === '1';
  let touch = sim || !calibration.some(({ kind, zero }) => kind === 'aim-center' && zero) || calibration.some(({ skipped }) => skipped);
  let aim = [0, 0];
  const trailPoints = [];
  let finger;
  let lastShot = -Infinity;
  let beat = 0;
  let state = { hp: 0, maxHp: 1, ammo: MAGAZINE, combo: 0, points: 0, mode: 'ready' };
  for (let i = 0; i < MAGAZINE; i++) meters.append(document.createElement('i'));
  for (let i = 0; i < RELOAD; i++) strip.append(document.createElement('i'));

  function haptic(effect) {
    const pattern = HAPTICS[effect];
    if (!pattern) return;
    pulses.splice(0).forEach(clearTimeout);
    let delay = 0;
    pattern.forEach((value, i) => {
      if (i % 2 === 0) {
        if (delay === 0) ctx.vibrate(value);
        else pulses.push(setTimeout(() => ctx.vibrate(value), delay));
      }
      delay += value;
    });
  }

  function toast(text) {
    if (!text) return;
    clearTimeout(toastTimer);
    notice.hidden = false;
    notice.textContent = text;
    toastTimer = setTimeout(() => { notice.hidden = true; }, 1180);
  }

  function flash(effect) {
    const cue = effect === 'hit' || effect === 'kill' || effect === 'weak' ? 'hit' : effect;
    range.dataset.cue = cue;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { range.removeAttribute('data-cue'); }, 240);
  }

  function aimAt(event) {
    const box = radar.getBoundingClientRect();
    aim = [limit(2 * (event.clientX - box.left) / box.width - 1), limit(2 * (event.clientY - box.top) / box.height - 1)];
    ctx.setValues(aim);
    xy(dot, aim);
    trailPoints.push(aim.map((value) => (value + 1) * 50).join(','));
    if (trailPoints.length > 8) trailPoints.shift();
    trail.setAttribute('points', trailPoints.join(' '));
  }

  function send(type, fields = {}) {
    return ctx.send({ type, aim: touch ? aim : undefined, orientation: ctx.sensors.orientation, ...fields });
  }

  function fire() {
    if (!ready || state.mode === 'down') return;
    if (performance.now() - lastShot < SHOT_INTERVAL * 1000 - 8) return;
    lastShot = performance.now();
    if (send('fire') && state.mode === 'ready' && (state.save === null || state.assisting)) {
      haptic('fire');
      flash('fire');
    }
  }

  function tapRecovery(intent) {
    if (!intent) return;
    if (!state.motion) send('recover-tap', { intent });
    else if (intent === 'reload') fire();
  }

  function release(event, canFire) {
    if (!finger || finger.id !== event.pointerId) return;
    if (canFire && !finger.drag && performance.now() - finger.at < 245) {
      if (finger.recovery) tapRecovery(finger.recovery);
      else if (touch && state.mode === 'ready') {
        aimAt(event);
        fire();
      }
    }
    finger = null;
    range.removeAttribute('data-pressed');
    send('trigger', { held: false });
  }

  area.addEventListener('pointerdown', (event) => {
    if (!ready || finger || event.button !== 0) return;
    area.setPointerCapture(event.pointerId);
    const recovery = state.mode === 'ready' ? null : state.mode;
    if (touch && !recovery) {
      trailPoints.length = 0;
      aimAt(event);
    }
    finger = { id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now(), drag: false, recovery };
    range.dataset.pressed = 'true';
    if (!recovery) {
      send('trigger', { held: true });
      if (!touch) fire();
    }
  }, listen);
  area.addEventListener('pointermove', (event) => {
    if (finger?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - finger.x, event.clientY - finger.y) > 8) finger.drag = true;
    if (touch && !finger.recovery && state.mode === 'ready') aimAt(event);
  }, listen);
  area.addEventListener('pointerup', (event) => release(event, true), listen);
  area.addEventListener('pointercancel', (event) => release(event, false), listen);
  area.addEventListener('lostpointercapture', (event) => release(event, false), listen);
  area.addEventListener('click', (event) => {
    if (event.detail !== 0) return;
    if (state.mode === 'ready') fire();
    else tapRecovery(state.mode);
  }, listen);
  area.addEventListener('contextmenu', (event) => event.preventDefault(), listen);

  $('.bc-mode').addEventListener('click', () => {
    if (touch && !ctx.sensors.orientation && !state.sensor) {
      toast('방향 센서가 없어요. 터치로 조준해요.');
      haptic('blocked');
      return;
    }
    aim = [0, 0];
    ctx.setValues([]);
    send('mode', { touch: !touch });
  }, listen);
  $('.bc-center').addEventListener('click', () => {
    aim = [0, 0];
    if (touch) ctx.setValues(aim);
    xy(dot, aim);
    send('recenter');
  }, listen);
  reload.addEventListener('click', () => {
    if (state.assisting && !state.motion) tapRecovery('assist');
    else if (state.mode === 'reload') tapRecovery('reload');
    else send('reload');
  }, listen);

  function renderTargets() {
    const marks = state.targets ?? [];
    while (dots.childElementCount < marks.length) dots.append(document.createElement('i'));
    for (let i = 0; i < dots.childElementCount; i++) {
      const node = dots.children[i];
      const item = marks[i];
      node.hidden = !item;
      if (!item) continue;
      xy(node, item);
      node.dataset.kind = item[2];
      node.dataset.active = item[3] === 2;
      node.textContent = item[2] === 'ally' ? 'P' + item[3] : '';
    }
  }

  function render() {
    const { hp, maxHp, ammo, points, mode, save, progress = 0, assisting, motion, practice } = state;
    panel.dataset.mode = mode;
    panel.toggleAttribute('data-touch', touch);
    $('.bc-hp').textContent = ready ? `${hp}/${maxHp}` : '–';
    $('.bc-ammo').textContent = ready ? `${mode === 'reload' ? progress : ammo}/${MAGAZINE}` : '–';
    $('.bc-hp-bar').max = maxHp;
    $('.bc-hp-bar').value = hp;
    $('.bc-score').textContent = `${(points ?? 0).toLocaleString('ko-KR')}점`;
    $('.bc-mode').textContent = touch ? '터치 조준' : '센서 조준';
    $('.bc-mode').title = touch ? '센서로 바꾸기' : '터치로 바꾸기';
    reload.disabled = !ready || mode === 'down' || (mode === 'reload' ? motion : ammo === MAGAZINE && !(assisting && !motion));
    reload.textContent = assisting && !motion ? `P${save} 돕기` : mode === 'reload' && !motion ? '탄약 넣기' : '재장전';
    reload.toggleAttribute('data-window', ready && state.resupply && mode === 'ready' && !assisting);
    [...meters.children].forEach((pip, index) => pip.toggleAttribute('data-live', ready && index < (mode === 'reload' ? progress : ammo)));
    const linking = save != null && !assisting;
    const down = mode === 'down';
    const recovering = down || mode === 'reload' || assisting;
    const goal = down || assisting ? REVIVE : RELOAD;
    const step = assisting ? state.aidCount : progress;
    panel.toggleAttribute('data-saving', linking || assisting);
    strip.hidden = !recovering;
    [...strip.children].forEach((pip, index) => pip.toggleAttribute('data-seated', recovering && step >= (index + 1) * goal / RELOAD));
    count.hidden = !recovering && !linking;
    count.max = linking ? 1 : goal;
    count.value = linking ? state.linkProgress : step;
    count.setAttribute('aria-label', mode === 'reload' ? '장전 진행' : '구조 진행');
    const verb = motion ? '짧게 흔들어요' : '빠르게 톡톡 눌러요';
    const headline = !ready ? '연결 중' : recovering ? `${step} / ${goal}` : linking ? `P${save} 구조`
      : practice === 'aim' ? '연습 발사' : practice === 'ready' ? '준비됐어요' : '발사';
    const hint = !ready ? '호스트 화면을 확인해 주세요.'
      : down ? `복귀 · ${verb}${state.wipe ? ` · ${state.wipeSeconds}초` : ''}`
        : mode === 'reload' ? `${practice ? '장전 연습' : '재장전'} · ${verb}`
          : assisting ? `P${save} 구조 · ${motion ? verb : '아래 돕기 버튼을 연타해요'}`
            : linking ? '길게 눌러 연결한 뒤 복귀를 도와요.'
              : practice === 'aim' ? (touch ? '빛나는 표적을 톡 눌러요.' : '빛나는 표적에 폰을 겨누고 눌러요.')
                : practice === 'ready' ? '곧 로비로 진입해요.' : touch ? '끌어서 조준 · 톡 눌러 발사' : '폰을 겨누고 눌러요';
    $('.bc-readout strong').textContent = headline;
    $('.bc-hint').textContent = hint;
    area.setAttribute('aria-label', headline + ' · ' + hint);
    warning.hidden = state.warning === null || state.warning === undefined || state.wipe || mode === 'down';
    if (!warning.hidden) circle.style.strokeDasharray = `${state.warning} 1`;
    panel.toggleAttribute('data-threat', !warning.hidden);
    xy(dot, aim);
    renderTargets();
  }

  const unsubscribe = ctx.onMessage((message) => {
    if (message.type === 'status') {
      if (!ready || !message.touch || message.touch !== touch) aim = message.aim ?? aim;
      ready = true;
      touch = message.touch;
      state = message;
      render();
    } else if (message.type === 'feedback') {
      haptic(message.weak ? 'weak' : message.effect);
      if (message.effect === 'round' || message.effect === 'charge') {
        range.dataset.beat = String(++beat % 2);
        return;
      }
      flash(message.effect);
      const text = message.unavailable ? '방향 센서를 사용할 수 없어요.'
        : message.zone ? (message.shieldRecharge ? '층 확보 · 실드 +2' : '구역 확보')
          : message.protectedSlot ? `P${message.protectedSlot} 엄호!`
            : message.combo >= 3 ? `콤보 ×${message.combo}` : message.weak ? '약점 명중!' : MESSAGES[message.effect];
      toast(text);
    } else if (message.type === 'outcome') {
      haptic(message.win ? 'clear' : 'fail');
      panel.dataset.outcome = message.win ? 'clear' : 'failed';
      toast(`${message.label} · 팀 ${message.points.toLocaleString('ko-KR')}점`);
      $('.bc-readout strong').textContent = message.label;
      $('.bc-hint').textContent = message.win ? `${message.grade} 등급` : '작전 보고를 확인해 주세요.';
      area.disabled = true;
    }
  });

  render();
  send('ready', { touch });
  return {
    dispose() {
      options.abort();
      unsubscribe();
      clearTimeout(toastTimer);
      clearTimeout(flashTimer);
      pulses.forEach(clearTimeout);
      ctx.setValues([]);
      panel.remove();
    }
  };
}
