import { games } from '../platform/catalog.js';
import { boardPicker, getBoard, listBoards, recordHeading, renderBoard } from '../platform/records.js';
import { hostHref, padHref } from '../platform/room-navigation.js';
import { button, element } from '../platform/ui.js';
import { isRoomCode, normalizeRoomCode } from '../shared/protocol.js';
import '../shared/room.css';
import '../platform/shell.css';

const query = new URLSearchParams(location.search);
const roomCode = normalizeRoomCode(query.get('room'));
const room = isRoomCode(roomCode) ? roomCode : '';
const fromPad = query.get('from') === 'pad';
const back = document.querySelector('#back');
back.href = fromPad ? padHref('/pad/', room, query.get('sim') === '1') : room ? hostHref('/', room) : '/';
if (fromPad) back.textContent = '컨트롤러로';
if (fromPad || query.get('from') === 'host') {
  back.onclick = (event) => {
    if (history.length !== 1 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.close();
    setTimeout(() => location.assign(back.href), 100);
  };
}
const nav = document.querySelector('.record-game-list');
const dashboard = document.querySelector('.record-dashboard');
let request = 0;
let currentGame = games.find(({ id }) => id === query.get('game')) ?? games[0];

const tabs = games.map((game) => {
  const tab = button(game.title, () => chooseGame(game), 'pixel-button');
  nav.append(tab);
  return tab;
});

function remember(game, variant) {
  query.set('game', game.id);
  if (variant != null) query.set('variant', variant);
  else query.delete('variant');
  history.replaceState(null, '', '?' + query);
}

async function chooseGame(game, preferred) {
  currentGame = game;
  remember(game, preferred);
  tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(games[i] === game)));
  const version = ++request;
  const title = recordHeading(game.title);
  const body = element('div', 'record-body', '기록을 불러오는 중이에요…');
  body.setAttribute('aria-live', 'polite');
  dashboard.replaceChildren(title, body);
  const data = await listBoards(game, room);
  if (version !== request) return;
  if (!data?.boards.length) {
    renderBoard(body, data && { ...data, entries: [] }, game);
    return;
  }
  const variant = data.boards.find((board) => board.variant === preferred)?.variant ?? data.boards[0].variant;
  dashboard.insertBefore(boardPicker(game, data.boards, variant, selectVariant), body);
  selectVariant(variant);

  async function selectVariant(selected) {
    if (game !== currentGame) return;
    const version = ++request;
    remember(game, selected);
    body.textContent = '기록을 불러오는 중이에요…';
    const detail = await getBoard(game, selected, room);
    if (version === request) renderBoard(body, detail, game);
  }
}

chooseGame(currentGame, query.get('variant'));
