import { box, gradient, line } from './score-ink.js';

export const BRASS = ['#61350d', '#d7a448', '#fff0a4', '#bc8229', '#59330c'];
const CHROME = ['#1c2027', '#969c9a', '#eae0c5', '#5f6368', '#16151b'];
const RED = ['#220d18', '#6e2033', '#ad4651', '#5f1a30', '#2b0b16'];

export function ellipse(g, x, y, rx, ry, fill) {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
}

function ring(g, x, y, rx, ry, stroke, width) {
  g.strokeStyle = stroke;
  g.lineWidth = width;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.stroke();
}

function radial(g, x, y, radius, colors) {
  const paint = g.createRadialGradient(x - radius * .24, y - radius * .28, 0, x, y, radius);
  colors.forEach((color, i) => paint.addColorStop(i / (colors.length - 1), color));
  return paint;
}

function stand(g, x, y, height) {
  ellipse(g, x, y + height, height * .53, height * .13, '#100e12');
  const steel = gradient(g, x - 3, 0, x + 4, 0, CHROME);
  g.fillStyle = steel;
  g.fillRect(x - 3, y, 7, height);
  line(g, x, y + height * .57, x - height * .42, y + height, '#938c82', 2.7);
  line(g, x, y + height * .57, x + height * .38, y + height, '#777477', 2.7);
  box(g, x - 7, y + height * .53, 14, 7, 3, steel);
}

function cymbal(g, x, y, rx, ry, tilt, swing, hat = false) {
  stand(g, x, y, rx * .92);
  g.save();
  g.translate(x, y);
  g.rotate(tilt + swing);
  const metal = radial(g, 0, 0, rx, ['#fff4b1', '#d6a355', '#86612e', '#c99c4e']);
  const rim = gradient(g, -rx, -ry, rx, ry, BRASS);
  if (hat) ellipse(g, 0, ry * .16, rx, ry, '#755120');
  ellipse(g, 0, ry * .07, rx, ry, '#36270f');
  ellipse(g, 0, 0, rx, ry, rim);
  ellipse(g, 0, -1, rx * .98, ry * .98, metal);
  for (let i = 2; i < 13; i++) ring(g, 0, -.7, rx * i / 13, ry * i / 13, i % 2 ? '#ffe1a450' : '#583a2552', .75);
  ellipse(g, 0, -ry * .09, rx * .19, ry * .34, rim);
  ellipse(g, 0, -ry * .18, rx * .069, rx * .043, '#322b23');
  ellipse(g, 0, -ry * .21, rx * .042, rx * .027, '#d9bf87');
  g.restore();
}

function shell(g, x, y, rx, ry, depth, flex, snare = false) {
  const chrome = gradient(g, x - rx, 0, x + rx, 0, CHROME);
  const finish = gradient(g, x - rx, 0, x + rx, 0, snare ? CHROME : RED);
  ellipse(g, x + 4, y + depth + ry * .67, rx * 1.04, ry * .61, '#100c12');
  ellipse(g, x, y + depth, rx, ry, chrome);
  g.fillStyle = finish;
  g.fillRect(x - rx, y, 2 * rx, depth);
  ellipse(g, x, y + depth * .87, rx, ry, finish);
  for (let i = -2; i <= 2; i++) {
    const dx = rx * i / 2.4;
    const edge = Math.sqrt(1 - (dx / rx) ** 2) * ry;
    line(g, x + dx, y + edge * .78, x + dx * .94, y + depth + edge * .9, '#251d23', 3.5);
    line(g, x + dx, y + edge, x + dx * .94, y + depth + edge * .78, '#dfcfb2', 1.4);
    box(g, x + dx - 2.5, y + edge + depth * .35, 5, depth * .42, 2, chrome);
  }
  ellipse(g, x, y, rx, ry, chrome);
  ellipse(g, x, y - flex * ry * .045, rx * .94, ry * (.89 - flex * .14),
    radial(g, x, y - ry * .25, rx, ['#f1e9d8', '#bfbaa9', '#a09785']));
  ring(g, x, y, rx * .88, ry * .81, '#756f6159', 1);
  if (flex > .05) ring(g, x, y, rx * (.20 + .63 * (1 - flex)), ry * (.20 + .63 * (1 - flex)), '#88645968', 1.5);
}

function kick(g, x, y, rx, ry, flex) {
  const rim = gradient(g, x - rx, y - ry, x + rx, y + ry, CHROME);
  ellipse(g, x, y - ry * .18, rx * 1.04, ry, gradient(g, x - rx, 0, x + rx, 0, RED));
  line(g, x - rx * .74, y + ry * .45, x - rx * 1.02, y + ry * 1.07, '#8b8178', 4);
  line(g, x + rx * .74, y + ry * .45, x + rx * 1.02, y + ry * 1.07, '#8b8178', 4);
  ellipse(g, x, y, rx, ry, rim);
  ellipse(g, x, y, rx * .91, ry * .86, radial(g, x, y, rx, ['#504447', '#29232c', '#141118']));
  ring(g, x, y, rx * .83, ry * .77, '#d8be8c50', 1);
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5;
    ellipse(g, x + Math.cos(angle) * rx * .94, y + Math.sin(angle) * ry * .9, rx * .047, rx * .027, '#eed8ae');
  }
  const hy = y + ry * (.29 - flex * .12);
  box(g, x - rx * .17, y + ry * .8, rx * .34, ry * .51, 5, rim);
  line(g, x, y + ry * .95, x, hy, '#cdd0c7', 2.5);
  ellipse(g, x, hy, rx * .10, rx * .07, '#b7ad92');
}

export function drumSet(g, width, top, split, bottom, hits, crash = 0) {
  const height = Math.max(1, bottom - top);
  const upper = Math.max(1, split - top);
  const lower = Math.max(1, bottom - split);
  const size = Math.min(width * .228, upper * .54);
  const hat = { x: width * .24, y: top + upper * .58, rx: size * .86, ry: size * .48 };
  const snare = { x: width * .74, y: top + upper * .63, rx: size * .86, ry: size * .49 };
  const bass = { x: width * .25, y: split + lower * .46, rx: size * .87, ry: size * .64 };
  const tom = { x: width * .75, y: split + lower * .46, rx: size * .88, ry: size * .50 };
  const wobble = (hit) => Math.sin((1 - hit) * 27) * .2 * hit;

  ellipse(g, width * .5, top + height * .60, width * .49, height * .39,
    radial(g, width * .54, top + height * .63, width * .50, ['#60393b', '#381f30', '#1e1521']));
  cymbal(g, width * .25, top + upper * .16, size * .72, size * .30, -.20, wobble(crash));
  cymbal(g, width * .76, top + upper * .16, size * .80, size * .29, .20, wobble(hits[1]) * .16);
  stand(g, snare.x, snare.y, size * .87);
  stand(g, tom.x, tom.y, size * .84);
  kick(g, bass.x, bass.y, bass.rx, bass.ry, hits[2]);
  shell(g, width * .47, split + lower * .04, size * .42, size * .24, size * .25, hits[3] * .30);
  shell(g, tom.x, tom.y, tom.rx, tom.ry, size * .44, hits[3]);
  shell(g, snare.x, snare.y, snare.rx, snare.ry, size * .25, hits[1], true);
  cymbal(g, hat.x, hat.y, hat.rx, hat.ry, -.11, wobble(hits[0]), true);
  return [hat, snare, bass, tom];
}

export function pianoKeys(g, width, y, height, colors, active) {
  const lane = width / 4;
  const white = width / 8;
  const seam = Math.max(1, width * .0045);
  box(g, 0, y - 8, width, height + 9, 4, '#1c141f');
  for (let i = 0; i < 8; i++) {
    const hit = active[Math.floor(i / 2)];
    const depth = hit ? 3 : 0;
    const ivory = gradient(g, 0, y, 0, y + height, ['#bcb1a4', '#ece3cf', '#fff5dc', '#e5d5b9']);
    box(g, i * white + seam, y + depth, white - seam * 1.4, height - 6 - depth, 4, '#9b8975');
    box(g, i * white + seam, y + depth, white - seam * 1.4, height - 13 - depth, 4, ivory);
    if (hit) {
      g.globalAlpha = hit * .55;
      box(g, i * white + seam, y + depth, white - seam * 1.4, height - 13 - depth, 4, colors[Math.floor(i / 2)]);
      g.globalAlpha = 1;
    }
  }
  for (const i of [1, 2, 4, 5, 6]) {
    const x = i * white - white * .28;
    box(g, x + 1, y, white * .61, height * .60, 3, '#100b12');
    box(g, x + white * .065, y, white * .47, height * .51, 3,
      gradient(g, x, y, x + white * .55, y + height * .5, ['#534659', '#171419', '#2e2730']));
  }
  g.fillStyle = '#771c30';
  g.fillRect(0, y - 7, width, 6);
  colors.forEach((color, i) => box(g, (i + .5) * lane - lane * .27, y + height - 21, lane * .54, 4, 2, color));
}

export function guitar(g, x, top, bottom, width, time, wobble) {
  const height = bottom - top;
  const cy = top + height * .69;
  const radius = width * .44;
  const wood = gradient(g, x - width * .5, cy - radius, x + width * .5, cy + radius, ['#4c241c', '#a85830', '#eeb273', '#9b452d', '#522318']);
  const body = (dx, dy) => {
    g.beginPath();
    g.moveTo(x + dx, cy - radius * 1.13 + dy);
    for (const side of [1, -1]) {
      if (side === 1) g.bezierCurveTo(x + radius * .91 + dx, cy - radius * 1.18 + dy, x + radius * .66 + dx, cy - radius * .16 + dy, x + radius * .85 + dx, cy + dy);
      else g.bezierCurveTo(x - radius * 1.23 + dx, cy + radius * 1.06 + dy, x - radius * 1.21 + dx, cy + radius * .31 + dy, x - radius * .85 + dx, cy + dy);
      if (side === 1) g.bezierCurveTo(x + radius * 1.21 + dx, cy + radius * .31 + dy, x + radius * 1.23 + dx, cy + radius * 1.06 + dy, x + dx, cy + radius * 1.06 + dy);
      else g.bezierCurveTo(x - radius * .66 + dx, cy - radius * .16 + dy, x - radius * .91 + dx, cy - radius * 1.18 + dy, x + dx, cy - radius * 1.13 + dy);
    }
    g.closePath();
  };
  body(4, 9);
  g.fillStyle = '#30171b'; g.fill();
  body(0, 0);
  g.fillStyle = wood; g.fill();
  g.strokeStyle = '#eac48d'; g.lineWidth = 2.4; g.stroke();
  g.save(); g.clip();
  for (let i = 0; i < 40; i++) {
    const px = x + (i - 19.5) * width / 40;
    g.beginPath(); g.moveTo(px, cy - radius * 1.15);
    g.quadraticCurveTo(px + Math.sin(i * 5) * 8, cy, px - 4, cy + radius * 1.15);
    g.strokeStyle = i % 3 ? '#50281921' : '#ffdc9737'; g.lineWidth = 1; g.stroke();
  }
  g.restore();
  ellipse(g, x, cy, radius * .43, radius * .43, '#6a3527');
  ring(g, x, cy, radius * .39, radius * .39, '#efd7a8', 2.2);
  ellipse(g, x, cy, radius * .33, radius * .33, radial(g, x, cy, radius * .33, ['#281719', '#3b211e', '#130d14']));
  const neck = width * .24;
  box(g, x - neck / 2, top - 3, neck, height * .60, 5,
    gradient(g, x - neck / 2, 0, x + neck / 2, 0, ['#261319', '#5d3027', '#442426', '#24161b']));
  for (let i = 1; i < 12; i++) {
    const y = top + (i / 12) ** .77 * height * .58;
    line(g, x - neck * .49, y + 1.5, x + neck * .49, y + 1.5, '#160e10', 2);
    line(g, x - neck * .49, y, x + neck * .49, y, '#b39c7a', 1.4);
    if ([3, 5, 7, 9].includes(i)) ellipse(g, x, y - 8, 2.5, 2.5, '#dfcfc4');
  }
  const bridgeY = cy + radius * .66;
  box(g, x - neck * .75, bridgeY - 8, neck * 1.5, 16, 5, '#42222a');
  line(g, x - neck * .44, bridgeY, x + neck * .44, bridgeY, '#eddbb0', 2.8);
  for (let s = 0; s < 6; s++) {
    const px = x + (s - 2.5) * neck * .145;
    g.strokeStyle = gradient(g, 0, top, 0, bridgeY, ['#edddad', '#fff2cb', '#a2906e']);
    g.lineWidth = 1 + .2 * (5 - s);
    g.beginPath(); g.moveTo(px, top);
    g.quadraticCurveTo(px + Math.sin(s * .48 + time * 52) * wobble * 13, cy, px, bridgeY);
    g.stroke();
  }
  return { cy, radius };
}

export function handbell(g, x, y, size, angle) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(size / 100, size / 100);
  const brass = gradient(g, -47, 0, 45, 0, BRASS);
  box(g, -7, -8, 14, 46, 7, gradient(g, -7, 0, 8, 0, ['#351825', '#7c2940', '#c8676e', '#42202c']));
  ellipse(g, 0, 28, 14, 6, brass);
  g.fillStyle = brass;
  g.beginPath();
  g.moveTo(-13, 31);
  g.bezierCurveTo(-31, 35, -20, 58, -43, 75);
  g.quadraticCurveTo(-44, 83, 0, 85);
  g.quadraticCurveTo(44, 83, 43, 75);
  g.bezierCurveTo(20, 58, 31, 35, 13, 31);
  g.closePath(); g.fill();
  ellipse(g, 0, 78, 43, 12, brass);
  ellipse(g, 0, 80, 39, 8, gradient(g, 0, 71, 0, 90, ['#271619', '#9b591c', '#e6b55d']));
  line(g, 0, 79, Math.sin(angle * 3) * -13, 91, '#9e702b', 2.8);
  ellipse(g, Math.sin(angle * 3) * -13, 91, 6, 6, radial(g, 0, 91, 6, ['#dfb254', '#af7428', '#6c4214']));
  g.restore();
}
