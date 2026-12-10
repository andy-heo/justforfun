const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function placeLabel(anchor, size, viewport, offsets, occupied) {
  const halfWidth = size.w / 2 + 7;
  const halfHeight = size.h / 2 + 6;
  let best;
  let least = Infinity;
  for (let i = 0; i < offsets.length; i++) {
    const [dx, dy] = offsets[i];
    const x = clamp(anchor.x + dx, halfWidth, viewport.w - halfWidth);
    const y = clamp(anchor.y + dy, halfHeight + viewport.top, viewport.h - halfHeight - viewport.bottom);
    const box = { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight };
    let cost = i * 24 + Math.abs(x - anchor.x - dx) + Math.abs(y - anchor.y - dy);
    for (const other of occupied) {
      const w = Math.min(box.right, other.right) - Math.max(box.left, other.left);
      const h = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
      if (w > 0 && h > 0) cost += 500 + w * h;
    }
    if (cost < least) {
      best = { x, y, ...box };
      least = cost;
    }
  }
  occupied.push(best);
  return best;
}

export function playerLabelSides(slot) {
  const side = slot <= 2 ? -1 : 1;
  const vertical = slot % 2 ? -1 : 1;
  return [
    [side * 86, vertical * 52], [side * 105, 0], [side * 86, -vertical * 62],
    [0, vertical * 83], [-side * 91, vertical * 61], [0, -vertical * 86],
    [-side * 105, 0], [-side * 91, -vertical * 80],
    [side * 152, 38], [side * 152, -38], [-side * 152, 38], [-side * 152, -38],
    [57, 119], [-57, 119], [57, -119], [-57, -119],
    [side * 220, vertical * 35], [-side * 220, vertical * 35], [0, vertical * 196], [0, -vertical * 196],
    [117, 181], [-117, 181], [117, -181], [-117, -181]
  ];
}

export function targetLabelSides(below) {
  return [
    [0, below], [88, below - 8], [-88, below - 8], [112, 0], [-112, 0],
    [0, -below], [88, -below], [-88, -below], [150, below], [-150, below], [0, below + 64]
  ];
}
