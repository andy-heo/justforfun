// 컴퓨터 화면의 무대: 네 악기의 다가오는 음표, 연주자별 정확도와 콤보, 합주 게이지를 그려요.

import { createConductor } from './conductor.js';
import { gradient } from './score-ink.js';
import { drumSet, guitar, handbell, pianoKeys } from './instruments.js';

export const W = 1600;
export const H = 900;
const rgba = (hex, alpha) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
};
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// ── 배경 ──────────────────────────────────────────────────
function makeSnow() {
  return Array.from({ length: 70 }, (_, i) => ({
    x: (i * 137.5) % W, y: (i * 61.3) % H, r: 1.2 + (i % 4) * .7, speed: 14 + (i % 5) * 7, drift: (i % 7) - 3
  }));
}
const snow = makeSnow();

function drawBackground(g, time, pulse) {
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#291121');
  sky.addColorStop(.55, '#31192d');
  sky.addColorStop(1, '#894631');
  g.fillStyle = sky;
  g.fillRect(-400, -200, W + 800, H + 400);
  // 별
  g.fillStyle = '#fff';
  for (let i = 0; i < 60; i++) {
    const twinkle = .35 + .35 * Math.sin(time * 1.4 + i * 1.7);
    g.globalAlpha = twinkle;
    g.fillRect((i * 211) % W, (i * 97) % 360, 2, 2);
  }
  g.globalAlpha = 1;
  // 먼 언덕과 나무
  g.fillStyle = '#10223f';
  g.beginPath();
  g.moveTo(-400, H);
  g.lineTo(-400, 760);
  for (let x = -400; x <= W + 400; x += 40) g.lineTo(x, 760 - 26 * Math.sin(x / 190) - 14 * Math.sin(x / 71));
  g.lineTo(W + 400, H);
  g.fill();
  for (const [x, s] of [[26, 1], [1560, 1.1], [1500, .8], [90, .7]]) tree(g, x, 884, s, pulse);
  // 눈
  g.fillStyle = 'rgba(255,255,255,.7)';
  for (const flake of snow) {
    const y = (flake.y + time * flake.speed) % (H + 20);
    const x = flake.x + Math.sin(time * .6 + flake.drift) * 14;
    g.globalAlpha = .25 + flake.r * .12;
    g.beginPath();
    g.arc(x, y - 10, flake.r, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
  const spotlight = g.createRadialGradient(W / 2, 415, 90, W / 2, 415, 920);
  spotlight.addColorStop(0, 'rgba(255,195,117,.24)');
  spotlight.addColorStop(1, 'rgba(11,0,10,.55)');
  g.fillStyle = spotlight;
  g.fillRect(-400, -200, W + 800, H + 400);
  for (const side of [0, W]) {
    g.save();
    g.translate(side, 0);
    if (side) g.scale(-1, 1);
    for (let i = 0; i < 6; i++) {
      const x = 18 - i * 17;
      g.fillStyle = gradient(g, x - 40, 0, x + 36, 0, ['#210b19', '#6b2034', '#380b20']);
      g.beginPath();
      g.moveTo(x - 49, -240);
      g.lineTo(x + 66, -240);
      g.bezierCurveTo(x + 40, 70, x + 4, 541, x + 32, 950);
      g.lineTo(x - 80, 950);
      g.bezierCurveTo(x - 48, 620, x - 61, 250, x - 49, -240);
      g.fill();
    }
    g.restore();
  }
  garland(g, time, pulse);
}

function tree(g, x, base, scale, pulse) {
  g.save();
  g.translate(x, base);
  g.scale(scale, scale);
  g.fillStyle = '#0c3b34';
  for (let i = 0; i < 4; i++) {
    const y = -i * 58;
    g.beginPath();
    g.moveTo(-70 + i * 12, y);
    g.lineTo(0, y - 90);
    g.lineTo(70 - i * 12, y);
    g.closePath();
    g.fill();
  }
  g.fillStyle = '#3a2a22';
  g.fillRect(-10, 0, 20, 22);
  for (let i = 0; i < 9; i++) {
    const hue = ['#ffcf5a', '#ff6b6b', '#7cf5c4', '#8fb8ff'][i % 4];
    g.fillStyle = rgba(hue, .5 + .5 * Math.abs(Math.sin(pulse * 2 + i)));
    g.beginPath();
    g.arc(-30 + (i * 17) % 62, -24 - Math.floor(i / 2) * 36 + (i % 2) * 10, 3.4, 0, 7);
    g.fill();
  }
  g.restore();
}

function garland(g, time, pulse) {
  const bulbs = ['#ff6b6b', '#ffcf5a', '#7cf5c4', '#8fb8ff'];
  g.strokeStyle = 'rgba(60,110,90,.9)';
  g.lineWidth = 4;
  g.beginPath();
  for (let x = -20; x <= W + 20; x += 8) {
    const y = 14 + 12 * Math.sin(x / 130 * Math.PI);
    if (x === -20) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  for (let i = 0; i < 34; i++) {
    const x = 20 + i * 48;
    const y = 14 + 12 * Math.sin(x / 130 * Math.PI) + 8;
    const on = .55 + .45 * Math.sin(time * 2.2 + i * .9) * (.6 + .4 * pulse);
    g.fillStyle = rgba(bulbs[i % 4], clamp(on));
    g.shadowColor = bulbs[i % 4];
    g.shadowBlur = 14 * on;
    g.beginPath();
    g.arc(x, y, 6, 0, 7);
    g.fill();
  }
  g.shadowBlur = 0;
}

// ── 악기 그림 ─────────────────────────────────────────────
export function drawIcon(g, id, x, y, size, color) {
  g.save();
  g.translate(x - size * .5, y - size * .5);
  g.scale(size / 100, size / 100);
  if (id === 'piano') pianoKeys(g, 100, 22, 57, [color, color, color, color], [0, 0, 0, 0]);
  else if (id === 'drum') drumSet(g, 100, 2, 45, 98, [0, 0, 0, 0]);
  else if (id === 'guitar') {
    g.translate(50, 52);
    g.rotate(.43);
    guitar(g, 0, -49, 52, 67, 0, 0);
  } else handbell(g, 50, 0, 100, 0);
  g.restore();
}

export function createStage(canvas, chart) {
  const conductor = createConductor(chart);
  const g = canvas.getContext('2d');
  let scale = 1;
  function resize(width, height) {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    scale = Math.min(canvas.width / W, canvas.height / H);
  }

  function draw(view) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
    drawBackground(g, view.now, view.pulse);
    conductor(g, view);
  }
  return { draw, resize };
}
