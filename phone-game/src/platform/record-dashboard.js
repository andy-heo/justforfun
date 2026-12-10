import { games } from './catalog.js';
import { boardPicker, getBoard, guestRecordNotice, listBoards, recordHeading, renderBoard } from './records.js';
import { button, element } from './ui.js';
import { countedRoomRoundText, groupRoomRounds, roomHistory } from './room-history.js';

export function recordsDashboard(nav, dashboard, room, { remember, loginPath, roomRounds } = {}) {
  let version = 0;
  let selectedGame;
  const tabs = games.map((game) => button(game.title, () => choose(game), 'pixel-button'));
  nav.replaceChildren(...tabs);

  async function choose(game, preferred) {
    selectedGame = game;
    remember?.(game, preferred);
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(games[i] === game)));
    const request = ++version;
    const title = recordHeading(game.title);
    const body = element('div', 'record-body', '기록을 불러오는 중이에요…');
    body.setAttribute('aria-live', 'polite');
    const roomFirst = element('section', 'room-rounds record-room-first');
    roomFirst.append(element('h2', '', '오늘 우리 방'));
    const recent = groupRoomRounds(roomRounds?.() ?? roomHistory(room), (id) => id === game.id ? game.score : undefined)
      .filter(({ round }) => round.gameId === game.id || round.game === game.title);
    if (!recent.length) roomFirst.append(element('p', 'muted', '이 방에서 플레이하면 여기에 결과가 나와요.'));
    else {
      const list = element('ol', 'room-round-list');
      for (const group of recent.slice(-4).reverse()) {
        list.append(element('li', '', countedRoomRoundText(group)));
      }
      roomFirst.append(list);
    }
    dashboard.replaceChildren(title, roomFirst, element('p', 'muted guest-record-notice', guestRecordNotice), body);
    const data = await listBoards(game, room);
    if (request !== version) return;
    if (!data?.boards.length) {
      renderBoard(body, data && { ...data, entries: [] }, game, { loginReturn: loginPath?.(game, preferred) });
      return;
    }
    const variant = data.boards.find((board) => board.variant === preferred)?.variant ?? data.boards[0].variant;
    dashboard.insertBefore(boardPicker(game, data.boards, variant, selectVariant), body);
    selectVariant(variant);

    async function selectVariant(selected) {
      if (game !== selectedGame) return;
      const request = ++version;
      remember?.(game, selected);
      body.textContent = '기록을 불러오는 중이에요…';
      const detail = await getBoard(game, selected, room);
      if (request === version) renderBoard(body, detail, game, { loginReturn: loginPath?.(game, selected) });
    }
  }

  return { choose, dispose() { version++; } };
}

const bookmark = 'records';
const variantParam = 'recordVariant';
const historyKey = 'questRecordsPopup';

export function recordsPopup({ host = false, roomRounds } = {}) {
  const dialog = element('dialog', 'pixel-ui pixel-panel record-popup');
  dialog.setAttribute('aria-labelledby', 'record-popup-title');
  const surface = element('div', 'record-popup-surface');
  const bar = element('header', 'record-popup-bar');
  const title = recordHeading('게임 기록');
  title.id = 'record-popup-title';
  const closeButton = button('닫기', () => close(), 'pixel-button');
  closeButton.autofocus = true;
  bar.append(title, closeButton);
  const nav = element('nav', 'record-game-list');
  nav.setAttribute('aria-label', '게임 고르기');
  const panel = element('section', 'pixel-panel record-dashboard');
  panel.setAttribute('aria-label', '게임 순위');
  surface.append(bar, nav, panel);
  dialog.append(surface);
  document.body.append(dialog);

  let trigger;
  let dashboard;
  let pressedBackdrop = false;

  function show(game, room, variant, opener) {
    if (dialog.open) return;
    trigger = opener;
    if (!history.state?.[historyKey]) history.pushState({ ...history.state, [historyKey]: true }, '', location.href);
    dashboard = recordsDashboard(nav, panel, room, {
      roomRounds,
      loginPath(current, selection) {
        const url = new URL(location.href);
        url.searchParams.set(bookmark, current.id);
        if (selection != null) url.searchParams.set(variantParam, selection);
        return url.pathname + url.search + url.hash;
      }
    });
    dialog.showModal();
    dashboard.choose(game, variant);
  }

  function close({ back = true, focus = true } = {}) {
    if (!dialog.open) return false;
    dashboard.dispose();
    dialog.close();
    if (back && history.state?.[historyKey]) history.back();
    if (focus) (trigger?.isConnected ? trigger : document.querySelector('.records-link'))?.focus();
    trigger = null;
    return true;
  }

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (!host || !document.fullscreenElement) close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const controls = [...dialog.querySelectorAll('button:not(:disabled), select:not(:disabled), a[href]')];
    const first = controls[0], last = controls.at(-1);
    if ((event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });
  dialog.addEventListener('pointerdown', (event) => { pressedBackdrop = event.target === dialog; });
  dialog.addEventListener('click', (event) => {
    if (pressedBackdrop && event.target === dialog) close();
    pressedBackdrop = false;
  });
  addEventListener('popstate', () => {
    if (!history.state?.[historyKey]) close({ back: false });
    else if (!dialog.open) {
      const state = { ...history.state };
      delete state[historyKey];
      history.replaceState(state, '', location.href);
    }
  });

  function resume(room) {
    const url = new URL(location.href);
    const game = games.find(({ id }) => id === url.searchParams.get(bookmark));
    if (!url.searchParams.has(bookmark)) return;
    const variant = url.searchParams.get(variantParam);
    url.searchParams.delete(bookmark);
    url.searchParams.delete(variantParam);
    const state = { ...history.state };
    delete state[historyKey];
    history.replaceState(state, '', url);
    if (game) show(game, room, variant);
  }

  return { show, close, resume };
}
