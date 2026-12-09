import { BUTTON } from '../../shared/protocol.js';
import { glyphs, labels } from './motion.js';
import '../../platform/pixel.css';
import './duel.css';

const instructions = [
  '폰을 꽉 잡고 옆으로 세워요', '가볍게 가로로 휘둘러요', '가볍게 세로로 휘둘러요',
  '아래 버튼을 눌러요', '다른 친구를 기다려요'
];

export function createPad(ctx) {
  const root = document.createElement('section');
  root.className = 'duel-pad pixel-ui';
  root.style.setProperty('--player-color', ctx.player.color);
  root.innerHTML = `
    <header><span class="pixel-badge pixel-player"></span><h1>물빛 아레나</h1></header>
    <section class="duel-pad-cal pixel-panel">
      <div class="duel-trainer"><i></i><b>↔</b></div>
      <h2>폰을 꽉 잡아요</h2><p></p>
      <progress class="pixel-meter" max="1" aria-label="자세 맞추기"></progress>
      <button class="pixel-button" data-action="tap">준비됐어요</button>
      <button class="pixel-button" data-action="touch">터치로 할래요</button>
    </section>
    <section class="duel-pad-play" hidden>
      <div class="duel-pad-read pixel-panel"><span></span><strong></strong><small></small></div>
      <progress class="pixel-meter" max="100" aria-label="기운"></progress>
      <div class="duel-guard-lines" hidden aria-label="막는 각도">
        ${glyphs.map((glyph, i) => `<button class="pixel-button" data-line="${i}" aria-label="${labels[i]} 막기">${glyph}</button>`).join('')}
      </div>
      <button class="pixel-button duel-guard" data-tone="primary">꾹 눌러 막아요</button>
      <div class="duel-slashes" hidden>
        ${glyphs.map((glyph, i) => `<button class="pixel-button" data-tone="warning" data-slash="${i}">${glyph} ${labels[i]}</button>`).join('')}
      </div>
    </section>
    <section class="duel-spectator pixel-panel" hidden><h2>응원해요</h2><p></p><button class="pixel-button" data-action="cheer" data-tone="primary">응원 보내기</button></section>
    <p class="duel-pad-info" role="status"></p>
  `;
  ctx.root.append(root);
  const get = selector => root.querySelector(selector);
  get('header span').textContent = ctx.player.name;
  const guard = get('.duel-guard');
  const touchLines = [...root.querySelectorAll('[data-line]')];
  let held = null;
  let lastPhase;
  let touchSerial;
  let latched = false;
  let touch = false;

  function setGuard(value) {
    guard.setAttribute('aria-pressed', String(value));
    ctx.setButton(BUTTON.A, value);
  }

  function release() {
    held = null;
    latched = false;
    setGuard(false);
  }

  touchLines.forEach(button => button.onclick = () => {
    ctx.setValues([Number(button.dataset.line)]);
    touchLines.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  });
  touchLines[0].setAttribute('aria-pressed', 'true');
  ctx.setValues([0]);

  guard.onpointerdown = event => {
    event.preventDefault();
    if (touch && latched) { release(); return; }
    held = event.pointerId;
    guard.setPointerCapture(event.pointerId);
    setGuard(true);
  };
  guard.onpointerup = event => {
    if (event.pointerId !== held) return;
    held = null;
    if (touch) latched = true;
    else release();
  };
  guard.onpointercancel = release;
  guard.onlostpointercapture = () => { if (held !== null) release(); };
  guard.onkeydown = event => {
    if (event.code !== 'Space' && event.code !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) setGuard(true);
  };
  guard.onkeyup = event => {
    if (event.code !== 'Space' && event.code !== 'Enter') return;
    if (touch) latched = true;
    else release();
  };

  for (const button of root.querySelectorAll('[data-action]')) {
    button.onclick = () => ctx.send({ type: button.dataset.action });
  }
  for (const button of root.querySelectorAll('[data-slash]')) {
    button.onclick = () => {
      ctx.send({ type: 'slash', line: Number(button.dataset.slash) });
    };
  }
  const off = ctx.onMessage(state => {
    if (state?.type !== 'state') return;
    if (lastPhase !== state.phase) release();
    if (touchSerial !== undefined && touchSerial !== state.touchSerial) release();
    touchSerial = state.touchSerial;
    lastPhase = state.phase;
    touch = state.touch;
    const calibrating = state.phase === 'calibration';
    get('.duel-pad-cal').hidden = !calibrating;
    get('.duel-pad-play').hidden = calibrating || !state.active;
    get('.duel-spectator').hidden = calibrating || state.active;
    get('.duel-pad-cal p').textContent = instructions[state.step];
    get('.duel-pad-cal progress').value = (state.step + state.progress) / 4;
    get('.duel-trainer').dataset.step = state.step;
    get('.duel-trainer').style.setProperty('--duel-progress', `${(state.step + state.progress) * 25}%`);
    get('.duel-trainer b').textContent = ['↔', '↔', '↕', '↓', '✓'][state.step];
    get('[data-action=tap]').hidden = state.step !== 3;
    get('[data-action=touch]').hidden = !state.skip || state.step === 4;
    get('.duel-spectator p').textContent = state.names.join(' · ');
    get('.duel-guard-lines').hidden = !touch;
    get('.duel-slashes').hidden = !touch;
    get('.duel-pad-play progress').value = state.stamina;
    get('.duel-pad-read span').textContent = state.rivalGuard === null ? '상대 가드 · 열려 있어요' : `상대 가드 · ${glyphs[state.rivalGuard]} ${labels[state.rivalGuard]}`;
    get('.duel-pad-read strong').textContent = state.line === null ? '칼을 들어요' : `${glyphs[state.line]} ${labels[state.line]}`;
    get('.duel-pad-read small').textContent = state.charged ? '강타 준비됐어요!' : state.guard !== null ? `막기 · ${glyphs[state.guard]} ${labels[state.guard]}` : state.ready ? '휘두를 수 있어요' : '다음 동작을 준비해요';
    const active = state.phase === 'fight';
    guard.disabled = !active;
    guard.textContent = touch ? '눌러서 막기 · 한 번 더 누르면 풀려요' : '꾹 눌러 막아요';
    get('.duel-pad-info').textContent = calibrating ? (state.line === null ? '주변을 살피고 작게 휘둘러요.' : `감지한 방향 · ${labels[state.line]}`) :
      state.phase === 'count' ? `폰을 꽉 잡아요 · ${state.count}` :
      state.phase === 'replay' ? `${state.winner} 승리!` :
      state.info || (state.active ? '막기를 유지한 채 휘두르면 강타예요.' : '');
  });

  addEventListener('blur', release);
  ctx.send({ type: 'sync' });
  return {
    dispose() {
      off();
      release();
      removeEventListener('blur', release);
      root.remove();
    }
  };
}
