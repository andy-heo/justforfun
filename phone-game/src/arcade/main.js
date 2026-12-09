import { HostLink } from '../shared/link.js';
import { PadInput } from '../shared/input.js';
import { linkReportMs, PadLinkHealth } from '../shared/link-health.js';
import { hostRoom, roomQr } from '../shared/room.js';
import { coverFor, defaultOptions, games, importGame, lobbyLoader, previewFor } from '../platform/catalog.js';
import { rematchRequestText, rememberCalibration, reuseCalibration } from '../platform/rematch.js';
import { poseText, stepText } from '../platform/calibration.js';
import { mascot, pixelIcon } from '../platform/brand.js';
import { fullscreenControls } from '../platform/fullscreen.js';
import { guide, updateGuide } from '../platform/guide.js';
import { activityCard, optionGrid, roleGrid, rosterGrid } from '../platform/lobby-ui.js';
import { linkBadge, linkWarning, renderLinkBadge, showLinkNotice } from '../platform/link-ui.js';
import { cleanNickname, playerName } from '../platform/player-name.js';
import { scoreText } from '../platform/record-format.js';
import { recordsPopup } from '../platform/record-dashboard.js';
import { boardPicker, getBoard, guestRecordNotice, listBoards, recordHeading, recordsButton, renderBoard, resultBoard } from '../platform/records.js';
import { hostHref, padHref } from '../platform/room-navigation.js';
import { isPadTab, roomSlots } from '../platform/room-slots.js';
import { button, element, json, loginLink, playerColors, serverWaiting } from '../platform/ui.js';
import '../shared/room.css';
import '../platform/shell.css';
import '../platform/guide.css';
import './arcade.css';

const content = document.querySelector('#scene-content');
const shell = document.querySelector('#shell');
const stage = document.querySelector('#stage');
const playSurface = document.querySelector('#play-surface');
const playTools = document.querySelector('#play-tools');
const fullscreen = fullscreenControls();
document.querySelector('#fullscreen-slot').append(fullscreen.control('fullscreen'));
const playFullscreen = fullscreen.control('play-fullscreen');
const account = document.querySelector('#account');
const connection = document.querySelector('#connection');
const strip = document.querySelector('#players');
const hostNotice = document.querySelector('#host-link-notice');
const playLink = document.querySelector('#play-link');
const playLinkNotice = document.querySelector('#play-link-notice');
const playLinkStrip = document.querySelector('#play-link-strip');
const room = hostRoom();
const records = recordsPopup({ host: true });
const slots = roomSlots(room);
const labAddress = hostHref('/lab/', room);
document.querySelector('.foot a').href = labAddress;
const endDialog = document.createElement('dialog');
endDialog.className = 'panel end-dialog';
endDialog.setAttribute('aria-labelledby', 'end-title');
document.body.append(endDialog);

const players = new Map();
const tabs = new Map();
const routes = new Map();
const qualities = new WeakMap();
const savedCalibration = new WeakMap();
const measuring = Object.freeze({ state: 'checking', delayMs: null, rate: null, direct: null, silentMs: null });
let playerCount = 0;
const choices = new Map(games.map((game) => [game.id, defaultOptions(game)]));
const boardChoices = new Map();
const optionAuthors = new Map(games.map((game) => [game.id, {}]));
let optionRevision = 0;
let game = games[0];
let phase = 'home';
let run = 0;
let racers = [];
let resultRows = [];
let gameInstance;
let gameListeners = new Set();
let endListeners = new Set();
let earlyPadEvents = [];
let audio;
let me;
let boardRequest = 0;
let loadError = '';
let demo = false;
let posting = false;
let resultsUnavailable = false;
let drawingCalibration;
let lobbyActivity = null;
let gamePicker = null;
let relayStatus = null;
let lobby;
let rematch = null;
let countdownTimer = 0;
let endTimer = 0;

const options = () => choices.get(game.id);
const connected = () => [...players.values()].filter((player) => player.connected).sort((a, b) => a.slot - b.slot);
const markedPlayers = () => {
  const occupied = new Map(connected().map((player) => [player.slot, player]));
  for (const player of [...players.values()].reverse()) if (!occupied.has(player.slot)) occupied.set(player.slot, player);
  return [...occupied.values()].sort((a, b) => a.slot - b.slot);
};
const selected = () => connected().slice(0, game.players[1]);
const finiteOrientation = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const playerData = ({ id, slot, color, name, role, calibration }) => ({ id, slot, color, name, role, calibration });
const lobbyPlayer = (player, active) => ({ ...playerData(player), ready: active && player.ready, active });
const playerMark = (player) => player ? { id: player.id, slot: player.slot, color: player.color, name: player.name } : { name: '컴퓨터' };
const pose = () => game.pose;
const variant = () => game.variant?.(options()) ?? 'default';

function sharedAudio() {
  if (audio === undefined) {
    try { audio = window.AudioContext ? new AudioContext() : null; }
    catch { audio = null; }
  }
  return audio;
}

function unlockAudio() {
  sharedAudio();
  if (audio?.state === 'suspended') audio.resume().catch(() => {});
}
document.addEventListener('pointerdown', unlockAudio, { capture: true });
document.addEventListener('keydown', unlockAudio, { capture: true });

function bindPlayer(wireId, tab) {
  const route = routes.get(wireId);
  if (!route || !isPadTab(tab)) return null;
  let player = tabs.get(tab);
  if (!player) {
    const id = ++playerCount;
    player = {
      id, tab, slot: wireId, wireId, connected: false, user: null, nickname: '', role: null, calibration: [], ready: false, swap: null,
      get color() { return playerColors[this.slot - 1]; },
      get name() { return playerName(this.nickname, this.user, this.slot); },
      get link() { return qualities.get(this)?.value ?? measuring; },
      input: new PadInput(),
      send: (message) => player.connected && link.send(player.wireId, { t: 'event', event: message, run }),
      buzz: (ms) => player.connected && link.send(player.wireId, { t: 'buzz', ms })
    };
    tabs.set(tab, player);
    players.set(id, player);
  }
  if (route.player && route.player !== player) disconnectPlayer(route.player);
  if (player.wireId !== wireId && routes.get(player.wireId)?.player === player) routes.get(player.wireId).player = null;
  const used = new Set([...connected(), ...racers].filter((item) => item !== player).map((item) => item.slot));
  if (!racers.includes(player)) {
    player.slot = slots.assign(tab, player.slot, used);
    if (!used.has(player.slot)) slots.remember(tab, player.slot);
  }
  player.wireId = wireId;
  player.user = route.user;
  if (!player.connected) qualities.set(player, { health: new PadLinkHealth(), value: measuring });
  player.connected = true;
  route.player = player;
  return player;
}

function disconnectPlayer(player) {
  player.connected = false;
  player.input.disconnect();
}

function snapshot(player) {
  const inLobby = phase === 'lobby';
  const participants = inLobby ? selected() : racers;
  const active = participants.includes(player);
  const scene = {
    t: 'scene', phase: demo ? 'demo' : phase, run, game: game.id, variant: variant(), options: options(),
    player: inLobby ? lobbyPlayer(player, active) : playerData(player), active,
    roster: connected().map((entry) => inLobby ? lobbyPlayer(entry, participants.includes(entry)) : playerData(entry))
  };
  if (phase === 'home') scene.gamePicker = gamePicker;
  if (inLobby) Object.assign(scene, { activity: lobbyActivity, swap: player.swap, optionAuthors: optionAuthors.get(game.id) });
  if (phase === 'calibrate' && active) scene.step = player.step;
  if (rematch && (phase === 'calibrate' || phase === 'countdown')) {
    scene.rematchBy = rematch.by;
    if (phase === 'countdown') scene.countdown = rematch.count;
  }
  if (phase === 'results') {
    scene.result = resultRows.find((row) => row.playerId === player.id) ?? null;
    scene.posting = posting;
    scene.unavailable = resultsUnavailable;
  }
  return link.send(player.wireId, scene);
}

function broadcast() {
  connected().forEach(snapshot);
}

function fillRoles(active = selected()) {
  if (!game.roles?.length) return;
  const filled = new Map();
  for (const player of active) {
    const role = game.roles.find(({ id }) => id === player.role);
    const used = filled.get(player.role) ?? 0;
    if (role && used < (role.limit ?? Infinity)) filled.set(player.role, used + 1);
    else {
      player.role = null;
      player.ready = false;
    }
  }
  for (const player of active) {
    if (player.role) continue;
    player.role = game.roles.find((role) => active.filter((other) => other.role === role.id).length < (role.limit ?? Infinity))?.id ?? null;
  }
}

function chip(player, text = player.name) {
  const node = element('span', 'chip player-chip', text);
  node.style.setProperty('--player-color', player.color);
  return node;
}

function playerSignal(player, compact = false) {
  const badge = linkBadge(player.id, { compact });
  renderLinkBadge(badge, players.get(player.id)?.link ?? measuring, { duration: true });
  return badge;
}

function linkedPlayer(player, { compact = false, name = player.name } = {}) {
  const node = element('span', 'linked-player');
  node.append(chip(player, name), playerSignal(player, compact));
  return node;
}

function relaySignal() {
  const badge = linkBadge();
  badge.dataset.relayLink = '';
  renderRelaySignal(badge);
  return badge;
}

function renderRelaySignal(badge) {
  const ready = relayStatus?.relay && navigator.onLine;
  const state = ready ? 'good' : relayStatus || !navigator.onLine ? 'offline' : 'connecting';
  renderLinkBadge(badge, { state, direct: false }, { name: ready ? '연결됨' : state === 'offline' ? '끊김' : '연결 중' });
}

function relayWarning() {
  if (relayStatus?.fatal === 'replaced') return '다른 창에서 같은 방을 열었어요';
  if (!navigator.onLine || (relayStatus && !relayStatus.relay)) return '컴퓨터 연결이 끊겼어요 · 다시 연결하는 중…';
  return '';
}

function updateRelayStatus() {
  for (const badge of shell.querySelectorAll('[data-relay-link]')) renderRelaySignal(badge);
  const warning = relayWarning();
  const fatal = relayStatus?.fatal;
  showLinkNotice(hostNotice, warning ? fatal ?? 'offline' : '', warning,
    { retrying: !fatal, detail: fatal ? '이 창에서 방을 열려면 새로고침해 주세요.' : '컴퓨터의 인터넷 연결을 확인해 주세요.' });
}

function updatePlayerLinks(sendReports = false) {
  const now = performance.now();
  for (const player of new Set([...markedPlayers(), ...racers])) {
    const quality = qualities.get(player);
    if (!quality) continue;
    const input = player.input.state;
    const direct = player.connected ? Boolean(routes.get(player.wireId)?.direct) : player.link.direct;
    quality.value = quality.health.read({ connected: player.connected, direct,
      sensors: Boolean(input?.o || input?.a || input?.r) }, now);
    if (sendReports && player.connected) link.report(player.wireId, { t: 'link', ...quality.value });
  }
  for (const badge of document.querySelectorAll('[data-link-player]')) {
    const player = players.get(Number(badge.dataset.linkPlayer));
    if (player) renderLinkBadge(badge, player.link, { duration: true });
  }
  if (phase === 'play' && !demo) updatePlayLinks();
}

function updatePlayLinks() {
  const warning = relayWarning();
  if (playLinkNotice.textContent !== warning) playLinkNotice.textContent = warning;
  playLinkNotice.hidden = !warning;
  for (const entry of playLinkStrip.children) {
    entry.hidden = !linkWarning(entry.lastElementChild.dataset.state);
  }
  playLink.hidden = !warning && !playLinkStrip.querySelector('.linked-player:not([hidden])');
}

function refreshPlayLinks() {
  playLinkStrip.replaceChildren(...racers.map((player) => linkedPlayer(player, { compact: true })));
  updatePlayLinks();
}

function refreshPlayers() {
  const list = markedPlayers();
  strip.replaceChildren(...list.map((player) => linkedPlayer(player, { compact: true })));
  if (!list.length) strip.append(element('span', 'muted', '폰을 연결해 주세요'));
}

function refresh() {
  refreshPlayers();
  if (phase === 'lobby') renderLobby();
  if (phase === 'calibrate') renderCalibration();
  if (phase === 'results') renderResults();
  if (phase === 'play' && !demo) refreshPlayLinks();
}

const link = new HostLink(room, {
  status(status) {
    relayStatus = status;
    updateRelayStatus();
    if (status.relay) broadcast();
  },
  join(id, user) {
    routes.set(id, { user: user ?? null, player: null });
  },
  leave(id) {
    const player = routes.get(id)?.player;
    routes.delete(id);
    if (!player) return;
    disconnectPlayer(player);
    if (phase === 'lobby') fillRoles();
    refresh();
    broadcast();
    if (phase === 'home' && player.user) updateBoard();
    maybeStart();
  },
  user(id, user) {
    const route = routes.get(id);
    if (!route) return;
    route.user = user;
    if (route.player) route.player.user = user;
    refresh();
    broadcast();
    if (phase === 'home') updateBoard();
  },
  result(message) {
    if (phase !== 'results' || game.id !== message.game || variant() !== message.variant) return;
    const player = routes.get(Number(message.pad ?? message.id))?.player;
    const row = resultRows.find((row) => row.playerId === player?.id && row.score === message.score);
    if (row && (!message.attempt || !row.attempt || row.attempt === message.attempt)) {
      applyRecordStatus(row, message);
      renderResults();
      broadcast();
    }
  },
  state(id, message) {
    const player = routes.get(id)?.player;
    if (player?.input.accept(message) != null) {
      qualities.get(player)?.health.receive();
      updateEpoch(player, message.e);
    }
  },
  latency(id, path, rtt) {
    qualities.get(routes.get(id)?.player)?.health.latency(path, rtt);
  },
  path(id, direct) {
    const route = routes.get(id);
    if (route) route.direct = direct;
  },
  presence(id, presence) {
    qualities.get(routes.get(id)?.player)?.health.presence(presence);
  },
  event(id, event) {
    if (!event || typeof event !== 'object') return;
    if (event.type === 'ready') {
      const known = tabs.get(event.tab);
      const wasConnected = known?.connected;
      const player = bindPlayer(id, event.tab);
      if (!player) return;
      updateEpoch(player, event.epoch);
      if (typeof event.nickname === 'string') player.nickname = cleanNickname(event.nickname);
      if (phase === 'lobby') fillRoles();
      refresh();
      broadcast();
      if (!wasConnected && player.user && phase === 'home') updateBoard();
      maybeStart();
      return;
    }
    const player = routes.get(id)?.player;
    if (!player?.connected) return;
    if (event.type === 'nickname') {
      player.nickname = cleanNickname(event.nickname);
      refresh();
      broadcast();
      return;
    }
    if (event.run !== run || event.phase !== (demo ? 'demo' : phase)) return;
    if (demo) {
      if (event.type === 'back') stopPlay();
      return;
    }
    if (phase === 'home') {
      if (event.type === 'browse' && [-1, 1].includes(event.direction)) browse(event.direction, 'remote', player);
      if (event.type === 'select') openLobby();
    }
    if (phase === 'lobby') lobbyAction(player, event);
    if (phase === 'calibrate') {
      if (event.type === 'back') backToLobby();
      else if (racers.includes(player)) calibrationAction(player, event);
    }
    if (phase === 'countdown' && event.type === 'back') backToLobby();
    if (phase === 'play' && event.type === 'game' && racers.includes(player)) {
      if (!gameInstance && !gameListeners.size && earlyPadEvents.length < 64) earlyPadEvents.push([player, event.event]);
      for (const callback of gameListeners) callback(player, event.event);
    }
    if (phase === 'results' && event.type === 'home') goHome();
    if (phase === 'results' && event.type === 'lobby') openLobby();
    if (phase === 'results' && event.type === 'replay') replay(player);
  }
});
connection.append(element('span', 'muted', `방 ${room}`), relaySignal());
addEventListener('online', updateRelayStatus);
addEventListener('offline', updateRelayStatus);
updateRelayStatus();
setInterval(() => updatePlayerLinks(true), linkReportMs);
setInterval(updatePlayerLinks, 250);

const url = new URL(padHref('/pad/', room), location.origin);
const qr = roomQr(url);

function joinCard() {
  const card = element('section', 'panel join-card');
  const details = element('div', 'join-details');
  const qrBox = element('a', 'qr');
  qrBox.href = url.href;
  qrBox.target = '_blank';
  qrBox.rel = 'noopener';
  qrBox.setAttribute('aria-label', '폰 컨트롤러를 새 탭에서 열어요');
  qrBox.innerHTML = qr;
  details.append(element('span', 'muted', '폰으로 QR을 찍어요'), element('strong', 'room-code', room), relaySignal(), element('span', 'join-url muted', url.host));
  card.append(qrBox, details);
  return card;
}

function sensorTestLink() {
  const link = element('a', 'panel sensor-test');
  link.href = labAddress;
  const icon = element('span', 'sensor-icon');
  icon.append(pixelIcon('sensor'));
  const copy = element('div');
  copy.append(element('strong', '', '센서 시험'), element('span', 'muted', '폰 센서가 잘 되는지 확인해요'));
  const arrow = element('span', 'sensor-arrow', '↗');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(icon, copy, arrow);
  return link;
}

function heading(title, summary) {
  const intro = element('div', 'intro');
  intro.append(element('h1', '', title), element('p', 'muted', summary));
  return intro;
}

function changeScene(next) {
  if (phase !== next) records.close({ focus: false });
  if (next !== 'lobby') closeGameLobby();
  if (next !== 'play') endDialog.close();
  if (next !== 'countdown') clearTimeout(countdownTimer);
  if (next !== 'countdown' && next !== 'calibrate') rematch = null;
  phase = next;
  shell.hidden = next === 'play';
  stage.hidden = next !== 'play';
  playTools.hidden = next !== 'play';
  playLink.hidden = true;
  playSurface.classList.toggle('play-surface-live', next === 'play' && !demo);
  if (next !== 'home') {
    previewFocus = null;
    updateCards();
  }
  content.dataset.scene = next;
  content.classList.remove('scene-in');
  void content.offsetWidth;
  content.classList.add('scene-in');
}

function selectGame(next, source, by) {
  if (phase !== 'home') return;
  if (source) previewFocus = { game: next, source };
  const changed = next !== game;
  game = next;
  updateCards();
  if (!changed) return;
  gamePicker = playerMark(by);
  updateBoard();
  broadcast();
}

let cards = [];
let board;
let previewFocus = null;
let playingCard = null;

function updateCards() {
  for (const { game: entry, card } of cards) card.setAttribute('aria-pressed', String(entry === game));
  const next = phase === 'home' && !document.hidden
    ? cards.find(({ game: entry, video }) => video && entry === previewFocus?.game) ?? null
    : null;
  if (playingCard === next) return;
  if (playingCard) {
    const { video } = playingCard;
    video.pause();
    video.hidden = true;
    video.removeAttribute('src');
    video.load();
  }
  playingCard = next;
  if (!next) return;
  next.video.src = next.preview;
  next.video.play().catch((error) => {
    if (error.name !== 'AbortError' && playingCard === next) next.video.hidden = true;
  });
}

function clearPreview(entry, source) {
  if (previewFocus?.game !== entry || previewFocus.source !== source) return;
  previewFocus = null;
  updateCards();
}

document.addEventListener('visibilitychange', updateCards);

function browse(direction, source, by) {
  const index = (games.indexOf(game) + direction + games.length) % games.length;
  selectGame(games[index], source, by);
  cards[index]?.card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

async function updateBoard() {
  const version = ++boardRequest;
  const entry = game;
  const current = (request) => request === boardRequest && phase === 'home';
  const body = element('div', 'record-body', '기록을 불러오는 중이에요…');
  body.setAttribute('aria-live', 'polite');
  let selectedVariant;
  const more = recordsButton((opener) => records.show(entry, room, selectedVariant, opener));
  board.replaceChildren(recordHeading('순위'), body, more);
  const data = await listBoards(entry, room);
  if (!current(version)) return;
  if (!data?.boards.length) {
    renderBoard(body, data && { ...data, entries: [] }, entry);
    return;
  }
  const preferred = boardChoices.get(entry.id);
  const first = data.boards.find(({ variant }) => variant === preferred)?.variant ?? data.boards[0].variant;
  board.insertBefore(boardPicker(entry, data.boards, first, selectVariant), body);
  selectVariant(first);

  async function selectVariant(selected) {
    const request = ++boardRequest;
    boardChoices.set(entry.id, selected);
    selectedVariant = selected;
    body.textContent = '기록을 불러오는 중이에요…';
    const detail = await getBoard(entry, selected, room);
    if (current(request)) renderBoard(body, detail, entry, { limit: 5 });
  }
}

function renderHome() {
  changeScene('home');
  const layout = element('div', 'home-layout');
  const main = element('section', 'main-column');
  const hero = element('section', 'panel arcade-hero');
  const figure = element('div', 'hero-figure');
  figure.append(mascot('hero-mascot'));
  const actions = element('div', 'actions');
  const demoButton = button('게임 시연 보기', () => startPlay(true));
  demoButton.dataset.action = 'demo';
  actions.append(button('대기실 열기', openLobby, 'primary'), demoButton);
  const copy = element('div', 'hero-copy');
  copy.append(heading('함께 할 게임을 골라요', '폰을 연결하면 누구나 게임을 고를 수 있어요.'), actions);
  hero.append(copy, figure);
  main.append(hero);
  const grid = element('div', 'cards');
  cards = games.map((entry) => {
    const card = button('', () => { selectGame(entry); openLobby(); }, 'game-card');
    card.setAttribute('aria-label', entry.title);
    card.dataset.game = entry.id;
    const media = element('div', 'card-media');
    const cover = element('img', 'card-cover');
    cover.src = coverFor(entry.id);
    cover.alt = '';
    media.append(cover);
    const preview = previewFor(entry.id);
    let video;
    if (preview) {
      video = element('video', 'card-cover card-preview');
      Object.assign(video, { muted: true, defaultMuted: true, loop: true, playsInline: true, preload: 'metadata', poster: cover.src, hidden: true });
      video.setAttribute('aria-hidden', 'true');
      video.addEventListener('playing', () => { if (playingCard?.video === video) video.hidden = false; });
      video.addEventListener('error', () => { video.hidden = true; });
      media.append(video);
    }
    const copy = element('div', 'card-copy');
    const count = entry.players[0] === entry.players[1] ? entry.players[0] : entry.players.join('–');
    copy.append(element('strong', '', entry.title), element('span', 'chip', `${count}명`), element('span', 'muted card-blurb', entry.blurb));
    card.append(media, copy);
    card.addEventListener('pointerenter', () => selectGame(entry, 'pointer'));
    card.addEventListener('focus', () => selectGame(entry, 'focus'));
    card.addEventListener('pointerleave', () => clearPreview(entry, 'pointer'));
    card.addEventListener('blur', () => clearPreview(entry, 'focus'));
    grid.append(card);
    return { game: entry, card, preview, video };
  });
  main.append(grid);
  if (loadError) main.append(element('p', 'muted', loadError));
  const rail = element('aside', 'rail');
  board = element('section', 'panel board');
  rail.append(joinCard(), sensorTestLink(), board);
  layout.append(main, rail);
  content.replaceChildren(layout);
  updateCards();
  updateBoard();
  records.resume(room);
}

function openLobby() {
  if (phase !== 'home' && phase !== 'results') return;
  run++;
  lobbyActivity = null;
  for (const player of players.values()) {
    if (phase === 'home' || !racers.includes(player)) player.role = null;
    Object.assign(player, { ready: false, swap: null });
  }
  racers = [];
  fillRoles();
  changeScene('lobby');
  renderLobby();
  broadcast();
}

function setOption(id, value, by) {
  if (!game.options.some((item) => item.id === id && item.choices.some((choice) => choice.id === value))) return;
  if (options()[id] === value) return;
  options()[id] = value;
  optionAuthors.get(game.id)[id] = { by: playerMark(by), revision: ++optionRevision };
  connected().forEach((player) => { player.ready = false; });
  for (const callback of lobby?.listeners ?? []) {
    try { callback(options(), id); }
    catch (error) { console.error(error); }
  }
  renderLobby([id]);
  broadcast();
}

function announce(kind, outcome, label, by, others = []) {
  lobbyActivity = { kind, outcome, label, by: playerMark(by), others: others.map(playerMark) };
}

function choiceTarget(player, kind, value, label, holders, full, withPlayer) {
  if (withPlayer !== undefined) {
    const other = holders.find(({ id }) => id === withPlayer);
    const intended = player.swap?.kind === kind && player.swap.value === value;
    player.swap = null;
    if (other && intended && (kind === 'slot' || player.role)) return { other };
    announce(kind, 'stale', label, player);
    return null;
  }
  player.swap = full ? { kind, value } : null;
  if (full) {
    announce(kind, 'conflict', label, player, holders);
    return null;
  }
  return {};
}

function moveSlot(player, slot, withPlayer) {
  if (!Number.isInteger(slot) || slot < 1 || slot > 4 || slot === player.slot) return;
  const occupant = connected().find((other) => other.slot === slot);
  const label = `P${slot} 자리`;
  const target = choiceTarget(player, 'slot', slot, label, occupant ? [occupant] : [], Boolean(occupant), withPlayer);
  if (!target) return;
  const { other } = target;
  if (other) {
    other.slot = player.slot;
    other.ready = false;
    other.swap = null;
  }
  player.slot = slot;
  player.ready = false;
  slots.remember(player.tab, player.slot);
  if (other) {
    slots.remember(other.tab, other.slot);
    announce('slot', 'swap', label, player, [other]);
  } else lobbyActivity = null;
}

function pickRole(player, roleId, withPlayer) {
  const active = selected();
  const role = game.roles?.find(({ id }) => id === roleId);
  if (!role || player.role === role.id || !active.includes(player)) return;
  const holders = active.filter((other) => other.role === role.id);
  const target = choiceTarget(player, 'role', role.id, role.name, holders, holders.length >= (role.limit ?? Infinity), withPlayer);
  if (!target) return;
  const { other } = target;
  if (other) {
    other.role = player.role;
    other.ready = false;
    other.swap = null;
  }
  player.role = role.id;
  player.ready = false;
  if (other) announce('role', 'swap', role.name, player, [other]);
  else if (holders.length) announce('role', 'share', role.name, player, holders);
  else lobbyActivity = null;
}

function lobbyAction(player, event) {
  if (event.type === 'option') return setOption(event.id, event.value, player);
  if (event.type === 'slot') moveSlot(player, event.slot, event.withPlayer);
  if (event.type === 'role') pickRole(player, event.role, event.withPlayer);
  if (event.type === 'lobby-ready' && selected().includes(player)) player.ready = event.ready === true;
  if (event.type === 'cancel-swap') {
    player.swap = null;
    if (lobbyActivity?.outcome === 'conflict' && lobbyActivity.by.id === player.id) lobbyActivity = null;
  }
  fillRoles();
  refresh();
  broadcast();
}

function openGameLobby() {
  if (lobby) return lobby;
  const load = lobbyLoader(game.id);
  if (!load) return null;
  const root = element('section', 'game-lobby');
  const listeners = new Set();
  const audioControl = button('소리 켜기', unlockAudio, 'lobby-audio pixel-button');
  const current = lobby = { root, listeners, audioControl };
  const context = sharedAudio();
  const syncAudio = () => { audioControl.hidden = !context || context.state === 'running'; };
  context?.addEventListener('statechange', syncAudio);
  current.removeAudioListener = () => context?.removeEventListener('statechange', syncAudio);
  syncAudio();
  load().then(({ createLobby }) => {
    if (lobby !== current) return;
    current.instance = createLobby({
      root, audio: context, options: options(),
      get players() { return connected(); },
      onOptions(callback) {
        listeners.add(callback);
        return () => listeners.delete(callback);
      }
    });
  }).catch((error) => {
    console.error(error);
    if (lobby === current) root.textContent = '대기실의 추가 기능을 열지 못했어요.';
  });
  return current;
}

function closeGameLobby() {
  const current = lobby;
  if (!current) return;
  lobby = null;
  current.listeners.clear();
  current.removeAudioListener();
  try { current.instance?.dispose(); }
  catch (error) { console.error(error); }
  current.root.remove();
}

function renderLobby(changed = []) {
  const focused = content.contains(document.activeElement) ? document.activeElement.dataset.lobbyFocus : null;
  const gameLobbyFocus = lobby?.root.contains(document.activeElement) ? document.activeElement : null;
  const layout = element('div', 'home-layout');
  const main = element('section', 'main-column');
  const active = selected();
  const roster = connected().map((player) => lobbyPlayer(player, active.includes(player)));
  const seats = markedPlayers().map((player) => player.connected ? lobbyPlayer(player, active.includes(player))
    : { ...playerData(player), role: null, disconnected: true });
  main.append(heading(game.title, '폰에서 자리와 역할을 고르고 준비 상태를 알려요.'), rosterGrid(seats, game.roles ?? [], { linkMarker: playerSignal }));
  const activity = activityCard(lobbyActivity);
  if (activity) main.append(activity);
  if (game.roles?.length) main.append(roleGrid(game.roles, roster));
  if (game.options.length) main.append(optionGrid(game.options, options(), optionAuthors.get(game.id), setOption, changed));
  const extra = openGameLobby();
  if (extra) main.append(extra.audioControl, extra.root);
  const actions = element('div', 'actions');
  const start = button('자세 맞추기', beginCalibration, 'primary');
  start.disabled = selected().length < game.players[0] || selected().some((player) => game.roles?.length && !player.role);
  actions.append(start, button('홈으로', goHome));
  main.append(actions);
  if (start.disabled) main.append(element('p', 'muted', `폰이 ${game.players[0]}대 이상 연결되고 역할을 고르면 시작할 수 있어요.`));
  const rail = element('aside', 'rail');
  rail.append(joinCard());
  layout.append(main, rail);
  content.replaceChildren(layout);
  if (focused) content.querySelector(`[data-lobby-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  else gameLobbyFocus?.focus({ preventScroll: true });
}

function beginCalibration() {
  if (phase !== 'lobby' || selected().length < game.players[0]) return;
  racers = selected();
  for (const player of racers) prepareCalibration(player);
  changeScene('calibrate');
  renderCalibration();
  broadcast();
  maybeStart();
}

function prepareCalibration(player, steps = []) {
  Object.assign(player, { calibration: steps, step: steps.length, progress: 0, feedback: '', readyAt: performance.now() });
  if (steps.length < game.calibration.length) savedCalibration.delete(player);
}

function updateEpoch(player, epoch) {
  if (!Number.isSafeInteger(epoch) || epoch < 0 || epoch <= (player.epoch ?? -1)) return;
  player.epoch = epoch;
  if (rematch) maybeStart();
  else if (phase === 'calibrate' && racers.includes(player)) {
    prepareCalibration(player);
    drawingCalibration?.(player);
    snapshot(player);
  }
}

function replay(by) {
  if (phase !== 'results') return;
  run++;
  rematch = { by: playerMark(by), prepared: new Map(), known: new Set(racers), count: 0 };
  advanceRematch();
}

function advanceRematch() {
  const staying = racers.filter((player) => player.connected);
  const next = [...staying, ...connected().filter((player) => !staying.includes(player))].slice(0, game.players[1]);
  let changed = next.length !== racers.length;
  const used = new Set(staying.map(({ slot }) => slot));
  for (const player of next) {
    if (!staying.includes(player)) {
      player.slot = slots.assign(player.tab, player.slot, used);
      slots.remember(player.tab, player.slot);
      used.add(player.slot);
      if (!rematch.known.has(player)) player.role = null;
      rematch.known.add(player);
      changed = true;
    }
    if (!rematch.prepared.has(player) || rematch.prepared.get(player) !== player.epoch) {
      prepareCalibration(player, reuseCalibration(savedCalibration.get(player), game, player.epoch) ?? []);
      rematch.prepared.set(player, player.epoch);
      changed = true;
    }
  }
  fillRoles(next);
  racers = next.sort((a, b) => a.slot - b.slot);
  if (racers.length < game.players[0]) {
    if (phase === 'countdown' && !rematch.count && !changed) return;
    clearTimeout(countdownTimer);
    if (phase !== 'countdown') changeScene('countdown');
    renderCountdown(0);
  } else if (racers.some((player) => player.step < game.calibration.length)) {
    if (phase === 'calibrate' && !changed) return;
    if (phase !== 'calibrate') changeScene('calibrate');
    renderCalibration();
    broadcast();
  } else if (phase !== 'countdown' || changed || !rematch.count) {
    startCountdown();
  }
}

function rematchRequest() {
  return element('p', 'panel rematch-request', rematchRequestText(rematch.by));
}

function renderCountdown(count) {
  rematch.count = count;
  const summary = count ? '곧 새 게임을 시작해요.' : `폰이 ${game.players[0]}대 이상 연결되면 시작해요.`;
  const panel = element('section', 'panel rematch-countdown');
  panel.append(heading(game.title, summary), rematchRequest());
  if (count) panel.append(element('strong', 'rematch-number', String(count)));
  panel.append(button('대기실로', backToLobby, 'back-button'));
  content.replaceChildren(panel);
  broadcast();
}

function startCountdown() {
  clearTimeout(countdownTimer);
  if (phase !== 'countdown') changeScene('countdown');
  const deadline = performance.now() + 3000;
  const tick = () => {
    const remaining = deadline - performance.now();
    if (remaining <= 0) {
      startPlay();
      return;
    }
    const count = Math.ceil(remaining / 1000);
    renderCountdown(count);
    countdownTimer = setTimeout(tick, Math.ceil(remaining - (count - 1) * 1000));
  };
  tick();
}

function backToLobby() {
  if (phase !== 'calibrate' && phase !== 'countdown') return;
  run++;
  racers = [];
  fillRoles();
  changeScene('lobby');
  renderLobby();
  broadcast();
}

function calibrationAction(player, event) {
  const step = game.calibration[player.step];
  if (!step || event.step !== player.step || (event.epoch !== undefined && event.epoch !== player.epoch)) return;
  if (event.type === 'progress' && Number.isFinite(event.progress)) {
    player.progress = Math.max(0, Math.min(1, event.progress));
    player.feedback = event.feedback === 'done' || event.feedback === 'skipped' ? event.feedback : '';
    drawingCalibration?.(player);
  }
  if (event.type !== 'complete') return;
  if (event.skipped && performance.now() - player.readyAt < 4900) {
    snapshot(player);
    return;
  }
  const result = { kind: step.kind, skipped: event.skipped === true };
  if (!result.skipped && finiteOrientation(event.orientation)) {
    result.orientation = event.orientation;
    if (step.kind === 'aim-center') result.zero = event.orientation;
  }
  player.calibration.push(result);
  player.step++;
  if (player.step === game.calibration.length) {
    const saved = rememberCalibration(game, player.epoch, player.calibration);
    if (saved) savedCalibration.set(player, saved);
  }
  player.progress = 0;
  player.feedback = '';
  player.readyAt = performance.now();
  drawingCalibration?.(player);
  snapshot(player);
  maybeStart();
}

function maybeStart() {
  if (rematch) {
    advanceRematch();
    return;
  }
  if (phase !== 'calibrate') return;
  const here = racers.filter((player) => player.connected);
  if (here.length >= game.players[0] && here.every((player) => player.step >= game.calibration.length)) startPlay();
}

function renderCalibration() {
  const grid = element('div', 'cal-grid');
  const entries = new Map();
  for (const player of racers) {
    const card = element('article', 'panel cal-card');
    grid.append(card);
    entries.set(player.id, { card });
  }
  drawingCalibration = (player) => {
    const entry = entries.get(player.id);
    if (!entry) return;
    const step = game.calibration[player.step];
    const complete = !step;
    if (entry.step !== player.step || entry.connected !== player.connected || entry.epoch !== player.epoch) {
      if (complete && rematch) {
        entry.card.replaceChildren(linkedPlayer(player), element('h2', '', '준비됐어요'));
        Object.assign(entry, { step: player.step, connected: player.connected, epoch: player.epoch, art: null });
        return;
      }
      const previous = player.calibration.at(-1);
      const status = complete ? (previous?.skipped ? 'skipped' : 'done') : '';
      const art = guide(pose(), step ?? { kind: 'hold' }, complete ? 1 : player.progress, {
        color: player.color, read: () => player.input.alive ? player.input.state : null
      });
      const line = !player.connected ? '다시 연결하는 중이에요' : complete
        ? '준비됐어요' : stepText(step);
      entry.card.replaceChildren(
        linkedPlayer(player), art, element('h2', '', line),
        element('p', 'muted', complete ? (previous?.skipped ? '건너뛰었어요' : '자세를 맞췄어요') : `${player.step + 1} / ${game.calibration.length}`)
      );
      Object.assign(entry, { step: player.step, connected: player.connected, epoch: player.epoch, art, status });
    }
    if (entry.art) updateGuide(entry.art, complete ? 1 : player.progress, entry.status || player.feedback);
  };
  racers.forEach(drawingCalibration);
  const parts = [heading('자세를 맞춰요', game.calibration[0]?.kind === 'aim-center' ? poseText.gun : poseText[pose()])];
  if (rematch) parts.push(rematchRequest());
  content.replaceChildren(...parts, grid, button('대기실로 돌아가기', backToLobby, 'back-button'));
}

async function startPlay(preview = false) {
  if (preview ? phase !== 'home' : phase !== 'calibrate' && phase !== 'countdown') return;
  demo = preview;
  if (demo) {
    run++;
    racers = Array.from({ length: game.players[0] }, (_, index) => ({
      id: -(index + 1), slot: index + 1, name: `P${index + 1}`, color: playerColors[index],
      role: game.roles?.[index % game.roles.length]?.id ?? null, calibration: [], input: new PadInput(), get link() { return measuring; },
      send() {}, buzz() {}
    }));
  } else {
    for (const player of racers) {
      for (const { kind } of game.calibration.slice(player.calibration.length)) {
        player.calibration.push({ kind, skipped: true });
      }
    }
  }
  changeScene('play');
  loadError = '';
  stage.replaceChildren(element('p', 'loading-game', '게임을 여는 중이에요…'));
  playTools.replaceChildren(button(demo ? '시연 닫기' : '게임 끝내기', demo ? stopPlay : askToEnd), playFullscreen);
  if (audio?.state !== 'running') playTools.append(button('소리 켜기', (event) => { unlockAudio(); event.currentTarget.remove(); }));
  if (!demo) {
    refreshPlayLinks();
    updatePlayerLinks();
  }
  broadcast();
  sharedAudio();
  const starting = run;
  const currentGame = game;
  try {
    const module = await importGame(game.id);
    if (phase !== 'play' || run !== starting) return;
    stage.replaceChildren();
    const events = gameListeners;
    const ending = endListeners;
    const instance = module.createGame({
      stage, players: racers, options: { ...options() }, audio: audio ?? null, demo,
      onPadEvent(callback) { events.add(callback); return () => events.delete(callback); },
      onEnd(callback) { ending.add(callback); return () => ending.delete(callback); },
      finish(rows) { if (!demo && starting === run && phase === 'play') showResults(rows); }
    });
    if (phase !== 'play' || run !== starting) instance.dispose();
    else {
      gameInstance = instance;
      const pending = earlyPadEvents.splice(0);
      for (const args of pending) {
        if (phase !== 'play') break;
        for (const callback of events) callback(...args);
      }
      if (endTimer) requestEndCallbacks();
    }
  } catch (error) {
    console.error(error);
    if (phase !== 'play' || run !== starting) return;
    loadError = `${currentGame.title}을 열지 못했어요. 다시 시도해 주세요.`;
    goHome();
  }
}

function disposeGame() {
  clearTimeout(endTimer);
  endTimer = 0;
  gameInstance?.dispose();
  gameInstance = null;
  gameListeners = new Set();
  endListeners = new Set();
  earlyPadEvents = [];
  stage.replaceChildren();
}

function stopPlay() {
  if (demo) {
    goHome();
    return;
  }
  if (phase !== 'play' || endTimer) return;
  const endingRun = run;
  endTimer = setTimeout(() => {
    if (phase === 'play' && run === endingRun) showResults([]);
  }, 1500);
  const endButton = playTools.firstElementChild;
  endButton.textContent = '결과를 기다려요…';
  endButton.disabled = true;
  requestEndCallbacks();
}

function requestEndCallbacks() {
  for (const callback of [...endListeners]) {
    if (phase !== 'play') break;
    try { Promise.resolve(callback()).catch(console.error); }
    catch (error) { console.error(error); }
  }
}

function askToEnd() {
  if (phase !== 'play' || demo || endTimer || endDialog.open) return;
  const title = element('h2', '', '게임을 끝낼까요?');
  title.id = 'end-title';
  const actions = element('div', 'actions');
  const keepPlaying = button('계속하기', () => endDialog.close(), 'primary');
  keepPlaying.autofocus = true;
  actions.append(keepPlaying, button('게임 끝내기', () => {
    endDialog.close();
    stopPlay();
  }));
  endDialog.replaceChildren(title, element('p', 'muted', '지금까지의 결과를 보여 드려요.'), actions);
  endDialog.showModal();
}

function goHome() {
  disposeGame();
  if (demo) demo = false;
  racers = [];
  renderHome();
  broadcast();
}

async function showResults(rows) {
  changeScene('results');
  disposeGame();
  resultRows = racers.map((player) => {
    const row = rows.find(({ playerId }) => playerId === player.id);
    return {
      playerId: player.id, score: Number.isFinite(row?.score) ? row.score : null,
      detail: typeof row?.detail === 'string' ? row.detail : '', status: null, rank: null
    };
  }).sort((a, b) => {
    if (a.score === null) return b.score === null ? 0 : 1;
    if (b.score === null) return -1;
    return game.score.better === 'lower' ? a.score - b.score : b.score - a.score;
  });
  resultRows.forEach((row, index) => {
    if (row.score !== null) row.rank = index && row.score === resultRows[index - 1].score ? resultRows[index - 1].rank : index + 1;
  });
  const scores = resultRows.flatMap(({ playerId, score }) => {
    const player = players.get(playerId);
    return score !== null && player.connected ? [{ pad: player.wireId, score, playerId }] : [];
  });
  posting = scores.length > 0;
  resultsUnavailable = false;
  renderResults();
  broadcast();
  if (!posting) return;
  const recordedRun = run;
  const response = await json(`/api/rooms/${room}/results`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ game: game.id, variant: variant(), better: game.score.better,
      results: scores.map(({ pad, score }) => ({ pad, score })) })
  });
  if (phase !== 'results' || recordedRun !== run) return;
  posting = false;
  resultsUnavailable = !Array.isArray(response?.results);
  for (const entry of resultsUnavailable ? [] : response.results) {
    const playerId = scores.find(({ pad }) => pad === Number(entry.pad))?.playerId;
    const row = resultRows.find((item) => item.playerId === playerId);
    if (row && row.status !== 'saved' && row.status !== 'guest-saved') applyRecordStatus(row, entry);
  }
  renderResults();
  broadcast();
}

function applyRecordStatus(row, { status, attempt, claimUntil, expiresAt, nickname }) {
  Object.assign(row, { status, attempt, claimUntil, expiresAt, nickname });
}

function renderResults() {
  const list = element('ol', 'result-list');
  for (const row of resultRows) {
    const player = players.get(row.playerId);
    const item = element('li', 'panel result-row');
    const detail = element('span', 'muted', row.detail);
    let status;
    if (row.status === 'saved') status = 'Torch 기록을 저장했어요';
    else if (row.status === 'guest-saved') status = '비로그인 기록을 저장했어요';
    else if (row.status === 'pending' && !player.user) status = '폰에서 기록을 올릴 수 있어요';
    else if (posting && row.score !== null) status = '저장하는 중이에요…';
    if (status) detail.append(element('span', 'result-save', status));
    item.append(
      element('span', 'rank', row.rank ? `${row.rank}위` : '—'),
      linkedPlayer(player, { compact: true, name: row.nickname || player.name }),
      detail,
      element('strong', 'score', scoreText(row.score, game.score))
    );
    list.append(item);
  }
  const actions = element('div', 'actions');
  actions.append(button('한 번 더', () => replay(), 'primary'), button('대기실로', openLobby), button('홈으로', goHome));
  const summary = resultsUnavailable ? serverWaiting : `${game.title} · ${game.score.label}`;
  const title = heading('결과를 확인해요', summary);
  title.classList.add('results-intro');
  title.querySelector('h1').prepend(pixelIcon('trophy'));
  content.replaceChildren(title, list, element('p', 'muted guest-record-notice', guestRecordNotice),
    actions, resultBoard(game, variant(), room, { posting, openRecords: records.show }));
}

document.addEventListener('keydown', (event) => {
  if (fullscreen.handle(event)) return;
  if (event.key === 'Escape') {
    if (records.close()) {
      event.preventDefault();
      return;
    }
    if (event.repeat) {
      event.preventDefault();
      return;
    }
    if (endDialog.open) return;
    event.preventDefault();
    if (phase === 'play' && !demo) askToEnd();
    else if (phase === 'calibrate' || phase === 'countdown') backToLobby();
    else if (phase !== 'home') goHome();
    return;
  }
  if (phase !== 'home' || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  browse(event.key === 'ArrowRight' ? 1 : -1, 'focus');
  cards[games.indexOf(game)]?.card.focus();
});

json('/api/me').then((data) => {
  me = data?.user;
  account.replaceChildren(me ? element('span', 'chip', me.name) : loginLink('Torch로 로그인'));
});
refreshPlayers();
renderHome();
