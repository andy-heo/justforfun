import { PerspectiveCamera, WebGLRenderer } from 'three';
import { BUTTON } from '../../shared/protocol.js';
import { angle, clamp, createCar, hitCar, hitWall, stepCar, surface, wheelProfile, wheelSteering } from './physics.js';
import { aiControls, aiCount, gridPosition, lapText, raceComplete, raceOrder, scoreFor, speedPlan } from './race.js';
import { createTrack, LapTimer } from './track.js';
import { circuitFor, machineFor, MACHINES, teamFor, TEAMS, TUNE } from './tuning.js';
import { createMinimap, paintRevs, revBar, telemetry } from './display.js';
import { createWorld } from './world.js';
import { createCarModel } from './model.js';
import { createSound } from './sound.js';
import { garageRoster, silhouette, updateMachineChoice } from './garage.js';
import cover from './cover.svg?url';
import './style.css';

const idle = { steer: 0, gas: 0, brake: 0 };
const AI_NAMES = ['누리', '여울', '마루', '단비', '은결', '산들', '하람', '가람', '하늬', '미리', '다솜'];

export function createGame(ctx) {
  const circuit = circuitFor(ctx.options.track);
  const laps = [1, 2, 3, 5].includes(Number(ctx.options.laps)) ? Number(ctx.options.laps) : 2;
  const track = createTrack(circuit.points);
  const drawMap = createMinimap(track);
  const world = createWorld(track, circuit);
  const root = document.createElement('div');
  root.className = 'gp-host';
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.domElement.setAttribute('aria-label', '포뮬러 그랑프리 주행 화면');
  const overlay = document.createElement('div');
  overlay.className = 'gp-views';
  const modal = document.createElement('div');
  modal.className = 'gp-overlay';
  root.append(renderer.domElement, overlay, modal);
  ctx.stage.append(root);
  const sound = createSound(ctx.demo ? null : ctx.audio);
  const resize = () => renderer.setSize(root.clientWidth, root.clientHeight, false);
  const observer = new ResizeObserver(resize);
  observer.observe(root);
  resize();

  let phase = ctx.demo ? 'grid' : 'garage';
  let phaseTime = ctx.demo ? 2.4 : 0;
  let raceTime = 0;
  let firstFinish = null;
  let finishCount = 0;
  let countdownLamps = 0;
  let ending = false;
  let lastUpdate = -1;
  let clock = 0;
  const entries = [];
  const humans = ctx.players.map((player, i) => enter(player, i));
  const bots = aiCount(ctx.demo ? 'full' : ctx.options.grid, humans.length);
  for (let i = 0; i < bots; i++) enter(null, humans.length + i);

  function enter(player, grid) {
    const team = teamFor(player?.role ?? TEAMS[(grid * 5 + 2) % TEAMS.length].id);
    const machine = player ? machineFor() : MACHINES[(grid * 2 + 1) % MACHINES.length];
    const { index, lateral } = gridPosition(track, grid);
    const car = createCar(track, index, lateral);
    const look = createCarModel(team, player?.slot ?? grid + 10);
    world.scene.add(look.model);
    const entry = {
      player, grid, team, machine, car, look, index, lateral, gridLateral: lateral,
      name: player?.name ?? AI_NAMES[grid - ctx.players.length], controls: { ...idle },
      timer: new LapTimer(track.size, index), finishPlace: null, ready: false, scorable: !!player,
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
    hud.style.cssText = `--slot:${entry.player.color};left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
    hud.innerHTML = `
      <div class="gp-ident gp-panel"><b data-ui="slot"></b><strong data-ui="name"></strong><span data-ui="team"></span></div>
      <div class="gp-timing gp-panel">
        <div class="gp-position"><strong data-ui="position"></strong><small> / ${entries.length}</small></div>
        <div class="gp-lap">랩 <strong data-ui="lap"></strong><small> / ${laps}</small></div>
        <dl><dt>현재</dt><dd data-ui="time">—</dd><dt>최고</dt><dd data-ui="best">—</dd></dl>
      </div>
      <div class="gp-course gp-panel"><span>${circuit.name}</span><canvas width="144" height="98" aria-label="서킷 지도"></canvas></div>
      <div class="gp-speed gp-panel">${revBar}<div><strong data-ui="speed">0</strong><small> km/h</small><b data-ui="gear">1</b></div></div>
      <div class="gp-notice" data-ui="notice" hidden></div>
    `;
    entry.ui = Object.fromEntries([...hud.querySelectorAll('[data-ui]')].map((node) => [node.dataset.ui, node]));
    entry.ui.name.textContent = entry.player.name;
    entry.ui.slot.textContent = `P${entry.player.slot}`;
    entry.ui.name.hidden = entry.player.name === entry.ui.slot.textContent;
    entry.ui.team.textContent = entry.team.name;
    entry.minimap = hud.querySelector('canvas');
    entry.revBar = hud.querySelector('.gp-revs');
    overlay.append(hud);
  }

  const signals = document.createElement('div');
  signals.className = 'gp-signals gp-panel';
  signals.innerHTML = '<div>' + '<i></i>'.repeat(5) + '</div><strong></strong>';
  overlay.append(signals);

  const garageRows = new Map();
  let garageTime;
  let garageWaiting;
  let lastRoster = '';
  if (phase === 'garage') {
    modal.innerHTML = `<section class="gp-garage">
      <div class="gp-hero"><img src="${cover}" alt=""><div><small>${circuit.profile} · ${laps}바퀴</small><h1>${circuit.name}</h1><p>폰에서 머신을 고르고 준비해요.</p></div></div>
      <div class="gp-garage-list"><h2>출전 준비 <span></span></h2><p class="gp-garage-waiting"></p></div>
    </section>`;
    garageTime = modal.querySelector('h2 span');
    garageWaiting = modal.querySelector('.gp-garage-waiting');
    for (const entry of humans) {
      const row = document.createElement('div');
      row.className = 'gp-garage-row';
      row.style.setProperty('--slot', entry.player.color);
      row.innerHTML = `<span class="gp-livery">${silhouette(entry.team)}</span>
        <div><strong></strong><small></small></div>
        <div class="gp-garage-pick"><b></b><span></span></div>`;
      row.querySelector('small').textContent = entry.team.name;
      modal.querySelector('.gp-garage-list').append(row);
      garageRows.set(entry.player.slot, row);
    }
  } else {
    modal.hidden = true;
    prepareGrid();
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
    if (ctx.demo || !entry.player || entry.finishPlace !== null) {
      const controls = aiControls(track, entry, entries, raceTime);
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

  function buzz(entry, duration) {
    if (!ctx.demo && entry.player && clock >= entry.nextBuzz) {
      entry.player.buzz(duration);
      entry.nextBuzz = clock + .24;
    }
  }

  function simulate() {
    const dt = TUNE.step;
    raceTime += dt;
    const finishers = [];
    for (const entry of entries) {
      entry.controls = input(entry);
      const { car, controls } = entry;
      entry.both = controls.gas && controls.brake ? entry.both + dt : 0;
      const resetKey = entry === humans[0] && keys.delete('KeyR');
      if (entry.both >= TUNE.resetHold || resetKey) {
        const reset = createCar(track, entry.index);
        if (entry.finishPlace === null) {
          const [px, pz] = track.point(entry.index, entry.lateral);
          const along = (car.x - px) * track.tx[entry.index] + (car.z - pz) * track.tz[entry.index];
          reset.x += along * track.tx[entry.index];
          reset.z += along * track.tz[entry.index];
        }
        entry.car = reset;
        entry.both = 0;
        buzz(entry, 66);
        continue;
      }
      stepCar(car, controls, entry.machine, entry.surface, dt);
      const here = track.locate(car.x, car.z, entry.index);
      const impact = hitWall(car, track, here, dt);
      if (impact > 2.5) {
        buzz(entry, Math.min(120, 34 + impact * 4));
        if (entry === humans[0] && impact > 8 && clock >= (entry.nextClank ?? 0)) {
          sound.tone(110, .14, 'triangle');
          entry.nextClank = clock + .35;
        }
      }
      const ground = surface(here.lateral);
      if (ground === 'kerb' && entry.surface !== ground && car.speed > 8) buzz(entry, 24);
      entry.surface = ground;
      entry.index = here.index;
      entry.lateral = here.lateral;
      if (entry.finishPlace !== null) continue;
      const lap = entry.timer.update(here.progress, raceTime);
      if (lap === null) continue;
      if (entry === humans[0]) sound.tone(590, .1, 'triangle');
      if (!ctx.demo && entry.timer.laps >= laps) finishers.push(entry);
    }
    for (const entry of raceOrder(finishers)) entry.finishPlace = ++finishCount;
    if (finishers.length) firstFinish ??= raceTime;
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].finishPlace !== null) continue;
      for (let j = i + 1; j < entries.length; j++) {
        if (entries[j].finishPlace !== null) continue;
        const impact = hitCar(entries[i].car, entries[j].car);
        if (impact > 2.5) {
          buzz(entries[i], 40 + impact * 3);
          buzz(entries[j], 40 + impact * 3);
        }
      }
    }
  }

  function transition(next) {
    phase = next;
    phaseTime = 0;
    lastUpdate = -1;
  }

  function startGrid() {
    modal.hidden = true;
    prepareGrid();
    transition('grid');
  }

  function report() {
    if (ending || ctx.demo) return;
    ending = true;
    const order = raceOrder(entries);
    ctx.finish(order.filter(({ player }) => player).map((entry) => ({
      playerId: entry.player.id,
      score: scoreFor(entry),
      detail: entry.finishPlace === null ? `${order.indexOf(entry) + 1}위 · ${entry.timer.laps}바퀴를 달렸어요` : `${entry.finishPlace}위로 완주했어요`
    })));
  }

  function podium() {
    transition('podium');
    const order = raceOrder(entries);
    modal.innerHTML = `<section class="gp-classification gp-panel"><header><div><small>${circuit.name} · ${laps}바퀴</small><h1>경기 결과</h1></div><button type="button">기록 보기</button></header>
      <div class="gp-classification-label"><span>순위</span><span>드라이버</span><span>주행</span><span>최고 랩</span></div><ol></ol></section>`;
    const list = modal.querySelector('ol');
    order.forEach((entry, i) => {
      const item = document.createElement('li');
      item.style.setProperty('--slot', entry.player?.color ?? entry.team.color);
      item.innerHTML = '<b></b><span></span><small></small><time></time>';
      item.children[0].textContent = i + 1;
      const slot = entry.player ? `P${entry.player.slot}` : '';
      const name = slot && slot !== entry.name ? `${slot} · ${entry.name}` : entry.name;
      item.children[1].textContent = `${name} · ${entry.team.name}`;
      item.children[2].textContent = entry.finishPlace === null ? `${entry.timer.laps}랩` : '완주';
      item.children[3].textContent = lapText(entry.timer.best);
      list.append(item);
    });
    modal.querySelector('button').onclick = report;
    modal.hidden = false;
  }

  function sync(entry, order) {
    if (ctx.demo) return;
    const data = telemetry(entry.car, entry.machine);
    entry.player.send({
      type: 'race', phase, ...data, total: entries.length,
      position: order.indexOf(entry) + 1, lap: Math.min(laps, entry.timer.laps + 1), laps,
      best: entry.timer.best, finished: entry.finishPlace !== null,
      lamps: phase === 'grid' ? countdownLamps : 0, go: phase === 'race' && raceTime < 1.2
    });
  }

  function syncGarage(recipient) {
    const roster = garageRoster(humans);
    const message = { type: 'garage', roster };
    if (recipient) {
      recipient.player.send(message);
      return;
    }
    const snapshot = JSON.stringify(roster);
    if (snapshot === lastRoster) return;
    lastRoster = snapshot;
    for (const entry of humans) entry.player.send(message);
    const waiting = roster.filter(({ ready }) => !ready);
    garageWaiting.textContent = waiting.length ? `${waiting.map(({ name }) => name).join(', ')} 님의 선택을 기다려요` : '모두 준비됐어요';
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
        syncGarage();
        if (humans.every((human) => human.ready)) startGrid();
      } else if (event?.type === 'hello') syncGarage(entry);
    }
    if (phase !== 'garage' && event?.type === 'hello') sync(entry, raceOrder(entries));
  });
  const stop = ctx.onEnd(report);

  function updateHud() {
    const order = raceOrder(entries);
    if (phase === 'garage') {
      garageTime.textContent = `${Math.max(0, Math.ceil(TUNE.garageTime - phaseTime))}초`;
      syncGarage();
      return;
    }
    humans.forEach((entry) => {
      const { ui, timer } = entry;
      const data = telemetry(entry.car, entry.machine);
      ui.position.textContent = order.indexOf(entry) + 1;
      ui.lap.textContent = Math.min(laps, timer.laps + 1);
      ui.time.textContent = !timer.running ? '—' : lapText(entry.finishPlace === null ? timer.elapsed(raceTime) : timer.last);
      ui.best.textContent = lapText(timer.best);
      ui.gear.textContent = data.gear;
      ui.speed.textContent = data.speed;
      paintRevs(entry.revBar, data.revs);
      drawMap(entry.minimap, entries, entry);
      const notice = entry.finishPlace !== null ? `${entry.finishPlace}위로 완주했어요` :
        !ctx.demo && !entry.player.input.alive && phase === 'race' ? '폰 연결을 기다려요' : '';
      ui.notice.textContent = notice;
      ui.notice.hidden = !notice;
      sync(entry, order);
    });
    sound.engine(humans[0], phase === 'race' || phase === 'grid');
  }

  function draw(dt) {
    const go = phase === 'race' && raceTime < 1.2;
    signals.hidden = phase !== 'grid' && !go;
    signals.classList.toggle('go', go);
    signals.querySelector('strong').textContent = go ? '출발해요!' : '출발을 준비해요';
    [...signals.querySelectorAll('i')].forEach((bulb, i) => {
      bulb.classList.toggle('lit', go || i < countdownLamps);
      world.lights[i].material.color.set(go ? '#68f6bb' : i < countdownLamps && phase === 'grid' ? '#ff332a' : '#382125');
    });
    for (const { look, car, controls } of entries) {
      look.model.position.set(car.x, .06, car.z);
      look.model.rotation.y = car.heading;
      look.body.rotation.x = car.pitch;
      look.body.rotation.z = car.roll;
      for (const pivot of look.steering) pivot.rotation.y = -car.steer * .35;
      for (const { wheel, radius } of look.wheels) wheel.rotation.x += car.speed * dt / radius;
      look.brakeLamp.material.color.set(controls.brake ? '#ff3b4c' : '#671a32');
    }
    const width = root.clientWidth;
    const height = root.clientHeight;
    if (!width || !height) return;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const entry of humans) {
      const { camera, car, box: { x, y, w, h } } = entry;
      entry.view += angle(car.heading - entry.view) * (1 - Math.exp(-5.3 * dt));
      const speed = clamp(car.speed / entry.machine.speed, 0, 1);
      const distance = 7.2 + speed * 1.5;
      camera.position.set(car.x - Math.sin(entry.view) * distance, 3.85 + speed * .35, car.z - Math.cos(entry.view) * distance);
      camera.lookAt(car.x + Math.sin(car.heading) * 4, .88, car.z + Math.cos(car.heading) * 4);
      camera.fov = 58 + speed * 12;
      camera.aspect = w * width / (h * height);
      camera.updateProjectionMatrix();
      const left = Math.round(x * width);
      const bottom = Math.round((1 - y - h) * height);
      const tileW = Math.round((x + w) * width) - left;
      const tileH = Math.round((1 - y) * height) - bottom;
      renderer.setViewport(left, bottom, tileW, tileH);
      renderer.setScissor(left, bottom, tileW, tileH);
      renderer.render(world.scene, camera);
    }
  }

  let last = performance.now();
  let debt = 0;
  renderer.setAnimationLoop((now) => {
    const dt = clamp((now - last) / 1000, 0, .25);
    last = now;
    clock += dt;
    phaseTime += dt;
    if (phase === 'garage' && phaseTime >= TUNE.garageTime) startGrid();
    if (phase === 'grid') {
      const lights = Math.min(5, Math.floor(phaseTime / .69));
      if (lights > countdownLamps) sound.tone(330, .13);
      countdownLamps = lights;
      if (phaseTime >= TUNE.countdown) {
        sound.tone(720, .24);
        transition('race');
      }
    }
    if (phase === 'race') {
      debt += dt;
      while (debt >= TUNE.step) {
        simulate();
        debt -= TUNE.step;
      }
      if (!ctx.demo && raceComplete(humans, raceTime, firstFinish, laps)) podium();
    }
    if (phase === 'podium' && phaseTime >= TUNE.podiumTime) {
      report();
      return;
    }
    if (clock - lastUpdate >= .10) {
      updateHud();
      lastUpdate = clock;
    }
    draw(dt);
  });

  return {
    dispose() {
      events.abort();
      unsubscribe();
      stop();
      observer.disconnect();
      renderer.setAnimationLoop(null);
      sound.dispose();
      const resources = new Set();
      world.scene.traverse(({ geometry, material }) => {
        if (geometry) resources.add(geometry);
        if (material) resources.add(material);
        if (material?.map) resources.add(material.map);
      });
      for (const resource of resources) resource.dispose();
      renderer.dispose();
      root.remove();
    }
  };
}
