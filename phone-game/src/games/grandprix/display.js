import { clamp } from './physics.js';

export function telemetry(car, machine) {
  const speed = Math.max(0, car.speed);
  const drive = speed / machine.speed;
  const gear = Math.min(6, 1 + Math.floor(drive * 5.85));
  const revs = clamp(Math.floor(2 + (drive * 5.85 - (gear - 1)) * 6), 0, 8);
  return { speed: Math.round(Math.abs(car.speed) * 3.6), gear: car.speed < -1 ? 'R' : gear, revs };
}

export const revBar = '<span class="gp-revs pixel-meter" aria-hidden="true">' + '<i></i>'.repeat(8) + '</span>';

export function paintRevs(element, count) {
  if (element.dataset.count === String(count)) return;
  element.dataset.count = count;
  Array.from(element.children).forEach((bulb, i) => bulb.classList.toggle('lit', i < count));
}

export function createMinimap(track) {
  const tokens = getComputedStyle(document.documentElement);
  const color = (name) => tokens.getPropertyValue(`--qa-${name}`).trim();
  const shadow = color('shadow');
  const rival = color('edge');
  const minX = Math.min(...track.x), maxX = Math.max(...track.x);
  const minZ = Math.min(...track.z), maxZ = Math.max(...track.z);
  const scale = Math.min(125 / (maxX - minX), 85 / (maxZ - minZ));
  const midX = (minX + maxX) / 2, midZ = (minZ + maxZ) / 2;
  const toMap = (x, z) => [72 + (x - midX) * scale, 49 + (z - midZ) * scale];
  const outline = new Path2D();
  for (let i = 0; i < track.size; i += 2) {
    const [x, y] = toMap(track.x[i], track.z[i]);
    if (i === 0) outline.moveTo(x, y);
    else outline.lineTo(x, y);
  }
  outline.closePath();
  const background = document.createElement('canvas');
  background.width = 144;
  background.height = 98;
  const brush = background.getContext('2d');
  brush.lineJoin = 'round';
  brush.strokeStyle = shadow;
  brush.lineWidth = 8;
  brush.stroke(outline);
  brush.strokeStyle = color('muted');
  brush.lineWidth = 4;
  brush.stroke(outline);
  brush.fillStyle = color('gold');
  const [lineX, lineY] = toMap(track.x[0], track.z[0]);
  brush.fillRect(lineX - 1.5, lineY - 5, 3, 10);
  return (canvas, entries, focus) => {
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, 144, 98);
    context.drawImage(background, 0, 0);
    const dot = (entry, radius, color) => {
      const [x, y] = toMap(entry.car.x, entry.car.z);
      context.fillStyle = color;
      context.fillRect(Math.round(x - radius), Math.round(y - radius), Math.round(radius * 2), Math.round(radius * 2));
    };
    for (const entry of entries) {
      if (entry !== focus) dot(entry, entry.player ? 3.2 : 2.25, entry.player?.color ?? rival);
    }
    if (focus) {
      dot(focus, 5.2, shadow);
      dot(focus, 3.7, focus.player.color);
    }
  };
}
