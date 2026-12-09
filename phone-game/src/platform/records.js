import { defaultOptions } from './catalog.js';
import { scoreText, variantChoices } from './record-format.js';
import { pixelIcon } from './brand.js';
import { button, element, json, loginLink, serverWaiting } from './ui.js';
import './records.css';

const noRecords = '이 게임의 기록이 아직 없어요';
const loginPrompt = '로그인하면 우리 학원 순위를 볼 수 있어요';
export const guestRecordNotice = '로그인 없이 올린 기록은 24시간 뒤에 사라져요. Torch로 로그인하면 계속 남아요.';

export function listBoards(game, room) {
  const query = new URLSearchParams({ game: game.id });
  if (room) query.set('room', room);
  return json('/api/leaderboards?' + query);
}

export function getBoard(game, variant, room) {
  const query = new URLSearchParams({ game: game.id, variant });
  if (room) query.set('room', room);
  return json('/api/leaderboard?' + query);
}

export async function saveGuestRecord(room, input) {
  try {
    const response = await fetch(`/api/rooms/${room}/results/guest`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
    });
    return await response.json();
  } catch { return null; }
}

function remainingTime(expiresAt) {
  const minutes = Math.ceil((expiresAt - Date.now()) / 60_000);
  if (minutes <= 0) return '만료됐어요';
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  const terms = [hours && `${hours}시간`, remainder && `${remainder}분`].filter(Boolean);
  return `${terms.join(' ')} 남았어요`;
}

export function boardLabel(game, variant) {
  return variantChoices(game, defaultOptions(game)).get(variant) ?? '이전 버전 기록';
}

export function boardPicker(game, boards, current, select) {
  const label = element('label', 'record-picker', '기록 종류');
  const field = element('select', 'record-select');
  for (const { variant, count } of boards) {
    const option = element('option', '', `${boardLabel(game, variant)} · ${count}명`);
    option.value = variant;
    field.append(option);
  }
  field.value = current;
  field.onchange = () => select(field.value);
  label.append(field);
  return label;
}

export function recordsButton(show) {
  const control = button('전체 기록 보기', () => show(control), 'action records-link');
  control.setAttribute('aria-haspopup', 'dialog');
  control.prepend(pixelIcon('trophy'));
  return control;
}

export function recordHeading(heading, tag = 'h2') {
  const title = element(tag, 'records-heading', heading);
  title.prepend(pixelIcon('trophy'));
  return title;
}

export function renderBoard(node, data, game, { showLogin = true, limit, loginReturn } = {}) {
  if (!data?.entries) {
    node.replaceChildren(element('p', 'muted', serverWaiting));
    return;
  }
  const children = [];
  children.push(element('p', 'record-academy muted', data.academy?.name ?? '공개 순위 · 비로그인 기록'));
  if (!data.entries.length) children.push(element('p', 'muted', noRecords));
  const mine = data.entries.find((entry) => entry.me);
  if (mine) {
    const summary = element('div', 'pixel-badge record-mine');
    summary.append(element('span', '', '내 최고 기록'), element('strong', '', `${mine.rank}위 · ${scoreText(mine.score, game.score)}`));
    children.push(summary);
  }
  if (data.entries.length) {
    const list = element('ol', 'board-list');
    for (const entry of data.entries.slice(0, limit ?? data.entries.length)) {
      const row = element('li', entry.me ? 'me' : '');
      row.value = entry.rank;
      const player = element('div', 'board-player');
      player.append(element('span', 'board-name', entry.me ? `${entry.name} (나)` : entry.name));
      const status = element('span', 'board-profile');
      status.append(element('span', entry.guest ? 'board-mark guest-mark' : 'board-mark', entry.guest ? '비로그인' : 'Torch'));
      if (entry.guest && Number.isFinite(entry.expiresAt)) {
        const expiry = element('time', '', remainingTime(entry.expiresAt));
        expiry.dateTime = new Date(entry.expiresAt).toISOString();
        status.append(expiry);
      }
      player.append(status);
      row.append(element('span', 'board-rank', `${entry.rank}위`),
        player,
        element('strong', '', scoreText(entry.score, game.score)));
      list.append(row);
    }
    children.push(list);
  }
  if (data.viewer === 'guest') {
    const message = element('div', 'record-login');
    message.append(element('p', 'muted', loginPrompt));
    if (showLogin) message.append(loginLink('Torch로 로그인', loginReturn));
    children.push(message);
  }
  node.replaceChildren(...children);
}

export function resultBoard(game, variant, room, { posting, showLogin, openRecords } = {}) {
  const panel = element('section', 'panel board record-result');
  const body = element('div', 'record-body', posting ? '기록을 저장하는 중이에요…' : '기록을 불러오는 중이에요…');
  panel.append(recordHeading('순위'), element('p', 'muted', boardLabel(game, variant)), body,
    recordsButton((opener) => openRecords(game, room, variant, opener)));
  if (!posting) getBoard(game, variant, room).then((data) => {
    if (panel.isConnected) renderBoard(body, data, game, { showLogin, limit: 5 });
  });
  return panel;
}
