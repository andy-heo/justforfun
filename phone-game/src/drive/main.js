// 운전 게임. 폰을 가로로 잡고 핸들처럼 돌려 조종한다. 폰마다 차 한 대와 화면 한 칸이 생긴다.

import { PerspectiveCamera, WebGLRenderer } from 'three';
import { PadInput } from '../shared/input.js';
import { LatencyWindow } from '../shared/latency.js';
import { HostLink } from '../shared/link.js';
import { BUTTON } from '../shared/protocol.js';
import { openRoom } from '../shared/room.js';
import { steerFromTilt } from '../shared/steering.js';
import { CAR, createCar, stepCar } from './car.js';
import { createTrack, LapTimer, ROAD_HALF, WALL_OFFSET } from './track.js';
import { createCarModel, createWorld } from './world.js';
import './drive.css';

const STEP = 1 / 120;
const BRAKE = BUTTON.A;
const GAS = BUTTON.B;
const KEYBOARD = 0;
const SILENT_AFTER = 500; // 폰 신호가 이만큼 끊기면 페달에서 발을 뗀 것으로 본다 (ms)
const RESET_HOLD = 1; // 두 페달을 이만큼 함께 밟으면 트랙 가운데로 되돌린다 (초)
const COLORS = ['#f2c14e', '#35c9a5', '#f0624d', '#5b8def', '#c77dff'];
const BEST_KEY = 'drive-best-lap';

const track = createTrack();
const world = createWorld(track);
const room = openRoom('drive', { href: '/lab/', label: '센서 시험 화면' });
const renderer = new WebGLRenderer({ canvas: document.querySelector('#scene'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const overview = new PerspectiveCamera(50, 1, 1, 2000);
const huds = document.querySelector('#huds');
const hudTemplate = document.querySelector('#hud');
const hint = document.querySelector('#hint');

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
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

function addPlayer(id) {
  if (players.has(id)) return;
  const slot = players.size;
  const color = COLORS[id % COLORS.length];
  const hud = hudTemplate.content.firstElementChild.cloneNode(true);
  const fields = {};
  for (const element of hud.querySelectorAll('[data-field]')) fields[element.dataset.field] = element;
  fields.name.textContent = id === KEYBOARD ? '키보드' : `폰 ${id}`;
  fields.name.style.color = color;
  huds.append(hud);

  const start = (track.size - 8 - 5 * slot) % track.size;
  const player = {
    id, hud, fields,
    input: id === KEYBOARD ? null : new PadInput(),
    look: createCarModel(color),
    camera: new PerspectiveCamera(62, 1, .5, 1400),
    timer: new LapTimer(track.size, start),
    latency: { direct: new LatencyWindow(), relay: new LatencyWindow() },
    direct: false,
    bothHeld: 0,
    buzzed: 0,
    flashUntil: 0,
    controls: { steer: 0, gas: 0, brake: 0 }
  };
  place(player, start, slot % 2 ? 3 : -3);
  world.scene.add(player.look.model);
  players.set(id, player);
  arrange();
}

function removePlayer(id) {
  const player = players.get(id);
  if (!player) return;
  players.delete(id);
  player.hud.remove();
  world.scene.remove(player.look.model);
  arrange();
}

// 화면을 참가자 수만큼 나눈다: 1명은 전체, 2명은 좌우, 3~4명은 2×2.
function arrange() {
  room.dock(players.size > 0);
  hint.hidden = players.size > 0;
  const columns = players.size > 1 ? 2 : 1;
  const rows = Math.ceil(players.size / columns);
  [...players.values()].sort((a, b) => a.id - b.id).forEach((player, order) => {
    player.box = { x: (order % columns) / columns, y: Math.floor(order / columns) / rows, w: 1 / columns, h: 1 / rows };
    Object.assign(player.hud.style, {
      left: `${player.box.x * 100}%`,
      top: `${player.box.y * 100}%`,
      width: `${player.box.w * 100}%`,
      height: `${player.box.h * 100}%`
    });
  });
}

const link = new HostLink(room.room, {
  status: room.status,
  join: addPlayer,
  leave: removePlayer,
  state(id, message) {
    players.get(id)?.input.accept(message);
  },
  latency(id, path, roundTrip) {
    players.get(id)?.latency[path].add(roundTrip);
  },
  path(id, direct) {
    const player = players.get(id);
    if (!player) return;
    player.direct = direct;
    player.latency.direct.clear();
    player.latency.relay.clear();
  }
});

// 폰 없이 시험할 때: 방향키나 WASD를 누르면 키보드 차가 생긴다. R은 트랙 가운데로 되돌리기.
addEventListener('keydown', (event) => {
  if (!/^(Arrow(Up|Down|Left|Right)|Key[WASDR])$/.test(event.code)) return;
  event.preventDefault();
  keys.add(event.code);
  addPlayer(KEYBOARD);
});
addEventListener('keyup', (event) => keys.delete(event.code));
addEventListener('blur', () => keys.clear());

const held = (...codes) => (codes.some((code) => keys.has(code)) ? 1 : 0);

function readControls(player, now) {
  const controls = player.controls;
  if (!player.input) {
    controls.steer = held('ArrowRight', 'KeyD') - held('ArrowLeft', 'KeyA');
    controls.gas = held('ArrowUp', 'KeyW');
    controls.brake = held('ArrowDown', 'KeyS');
    return held('KeyR') === 1;
  }
  const { state, buttons, seen } = player.input;
  const alive = now - seen < SILENT_AFTER;
  controls.steer = alive && state?.o ? steerFromTilt(state.o[1], state.o[2]) : 0;
  controls.gas = alive && buttons & GAS ? 1 : 0;
  controls.brake = alive && buttons & BRAKE ? 1 : 0;
  return false;
}

// ── 한 걸음 ──────────────────────────────────────────────

function buzz(player, strength) {
  if (!player.input || clock - player.buzzed < .25) return;
  player.buzzed = clock;
  link.send(player.id, { t: 'buzz', ms: Math.round(Math.min(120, 20 + strength * 6)) });
}

function simulate(now) {
  clock += STEP;
  for (const player of players.values()) {
    const wantsReset = readControls(player, now);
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
      const record = best === null || lap < best;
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
  const { fields, timer, car, latency } = player;
  fields.speed.textContent = Math.round(Math.abs(car.speed) * 3.6);
  fields.time.textContent = timer.running ? lapText(timer.elapsed(clock)) : '출발선을 지나면 시작';
  fields.laps.textContent = timer.laps;
  fields.last.textContent = timer.last === null ? '–' : lapText(timer.last);
  fields.best.textContent = best === null ? '–' : lapText(best);
  fields.flash.hidden = clock > player.flashUntil;
  if (!player.input) {
    fields.path.hidden = true;
    fields.latency.textContent = '방향키로 운전 · R 되돌리기';
    return;
  }
  const delay = (player.direct ? latency.direct : latency.relay).average;
  fields.path.textContent = player.direct ? '직접 연결' : '중계 서버';
  fields.path.classList.toggle('direct', player.direct);
  fields.latency.textContent = delay === null ? '' : `${delay < 10 ? delay.toFixed(1) : Math.round(delay)} ms`;
}

setInterval(() => {
  for (const player of players.values()) writeHud(player);
}, 100);

let previous = performance.now();
let owed = 0;

renderer.setAnimationLoop((now) => {
  const dt = Math.min(.1, (now - previous) / 1000);
  previous = now;
  owed += dt;
  while (owed >= STEP) {
    simulate(now);
    owed -= STEP;
  }

  const width = innerWidth;
  const height = innerHeight;
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, width, height);

  if (!players.size) {
    // 아무도 없을 때는 서킷 전체를 천천히 돌며 보여 준다.
    const angle = now / 9000;
    const [cx, cz] = world.centre;
    overview.position.set(cx + Math.cos(angle) * world.span * .75, world.span * .45, cz + Math.sin(angle) * world.span * .75);
    overview.lookAt(cx, 0, cz);
    overview.aspect = width / height;
    overview.updateProjectionMatrix();
    renderer.render(world.scene, overview);
    return;
  }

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
