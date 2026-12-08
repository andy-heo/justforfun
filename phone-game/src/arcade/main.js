import { HostLink } from '../shared/link.js';
import { PadInput } from '../shared/input.js';
import { hostRoom, roomQr } from '../shared/room.js';
import { coverFor, defaultOptions, games, importGame, previewFor, scoreText } from '../platform/catalog.js';
import { poseText, stepText } from '../platform/calibration.js';
import { guide, updateGuide } from '../platform/guide.js';
import { cleanNickname, playerName } from '../platform/player-name.js';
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
const playTools = document.querySelector('#play-tools');
const account = document.querySelector('#account');
const connection = document.querySelector('#connection');
const strip = document.querySelector('#players');
const room = hostRoom();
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
let playerCount = 0;
const choices = new Map(games.map((game) => [game.id, defaultOptions(game)]));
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
let lobbyMessage = '';

const options = () => choices.get(game.id);
const connected = () => [...players.values()].filter((player) => player.connected).sort((a, b) => a.slot - b.slot);
const selected = () => connected().slice(0, game.players[1]);
const finiteOrientation = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const playerData = ({ id, slot, color, name, role, calibration }) => ({ id, slot, color, name, role, calibration });
const pose = () => game.pose;
const variant = () => game.variant?.(options()) ?? 'default';

function unlockAudio() {
  if (!audio && window.AudioContext) audio = new AudioContext();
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
      id, tab, slot: wireId, wireId, connected: false, user: null, nickname: '', role: null, calibration: [],
      get color() { return playerColors[this.slot - 1]; },
      get name() { return playerName(this.nickname, this.user, this.slot); },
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
  player.connected = true;
  route.player = player;
  return player;
}

function disconnectPlayer(player) {
  player.connected = false;
  player.input.disconnect();
}

function snapshot(player) {
  const active = phase === 'lobby' ? selected().includes(player) : racers.includes(player);
  const scene = {
    t: 'scene', phase: demo ? 'demo' : phase, run, game: game.id, variant: variant(), options: options(), player: playerData(player), active,
    roster: connected().map(playerData), lobbyMessage
  };
  if (phase === 'calibrate' && active) scene.step = player.step;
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

function fillRoles() {
  if (!game.roles?.length) return;
  const active = selected();
  const filled = new Map();
  for (const player of active) {
    const role = game.roles.find(({ id }) => id === player.role);
    const used = filled.get(player.role) ?? 0;
    if (role && used < (role.limit ?? Infinity)) filled.set(player.role, used + 1);
    else player.role = null;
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

function refreshPlayers() {
  const list = connected();
  strip.replaceChildren(...list.map((player) => chip(player)));
  if (!list.length) strip.append(element('span', 'muted', '폰을 연결해 주세요'));
}

function refresh() {
  refreshPlayers();
  if (phase === 'lobby') renderLobby();
  if (phase === 'calibrate') renderCalibration();
  if (phase === 'results') renderResults();
}

const link = new HostLink(room, {
  status({ relay, fatal }) {
    connection.textContent = fatal === 'replaced' ? '다른 창에서 같은 방을 열었어요.'
      : relay ? `방 ${room} · 연결할 수 있어요` : '다시 연결하는 중이에요…';
    if (relay) broadcast();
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
    if (row) {
      row.status = message.status;
      broadcast();
    }
  },
  state(id, message) {
    routes.get(id)?.player?.input.accept(message);
  },
  event(id, event) {
    if (!event || typeof event !== 'object') return;
    if (event.type === 'ready') {
      const known = tabs.get(event.tab);
      const wasConnected = known?.connected;
      const player = bindPlayer(id, event.tab);
      if (!player) return;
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
      if (event.type === 'browse' && [-1, 1].includes(event.direction)) browse(event.direction);
      if (event.type === 'select') openLobby();
    }
    if (phase === 'lobby') lobbyAction(player, event);
    if (phase === 'calibrate') {
      if (event.type === 'back') backToLobby();
      else if (racers.includes(player)) calibrationAction(player, event);
    }
    if (phase === 'play' && event.type === 'game' && racers.includes(player)) {
      if (!gameInstance && !gameListeners.size && earlyPadEvents.length < 64) earlyPadEvents.push([player, event.event]);
      for (const callback of gameListeners) callback(player, event.event);
    }
    if (phase === 'results' && event.type === 'home') goHome();
    if (phase === 'results' && event.type === 'replay') openLobby();
  }
});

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
  details.append(element('span', 'muted', '폰으로 QR을 찍어요'), element('strong', 'room-code', room), element('span', 'join-url muted', url.host));
  card.append(qrBox, details);
  return card;
}

function sensorTestLink() {
  const link = element('a', 'panel sensor-test');
  link.href = labAddress;
  const icon = element('span', 'sensor-icon');
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = '<svg viewBox="0 0 32 32" fill="none"><rect x="10" y="4" width="12" height="24" rx="3"/><path d="M14 24h4M4 11a8 8 0 0 0 0 10m24-10a8 8 0 0 1 0 10"/></svg>';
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
  if (next !== 'play') endDialog.close();
  phase = next;
  shell.hidden = next === 'play';
  stage.hidden = next !== 'play';
  playTools.hidden = next !== 'play';
  content.dataset.scene = next;
  content.classList.remove('scene-in');
  void content.offsetWidth;
  content.classList.add('scene-in');
}

function selectGame(next) {
  if (phase !== 'home' || next === game) return;
  game = next;
  updateCards();
  updateBoard();
  broadcast();
}

let cards = [];
let board;
function updateCards() {
  for (const { game: entry, card, video, cover } of cards) {
    const current = entry === game;
    card.setAttribute('aria-pressed', String(current));
    if (!video) continue;
    if (current && (card.matches(':focus-visible') || card.matches(':hover'))) {
      video.play().then(() => {
        if (entry === game && (card.matches(':focus-visible') || card.matches(':hover'))) {
          video.hidden = false;
          cover.hidden = true;
        }
      }).catch(() => {});
    } else {
      video.pause();
      video.currentTime = 0;
      video.hidden = true;
      cover.hidden = false;
    }
  }
}

function browse(direction) {
  const index = (games.indexOf(game) + direction + games.length) % games.length;
  selectGame(games[index]);
  cards[index]?.card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

async function updateBoard() {
  const request = ++boardRequest;
  const title = element('h2', '', '아카데미 순위');
  board.replaceChildren(title, element('p', 'muted', '기록을 불러오는 중이에요…'));
  const parameters = new URLSearchParams({ game: game.id, variant: variant(), room });
  const data = await json('/api/leaderboard?' + parameters);
  if (request !== boardRequest || phase !== 'home') return;
  board.replaceChildren(title);
  if (!data?.entries) {
    board.append(element('p', 'muted', serverWaiting));
    return;
  }
  if (data.academy?.name) board.append(element('p', 'muted', data.academy.name));
  if (!data.entries.length) board.append(element('p', 'muted', '아직 남긴 기록이 없어요.'));
  const list = element('ol', 'board-list');
  for (const item of data.entries) {
    const row = element('li', item.me ? 'me' : '');
    row.append(element('span', 'board-rank', item.rank), element('span', '', item.name), element('strong', '', scoreText(item.score, game.score.unit)));
    list.append(row);
  }
  board.append(list);
}

function renderHome() {
  changeScene('home');
  const layout = element('div', 'home-layout');
  const main = element('section', 'main-column');
  main.append(heading('함께 할 게임을 골라요', '폰을 연결하면 누구나 게임을 고를 수 있어요.'));
  const grid = element('div', 'cards');
  cards = games.map((entry) => {
    const card = button('', () => { selectGame(entry); openLobby(); }, 'game-card');
    card.setAttribute('aria-label', entry.title);
    const media = element('div', 'card-media');
    const cover = element('img', 'card-cover');
    cover.src = coverFor(entry.id);
    cover.alt = '';
    media.append(cover);
    let video;
    if (previewFor(entry.id)) {
      video = element('video', 'card-cover');
      Object.assign(video, { src: previewFor(entry.id), muted: true, loop: true, playsInline: true, preload: 'none', hidden: true });
      media.append(video);
    }
    const copy = element('div', 'card-copy');
    const count = entry.players[0] === entry.players[1] ? entry.players[0] : entry.players.join('–');
    copy.append(element('strong', '', entry.title), element('span', 'chip', `${count}명`), element('span', 'muted card-blurb', entry.blurb));
    card.append(media, copy);
    for (const type of ['pointerenter', 'focus']) card.addEventListener(type, () => { selectGame(entry); updateCards(); });
    for (const type of ['pointerleave', 'blur']) card.addEventListener(type, updateCards);
    grid.append(card);
    return { game: entry, card, cover, video };
  });
  const actions = element('div', 'actions');
  actions.append(button('대기실 열기', openLobby, 'primary'), button('게임 시연 보기', () => startPlay(true)));
  main.append(grid, actions);
  if (loadError) main.append(element('p', 'muted', loadError));
  const rail = element('aside', 'rail');
  board = element('section', 'panel board');
  rail.append(joinCard(), sensorTestLink(), board);
  layout.append(main, rail);
  content.replaceChildren(layout);
  updateCards();
  updateBoard();
}

function openLobby() {
  if (phase !== 'home' && phase !== 'results') return;
  run++;
  lobbyMessage = '';
  for (const player of players.values()) player.role = null;
  racers = [];
  fillRoles();
  changeScene('lobby');
  renderLobby();
  broadcast();
}

function setOption(id, value) {
  if (!game.options.some((item) => item.id === id && item.choices.some((choice) => choice.id === value))) return;
  options()[id] = value;
  const select = content.querySelector(`[data-option="${CSS.escape(id)}"]`);
  if (select) select.value = value;
  broadcast();
}

function lobbyAction(player, event) {
  lobbyMessage = '';
  if (event.type === 'slot' && Number.isInteger(event.slot) && event.slot >= 1 && event.slot <= 4) {
    const other = connected().find((item) => item.slot === event.slot);
    if (other) other.slot = player.slot;
    player.slot = event.slot;
    slots.remember(player.tab, player.slot);
    if (other && other !== player) slots.remember(other.tab, other.slot);
  }
  if (event.type === 'role' && selected().includes(player)) {
    const role = game.roles?.find((item) => item.id === event.role);
    if (role && player.role !== role.id) {
      const occupants = selected().filter((other) => other.role === role.id);
      if (occupants.length < (role.limit ?? Infinity)) player.role = role.id;
      else if (player.role && occupants.length) {
        occupants[0].role = player.role;
        player.role = role.id;
      } else lobbyMessage = `${role.name} 자리가 다 찼어요.`;
    }
  }
  if (event.type === 'option') setOption(event.id, event.value);
  fillRoles();
  refresh();
  broadcast();
}

function renderLobby() {
  const layout = element('div', 'home-layout');
  const main = element('section', 'main-column');
  main.append(heading(game.title, '폰에서 자리를 바꾸고 준비가 되면 게임을 시작해요.'));
  const slots = element('div', 'slot-grid');
  for (const slot of [1, 2, 3, 4]) {
    const player = connected().find((other) => other.slot === slot);
    const card = element('div', 'panel slot');
    card.style.setProperty('--player-color', playerColors[slot - 1]);
    card.append(element('span', 'slot-label', `P${slot}`), element('strong', '', player?.name ?? '빈 자리'));
    const role = game.roles?.find((item) => item.id === player?.role);
    const detail = player ? (selected().includes(player) ? role?.name ?? '참가해요' : '기다리고 있어요') : 'QR로 참여해요';
    card.append(element('span', 'muted', detail));
    slots.append(card);
  }
  main.append(slots);
  if (game.options.length) {
    const settings = element('div', 'panel settings');
    for (const item of game.options) {
      const label = element('label', '', item.name);
      const select = element('select');
      select.dataset.option = item.id;
      for (const choice of item.choices) {
        const choiceNode = element('option', '', choice.name);
        choiceNode.value = choice.id;
        select.append(choiceNode);
      }
      select.value = options()[item.id];
      select.onchange = () => setOption(item.id, select.value);
      label.append(select);
      settings.append(label);
    }
    main.append(settings);
  }
  const actions = element('div', 'actions');
  const start = button('자세 맞추기', beginCalibration, 'primary');
  start.disabled = selected().length < game.players[0] || selected().some((player) => game.roles?.length && !player.role);
  actions.append(start, button('홈으로', goHome));
  main.append(actions);
  if (start.disabled) main.append(element('p', 'muted', `폰이 ${game.players[0]}대 이상 연결되고 역할을 고르면 시작할 수 있어요.`));
  if (lobbyMessage) main.append(element('p', 'muted', lobbyMessage));
  const rail = element('aside', 'rail');
  rail.append(joinCard());
  layout.append(main, rail);
  content.replaceChildren(layout);
}

function beginCalibration() {
  if (phase !== 'lobby' || selected().length < game.players[0]) return;
  racers = selected();
  for (const player of racers) {
    player.calibration = [];
    player.step = 0;
    player.progress = 0;
    player.readyAt = performance.now();
  }
  changeScene('calibrate');
  renderCalibration();
  broadcast();
  maybeStart();
}

function backToLobby() {
  if (phase !== 'calibrate') return;
  run++;
  racers = [];
  fillRoles();
  changeScene('lobby');
  renderLobby();
  broadcast();
}

function calibrationAction(player, event) {
  const step = game.calibration[player.step];
  if (!step || event.step !== player.step) return;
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
  player.progress = 0;
  player.feedback = '';
  player.readyAt = performance.now();
  drawingCalibration?.(player);
  snapshot(player);
  maybeStart();
}

function maybeStart() {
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
    if (entry.step !== player.step || entry.connected !== player.connected) {
      const previous = player.calibration.at(-1);
      const status = complete ? (previous?.skipped ? 'skipped' : 'done') : '';
      const art = guide(pose(), step ?? { kind: 'hold' }, complete ? 1 : player.progress);
      const line = !player.connected ? '다시 연결하는 중이에요' : complete
        ? '준비됐어요' : stepText(step);
      entry.card.replaceChildren(
        chip(player), art, element('h2', '', line),
        element('p', 'muted', complete ? (previous?.skipped ? '건너뛰었어요' : '자세를 맞췄어요') : `${player.step + 1} / ${game.calibration.length}`)
      );
      Object.assign(entry, { step: player.step, connected: player.connected, art, status });
    }
    updateGuide(entry.art, complete ? 1 : player.progress, entry.status || player.feedback);
  };
  racers.forEach(drawingCalibration);
  content.replaceChildren(
    heading('자세를 맞춰요', game.calibration[0]?.kind === 'aim-center' ? poseText.gun : poseText[pose()]),
    grid, button('대기실로 돌아가기', backToLobby, 'back-button')
  );
}

async function startPlay(preview = false) {
  if (!preview && phase !== 'calibrate' || preview && phase !== 'home') return;
  demo = preview;
  if (demo) {
    run++;
    racers = Array.from({ length: game.players[0] }, (_, index) => ({
      id: -(index + 1), slot: index + 1, name: `P${index + 1}`, color: playerColors[index],
      role: game.roles?.[index % game.roles.length]?.id ?? null, calibration: [], input: new PadInput(),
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
  playTools.replaceChildren(button(demo ? '시연 닫기' : '게임 끝내기', demo ? stopPlay : askToEnd));
  if (audio?.state !== 'running') playTools.append(button('소리 켜기', (event) => { unlockAudio(); event.currentTarget.remove(); }));
  broadcast();
  if (!audio && window.AudioContext) audio = new AudioContext();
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
    }
  } catch (error) {
    console.error(error);
    if (phase !== 'play' || run !== starting) return;
    loadError = `${currentGame.title}을 열지 못했어요. 다시 시도해 주세요.`;
    goHome();
  }
}

function disposeGame() {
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
  for (const callback of [...endListeners]) {
    if (phase !== 'play') break;
    callback();
  }
  if (phase === 'play') showResults([]);
}

function askToEnd() {
  if (phase !== 'play' || demo || endDialog.open) return;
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
    if (row && row.status !== 'saved') row.status = entry.status;
  }
  renderResults();
  broadcast();
}

function renderResults() {
  const list = element('ol', 'result-list');
  for (const row of resultRows) {
    const item = element('li', 'panel result-row');
    item.append(
      element('span', 'rank', row.rank ? `${row.rank}위` : '—'),
      chip(players.get(row.playerId)),
      element('span', 'muted', row.detail),
      element('strong', 'score', scoreText(row.score, game.score.unit))
    );
    list.append(item);
  }
  const actions = element('div', 'actions');
  actions.append(button('한 번 더', openLobby, 'primary'), button('홈으로', goHome));
  const summary = resultsUnavailable ? serverWaiting : `${game.title} · ${game.score.label}`;
  content.replaceChildren(heading('결과를 확인해요', summary), list, actions);
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (event.repeat) {
      event.preventDefault();
      return;
    }
    if (endDialog.open) return;
    event.preventDefault();
    if (phase === 'play' && !demo) askToEnd();
    else if (phase === 'calibrate') backToLobby();
    else if (phase !== 'home') goHome();
    return;
  }
  if (phase !== 'home' || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  browse(event.key === 'ArrowRight' ? 1 : -1);
  cards[games.indexOf(game)]?.card.focus();
});

json('/api/me').then((data) => {
  me = data?.user;
  account.replaceChildren(me ? element('span', 'chip', me.name) : loginLink('Torch로 로그인'));
});
refreshPlayers();
renderHome();
