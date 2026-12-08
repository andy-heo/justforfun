import { BUTTON } from '../../shared/protocol.js';
import { paintRevs, revBar } from './display.js';
import { clamp } from './physics.js';
import { lapText } from './race.js';
import { MACHINES, machineFor, teamFor } from './tuning.js';
import './style.css';

const STATS = [
  ['최고 속도', ({ speed }) => speed * 3.6, 300],
  ['코너 접지', ({ grip, aero }) => grip + aero * 45 ** 2, 35],
  ['가속', ({ engine }) => engine, 27]
];

function silhouette(team) {
  return `<svg viewBox="0 0 90 128" aria-hidden="true">
    <path fill="#111723" d="M7 19h19v24H7zm57 0h19v24H64zM5 88h22v29H5zm58 0h22v29H63z"/>
    <path fill="#344355" d="M21 29h48v5H21zm-1 16 22-12 28 12v3L42 38 20 48zm3 51h44v8H23z"/>
    <path fill="${team.color}" stroke="${team.accent}" stroke-width="1.5" d="M42 9h6l7 34 12 14v24l-9 10-6 25H38l-6-25-9-10V57l12-14zM8 9l37 4 37-4v9l-37 2-37-2zm13 104h48v8H21z"/>
    <path fill="${team.accent}" d="M43 14h4v29h-4zm-15 45 9-8v25l-9 4zm25-8 9 8v21l-9-4z"/>
    <path fill="#151e2a" stroke="${team.accent}" stroke-width="2" d="M45 46c10 0 10 11 8 20l-2 12H39l-2-12c-2-9-2-20 8-20z"/>
    <circle cx="45" cy="65" r="5" fill="${team.accent}"/>
  </svg>`;
}

export function createPad(ctx) {
  const team = teamFor(ctx.player.role);
  const panel = document.createElement('div');
  panel.className = 'gp-phone';
  panel.style.setProperty('--slot', ctx.player.color);
  panel.style.setProperty('--team', team.color);
  panel.innerHTML = `
    <section class="gp-phone-garage" hidden>
      <header><span>P${ctx.player.slot} · ${team.name}</span><h1>머신을 골라요</h1></header>
      <div class="gp-machines"></div>
      <button type="button" class="gp-confirm">이 머신으로 달려요</button>
    </section>
    <section class="gp-wheel" hidden>
      <button type="button" class="gp-pedal brake"><span>브레이크</span><small>왼손</small></button>
      <div class="gp-dash">
        <header><b>P${ctx.player.slot}</b> <span>${team.name}</span></header>
        <div class="gp-dash-rank"><strong data-ui="position">—</strong><small> / <span data-ui="total">—</span></small></div>
        <p class="gp-dash-lap">랩 <b data-ui="lap">1</b> / <span data-ui="laps">—</span></p>
        ${revBar}
        <div class="gp-dash-speed"><strong data-ui="speed">0</strong><small> km/h</small><b data-ui="gear">1</b></div>
        <p class="gp-dash-best">최고 <time data-ui="best">—</time></p>
        <p class="gp-dash-msg" data-ui="status" role="status"></p>
        <button type="button" class="gp-mode" aria-pressed="false">터치 조향</button>
      </div>
      <button type="button" class="gp-pedal gas"><span>가속</span><small>오른손</small></button>
    </section>
    <p class="gp-phone-wait">출전 정보를 불러와요…</p>
  `;
  ctx.root.append(panel);
  const garage = panel.querySelector('.gp-phone-garage');
  const wheel = panel.querySelector('.gp-wheel');
  const wait = panel.querySelector('.gp-phone-wait');
  const mode = wheel.querySelector('.gp-mode');
  const revs = wheel.querySelector('.gp-revs');
  const confirm = garage.querySelector('.gp-confirm');
  const cards = garage.querySelector('.gp-machines');
  const ui = Object.fromEntries([...panel.querySelectorAll('[data-ui]')].map((node) => [node.dataset.ui, node]));
  const events = new AbortController();
  const options = { signal: events.signal };
  let fallback = ctx.player.calibration.some(({ skipped }) => skipped);
  let selected = machineFor().id;
  let ready = false;
  let current;
  let lampCount = 0;
  let previousGo = false;
  let previousFinished = false;
  let lastReply = 0;
  const pedals = new Map();
  for (const machine of MACHINES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gp-machine';
    button.dataset.machine = machine.id;
    const stats = STATS.map(([label, value, ceiling]) =>
      `<span class="gp-stat"><span>${label}</span><meter min="0" max="${ceiling}" value="${value(machine)}">${Math.round(value(machine))}</meter></span>`).join('');
    button.innerHTML = `<span class="gp-machine-art">${silhouette(team)}</span><span class="gp-machine-copy">
      <small>${machine.profile}</small><strong>${machine.name}</strong><span>${machine.note}</span>${stats}</span>`;
    button.addEventListener('click', () => {
      selected = machine.id;
      updateGarage();
      ctx.vibrate(18);
    }, options);
    cards.append(button);
  }

  function updateGarage() {
    for (const card of cards.children) {
      card.setAttribute('aria-pressed', String(card.dataset.machine === selected));
      card.disabled = ready;
    }
    confirm.disabled = ready;
    confirm.textContent = ready ? '다른 드라이버를 기다려요' : '이 머신으로 달려요';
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
    const { phase, go, finished } = current;
    const status = finished ? '완주했어요!' : phase === 'podium' ? '경기가 끝났어요' : phase === 'grid' ? '출발을 기다려요' :
      go ? '출발해요!' : fallback ? '페달을 누른 채 좌우로 밀어요' : '두 페달을 1초 누르면 차를 바로 세워요';
    if (ui.status.textContent !== status) ui.status.textContent = status;
  }

  const unsubscribe = ctx.onMessage((message) => {
    if (message?.type !== 'race') return;
    current = message;
    lastReply = performance.now();
    const { phase, machine, lamps, go, finished } = message;
    garage.hidden = phase !== 'garage';
    wheel.hidden = phase === 'garage';
    wait.hidden = true;
    if (phase === 'garage') {
      ready = message.ready;
      if (ready) selected = machine;
      updateGarage();
      return;
    }
    if (phase === 'podium') releaseAll();
    for (const field of ['position', 'total', 'lap', 'laps', 'speed', 'gear']) ui[field].textContent = message[field];
    ui.best.textContent = lapText(message.best);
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
