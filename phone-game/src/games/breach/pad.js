import { MAGAZINE, RELOAD, REVIVE } from './rules.js';
import '../../platform/pixel.css';
import './pad.css';

const clamp = (value) => Math.max(-1, Math.min(1, value));

export function createPad(ctx) {
  const zero = ctx.player.calibration.find(({ kind }) => kind === 'aim-center')?.zero;
  let touch = !zero || ctx.player.calibration.some(({ skipped }) => skipped);
  let state = { mode: 'ready', ammo: MAGAZINE, hp: 0, maxHp: 0, progress: 0, score: 0 };
  let aim = [0, 0];
  let finger;
  let lastTap = -Infinity;
  let ready = false;
  const panel = document.createElement('section');
  panel.className = 'breach-controller pixel-ui';
  panel.style.setProperty('--player-color', ctx.player.color);
  panel.innerHTML = `
    <header class="bc-top pixel-panel">
      <span class="bc-slot pixel-badge pixel-player"></span>
      <div class="bc-name"><small>타워 브리치</small><strong></strong></div>
      <span class="bc-score pixel-badge">0 점</span>
    </header>
    <div class="bc-stats">
      <div class="pixel-panel">
        <span>체력 <b class="bc-hp"></b></span><progress class="bc-vitals pixel-meter" aria-label="체력"></progress>
      </div>
      <div class="pixel-panel">
        <span>탄창 <b class="bc-ammo"></b></span><progress class="bc-rounds pixel-meter" max="${MAGAZINE}" aria-label="남은 탄창"></progress>
      </div>
    </div>
    <div class="bc-range">
      <button type="button" class="bc-trigger pixel-button">
        <span class="bc-frame" aria-hidden="true"></span>
        <span class="bc-readout"><small></small><strong></strong><span></span></span>
      </button>
      <progress class="bc-recovery-meter pixel-meter" hidden></progress>
      <div class="bc-notice pixel-toast" role="status" hidden></div>
    </div>
    <footer class="bc-tools">
      <button type="button" class="bc-center pixel-button"><i aria-hidden="true"></i>가운데 맞춤</button>
      <button type="button" class="bc-reload pixel-button" data-tone="warning">재장전</button>
    </footer>
  `;
  const $ = (query) => panel.querySelector(query);
  const slot = `P${ctx.player.slot}`;
  $('.bc-slot').textContent = slot;
  $('.bc-name strong').textContent = ctx.player.name === slot ? '' : ctx.player.name;
  const area = $('.bc-trigger');
  const notice = $('.bc-notice');
  const recoveryMeter = $('.bc-recovery-meter');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let noticeTimer;
  const inputEvents = new AbortController();
  const listener = { signal: inputEvents.signal };
  ctx.root.append(panel);

  function aimAt(event) {
    const box = area.getBoundingClientRect();
    aim = [clamp(2 * (event.clientX - box.left) / box.width - 1), clamp(2 * (event.clientY - box.top) / box.height - 1)];
    ctx.setValues(aim);
  }

  function tap() {
    if (!ready) return;
    if (state.mode === 'ready') {
      const now = performance.now();
      if (now - lastTap < 137) return;
      if (ctx.send({ type: 'fire', aim, orientation: ctx.sensors.orientation })) {
        lastTap = now;
        ctx.vibrate(19);
        if (!reducedMotion.matches) area.animate([{ filter: 'brightness(1.32)' }, { filter: 'brightness(1)' }],
          { duration: 120, easing: 'steps(3, end)' });
      }
    } else if (touch) {
      ctx.send({ type: 'progress' });
    }
  }

  area.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || finger) return;
    if (!touch || state.mode !== 'ready') {
      tap();
      return;
    }
    area.setPointerCapture(event.pointerId);
    finger = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false };
    aimAt(event);
  }, listener);
  area.addEventListener('pointermove', (event) => {
    if (finger?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - finger.x, event.clientY - finger.y) > 8) finger.dragged = true;
    aimAt(event);
  }, listener);
  area.addEventListener('pointerup', (event) => {
    if (finger?.id !== event.pointerId) return;
    aimAt(event);
    if (!finger.dragged && state.mode === 'ready') tap();
    finger = null;
  }, listener);
  area.addEventListener('pointercancel', () => { finger = null; }, listener);
  area.addEventListener('lostpointercapture', () => { finger = null; }, listener);
  area.addEventListener('click', (event) => { if (event.detail === 0) tap(); }, listener);
  area.addEventListener('contextmenu', (event) => event.preventDefault(), listener);

  $('.bc-center').addEventListener('click', () => {
    aim = [0, 0];
    if (touch) ctx.setValues(aim);
    const button = $('.bc-center');
    if (ctx.send({ type: 'recenter', orientation: ctx.sensors.orientation })) {
      ctx.vibrate(12);
      if (!reducedMotion.matches) button.animate([{ opacity: .6 }, { opacity: 1 }],
        { duration: 240, easing: 'steps(3, end)' });
    }
  }, listener);
  $('.bc-reload').addEventListener('click', () => ctx.send({ type: 'reload' }), listener);

  function render() {
    const { mode, hp, maxHp, ammo, progress, score } = state;
    const recovering = mode !== 'ready';
    const goal = mode === 'down' ? REVIVE : RELOAD;
    panel.dataset.mode = mode;
    panel.toggleAttribute('data-touch', touch);
    $('.bc-score').textContent = `${score.toLocaleString('ko-KR')} 점`;
    $('.bc-hp').textContent = ready ? `${hp}/${maxHp}` : '—';
    $('.bc-ammo').textContent = ready ? `${ammo}/${MAGAZINE}` : '—';
    $('.bc-vitals').max = maxHp || 1;
    $('.bc-vitals').value = hp;
    $('.bc-rounds').value = ready ? ammo : 0;
    $('.bc-reload').disabled = !ready || mode !== 'ready' || ammo === MAGAZINE;
    const label = mode === 'down' ? '복귀' : '재장전';
    recoveryMeter.hidden = !recovering;
    recoveryMeter.max = goal;
    recoveryMeter.value = progress;
    recoveryMeter.setAttribute('aria-label', `${label} 진행률`);
    const readout = $('.bc-readout');
    readout.querySelector('small').textContent = recovering ? label : touch ? '터치 조준' : '조준 준비';
    readout.querySelector('strong').textContent = !ready ? '연결 중' : recovering ? `${progress}/${goal}` : touch ? '눌러요' : '발사';
    readout.querySelector(':scope > span').textContent = !ready ? '작전 상태를 불러와요.'
      : recovering ? (touch ? '빠르게 연속으로 눌러요.' : '폰을 앞뒤로 흔들어요.')
        : touch ? '끌어서 조준하고 톡 눌러 발사해요.' : '한 번 누를 때마다 한 발씩 나가요.';
    area.setAttribute('aria-label', readout.textContent.trim().replace(/\s+/g, ' '));
  }

  const unsubscribe = ctx.onMessage((message) => {
    if (message.type === 'status') {
      ready = true;
      touch = message.touch;
      state = message;
      render();
    } else if (message.type === 'haptic') {
      const { effect } = message;
      ctx.vibrate(effect === 'damage' ? 95 : effect === 'revive' ? 120 : 58);
      if (effect === 'damage') notice.dataset.tone = 'warning';
      else notice.removeAttribute('data-tone');
      notice.hidden = false;
      notice.textContent = effect === 'damage' ? '피격됐어요' : effect === 'revive' ? '다시 합류했어요' : '장전했어요';
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { notice.hidden = true; }, 920);
    }
  });
  render();
  ctx.send({ type: 'ready' });
  return {
    dispose() {
      inputEvents.abort();
      clearTimeout(noticeTimer);
      unsubscribe();
      ctx.setValues([]);
      panel.remove();
    }
  };
}
