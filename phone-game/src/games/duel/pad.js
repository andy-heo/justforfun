import { BUTTON } from '../../shared/protocol.js';
import { avatarIcon } from '../../platform/player-avatar.js';
import { glyphs, labels } from './motion.js';
import { haptics, stickers } from './feedback.js';
import { kits } from './match.js';
import '../../platform/pixel.css';
import './duel.css';

export function createPad(ctx) {
  const root = document.createElement('section');
  root.className = 'duel-pad pixel-ui';
  root.style.setProperty('--player-color', ctx.player.color);
  root.innerHTML = `
    <header><span class="pixel-badge pixel-player"></span><h1>물빛 아레나</h1></header>
    <section class="duel-pad-cal pixel-panel">
      <h2>컨트롤을 골라요</h2><p>폰을 꽉 잡고 한 번 가볍게 휘둘러요.</p>
      <button class="pixel-button" type="button" data-action="motion">센서로 하기</button>
      <button class="pixel-button" type="button" data-action="touch">버튼으로 하기</button>
      <div class="duel-kit" aria-label="로봇 유형">${kits.map((kit, i) =>
        `<button class="pixel-button" type="button" data-kit="${i}">${kit.name}<small>${kit.detail}</small></button>`).join('')}</div>
    </section>
    <section class="duel-pad-play" hidden>
      <div class="duel-pad-read"><span>상대 가드</span><strong></strong><small></small></div>
      <div class="duel-guard-lines" hidden aria-label="막는 각도">
        ${glyphs.map((glyph, i) => `<button class="pixel-button" type="button" data-line="${i}" aria-label="${labels[i]} 막기">${glyph}</button>`).join('')}
      </div>
      <div class="duel-hilt"><button class="pixel-button duel-guard" type="button" data-tone="primary">막기</button><span></span>
      <button class="pixel-button" type="button" data-action="dodge">피하기</button></div>
      <div class="duel-slashes" hidden>
        ${glyphs.map((glyph, i) => `<button class="pixel-button" type="button" data-slash="${i}"><b>${glyph}</b> ${labels[i]}</button>`).join('')}
      </div>
      <button class="pixel-button duel-taunt" type="button" data-sticker="1" aria-label="박수 보내기">👏</button>
    </section>
    <section class="duel-spectator pixel-panel" hidden>
      <h2>응원석</h2><p></p><div class="duel-live"></div>
      <div class="duel-cheer-picks">${stickers.map((emoji, i) => `<button class="pixel-button" type="button" data-sticker="${i}" aria-label="${['응원 불꽃','박수','놀람','물결'][i]}">${emoji}</button>`).join('')}</div>
      <p class="duel-weather"></p><ol class="duel-pad-table"></ol>
    </section>
    <div class="duel-pad-outcome" hidden><strong></strong><small></small></div>
    <p class="duel-pad-info" role="status"></p>
  `;
  ctx.root.append(root);
  const get = selector => root.querySelector(selector);
  get('header span').append(avatarIcon(ctx.player.avatar), document.createTextNode(ctx.player.name));
  const guard = get('.duel-guard');
  const touchLines = [...root.querySelectorAll('[data-line]')];
  let held = null;
  let lastPhase;
  let touchSerial;
  let latched = false;
  let touch = false;
  let favorite = 0;
  let live;
  let flashTimer;
  let pendingHaptics = [];

  function response(kind) {
    const pattern = haptics[kind];
    if (!pattern) return;
    pendingHaptics.forEach(clearTimeout);
    pendingHaptics = [];
    let elapsed = 0;
    for (const [i, duration] of (Array.isArray(pattern) ? pattern : [pattern]).entries()) {
      if (i % 2 === 0) {
        if (!elapsed) ctx.vibrate(duration);
        else pendingHaptics.push(setTimeout(() => ctx.vibrate(duration), elapsed));
      }
      elapsed += duration;
    }
    root.dataset.feedback = kind;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => delete root.dataset.feedback, 490);
  }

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

  get('[data-action=touch]').onclick = () => ctx.send({ type: 'touch' });
  get('[data-action=motion]').onclick = () => {
    get('.duel-pad-cal p').textContent = '주변을 확인하고 한 번 가볍게 휘둘러요.';
  };
  get('[data-action=dodge]').onclick = () => ctx.send({ type: 'dodge' });
  const kitButtons = [...root.querySelectorAll('[data-kit]')];
  kitButtons.forEach((button, index) => button.onclick = () => ctx.send({ type: 'kit', index }));
  for (const button of root.querySelectorAll('[data-sticker]')) {
    button.onclick = () => ctx.send({ type: 'cheer', index: Number(button.dataset.sticker), target: favorite });
  }
  const slashes = [...root.querySelectorAll('[data-slash]')];
  slashes.forEach(button => button.onclick = () => ctx.send({ type: 'slash', line: Number(button.dataset.slash) }));
  const read = get('.duel-pad-read');
  const outcome = get('.duel-pad-outcome');
  const off = ctx.onMessage(state => {
    if (state?.type === 'pulse') {
      response(state.kind);
      return;
    }
    if (state?.type !== 'state') return;
    if (lastPhase !== state.phase || touchSerial !== undefined && touchSerial !== state.touchSerial) release();
    touchSerial = state.touchSerial;
    lastPhase = state.phase;
    touch = state.touch;
    kitButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(index === state.kit)));
    const calibrating = state.phase === 'calibration';
    const active = state.phase === 'fight' && !ctx.paused;
    const replay = state.phase === 'replay' || state.phase === 'finale';
    get('.duel-pad-cal').hidden = !calibrating;
    get('.duel-pad-play').hidden = calibrating || !state.active || replay;
    get('.duel-spectator').hidden = calibrating || state.active;
    outcome.hidden = !replay || !state.active;
    if (replay && state.active) {
      outcome.toggleAttribute('data-win', state.winnerOwn);
      outcome.querySelector('strong').textContent = state.winnerOwn ? '승리!' : '패배';
      outcome.querySelector('small').textContent = `${state.winner} 승리`;
    }
    if (state.step) get('.duel-pad-cal p').textContent = touch ? '✓ 버튼 준비 완료' : '✓ 스윙 감지 · 준비 완료';
    get('[data-action=motion]').hidden = Boolean(state.step);
    get('[data-action=touch]').hidden = touch;
    const spectate = get('.duel-spectator p');
    spectate.textContent = state.next.length ? `다음 차례 · ${state.next.map(entry => entry.name).join(' → ')}` : '마지막 대결이에요';
    const matchup = state.live.map(item => item.name).join('/');
    const monitors = get('.duel-live');
    if (live !== matchup) {
      live = matchup;
      monitors.replaceChildren(...state.live.map((item, index) => {
        const side = document.createElement('button');
        side.type = 'button';
        side.className = 'pixel-button';
        side.style.setProperty('--team-color', item.color);
        side.append(document.createElement('b'), avatarIcon(item.avatar), document.createTextNode(item.name), document.createElement('small'));
        side.onclick = () => {
          favorite = index;
          ctx.send({ type: 'predict', target: item.id });
        };
        return side;
      }));
    }
    state.live.forEach((item, index) => {
      const side = monitors.children[index];
      side.querySelector('b').textContent = item.guard === null ? '○' : glyphs[item.guard];
      side.querySelector('small').textContent = state.prediction === item.id ? '예측 선택 ✓' : '예측 +1';
      side.setAttribute('aria-pressed', String(state.prediction === item.id));
    });
    const table = get('.duel-pad-table');
    const tableKey = (state.table ?? []).map(row => `${row.id}:${row.points}:${row.played}`).join('/');
    if (table.dataset.key !== tableKey) {
      table.dataset.key = tableKey;
      table.replaceChildren(...(state.table ?? []).map(row => {
        const item = document.createElement('li');
        const score = document.createElement('strong');
        score.textContent = `${row.points}점`;
        item.append(avatarIcon(row.avatar), document.createTextNode(` ${row.name} · ${row.played}경기`), score);
        return item;
      }));
    }
    get('.duel-weather').textContent = `다음 경기 파도 투표 · ${state.weatherVotes ?? 0}/3`;
    get('.duel-guard-lines').hidden = !touch;
    get('.duel-slashes').hidden = !touch;
    read.querySelector('strong').textContent = state.rivalGuard === null ? '○' : glyphs[state.rivalGuard];
    read.querySelector('small').textContent = state.rivalGuard === null ? '열려 있어요' : `${labels[state.rivalGuard]} · 나란히 휘둘러요`;
    slashes.forEach((button, index) => {
      button.toggleAttribute('data-open', state.rivalGuard !== null && state.openings.includes(index));
      button.toggleAttribute('data-best', index === state.rivalGuard);
      button.disabled = !active;
    });
    guard.disabled = !active;
    guard.textContent = state.charged ? '강타 준비!' : touch ? '막기 전환' : '꾹 눌러 막기';
    get('[data-action=dodge]').disabled = !active;
    const hilt = get('.duel-hilt');
    hilt.style.setProperty('--duel-energy', `${state.stamina}%`);
    hilt.toggleAttribute('data-charged', state.charged);
    hilt.querySelector('span').textContent = `${Math.round(state.stamina)}`;
    root.toggleAttribute('data-guarding', state.guard !== null);
    get('.duel-pad-info').textContent = calibrating ? '작은 스윙으로 시작해요' :
      state.fallback && state.phase === 'count' ? '스윙을 감지하지 못해 버튼으로 시작해요' :
      state.phase === 'count' && state.active ? `${state.current} · ${state.count}` :
      !state.active ? (replay ? `${state.winner} 승리!` : '') :
      state.info || (!replay ? '막기를 유지한 채 휘두르면 강타예요.' : '');
  });

  addEventListener('blur', release);
  ctx.send({ type: 'sync' });
  return {
    dispose() {
      off();
      pendingHaptics.forEach(clearTimeout);
      clearTimeout(flashTimer);
      release();
      removeEventListener('blur', release);
      root.remove();
    }
  };
}
