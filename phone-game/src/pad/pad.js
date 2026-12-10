import { PadLink } from '../shared/link.js';
import { linkReportMs, reportSilenceMs } from '../shared/link-health.js';
import { encodeState, isRoomCode, isValues, normalizeRoomCode } from '../shared/protocol.js';
import { holdSide } from '../shared/steering.js';
import { coverFor, games, importPad } from '../platform/catalog.js';
import { CalibrationStep, poseText, stepText } from '../platform/calibration.js';
import { mascot } from '../platform/brand.js';
import { controlHint, coverImage, gameBanner, gameBlurb, presentedRoles, sceneArt, tagsFor } from '../platform/game-presentation.js';
import { guide, updateGuide } from '../platform/guide.js';
import { calibrationDemo, shakePeriod } from '../platform/guide-motion.js';
import { activityCard, optionGrid, playerMarker, roleGrid, rosterGrid, sameNames } from '../platform/lobby-ui.js';
import { linkBadge, linkDetails, renderLinkBadge, showLinkNotice } from '../platform/link-ui.js';
import { cleanNickname, nicknameLimit, readNickname, saveNickname } from '../platform/player-name.js';
import { avatarIcon, avatarLabel, avatars, randomName, validAvatar } from '../platform/player-avatar.js';
import { parTone, scoreStandingText, scoreText } from '../platform/record-format.js';
import { rematchRequestText } from '../platform/rematch.js';
import { recordsPopup } from '../platform/record-dashboard.js';
import { guestRecordNotice, recordsButton, saveGuestRecord } from '../platform/records.js';
import { comparePersonalBest, partialResult, rankText, soloScoredResult } from '../platform/room-history.js';
import { addTeamVerdict } from '../platform/team-result.js';
import { buildReloading, watchBuild } from '../platform/build-recovery.js';
import { hasJoinedRoom, nextPageEpoch, padHref, rememberJoinedRoom, shouldFollowLab } from '../platform/room-navigation.js';
import { ShakeDetector } from '../platform/sensors.js';
import { button, element, loginLink, serverWaiting } from '../platform/ui.js';
import '../shared/room.css';
import '../platform/shell.css';
import '../platform/party-ui.css';
import '../platform/guide.css';
import './pad.css';

const query = new URLSearchParams(location.search);
if (query.get('g') === 'lab') location.replace('./sensors.html' + location.search);

const simulated = query.get('sim') === '1';
const records = recordsPopup({ roomRounds: () => scene?.roomRounds });
document.body.toggleAttribute('data-sim', simulated);
const content = document.querySelector('#pad-content');
const padShell = document.querySelector('#pad-shell');
const status = document.querySelector('#pad-status');
const identity = document.querySelector('#pad-player');
const padBar = identity.parentElement;
const linkNotice = document.querySelector('#pad-link-notice');
const signalBadge = linkBadge();
const playSignal = element('span', 'pad-play-signal');
playSignal.hidden = true;
playSignal.setAttribute('role', 'status');
const roomLabel = element('span', 'pad-link-room');
const signalDetails = element('p', 'pixel-panel pad-link-number');
signalDetails.id = 'pad-link-number';
signalDetails.hidden = true;
const signalToggle = button('', () => {
  if (content.dataset.scene === 'play' && ['full', 'replaced'].includes(noticeKind)) {
    location.reload();
    return;
  }
  signalDetails.hidden = !signalDetails.hidden;
  if (!signalDetails.hidden) signalDetails.textContent = linkDetails(phoneQuality);
  signalToggle.setAttribute('aria-expanded', String(!signalDetails.hidden));
}, 'pad-link-toggle pixel-button');
signalToggle.setAttribute('aria-controls', signalDetails.id);
signalToggle.setAttribute('aria-expanded', 'false');
signalToggle.append(signalBadge, playSignal, roomLabel);
status.append(signalToggle, signalDetails);
let nickname = readNickname();
let avatar;
try { avatar = localStorage.getItem('quest-avatar'); } catch {}
if (!validAvatar(avatar)) avatar = null;
let noticeKind = '';
let noticeTimer;
let celebratedRun;
const nicknameForm = element('form', 'panel nickname-form');
const nicknameInput = element('input');
const nicknameLabel = element('label', '', '별명');
Object.assign(nicknameInput, { type: 'text', value: nickname, placeholder: `${nicknameLimit}자까지 입력해요`, autocomplete: 'off', autocapitalize: 'off' });
nicknameLabel.append(nicknameInput);
const nicknameSave = element('button', '', '저장');
nicknameSave.type = 'submit';
const nicknameWarning = element('div', 'nickname-warning');
nicknameWarning.setAttribute('role', 'status');
nicknameForm.append(nicknameLabel, nicknameSave, nicknameWarning);
nicknameForm.hidden = true;
content.after(nicknameForm);
const optionAlert = element('div', 'pad-option-alert');
optionAlert.setAttribute('role', 'status');
optionAlert.hidden = true;
document.body.append(optionAlert);
let optionAlertTimer;
const detector = new ShakeDetector();
const packet = { o: null, a: null, r: null };
const sensors = {
  get orientation() { return packet.o; },
  get motion() { return packet.a; },
  get shakes() { return detector.count; }
};
let values = [];
let buttons = 0;
let sequence = 0;
let lastSent = -Infinity;
const epoch = nextPageEpoch();
let room = normalizeRoomCode(query.get('r'));
const recovered = watchBuild(() => ({ room }));
let link;
let scene;
let game;
let lifecycle = 0;
let roomMessage = null;
let bestAccount = null;
const resultUpdates = new Map();
let padInstance;
let padListeners = new Set();
let earlyHostEvents = [];
let calibration;
let wake;
let returningResult;
let lastSensorAt = -Infinity;
let reportAt = -Infinity;
let report = null;
let everConnected = false;
let recoveredUntil = 0;
let phoneQuality = Object.freeze({ state: 'connecting', delayMs: null, rate: null, direct: null, silentMs: null });

function push(force = false) {
  const now = performance.now();
  if (!link || (!force && now - lastSent < 14)) return;
  lastSent = now;
  const state = simulated && !packet.o ? { ...packet, o: simOrientation(game?.pose ?? 'upright') } : packet;
  link.send(encodeState(++sequence, state, buttons, values, detector.count & 65535, epoch));
}

function send(type, data = {}) {
  return link?.sendReliable({ t: 'event', event: { type, run: scene?.run, phase: scene?.phase, ...data, epoch } });
}

function sayReady() {
  send('ready', { tab: link.tabId, nickname, avatar });
}

nicknameForm.onsubmit = (event) => {
  event.preventDefault();
  rename(cleanNickname(nicknameInput.value));
};

function rename(value) {
  nicknameInput.value = value;
  if (value === nickname) return;
  nickname = value;
  saveNickname(nickname);
  send('nickname', { nickname, avatar });
}

function vibrate(ms) {
  if (Number.isFinite(ms)) navigator.vibrate?.(Math.max(0, Math.min(200, ms)));
}

async function keepAwake() {
  if (wake && !wake.released) return;
  try { wake = await navigator.wakeLock?.request('screen'); } catch {}
}

async function lockScreen(fullscreen = false) {
  if (simulated) return;
  try {
    if (fullscreen && !document.fullscreenElement) await document.documentElement.requestFullscreen?.();
    if (document.body.dataset.pose === 'wheel') await screen.orientation?.lock?.('landscape');
    else screen.orientation?.unlock?.();
  } catch {}
}

async function allowSensors() {
  if (!isSecureContext) return;
  const askers = [window.DeviceOrientationEvent, window.DeviceMotionEvent]
    .filter((type) => typeof type?.requestPermission === 'function');
  try { await Promise.all(askers.map((type) => type.requestPermission())); } catch {}
}

const triple = (list) => list.every(Number.isFinite) ? list : null;

function listenSensors() {
  addEventListener('deviceorientation', (event) => {
    const orientation = triple([event.alpha ?? 0, event.beta, event.gamma]);
    if (!orientation) return;
    packet.o = orientation;
    lastSensorAt = performance.now();
    const side = holdSide(event.beta, event.gamma);
    if (side) document.body.dataset.hold = side;
    push();
  });
  addEventListener('devicemotion', ({ accelerationIncludingGravity: gravity, acceleration, rotationRate }) => {
    const motion = gravity && triple([gravity.x, gravity.y, gravity.z]);
    if (motion) {
      packet.a = motion;
      lastSensorAt = performance.now();
      detector.update(motion, performance.now(), acceleration && triple([acceleration.x, acceleration.y, acceleration.z]));
    }
    if (rotationRate) {
      packet.r = triple([rotationRate.alpha, rotationRate.beta, rotationRate.gamma]);
      if (packet.r) lastSensorAt = performance.now();
    }
    push();
  });
}

function sendPresence() {
  const message = { t: 'presence', hidden: document.hidden,
    sensors: simulated || performance.now() - lastSensorAt < 1500 };
  if (!link?.sendReliable(message) && link?.status.direct) link.send(JSON.stringify(message));
}

const interrupted = (state) => ['offline', 'asleep', 'no-host'].includes(state);

function showStatus(current = link?.status ?? {}) {
  const { relay, direct, host, fatal, retrying } = current;
  const now = performance.now();
  const fresh = now - reportAt < reportSilenceMs;
  let state;
  if (fatal) state = fatal;
  else if (document.hidden && link) state = 'asleep';
  else if ((!navigator.onLine && !direct) || (!relay && !direct && (everConnected || retrying))) state = 'offline';
  else if (relay && !host) state = 'no-host';
  else if (host && (relay || direct)) {
    state = fresh ? report.state : report ? 'offline' : 'checking';
    if (!relay && !interrupted(state)) state = 'poor';
  } else state = 'connecting';

  const previous = phoneQuality.state;
  const connected = Boolean(host && (relay || direct) && !interrupted(state) && !fatal);
  if (state !== previous && everConnected) {
    if (connected && interrupted(previous)) {
      recoveredUntil = now + 2700;
      vibrate(35);
    } else if (['offline', 'poor', 'no-host'].includes(state)) vibrate(state === 'poor' ? 25 : 65);
  }
  everConnected ||= connected;
  phoneQuality = Object.freeze({ state, direct: host && (relay || direct) ? Boolean(direct) : null,
    delayMs: fresh ? report.delayMs : null, rate: fresh ? report.rate : null,
    silentMs: fresh ? report.silentMs : null });
  status.dataset.ready = String(connected);
  roomLabel.textContent = isRoomCode(room) ? `방 ${room} · 상세` : '연결 상세';
  renderLinkBadge(signalBadge, phoneQuality);
  if (!signalDetails.hidden) signalDetails.textContent = linkDetails(phoneQuality);

  if (state === 'full' || state === 'replaced') {
    showLinkNotice(linkNotice, state, state === 'full' ? '방이 가득 찼어요' : '다른 탭에서 연결했어요', {
      detail: state === 'full' ? '자리가 나면 다시 연결해 주세요.' : '여기서 플레이하려면 이 탭을 다시 연결해 주세요.',
      action: button('다시 연결', () => location.reload(), 'pixel-button')
    });
  } else if (state === 'offline') {
    showLinkNotice(linkNotice, state, '연결이 끊겼어요 · 다시 연결하는 중…', { retrying: true });
  } else if (state === 'no-host') {
    showLinkNotice(linkNotice, state, everConnected ? '연결이 끊겼어요 · 컴퓨터 화면을 기다려요' : '컴퓨터 화면을 기다려요', {
      detail: '컴퓨터에서 같은 방을 열어 주세요.', retrying: true
    });
  } else if (state === 'asleep') {
    showLinkNotice(linkNotice, state, '화면이 꺼져 연결을 쉬고 있어요', { detail: '이 탭을 다시 열면 자동으로 확인해요.' });
  } else if (now < recoveredUntil && connected) {
    showLinkNotice(linkNotice, 'recovered', '다시 연결됐어요');
  } else if (state === 'poor') {
    showLinkNotice(linkNotice, state, relay ? '연결이 느려졌어요' : '중계 연결을 다시 잇고 있어요', {
      detail: '폰과 컴퓨터의 인터넷 연결을 확인해 주세요.', retrying: !relay
    });
  } else if (state === 'sensors' && !simulated) {
    showLinkNotice(linkNotice, state, '센서 값이 안 와요', { detail: '휴대폰의 동작 센서 권한을 확인해 주세요.' });
  } else showLinkNotice(linkNotice, '', '');
  syncPlayNotice();
}

function syncPlayNotice(reset = false) {
  const kind = linkNotice.dataset.kind ?? '';
  if (!reset && kind === noticeKind) return;
  noticeKind = kind;
  linkNotice.removeAttribute('data-expired');
  clearTimeout(noticeTimer);
  const messages = { poor: '느려요', offline: '다시 연결 중', 'no-host': '컴퓨터 대기', recovered: '연결됐어요',
    sensors: '센서 대기', asleep: '화면 꺼짐', full: '방이 가득 찼어요', replaced: '눌러서 다시 연결' };
  const message = content.dataset.scene === 'play' ? messages[kind] : '';
  playSignal.hidden = !message;
  playSignal.textContent = message ?? '';
  playSignal.dataset.tone = kind;
  if (message && !['full', 'replaced'].includes(kind)) {
    noticeTimer = setTimeout(() => { playSignal.hidden = true; playSignal.textContent = ''; }, 4000);
  }
}

function fromHost(message) {
  if (message.t === 'link' && ['good', 'okay', 'poor', 'checking', 'offline', 'sensors', 'asleep'].includes(message.state)
      && [message.delayMs, message.rate, message.silentMs].every((value) => value === null || Number.isFinite(value) && value >= 0)) {
    report = message;
    reportAt = performance.now();
    showStatus();
  }
  if (message.t === 'welcome') {
    roomMessage = message.user ?? null;
    bestAccount = typeof message.bestScope === 'string' ? message.bestScope : null;
  }
  if (message.t === 'welcome' || message.t === 'host' && message.on) sayReady();
  if (message.t === 'room-mode' && message.mode === 'lab') {
    if (shouldFollowLab(room, message.visit)) location.replace(padHref('/pad/sensors.html', room, simulated));
    else view('waiting', title('아케이드 화면을 기다려요', '컴퓨터가 아케이드로 돌아오면 여기서 바로 플레이해요.'));
  }
  if (message.t === 'scene') setScene(message);
  if (message.t === 'buzz') vibrate(message.ms);
  if (message.t === 'event' && scene?.phase === 'play' && scene.run === message.run) {
    if (!padInstance && !padListeners.size && earlyHostEvents.length < 64) earlyHostEvents.push(message.event);
    for (const callback of padListeners) callback(message.event);
  }
  if (message.t === 'result') {
    resultUpdates.set(resultKey(message.game, message.variant, message.score), message);
    if (message.attempt) resultUpdates.set(message.attempt, message);
    while (resultUpdates.size > 24) resultUpdates.delete(resultUpdates.keys().next().value);
    if (scene?.phase === 'results' || returningResult) renderResults();
  }
}

function view(name, ...children) {
  nicknameForm.hidden = name !== 'home' && name !== 'lobby';
  if (name !== 'lobby') optionAlert.hidden = true;
  if (content.dataset.scene !== name) {
    records.close({ focus: false });
    content.dataset.scene = name;
    document.body.dataset.scene = name;
    if (name === 'play') signalToggle.prepend(identity);
    else padBar.append(identity);
    padShell.scrollTop = 0;
    syncPlayNotice(true);
    content.classList.remove('scene-in');
    void content.offsetWidth;
    content.classList.add('scene-in');
  }
  const themed = game && ['lobby', 'calibrate', 'countdown', 'results', 'demo'].includes(name);
  content.classList.toggle('themed-pad', Boolean(themed));
  if (themed) sceneArt(content, game);
  content.replaceChildren(...children);
}

function title(heading, description) {
  const intro = element('div', 'pad-intro');
  intro.append(element('h1', '', heading));
  if (description) intro.append(element('p', 'muted', description));
  return intro;
}

function start() {
  const joined = isRoomCode(room);
  const card = element('div', 'panel start-card');
  const intro = title('폰으로 플레이해요', '센서를 써도 되는지 물으면 허용을 눌러 주세요.');
  const confirm = button('방에 들어가기', () => {
    confirm.disabled = true;
    if (!simulated) {
      allowSensors();
      lockScreen(true);
    }
    keepAwake();
    if (!avatar && !nickname) profile();
    else connect();
  }, 'primary');
  if (joined) card.append(element('strong', 'room-code', room));
  else {
    const label = element('label', 'entry-label', '컴퓨터 화면의 방 코드');
    const input = element('input', 'room-entry');
    Object.assign(input, { type: 'text', maxLength: 4, autocapitalize: 'characters', autocomplete: 'off', spellcheck: false, placeholder: 'ABCD' });
    input.oninput = () => {
      room = normalizeRoomCode(input.value);
      confirm.disabled = !isRoomCode(room);
    };
    input.onkeydown = (event) => { if (event.key === 'Enter' && !confirm.disabled) confirm.click(); };
    confirm.disabled = true;
    label.append(input);
    card.append(label);
  }
  card.append(confirm);
  if (!isSecureContext) card.append(element('p', 'muted', '센서를 쓰려면 HTTPS로 열어 주세요.'));
  view('start', mascot('pad-mascot'), intro, card);
}

function connect() {
  query.set('r', room);
  history.replaceState(null, '', location.pathname + '?' + query);
  rememberJoinedRoom(room);
  try {
    const key = 'quest-result:' + room;
    const cached = JSON.parse(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
    if (cached && Date.now() - cached.at < 600_000) returningResult = cached;
  } catch {}
  view('waiting', title('컴퓨터 화면을 기다려요', '방이 열리면 컨트롤러가 자동으로 연결돼요.'));
  link = new PadLink(room, { onStatus: showStatus, onMessage: fromHost });
  showStatus();
  setInterval(() => {
    sendPresence();
    showStatus();
  }, linkReportMs);
  addEventListener('online', () => showStatus());
  addEventListener('offline', () => showStatus());
  if (!simulated) listenSensors();
  else setInterval(() => { if (!document.hidden) push(); }, 1000 / 60);
  setInterval(() => {
    if (performance.now() - lastSent >= 70) push(true);
    if (scene?.phase === 'calibrate') calibration?.tick();
  }, 50);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      keepAwake();
      sayReady();
    } else releaseInput();
    sendPresence();
    showStatus();
  });
  addEventListener('pagehide', releaseInput);
}

function releaseInput() {
  values = [];
  buttons = 0;
  push(true);
}

function setScene(next, resume = false) {
  const previous = scene;
  const unchanged = !resume && previous?.phase === next.phase && previous.run === next.run && previous.active === next.active;
  scene = next;
  game = games.find((item) => item.id === scene.game);
  if (!game) return;
  const player = scene.player;
  identity.hidden = !player;
  if (player) {
    const name = player.name || roomMessage?.name || `P${player.slot}`;
    identity.replaceChildren(avatarIcon(player.avatar), document.createTextNode(name));
    identity.style.setProperty('--player-color', player.color);
    document.body.style.setProperty('--accent', player.color);
    const matches = sameNames(next.roster, player);
    nicknameWarning.hidden = !matches.length;
    if (matches.length) nicknameWarning.replaceChildren(
      element('span', '', '같은 이름을 쓰는 친구가 있어요. 자리 색으로 구분해요.'),
      ...matches.map(playerMarker)
    );
  }
  if (returningResult && next.phase === 'results' && next.game === returningResult.game && next.run === returningResult.run) {
    returningResult = null;
  }
  const nextPose = !returningResult && next.active && ['play', 'calibrate', 'countdown'].includes(next.phase) ? game.pose : 'upright';
  if (document.body.dataset.pose !== nextPose) {
    document.body.dataset.pose = nextPose;
    lockScreen();
  }
  if (!unchanged) {
    lifecycle++;
    calibration = null;
    padInstance?.dispose();
    padInstance = null;
    padListeners = new Set();
    earlyHostEvents = [];
    releaseInput();
    if (next.phase !== 'results' && previous?.phase === 'results') resultUpdates.clear();
  }
  if (returningResult) {
    renderResults();
    return;
  }
  if (next.phase === 'home') renderHome();
  if (next.phase === 'lobby') renderLobby(previous);
  if (next.phase === 'demo') view('demo',
    gameBanner(game, title('게임 시연 중이에요', game.title)),
    button('이 게임에 참여하기', () => send('demo-join'), 'primary'),
    backButton('시연 닫기')
  );
  if (next.phase === 'calibrate' && (!unchanged || next.step !== previous.step)) renderCalibration();
  if (next.phase === 'countdown' && (!unchanged || next.countdown !== previous.countdown)) renderCountdown();
  if (next.phase === 'play' && !unchanged) renderPlay();
  if (next.phase === 'results' && (!unchanged || next.posting !== previous.posting || next.unavailable !== previous.unavailable
      || JSON.stringify(next.result) !== JSON.stringify(previous.result))) renderResults();
}

function chooseAvatar(id) {
  avatar = id;
  try { localStorage.setItem('quest-avatar', id); } catch {}
  send('nickname', { nickname, avatar });
}

function avatarPicker(selected, onPick) {
  const grid = element('div', 'avatar-picker');
  grid.setAttribute('aria-label', '캐릭터 선택');
  for (const id of avatars) {
    const option = button('', () => {
      for (const child of grid.children) child.setAttribute('aria-pressed', String(child === option));
      onPick(id);
    }, 'avatar-choice');
    option.setAttribute('aria-pressed', String(id === selected));
    option.append(avatarIcon(id), element('span', '', avatarLabel(id)));
    grid.append(option);
  }
  return grid;
}

function profile() {
  let selection = null;
  const form = element('form', 'panel profile-card');
  const label = element('label', 'entry-label', '내 이름');
  const name = element('input', 'guest-score-name');
  name.type = 'text';
  name.maxLength = 24;
  name.placeholder = '별명을 지어요';
  label.append(name);
  const dice = button('랜덤 이름', () => { name.value = randomName(selection ?? avatars[Math.floor(Math.random() * avatars.length)]); });
  const next = element('button', 'primary', '입장하기');
  next.type = 'submit';
  form.onsubmit = (event) => {
    event.preventDefault();
    rename(cleanNickname(name.value));
    if (selection) chooseAvatar(selection);
    connect();
  };
  form.append(label, avatarPicker(selection, (id) => { selection = id; }), dice, next);
  view('profile', title('이름과 캐릭터', '고르지 않으면 방에서 비어 있는 캐릭터로 시작해요.'), form);
}

function renderHome() {
  const grid = element('div', 'pad-game-grid');
  for (const entry of games) {
    const card = button('', () => { vibrate(16); send('select', { game: entry.id }); }, 'pad-game-card');
    card.dataset.game = entry.id;
    card.append(coverImage(entry, ''), element('strong', '', entry.title),
      element('span', '', tagsFor(entry).slice(0, 2).join(' · ')));
    grid.append(card);
  }
  const customize = element('details', 'pad-customize');
  customize.append(element('summary', '', '캐릭터 바꾸기'), avatarPicker(avatar ?? scene.player.avatar, chooseAvatar));
  view('home', title('게임을 골라요', '카드를 누르면 컴퓨터에 대기실이 열려요.'), grid, customize,
    recordsButton((opener) => records.show(game, room, null, opener)));
  records.resume(room);
}

function swapCard(kind, value) {
  if (scene.swap?.kind !== kind || scene.swap.value !== value) return;
  const holders = scene.roster.filter((player) => player.id !== scene.player.id
    && (kind === 'slot' ? player.slot === value : player.active !== false && player.role === value));
  const card = element('div', 'choice-swap');
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', '바꾸기 확인');
  const canSwap = kind === 'slot' || scene.player.role;
  const full = kind === 'slot' ? holders.length > 0
    : holders.length >= (game.roles.find(({ id }) => id === value)?.limit ?? Infinity);
  const reason = kind === 'slot' ? '친구가 쓰고 있는 자리예요.' : '선택 인원이 다 찼어요.';
  const prompt = full ? reason + (canSwap ? ' 바꿀 친구를 골라요.' : ' 자리가 날 때까지 기다려요.') : '빈 자리가 있어요. 다시 눌러 골라요.';
  card.append(element('p', '', prompt));
  for (const other of full ? holders : []) {
    if (!canSwap) {
      card.append(playerMarker(other));
      continue;
    }
    const confirm = button('', () => {
      vibrate(16);
      send(kind, { [kind]: value, withPlayer: other.id });
    });
    confirm.append(playerMarker(other), element('span', '', '이 친구와 바꾸기'));
    card.append(confirm);
  }
  card.append(button('취소', () => send('cancel-swap')));
  return card;
}

function renderLobby(previous) {
  const focused = content.contains(document.activeElement) ? document.activeElement.dataset.lobbyFocus : null;
  const { roster, player, active, optionAuthors = {} } = scene;
  const header = gameBanner(game, title(game.title, gameBlurb(game)));
  let ready;
  if (active) {
    ready = button(player.ready ? '✓ 준비 완료' : '준비하기',
      () => { vibrate(20); send('lobby-ready', { ready: !player.ready }); }, 'lobby-ready primary');
    ready.setAttribute('aria-pressed', String(player.ready));
    ready.dataset.lobbyFocus = 'ready';
  }
  const roles = presentedRoles(game);
  const items = [header, element('p', 'pad-control-hint', controlHint(game)), rosterGrid(roster, roles, {
    ownId: player.id,
    onSlot: (slot) => send('slot', { slot }),
    afterSlot: (slot) => swapCard('slot', slot)
  })];
  const activity = activityCard(scene.activity);
  if (activity && !(scene.swap && scene.activity.by.id === player.id && scene.activity.outcome === 'conflict')) items.push(activity);
  if (roles.length) {
    const section = element('section', 'pad-lobby-section');
    section.append(element('h2', '', active ? '내 역할을 골라요' : '친구들이 고른 역할'), roleGrid(roles, roster, {
      ownId: player.id,
      onRole: active ? (role) => send('role', { role }) : null,
      afterRole: (role) => swapCard('role', role)
    }));
    items.push(section);
  }
  if (ready) {
    const dock = element('div', 'pad-ready-dock');
    dock.append(ready);
    items.push(dock);
  }
  if (game.options.length) {
    const changed = previous?.phase === 'lobby' && previous.run === scene.run
      ? game.options.filter(({ id }) => optionAuthors[id]?.revision !== previous.optionAuthors?.[id]?.revision).map(({ id }) => id)
      : [];
    const external = changed.find((id) => optionAuthors[id]?.by.id !== player.id);
    if (external) {
      const item = game.options.find(({ id }) => id === external);
      const chosen = item.choices.find(({ id }) => id === scene.options[external]);
      optionAlert.replaceChildren(
        element('strong', '', `${item.name} · ${chosen.name}`),
        playerMarker(optionAuthors[external].by)
      );
      optionAlert.hidden = false;
      clearTimeout(optionAlertTimer);
      optionAlertTimer = setTimeout(() => { optionAlert.hidden = true; }, 1900);
      vibrate(22);
    }
    const settings = element('section', 'pad-lobby-section');
    settings.append(element('h2', '', '게임 설정'), optionGrid(game.options, scene.options, optionAuthors,
      (id, value) => send('option', { id, value }), changed));
    items.push(settings);
  }
  view('lobby', ...items);
  if (focused) content.querySelector(`[data-lobby-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  if (scene.swap && (previous?.swap?.kind !== scene.swap.kind || previous.swap.value !== scene.swap.value)) {
    content.querySelector('.choice-swap')?.scrollIntoView({ block: 'nearest' });
  }
}

function backButton(text) {
  return button(text, () => send('back'), 'back-button');
}

const simOrientation = (pose) => ({
  upright: [0, 90, 0], wheel: [0, 0, -90], gun: [0, 0, 0], flat: [0, 0, 0]
})[pose];

let simShakeAt = 0;
function simulateShake() {
  const begin = Math.max(performance.now() + 5, simShakeAt);
  simShakeAt = begin + 330;
  for (const [time, x] of [[0, 0], [20, 11], [50, 11], [95, -11], [120, -11], [160, 0]]) {
    setTimeout(() => {
      packet.a = [x, 0, 9.8];
      detector.update(packet.a, performance.now(), [x, 0, 0]);
      push(true);
    }, begin + time - performance.now());
  }
}

function renderCalibration() {
  const step = game.calibration[scene.step];
  const guideOptions = { read: () => packet, color: scene.player?.color };
  if (!scene.active) {
    view('calibrate', title('다음 게임에 함께해요', '이번 게임이 끝날 때까지 잠깐 기다려 주세요.'), backButton('대기실로 돌아가기'));
    return;
  }
  if (!step) {
    if (scene.rematchBy) {
      view('countdown', title('준비됐어요', '친구가 자세를 맞출 때까지 기다려요.'), rematchRequest(), backButton('대기실로'));
      return;
    }
    const art = guide(game.pose, { kind: 'hold' }, 1, guideOptions);
    updateGuide(art, 1, 'done');
    view('calibrate', title('준비됐어요', '친구가 준비될 때까지 기다려요.'), art, backButton('대기실로 돌아가기'));
    return;
  }
  const effectivePose = step.kind === 'aim-center' ? 'gun' : game.pose;
  const art = guide(effectivePose, step, 0, guideOptions);
  const panel = element('div', 'panel pad-calibration');
  const progress = element('p', 'muted cal-count', `${scene.step + 1} / ${game.calibration.length}`);
  const skip = button('건너뛰기', () => finish(true), 'skip');
  skip.hidden = true;
  const startAt = performance.now();
  const current = scene.step;
  const run = scene.run;
  const model = new CalibrationStep(step, game.pose, detector.count);
  let finger;
  let sent = -Infinity;
  let complete = false;
  let simulation;

  function finish(skipped) {
    if (complete) return;
    complete = true;
    updateGuide(art, 1, skipped ? 'skipped' : 'done');
    progress.textContent = skipped ? '건너뛰었어요' : '좋아요!';
    skip.hidden = true;
    if (!skipped) vibrate(45);
    const orientation = packet.o && [...packet.o];
    send('progress', { step: current, progress: 1, feedback: skipped ? 'skipped' : 'done' });
    const end = () => {
      if (scene?.phase !== 'calibrate' || scene.run !== run || scene.step !== current) return;
      if (link.status.relay && link.status.host) send('complete', { step: current, skipped, orientation });
      setTimeout(end, 700);
    };
    setTimeout(end, 340);
  }

  panel.onpointerdown = (event) => {
    if (!['tap', 'swipe'].includes(step.kind) || event.target.closest('button')) return;
    panel.setPointerCapture(event.pointerId);
    finger = [event.clientX, event.clientY];
  };
  panel.onpointerup = (event) => {
    if (!finger) return;
    const [x, y] = finger;
    finger = null;
    let dx = event.clientX - x;
    let dy = event.clientY - y;
    if (!simulated && game.pose === 'wheel' && matchMedia('(orientation: portrait)').matches) {
      [dx, dy] = document.body.dataset.hold === 'cw' ? [-dy, dx] : [dy, -dx];
    }
    model.gesture(dx, dy);
  };
  panel.onpointercancel = () => { finger = null; };

  panel.append(art, progress);
  if (simulated) {
    packet.o = null;
    packet.a = null;
    const shaking = step.kind === 'shake';
    const demo = calibrationDemo(effectivePose, shaking ? { ...step, count: 1 } : step);
    panel.append(button(shaking ? '한 번 흔들기' : '동작 해 보기', () => {
      if (complete) return;
      if (!simulation) simulation = { demo, started: performance.now(), next: 0, cycles: 1, shaking };
      else if (shaking) simulation.cycles++;
    }, 'simulate-step'));
  }
  panel.append(skip);
  const parts = [title(stepText(step), poseText[effectivePose])];
  if (scene.rematchBy) parts.push(rematchRequest());
  view('calibrate', ...parts, panel, backButton('대기실로 돌아가기'));
  calibration = {
    tick() {
      if (complete) return;
      const now = performance.now();
      if (now - startAt >= 5000) skip.hidden = false;
      if (simulation) {
        const { demo, started, shaking, cycles } = simulation;
        const cycle = shakePeriod + 150;
        const until = Math.min(now - started, shaking ? cycles * cycle : demo.duration);
        while (simulation.next <= until) {
          const time = simulation.next;
          const sample = demo.sample(shaking ? time % cycle : time);
          packet.o = sample.orientation;
          packet.a = sample.acceleration;
          detector.update(packet.a, started + time, sample.linear);
          if (sample.touch?.released) model.gesture(sample.touch.dx, sample.touch.dy);
          // 흔들기와 튕기기는 센서 표본 간격으로 계산해요.
          model.sample(packet.o, detector.count, started + time);
          simulation.next += 16;
          if (model.progress === 1) break;
        }
        if (shaking && now - started >= cycles * cycle) simulation = undefined;
        push(true);
      }
      const amount = simulated ? model.progress : model.sample(packet.o, detector.count, now);
      updateGuide(art, amount);
      if (amount >= 1) finish(false);
      else if (now - sent > 150) {
        send('progress', { step: current, progress: amount });
        sent = now;
      }
    }
  };
}

function rematchRequest() {
  return element('p', 'panel rematch-request', rematchRequestText(scene.rematchBy));
}

function renderCountdown() {
  const { active, countdown } = scene;
  const summary = !countdown ? `폰이 ${game.players[0]}대 이상 연결되면 시작해요.`
    : active ? '곧 새 게임을 시작해요.' : '이번 게임이 끝날 때까지 잠깐 기다려요.';
  const card = sceneArt(element('div', 'pad-round-countdown'), game);
  if (scene.accent) card.style.setProperty('--round-accent', scene.accent);
  const parts = [title(game.title, summary)];
  if (scene.rematchBy) parts.push(rematchRequest());
  if (countdown) parts.push(element('strong', 'panel rematch-number', String(countdown)));
  if (active && countdown) parts.push(element('p', 'countdown-tip', controlHint(game)));
  card.append(...parts, backButton('대기실로'));
  view('countdown', card);
}

async function renderPlay() {
  if (!scene.active) {
    view('play', title('다음 게임에 함께해요', '이번 게임이 끝날 때까지 잠깐 기다려 주세요.'));
    return;
  }
  const mount = element('div', 'game-pad');
  const ready = [mount];
  if (simulated && game.pose === 'wheel') {
    const steer = element('input');
    Object.assign(steer, { type: 'range', min: '-55', max: '55', value: '0' });
    const label = element('label', 'sim-controls', '핸들');
    steer.oninput = () => { packet.o = [0, Number(steer.value), -90]; push(true); };
    packet.o = simOrientation('wheel');
    label.append(steer, button('흔들기', simulateShake));
    ready.push(label);
  } else if (simulated) ready.push(button('흔들기', simulateShake, 'sim-controls'));
  mount.textContent = '컨트롤러를 여는 중이에요…';
  view('play', ...ready);
  const ticket = lifecycle;
  try {
    const module = await importPad(game.id);
    if (ticket !== lifecycle) return;
    const callbacks = padListeners;
    mount.replaceChildren();
    padInstance = module.createPad({
      root: mount, player: { ...scene.player, get link() { return phoneQuality; } }, options: scene.options, sensors,
      get paused() { return ticket === lifecycle && scene.paused === true; },
      setButton(bit, down) {
        if (ticket !== lifecycle || !Number.isInteger(bit)) return;
        buttons = down ? buttons | bit : buttons & ~bit;
        push(true);
      },
      setValues(numbers) {
        if (ticket !== lifecycle || !isValues(numbers)) return;
        values = [...numbers];
        push(true);
      },
      send: (event) => ticket === lifecycle && send('game', { event }),
      onMessage(callback) {
        callbacks.add(callback);
        return () => callbacks.delete(callback);
      },
      vibrate
    });
    for (const event of earlyHostEvents.splice(0)) {
      for (const callback of callbacks) callback(event);
    }
  } catch (error) {
    console.error(error);
    if (!buildReloading() && ticket === lifecycle) {
      mount.replaceChildren(element('p', '', '컨트롤러를 열지 못했어요.'),
        button('다시 연결하기', () => location.reload(), 'primary'));
    }
  }
}

const resultKey = (gameId, variant, score) => JSON.stringify([gameId, variant, score]);

function guestForm(data, attempt) {
  const form = element('form', 'guest-score-form');
  const label = element('label', 'entry-label', '순위에 쓸 별명');
  const input = element('input', 'guest-score-name');
  Object.assign(input, { type: 'text', value: nickname, maxLength: 96, placeholder: `${nicknameLimit}자까지 입력해요`, autocomplete: 'off' });
  label.append(input);
  label.hidden = Boolean(nickname && !/^p[1-4]$/i.test(nickname.normalize('NFKC')));
  const submit = element('button', 'primary', label.hidden ? `${nickname} 이름으로 올리기` : '비로그인으로 기록 올리기');
  submit.type = 'submit';
  const feedback = element('p', 'guest-score-feedback');
  feedback.setAttribute('role', 'status');
  form.append(label, submit, feedback);
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const name = cleanNickname(input.value);
    input.value = name;
    if (!name || /^p[1-4]$/i.test(name.normalize('NFKC'))) {
      label.hidden = false;
      feedback.textContent = '순위에 쓸 별명을 먼저 지어 주세요.';
      input.focus();
      return;
    }
    submit.disabled = true;
    feedback.textContent = '기록을 올리고 있어요…';
    const saved = await saveGuestRecord(room, { key: link.tabId, attempt, nickname: name });
    const current = returningResult ?? scene;
    if (current?.game !== data.game || current.run !== data.run || current.result?.score !== data.result?.score) return;
    if (saved?.status === 'guest-saved') {
      rename(saved.nickname);
      resultUpdates.set(attempt, { ...resultUpdates.get(attempt), ...saved });
      renderResults();
      return;
    }
    feedback.textContent = {
      'nickname-required': '순위에 쓸 별명을 먼저 지어 주세요.',
      'nickname-blocked': '이 별명은 순위에 올릴 수 없어요. 다른 별명을 써 주세요.',
      'rate-limited': '잠깐 쉬었다가 다시 올려 주세요.',
      'result-expired': '이 기록을 올릴 시간이 지났어요. 한 번 더 해 봐요.',
      'signed-in': '이미 로그인했어요. 앱을 다시 열어 기록을 확인해요.',
      'already-saved': '이 기록은 이미 올렸어요.'
    }[saved?.error] ?? '기록을 올리지 못했어요. 다시 시도해 주세요.';
    if (saved?.error === 'nickname-blocked' || saved?.error === 'nickname-required') {
      label.hidden = false;
      submit.textContent = '비로그인으로 기록 올리기';
      input.focus();
    }
    submit.disabled = false;
  };
  return form;
}

function renderResults() {
  const data = returningResult ?? scene;
  const entry = games.find(({ id }) => id === data.game);
  if (!entry) return;
  const row = data.result;
  const update = resultUpdates.get(row?.attempt ?? resultKey(entry.id, data.variant, row?.score));
  const saved = row?.status === 'saved' || update?.status === 'saved';
  const guestSaved = !saved && (row?.status === 'guest-saved' || update?.status === 'guest-saved');
  const pending = !saved && (row?.status === 'pending' || update?.status === 'pending');
  const attempt = row?.attempt ?? update?.attempt;
  const claimUntil = row?.claimUntil ?? update?.claimUntil;
  const expiresAt = row?.expiresAt ?? update?.expiresAt;
  const canClaim = !roomMessage && (pending || guestSaved) && (!claimUntil || claimUntil > Date.now());
  const card = element('div', 'panel pad-score');
  const soloScore = data.solo && !data.team ? soloScoredResult(row, entry.score) : null;
  const rank = soloScore?.rank ?? rankText(row);
  const tone = parTone(row?.score, entry.score);
  const partial = !data.team ? partialResult(row) : null;
  if (rank && !partial) card.append(element('strong', 'pad-score-rank', rank));
  if (Number.isFinite(row?.score)) {
    const value = element('strong', 'pad-score-value', scoreText(row.score, entry.score));
    if (tone) value.dataset.parTone = tone;
    card.append(value);
  }
  const recap = partial?.recap ?? (row?.recap || row?.detail);
  if (recap) card.append(element('p', 'muted', recap));
  const previous = roomMessage && !bestAccount ? null : comparePersonalBest(
    entry, data.variant, data.roundKey ?? `${room}:${data.run}`, row?.score, { tab: link?.tabId, account: bestAccount }
  );
  if (previous?.improved && previous.previous !== null) {
    const difference = row.score - previous.previous;
    const delta = scoreText(tone ? difference : Math.abs(difference), entry.score);
    const change = tone ? (delta === 'E' ? '' : delta) : entry.score.better === 'lower' ? `${delta} 단축` : `+${delta}`;
    const best = `이전 최고 ${scoreText(previous.previous, entry.score)}`;
    card.append(element('strong', 'personal-best', '새 기록!'),
      element('p', 'muted', [best, change].filter(Boolean).join(' · ')));
  } else if (previous?.previous !== null && previous) {
    card.append(element('p', 'muted', `내 최고 ${scoreText(previous.previous, entry.score)}`));
  }
  if (Number.isFinite(row?.score)) {
    let feedback = '기록을 저장하지 못했어요.';
    if (saved) feedback = 'Torch 기록을 저장했어요.';
    else if (guestSaved) feedback = expiresAt <= Date.now() ? '비로그인 기록이 만료됐어요.' : '비로그인 기록을 올렸어요.';
    else if (data.unavailable) feedback = serverWaiting;
    else if (canClaim && pending) feedback = attempt ? '별명으로 기록을 올릴 수 있어요.' : '로그인하면 이 기록을 남길 수 있어요.';
    else if (data.posting || (pending && roomMessage)) feedback = '기록을 확인하는 중이에요…';
    else if (pending) feedback = '기록을 올릴 시간이 지났어요.';
    card.append(element('p', 'muted', feedback));
    if (guestSaved || pending) card.append(element('p', 'muted guest-record-notice', guestRecordNotice));
    if (canClaim && !guestSaved && attempt) card.append(guestForm(data, attempt));
    if (canClaim) {
      const login = loginLink('Torch로 로그인하고 기록 남기기');
      login.onclick = () => {
        const { game, variant, run, roundKey, result, unavailable, team, winnerHeadline, solo } = data;
        try {
          sessionStorage.setItem('quest-result:' + room, JSON.stringify({ game, variant, run, roundKey, result, unavailable, team, winnerHeadline, solo, at: Date.now() }));
        } catch {}
      };
      card.append(login);
    }
  }
  const actions = element('div', 'actions');
  if (returningResult) actions.append(button('방으로 돌아가기', () => {
    returningResult = null;
    if (scene) setScene(scene, true);
  }, 'primary'));
  else actions.append(button('한 번 더', () => send('replay'), 'primary'), button('대기실로', () => send('lobby')), button('홈으로', () => send('home')));
  const won = row?.competitive && row.rank === 1;
  const parStanding = tone ? scoreStandingText(rank, row.score, entry.score) : null;
  let line = Number.isFinite(row?.score) ? '내 기록을 확인해요' : '이번에는 기록이 없어요';
  if (data.team) line = data.team.headline;
  else if (won) line = data.winnerHeadline ?? (row.tied ? '공동 1위예요!' : '이겼어요!');
  else if (soloScore) line = soloScore.headline;
  else if (parStanding || partial) line = parStanding ?? partial.headline;
  else if (row?.competitive && row.rank) line = data.winnerHeadline ? rank : '다음 판도 함께해요';
  const art = gameBanner(entry, title(line, entry.title));
  if (data.team) addTeamVerdict(art, data.team, entry);
  if (won) {
    art.dataset.winner = '';
    if (celebratedRun !== data.run) {
      celebratedRun = data.run;
      navigator.vibrate?.([65, 55, 75, 55, 140]);
    }
  }
  if (scene?.player?.avatar) art.querySelector('.game-banner-copy').prepend(avatarIcon(scene.player.avatar));
  view('results', art, card, actions, recordsButton((opener) => records.show(entry, room, data.variant, opener)));
  records.resume(room);
}

if (query.get('g') !== 'lab') {
  if (hasJoinedRoom(room) || (isRoomCode(room) && recovered?.room === room)) {
    connect();
    keepAwake();
  } else {
    showStatus();
    start();
  }
}
