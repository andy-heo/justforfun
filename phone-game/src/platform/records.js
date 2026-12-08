import { defaultOptions } from './catalog.js';
import { scoreText, variantChoices } from './record-format.js';
import { pixelIcon } from './brand.js';
import { element, json, loginLink, serverWaiting } from './ui.js';
import './records.css';

const noRecords = '이 게임의 기록이 아직 없어요';
const loginPrompt = '로그인하면 우리 학원 순위를 볼 수 있어요';

export function listBoards(game, room) {
  const query = new URLSearchParams({ game: game.id });
  if (room) query.set('room', room);
  return json('/api/leaderboards?' + query);
}

export function getBoard(game, variant, room) {
  return json('/api/leaderboard?' + new URLSearchParams({ game: game.id, variant, room }));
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

export function recordsHref(game, room, { variant, fromPad, simulated } = {}) {
  const query = new URLSearchParams({ game: game.id, room, from: fromPad ? 'pad' : 'host' });
  if (variant != null) query.set('variant', variant);
  if (simulated) query.set('sim', '1');
  return '/records/?' + query;
}

export function recordsLink(game, room, options) {
  const link = element('a', 'action records-link', '전체 기록 보기');
  link.prepend(pixelIcon('trophy'));
  link.href = recordsHref(game, room, options);
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

export function recordHeading(heading, tag = 'h2') {
  const title = element(tag, 'records-heading', heading);
  title.prepend(pixelIcon('trophy'));
  return title;
}

export function renderBoard(node, data, game, { showLogin = true, limit } = {}) {
  if (!data?.entries) {
    node.replaceChildren(element('p', 'muted', serverWaiting));
    return;
  }
  const children = [];
  if (data.academy?.name) children.push(element('p', 'record-academy muted', data.academy.name));
  if (!data.entries.length && data.academy) children.push(element('p', 'muted', noRecords));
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
      row.append(element('span', 'board-rank', `${entry.rank}위`),
        element('span', 'board-name', entry.me ? `${entry.name} (나)` : entry.name),
        element('strong', '', scoreText(entry.score, game.score)));
      list.append(row);
    }
    children.push(list);
  }
  if (data.viewer === 'guest') {
    const message = element('div', 'record-login');
    message.append(element('p', 'muted', loginPrompt));
    if (showLogin) message.append(loginLink('Torch로 로그인'));
    children.push(message);
  }
  node.replaceChildren(...children);
}

export function resultBoard(game, variant, room, { posting, fromPad, simulated, showLogin } = {}) {
  const panel = element('section', 'panel board record-result');
  const body = element('div', 'record-body', posting ? '기록을 저장하는 중이에요…' : '기록을 불러오는 중이에요…');
  panel.append(recordHeading('학원 순위'), element('p', 'muted', boardLabel(game, variant)), body,
    recordsLink(game, room, { variant, fromPad, simulated }));
  if (!posting) getBoard(game, variant, room).then((data) => {
    if (panel.isConnected) renderBoard(body, data, game, { showLogin, limit: 5 });
  });
  return panel;
}
