import { avatarIcon } from '../../platform/player-avatar.js';

export const nameOf = p => p.name || 'P' + (p.slot ?? 1);
export function chips(parent, entries) {
  return entries.map(({ p, actor, height = 2.12 }) => {
    const node = document.createElement('div');
    node.className = 'party-nameplate';
    node.style.setProperty('--slot', p.color);
    const name = document.createElement('b');
    if (p.avatar) name.append(avatarIcon(p.avatar));
    const text = document.createElement('span');
    text.className = 'party-tag-name';
    text.textContent = nameOf(p);
    name.append(text);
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

export function anchorHeadChips(items, camera, include = () => true) {
  camera.updateMatrixWorld();
  const stage = items[0]?.node.parentElement;
  if (!stage) return;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  const anchors = [];
  for (const item of items) {
    const { actor, node } = item;
    node.hidden = true;
    if (!actor?.head || !actor.root.visible || !include(item)) continue;
    point ??= actor.root.position.clone();
    actor.head.getWorldPosition(point);
    point.y += .29;
    point.project(camera);
    const x = (point.x + 1) * width / 2;
    const y = (1 - point.y) * height / 2 - 35;
    if (point.z < -1 || point.z > 1 || x < 25 || x > width - 25 || y < 72 || y > height) continue;
    anchors.push({ item, x, y });
  }
  for (const { item, x, y } of anchors) {
    let maxWidth = Math.min(176, 2 * x - 10, 2 * (width-x) - 10);
    for (const other of anchors) {
      if (other.item !== item && Math.abs(other.y-y) < 40) maxWidth = Math.min(maxWidth, Math.abs(other.x-x) - 6);
    }
    if (maxWidth < 28) continue;
    const { node } = item;
    node.classList.add('party-head-tag');
    node.classList.toggle('party-head-tag-small', maxWidth < 103);
    node.style.maxWidth = maxWidth + 'px';
    node.style.left = x + 'px';
    node.style.top = y + 'px';
    node.hidden = false;
  }
}
