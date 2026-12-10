import { PadLink } from '../shared/link.js';
import { BUTTON, encodeState, isRoomCode, normalizeRoomCode } from '../shared/protocol.js';
import { readNickname, playerName } from '../platform/player-name.js';
import { PhoneCheck } from '../platform/phone-check.js';
import { ShakeDetector } from '../platform/sensors.js';
import { hasJoinedRoom, ignoreLabVisit, nextPageEpoch, padHref, rememberJoinedRoom } from '../platform/room-navigation.js';
import { playerColors } from '../platform/ui.js';
import '../shared/room.css';
import '../platform/shell.css';
import './sensors.css';
import '../platform/phone-check.css';

const SEND_GAP = 14; // 초당 약 70회까지만 보낸다
const HEARTBEAT = 100; // 센서가 없어도 버튼과 연결 상태가 전해지도록 보내는 최소 주기

const query = new URLSearchParams(location.search);
const simulated = query.has('sim');
const inApp = navigator.userAgent.match(/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i)?.[0];

const setup = document.querySelector('#setup');
const play = document.querySelector('#play');
const start = document.querySelector('#start');
const roomInput = document.querySelector('#room-input');
const warning = document.querySelector('#warning');
const status = document.querySelector('#status');
const player = document.querySelector('#player');
const tilt = document.querySelector('#tilt');
const rate = document.querySelector('#rate');
const trouble = document.querySelector('#trouble');
const back = document.querySelector('#pad-back');

let room = normalizeRoomCode(query.get('r'));
let labVisit;
let labSlot;
let user = null;
const nickname = readNickname();
const epoch = nextPageEpoch();
function updateBack() {
  back.href = padHref('/pad/', room, simulated);
}
updateBack();
back.addEventListener('click', () => ignoreLabVisit(room, labVisit));
if (isRoomCode(room)) {
  document.querySelector('#room').textContent = room;
} else {
  document.querySelector('#room-line').hidden = true;
  document.querySelector('#room-entry').hidden = false;
  start.disabled = true;
  roomInput.addEventListener('input', () => {
    room = normalizeRoomCode(roomInput.value);
    start.disabled = !isRoomCode(room);
    updateBack();
  });
}

if (!isSecureContext) {
  warning.textContent = '이 주소는 https가 아니라서 센서를 쓸 수 없어요. https 주소로 열어 주세요.';
  warning.hidden = false;
} else if (inApp) {
  warning.textContent = '앱 안의 브라우저로 열렸어요. 센서가 안 되면 메뉴에서 "다른 브라우저로 열기"를 눌러 Safari나 Chrome에서 열어 주세요.';
  warning.hidden = false;
}

// ── 센서 ─────────────────────────────────────────────────

const sensors = { o: null, a: null, r: null };
const check = new PhoneCheck();
const detector = new ShakeDetector();
const checklist = document.querySelector('#phone-check');
const verdict = document.querySelector('#phone-check-result');
let simShakes = 0;
let buttons = 0;
let order = 0;
let lastSent = 0;
let sensorEvents = 0;
let link = null;

function push(force) {
  const now = performance.now();
  if (!link || (!force && now - lastSent < SEND_GAP)) return;
  lastSent = now;
  const shakes = simulated ? simShakes : detector.count;
  check.observe(sensors.o, shakes, Boolean(buttons & BUTTON.A));
  if (check.display(checklist)) verdict.textContent = '세 동작을 확인했어요. 게임할 준비가 됐어요!';
  link.send(encodeState(++order, sensors, buttons, [], shakes & 65535, epoch));
}

// 아이폰은 사용자가 누른 순간에만 센서 허용을 물어볼 수 있다. 안드로이드는 묻지 않고 바로 된다.
async function allowSensors() {
  if (!isSecureContext) return 'insecure';
  if (typeof DeviceOrientationEvent === 'undefined') return 'unsupported';
  const askers = [DeviceOrientationEvent, window.DeviceMotionEvent]
    .filter((type) => typeof type?.requestPermission === 'function');
  try {
    const answers = await Promise.all(askers.map((type) => type.requestPermission()));
    return answers.every((answer) => answer === 'granted') ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

function listenSensors() {
  addEventListener('deviceorientation', (event) => {
    if (![event.beta, event.gamma].every(Number.isFinite)) return;
    sensors.o = [event.alpha ?? 0, event.beta, event.gamma];
    sensorEvents++;
    push(false);
  });
  addEventListener('devicemotion', (event) => {
    const gravity = event.accelerationIncludingGravity;
    const spin = event.rotationRate;
    if (gravity && [gravity.x, gravity.y, gravity.z].every(Number.isFinite)) {
      sensors.a = [gravity.x, gravity.y, gravity.z];
      detector.update(sensors.a, performance.now());
    }
    if (spin && [spin.alpha, spin.beta, spin.gamma].every(Number.isFinite)) sensors.r = [spin.alpha, spin.beta, spin.gamma];
  });
}

// 센서가 없는 컴퓨터에서 시험하는 용도.
// 센서 시험: 네모 안을 끌면 기울기가, 슬라이더를 밀면 좌우 회전이 바뀐다.
function simulateSensors() {
  const area = document.querySelector('#sim-area');
  const dot = document.querySelector('#sim-dot');
  const turn = document.querySelector('#sim-turn');
  document.querySelector('#sim').hidden = false;
  sensors.o = [0, 90, 0];

  const drag = (event) => {
    if (!area.hasPointerCapture(event.pointerId)) return;
    const box = area.getBoundingClientRect();
    const x = Math.min(1, Math.max(-1, (event.clientX - box.left) / box.width * 2 - 1));
    const y = Math.min(1, Math.max(-1, (event.clientY - box.top) / box.height * 2 - 1));
    sensors.o[2] = x * 80;
    sensors.o[1] = 90 + y * 80;
    dot.style.left = `${(x + 1) * 50}%`;
    dot.style.top = `${(y + 1) * 50}%`;
  };
  area.addEventListener('pointerdown', (event) => {
    area.setPointerCapture(event.pointerId);
    drag(event);
  });
  area.addEventListener('pointermove', drag);
  turn.addEventListener('input', () => {
    sensors.o[0] = Number(turn.value);
  });
  document.querySelector('#sim-shake').addEventListener('click', () => { simShakes++; push(true); });
  setInterval(() => {
    sensorEvents++;
    push(false);
  }, 1000 / 60);
}

// ── 화면 유지와 방향 고정 ────────────────────────────────

async function keepAwake() {
  try {
    await navigator.wakeLock?.request('screen');
  } catch {}
}

// 안드로이드에서는 센서 시험 화면을 세로로 고정해요.
async function lockScreen() {
  try {
    await document.documentElement.requestFullscreen?.();
    await screen.orientation?.lock?.('portrait');
  } catch {}
}

// ── 버튼 ─────────────────────────────────────────────────

function listenButtons() {
  for (const key of document.querySelectorAll('[data-button]')) {
    const bit = BUTTON[key.dataset.button];
    const set = (down) => {
      buttons = down ? buttons | bit : buttons & ~bit;
      key.classList.toggle('down', down);
      push(true);
    };
    key.addEventListener('pointerdown', (event) => {
      set(true);
      navigator.vibrate?.(12);
      key.setPointerCapture(event.pointerId);
    });
    key.addEventListener('pointerup', () => set(false));
    key.addEventListener('pointercancel', () => set(false));
    key.addEventListener('contextmenu', (event) => event.preventDefault());
  }
}

// ── 상태 표시 ────────────────────────────────────────────

function showStatus({ relay, direct, id, host, fatal }) {
  let text = '연결 중…';
  if (fatal === 'full') text = '방이 가득 찼어요';
  else if (fatal === 'replaced') text = '다른 탭에서 같은 컨트롤러가 열렸어요';
  else if (direct) text = '연결됨 · 직접 연결';
  else if (relay && host) text = '연결됨 · 중계 서버';
  else if (relay) text = '컴퓨터에서 게임 화면을 기다리는 중';
  status.textContent = text;
  status.classList.toggle('ready', direct || (relay && host));
  showPlayer(id);
}

function showPlayer(id) {
  const slot = labSlot ?? id;
  player.textContent = slot ? playerName(nickname, user, slot) : '';
  player.style.setProperty('--player-color', playerColors[slot - 1] ?? 'transparent');
}

function sayReady() {
  link.sendReliable({ t: 'event', event: { type: 'ready', tab: link.tabId, nickname } });
}

function fromGame(message) {
  if (message.t === 'welcome') user = message.user ?? null;
  if (message.t === 'welcome' || message.t === 'host' && message.on) sayReady();
  if (message.t === 'room-mode' && message.mode === 'lab') {
    labVisit = message.visit;
    labSlot = message.slot;
    showPlayer(link.status.id);
  }
  if (message.t === 'scene') location.replace(padHref('/pad/', room, simulated));
  if (message.t === 'buzz' && Number.isFinite(message.ms)) navigator.vibrate?.(Math.min(200, Math.max(0, message.ms)));
}

function explainSilence(permission) {
  const reasons = {
    insecure: 'https 주소가 아니라서 센서를 쓸 수 없어요.',
    denied: '센서 사용이 허용되지 않았어요. 브라우저에서 센서 사용을 허용해 주세요.',
    unsupported: '이 브라우저는 기울기 센서를 지원하지 않아요.'
  };
  const reason = reasons[permission]
    ?? (inApp
      ? '센서 값이 오지 않아요. 앱 안의 브라우저가 막았을 수 있으니 Safari나 Chrome에서 열어 주세요.'
      : '센서 값이 오지 않아요. 이 기기에 기울기 센서가 없을 수 있어요.');
  const simulate = new URL(location.href);
  simulate.searchParams.set('r', room);
  simulate.searchParams.set('sim', '1');
  trouble.textContent = `${reason} `;
  const anchor = document.createElement('a');
  anchor.href = simulate.href;
  anchor.textContent = '센서 없이 시험하기';
  trouble.append(anchor);
  trouble.hidden = false;
}

function watchSensors(permission) {
  setTimeout(() => {
    if (!sensorEvents) explainSilence(permission);
  }, 2000);
  setInterval(() => {
    if (!sensors.o) return;
    const [alpha, beta, gamma] = sensors.o;
    tilt.textContent = `회전 ${Math.round(alpha)}°  앞뒤 ${Math.round(beta)}°  좌우 ${Math.round(gamma)}°`;
    trouble.hidden = true;
  }, 200);
  setInterval(() => {
    rate.textContent = `센서 ${sensorEvents}회/초`;
    sensorEvents = 0;
  }, 1000);
}

// ── 시작 ─────────────────────────────────────────────────

function connect(permission) {
  rememberJoinedRoom(room);
  history.replaceState(null, '', padHref('/pad/sensors.html', room, simulated));
  setup.hidden = true;
  play.hidden = false;
  link = new PadLink(room, { onStatus: showStatus, onMessage: fromGame });
  if (simulated) simulateSensors();
  else listenSensors();
  listenButtons();
  watchSensors(permission);
  setInterval(() => {
    if (performance.now() - lastSent > HEARTBEAT) push(true);
  }, HEARTBEAT);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      keepAwake();
      sayReady();
    }
  });
}

start.addEventListener('click', async () => {
  start.disabled = true;
  // 아이폰에서 센서 허용은 버튼을 누른 순간에 물어봐요.
  const asking = simulated ? Promise.resolve('simulated') : allowSensors();
  if (!simulated) lockScreen();
  keepAwake();
  connect(await asking);
});

if (hasJoinedRoom(room)) {
  keepAwake();
  connect();
}
