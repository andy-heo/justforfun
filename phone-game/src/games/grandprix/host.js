import { PerspectiveCamera } from 'three';
import { BUTTON } from '../../shared/protocol.js';
import { angle, carGrade, clamp, createCar, hitCar, hitWall, stepCar, surface, wheelProfile, wheelSteering } from './physics.js';
import { aiControls, aiCount, classifyFinishers, gridModeFor, gridPosition, lapCount, lapProgressText, lapText, qualifyingOrder, raceComplete, raceOrder, raceResults, speedPlan, startingOrder, startingPosition, timingGap, trackLimitText } from './race.js';
import { createTrack, LapTimer } from './track.js';
import { circuitFor, machineFor, MACHINES, teamFor, TEAMS, TUNE } from './tuning.js';
import { createMinimap, paintRevs, revBar, telemetry } from './display.js';
import { createWorld } from './world.js';
import { createCarMaterials, createCarModel } from './model.js';
import { createSky } from './materials.js';
import { createRaceRenderer } from './render.js';
import { createTrackEffects } from './effects.js';
import { createSound } from './sound.js';
import { garageRoster, recommendation, updateMachineChoice } from './garage.js';
import { chargeTrackLimit, drafting, impactFlash, keepCameraInside, raceRadio, recover, secondsLeft, speedCamera } from './feedback.js';
import { driverLabels, finishBoard, podiumView, standing } from './broadcast.js';
import { createGarageView } from './garage-view.js';
import { avatarIcon } from '../../platform/player-avatar.js';
import '../../platform/pixel.css';
import './style.css';

const idle = { steer: 0, gas: 0, brake: 0 };
const AI_NAMES = ['누리', '여울', '마루', '단비', '은결', '산들', '하람', '가람', '하늬', '미리', '다솜'];

export function createGame(ctx) {
  const hero = ctx.presentation === 'hero';
  const clean = Boolean(ctx.presentation);
  const circuit = circuitFor(hero ? 'glassline' : ctx.options.track);
  const mode = gridModeFor(ctx.options.start);
  const recommended = recommendation(circuit.kind);
  const laps = lapCount(ctx.options.laps);
  const track = createTrack(circuit.points);
  const qualifyLimit = Math.ceil(track.length / 32 + 16);
  const drawMap = createMinimap(track);
  const world = createWorld(track, circuit, mode.id, ctx.players.length);
  const root = document.createElement('div');
  root.className = 'gp-host pixel-ui';
  const graphics = createRaceRenderer(ctx.players.length, world.sun);
  const { renderer } = graphics;
  const sky = createSky(renderer, circuit, world.scene);
  const finish = createCarMaterials();
  const effects = createTrackEffects(world.scene, track);
  renderer.domElement.setAttribute('aria-label', '포뮬러 그랑프리 주행 화면');
  const overlay = document.createElement('div');
  overlay.className = 'gp-views';
  const modal = document.createElement('div');
  modal.className = 'gp-overlay';
  modal.hidden = clean;
  root.append(renderer.domElement, overlay, modal);
  ctx.stage.append(root);
  overlay.hidden = clean || !ctx.demo;
  const sound = createSound(ctx.demo ? null : ctx.audio, circuit);
  const broadcast = new PerspectiveCamera(49, 1, .16, 1150);
  const contactNormal = { x: 0, z: 0 };
  let finishView;
  let flag;
  let wasPaused = false;
  let width = 0, height = 0;
  const resize = () => {
    width = root.clientWidth;
    height = root.clientHeight;
    graphics.resize(width, height);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(root);
  resize();

  let phase = ctx.demo ? 'grid' : 'garage';
  let phaseTime = ctx.demo ? 2.4 : 0;
  let raceTime = 0;
  let firstFinish = null;
  let countdownLamps = 0;
  let ending = false;
  let lastUpdate = -1;
  let clock = 0;
  const entries = [];
  const humans = ctx.players.map((player, i) => enter(player, i));
  const bots = aiCount(ctx.demo ? 'full' : ctx.options.grid, humans.length);
  for (let i = 0; i < bots; i++) enter(null, humans.length + i);
  let orderForLabels = entries;
  if (hero) {
    place(humans[0], Math.round(track.size * .097), .9);
    for (let i = 1; i < entries.length; i++) {
      const index = Math.round(track.size * .097) + (i % 2 ? 4 : -3) * Math.ceil(i / 2);
      place(entries[i], index, i % 2 ? -3.8 : 3.7);
    }
  }

  function enter(player, grid) {
    const team = teamFor(player?.role ?? TEAMS[(grid * 5 + 2) % TEAMS.length].id);
    const machine = player ? machineFor() : MACHINES[(grid * 2 + 1) % MACHINES.length];
    const { index, lateral } = gridPosition(track, grid);
    const car = createCar(track, index, lateral);
    const look = createCarModel(team, player?.slot ?? grid + 10, finish, player?.color, machine.id);
    world.scene.add(look.model);
    const entry = {
      player, grid, team, machine, car, look, index, progress: index, lateral, gridLateral: lateral,
      name: player?.name ?? AI_NAMES[grid - ctx.players.length], controls: { ...idle },
      timer: new LapTimer(track.size, index), qualTime: null, finishPlace: null, finishedAt: null, ready: false, scorable: !!player,
      raceLaps: [], cooldowns: {}, radio: {}, wake: 0,
      lastInput: 0, both: 0, surface: 'road', nextBuzz: 0, view: car.heading,
      pace: .86 + (grid % 5) * .023, line: ((grid % 5) - 2) * .73
    };
    entries.push(entry);
    return entry;
  }

  const columns = humans.length === 2 ? 2 : humans.length === 4 ? 2 : 1;
  const rows = humans.length === 3 ? 2 : Math.ceil(humans.length / columns);
  for (const [i, entry] of humans.entries()) {
    const wide = humans.length === 3 && i === 0;
    const columnsHere = humans.length === 3 && i > 0 ? 2 : columns;
    const x = ((humans.length === 3 ? Math.max(0, i - 1) : i) % columnsHere) / columnsHere;
    const y = (humans.length === 3 ? Number(!wide) : Math.floor(i / columns)) / rows;
    const w = 1 / columnsHere;
    const h = 1 / rows;
    entry.box = { x, y, w, h };
    entry.camera = new PerspectiveCamera(60, 1, .16, 1150);
    entry.profile = wheelProfile(entry.player.calibration);
    const hud = document.createElement('section');
    hud.className = 'gp-hud';
    if (w < 1 && x === 0) hud.classList.add('gp-hud-left');
    hud.style.cssText = `--slot:${entry.player.color};left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
    hud.innerHTML = `
      <div class="gp-live-timing pixel-panel"><div class="gp-ident"><b class="pixel-badge pixel-player" data-ui="slot"></b><strong data-ui="name"></strong><span data-ui="team"></span></div>
      <div class="gp-timing">
        <div class="gp-position"><strong data-ui="position"></strong><small> / ${entries.length}</small></div>
        <div class="gp-lap">랩 <strong data-ui="lap"></strong><small data-ui="laps"> / ${laps}</small></div>
        <dl><dt>현재</dt><dd data-ui="time">—</dd><dt>최고</dt><dd data-ui="best">—</dd></dl>
      </div>
      <div class="gp-gaps"><span data-ui="ahead"></span><span data-ui="behind"></span></div></div>
      <div class="gp-course pixel-panel"><span>${circuit.name}</span><canvas width="144" height="98" aria-label="서킷 지도"></canvas></div>
      <div class="gp-speed pixel-panel">${revBar}<div><strong data-ui="speed">0</strong><small> km/h</small><b class="pixel-badge" data-ui="gear">1</b></div><label class="gp-draft" data-ui="draft"><span>슬립스트림</span><meter min="0" max="1" value="0"></meter></label></div>
      <div class="gp-notice pixel-toast" role="status" data-ui="notice" hidden></div>
      <section class="gp-qual-status pixel-panel" data-ui="qual" hidden><strong></strong><small></small></section>
      <div class="gp-radio pixel-toast" data-ui="delta" hidden><small>팀 무전</small><strong></strong><span></span></div>
      <div class="gp-fast-flash" data-ui="fastFlash" aria-hidden="true"></div>
      <div class="gp-impact-flash" data-ui="impactFlash" aria-hidden="true"></div>
      <progress class="gp-hold" data-ui="hold" max="1" value="0" aria-label="차를 세우는 중이에요" hidden></progress>
      <div class="gp-motion" aria-hidden="true"></div>
    `;
    entry.ui = Object.fromEntries([...hud.querySelectorAll('[data-ui]')].map((node) => [node.dataset.ui, node]));
    entry.ui.name.textContent = entry.player.name;
    entry.ui.slot.textContent = `P${entry.player.slot}`;
    if (!ctx.demo) hud.querySelector('.gp-ident').insertBefore(avatarIcon(entry.player.avatar), entry.ui.name);
    entry.ui.name.hidden = entry.player.name === entry.ui.slot.textContent;
    entry.ui.team.textContent = entry.team.name;
    entry.minimap = hud.querySelector('canvas');
    entry.revBar = hud.querySelector('.gp-revs');
    entry.motion = hud.querySelector('.gp-motion');
    entry.labels = clean ? () => {} : driverLabels(hud, entry, entries);
    overlay.append(hud);
  }

  const signals = document.createElement('div');
  signals.className = 'gp-signals pixel-panel';
  signals.innerHTML = '<div>' + '<i></i>'.repeat(5) + '</div><strong></strong>';
  overlay.append(signals);
  const flagBanner = document.createElement('div');
  flagBanner.className = 'gp-flag';
  flagBanner.hidden = true;
  flagBanner.innerHTML = '<small>체커기</small><strong></strong><span>결승선을 통과했어요</span>';
  overlay.append(flagBanner);
  const startBoard = document.createElement('section');
  startBoard.className = 'gp-start-board pixel-panel';
  startBoard.hidden = true;
  startBoard.innerHTML = '<header><strong></strong><time class="pixel-badge"></time></header><ol></ol>';
  const boardRows = entries.map(() => {
    const item = document.createElement('li');
    item.innerHTML = '<b></b><span class="gp-grid-driver"><span></span><strong></strong></span><time></time>';
    startBoard.querySelector('ol').append(item);
    return item;
  });
  if (!ctx.demo) overlay.append(startBoard);

  const garageRows = new Map();
  let garageTime;
  let garageWaiting;
  let garageViewer;
  let featured = humans[0];
  let lastRoster = '';
  if (phase === 'garage') {
    modal.innerHTML = `<section class="gp-garage pixel-panel">
      <div class="gp-hero"><div class="gp-garage-model" aria-label="피트의 머신"></div><div class="gp-garage-heading">
        <small class="pixel-badge">${circuit.profile} · ${laps}바퀴 · ${mode.name}</small>
        <h1>${circuit.name}</h1><p>${recommended.hint}</p><strong class="gp-featured-name"></strong>
      </div></div>
      <div class="gp-garage-list"><h2>출전 준비 <span class="gp-timer"><time></time></span></h2><p class="gp-garage-waiting" role="status"></p></div>
    </section>`;
    garageTime = modal.querySelector('.gp-timer');
    garageViewer = createGarageView(modal.querySelector('.gp-garage-model'), featured.team, featured.player.slot, featured.player.color, true);
    garageWaiting = modal.querySelector('.gp-garage-waiting');
    for (const entry of humans) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'gp-garage-row pixel-panel';
      row.onclick = () => { featured = entry; updateFeatured(); };
      row.style.setProperty('--slot', entry.player.color);
      row.innerHTML = `<span class="gp-livery"></span>
        <div><strong class="pixel-player"></strong><small></small></div>
        <div class="gp-garage-pick"><b></b><span class="pixel-badge"></span></div>`;
      row.querySelector('.gp-livery').append(avatarIcon(entry.player.avatar));
      row.querySelector('small').textContent = entry.team.name;
      modal.querySelector('.gp-garage-list').append(row);
      garageRows.set(entry.player.slot, row);
    }
  } else {
    modal.hidden = true;
    prepareGrid();
  }

  function updateFeatured() {
    garageViewer?.set(featured.team, featured.player.slot, featured.player.color, featured.machine.id);
    modal.querySelector('.gp-featured-name').textContent = `${featured.name} · ${featured.machine.name}`;
    for (const [slot,row] of garageRows) row.setAttribute('aria-pressed', String(slot === featured.player.slot));
  }

  function prepareGrid() {
    for (const entry of entries) entry.targets = speedPlan(track, entry.machine);
  }

  const keys = new Set();
  const events = new AbortController();
  const keyOptions = { signal: events.signal };
  addEventListener('keydown', (event) => {
    if (!/^(Arrow(Up|Down|Left|Right)|Key[WASDR])$/.test(event.code) || event.target.closest?.('button, input, select')) return;
    event.preventDefault();
    keys.add(event.code);
  }, keyOptions);
  addEventListener('keyup', (event) => keys.delete(event.code), keyOptions);
  addEventListener('blur', () => keys.clear(), keyOptions);
  const down = (...codes) => Number(codes.some((code) => keys.has(code)));

  function input(entry) {
    if (ctx.demo || !entry.player || entry.finishPlace !== null || (phase === 'qualifying' && entry.qualTime !== null)) {
      const controls = aiControls(track, entry, phase === 'qualifying' ? [] : entries, raceTime);
      if (entry.finishPlace !== null && entry.player) {
        controls.gas = Math.min(controls.gas, .13);
        controls.brake = Math.max(controls.brake, entry.car.speed > 34 ? .22 : 0);
      }
      return controls;
    }
    if (entry === humans[0] && keys.size) {
      entry.lastInput = raceTime;
      return { steer: down('ArrowRight', 'KeyD') - down('ArrowLeft', 'KeyA'), gas: down('ArrowUp', 'KeyW'), brake: down('ArrowDown', 'KeyS') };
    }
    const { alive, buttons, values, state } = entry.player.input;
    if (!alive) return { ...idle, brake: Number(raceTime - entry.lastInput > TUNE.staleCoast && entry.car.speed > 1) * .4 };
    entry.lastInput = raceTime;
    const steer = Number.isFinite(values[0]) ? clamp(values[0], -1, 1) : wheelSteering(state?.o, entry.profile);
    return { steer, gas: Number(Boolean(buttons & BUTTON.B)), brake: Number(Boolean(buttons & BUTTON.A)) };
  }

  function feedback(entry, cue, strength = 1) {
    if (ctx.demo || !entry.player || clock < (entry.cooldowns[cue] ?? 0)) return;
    entry.cooldowns[cue] = clock + (cue === 'shift' ? .33 : .23);
    entry.player.send({ type: 'feedback', cue });
    if (entry === humans[0]) sound.cue(cue, strength);
  }

  function impactCue(entry, kind, speed, side, front = 0) {
    if (clock < (entry.impact?.until ?? 0)) return;
    entry.impact = { kind, at: clock, lock: clock + TUNE.impactFreeze, until: clock + .67,
      yaw: side * Math.PI / 60, side, front };
    entry.shake = Math.min(.33, .14 + speed * .014);
    effects.emit(entry, 0, 12, side, front);
    effects.skid(entry);
    feedback(entry, kind, Math.min(1.25, speed * .14));
  }

  function simulate() {
    const dt = TUNE.step;
    raceTime += dt;
    const qualifying = phase === 'qualifying';
    const finishers = [];
    for (const entry of entries) {
      const { car } = entry;
      const action = input(entry);
      if (!ctx.demo && entry.player && entry.finishPlace === null) {
        for (const cue of ['gas','brake']) {
          if (action[cue] && !entry.intent?.[cue]) {
            if (entry === humans[0]) sound.cue(cue === 'gas' ? 'throttle' : cue);
          }
        }
      }
      entry.intent = action;
      entry.both = action.gas && action.brake ? entry.both + dt : 0;
      const resetKey = entry === humans[0] && keys.delete('KeyR');
      if (entry.both >= TUNE.resetHold || resetKey) {
        const reset = createCar(track, entry.index);
        const [x,z] = track.point(entry.index, entry.lateral);
        const along = (car.x - x) * track.tx[entry.index] + (car.z - z) * track.tz[entry.index];
        reset.x += along * track.tx[entry.index];
        reset.z += along * track.tz[entry.index];
        entry.car = reset;
        entry.surface = 'road';
        entry.lateral = 0;
        entry.recovery = null;
        feedback(entry,'reset');
        entry.both = 0;
        continue;
      }
      if (entry.impact?.lock > clock) continue;
      const previousRecovery = entry.recovery?.strength ?? 0;
      const shouldRecover = !ctx.demo && entry.player && entry.finishPlace === null && entry.player.input.alive;
      entry.controls = shouldRecover ? recover(track, entry, action, dt) : action;
      if (shouldRecover && previousRecovery === 0 && entry.recovery.strength > 0) feedback(entry, 'assist');
      if (!qualifying && shouldRecover && chargeTrackLimit(entry)) entry.penaltyUntil = clock + 3.8;
      entry.wake = qualifying ? 0 : drafting(track, entry, entries);
      stepCar(car, entry.controls, entry.machine, entry.surface, dt, carGrade(track, entry.index, car.heading), entry.wake);
      let here = track.locate(car.x, car.z, entry.index);
      const impact = hitWall(car, track, here, dt);
      if (impact > 2.5) {
        if (impact > 4) impactCue(entry, 'wall', impact, Math.sign(here.lateral));
        else feedback(entry, 'wall', .36);
        here = track.locate(car.x, car.z, here.index);
      }
      const ground = surface(here.lateral);
      if (ground !== entry.surface && car.speed > 8) {
        if (ground === 'kerb') feedback(entry, 'kerb');
        if (ground === 'runoff' || ground === 'grass') feedback(entry, 'dust');
      }
      entry.surface = ground;
      entry.index = here.index;
      entry.progress = here.progress;
      entry.lateral = here.lateral;
      if (entry.finishPlace !== null || (qualifying && entry.qualTime !== null)) continue;
      const best = entry.timer.best;
      const lap = entry.timer.update(here.progress, raceTime);
      if (lap === null) continue;
      if (qualifying) {
        entry.qualTime = lap;
        feedback(entry, 'qualify');
        continue;
      }
      entry.raceLaps.push(lap);
      entry.delta = best === null ? null : lap - best;
      entry.fastest = !entries.some((other) => other !== entry && other.timer.best !== null && other.timer.best < lap);
      if (entry.fastest && entry.player && !clean) {
        entry.ui.fastFlash.animate([{ opacity: .86 }, { opacity: 0 }], { duration: 440, easing: 'ease-out' });
      }
      feedback(entry, 'lap');
      if (!ctx.demo && entry.timer.laps >= laps) finishers.push(entry);
    }
    if (qualifying) return;
    if (finishers.length) {
      firstFinish ??= raceTime;
      classifyFinishers(entries, finishers, raceTime);
      for (const entry of finishers) {
        if (!entry.player) continue;
        effects.celebrate(entry);
        flag = { entry, at: clock };
        feedback(entry, 'finish');
      }
    }
    const gentle = raceTime < TUNE.ghostSeconds;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < entries.length; i++) {
      for (let j = i + 1; j < entries.length; j++) {
        const a = entries[i], b = entries[j];
        if (gentle && (a.car.x - b.car.x) ** 2 + (a.car.z - b.car.z) ** 2 < 3.4 ** 2) {
          a.ghostUntil = b.ghostUntil = Math.min(clock + .16, clock + TUNE.ghostSeconds - raceTime);
        }
        const separating = (a.impact?.until ?? 0) > clock || (b.impact?.until ?? 0) > clock;
        const impact = hitCar(a.car, b.car, gentle || separating, contactNormal);
        if (impact > 1.35 && pass === 0) {
          for (const [entry, towards] of [[a, 1], [b, -1]]) {
            const sin = Math.sin(entry.car.heading), cos = Math.cos(entry.car.heading);
            const across = (-cos * contactNormal.x + sin * contactNormal.z) * towards;
            const along = (sin * contactNormal.x + cos * contactNormal.z) * towards;
            const side = Math.sign(across) || towards;
            impactCue(entry, 'contact', impact, side, Math.abs(along) > .72 ? Math.sign(along) : 0);
          }
        }
      }
    }
  }

  function transition(next) {
    phase = next;
    phaseTime = 0;
    lastUpdate = -1;
  }

  function place(entry, index, lateral) {
    entry.car = createCar(track, index, lateral);
    entry.index = index;
    entry.progress = index;
    entry.lateral = lateral;
    entry.gridLateral = lateral;
    entry.aiLane = lateral;
    entry.view = entry.car.heading;
    entry.timer = new LapTimer(track.size, index);
    entry.controls = { ...idle };
    entry.surface = 'road';
    entry.both = 0;
    entry.lastInput = 0;
    entry.recovery = null;
    entry.impact = null;
    entry.ghostUntil = 0;
  }

  function formGrid() {
    const order = startingOrder(entries, mode.id);
    order.forEach((entry, i) => {
      entry.grid = i;
      const { index, lateral } = startingPosition(track, i, mode.id, humans.length);
      place(entry, index, lateral);
    });
    raceTime = 0;
    transition('formation');
  }

  function startSession() {
    garageViewer?.dispose();
    garageViewer = null;
    modal.hidden = true;
    overlay.hidden = clean;
    prepareGrid();
    if (mode.id === 'qualifying') {
      for (const entry of entries) place(entry, track.size - 4, 0);
      transition('qualifying');
      sound.cue('go', .7);
    } else formGrid();
  }

  function preRaceOrder() {
    if (phase === 'qualifying') return qualifyingOrder(entries);
    if (phase === 'formation' || phase === 'grid') return [...entries].sort((a, b) => a.grid - b.grid);
    return raceOrder(entries);
  }

  function writeStartBoard(order) {
    const qualifying = phase === 'qualifying';
    startBoard.hidden = clean || ctx.demo || (qualifying ? humans.length > 1 : phase !== 'formation');
    if (startBoard.hidden) return;
    startBoard.classList.toggle('qualifying', qualifying);
    startBoard.querySelector('header strong').textContent = qualifying ? '퀄리파잉 · 잠정 순위' : `${mode.name} · 출발 그리드`;
    startBoard.querySelector('header time').textContent = qualifying ? `${Math.max(0, Math.ceil(qualifyLimit - raceTime))}초` : '';
    startBoard.querySelector('header time').hidden = !qualifying;
    order.forEach((entry, i) => {
      const row = boardRows[i];
      row.style.setProperty('--driver', entry.player?.color ?? '#c5cdd8');
      row.children[1].classList.toggle('pixel-player', Boolean(entry.player));
      row.children[0].textContent = phase === 'formation' && mode.id === 'together' && entry.player ? '1열' : i + 1;
      const driver = row.children[1];
      if (driver.dataset.name !== entry.name) {
        driver.dataset.name = entry.name;
        driver.children[0].replaceChildren(...(entry.player ? [avatarIcon(entry.player.avatar)] : []));
        driver.children[1].textContent = entry.name;
      }
      row.children[2].textContent = entry.qualTime !== null ? lapText(entry.qualTime) :
        qualifying && entry.timer.running ? lapText(entry.timer.elapsed(raceTime)) : '—';
      row.classList.toggle('timed', entry.qualTime !== null);
    });
  }

  const progressText = (entry) => lapProgressText(entry.timer.distance, track.size, laps);

  function report() {
    if (ending || ctx.demo) return;
    ending = true;
    const started = phase === 'race' || phase === 'finish' || phase === 'podium';
    ctx.finish(raceResults(preRaceOrder(), track.size, laps, started));
  }

  function podium() {
    transition('podium');
    const order = raceOrder(entries);
    const drivers = order.filter(({ player }) => player);
    finishView = podiumView(world.scene, drivers);
    modal.replaceChildren(finishBoard(order, drivers, circuit, laps, progressText, report));
    modal.classList.add('gp-podium-overlay');
    modal.hidden = clean;
    if (drivers[0].finishedAt !== null) feedback(drivers[0], 'win');
    for (const entry of humans) if (!entry.finishPlace) feedback(entry, 'miss');
  }

  function sync(entry, order) {
    if (ctx.demo) return;
    const data = telemetry(entry.car, entry.machine);
    const { rank, gap } = standing(entry, entries);
    entry.player.send({
      type: 'race', phase, ...data, total: entries.length, mode: mode.name,
      position: order.indexOf(entry) + 1, lap: phase === 'qualifying' ? 1 : Math.min(laps, entry.timer.laps + 1),
      laps: phase === 'qualifying' ? 1 : laps,
      best: entry.timer.best, finished: entry.finishPlace !== null, qualTime: entry.qualTime,
      gap, rank, finishTime: entry.finishedAt, raceLaps: entry.raceLaps, progress: progressText(entry),
      penalty: entry.timer.penalty, penaltyNotice: (entry.penaltyUntil ?? 0) > clock ? TUNE.trackLimitSeconds : 0,
      recovery: (entry.recovery?.strength ?? 0) > 0,
      stuck: (entry.recovery?.off ?? 0) > 3 || (entry.impact?.until ?? 0) > clock,
      hold: entry.both / TUNE.resetHold, close: phase === 'race' ? Math.ceil(secondsLeft(laps, raceTime, firstFinish)) : null,
      time: entry.timer.running ? entry.timer.elapsed(raceTime) : null,
      remaining: Math.max(0, Math.ceil(qualifyLimit - raceTime)),
      lamps: phase === 'grid' ? countdownLamps : 0, go: phase === 'race' && raceTime < 1.2
    });
  }

  function syncGarage(recipient) {
    const roster = garageRoster(humans);
    const remaining = Math.max(0, Math.ceil(TUNE.garageTime - phaseTime));
    const message = { type: 'garage', roster, mode: mode.name, recommended, remaining, limit: TUNE.garageTime };
    if (recipient) {
      recipient.player.send(message);
      return;
    }
    const snapshot = JSON.stringify(message);
    if (snapshot === lastRoster) return;
    lastRoster = snapshot;
    for (const entry of humans) entry.player.send(message);
    const waiting = roster.filter(({ ready }) => !ready);
    garageWaiting.textContent = waiting.length ? `${waiting.map(({ name }) => name).join(', ')} 님의 선택을 기다려요` : '모두 준비됐어요';
    updateFeatured();
    for (const driver of roster) {
      const row = garageRows.get(driver.slot);
      row.classList.toggle('ready', driver.ready);
      row.querySelector('strong').textContent = `P${driver.slot} · ${driver.name}`;
      row.querySelector('.gp-garage-pick b').textContent = machineFor(driver.machine).name;
      row.querySelector('.gp-garage-pick span').textContent =
        driver.ready ? '확정했어요' : driver.connected ? '고르는 중이에요' : '다시 연결을 기다려요';
    }
  }

  const unsubscribe = ctx.onPadEvent((player, event) => {
    const entry = humans.find((human) => human.player === player);
    if (!entry) return;
    if (phase === 'garage') {
      if (updateMachineChoice(entry, event)) {
        featured = entry;
        if (entry === humans[0]) sound.cue('garage');
        entry.look.setMachine(entry.machine.id);
        syncGarage();
        if (humans.every((human) => human.ready)) startSession();
      } else if (event?.type === 'hello') syncGarage(entry);
    }
    if (phase !== 'garage' && event?.type === 'hello') sync(entry, preRaceOrder());
  });
  // The shell needs the current standings before its end-request timeout.
  const stop = ctx.onEnd(report);

  function updateHud() {
    const order = preRaceOrder();
    orderForLabels = order;
    if (phase === 'garage') {
      const left = Math.max(0, TUNE.garageTime - phaseTime);
      garageTime.style.setProperty('--left', left / TUNE.garageTime);
      garageTime.querySelector('time').textContent = Math.ceil(left);
      syncGarage();
      return;
    }
    writeStartBoard(order);
    humans.forEach((entry) => {
      const { ui, timer } = entry;
      const data = telemetry(entry.car, entry.machine);
      ui.position.textContent = order.indexOf(entry) + 1;
      ui.lap.textContent = phase === 'qualifying' ? '1' : Math.min(laps, timer.laps + 1);
      ui.laps.textContent = ` / ${phase === 'qualifying' ? 1 : laps}`;
      ui.time.textContent = !timer.running ? '—' : lapText(entry.finishPlace === null && (phase !== 'qualifying' || entry.qualTime === null) ? timer.elapsed(raceTime) : timer.last);
      ui.best.textContent = lapText(timer.best);
      ui.gear.textContent = data.gear;
      ui.speed.textContent = data.speed;
      if (phase === 'race' || phase === 'qualifying') {
        if (entry.lastGear && entry.lastGear !== data.gear) feedback(entry, 'shift');
        if (phase === 'race' && entry.previousPosition && entry.previousPosition !== order.indexOf(entry) + 1 &&
          entry.car.speed > 24 && raceTime > 3) feedback(entry, 'pass', .7);
      }
      entry.lastGear = data.gear;
      entry.previousPosition = order.indexOf(entry) + 1;
      ui.qual.hidden = phase !== 'qualifying';
      if (!ui.qual.hidden) {
        ui.qual.children[0].textContent = phaseTime < 3 ? '퀄리파잉! 지금 한 바퀴를 달려요' : `퀄리파잉 · ${entry.previousPosition}위`;
        ui.qual.children[1].textContent = `${Math.max(0, Math.ceil(qualifyLimit - raceTime))}초 · 목표 ${lapText(order[0]?.qualTime ?? null)}`;
      }
      const position = order.indexOf(entry);
      const ahead = order[position - 1], behind = order[position + 1];
      const aheadGap = timingGap(track, ahead, entry), behindGap = timingGap(track, entry, behind);
      const gapText = (label, rival, seconds) => label + (rival ? ' ' +
        (rival.player ? 'P' + rival.player.slot : rival.name) + ' · ' + seconds.toFixed(1) + '초' : ' —');
      ui.ahead.parentElement.hidden = phase !== 'race';
      ui.ahead.textContent = gapText('앞', ahead, aheadGap);
      ui.behind.textContent = gapText('뒤', behind, behindGap);
      ui.draft.hidden = phase !== 'race';
      ui.draft.dataset.active = String(entry.wake > .03);
      ui.draft.querySelector('meter').value = entry.wake;
      const radio = phase === 'race' && entry.finishPlace === null && !clean && !ctx.demo ? raceRadio(entry.radio, {
        clock: raceTime, position: position + 1, completed: timer.laps, laps, last: timer.last, fastest: entry.fastest,
        delta: entry.delta ?? null,
        gap: ahead ? `${ahead.name} 님이 ${aheadGap.toFixed(1)}초 앞이에요` :
          behind ? `${behind.name} 님이 ${behindGap.toFixed(1)}초 뒤예요` : ''
      }) : null;
      ui.delta.hidden = !radio;
      if (radio) {
        ui.delta.dataset.tint = radio.tint;
        ui.delta.children[1].textContent = radio.title;
        ui.delta.children[2].textContent = radio.detail;
        ui.delta.children[2].hidden = !radio.detail;
      }
      ui.hold.hidden = !entry.both;
      ui.hold.value = entry.both / TUNE.resetHold;
      paintRevs(entry.revBar, data.revs);
      drawMap(entry.minimap, phase === 'qualifying' ? [entry] : entries, entry);
      const closing = secondsLeft(laps, raceTime, firstFinish);
      const gap = entry.finishedAt != null && order[0].finishedAt != null ? entry.finishedAt - order[0].finishedAt : null;
      const notice = entry.finishPlace !== null ? `${entry.name} · ${entry.finishPlace}위${gap > 0 ? ` +${gap.toFixed(1)}초` : ' · 완주'}` :
        (entry.impact?.until ?? 0) > clock ? entry.impact.kind === 'wall' ? '벽에 부딪혔어요!' : '접촉!' :
        (entry.penaltyUntil ?? 0) > clock ? trackLimitText(TUNE.trackLimitSeconds) :
        (entry.recovery?.strength ?? 0) > 0 ? '코스로 돌아가요' :
        !ctx.demo && phase === 'race' && closing <= 20 ? `곧 결과를 보여줘요 · ${Math.ceil(closing)}초` :
        !ctx.demo && !entry.player.input.alive && phase === 'race' ? '폰 연결을 기다려요' : '';
      if (ui.notice.textContent !== notice) ui.notice.textContent = notice;
      ui.notice.dataset.tone = entry.finishPlace === null ? 'warning' : '';
      ui.notice.hidden = !notice;
      sync(entry, order);
    });
    sound.engine(humans[0], ['race','grid','qualifying','finish'].includes(phase));
  }

  function draw(dt) {
    if (!width || !height || phase === 'garage') return;
    const go = phase === 'race' && raceTime < 1.2;
    const showFlag = Boolean(flag && clock - flag.at < 1.55);
    const wide = hero || showFlag && humans.length === 1 || phase === 'podium' || phase === 'finish';
    root.classList.toggle('gp-wide', wide);
    flagBanner.hidden = !showFlag || clean;
    if (!flagBanner.hidden) flagBanner.querySelector('strong').textContent = flag.entry.name;
    signals.hidden = phase !== 'grid' && !go;
    signals.classList.toggle('go', go);
    signals.querySelector('strong').textContent = go ? '출발해요!' : `${mode.name} · 출발을 준비해요`;
    [...signals.querySelectorAll('i')].forEach((bulb, i) => {
      bulb.classList.toggle('lit', go || i < countdownLamps);
      world.lights[i].material.color.set(go ? '#68f6bb' : i < countdownLamps && phase === 'grid' ? '#ff332a' : '#382125')
        .multiplyScalar(go || i < countdownLamps && phase === 'grid' ? 3.1 : 1);
    });
    for (const entry of entries) {
      const { look, car, controls } = entry;
      look.model.position.set(car.x, track.heightAt(entry.progress) + .018, car.z);
      const shakeAge = entry.impact ? clock - entry.impact.at : Infinity;
      const impactYaw = entry.impact && shakeAge < .31 ?
        entry.impact.yaw * Math.exp(-6 * shakeAge) * Math.cos(shakeAge * 24) : 0;
      look.model.rotation.set(-Math.atan(carGrade(track, entry.index, car.heading)), car.heading + impactYaw, 0, 'YXZ');
      look.body.rotation.x = car.pitch;
      look.body.rotation.z = car.roll;
      for (const pivot of look.steering) pivot.rotation.y = -car.steer * .35;
      for (const { wheel, radius } of look.wheels) wheel.rotation.x += entry.impact?.lock > clock ? 0 : car.speed * dt / radius;
      const ghost = (entry.ghostUntil ?? 0) > clock;
      if (look.paint.transparent !== ghost) {
        look.paint.transparent = ghost;
        look.paint.opacity = ghost ? .63 : 1;
        look.paint.needsUpdate = true;
      }
      look.glow.visible = controls.brake > .18;
      look.brakeLamp.material.color.set(look.glow.visible ? '#ff3856' : '#671a32')
        .multiplyScalar(look.glow.visible ? 3.4 : .85);
      const driving = phase === 'race' || phase === 'qualifying';
      if (!driving || car.speed < 9 || clock < (entry.nextDust ?? 0)) continue;
      entry.nextDust = clock + (entry.player ? .051 : .105);
      const loose = entry.surface === 'grass' || entry.surface === 'runoff';
      const slide = Math.abs(car.slip) > 2.55 || controls.brake > .54 && car.speed > 21;
      if (loose) {
        effects.emit(entry, 1, entry.player ? 5 : 3);
        if (entry.surface === 'grass') effects.emit(entry, 3, 3);
      } else if (slide || entry.surface === 'kerb') {
        effects.emit(entry, 2, entry.player ? 4 : 2);
        if (slide) effects.skid(entry);
      } else if (car.speed > 39 && controls.gas > .85 && entry.player && !graphics.simplerScenery) effects.emit(entry, 4, 1);
      if (entry.surface === 'kerb' && car.speed > 29 && clock > (entry.bottomed ?? 0)) {
        entry.bottomed = clock + .23;
        effects.emit(entry, 0, 4);
        feedback(entry,'kerb');
      }
    }

    effects.update(dt);
    world.moveLandmarks?.(clock);
    effects.size(graphics.renderer.domElement.height / (wide ? 1 : rows));
    world.setDetail(graphics.simplerScenery);
    if (phase === 'podium') {
      finishView.update(phaseTime, width, height);
      graphics.begin(humans, false, true);
      graphics.tile(finishView.scene, finishView.camera, { x:0,y:0,w:1,h:1 });
      graphics.end();
      return;
    }
    graphics.begin(humans, phase === 'qualifying', wide);
    if (wide) {
      const entry = hero ? humans[0] : flag?.entry ?? humans[0];
      const angle = entry.car.heading;
      const wx = Math.sin(angle), wz = Math.cos(angle);
      const y = entry.look.model.position.y;
      const drift = hero ? 0 : Math.min(3.2, (clock - (flag?.at ?? clock)) * 1.7);
      const forward = hero ? 7.55 : -7.5 + drift;
      const side = hero ? -5.45 : 7.8;
      broadcast.position.set(entry.car.x + wx * forward + wz * side, y + (hero ? 1.77 : 4.62),
        entry.car.z + wz * forward - wx * side);
      keepCameraInside(track, broadcast.position, entry.index);
      broadcast.lookAt(entry.car.x + wx * (hero ? -.75 : 3.8), y + .55, entry.car.z + wz * (hero ? -.75 : 3.8));
      broadcast.fov = hero ? 42 : 52;
      broadcast.aspect = width / height;
      broadcast.updateProjectionMatrix();
      for (const other of entries) {
        other.look.model.visible = true;
        other.look.near.visible = broadcast.position.distanceToSquared(other.look.model.position) < 47 ** 2;
        other.look.far.visible = !other.look.near.visible;
      }
      graphics.tile(world.scene, broadcast, { x:0,y:0,w:1,h:1 });
      graphics.end();
      return;
    }
    for (const [view, entry] of humans.entries()) {
      const { camera, car, look, box: { x, y, w, h } } = entry;
      entry.view += angle(car.heading - entry.view) * (1 - Math.exp(-5.5 * dt));
      const speed = clamp(car.speed / entry.machine.speed, 0, 1);
      const forming = phase === 'formation';
      const bend = Math.abs(angle(track.heading((entry.index + 7) % track.size) - track.heading(entry.index)));
      const speedFeel = speedCamera(car.speed, car.steer, bend);
      const distance = forming ? 7.9 : (6.65 + speed * 1.35) * (1 + speedFeel.pull);
      const offset = forming ? 4.1 : .18;
      const kerb = entry.surface === 'kerb' ? Math.sin(clock * 60 * Math.PI) * Math.min(.03, speed * .055) : 0;
      const shake = (entry.shake ?? 0) * Math.sin(clock * 83) + kerb;
      const elevation = look.model.position.y;
      const grade = carGrade(track, entry.index, car.heading);
      entry.shake = (entry.shake ?? 0) * Math.exp(-8.3 * dt);
      camera.position.set(car.x - Math.sin(entry.view) * distance + Math.cos(entry.view) * (offset + shake),
        elevation - grade * distance + (forming ? 3.3 : 2.8) + speed * .52 + shake * .38,
        car.z - Math.cos(entry.view) * distance - Math.sin(entry.view) * (offset + shake));
      keepCameraInside(track, camera.position, entry.index);
      const ahead = forming ? 2.1 : 3.65 + speed * 2.0;
      camera.lookAt(car.x + Math.sin(car.heading) * ahead, elevation + .82 + grade * ahead, car.z + Math.cos(car.heading) * ahead);
      camera.fov = forming ? 54 : 54 + speedFeel.fov;
      camera.aspect = w * width / (h * height);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const motion = forming ? 0 : speedFeel.rush;
      entry.motion.style.opacity = clean ? '0' : motion.toFixed(2);
      if (!clean) {
        const flash = entry.ui.impactFlash;
        const opacity = entry.impact ? impactFlash(clock - entry.impact.at) : 0;
        flash.style.opacity = opacity;
        if (opacity) {
          const { side, front } = entry.impact;
          flash.style.setProperty('--flash-x', `${front ? 50 : 50 + side * 15}%`);
          flash.style.setProperty('--flash-y', `${66 - front * 13}%`);
        }
      }
      for (const other of entries) {
        const { model, near, far } = other.look;
        model.visible = phase !== 'qualifying' || other === entry;
        near.visible = camera.position.distanceToSquared(model.position) < 43 ** 2;
        far.visible = !near.visible;
      }
      entry.labels(camera, phase === 'race' || forming, orderForLabels, track.spacing);
      graphics.tile(world.scene, camera, { x, y, w, h }, motion, view, clock);
    }
    graphics.end();
  }

  let last = performance.now();
  let debt = 0;
  renderer.setAnimationLoop((now) => {
    const cpuStart = performance.now();
    const elapsed = now - last;
    const dt = clamp((now - last) / 1000, 0, .25);
    last = now;
    if (ctx.paused) {
      if (!wasPaused) sound.engine(humans[0], false);
      wasPaused = true;
      return;
    }
    if (wasPaused) { wasPaused = false; lastUpdate = -1; }
    clock += dt;
    phaseTime += dt;
    if (phase === 'garage' && phaseTime >= TUNE.garageTime) startSession();
    if (phase === 'formation' && phaseTime >= 4.5) transition('grid');
    if (phase === 'grid') {
      const lights = Math.min(5, Math.floor(phaseTime / .69));
      if (lights > countdownLamps) sound.cue('light');
      countdownLamps = lights;
      if (phaseTime >= TUNE.countdown) {
        sound.cue('go');
        transition('race');
      }
    }
    if (phase === 'race' || phase === 'qualifying') {
      debt += dt;
      while (debt >= TUNE.step) {
        simulate();
        debt -= TUNE.step;
      }
      if (phase === 'qualifying') {
        if (raceTime >= qualifyLimit || (humans.every((entry) => entry.qualTime !== null) && entries.every((entry) => entry.qualTime !== null))) {
          debt = 0;
          formGrid();
        }
      } else if (!ctx.demo && raceComplete(humans, raceTime, firstFinish, laps)) {
        if (flag && clock - flag.at < 1.55) transition('finish');
        else podium();
      }
    }
    if (phase === 'finish' && clock - flag.at > 1.8) podium();
    if (phase === 'podium' && phaseTime >= TUNE.podiumTime) {
      report();
      return;
    }
    if (clock - lastUpdate >= .10) {
      updateHud();
      lastUpdate = clock;
    }
    draw(dt);
    graphics.observe(elapsed, performance.now() - cpuStart);
  });

  return {
    dispose() {
      events.abort();
      unsubscribe();
      stop();
      observer.disconnect();
      renderer.setAnimationLoop(null);
      sound.dispose();
      finishView?.dispose();
      garageViewer?.dispose();
      world.setDetail(false);
      world.disposeVariants();
      const resources = new Set();
      world.scene.traverse(({ geometry, material }) => {
        if (geometry) resources.add(geometry);
        if (material) resources.add(material);
        for (const key of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (material?.[key]) resources.add(material[key]);
      });
      for (const resource of resources) resource.dispose();
      sky.dispose();
      graphics.dispose();
      root.remove();
    }
  };
}
