import { BUTTON } from '../../shared/protocol.js';
import { paintRevs, revBar } from './display.js';
import { clamp } from './physics.js';
import { lapText } from './race.js';
import { garageView, silhouette } from './garage.js';
import { MACHINES, machineFor, teamFor } from './tuning.js';
import '../../platform/pixel.css';
import './style.css';

const STATS = [
  ['최고 속도', ({ speed }) => speed * 3.6, 300],
  ['코너 접지', ({ grip, aero }) => grip + aero * 45 ** 2, 35],
  ['가속', ({ engine }) => engine, 27]
];

export function createPad(ctx) {
  const team = teamFor(ctx.player.role);
  const panel = document.createElement('div');
  panel.className = 'gp-phone pixel-ui';
  panel.style.setProperty('--slot', ctx.player.color);
  panel.style.setProperty('--team', team.color);
  panel.innerHTML = `
    <section class="gp-phone-garage" hidden>
      <header><h1>머신을 골라요</h1><div><b class="pixel-badge" data-ui="mode"></b><span class="pixel-badge pixel-player">P${ctx.player.slot} · ${team.name}</span></div></header>
      <div class="gp-machines"></div>
      <footer class="gp-garage-action">
        <div><p class="gp-duplicate pixel-toast" data-tone="warning" role="status" hidden></p><p class="gp-garage-pending pixel-toast" role="status" hidden></p></div>
        <button type="button" class="gp-confirm pixel-button" data-tone="primary">이 머신으로 달려요</button>
      </footer>
    </section>
    <section class="gp-wheel" hidden>
      <button type="button" class="gp-pedal brake pixel-button" data-tone="warning"><span>브레이크</span><small>왼손</small></button>
      <div class="gp-dash pixel-panel">
        <header class="pixel-player"><b>P${ctx.player.slot}</b> <span>${team.name}</span></header>
        <div class="gp-dash-rank"><strong data-ui="position">—</strong><small> / <span data-ui="total">—</span></small></div>
        <p class="gp-dash-lap">랩 <b data-ui="lap">1</b> / <span data-ui="laps">—</span></p>
        ${revBar}
        <div class="gp-dash-speed"><strong data-ui="speed">0</strong><small> km/h</small><b class="pixel-badge" data-ui="gear">1</b></div>
        <p class="gp-dash-best"><span data-ui="time-label">최고</span> <time data-ui="best">—</time></p>
        <p class="gp-dash-msg pixel-toast" data-ui="status" role="status"></p>
        <button type="button" class="gp-mode pixel-button" aria-pressed="false">터치 조향</button>
      </div>
      <button type="button" class="gp-pedal gas pixel-button" data-tone="primary"><span>가속</span><small>오른손</small></button>
    </section>
    <p class="gp-phone-wait pixel-toast" role="status">출전 정보를 불러와요…</p>
  `;
  ctx.root.append(panel);
  const garage = panel.querySelector('.gp-phone-garage');
  const wheel = panel.querySelector('.gp-wheel');
  const wait = panel.querySelector('.gp-phone-wait');
  const mode = wheel.querySelector('.gp-mode');
  const revs = wheel.querySelector('.gp-revs');
  const confirm = garage.querySelector('.gp-confirm');
  const cards = garage.querySelector('.gp-machines');
  const duplicate = garage.querySelector('.gp-duplicate');
  const waiting = garage.querySelector('.gp-garage-pending');
  const ui = Object.fromEntries([...panel.querySelectorAll('[data-ui]')].map((node) => [node.dataset.ui, node]));
  const events = new AbortController();
  const options = { signal: events.signal };
  let fallback = ctx.player.calibration.some(({ skipped }) => skipped);
  let selected = machineFor().id;
  let ready = false;
  let roster = [];
  let current;
  let lampCount = 0;
  let previousGo = false;
  let previousFinished = false;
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
    const stats = STATS.map(([label, value, ceiling]) =>
      `<span class="gp-stat"><span>${label}</span><progress class="pixel-meter" max="${ceiling}" value="${value(machine)}" aria-label="${label}"></progress></span>`).join('');
    button.innerHTML = `<span class="gp-machine-art">${silhouette(team)}</span><span class="gp-machine-copy">
      <strong>${machine.name}</strong><small>${machine.profile}</small>${stats}</span>
      <span class="gp-own-pick pixel-badge" hidden></span>`;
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
    for (const [i, card] of [...cards.children].entries()) {
      const [button, markers] = card.children;
      const own = button.dataset.machine === selected;
      const self = button.querySelector('.gp-own-pick');
      card.classList.toggle('own', own);
      button.setAttribute('aria-pressed', String(own));
      button.disabled = ready;
      self.hidden = !own;
      self.textContent = ready ? '확정' : '내 차';
      const drivers = view.groups[i].map((driver) => {
        const marker = document.createElement('li');
        marker.className = 'gp-driver';
        marker.style.setProperty('--player-color', driver.color);
        marker.innerHTML = '<b class="pixel-player"></b><strong></strong><span class="gp-driver-state"></span><span class="gp-driver-team"></span>';
        marker.children[0].textContent = `P${driver.slot}`;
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
    confirm.textContent = ready ? `${view.machineName} 확정` : `${view.machineName} 확정하기`;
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
      if (event.button !== 0 || [...pedals.values()].some((active) => active.bit === bit)) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      pedals.set(event.pointerId, { bit, value: 0, start: horizontal(event), button });
      button.classList.add('down');
      ctx.setButton(bit, true);
      ctx.vibrate(15);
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
    const { phase, go, finished, mode, position, remaining, qualTime } = current;
    const status = phase === 'qualifying' ? qualTime === null ? `퀄리파잉 · ${remaining}초 · 한 바퀴를 달려요` : '퀄리파잉 기록을 냈어요' :
      phase === 'formation' || phase === 'grid' ? `${mode} · ${mode === '동시 출발' ? '첫 줄' : `${position}번 그리드`}` :
      finished ? '완주했어요!' : phase === 'podium' ? '경기가 끝났어요' :
      go ? '출발해요!' : fallback ? '페달을 누른 채 좌우로 밀어요' : '두 페달을 1초 누르면 차를 바로 세워요';
    if (ui.status.textContent !== status) ui.status.textContent = status;
  }

  const unsubscribe = ctx.onMessage((message) => {
    if (message?.type === 'garage') {
      const own = message.roster.find(({ slot }) => slot === ctx.player.slot);
      if (!own) return;
      if (!roster.length || own.ready) selected = own.machine;
      roster = message.roster;
      ui.mode.textContent = message.mode;
      ready = own.ready;
      lastReply = performance.now();
      garage.hidden = false;
      wait.hidden = true;
      updateGarage();
      return;
    }
    if (message?.type !== 'race') return;
    current = message;
    lastReply = performance.now();
    const { phase, lamps, go, finished } = message;
    garage.hidden = true;
    wheel.hidden = false;
    wait.hidden = true;
    if (phase === 'podium') releaseAll();
    for (const field of ['position', 'total', 'lap', 'laps', 'speed', 'gear']) ui[field].textContent = message[field];
    ui['time-label'].textContent = phase === 'qualifying' ? '랩 타임' : '최고';
    ui.best.textContent = lapText(phase === 'qualifying' ? message.qualTime ?? message.time : message.best);
    if (phase === 'grid') paintRevs(revs, lamps);
    else paintRevs(revs, go ? 8 : message.revs);
    wheel.classList.toggle('gp-go', go);
    if (lamps > lampCount) ctx.vibrate(23);
    if (go && !previousGo || finished && !previousFinished) ctx.vibrate(74);
    lampCount = lamps;
    previousGo = go;
    previousFinished = finished;
    showStatus();
  });
  ctx.send({ type: 'hello' });
  const ping = setInterval(() => {
    if (performance.now() - lastReply > 900) ctx.send({ type: 'hello' });
  }, 800);

  return {
    dispose() {
      releaseAll();
      events.abort();
      unsubscribe();
      clearInterval(ping);
      panel.remove();
    }
  };
}
