// 컴퓨터 화면의 무대: 네 악기의 다가오는 음표, 연주자별 정확도와 콤보, 합주 게이지를 그려요.

import { createConductor } from './conductor.js';
import { gradient } from './score-ink.js';
import { drumSet, guitar, handbell, pianoKeys } from './instruments.js';

export const W = 1600;
export const H = 900;
const FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif";

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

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

function drawHeader(g, view) {
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#f7f9ff';
  g.font = `900 44px ${FONT}`;
  g.fillText(view.title, 54, 77, 595);
  g.fillStyle = '#aab6d6';
  g.font = `600 22px ${FONT}`;
  g.fillText(view.difficultyName, 52, 112);

  // 합주 게이지: 전구 열두 개
  const bx = 680;
  const by = 76;
  g.textAlign = 'center';
  g.fillStyle = '#c9d4f2';
  g.font = `700 20px ${FONT}`;
  g.fillText('함께 맞추는 정도', bx + 190, by - 30);
  const bulbs = 18;
  for (let i = 0; i < bulbs; i++) {
    const on = view.meter * bulbs > i + .35;
    const color = i < 6 ? '#ff8a6b' : i < 12 ? '#ffd166' : '#7cf5c4';
    g.fillStyle = on ? color : 'rgba(255,255,255,.12)';
    g.shadowColor = color;
    g.shadowBlur = on ? 16 : 0;
    g.beginPath();
    g.arc(bx + 12 + i * 21.4, by + 10, 9, 0, 7);
    g.fill();
  }
  g.shadowBlur = 0;
  g.textAlign = 'left';
  g.fillStyle = '#f7f9ff';
  g.font = `900 56px ${FONT}`;
  g.fillText(view.grade, bx + 420, by + 4);
  g.font = `600 18px ${FONT}`;
  g.fillStyle = '#aab6d6';
  g.fillText('합주 등급', bx + 468, by + 28);

  g.textAlign = 'right';
  g.fillStyle = '#f7f9ff';
  g.font = `800 34px ${FONT}`;
  g.fillText(view.remaining, W - 48, 78);
  // 진행 띠
  g.fillStyle = 'rgba(255,255,255,.12)';
  roundRect(g, 48, 124, W - 96, 6, 3); g.fill();
  g.fillStyle = '#7cf5c4';
  roundRect(g, 48, 124, Math.max(6, (W - 96) * clamp(view.progress)), 6, 3); g.fill();
}

// ── 안내 화면들 ───────────────────────────────────────────
function panel(g, x, y, w, h) {
  g.fillStyle = 'rgba(8,12,28,.9)';
  g.shadowColor = 'rgba(0,0,0,.5)';
  g.shadowBlur = 40;
  roundRect(g, x, y, w, h, 30);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = 'rgba(255,255,255,.14)';
  g.lineWidth = 2;
  roundRect(g, x, y, w, h, 30);
  g.stroke();
}

function drawTune(g, view) {
  const x = 190;
  const y = 250;
  panel(g, x, y, W - 380, 470);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f7f9ff';
  g.font = `900 50px ${FONT}`;
  g.fillText(view.tune.title, W / 2, y + 66);
  g.fillStyle = '#aab6d6';
  g.font = `600 26px ${FONT}`;
  g.fillText(view.tune.hint, W / 2, y + 118);
  const humans = view.parts.filter((part) => part.owner && !part.bot);
  const slotW = (W - 460) / Math.max(1, humans.length);
  humans.forEach((part, i) => {
    const cx = x + 40 + slotW * (i + .5);
    const cy = y + 270;
    const pulse = view.tune.pulse;
    g.strokeStyle = rgba(part.owner.color, .25 + .6 * pulse);
    g.lineWidth = 6;
    g.beginPath(); g.arc(cx, cy, 66 + 22 * (1 - pulse), 0, 7); g.stroke();
    g.fillStyle = rgba(part.owner.color, .2);
    g.beginPath(); g.arc(cx, cy, 62, 0, 7); g.fill();
    drawIcon(g, part.inst.id, cx, cy, 78, part.owner.color);
    g.fillStyle = part.owner.color;
    g.font = `800 26px ${FONT}`;
    g.fillText(part.owner.name, cx, cy + 108);
    g.fillStyle = part.tuneState === 'done' ? '#7cf5c4' : part.tuneState === 'failed' ? '#ffb454' : '#aab6d6';
    g.font = `600 22px ${FONT}`;
    g.fillText(part.tuneText, cx, cy + 142);
  });
}

function drawCount(g, view) {
  if (view.count === null) return;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const k = view.count.k;
  g.globalAlpha = clamp(1 - k * .9);
  g.fillStyle = '#ffe08a';
  g.shadowColor = '#ffb454';
  g.shadowBlur = 40;
  g.font = `900 ${260 - k * 60}px ${FONT}`;
  g.fillText(String(view.count.n), W / 2, 470);
  g.shadowBlur = 0;
  g.globalAlpha = 1;
}

function drawFinale(g, view) {
  g.fillStyle = 'rgba(4,7,18,.72)';
  g.fillRect(-400, -200, W + 800, H + 400);
  const x = 250;
  const y = 130;
  panel(g, x, y, W - 500, 640);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffe08a';
  g.font = `900 56px ${FONT}`;
  g.fillText('멋진 합주였어요!', W / 2, y + 70);
  g.fillStyle = '#f7f9ff';
  g.font = `900 220px ${FONT}`;
  g.shadowColor = '#ffb454';
  g.shadowBlur = 50;
  g.fillText(view.grade, W / 2, y + 250);
  g.shadowBlur = 0;
  g.fillStyle = '#aab6d6';
  g.font = `600 26px ${FONT}`;
  g.fillText(`합주 등급 · 평균 정확도 ${Math.round(view.ensemble * 100)}%`, W / 2, y + 380);
  const humans = view.parts.filter((part) => part.owner);
  const slot = (W - 560) / Math.max(1, humans.length);
  humans.forEach((part, i) => {
    const cx = x + 30 + slot * (i + .5);
    drawIcon(g, part.inst.id, cx, y + 460, 58, part.owner.color);
    g.fillStyle = part.owner.color;
    g.font = `800 24px ${FONT}`;
    g.fillText(part.owner.name, cx, y + 520);
    g.fillStyle = '#f7f9ff';
    g.font = `800 32px ${FONT}`;
    g.fillText(part.score.total(view.difficulty).toLocaleString('ko-KR'), cx, y + 560);
    g.fillStyle = '#aab6d6';
    g.font = `600 19px ${FONT}`;
    g.fillText(`정확도 ${Math.round(part.score.accuracy * 100)}% · 콤보 ${part.score.maxCombo}`, cx, y + 596);
  });
}

function drawGather(g, view) {
  panel(g, 380, 330, W - 760, 240);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f7f9ff';
  g.font = `900 46px ${FONT}`;
  g.fillText(view.message, W / 2, 420);
  g.fillStyle = '#aab6d6';
  g.font = `600 24px ${FONT}`;
  g.fillText(view.hint, W / 2, 490);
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
    drawHeader(g, view);
    conductor(g, view);
    if (view.mode === 'gather') drawGather(g, view);
    if (view.mode === 'tune') drawTune(g, view);
    if (view.mode === 'play') drawCount(g, view);
    if (view.mode === 'finale') drawFinale(g, view);
  }
  return { draw, resize };
}
