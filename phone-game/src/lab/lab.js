// 센서 시험 화면. 폰을 기울이면 폰 모형이 따라 움직이고, 지연과 센서 값이 숫자로 보인다.

import {
  BoxGeometry,
  Color,
  DirectionalLight,
  GridHelper,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PadInput } from '../shared/input.js';
import { LatencyWindow } from '../shared/latency.js';
import { HostLink } from '../shared/link.js';
import { deviceQuaternion } from '../shared/orientation.js';
import { BUTTON } from '../shared/protocol.js';
import { openRoom } from '../shared/room.js';
import './lab.css';

const SILENT_AFTER = 1500;
const SPACING = 1.5;

const cards = document.querySelector('#pads');
const cardTemplate = document.querySelector('#pad-card');
const room = openRoom('lab', { href: '/', label: '운전 게임으로 가기' });

// ── 3D 장면 ──────────────────────────────────────────────

const renderer = new WebGLRenderer({ canvas: document.querySelector('#scene'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new Scene();
scene.background = new Color('#0e1118');
const camera = new PerspectiveCamera(38, 1, .1, 50);
camera.position.set(0, 1.5, 4.6);
camera.lookAt(0, -.1, 0);

scene.add(new HemisphereLight('#dfe8ff', '#1a1e2a', 1.6));
const sun = new DirectionalLight('#ffffff', 2.2);
sun.position.set(2, 4, 3);
scene.add(sun);
const grid = new GridHelper(16, 32, '#2b3550', '#1a2030');
grid.position.y = -1.3;
scene.add(grid);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const bodyGeometry = new RoundedBoxGeometry(.76, 1.56, .1, 4, .05);
const screenGeometry = new PlaneGeometry(.66, 1.44);
const earGeometry = new PlaneGeometry(.2, .035);
const keyGeometry = new PlaneGeometry(.26, .2);
const lensGeometry = new BoxGeometry(.24, .24, .03);
const bodyMaterial = new MeshStandardMaterial({ color: '#39445c', roughness: .45, metalness: .35 });
const lensMaterial = new MeshStandardMaterial({ color: '#11151f', roughness: .3, metalness: .6 });
const idleKey = new Color('#1d2738');
const keyColors = { [BUTTON.A]: new Color('#7cf5c4'), [BUTTON.B]: new Color('#ffb454') };

// 모델은 폰과 같은 좌표로 만든다: x 오른쪽, y 위쪽, z 화면 바깥.
function createPhone() {
  const phone = new Group();
  phone.add(new Mesh(bodyGeometry, bodyMaterial));

  const screen = new Mesh(screenGeometry, new MeshBasicMaterial({ color: '#0c1220' }));
  screen.position.z = .051;
  const ear = new Mesh(earGeometry, new MeshBasicMaterial({ color: '#7cf5c4' }));
  ear.position.set(0, .64, .052);
  const lens = new Mesh(lensGeometry, lensMaterial);
  lens.position.set(-.2, .56, -.06);
  phone.add(screen, ear, lens);

  const keys = {};
  for (const [bit, x] of [[BUTTON.A, -.16], [BUTTON.B, .16]]) {
    const key = new Mesh(keyGeometry, new MeshBasicMaterial({ color: idleKey }));
    key.position.set(x, -.52, .052);
    keys[bit] = key;
    phone.add(key);
  }
  return { phone, keys };
}

// ── 연결된 폰 ────────────────────────────────────────────

const pads = new Map();

function layout() {
  room.dock(pads.size > 0);
  let index = 0;
  for (const id of [...pads.keys()].sort((a, b) => a - b)) {
    pads.get(id).phone.position.x = (index++ - (pads.size - 1) / 2) * SPACING;
  }
}

function addPad(id) {
  const card = cardTemplate.content.firstElementChild.cloneNode(true);
  const fields = {};
  for (const element of card.querySelectorAll('[data-field]')) fields[element.dataset.field] = element;
  fields.name.textContent = `폰 ${id}`;
  cards.append(card);

  const { phone, keys } = createPhone();
  scene.add(phone);
  pads.set(id, {
    id, phone, keys, card, fields,
    relayRow: card.querySelector('[data-row="relay"]'),
    input: new PadInput(),
    yaw: null,
    rate: 0,
    direct: false,
    latency: { direct: new LatencyWindow(), relay: new LatencyWindow() }
  });
  layout();
}

function removePad(id) {
  const pad = pads.get(id);
  if (!pad) return;
  pads.delete(id);
  pad.card.remove();
  scene.remove(pad.phone);
  for (const child of pad.phone.children) if (child.material.isMeshBasicMaterial) child.material.dispose();
  layout();
}

new HostLink(room.room, {
  status: room.status,
  join: addPad,
  leave: removePad,
  state(id, message) {
    const pad = pads.get(id);
    const pressed = pad?.input.accept(message);
    if (pressed == null || !message.o) return;
    // 좌우 회전값은 기준이 없어서, 처음 값과 "가운데 맞춤"을 누른 순간의 값을 정면으로 삼는다.
    if (pad.yaw === null || pressed & BUTTON.CENTER) pad.yaw = message.o[0];
  },
  latency(id, path, roundTrip) {
    pads.get(id)?.latency[path].add(roundTrip);
  },
  path(id, direct) {
    const pad = pads.get(id);
    if (!pad) return;
    pad.direct = direct;
    // 연결을 맺는 동안에는 브라우저가 잠깐 멈춰서 측정값이 튄다. 길이 바뀌면 새로 잰다.
    pad.latency.direct.clear();
    pad.latency.relay.clear();
  }
});

// ── 화면 갱신 ────────────────────────────────────────────

const milliseconds = (value) => (value === null ? '측정 중' : `${value < 10 ? value.toFixed(1) : Math.round(value)} ms`);
const degrees = (values) => values.map((value) => `${Math.round(value)}°`).join('  ');

function updateCards() {
  const now = performance.now();
  for (const pad of pads.values()) {
    const { fields, latency, input } = pad;
    const active = pad.direct ? latency.direct : latency.relay;
    pad.card.classList.toggle('silent', now - input.seen > SILENT_AFTER);
    fields.path.textContent = pad.direct ? '직접 연결' : '중계 서버';
    fields.path.classList.toggle('direct', pad.direct);
    fields.latency.textContent = milliseconds(active.average);
    if (active.worst !== null) {
      const worst = document.createElement('small');
      worst.textContent = `최대 ${milliseconds(active.worst)}`;
      fields.latency.append(worst);
    }
    pad.relayRow.hidden = !pad.direct;
    fields.relay.textContent = milliseconds(latency.relay.average);
    fields.rate.textContent = `${pad.rate}회/초`;
    fields.tilt.textContent = input.state?.o ? degrees(input.state.o) : '센서 값 없음';
    fields.accel.textContent = input.state?.a ? input.state.a.map((value) => value.toFixed(1)).join('  ') : '없음';
  }
}

setInterval(updateCards, 250);
setInterval(() => {
  for (const pad of pads.values()) {
    pad.rate = pad.input.received;
    pad.input.received = 0;
  }
}, 1000);

renderer.setAnimationLoop(() => {
  for (const pad of pads.values()) {
    const orientation = pad.input.state?.o;
    if (orientation) deviceQuaternion(pad.phone.quaternion, orientation[0], orientation[1], orientation[2], pad.yaw);
    for (const bit of [BUTTON.A, BUTTON.B]) {
      pad.keys[bit].material.color.copy(pad.input.buttons & bit ? keyColors[bit] : idleKey);
    }
  }
  renderer.render(scene, camera);
});
