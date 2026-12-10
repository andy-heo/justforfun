import { button, element, playerColors } from './ui.js';
import { avatarIcon } from './player-avatar.js';
import './lobby.css';

export function playerMarker(player) {
  const marker = element('span', 'choice-marker');
  if (player.color) marker.style.setProperty('--player-color', player.color);
  if (player.avatar) marker.append(avatarIcon(player.avatar));
  else if (player.slot) marker.append(element('span', 'choice-dot'));
  const seat = player.slot ? `P${player.slot}` : '';
  const name = player.name || seat;
  marker.append(element('span', '', name));
  return marker;
}

export const sameNames = (players, player) => players.filter((other) => other.id !== player.id && other.name === player.name);

export function rosterGrid(players, roles = [], { ownId, onSlot, afterSlot, linkMarker } = {}) {
  const grid = element('div', 'choice-roster');
  for (const slot of [1, 2, 3, 4]) {
    const player = players.find((entry) => entry.slot === slot);
    const own = player?.id === ownId && Boolean(player);
    const box = element('div', 'choice-cell');
    const card = onSlot
      ? button('', () => onSlot(slot), 'choice-seat')
      : element('article', 'choice-seat');
    card.dataset.slot = slot;
    card.style.setProperty('--player-color', playerColors[slot - 1]);
    if (onSlot) {
      card.setAttribute('aria-pressed', String(own));
      card.dataset.lobbyFocus = 'slot-' + slot;
    }
    const title = element('span', 'choice-head');
    if (player?.name !== `P${slot}`) title.append(element('strong', '', `P${slot}`));
    if (own) title.append(element('span', 'choice-tag', '내 자리'));
    const identity = element('span', 'choice-identity');
    identity.append(player ? avatarIcon(player.avatar) : element('span', 'room-avatar', '+'),
      element('strong', 'choice-name', player?.name ?? '빈 자리'));
    card.append(title, identity);
    if (player) {
      const role = roles.find((item) => item.id === player.role);
      const info = element('span', 'choice-info');
      if (role) info.append(element('span', '', role.name));
      const status = element('span', 'choice-state', player.disconnected ? '끊김' : player.active === false ? '대기 중' : player.ready ? '✓ 준비 완료' : '준비 전');
      status.dataset.ready = String(!!player.ready);
      info.append(status);
      card.append(info);
      if (linkMarker) card.append(linkMarker(player));
      if (sameNames(players, player).length) card.append(element('span', 'choice-duplicate', '같은 이름'));
    }
    box.append(card);
    const extra = afterSlot?.(slot);
    if (extra) box.append(extra);
    grid.append(box);
  }
  return grid;
}

export function roleGrid(roles, players, { ownId, onRole, afterRole } = {}) {
  const grid = element('div', 'choice-roles');
  for (const role of roles) {
    const holders = players.filter((player) => player.active !== false && player.role === role.id);
    const own = holders.some((player) => player.id === ownId);
    const box = element('div', 'choice-cell');
    const card = onRole ? button('', () => onRole(role.id), 'choice-role') : element('article', 'choice-role');
    card.dataset.role = role.id;
    card.dataset.full = String(holders.length >= (role.limit ?? Infinity));
    if (onRole) {
      card.setAttribute('aria-pressed', String(own));
      card.dataset.lobbyFocus = 'role-' + role.id;
    }
    const title = element('span', 'choice-head');
    const count = role.limit === undefined ? `${holders.length}명` : `${holders.length}/${role.limit}`;
    title.append(element('strong', '', role.name), element('span', 'choice-count', count));
    card.append(title);
    if (role.roleHint) card.append(element('span', 'choice-role-hint', role.roleHint));
    if (own) card.append(element('span', 'choice-tag', '내 선택'));
    if (holders.length) {
      const people = element('span', 'choice-people');
      people.append(...holders.map(playerMarker));
      card.append(people);
    } else card.append(element('span', 'muted choice-empty', '아직 비어 있어요'));
    box.append(card);
    const extra = afterRole?.(role.id);
    if (extra) box.append(extra);
    grid.append(box);
  }
  return grid;
}

export function activityCard(activity) {
  if (!activity) return null;
  const card = element('div', 'choice-activity');
  card.dataset.outcome = activity.outcome;
  card.setAttribute('role', 'status');
  const labels = {
    conflict: activity.kind === 'slot' ? '이미 쓰고 있는 자리예요' : '선택 인원이 다 찼어요',
    share: '같이 선택했어요',
    swap: '서로 바꿨어요',
    stale: '선택이 바뀌었어요. 다시 골라 주세요.'
  };
  card.append(element('strong', '', activity.label + ' · ' + labels[activity.outcome]));
  const people = element('div', 'choice-participants');
  if (activity.outcome === 'conflict') {
    people.append(element('span', 'muted', '요청'), playerMarker(activity.by));
    const holders = element('div', 'choice-participants');
    holders.append(element('span', 'muted', '현재 선택'), ...activity.others.map(playerMarker));
    card.append(people, holders);
  } else {
    people.append(playerMarker(activity.by), ...activity.others.map(playerMarker));
    card.append(people);
  }
  return card;
}

export function optionGrid(items, values, authors, onOption, changed = []) {
  const grid = element('div', 'choice-options');
  for (const item of items) {
    const row = element('div', 'choice-option');
    if (changed.includes(item.id)) row.dataset.changed = 'true';
    const label = element('strong', 'choice-option-label', item.name);
    const choices = element('div', 'choice-segments');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', item.name);
    for (const entry of item.choices) {
      const option = button(entry.name, () => onOption(item.id, entry.id), 'choice-segment');
      option.dataset.lobbyFocus = 'option-' + item.id + '-' + entry.id;
      option.setAttribute('aria-pressed', String(values[item.id] === entry.id));
      choices.append(option);
    }
    row.append(label, choices);
    const last = authors?.[item.id];
    if (last) {
      const detail = element('div', 'choice-author muted', '마지막 변경');
      detail.append(playerMarker(last.by));
      if (changed.includes(item.id)) detail.setAttribute('role', 'status');
      row.append(detail);
    }
    grid.append(row);
  }
  return grid;
}
