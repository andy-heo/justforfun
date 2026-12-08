// 운전 게임. 폰을 가로로 잡고 핸들처럼 돌려 조종한다. 폰마다 차 한 대와 화면 한 칸이 생긴다.

import { PerspectiveCamera, WebGLRenderer } from 'three';
import { BUTTON } from '../../shared/protocol.js';
import { steerFromTilt } from '../../shared/steering.js';
import { CAR, createCar, stepCar } from './car.js';
import { createTrack, LapTimer, ROAD_HALF, WALL_OFFSET } from './track.js';
import { createCarModel, createWorld } from './world.js';
import './drive.css';

import { botControls } from './bot.js';

const STEP = 1 / 120;
const BRAKE = BUTTON.A;
const GAS = BUTTON.B;
const RESET_HOLD = 1;
const BEST_KEY = 'drive-best-lap';

export function createGame(ctx) {
  const track = createTrack();
  const world = createWorld(track);
  const canvas = document.createElement('canvas');
  canvas.className = 'drive-canvas';
  canvas.setAttribute('aria-label', '운전 게임 화면');
  const huds = document.createElement('div');
  huds.className = 'huds';
  ctx.stage.append(canvas, huds);
  const hudTemplate = document.createElement('template');
  hudTemplate.innerHTML = `<section class="hud">
    <p class="clock" data-field="time"></p>
    <p class="flash" data-field="flash" hidden></p>
    <dl class="laps">
      <div><dt>바퀴</dt><dd data-field="laps">0</dd></div>
      <div><dt>직전</dt><dd data-field="last">–</dd></div>
      <div><dt>최고</dt><dd data-field="best">–</dd></div>
    </dl>
    <p class="who"><strong data-field="name"></strong><span data-field="connection"></span></p>
    <p class="speed"><strong data-field="speed">0</strong> km/h</p>
  </section>`;
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  function resize() {
    renderer.setSize(ctx.stage.clientWidth, ctx.stage.clientHeight, false);
  }
  addEventListener('resize', resize);
  resize();

  function readBest() {
    try {
      const value = Number(localStorage.getItem(BEST_KEY));
      return value > 0 ? value : null;
    } catch {
      return null;
    }
  }

  let best = readBest();
  let clock = 0; // 게임 안에서 흐른 시간 (초). 탭이 멈춰 있던 시간은 세지 않는다.

  // ── 참가자 ───────────────────────────────────────────────

  const players = new Map();
  const keys = new Set();

  function place(player, index, lateral) {
    const [x, z] = track.point(index, lateral);
    player.car = createCar(x, z, track.heading(index));
    player.index = index;
    player.view = player.car.heading;
  }

  function addPlayer(arcadePlayer, order) {
    const { id, slot, color, input } = arcadePlayer;
    const hud = hudTemplate.content.firstElementChild.cloneNode(true);
    const fields = {};
    for (const element of hud.querySelectorAll('[data-field]')) fields[element.dataset.field] = element;
    fields.name.textContent = arcadePlayer.name;
    fields.name.style.color = color;
    huds.append(hud);

    const start = (track.size - 8 - 5 * order) % track.size;
    const player = {
      id, slot, arcadePlayer, hud, fields, input,
      look: createCarModel(color),
      camera: new PerspectiveCamera(62, 1, .5, 1400),
      timer: new LapTimer(track.size, start),
      bothHeld: 0,
      buzzed: 0,
      flashUntil: 0,
      controls: { steer: 0, gas: 0, brake: 0 }
    };
    place(player, start, ctx.demo ? 0 : order % 2 ? 3 : -3);
    world.scene.add(player.look.model);
    players.set(id, player);
  }

  // 화면을 참가자 수만큼 나눠요.
  function arrange() {
    const columns = players.size > 1 ? 2 : 1;
    const rows = Math.ceil(players.size / columns);
    [...players.values()].forEach((player, order) => {
      player.box = { x: (order % columns) / columns, y: Math.floor(order / columns) / rows, w: 1 / columns, h: 1 / rows };
      Object.assign(player.hud.style, {
        left: `${player.box.x * 100}%`,
        top: `${player.box.y * 100}%`,
        width: `${player.box.w * 100}%`,
        height: `${player.box.h * 100}%`
      });
    });
  }

  ctx.players.forEach(addPlayer);
  arrange();

  const inputEvents = new AbortController();
  const keyOptions = { signal: inputEvents.signal };
  addEventListener('keydown', (event) => {
    if (event.target.closest?.('button') && !event.code.startsWith('Arrow')) return;
    if (!/^(Arrow(Up|Down|Left|Right)|Key[WASDR])$/.test(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
  }, keyOptions);
  addEventListener('keyup', (event) => keys.delete(event.code), keyOptions);
  addEventListener('blur', () => keys.clear(), keyOptions);

  const held = (...codes) => (codes.some((code) => keys.has(code)) ? 1 : 0);

  function readControls(player) {
    const { controls, car, index } = player;
    if (ctx.demo) {
      Object.assign(controls, botControls(track, car, index));
      return false;
    }
    if (player.id === ctx.players[0]?.id && keys.size) {
      controls.steer = held('ArrowRight', 'KeyD') - held('ArrowLeft', 'KeyA');
      controls.gas = held('ArrowUp', 'KeyW');
      controls.brake = held('ArrowDown', 'KeyS');
      return held('KeyR') === 1;
    }
    const { state, buttons, alive, values } = player.input;
    controls.steer = !alive ? 0 : Number.isFinite(values[0])
      ? Math.max(-1, Math.min(1, values[0]))
      : state?.o ? steerFromTilt(state.o[1], state.o[2]) : 0;
    controls.gas = alive && buttons & GAS ? 1 : 0;
    controls.brake = alive && buttons & BRAKE ? 1 : 0;
    return false;
  }

  // ── 한 걸음 ──────────────────────────────────────────────

  function buzz(player, strength) {
    if (ctx.demo || clock - player.buzzed < .25) return;
    player.buzzed = clock;
    player.arcadePlayer.buzz(Math.round(Math.min(120, 20 + strength * 6)));
  }

  function simulate() {
    clock += STEP;
    for (const player of players.values()) {
      const wantsReset = readControls(player);
      const { car, controls } = player;

      player.bothHeld = controls.gas && controls.brake ? player.bothHeld + STEP : 0;
      if (wantsReset || player.bothHeld > RESET_HOLD) {
        place(player, player.index, 0);
        player.bothHeld = 0;
        continue;
      }

      const before = track.locate(car.x, car.z, player.index);
      stepCar(car, controls, Math.abs(before.lateral) <= ROAD_HALF + 1.2, STEP);

      // 벽: 밖으로 나간 만큼 되밀고, 벽 쪽으로 향하던 속도를 없앤다.
      const here = track.locate(car.x, car.z, before.index);
      const edge = WALL_OFFSET - CAR.radius;
      if (Math.abs(here.lateral) > edge) {
        const side = Math.sign(here.lateral);
        const nx = -track.tz[here.index] * side;
        const nz = track.tx[here.index] * side;
        const over = Math.abs(here.lateral) - edge;
        car.x -= nx * over;
        car.z -= nz * over;
        const into = car.vx * nx + car.vz * nz;
        if (into > 0) {
          car.vx -= nx * into * 1.3;
          car.vz -= nz * into * 1.3;
          // 세게 박을수록 많이 느려지고, 스치듯 긁으면 거의 그대로 달린다.
          const speed = Math.hypot(car.vx, car.vz);
          const keep = speed > 0 ? Math.max(0, speed - into * .5) / speed : 0;
          car.vx *= keep;
          car.vz *= keep;
          // 벽을 밀고 있는 동안에는 차 머리를 트랙 방향으로 돌려 준다. 정면으로 박아도 끼지 않고 벽을 타고 나온다.
          const along = Math.sin(car.heading) * track.tx[here.index] + Math.cos(car.heading) * track.tz[here.index] < 0 ? -1 : 1;
          const alongWall = Math.atan2(track.tx[here.index] * along, track.tz[here.index] * along);
          car.heading = turnToward(car.heading, alongWall, 3 * STEP);
          if (into > 2) buzz(player, into);
        }
      }
      player.index = here.index;

      const lap = player.timer.update(here.index, clock);
      if (lap !== null) {
        const record = !ctx.demo && (best === null || lap < best);
        if (record) {
          best = lap;
          try {
            localStorage.setItem(BEST_KEY, String(lap));
          } catch {}
        }
        player.fields.flash.textContent = record ? `새 기록  ${lapText(lap)}` : lapText(lap);
        player.fields.flash.classList.toggle('record', record);
        player.flashUntil = clock + 3;
      }
    }

    // 차끼리 부딪히면 서로 밀어낸다.
    const list = [...players.values()];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i].car;
        const b = list[j].car;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distance = Math.hypot(dx, dz);
        if (distance >= CAR.radius * 2 || distance < 1e-6) continue;
        const nx = dx / distance;
        const nz = dz / distance;
        const push = (CAR.radius * 2 - distance) / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (closing <= 0) continue;
        a.vx -= nx * closing * .75;
        a.vz -= nz * closing * .75;
        b.vx += nx * closing * .75;
        b.vz += nz * closing * .75;
        if (closing > 2) {
          buzz(list[i], closing);
          buzz(list[j], closing);
        }
      }
    }
  }

  // ── 그리기 ───────────────────────────────────────────────

  function lapText(seconds) {
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${(seconds - minutes * 60).toFixed(2).padStart(5, '0')}`;
  }

  function turnToward(from, to, amount) {
    return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * amount;
  }

  function pose(player, dt) {
    const { car, look, camera } = player;
    look.model.position.set(car.x, 0, car.z);
    look.model.rotation.y = car.heading;
    const pace = Math.min(1, Math.abs(car.speed) / 20);
    look.body.rotation.z = car.steer * pace * .05;
    look.body.rotation.x = (player.controls.brake && car.speed > 1 ? .025 : 0) - player.controls.gas * .012;
    for (const pivot of look.steering) pivot.rotation.y = -car.steer * .42;
    for (const wheel of look.wheels) wheel.rotation.x += car.speed * dt / .36;
    look.brakeLamp.color.set(player.controls.brake ? '#ff3b30' : '#5a0f0f');

    // 카메라는 차 뒤에서 조금 늦게 따라 돈다. 핸들을 꺾은 방향이 화면에 바로 보인다.
    player.view = turnToward(player.view, car.heading, 1 - Math.exp(-5 * dt));
    const speed = Math.max(0, car.speed) / CAR.topSpeed;
    camera.position.set(car.x - Math.sin(player.view) * 8.6, 3.5, car.z - Math.cos(player.view) * 8.6);
    camera.lookAt(car.x + Math.sin(car.heading) * 5, 1.2, car.z + Math.cos(car.heading) * 5);
    camera.fov = 60 + speed * 14;
  }

  function writeHud(player) {
    const { fields, timer, car } = player;
    fields.speed.textContent = Math.round(Math.abs(car.speed) * 3.6);
    fields.time.textContent = timer.running ? lapText(timer.elapsed(clock)) : '출발선을 지나면 시작';
    fields.laps.textContent = timer.laps;
    fields.last.textContent = timer.last === null ? '–' : lapText(timer.last);
    fields.best.textContent = timer.best === null ? '–' : lapText(timer.best);
    fields.flash.hidden = clock > player.flashUntil;
    fields.name.textContent = player.arcadePlayer.name;
    fields.connection.textContent = ctx.demo ? '시연 주행' : player.input.alive ? '' : '연결을 기다려요';
  }

  const hudTimer = setInterval(() => {
    for (const player of players.values()) writeHud(player);
  }, 100);
  players.forEach(writeHud);

  function finish() {
    ctx.finish([...players.values()].map(({ id, timer }) => ({
      playerId: id,
      score: timer.best,
      detail: `${timer.laps}바퀴를 달렸어요`
    })));
  }
  const unregister = ctx.onEnd(finish);

  let previous = performance.now();
  let owed = 0;

  renderer.setAnimationLoop((now) => {
    const dt = Math.min(.1, (now - previous) / 1000);
    previous = now;
    owed += dt;
    while (owed >= STEP) {
      simulate();
      owed -= STEP;
    }

    if (!ctx.demo && [...players.values()].some((player) => player.timer.laps >= 3)) {
      finish();
      return;
    }
    const width = ctx.stage.clientWidth;
    const height = ctx.stage.clientHeight;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);

    for (const player of players.values()) pose(player, dt);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const player of players.values()) {
      const { x, y, w, h } = player.box;
      const left = Math.round(x * width);
      const bottom = Math.round((1 - y - h) * height);
      renderer.setViewport(left, bottom, Math.round(w * width), Math.round(h * height));
      renderer.setScissor(left, bottom, Math.round(w * width), Math.round(h * height));
      player.camera.aspect = (w * width) / (h * height);
      player.camera.updateProjectionMatrix();
      renderer.render(world.scene, player.camera);
    }
  });

  return {
    dispose() {
      inputEvents.abort();
      unregister();
      clearInterval(hudTimer);
      removeEventListener('resize', resize);
      renderer.setAnimationLoop(null);
      const resources = new Set();
      world.scene.traverse(({ geometry, material }) => {
        if (geometry) resources.add(geometry);
        for (const item of [].concat(material ?? [])) resources.add(item);
      });
      resources.forEach((resource) => resource.dispose());
      renderer.dispose();
      canvas.remove();
      huds.remove();
    }
  };
}
