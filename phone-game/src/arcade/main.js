import { HostLink } from '../shared/link.js';
import { PadInput } from '../shared/input.js';
import { linkReportMs, PadLinkHealth } from '../shared/link-health.js';
import { hostRoom, roomQr } from '../shared/room.js';
import { coverFor, defaultOptions, games, gameStartsRound, importGame, lobbyLoader, previewFor } from '../platform/catalog.js';
import { buildReloading, watchBuild } from '../platform/build-recovery.js';
import { withObjectParticle } from '../platform/korean.js';
import { rematchRequestText, rememberCalibration, reuseCalibration } from '../platform/rematch.js';
import { poseText, stepText } from '../platform/calibration.js';
import { mascot, pixelIcon } from '../platform/brand.js';
import { fullscreenControls } from '../platform/fullscreen.js';
import { controlHint, coverImage, gameBanner, gameBlurb, holdLabels, presentedRoles, sceneArt, tagsFor } from '../platform/game-presentation.js';
import { guide, poseIllustration, updateGuide } from '../platform/guide.js';
import { activityCard, optionGrid, rosterGrid } from '../platform/lobby-ui.js';
import { linkBadge, linkWarning, renderLinkBadge, showLinkNotice } from '../platform/link-ui.js';
import { assignRoomAvatars, avatarForSlot, avatarIcon, validAvatar } from '../platform/player-avatar.js';
import { cleanNickname, playerName, roomDisplayNames } from '../platform/player-name.js';
import { parTone, scoreStandingText, scoreText } from '../platform/record-format.js';
import { recordsPopup } from '../platform/record-dashboard.js';
import { addRoomRound, countedRoomRoundText, groupRoomRounds, partialResult, rankText, readRoomChoices, roomHistory, roomLeader, roomRoundText, roundWinners, saveRoomChoices, sharedRoomRounds, soloScoredResult } from '../platform/room-history.js';
import { addTeamVerdict, finishRound } from '../platform/team-result.js';
import { shellCue } from '../platform/shell-audio.js';
import { guestRecordNotice, recordsButton } from '../platform/records.js';
import { hostHref, padHref } from '../platform/room-navigation.js';
import { isPadTab, planLiveSeat, roomSlots } from '../platform/room-slots.js';
import { button, element, json, loginLink, playerColors, serverWaiting } from '../platform/ui.js';
import '../shared/room.css';
import '../platform/shell.css';
import '../platform/party-ui.css';
import '../platform/guide.css';
import './arcade.css';

const content = document.querySelector('#scene-content');
const shell = document.querySelector('#shell');
const lobbyDock = element('section', 'lobby-start-dock');
const lobbySound = button('소리 켜기', unlockAudio, 'lobby-audio');
lobbyDock.hidden = true;
shell.append(lobbyDock);
const stage = document.querySelector('#stage');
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
const recovered = watchBuild(captureHostState);
const records = recordsPopup({ host: true, roomRounds: () => history });
const slots = roomSlots(room);
const labAddress = hostHref('/lab/', room);
const labFooter = document.querySelector('.foot a');
labFooter.href = labAddress;
labFooter.textContent = '폰 점검';
const endDialog = document.createElement('dialog');
endDialog.className = 'panel end-dialog';
endDialog.setAttribute('aria-labelledby', 'end-title');
document.body.append(endDialog);

const players = new Map();
let displayNames = new Map();
const tabs = new Map();
const routes = new Map();
const qualities = new WeakMap();
const savedCalibration = new WeakMap();
const measuring = Object.freeze({ state: 'checking', delayMs: null, rate: null, direct: null, silentMs: null });
let playerCount = 0;
const remembered = readRoomChoices(room);
const choices = new Map(games.map((entry) => {
  const options = defaultOptions(entry);
  for (const { id, choices } of entry.options) {
    const saved = remembered.options?.[entry.id]?.[id];
    if (choices.some((choice) => choice.id === saved)) options[id] = saved;
  }
  return [entry.id, options];
}));
const optionAuthors = new Map(games.map((game) => [game.id, {}]));
let optionRevision = 0;
let game = games.find(({ id }) => id === (recovered?.game ?? remembered.game)) ?? games[0];
let phase = 'home';
let run = recovered?.run ?? 0;
let racers = [];
let resultRows = [];
let roundTeam = null;
let roundWinnerHeadline = null;
let gameInstance;
let gameListeners = new Set();
let endListeners = new Set();
let earlyPadEvents = [];
let audio;
let me;
let loadError = '';
let demo = false;
const captureQuery = new URLSearchParams(location.search);
const captureMode = captureQuery.get('hero') === '1' ? 'hero' : captureQuery.get('clean') === '1' ? 'clean' : null;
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
let loadTimer = 0;
let readyTimer = 0;
let countdownValue = 0;
let toolbarTimer = 0;
let identityTimer = 0;
let warningOffset = { x: 0, y: 0 };
let toolbarOffset = { x: 0, y: 0 };
let history = roomHistory(room);
let roundAccent;
let resultsShownAt = 0;
let roundKey = '';
let recoveringRound;
const demoBanner = element('aside', 'demo-banner');
const playIdentity = element('aside', 'play-identity');
playIdentity.hidden = true;
playIdentity.setAttribute('aria-label', '이번 판 플레이어');
document.body.append(demoBanner, playIdentity);

const options = () => choices.get(game.id);
const scoreFormat = (id) => games.find((entry) => entry.id === id)?.score;
const connected = () => [...players.values()].filter((player) => player.connected).sort((a, b) => a.slot - b.slot);
const markedPlayers = () => {
  const occupied = new Map(connected().map((player) => [player.slot, player]));
  for (const player of [...players.values()].reverse()) if (!occupied.has(player.slot)) occupied.set(player.slot, player);
  return [...occupied.values()].sort((a, b) => a.slot - b.slot);
};
const selected = () => connected().slice(0, game.players[1]);
const finiteOrientation = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const playerData = ({ id, slot, color, name, displayName, avatar, role, calibration }) =>
  ({ id, slot, color, name, displayName, avatar, role, calibration });
const lobbyPlayer = (player, active) => ({ ...playerData(player), ready: active && player.ready, active });
const playerMark = (player) => player ? { id: player.id, slot: player.slot, color: player.color, name: player.name, avatar: player.avatar } : { name: '컴퓨터' };
const pose = () => game.pose;
const variant = () => game.variant?.(options()) ?? 'default';

function sharedAudio() {
  if (audio === undefined) {
    try { audio = window.AudioContext ? new AudioContext() : null; }
    catch { audio = null; }
    if (audio) audio.addEventListener('statechange', () => { lobbySound.hidden = audio.state === 'running'; });
  }
  return audio;
}

function unlockAudio() {
  sharedAudio();
  if (audio?.state === 'suspended') audio.resume().catch(() => {});
}
document.addEventListener('pointerdown', unlockAudio, { capture: true });
document.addEventListener('keydown', unlockAudio, { capture: true });

function makeRoomPlayer(tab, wireId, saved = {}) {
  const id = saved.id ?? ++playerCount;
  playerCount = Math.max(playerCount, id);
  const player = {
    id, tab, slot: wireId, wireId, connected: false, user: null, nickname: '', role: null, calibration: [], ready: false, swap: null, ...saved,
    get color() { return playerColors[this.slot - 1]; },
    get name() { return displayNames.get(this.id) ?? playerName(this.nickname, this.user, this.slot); },
    get displayName() { return this.name; },
    get avatar() { return this.avatarChoice ?? this.defaultAvatar ?? avatarForSlot(this.slot); },
    get link() { return qualities.get(this)?.value ?? measuring; },
    input: new PadInput(),
    send: (message) => player.connected && link.send(player.wireId, { t: 'event', event: message, run }),
    buzz: (ms) => player.connected && link.send(player.wireId, { t: 'buzz', ms })
  };
  tabs.set(tab, player);
  players.set(id, player);
  return player;
}

function bindPlayer(wireId, tab) {
  const route = routes.get(wireId);
  if (!route || !isPadTab(tab)) return null;
  const player = tabs.get(tab) ?? makeRoomPlayer(tab, wireId);
  if (route.player && route.player !== player) disconnectPlayer(route.player);
  if (player.wireId !== wireId && routes.get(player.wireId)?.player === player) routes.get(player.wireId).player = null;
  const seat = planLiveSeat(player, connected(), phase === 'play' && !demo ? racers : [], slots.assign);
  if (!seat) return null;
  if (seat.holder) {
    seat.holder.slot = seat.moveTo;
    slots.remember(seat.holder.tab, seat.moveTo);
  }
  player.slot = seat.slot;
  slots.remember(tab, player.slot);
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
  if (phase === 'home' || phase === 'results') scene.roomRounds = sharedRoomRounds(history, scoreFormat);
  if (phase === 'play' && !demo) scene.paused = endDialog.open;
  if (inLobby) Object.assign(scene, { activity: lobbyActivity, swap: player.swap, optionAuthors: optionAuthors.get(game.id) });
  if (phase === 'calibrate' && active) scene.step = player.step;
  if (rematch && (phase === 'calibrate' || phase === 'countdown')) {
    scene.rematchBy = rematch.by;
  }
  if (phase === 'countdown') {
    scene.countdown = countdownValue;
    scene.accent = roundAccent;
  }
  if (phase === 'results') {
    scene.result = resultRows.find((row) => row.playerId === player.id) ?? null;
    scene.solo = resultRows.length === 1;
    if (roundTeam) scene.team = roundTeam;
    if (roundWinnerHeadline) scene.winnerHeadline = roundWinnerHeadline;
    scene.roundKey = roundKey;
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
  const node = element('span', 'chip player-chip');
  node.style.setProperty('--player-color', player.color);
  if (player.avatar) node.prepend(avatarIcon(player.avatar));
  node.append(element('span', 'player-label', text));
  node.title = text;
  return node;
}

function playerSignal(player, compact = false) {
  const badge = linkBadge(player.id, { compact });
  renderLinkBadge(badge, players.get(player.id)?.link ?? measuring, { duration: true });
  return badge;
}

function linkedPlayer(player, { compact = false, name = player.name } = {}) {
  const node = element('span', 'linked-player');
  node.style.setProperty('--player-color', player.color);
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
  const warnings = strip.querySelectorAll('.link-badge:is([data-state=poor],[data-state=offline],[data-state=asleep])').length;
  strip.toggleAttribute('data-many-warnings', warnings > 2);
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
  if (!playLink.hidden) positionPlayLinks();
}

function positionPlayLinks() {
  const rect = playLink.getBoundingClientRect();
  const left = rect.left - warningOffset.x;
  const top = rect.top - warningOffset.y;
  const panels = [...stage.querySelectorAll('.pixel-panel, .pixel-badge, .pixel-toast')]
    .map((panel) => panel.getBoundingClientRect())
    .filter((panel) => panel.width && panel.height && panel.height < innerHeight * .4);
  for (const y of [0, 44, 88, 132]) {
    for (const x of [0, -152, -304, -456]) {
      if (left + x < 8) continue;
      const overlaps = panels.some((panel) => left + x < panel.right + 5 && left + x + rect.width > panel.left - 5
        && top + y < panel.bottom + 5 && top + y + rect.height > panel.top - 5);
      if (overlaps) continue;
      if (warningOffset.x !== x || warningOffset.y !== y) {
        warningOffset = { x, y };
        playLink.style.translate = `${x}px ${y}px`;
      }
      return;
    }
  }
}

function positionToolbar() {
  const { left, top, width, height } = playTools.getBoundingClientRect();
  if (!width || !height) return;
  const origin = { x: left - toolbarOffset.x, y: top - toolbarOffset.y };
  const obstacles = [...stage.querySelectorAll('.pixel-panel, .pixel-badge, .pixel-toast, [data-hud-safe]')]
    .map((node) => node.getBoundingClientRect())
    .filter((rect) => rect.width && rect.height && rect.height < innerHeight * .45);
  if (!playLink.hidden) obstacles.push(playLink.getBoundingClientRect());
  const center = (innerWidth - width) / 2;
  const candidates = [
    origin, { x: origin.x - 170, y: origin.y }, { x: origin.x - 300, y: origin.y },
    { x: center, y: 12 }, { x: center, y: 64 },
    { x: origin.x, y: origin.y - 120 }, { x: 12, y: origin.y }
  ];
  const position = candidates.find(({ x, y }) => x >= 8 && y >= 8 && x + width <= innerWidth - 8
    && !obstacles.some((rect) => x < rect.right + 8 && x + width > rect.left - 8
      && y < rect.bottom + 8 && y + height > rect.top - 8)) ?? origin;
  toolbarOffset = { x: position.x - origin.x, y: position.y - origin.y };
  playTools.style.translate = `${toolbarOffset.x}px ${toolbarOffset.y}px`;
}

function showPlayIdentity() {
  if (demo || !racers.length) return;
  playIdentity.replaceChildren(...racers.map((player) => chip(player)));
  playIdentity.hidden = false;
  const { width, height } = playIdentity.getBoundingClientRect();
  const obstacles = [...stage.querySelectorAll('.pixel-panel, .pixel-badge, .pixel-toast, [data-hud-safe]')]
    .map((node) => node.getBoundingClientRect())
    .filter((rect) => rect.width && rect.height && rect.height < innerHeight * .45);
  const candidates = [
    { x: 14, y: 14 }, { x: innerWidth - width - 14, y: 14 },
    { x: innerWidth - width - 220, y: 14 }, { x: 14, y: 155 },
    { x: innerWidth - width - 14, y: 150 }, { x: (innerWidth - width) / 2, y: 12 }
  ];
  const chosen = candidates.find(({ x, y }) => x >= 8 && y + height < innerHeight - 8
    && !obstacles.some((rect) => x < rect.right + 8 && x + width > rect.left - 8
      && y < rect.bottom + 8 && y + height > rect.top - 8));
  if (!chosen) {
    playIdentity.hidden = true;
    return;
  }
  Object.assign(playIdentity.style, { left: chosen.x + 'px', top: chosen.y + 'px' });
  identityTimer = setTimeout(() => { playIdentity.hidden = true; }, 2600);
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

function refresh(arriving) {
  const visible = new Set([...markedPlayers(), ...racers.filter(({ id }) => id > 0)]);
  if (arriving && visible.delete(arriving)) visible.add(arriving);
  assignRoomAvatars(visible);
  displayNames = roomDisplayNames(visible);
  refreshPlayers();
  if (phase === 'lobby') renderLobby();
  if (phase === 'calibrate') renderCalibration();
  if (phase === 'results') renderResults();
  if (phase === 'play' && !demo) refreshPlayLinks();
  if (phase === 'home') {
    if (connected().length && previewFocus?.source === 'attract') {
      previewFocus = null;
      updateCards();
    }
    renderParty();
  }
}

const link = new HostLink(room, {
  status(status) {
    relayStatus = status;
    updateRelayStatus();
  },
  join(id, user) {
    routes.set(id, { user: user ?? null, player: null });
  },
  leave(id) {
    const player = routes.get(id)?.player;
    routes.delete(id);
    if (!player) return;
    disconnectPlayer(player);
    if (loadTimer && !demo && racers.filter((entry) => entry.connected).length < game.players[0]) {
      cancelGameLoad('폰 연결을 확인하고 다시 시작해 주세요.');
      return;
    }
    if (phase === 'lobby') fillRoles();
    refresh();
    broadcast();
    maybeStart();
  },
  user(id, user) {
    const route = routes.get(id);
    if (!route) return;
    route.user = user;
    if (route.player) route.player.user = user;
    refresh();
    broadcast();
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
      if (event.avatar === null || validAvatar(event.avatar)) player.avatarChoice = event.avatar;
      if (phase === 'lobby') fillRoles();
      refresh(wasConnected ? undefined : player);
      broadcast();
      if (!wasConnected) shellCue(audio, 'join');
      maybeStart();
      return;
    }
    const player = routes.get(id)?.player;
    if (!player?.connected) return;
    if (event.type === 'nickname') {
      player.nickname = cleanNickname(event.nickname);
      if (validAvatar(event.avatar)) player.avatarChoice = event.avatar;
      refresh();
      broadcast();
      return;
    }
    if (event.run !== run || event.phase !== (demo ? 'demo' : phase)) return;
    if (demo) {
      if (event.type === 'back') stopPlay();
      if (event.type === 'demo-join' && !captureMode) { goHome(); openLobby(); }
      return;
    }
    if (phase === 'home') {
      if (event.type === 'browse' && [-1, 1].includes(event.direction)) browse(event.direction, 'remote', player);
      if (event.type === 'select') {
        const entry = games.find(({ id }) => id === event.game);
        if (entry) selectGame(entry, 'remote', player);
        openLobby();
      }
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
  const check = element('a', 'room-check', '폰 점검');
  check.href = labAddress;
  details.append(element('span', 'muted', '폰으로 QR을 찍어요'), element('strong', 'room-code', room), relaySignal(), check);
  card.append(qrBox, details);
  return card;
}

function heading(title, summary) {
  const intro = element('div', 'intro');
  intro.append(element('h1', '', title), element('p', 'muted', summary));
  return intro;
}

function changeScene(next) {
  if (phase !== next) records.close({ focus: false });
  if (next !== 'lobby') closeGameLobby();
  if (next !== 'lobby') clearTimeout(readyTimer);
  if (next !== 'play') endDialog.close();
  if (next !== 'countdown') clearTimeout(countdownTimer);
  if (next !== 'countdown' && next !== 'calibrate') rematch = null;
  if (next !== 'calibrate') recoveringRound = null;
  phase = next;
  shell.hidden = next === 'play';
  lobbyDock.hidden = next !== 'lobby';
  stage.hidden = next !== 'play';
  playTools.hidden = next !== 'play' || Boolean(demo && captureMode);
  playLink.hidden = true;
  demoBanner.hidden = next !== 'play' || !demo || Boolean(captureMode);
  shell.classList.toggle('themed-shell', ['lobby', 'calibrate', 'countdown', 'results'].includes(next));
  if (shell.classList.contains('themed-shell')) sceneArt(shell, game);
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
  broadcast();
}

let cards = [];
let previewFocus = null;
let spotlight;
let party;
let playingPreview = '';
let attractIndex = 0;

function updateCards() {
  for (const { game: entry, card } of cards) card.setAttribute('aria-pressed', String(entry === game));
  if (!spotlight) return;
  const entry = previewFocus?.game ?? game;
  if (spotlight.entry !== entry) {
    spotlight.entry = entry;
    spotlight.cover.src = coverFor(entry.id);
    spotlight.video.poster = spotlight.cover.src;
    spotlight.name.textContent = entry.title;
    spotlight.blurb.textContent = gameBlurb(entry);
  }
  const next = phase === 'home' && !document.hidden && previewFocus ? previewFor(entry.id) ?? '' : '';
  if (playingPreview === next) return;
  const { video } = spotlight;
  video.removeAttribute('data-playing');
  video.pause();
  playingPreview = next;
  if (!next) {
    video.removeAttribute('src');
    video.load();
    return;
  }
  video.src = next;
  video.play().catch(() => {});
}

function clearPreview(entry, source) {
  if (previewFocus?.game !== entry || previewFocus.source !== source) return;
  previewFocus = null;
  updateCards();
}

document.addEventListener('visibilitychange', updateCards);
setInterval(() => {
  if (phase !== 'home' || connected().length || document.hidden ||
      matchMedia('(prefers-reduced-motion: reduce)').matches || (previewFocus && previewFocus.source !== 'attract')) return;
  previewFocus = { game: games[attractIndex++ % games.length], source: 'attract' };
  updateCards();
}, 9500);

function browse(direction, source, by) {
  const index = (games.indexOf(game) + direction + games.length) % games.length;
  selectGame(games[index], source, by);
  cards[index]?.card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function historyCard() {
  const section = element('section', 'room-rounds');
  section.append(element('h2', '', '오늘 우리 방'));
  const last = history.at(-1);
  if (!last) section.append(element('p', 'muted', '첫 게임을 하면 여기에 우리 방 기록이 쌓여요.'));
  else {
    const recent = groupRoomRounds(history, scoreFormat).slice(-4).reverse();
    const line = (group) => group.round.game + ' · ' + countedRoomRoundText(group);
    section.append(element('p', '', line(recent[0])));
    const streak = [...history].reverse().findIndex((entry) => !last.winnerKey || entry.winnerKey !== last.winnerKey);
    const wins = streak === -1 ? history.length : streak;
    if (wins > 1) section.append(element('strong', 'streak', last.winner + ' ' + wins + '연승!'));
    const more = element('ol', 'room-round-list');
    for (const group of recent.slice(1)) {
      more.append(element('li', '', line(group)));
    }
    section.append(more);
  }
  return section;
}

function renderParty() {
  if (!party?.isConnected) return;
  const phones = connected();
  party.querySelector('.party-count').textContent = phones.length + ' / 4';
  const seats = party.querySelector('.party-seats');
  seats.replaceChildren();
  for (let slot = 1; slot <= 4; slot++) {
    const player = phones.find((entry) => entry.slot === slot);
    const tile = element('div', 'party-seat');
    tile.style.setProperty('--player-color', playerColors[slot - 1]);
    if (player) {
      tile.dataset.filled = '';
      tile.append(avatarIcon(player.avatar), element('strong', '', player.name));
    } else {
      tile.append(element('span', 'party-empty', '+'), element('span', '', 'QR로 들어와요'));
    }
    seats.append(tile);
  }
}

function renderHome() {
  changeScene('home');
  const layout = element('div', 'home-layout home-arcade');
  const main = element('section', 'main-column');
  party = element('section', 'party-panel panel');
  const intro = element('div', 'party-intro');
  intro.append(mascot('party-mascot'), heading('함께 할 게임을 골라요', ''));
  intro.querySelector('p').remove();
  intro.append(element('strong', 'party-count'));
  party.append(intro, element('div', 'party-seats'));
  main.append(party);
  const grid = element('div', 'cards');
  cards = games.map((entry) => {
    const card = button('', () => { selectGame(entry); openLobby(); }, 'game-card');
    card.setAttribute('aria-label', entry.title);
    card.dataset.game = entry.id;
    const media = element('div', 'card-media');
    media.append(coverImage(entry, 'card-cover'));
    const currentVariant = entry.variant?.(choices.get(entry.id)) ?? 'default';
    const leader = roomLeader(history, entry, currentVariant);
    if (leader) {
      const record = entry.score.unit === 'par' ? roomRoundText(leader, entry.score) : leader.winner || leader.holder;
      media.append(element('span', 'card-room-leader', `오늘의 1위 · ${record}`));
    }
    const copy = element('div', 'card-copy');
    const tags = element('span', 'card-tags');
    for (const tag of tagsFor(entry)) tags.append(element('span', '', tag));
    copy.append(element('strong', '', entry.title), tags);
    card.append(media, copy);
    card.addEventListener('pointerenter', () => selectGame(entry, 'pointer'));
    card.addEventListener('focus', () => selectGame(entry, 'focus'));
    card.addEventListener('pointerleave', () => clearPreview(entry, 'pointer'));
    card.addEventListener('blur', () => clearPreview(entry, 'focus'));
    grid.append(card);
    return { game: entry, card };
  });
  main.append(grid);
  if (loadError) main.append(element('p', 'muted', loadError));
  const rail = element('aside', 'rail');
  const selection = element('section', 'panel game-spotlight');
  const media = element('div', 'spotlight-media');
  const cover = coverImage(game, 'spotlight-cover');
  const video = element('video', 'spotlight-preview');
  Object.assign(video, { muted: true, defaultMuted: true, loop: true, playsInline: true, preload: 'metadata' });
  video.setAttribute('aria-hidden', 'true');
  video.addEventListener('playing', () => { if (video === spotlight.video && playingPreview) video.dataset.playing = ''; });
  video.addEventListener('error', () => video.removeAttribute('data-playing'));
  media.append(cover, video);
  const name = element('h2');
  const blurb = element('p', 'muted');
  spotlight = { name, blurb, video, cover };
  playingPreview = '';
  const actions = element('div', 'actions');
  const demoButton = button('게임 시연 보기', () => {
    if (previewFocus?.source === 'attract') selectGame(spotlight.entry);
    startPlay(true);
  });
  demoButton.dataset.action = 'demo';
  actions.append(button('대기실 열기', () => {
    if (previewFocus?.source === 'attract') selectGame(spotlight.entry);
    openLobby();
  }, 'primary'), demoButton);
  selection.append(media, name, blurb, actions);
  rail.append(joinCard(), selection, historyCard(), recordsButton((opener) => records.show(game, room, null, opener)));
  layout.append(main, rail);
  content.replaceChildren(layout);
  renderParty();
  updateCards();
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
  saveRoomChoices(room, choices, game.id);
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
  if (event.type === 'lobby-ready' && selected().includes(player)) {
    if (!player.ready && event.ready === true) shellCue(audio, 'ready');
    player.ready = event.ready === true;
  }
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
  const current = lobby = { root, listeners };
  const context = sharedAudio();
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
    if (buildReloading()) return;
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
  try { current.instance?.dispose(); }
  catch (error) { console.error(error); }
  current.root.remove();
}

function canStartLobby() {
  const active = selected();
  return active.length >= game.players[0] && active.every((player) => player.ready && (!game.roles?.length || player.role));
}

function renderLobby(changed = []) {
  const focused = content.contains(document.activeElement) || lobbyDock.contains(document.activeElement)
    ? document.activeElement.dataset.lobbyFocus : null;
  const gameLobbyFocus = lobby?.root.contains(document.activeElement) ? document.activeElement : null;
  const layout = element('div', 'home-layout lobby-layout');
  const main = element('section', 'main-column');
  const active = selected();
  const roles = presentedRoles(game);
  const seats = markedPlayers().map((player) => player.connected ? lobbyPlayer(player, active.includes(player))
    : { ...playerData(player), role: null, disconnected: true });
  main.append(gameBanner(game, heading(game.title, gameBlurb(game))),
    rosterGrid(seats, roles, { linkMarker: (player) => playerSignal(player, true), afterSlot(slot) {
      const player = active.find((entry) => entry.slot === slot);
      if (!player || !roles.length) return null;
      const picker = element('details', 'seat-role-picker');
      const choices = element('div', 'choice-segments');
      for (const role of roles) {
        const choice = button(role.name, () => lobbyAction(player, { type: 'role', role: role.id }), 'choice-segment');
        choice.setAttribute('aria-pressed', String(player.role === role.id));
        choices.append(choice);
      }
      picker.append(element('summary', '', '역할 바꾸기'), choices);
      return picker;
    } }));
  const activity = activityCard(lobbyActivity);
  if (activity) main.append(activity);
  if (loadError) main.append(element('p', 'panel game-load-notice', loadError));
  if (game.options.length) main.append(optionGrid(game.options, options(), optionAuthors.get(game.id), setOption, changed));
  const extra = openGameLobby();
  const rail = element('aside', 'rail');
  const help = element('section', 'panel lobby-help');
  help.append(element('h2', '', '이렇게 플레이해요'), poseIllustration(game.pose), element('strong', 'lobby-pose', holdLabels[game.pose]),
    element('p', '', controlHint(game)));
  for (const role of roles.filter(({ roleHint }) => roleHint)) {
    help.append(element('p', 'lobby-role-hint', role.name + ' · ' + role.roleHint));
  }
  rail.append(joinCard());
  if (extra) rail.append(extra.root);
  const hero = sceneArt(element('div', 'lobby-art'), game);
  hero.setAttribute('aria-hidden', 'true');
  main.append(help);
  rail.append(hero);
  layout.append(main, rail);

  const readiness = element('div', 'lobby-readiness');
  readiness.append(element('strong', '', active.filter((player) => player.ready).length + ' / ' + active.length + ' 준비'),
    element('span', 'muted', active.length < game.players[0] ? '폰을 연결해 주세요.' : '모두 준비하면 시작해요.'));
  const start = button('자세 맞추기', beginCalibration, 'primary');
  start.disabled = !canStartLobby();
  start.dataset.lobbyFocus = 'start';
  const sound = sharedAudio();
  lobbySound.hidden = !sound || sound.state === 'running';
  lobbyDock.replaceChildren(readiness, lobbySound, button('홈으로', goHome), start);
  content.replaceChildren(layout);
  clearTimeout(readyTimer);
  if (!start.disabled) readyTimer = setTimeout(beginCalibration, 420);
  if (focused) shell.querySelector('[data-lobby-focus="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true });
  else gameLobbyFocus?.focus({ preventScroll: true });
}

function beginCalibration() {
  if (phase !== 'lobby' || !canStartLobby()) return;
  roundAccent = null;
  racers = selected();
  for (const player of racers) {
    const steps = reuseCalibration(savedCalibration.get(player), game, player.epoch) ?? [];
    prepareCalibration(player, steps);
  }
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
  if (rematch) rematch.count = count;
  countdownValue = count;
  const summary = count ? '곧 새 게임을 시작해요.' : `폰이 ${game.players[0]}대 이상 연결되면 시작해요.`;
  const panel = sceneArt(element('section', 'rematch-countdown round-countdown'), game);
  if (roundAccent) panel.style.setProperty('--round-accent', roundAccent);
  panel.append(heading(game.title, summary));
  if (rematch) panel.append(rematchRequest());
  if (count) panel.append(element('strong', 'rematch-number', String(count)));
  if (count) panel.append(element('p', 'countdown-tip', controlHint(game)));
  panel.append(button('대기실로', backToLobby, 'back-button'));
  content.replaceChildren(panel);
  broadcast();
}

function startCountdown() {
  clearTimeout(countdownTimer);
  if (gameStartsRound(game)) {
    startPlay();
    return;
  }
  if (phase !== 'countdown') changeScene('countdown');
  const deadline = performance.now() + 3000;
  const tick = () => {
    const remaining = deadline - performance.now();
    if (remaining <= 0) {
      shellCue(audio, 'start');
      startPlay();
      return;
    }
    const count = Math.ceil(remaining / 1000);
    shellCue(audio, 'tick');
    renderCountdown(count);
    countdownTimer = setTimeout(tick, Math.ceil(remaining - (count - 1) * 1000));
  };
  tick();
}

function backToLobby() {
  if (phase !== 'calibrate' && phase !== 'countdown') return;
  run++;
  racers = [];
  for (const player of connected()) player.ready = false;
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
  if (!result.skipped) shellCue(audio, 'step');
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
  if (recoveringRound && here.length < racers.length && performance.now() < recoveringRound.until) return;
  if (here.length >= game.players[0] && here.every((player) => player.step >= game.calibration.length)) {
    racers = here;
    if (recoveringRound?.phase === 'play') startPlay();
    else startCountdown();
  }
}

function renderCalibration() {
  const grid = element('div', 'cal-grid');
  grid.dataset.count = racers.length;
  const entries = new Map();
  for (const player of racers) {
    const card = element('article', 'panel cal-card');
    card.style.setProperty('--player-color', player.color);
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
        entry.card.replaceChildren(linkedPlayer(player, { compact: true }), element('h2', '', '준비됐어요'));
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
        linkedPlayer(player, { compact: true }), art, element('h2', '', line),
        element('p', 'muted', complete ? (previous?.skipped ? '건너뛰었어요' : '자세를 맞췄어요') : `${player.step + 1} / ${game.calibration.length}`)
      );
      Object.assign(entry, { step: player.step, connected: player.connected, epoch: player.epoch, art, status });
    }
    if (entry.art) updateGuide(entry.art, complete ? 1 : player.progress, entry.status || player.feedback);
  };
  const parts = [gameBanner(game, heading('자세를 맞춰요', game.calibration[0]?.kind === 'aim-center' ? poseText.gun : poseText[pose()]))];
  racers.forEach(drawingCalibration);
  if (rematch) parts.push(rematchRequest());
  content.replaceChildren(...parts, grid, button('대기실로 돌아가기', backToLobby, 'back-button'));
}

function revealToolbar() {
  if (phase !== 'play' || playTools.hidden) return;
  const wasIdle = Object.hasOwn(playTools.dataset, 'idle');
  clearTimeout(toolbarTimer);
  playTools.removeAttribute('data-idle');
  if (wasIdle) positionToolbar();
  toolbarTimer = setTimeout(() => { playTools.dataset.idle = ''; }, 3000);
}

document.addEventListener('pointermove', revealToolbar, { passive: true });
playTools.addEventListener('focusin', revealToolbar);
addEventListener('resize', () => { if (phase === 'play') positionToolbar(); });

function cancelGameLoad(message = '') {
  const preview = demo;
  loadError = message;
  goHome();
  if (!preview) openLobby();
}

async function startPlay(preview = false) {
  const ready = phase === 'calibrate' || phase === 'countdown' || (phase === 'results' && rematch);
  if (preview ? phase !== 'home' : !ready) return;
  if (!preview && !rematch) {
    racers = racers.filter((player) => player.connected);
    if (racers.length < game.players[0]) {
      backToLobby();
      return;
    }
  }
  demo = preview;
  if (demo) {
    run++;
    racers = Array.from({ length: game.players[0] }, (_, index) => ({
      id: -(index + 1), slot: index + 1, name: `봇 ${index + 1}`, displayName: `봇 ${index + 1}`,
      avatar: avatarForSlot(index + 1), color: playerColors[index],
      role: game.roles?.[index % game.roles.length]?.id ?? null, calibration: [], input: new PadInput(), get link() { return measuring; },
      send() {}, buzz() {}
    }));
  } else {
    roundKey = crypto.randomUUID?.() ?? `${Date.now()}-${run}`;
    saveRoomChoices(room, choices, game.id);
    for (const player of racers) {
      for (const { kind } of game.calibration.slice(player.calibration.length)) {
        player.calibration.push({ kind, skipped: true });
      }
    }
  }
  changeScene('play');
  if (demo && !captureMode) {
    const join = element('a', 'demo-qr qr');
    join.href = url.href;
    join.target = '_blank';
    join.rel = 'noopener';
    join.setAttribute('aria-label', '폰 컨트롤러를 새 탭에서 열어요');
    join.innerHTML = qr;
    demoBanner.replaceChildren(join, heading('시연 중', '폰으로 참여하면 시작해요'), button('시연 닫기', stopPlay));
  }
  loadError = '';
  const loading = element('div', 'loading-game pixel-ui');
  const wait = element('p', '', '게임을 여는 중이에요…');
  wait.setAttribute('role', 'status');
  loading.append(wait, button(demo ? '시연 닫기' : '대기실로', () => cancelGameLoad(), 'pixel-button'));
  stage.replaceChildren(loading);
  loadTimer = setTimeout(() => cancelGameLoad('게임을 여는 데 시간이 오래 걸려요. 다시 시도해 주세요.'), 10000);
  playTools.replaceChildren(button(demo ? '시연 닫기' : '게임 끝내기', demo ? stopPlay : askToEnd), playFullscreen);
  if (audio?.state !== 'running') playTools.append(button('소리 켜기', (event) => { unlockAudio(); event.currentTarget.remove(); }));
  revealToolbar();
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
    if (!demo) {
      racers = racers.filter((player) => player.connected);
      if (racers.length < game.players[0]) {
        cancelGameLoad('폰 연결을 확인하고 다시 시작해 주세요.');
        return;
      }
    }
    stage.replaceChildren();
    const events = gameListeners;
    const ending = endListeners;
    const instance = module.createGame({
      stage, players: racers, options: { ...options() }, audio: audio ?? null, demo,
      presentation: demo ? captureMode ?? undefined : undefined,
      get paused() { return endDialog.open; },
      onPadEvent(callback) { events.add(callback); return () => events.delete(callback); },
      onEnd(callback) { ending.add(callback); return () => ending.delete(callback); },
      finish(rows, options) { if (!demo && starting === run && phase === 'play') showResults(rows, options); }
    });
    if (phase !== 'play' || run !== starting) instance.dispose();
    else {
      clearTimeout(loadTimer);
      loadTimer = 0;
      gameInstance = instance;
      positionToolbar();
      showPlayIdentity();
      const pending = earlyPadEvents.splice(0);
      for (const args of pending) {
        if (phase !== 'play') break;
        for (const callback of events) callback(...args);
      }
      if (endTimer) requestEndCallbacks();
    }
  } catch (error) {
    console.error(error);
    if (buildReloading() || phase !== 'play' || run !== starting) return;
    cancelGameLoad(`${withObjectParticle(currentGame.title)} 열지 못했어요. 다시 시도해 주세요.`);
  }
}

function disposeGame() {
  clearTimeout(loadTimer);
  loadTimer = 0;
  clearTimeout(toolbarTimer);
  clearTimeout(identityTimer);
  playIdentity.hidden = true;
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
  broadcast();
}

endDialog.addEventListener('close', () => { if (phase === 'play') broadcast(); });

function goHome() {
  disposeGame();
  if (demo) demo = false;
  racers = [];
  renderHome();
  broadcast();
}

function captureHostState() {
  return {
    game: game.id, phase, demo, run, roundKey, resultRows, roundTeam, roundWinnerHeadline, resultsUnavailable, roundAccent,
    racers: racers.map(({ id }) => id),
    players: [...new Set([...markedPlayers(), ...racers])].filter(({ id }) => id > 0)
      .map(({ id, tab, slot, nickname, avatarChoice, defaultAvatar, role, calibration, ready, epoch }) =>
        ({ id, tab, slot, nickname, avatarChoice, defaultAvatar, role, calibration, ready, epoch }))
  };
}

function restoreHostScene(saved) {
  if (!saved || saved.game !== game.id) {
    renderHome();
    return;
  }
  for (const seat of saved.players) {
    const player = makeRoomPlayer(seat.tab, seat.slot, seat);
    prepareCalibration(player, player.calibration);
    const completed = rememberCalibration(game, player.epoch, player.calibration);
    if (completed) savedCalibration.set(player, completed);
  }
  racers = saved.racers.map((id) => players.get(id)).filter(Boolean);
  refresh();
  if (saved.phase === 'lobby') {
    changeScene('lobby');
    renderLobby();
  } else if (saved.phase === 'results') {
    ({ resultRows, roundKey, resultsUnavailable, roundAccent } = saved);
    roundTeam = saved.roundTeam ?? null;
    roundWinnerHeadline = saved.roundWinnerHeadline ?? null;
    resultsShownAt = performance.now() - 4000;
    changeScene('results');
    renderResults();
  } else if (!saved.demo && ['calibrate', 'countdown', 'play'].includes(saved.phase)) {
    if (saved.phase === 'play') run++;
    recoveringRound = { phase: saved.phase, until: performance.now() + 3000 };
    changeScene('calibrate');
    renderCalibration();
    setTimeout(maybeStart, 3000);
  } else {
    renderHome();
    if (saved.demo) startPlay(true);
  }
}

const podiumStepMs = 430;

async function showResults(rows, options) {
  changeScene('results');
  resultsShownAt = performance.now();
  disposeGame();
  ({ rows: resultRows, team: roundTeam, winnerHeadline: roundWinnerHeadline } = finishRound(racers, rows, game.score.better, options));
  const winners = roundWinners(resultRows);
  const winner = winners.length ? players.get(winners[0].playerId) : null;
  const leader = !roundTeam && resultRows.find(({ score }) => Number.isFinite(score));
  roundAccent = winner?.color ?? null;
  history = addRoomRound(room, {
    game: game.title, gameId: game.id, variant: variant(),
    winner: winners.map((row) => players.get(row.playerId).name).join(' · '),
    winnerKey: winners.length === 1 ? winner.tab : null,
    holder: leader ? players.get(leader.playerId).name : '',
    scoreValue: leader?.score ?? null,
    score: leader ? scoreText(leader.score, game.score) : roundTeam?.score != null ? scoreText(roundTeam.score, game.score) : '',
    ...(roundTeam ? { team: roundTeam } : {}),
    ...(roundWinnerHeadline ? { winnerHeadline: roundWinnerHeadline } : {})
  });
  if (winner) {
    const winningRun = run;
    setTimeout(() => { if (phase === 'results' && run === winningRun) shellCue(audio, 'win'); }, (resultRows.length - 1) * podiumStepMs);
  }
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
  const list = element('ol', 'result-list podium-list');
  const age = performance.now() - resultsShownAt;
  const winners = roundWinners(resultRows);
  const solo = resultRows.length === 1 ? resultRows[0] : null;
  const soloScore = !roundTeam ? soloScoredResult(solo, game.score) : null;
  const par = game.score.unit === 'par';
  const revealEnd = winners.length ? (resultRows.length - 1) * podiumStepMs : 0;
  list.toggleAttribute('data-competitive', winners.length > 0);
  list.dataset.count = resultRows.length;
  for (const [index, row] of resultRows.entries()) {
    const player = players.get(row.playerId);
    const item = element('li', 'panel podium-card');
    item.style.setProperty('--player-color', player.color);
    item.style.setProperty('--reveal-delay', Math.max(0, revealEnd - index * podiumStepMs) - age + 'ms');
    item.dataset.order = String(index + 1);
    if (index === resultRows.length - 1) item.dataset.firstReveal = '';
    if (row.competitive && row.rank) item.dataset.rank = String(row.rank);
    if (row.competitive && row.rank === 1) item.dataset.winner = '';
    const detail = element('div', 'muted podium-detail');
    const partial = !roundTeam ? partialResult(row) : null;
    const recap = partial && row.place ? partial.recap : row.recap;
    if (recap) {
      const [highlight, ...rest] = recap.split(' · ');
      detail.append(element('strong', 'podium-recap', highlight));
      if (rest.length) detail.append(element('span', 'podium-recap-extra', rest.join(' · ')));
    } else if (!partial && row.detail) detail.append(element('span', '', row.detail));
    let status;
    if (row.status === 'saved') status = 'Torch 기록을 저장했어요';
    else if (row.status === 'guest-saved') status = '비로그인 기록을 저장했어요';
    else if (row.status === 'pending' && !player.user) status = '폰에서 기록을 올릴 수 있어요';
    else if (posting && row.score !== null) status = '저장하는 중이에요…';
    if (status) detail.append(element('span', 'result-save', status));
    const rank = soloScore?.rank ?? (partial && row.place ? partial.headline : rankText(row));
    const score = row.score !== null ? element('strong', 'score', scoreText(row.score, game.score)) : null;
    const tone = parTone(row.score, game.score);
    if (score && tone) score.dataset.parTone = tone;
    const combineStanding = par && rank && score;
    const playerTitle = element('div', 'podium-player');
    playerTitle.append(avatarIcon(player.avatar), element('h2', '', player.name));
    if (rank) {
      const standing = element('strong', 'podium-rank', rank);
      if (row.score === null) standing.prepend(element('small', 'partial-label', '종료 시 순위'));
      if (combineStanding) {
        const combined = element('div', 'podium-par-standing');
        combined.append(standing, element('span', '', ' · '), score);
        item.append(combined);
      } else item.append(standing);
    }
    item.append(playerTitle);
    if (score && !combineStanding) item.append(score);
    if (!score && !partial) item.append(element('strong', 'result-unscored', '기록 없음'));
    if (detail.textContent) item.append(detail);
    list.append(item);
  }
  const champion = winners[0] && players.get(winners[0].playerId);
  const recorded = resultRows.find(({ score }) => score !== null);
  const hasScore = Boolean(recorded);
  const partialRow = !roundTeam && !hasScore ? resultRows.find((row) => partialResult(row)) : null;
  const partial = partialResult(partialRow);
  let headline = hasScore ? '이번 기록을 확인해요' : '이번에는 기록이 없어요';
  if (roundTeam) headline = roundTeam.headline;
  else if (champion) headline = roundWinnerHeadline ?? (winners.length > 1 ? '공동 1위예요!' : champion.name + ' 님이 이겼어요!');
  else if (partial) {
    headline = partial.headline;
    if (resultRows.length > 1 && partialRow.place && resultRows.every(({ place }) => place !== null)) {
      const leaders = resultRows.filter(({ place }) => place === partialRow.place);
      const names = leaders.map(({ playerId }) => players.get(playerId).name).join(' · ');
      headline = `${names} · ${partial.headline}`;
    }
  } else if (soloScore) headline = soloScore.headline;
  else if (par && recorded) headline = scoreStandingText(rankText(recorded), recorded.score, game.score);
  const summary = partialRow?.place ? `${game.title} · 중간 종료` : game.title;
  const hero = gameBanner(game, heading(headline, resultsUnavailable ? serverWaiting : summary));
  hero.classList.add('result-hero');
  if (roundTeam) addTeamVerdict(hero, roundTeam, game);
  if (partial?.recap) hero.querySelector('.game-banner-copy').append(element('p', 'finish-recap', partial.recap));
  if (solo && !partial) {
    const copy = hero.querySelector('.game-banner-copy');
    const recap = solo.recap || solo.detail.replace(/^[1-9][0-9]?위\s*·\s*/, '');
    if (recap) copy.append(element('p', 'finish-recap', recap));
  }
  if (champion) {
    hero.style.setProperty('--player-color', champion.color);
    hero.dataset.winner = '';
    hero.style.setProperty('--reveal-delay', (revealEnd - age) + 'ms');
    hero.querySelector('h1').prepend(pixelIcon('trophy'));
    const particles = element('div', 'result-confetti');
    particles.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 44; i++) {
      const piece = element('i');
      piece.style.cssText = '--x:' + ((i * 43) % 100) + '%;--i:' + i
        + ';--drift:' + (((i * 67) % 151) - 75) + 'px;--piece:' + playerColors[i % 4];
      particles.append(piece);
    }
    if (age < revealEnd + 2200) hero.append(particles);
  }
  const actions = element('div', 'actions result-actions');
  actions.append(button('한 번 더', () => replay(), 'primary'), button('대기실로', openLobby), button('홈으로', goHome),
    recordsButton((opener) => records.show(game, room, variant(), opener)));
  content.replaceChildren(hero, list, actions, historyCard());
  if (resultRows.some(({ status }) => status === 'guest-saved' || status === 'pending')) {
    content.append(element('p', 'muted guest-record-notice', guestRecordNotice));
  }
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
    if (phase === 'play' && !demo) {
      if (loadTimer) cancelGameLoad();
      else if (Object.hasOwn(playTools.dataset, 'idle')) revealToolbar();
      else askToEnd();
    }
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
restoreHostScene(recovered);
refreshPlayers();
