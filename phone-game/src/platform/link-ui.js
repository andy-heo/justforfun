import { element } from './ui.js';
import './link.css';

const labels = {
  good: '좋아요', okay: '보통', poor: '느려요', checking: '측정 중', connecting: '연결 중',
  offline: '끊김', asleep: '화면 꺼짐', sensors: '센서 대기', 'no-host': '컴퓨터 대기', full: '방이 가득 찼어요', replaced: '다른 탭에 연결됨'
};

function icons() {
  const group = element('span', 'link-path-icon');
  group.setAttribute('aria-hidden', 'true');
  group.innerHTML = '<svg viewBox="0 0 16 16" focusable="false"><path class="link-direct-icon" d="M1 5h4v2h6V5h4v6h-4V9H5v2H1z"/><path class="link-relay-icon" d="M2 2h12v4H2zm0 6h12v4H2zm4 6h4v2H6z"/></svg>';
  return group;
}

export function linkBadge(playerId, { compact = false } = {}) {
  const badge = element('span', 'link-badge');
  if (compact) {
    badge.classList.add('link-badge-compact');
    badge.setAttribute('role', 'img');
  }
  if (playerId !== undefined) badge.dataset.linkPlayer = playerId;
  const bars = element('span', 'link-bars');
  bars.setAttribute('aria-hidden', 'true');
  bars.append(element('i'), element('i'), element('i'));
  badge.append(bars, icons(), element('span', 'link-label'));
  return badge;
}

export function linkWarning(state) {
  if (state === 'poor') return labels.poor;
  if (state === 'offline' || state === 'asleep') return labels.offline;
  return '';
}

function since(ms) {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 1) return '1초 미만';
  if (seconds < 60) return `${seconds}초`;
  return `${Math.floor(seconds / 60)}분`;
}

export function linkDetails({ delayMs, rate }) {
  const delay = delayMs == null ? '측정 중' : `약 ${delayMs} ms`;
  const packets = rate == null ? '측정 중' : `${rate}회`;
  return `편도 지연 ${delay} · 초당 수신 ${packets}`;
}

export function renderLinkBadge(badge, quality, { name, duration = false } = {}) {
  const { state, direct, silentMs } = quality;
  const path = direct === true ? '직접' : direct === false ? '중계' : '';
  const status = name ?? labels[state] ?? labels.checking;
  const age = duration && ['offline', 'asleep'].includes(state) && silentMs >= 500 ? ` ${since(silentMs)}` : '';
  const text = [path, status + age].filter(Boolean).join(' · ');
  badge.dataset.state = state;
  badge.dataset.path = direct === true ? 'direct' : direct === false ? 'relay' : '';
  const label = badge.lastElementChild;
  const visible = badge.classList.contains('link-badge-compact') ? linkWarning(state) : text;
  if (label.textContent !== visible) label.textContent = visible;
  if (badge.classList.contains('link-badge-compact') && badge.getAttribute('aria-label') !== status) {
    badge.setAttribute('aria-label', status);
  }
  const detail = name ? text : `${text} · ${linkDetails(quality)}`;
  if (badge.title !== detail) badge.title = detail;
}

export function showLinkNotice(node, key, text, { detail, retrying = false, action } = {}) {
  if ((node.dataset.kind ?? '') === key) return;
  node.dataset.kind = key;
  node.hidden = !key;
  if (!key) return;
  const copy = element('span', 'link-notice-copy');
  copy.append(element('strong', '', text));
  if (detail) copy.append(element('span', '', detail));
  const children = [];
  if (retrying) {
    const spinner = element('span', 'link-spinner');
    spinner.setAttribute('aria-hidden', 'true');
    children.push(spinner);
  }
  children.push(copy);
  if (action) children.push(action);
  node.replaceChildren(...children);
}
