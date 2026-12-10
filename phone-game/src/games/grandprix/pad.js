import { BUTTON } from '../../shared/protocol.js';
import { paintRevs, revBar } from './display.js';
import { clamp } from './physics.js';
import { lapText, trackLimitText } from './race.js';
import { garageView } from './garage.js';
import { HAPTICS } from './feedback.js';
import { avatarIcon } from '../../platform/player-avatar.js';
import { MACHINES, machineFor, teamFor } from './tuning.js';
import '../../platform/pixel.css';
import './style.css';

const STATS = [
  ['속도', '➤', ({ speed }) => Math.round((speed - 43) / 8)],
  ['접지', '◈', ({ grip, aero }) => Math.round((grip + aero * 45 ** 2 - 15) / 3.45)],
  ['가속', '↗', ({ engine }) => Math.round((engine - 12) / 3)]
];

export function createPad(ctx) {
  const team = teamFor(ctx.player.role);
  const panel = document.createElement('div');
  panel.className = 'gp-phone pixel-ui';
  panel.style.setProperty('--slot', ctx.player.color);
  panel.style.setProperty('--team', team.color);
  panel.innerHTML = `
    <section class="gp-phone-garage" hidden>
      <header><h1>머신을 골라요</h1><div><b class="pixel-badge" data-ui="mode"></b><span class="gp-timer" data-ui="timer"><time></time></span></div></header>
      <div class="gp-phone-showcase"><div class="gp-phone-model" aria-label="팀 머신의 회전 모습"></div><p data-ui="advice"></p></div>
      <div class="gp-machines"></div>
      <footer class="gp-garage-action">
        <div><p class="gp-duplicate pixel-toast" data-tone="warning" role="status" hidden></p><p class="gp-garage-pending pixel-toast" role="status" hidden></p></div>
        <button type="button" class="gp-confirm pixel-button" data-tone="primary">이 머신으로 달려요</button>
      </footer>
    </section>
    <section class="gp-wheel" hidden>
      <button type="button" class="gp-pedal brake pixel-button" data-tone="warning"><span>브레이크</span><small>왼손</small></button>
      <div class="gp-dash pixel-panel">
        <header class="pixel-player"><b>P${ctx.player.slot}</b> <span data-ui="name"></span></header>
        <div class="gp-dash-rank"><strong data-ui="position">—</strong><small> / <span data-ui="total">—</span></small></div>
        <p class="gp-dash-lap">랩 <b data-ui="lap">1</b> / <span data-ui="laps">—</span></p>
        ${revBar}
        <div class="gp-dash-speed"><strong data-ui="speed">0</strong><small> km/h</small><b class="pixel-badge" data-ui="gear">1</b></div>
        <p class="gp-dash-best"><span data-ui="time-label">최고</span> <time data-ui="best">—</time></p>
        <p class="gp-dash-msg pixel-toast" data-ui="status" role="status" hidden></p>
        <div class="gp-timer gp-reset-ring" data-ui="reset" hidden><span>↻</span></div>
        <button type="button" class="gp-mode pixel-button" aria-pressed="false">터치 조향</button>
      </div>
      <button type="button" class="gp-pedal gas pixel-button" data-tone="primary"><span>가속</span><small>오른손</small></button>
    </section>
    <section class="gp-phone-finish pixel-panel" aria-live="polite" hidden>
      <small data-ui="medal">체커기</small><strong data-ui="place"></strong>
      <p data-ui="finish-gap"></p><p data-ui="finish-time"></p><p class="gp-penalty" data-ui="penalty" hidden></p>
      <details data-ui="laps-recap" hidden><summary>랩 기록을 봐요</summary><ol></ol></details>
    </section>
    <p class="gp-phone-wait pixel-toast" role="status">출전 정보를 불러와요…</p>
  `;
  ctx.root.append(panel);
  const garage = panel.querySelector('.gp-phone-garage');
  const wheel = panel.querySelector('.gp-wheel');
  const finish = panel.querySelector('.gp-phone-finish');
  const wait = panel.querySelector('.gp-phone-wait');
  const mode = wheel.querySelector('.gp-mode');
  const revs = wheel.querySelector('.gp-revs');
  const confirm = garage.querySelector('.gp-confirm');
  const cards = garage.querySelector('.gp-machines');
  const duplicate = garage.querySelector('.gp-duplicate');
  const waiting = garage.querySelector('.gp-garage-pending');
  const ui = Object.fromEntries([...panel.querySelectorAll('[data-ui]')].map((node) => [node.dataset.ui, node]));
  ui.name.textContent = ctx.player.name;
  wheel.querySelector('header').insertBefore(avatarIcon(ctx.player.avatar), ui.name);
  const events = new AbortController();
  const options = { signal: events.signal };
  let fallback = ctx.player.calibration.some(({ skipped }) => skipped);
  let selected = machineFor().id;
  let ready = false;
  let roster = [];
  let recommended;
  let garageView3d;
  let loading = false;
  let disposed = false;
  const pulseTimers = new Set();
  let pulseUntil = 0;
  function pulse(cue) {
    const pattern = HAPTICS[cue];
    if (!pattern || ctx.paused) return;
    const now = performance.now();
    if (['shift','kerb','pass','throttle','brake'].includes(cue) && now < pulseUntil) return;
    for (const timer of pulseTimers) clearTimeout(timer);
    pulseTimers.clear();
    if (Number.isFinite(pattern)) { ctx.vibrate(pattern); return; }
    let delay = 0;
    pattern.forEach((duration, i) => {
      if (i === 0) ctx.vibrate(duration);
      else if (i % 2 === 0) {
        const timer = setTimeout(() => {
          pulseTimers.delete(timer);
          if (!disposed && !ctx.paused) ctx.vibrate(duration);
        }, delay);
        pulseTimers.add(timer);
      }
      delay += duration;
    });
    pulseUntil = now + delay;
  }
  function startShowcase() {
    if (loading) return;
    loading = true;
    import('./garage-view.js').then(({ createGarageView }) => {
      if (disposed || garage.hidden) return;
      garageView3d = createGarageView(garage.querySelector('.gp-phone-model'), team, ctx.player.slot, ctx.player.color);
      garageView3d?.set(team, ctx.player.slot, ctx.player.color, selected);
    }).catch(() => {});
  }
  let current;
  let lampCount = 0;
  let previousGo = false;
  let lastReply = 0;
  const pedals = new Map();
  for (const machine of MACHINES) {
    const card = document.createElement('article');
    card.className = 'gp-machine-card pixel-panel';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gp-machine pixel-button';
    button.dataset.machine = machine.id;
    button.title = machine.note;
    const stats = STATS.map(([label, icon, value]) =>
      `<span class="gp-stat-pips" aria-label="${label} 5점 중 ${value(machine)}점"><span aria-hidden="true">${icon}</span> ${label} <b>${'●'.repeat(value(machine))}<i>${'○'.repeat(5 - value(machine))}</i></b></span>`).join('');
    button.innerHTML = `<span class="gp-machine-copy">
      <strong>${machine.name}</strong><small>${machine.profile}</small><span class="gp-specs">${stats}</span></span>
      <span class="gp-recommend pixel-badge" hidden>추천</span><span class="gp-own-pick pixel-badge" hidden></span>`;
    const markers = document.createElement('ul');
    markers.className = 'gp-machine-drivers';
    markers.setAttribute('aria-label', `${machine.name}의 다른 드라이버`);
    markers.hidden = true;
    button.addEventListener('click', () => {
      if (selected === machine.id) return;
      if (ctx.send({ type: 'machine-preview', id: machine.id }) === false) {
        confirm.textContent = '연결되면 다시 눌러요';
        return;
      }
      selected = machine.id;
      updateGarage();
      ctx.vibrate(18);
    }, options);
    card.append(button, markers);
    cards.append(card);
  }

  function updateGarage() {
    const view = garageView(roster, ctx.player.slot, selected);
    garageView3d?.set(team, ctx.player.slot, ctx.player.color, selected);
    for (const [i, card] of [...cards.children].entries()) {
      const [button, markers] = card.children;
      const own = button.dataset.machine === selected;
      const self = button.querySelector('.gp-own-pick');
      card.classList.toggle('own', own);
      button.setAttribute('aria-pressed', String(own));
      button.disabled = ready;
      self.hidden = !own;
      button.querySelector('.gp-recommend').hidden = button.dataset.machine !== recommended?.id;
      self.textContent = ready ? '확정' : '내 차';
      const drivers = view.groups[i].map((driver) => {
        const marker = document.createElement('li');
        marker.className = 'gp-driver';
        marker.style.setProperty('--player-color', driver.color);
        marker.innerHTML = '<b class="pixel-player"></b><strong></strong><span class="gp-driver-state"></span><span class="gp-driver-team"></span>';
        marker.children[0].textContent = `P${driver.slot}`;
        marker.children[0].prepend(avatarIcon(driver.avatar));
        marker.children[1].textContent = driver.name === `P${driver.slot}` ? '드라이버' : driver.name;
        marker.children[2].textContent = driver.ready ? '✓ 확정' : driver.connected ? '고르는 중' : '연결 대기';
        marker.children[3].textContent = `${teamFor(driver.team).name}${driver.teammate ? ' · 팀원' : ''}`;
        return marker;
      });
      markers.replaceChildren(...drivers);
      markers.hidden = !drivers.length;
    }
    if (duplicate.textContent !== view.duplicate) duplicate.textContent = view.duplicate;
    duplicate.hidden = !view.duplicate;
    waiting.hidden = !ready || !view.waiting;
    waiting.textContent = view.waiting ? `${view.waiting} 님을 기다려요` : '';
    confirm.disabled = ready;
    confirm.textContent = ready ? `${view.machineName} 확정` : `바로 출전 · ${view.machineName}`;
  }
  confirm.addEventListener('click', () => {
    if (ctx.send({ type: 'machine', id: selected }) === false) {
      confirm.textContent = '연결되면 다시 눌러요';
      return;
    }
    ctx.vibrate(40);
  }, options);
  updateGarage();

  function steering(value) {
    ctx.setValues(fallback ? [value] : []);
  }

  function updateMode() {
    mode.setAttribute('aria-pressed', String(fallback));
    mode.textContent = fallback ? '터치 조향 중' : '터치 조향';
    mode.setAttribute('aria-label', fallback ? '기울기 조향으로 바꿔요' : '터치 조향으로 바꿔요');
    wheel.classList.toggle('touch-steer', fallback);
    steering(0);
  }
  mode.addEventListener('click', () => {
    fallback = !fallback;
    updateMode();
    showStatus();
  }, options);
  updateMode();

  function horizontal(event) {
    if (document.body.hasAttribute('data-sim') || !matchMedia('(orientation: portrait)').matches) return event.clientX;
    return document.body.dataset.hold === 'cw' ? -event.clientY : event.clientY;
  }

  function updateSteering() {
    if (!fallback) return;
    const active = [...pedals.values()];
    const axis = active.find(({ bit }) => bit === BUTTON.B) ?? active[0];
    steering(axis?.value ?? 0);
  }

  function addPedal(button, bit) {
    button.addEventListener('pointerdown', (event) => {
      if (ctx.paused || event.button !== 0 || [...pedals.values()].some((active) => active.bit === bit)) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      pedals.set(event.pointerId, { bit, value: 0, start: horizontal(event), button });
      button.classList.add('down');
      ctx.setButton(bit, true);
      pulse(bit === BUTTON.A ? 'brake' : 'throttle');
    }, options);
    button.addEventListener('pointermove', (event) => {
      const active = pedals.get(event.pointerId);
      if (!active || !fallback) return;
      active.value = clamp((horizontal(event) - active.start) / 54, -1, 1);
      updateSteering();
    }, options);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (event) => release(event.pointerId), options);
    }
    button.addEventListener('contextmenu', (event) => event.preventDefault(), options);
  }

  function release(id) {
    const active = pedals.get(id);
    if (!active) return;
    active.button.classList.remove('down');
    ctx.setButton(active.bit, false);
    pedals.delete(id);
    updateSteering();
  }
  const releaseAll = () => { for (const id of pedals.keys()) release(id); };
  addEventListener('blur', releaseAll, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); }, options);
  addPedal(wheel.querySelector('.brake'), BUTTON.A);
  addPedal(wheel.querySelector('.gas'), BUTTON.B);

  function showStatus() {
    if (!current) return;
    const { phase, go, finished, mode, position, remaining, qualTime, recovery, stuck, hold, close, penaltyNotice } = current;
    ui.reset.hidden = !hold;
    ui.reset.style.setProperty('--left', Math.min(1, hold ?? 0));
    const status = phase === 'qualifying' ? qualTime === null ? `퀄리파잉 · ${remaining}초 · 한 바퀴를 달려요` : '퀄리파잉 기록을 냈어요' :
      phase === 'formation' || phase === 'grid' ? `${mode} · ${mode === '동시 출발' ? '첫 줄' : `${position}번 그리드`}` :
      finished ? '완주했어요!' : phase === 'podium' ? '경기가 끝났어요' :
      go ? '출발해요!' : penaltyNotice ? trackLimitText(penaltyNotice) :
      recovery ? '코스로 돌아가요' : stuck ? '두 페달을 함께 누르면 차를 세워요' :
      close > 0 && close <= 20 ? `곧 결과를 보여줘요 · ${close}초` :
      fallback ? '페달을 누른 채 좌우로 밀어요' : '';
    if (ui.status.textContent !== status) ui.status.textContent = status;
    ui.status.hidden = !status;
  }

  const unsubscribe = ctx.onMessage((message) => {
    if (message?.type === 'garage') {
      const own = message.roster.find(({ slot }) => slot === ctx.player.slot);
      if (!own) return;
      if (!roster.length || own.ready) selected = own.machine;
      roster = message.roster;
      ui.mode.textContent = message.mode;
      recommended = message.recommended;
      ui.advice.textContent = recommended?.hint ?? '';
      ui.timer.style.setProperty('--left', message.remaining / message.limit);
      ui.timer.querySelector('time').textContent = message.remaining;
      ready = own.ready;
      lastReply = performance.now();
      garage.hidden = false;
      startShowcase();
      wait.hidden = true;
      updateGarage();
      return;
    }
    if (message?.type === 'feedback') { pulse(message.cue); return; }
    if (message?.type !== 'race') return;
    current = message;
    lastReply = performance.now();
    const { phase, lamps, go, finished } = message;
    garage.hidden = true;
    garageView3d?.dispose();
    garageView3d = null;
    const celebrating = finished || phase === 'podium' || phase === 'finish';
    wheel.hidden = celebrating;
    finish.hidden = !celebrating;
    wait.hidden = true;
    if (celebrating || ctx.paused) releaseAll();
    if (celebrating) {
      finish.dataset.winner = String(finished && message.rank === 1);
      ui.medal.textContent = finished ? message.rank <= 3 ? ['🥇','🥈','🥉'][message.rank - 1] + '  포디엄' : '🏁  완주' :
        '🏁  종료 시 순위';
      ui.place.textContent = `${message.rank}위`;
      ui['finish-gap'].textContent = finished ? message.gap > 0 ? `${lapText(message.finishTime)} · 선두와 +${message.gap.toFixed(2)}초` :
        `우승 · ${lapText(message.finishTime)}` : message.total + '대 중 ' + message.rank + '위 · ' + message.progress;
      ui['finish-time'].textContent = message.best === null ? '' : `최고 랩 ${lapText(message.best)}`;
      ui.penalty.hidden = !message.penalty;
      ui.penalty.textContent = message.penalty ? trackLimitText(message.penalty) : '';
      const splits = message.raceLaps ?? [];
      const recap = ui['laps-recap'];
      recap.hidden = splits.length === 0;
      if (!recap.hidden && recap.dataset.count !== String(splits.length)) {
        recap.dataset.count = splits.length;
        recap.querySelector('ol').replaceChildren(...splits.map((seconds, i) => {
          const row = document.createElement('li');
          row.textContent = `${i + 1}랩 · ${lapText(seconds)}`;
          return row;
        }));
      }
    }
    for (const field of ['position', 'total', 'lap', 'laps', 'speed', 'gear']) ui[field].textContent = message[field];
    ui['time-label'].textContent = phase === 'qualifying' ? '랩 타임' : '최고';
    ui.best.textContent = lapText(phase === 'qualifying' ? message.qualTime ?? message.time : message.best);
    if (phase === 'grid') paintRevs(revs, lamps);
    else paintRevs(revs, go ? 8 : message.revs);
    wheel.classList.toggle('gp-go', go);
    if (lamps > lampCount) ctx.vibrate(23);
    if (go && !previousGo) pulse('go');
    lampCount = lamps;
    previousGo = go;
    showStatus();
  });
  ctx.send({ type: 'hello' });
  const ping = setInterval(() => {
    if (performance.now() - lastReply > 900) ctx.send({ type: 'hello' });
  }, 800);

  return {
    dispose() {
      disposed = true;
      for (const timer of pulseTimers) clearTimeout(timer);
      garageView3d?.dispose();
      releaseAll();
      events.abort();
      unsubscribe();
      clearInterval(ping);
      panel.remove();
    }
  };
}
