import { avatarIcon } from '../../platform/player-avatar.js';

export const nameOf = p => p.name || 'P' + (p.slot ?? 1);
export function chips(parent, entries) {
  return entries.map(({ p, actor, height = 2.12 }) => {
    const node = document.createElement('div');
    node.className = 'party-nameplate';
    node.style.setProperty('--slot', p.color);
    const name = document.createElement('b');
    if (p.avatar) name.append(avatarIcon(p.avatar));
    name.append(nameOf(p));
    const value = document.createElement('span');
    node.append(name, value);
    parent.append(node);
    return { node, value, actor, height };
  });
}

let point, clip;

export function projectChips(items, camera, visible = true, filter = () => true) {
  camera.updateMatrixWorld();
  const placed = [];
  for (const item of items) {
    const { actor, node, height } = item;
    if (!filter(item) || !actor || !visible || !actor.root.visible) { node.hidden = true; continue; }
    point ??= actor.root.position.clone();
    clip ??= point.clone();
    actor.root.getWorldPosition(point);
    point.y += height;
    clip.copy(point).project(camera);
    node.hidden = Math.abs(clip.x) > .99 || Math.abs(clip.y) > .94 || clip.z > 1 || clip.z < -1;
    if (node.hidden) continue;
    const x = Math.min(92, Math.max(8, clip.x * 50 + 50));
    let y = 50 - clip.y * 50;
    while (placed.some(p => Math.abs(p.x - x) < 20 && Math.abs(p.y - y) < 5.5)) y -= 5.7;
    node.hidden = y < 11;
    if (!node.hidden) placed.push({ x, y });
    node.style.left = x + '%';
    node.style.top = y + '%';
  }
}

export function raceStrip(parent, elements) {
  const strip = document.createElement('div');
  strip.className = 'party-progress';
  strip.setAttribute('aria-label', '출발선에서 결승선까지');
  const dots = elements.map(({ color, name }) => {
    const dot = document.createElement('i');
    dot.style.setProperty('--slot', color);
    dot.title = name;
    strip.append(dot);
    return dot;
  });
  parent.append(strip);
  return values => values.forEach((ratio, i) => dots[i].style.left = (5 + 90 * ratio) + '%');
}
