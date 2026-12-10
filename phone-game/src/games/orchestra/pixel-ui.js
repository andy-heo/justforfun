import { avatarIcon } from '../../platform/player-avatar.js';
import { element } from '../../platform/ui.js';
import { drawIcon } from './stage.js';
import '../../platform/pixel.css';
import './orchestra.css';

export function setText(node, value) {
  const text = String(value);
  if (node.textContent !== text) node.textContent = text;
}

export function playerBadge(color, text, avatar) {
  const marker = element('span', 'pixel-badge pixel-player');
  if (avatar) marker.append(avatarIcon(avatar));
  marker.append(element('span', 'orch-marker-name', text));
  marker.style.setProperty('--player-color', color);
  return marker;
}

export function displayValue(label, className = '') {
  const group = element('div', 'orch-value ' + className);
  const value = element('strong');
  const caption = element('span', '', label);
  group.append(value, caption);
  return { group, value, caption };
}

export function meter(label) {
  const bar = element('progress', 'pixel-meter');
  bar.max = 1;
  bar.value = 0;
  bar.setAttribute('aria-label', label);
  return bar;
}

export function instrumentIcon(instrument, color, size) {
  const canvas = document.createElement('canvas');
  const ratio = Math.min(devicePixelRatio || 1, 2);
  canvas.width = canvas.height = Math.round(size * ratio);
  canvas.style.width = canvas.style.height = size + 'px';
  canvas.setAttribute('aria-hidden', 'true');
  const g = canvas.getContext('2d');
  g.scale(ratio, ratio);
  drawIcon(g, instrument, size / 2, size / 2, size * .92, color);
  return canvas;
}

export function countdown() {
  const badge = element('strong', 'pixel-badge orch-count');
  badge.hidden = true;
  return {
    badge,
    update(count, step = 0) {
      badge.hidden = count === null;
      if (count !== null) {
        setText(badge, count);
        badge.dataset.step = Math.min(3, Math.floor(step * 4));
      }
    }
  };
}

const FEEDBACK = { perfect: '완벽!', good: '좋아요', miss: '놓쳤어요', offbeat: '박자를 맞춰요' };
export function feedback() {
  const toast = element('span', 'pixel-toast orch-feedback');
  toast.hidden = true;
  return {
    toast,
    update(grade) {
      toast.hidden = !grade;
      if (grade) {
        toast.dataset.tone = grade === 'miss' || grade === 'offbeat' ? 'warning' : 'good';
        setText(toast, FEEDBACK[grade]);
      }
    }
  };
}
