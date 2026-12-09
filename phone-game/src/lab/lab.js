// 폰을 기울이거나 버튼을 누르면 컴퓨터에서도 같은 움직임을 볼 수 있어요.

import {
  BoxGeometry, Color, DirectionalLight, GridHelper, Group, HemisphereLight,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, PlaneGeometry,
  Scene, WebGLRenderer
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PadInput } from '../shared/input.js';
import { LatencyWindow, linkQuality } from '../shared/latency.js';
import { HostLink } from '../shared/link.js';
import { deviceQuaternion } from '../shared/orientation.js';
import { fullscreenControls } from '../platform/fullscreen.js';
import { BUTTON, makeRoomCode } from '../shared/protocol.js';
import { hostRoom, roomQr } from '../shared/room.js';
import { cleanNickname, playerName } from '../platform/player-name.js';
import { hostHref, padHref } from '../platform/room-navigation.js';
import { isPadTab, roomSlots } from '../platform/room-slots.js';
import { playerColors } from '../platform/ui.js';
import '../shared/room.css';
import '../platform/shell.css';
import './lab.css';

const SPACING = 1.46;
const cards = document.querySelector('#pads');
const cardTemplate = document.querySelector('#pad-card');
const visual = document.querySelector('.lab-visual');
const waiting = document.querySelector('#lab-waiting');
const connection = document.querySelector('#lab-status');
const back = document.querySelector('#arcade-back');
const fullscreen = fullscreenControls();
back.after(fullscreen.control('lab-fullscreen'));
const room = hostRoom();
const slots = roomSlots(room);
const visit = makeRoomCode() + makeRoomCode();
back.href = hostHref('/', room);
document.querySelector('#room').textContent = room;
const qr = document.querySelector('#lab-qr');
qr.href = padHref('/pad/sensors.html', room);
qr.innerHTML = roomQr(qr.href);
document.addEventListener('keydown', (event) => {
  if (fullscreen.handle(event)) return;
  if (event.key === 'Escape') location.assign(back.href);
});

const canvas = document.querySelector('#scene');
let renderer;
try {
  renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
} catch {
  canvas.hidden = true;
  document.querySelector('#lab-3d-unavailable').hidden = false;
}

const scene = new Scene();
const camera = new OrthographicCamera(-1, 1, 1, -1, .1, 50);
camera.position.set(0, .55, 5.2);
camera.lookAt(0, 0, 0);

scene.add(new HemisphereLight('#dfe8ff', '#1a1e2a', 1.7));
const sun = new DirectionalLight('#ffffff', 2.2);
sun.position.set(2, 4, 3);
scene.add(sun);
const grid = new GridHelper(14, 28, '#456779', '#284152');
grid.position.y = -1.04;
scene.add(grid);

const pads = new Map();

function resize() {
  const { clientWidth: width, clientHeight: height } = visual;
  if (!width || !height) return;
  const aspect = width / height;
  const neededWidth = Math.max(0, pads.size - 1) * SPACING + 1.26;
  const half = Math.max(1.08, neededWidth / aspect / 2);
  Object.assign(camera, { left: -half * aspect, right: half * aspect, top: half, bottom: -half });
  camera.updateProjectionMatrix();
  renderer?.setSize(width, height, false);
}

new ResizeObserver(resize).observe(visual);

const bodyGeometry = new RoundedBoxGeometry(.76, 1.56, .1, 4, .05);
const screenGeometry = new PlaneGeometry(.66, 1.44);
const earGeometry = new PlaneGeometry(.2, .035);
const keyGeometry = new PlaneGeometry(.26, .2);
const lensGeometry = new BoxGeometry(.24, .24, .03);
const lensMaterial = new MeshStandardMaterial({ color: '#11151f', roughness: .3, metalness: .6 });
const idleKey = new Color('#1d2738');
const keyColors = { [BUTTON.A]: new Color('#7cf5c4'), [BUTTON.B]: new Color('#ffb454') };

// 모델은 폰과 같은 좌표로 만든다: x 오른쪽, y 위쪽, z 화면 바깥.
function createPhone(color) {
  const bodyMaterial = new MeshStandardMaterial({ color, roughness: .48, metalness: .35 });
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


function layout() {
  const sorted = [...pads.values()].sort((a, b) => (a.slot ?? a.id) - (b.slot ?? b.id));
  sorted.forEach(({ phone, card }, index) => {
    phone.position.x = (index - (pads.size - 1) / 2) * SPACING;
    card.style.order = index;
  });
  waiting.hidden = pads.size > 0 || !renderer;
  resize();
}

function identifyCard(pad) {
  const slot = pad.slot ?? pad.id;
  const color = playerColors[slot - 1];
  const name = playerName(pad.nickname, pad.user, slot);
  pad.fields.slot.textContent = `P${slot}`;
  pad.fields.name.textContent = name === `P${slot}` ? '' : name;
  pad.card.style.setProperty('--player-color', color);
  pad.phone.children[0].material.color.set(color);
}

function addPad(id, user) {
  const card = cardTemplate.content.firstElementChild.cloneNode(true);
  const fields = Object.fromEntries([...card.querySelectorAll('[data-field]')].map((node) => [node.dataset.field, node]));
  cards.append(card);

  const { phone, keys } = createPhone(playerColors[id - 1]);
  scene.add(phone);
  const pad = {
    id, slot: null, user, nickname: '', phone, keys, card, fields,
    relayRow: card.querySelector('[data-row="relay"]'),
    input: new PadInput(), yaw: null, rate: null, direct: false,
    latency: { direct: new LatencyWindow(), relay: new LatencyWindow() }
  };
  pads.set(id, pad);
  identifyCard(pad);
  layout();
  tellLab(id);
}

function removePad(id) {
  const pad = pads.get(id);
  if (!pad) return;
  pads.delete(id);
  pad.card.remove();
  scene.remove(pad.phone);
  for (const child of pad.phone.children) {
    if (child.material !== lensMaterial) child.material.dispose();
  }
  layout();
}

function tellLab(id) {
  link.send(id, { t: 'room-mode', mode: 'lab', visit, slot: pads.get(id)?.slot });
}

const link = new HostLink(room, {
  status({ relay, fatal }) {
    connection.textContent = fatal === 'replaced' ? '다른 창에서 이 방을 열었어요.'
      : relay ? '폰을 연결할 수 있어요' : '방에 다시 연결하는 중이에요…';
  },
  join: addPad,
  leave: removePad,
  user(id, user) {
    const pad = pads.get(id);
    if (!pad) return;
    pad.user = user;
    identifyCard(pad);
  },
  state(id, message) {
    const pad = pads.get(id);
    const pressed = pad?.input.accept(message);
    if (pressed == null || !message.o) return;
    if (pad.yaw === null || pressed & BUTTON.CENTER) pad.yaw = message.o[0];
  },
  event(id, event) {
    if (event?.type !== 'ready' || !isPadTab(event.tab)) return;
    const pad = pads.get(id);
    if (pad) {
      const occupied = new Set([...pads.values()].filter((other) => other !== pad).map((other) => other.slot));
      pad.slot = slots.assign(event.tab, pad.slot ?? id, occupied);
      slots.remember(event.tab, pad.slot);
      pad.nickname = cleanNickname(event.nickname);
      identifyCard(pad);
      layout();
    }
    tellLab(id);
  },
  latency(id, path, roundTrip) {
    pads.get(id)?.latency[path].add(roundTrip);
  },
  path(id, direct) {
    const pad = pads.get(id);
    if (!pad) return;
    pad.direct = direct;
    pad.latency.direct.clear();
    pad.latency.relay.clear();
  }
});

const delayNumber = (value) => value === null ? '–' : value < 10 ? value.toFixed(1) : String(Math.round(value));
const delayText = (value) => value === null ? '측정 중이에요' : `${delayNumber(value)} ms`;
const values = (vector, digits, unit) => vector?.map((value) => `${value.toFixed(digits)}${unit}`).join('  ') ?? '–';

function updateCards() {
  for (const pad of pads.values()) {
    const { card, fields, latency, input } = pad;
    const active = pad.direct ? latency.direct : latency.relay;
    const sensor = input.alive ? input.state : null;
    const health = !sensor || !(sensor.o || sensor.a || sensor.r) ? 'missing'
      : linkQuality(active.average, pad.rate) === 'poor' ? 'slow' : 'good';
    const verdict = { missing: '센서 값이 없어요', slow: '느려요', good: '잘 돼요' }[health];
    card.dataset.health = health;
    if (fields.verdict.textContent !== verdict) fields.verdict.textContent = verdict;
    fields.path.textContent = pad.direct ? '직접 연결' : '중계 서버';
    fields.latency.textContent = delayNumber(active.average);
    fields.worst.textContent = delayText(active.worst);
    pad.relayRow.hidden = !pad.direct;
    fields.relay.textContent = delayText(latency.relay.average);
    fields.rate.textContent = pad.rate ?? '–';
    fields.tilt.textContent = values(sensor?.o, 0, '°');
    fields.accel.textContent = values(sensor?.a, 1, '');
    fields.spin.textContent = values(sensor?.r, 1, '');
  }
}

setInterval(updateCards, 250);
let lastRate = performance.now();
setInterval(() => {
  const now = performance.now();
  for (const pad of pads.values()) {
    pad.rate = Math.round(pad.input.received * 1000 / (now - lastRate));
    pad.input.received = 0;
  }
  lastRate = now;
}, 1000);

layout();
renderer?.setAnimationLoop(() => {
  for (const pad of pads.values()) {
    const orientation = pad.input.state?.o;
    if (orientation) deviceQuaternion(pad.phone.quaternion, orientation[0], orientation[1], orientation[2], pad.yaw);
    for (const bit of [BUTTON.A, BUTTON.B]) {
      pad.keys[bit].material.color.copy(pad.input.buttons & bit ? keyColors[bit] : idleKey);
    }
  }
  renderer.render(scene, camera);
});
