import { games } from '../platform/catalog.js';
import { recordsDashboard } from '../platform/record-dashboard.js';
import { hostHref, padHref } from '../platform/room-navigation.js';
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
const nav = document.querySelector('.record-game-list');
const dashboard = document.querySelector('.record-dashboard');
const game = games.find(({ id }) => id === query.get('game')) ?? games[0];
recordsDashboard(nav, dashboard, room, {
  remember(current, variant) {
    query.set('game', current.id);
    if (variant != null) query.set('variant', variant);
    else query.delete('variant');
    history.replaceState(null, '', '?' + query);
  }
}).choose(game, query.get('variant'));
