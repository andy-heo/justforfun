export const nameOf = p => p.displayName || p.name || 'P' + (p.slot ?? 1);
export function chips(parent, entries) {
  return entries.map(({ p, actor, height = 2.12 }) => {
    const node = document.createElement('div');
    node.className = 'party-nameplate';
    node.style.setProperty('--slot', p.color);
    const name = document.createElement('b');
    name.textContent = nameOf(p);
    const value = document.createElement('span');
    node.append(name, value);
    parent.append(node);
    return { node, value, actor, height };
  });
}

let point, clip;

export function projectChips(items, camera, visible = true) {
  camera.updateMatrixWorld();
  for (const { actor, node, height } of items) {
    if (!actor || !visible || !actor.root.visible) { node.hidden = true; continue; }
    point ??= actor.root.position.clone();
    clip ??= point.clone();
    actor.root.getWorldPosition(point);
    point.y += height;
    clip.copy(point).project(camera);
    node.hidden = Math.abs(clip.x) > .99 || Math.abs(clip.y) > .94 || clip.z > 1 || clip.z < -1;
    node.style.left = (clip.x * 50 + 50) + '%';
    node.style.top = (50 - clip.y * 50) + '%';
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
