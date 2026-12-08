// 컴퓨터 화면의 무대: 네 악기의 다가오는 음표, 연주자별 정확도와 콤보, 합주 게이지를 그려요.

export const W = 1600;
export const H = 900;
const FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif";
export const LANE_COLORS = ['#7cf5c4', '#8fb8ff', '#ffb454', '#ff8fa3'];
const DRUM_COLORS = { hat: '#ffe08a', snare: '#ff9d7a', kick: '#8fb8ff', tom: '#c9a0ff' };
const COLUMN = { x: 40, w: 370, gap: 20, y: 132, h: 650 };
const HIGHWAY = { top: 112, line: 405 };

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

function drawBackground(g, time, pulse, colors) {
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0a1330');
  sky.addColorStop(.55, '#14264d');
  sky.addColorStop(1, '#1c3a55');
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
  garland(g, time, pulse, colors);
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

function garland(g, time, pulse, colors) {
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
  g.translate(x, y);
  g.scale(size / 100, size / 100);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  if (id === 'piano') {
    g.fillStyle = '#f6f1e6';
    roundRect(g, -42, -26, 84, 52, 8);
    g.fill();
    g.fillStyle = '#1c2438';
    for (const k of [-24, -8, 16, 32]) {
      if (k === 0) continue;
      roundRect(g, k - 6, -26, 12, 32, 3);
      g.fill();
    }
    g.strokeStyle = 'rgba(28,36,56,.5)';
    g.lineWidth = 2;
    for (const k of [-28, -14, 0, 14, 28]) { g.beginPath(); g.moveTo(k, 6); g.lineTo(k, 26); g.stroke(); }
  } else if (id === 'drum') {
    g.fillStyle = color;
    g.beginPath(); g.ellipse(0, 12, 38, 14, 0, 0, 7); g.fill();
    g.fillRect(-38, -12, 76, 24);
    g.fillStyle = '#f6f1e6';
    g.beginPath(); g.ellipse(0, -12, 38, 14, 0, 0, 7); g.fill();
    g.strokeStyle = '#1c2438'; g.lineWidth = 3;
    for (const k of [-24, -8, 8, 24]) { g.beginPath(); g.moveTo(k, -4); g.lineTo(k * .8, 20); g.stroke(); }
    g.strokeStyle = '#ffe08a'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(-30, -44); g.lineTo(-6, -16); g.moveTo(30, -44); g.lineTo(6, -16); g.stroke();
  } else if (id === 'guitar') {
    g.rotate(-.7);
    g.fillStyle = '#c98a4b';
    g.beginPath(); g.ellipse(0, 18, 26, 22, 0, 0, 7); g.ellipse(0, -8, 19, 17, 0, 0, 7); g.fill();
    g.fillStyle = '#2a1d17';
    g.beginPath(); g.arc(0, 8, 8, 0, 7); g.fill();
    g.fillStyle = '#6b4a2f';
    g.fillRect(-4.5, -62, 9, 58);
    g.fillRect(-8, -72, 16, 14);
    g.strokeStyle = '#f2e7c9'; g.lineWidth = 1.4;
    for (const k of [-2, 0, 2]) { g.beginPath(); g.moveTo(k, -60); g.lineTo(k, 30); g.stroke(); }
  } else {
    g.fillStyle = '#f2c14e';
    g.beginPath();
    g.moveTo(-34, 24);
    g.quadraticCurveTo(-30, -44, 0, -46);
    g.quadraticCurveTo(30, -44, 34, 24);
    g.closePath();
    g.fill();
    g.fillStyle = '#ffe9a6';
    g.beginPath(); g.ellipse(-12, -10, 6, 20, .25, 0, 7); g.fill();
    g.fillStyle = '#d99a2b';
    roundRect(g, -38, 20, 76, 10, 5); g.fill();
    g.fillStyle = '#b4443a';
    g.beginPath(); g.arc(0, 38, 7, 0, 7); g.fill();
    g.strokeStyle = '#d93f45'; g.lineWidth = 5;
    g.beginPath(); g.arc(0, -52, 8, Math.PI, 0); g.stroke();
  }
  g.restore();
}

// ── 한 칸(악기) ───────────────────────────────────────────
function columnX(index) { return COLUMN.x + index * (COLUMN.w + COLUMN.gap); }

function drawColumn(g, part, index, t, view) {
  const x = columnX(index);
  const y = COLUMN.y;
  const accent = part.owner ? part.owner.color : '#7f8cab';
  // 판
  g.save();
  g.shadowColor = rgba(accent, part.computer ? .1 : .35);
  g.shadowBlur = 26;
  g.fillStyle = 'rgba(11,17,36,.78)';
  roundRect(g, x, y, COLUMN.w, COLUMN.h, 26);
  g.fill();
  g.restore();
  g.strokeStyle = rgba(accent, part.computer ? .35 : .85);
  g.lineWidth = 3;
  roundRect(g, x, y, COLUMN.w, COLUMN.h, 26);
  g.stroke();

  // 머리말: 아이콘 + 이름
  g.fillStyle = rgba(accent, .16);
  roundRect(g, x + 14, y + 14, COLUMN.w - 28, 78, 20);
  g.fill();
  drawIcon(g, part.inst.id, x + 58, y + 53, 62, accent);
  g.textBaseline = 'middle';
  g.fillStyle = '#f2f5ff';
  g.font = `800 30px ${FONT}`;
  g.textAlign = 'left';
  g.fillText(part.inst.name, x + 102, y + 38);
  g.font = `600 20px ${FONT}`;
  g.fillStyle = part.computer ? '#9aa6c6' : accent;
  const label = part.sub ? `${part.owner?.name ?? ''} · 컴퓨터가 대신 쳐요` : part.owner ? part.owner.name : '컴퓨터가 연주해요';
  g.fillText(label.length > 16 ? label.slice(0, 15) + '…' : label, x + 102, y + 69);

  // 음표가 내려오는 곳
  const area = { x: x + 20, w: COLUMN.w - 40, top: y + HIGHWAY.top, line: y + HIGHWAY.line };
  g.save();
  roundRect(g, area.x - 6, area.top - 6, area.w + 12, area.line - area.top + 96, 18);
  g.clip();
  g.fillStyle = 'rgba(4,8,22,.55)';
  g.fillRect(area.x - 6, area.top - 6, area.w + 12, area.line - area.top + 96);
  if (part.inst.id === 'piano') drawPiano(g, part, area, t, view);
  if (part.inst.id === 'drum') drawDrum(g, part, area, t, view);
  if (part.inst.id === 'guitar') drawGuitar(g, part, area, t, view);
  if (part.inst.id === 'bell') drawBell(g, part, area, t, view);
  g.restore();

  // 판정 글씨
  const pop = part.pop;
  if (pop && view.now - pop.at < .7) {
    const k = (view.now - pop.at) / .7;
    g.globalAlpha = 1 - k * k;
    g.textAlign = 'center';
    g.font = `900 ${34 - k * 4}px ${FONT}`;
    g.fillStyle = pop.grade === 'perfect' ? '#ffe08a' : pop.grade === 'good' ? '#7cf5c4' : '#ff7b7b';
    g.fillText(pop.grade === 'perfect' ? '완벽!' : pop.grade === 'good' ? '좋아요' : '아쉬워요', x + COLUMN.w / 2, area.line - 70 - k * 30);
    g.globalAlpha = 1;
  }

  // 아래쪽 기록
  const fy = y + HIGHWAY.line + 108;
  g.textAlign = 'center';
  if (part.computer) {
    g.fillStyle = '#9aa6c6';
    g.font = `700 26px ${FONT}`;
    g.fillText('자동 연주', x + COLUMN.w / 2, fy + 40);
    g.font = `500 19px ${FONT}`;
    g.fillStyle = '#6f7b9a';
    g.fillText(part.owner ? '폰이 돌아오면 다시 이어서 쳐요' : '빈 악기는 컴퓨터가 쳐요', x + COLUMN.w / 2, fy + 76);
  } else {
    g.fillStyle = '#f7f9ff';
    g.font = `800 46px ${FONT}`;
    g.fillText(Math.round(part.score.total(view.difficulty)).toLocaleString('ko-KR'), x + COLUMN.w / 2, fy + 28);
    g.font = `600 21px ${FONT}`;
    g.fillStyle = '#aab6d6';
    g.fillText('점', x + COLUMN.w / 2 + 108, fy + 36);
    // 정확도 막대
    const bar = { x: x + 34, y: fy + 66, w: COLUMN.w - 68, h: 12 };
    g.fillStyle = 'rgba(255,255,255,.1)';
    roundRect(g, bar.x, bar.y, bar.w, bar.h, 6); g.fill();
    g.fillStyle = accent;
    roundRect(g, bar.x, bar.y, Math.max(12, bar.w * part.score.accuracy), bar.h, 6); g.fill();
    g.font = `700 22px ${FONT}`;
    g.fillStyle = '#dfe6fb';
    g.textAlign = 'left';
    g.fillText(`정확도 ${Math.round(part.score.accuracy * 100)}%`, bar.x, fy + 104);
    g.textAlign = 'right';
    g.fillStyle = part.score.combo >= 10 ? '#ffe08a' : '#dfe6fb';
    g.fillText(`콤보 ${part.score.combo}`, bar.x + bar.w, fy + 104);
  }
}

function frac(note, t, look) { return (note.t - t) / look; }

function drawLineGlow(g, area) {
  const glow = g.createLinearGradient(0, area.line - 26, 0, area.line + 10);
  glow.addColorStop(0, 'rgba(255,255,255,0)');
  glow.addColorStop(1, 'rgba(255,255,255,.2)');
  g.fillStyle = glow;
  g.fillRect(area.x - 6, area.line - 26, area.w + 12, 36);
  g.fillStyle = 'rgba(255,255,255,.75)';
  g.fillRect(area.x - 6, area.line, area.w + 12, 3);
}

function visible(part, note, t, look) {
  const f = frac(note, t, look);
  if (f > 1.02 || f < -.2) return null;
  const ghost = part.computer || note.auto;
  const state = ghost ? 0 : part.judge.state[note.i];
  if (state === 1) return null;
  return { f, ghost, missed: state === 2 };
}

function drawPiano(g, part, area, t, view) {
  const lanes = 4;
  const laneW = area.w / lanes;
  for (let l = 0; l < lanes; l++) {
    g.fillStyle = rgba(LANE_COLORS[l], l % 2 ? .05 : .09);
    g.fillRect(area.x + l * laneW, area.top - 6, laneW, area.line - area.top + 96);
  }
  const span = area.line - area.top;
  for (const note of part.notes) {
    if (note.bass) continue;
    const v = visible(part, note, t, view.look);
    if (!v) {
      if (note.hold && !note.auto && part.holding?.has(note.i) && t < note.t + note.dur) drawPianoNote(g, part, area, note, laneW, span, { f: 0, ghost: false }, t, view, true);
      continue;
    }
    drawPianoNote(g, part, area, note, laneW, span, v, t, view, false);
  }
  drawLineGlow(g, area);
  for (let l = 0; l < lanes; l++) {
    const flash = part.fx?.[l] ? clamp(1 - (view.now - part.fx[l]) / .3) : 0;
    g.fillStyle = rgba(LANE_COLORS[l], .18 + flash * .6);
    roundRect(g, area.x + l * laneW + 4, area.line + 12, laneW - 8, 64, 12);
    g.fill();
    if (flash > 0) {
      const beam = g.createLinearGradient(0, area.line, 0, area.line - 160);
      beam.addColorStop(0, rgba(LANE_COLORS[l], .55 * flash));
      beam.addColorStop(1, rgba(LANE_COLORS[l], 0));
      g.fillStyle = beam;
      g.fillRect(area.x + l * laneW + 4, area.line - 160, laneW - 8, 160);
    }
  }
}

function drawPianoNote(g, part, area, note, laneW, span, v, t, view, held) {
  const color = LANE_COLORS[note.lane];
  const x = area.x + note.lane * laneW + 6;
  const w = laneW - 12;
  const y = area.line - v.f * span;
  const length = note.hold ? Math.max(30, note.dur / view.look * span) : 0;
  const alpha = v.ghost ? .34 : v.missed ? .22 : 1;
  g.globalAlpha = alpha;
  if (note.hold) {
    g.fillStyle = rgba(v.missed ? '#8892aa' : color, .38);
    roundRect(g, x + 8, y - length, w - 16, length, 10);
    g.fill();
  }
  g.fillStyle = v.missed ? '#8892aa' : color;
  roundRect(g, x, y - 20, w, 24, 9);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.45)';
  roundRect(g, x + 4, y - 18, w - 8, 6, 3);
  g.fill();
  g.globalAlpha = 1;
}

function drawDrum(g, part, area, t, view) {
  const pad = 56;
  const cx = [area.x + area.w * .27, area.x + area.w * .73];
  const cy = [area.top + 112, area.top + 232];
  const ringLook = Math.min(view.look, 1.25);
  const spots = [[0, 0], [1, 0], [0, 1], [1, 1]]; // hat snare / kick tom
  const voices = ['hat', 'snare', 'kick', 'tom'];
  const names = { hat: '하이햇', snare: '스네어', kick: '킥', tom: '탐' };
  const centre = (lane) => [cx[spots[lane][0]], cy[spots[lane][1]]];
  voices.forEach((voice, lane) => {
    const [x, y] = centre(lane);
    const flash = part.fx?.[lane] ? clamp(1 - (view.now - part.fx[lane]) / .3) : 0;
    g.fillStyle = rgba(DRUM_COLORS[voice], .16 + flash * .55);
    g.beginPath(); g.arc(x, y, pad, 0, 7); g.fill();
    g.strokeStyle = rgba(DRUM_COLORS[voice], .9);
    g.lineWidth = 5;
    g.beginPath(); g.arc(x, y, pad, 0, 7); g.stroke();
    g.fillStyle = '#e9efff';
    g.font = `700 20px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(names[voice], x, y + 6);
  });
  for (const note of part.notes) {
    if (note.lane < 0) continue;
    const v = visible(part, note, t, ringLook);
    if (!v || v.f < 0) continue;
    const [x, y] = centre(note.lane);
    const radius = pad + v.f * 95;
    g.globalAlpha = v.ghost ? .3 : Math.min(1, 1.3 - v.f * .5);
    g.strokeStyle = DRUM_COLORS[note.voice];
    g.lineWidth = v.ghost ? 3 : 7;
    g.beginPath(); g.arc(x, y, radius, 0, 7); g.stroke();
  }
  g.globalAlpha = 1;
  g.fillStyle = '#9aa6c6';
  g.font = `600 19px ${FONT}`;
  g.textAlign = 'center';
  g.fillText('링이 패드에 닿을 때 톡!', area.x + area.w / 2, area.line + 60);
}

function drawGuitar(g, part, area, t, view) {
  const stringCount = 6;
  const gap = area.w / (stringCount + 1);
  const span = area.line - area.top;
  const shake = part.fx?.[0] ? clamp(1 - (view.now - part.fx[0]) / .5) : 0;
  for (let s = 0; s < stringCount; s++) {
    const x = area.x + gap * (s + 1);
    g.strokeStyle = `rgba(240,228,196,${.35 + s * .06})`;
    g.lineWidth = 1.5 + (stringCount - s) * .45;
    g.beginPath();
    for (let y = area.top - 6; y <= area.line + 90; y += 6) {
      const wobble = Math.sin(y * .09 + view.now * 40) * 7 * shake * Math.sin((y - area.top) / 280 * Math.PI);
      if (y === area.top - 6) g.moveTo(x + wobble, y);
      else g.lineTo(x + wobble, y);
    }
    g.stroke();
  }
  for (const note of part.notes) {
    const v = visible(part, note, t, view.look);
    if (!v) continue;
    const y = area.line - v.f * span;
    const down = note.dir === 'D';
    const color = down ? '#ffd166' : '#8fe3ff';
    g.globalAlpha = v.ghost ? .3 : v.missed ? .22 : 1;
    g.fillStyle = v.missed ? '#8892aa' : color;
    roundRect(g, area.x + 8, y - 12, area.w - 16, 24, 12);
    g.fill();
    g.fillStyle = '#10182e';
    g.font = `900 20px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(down ? '↓' : '↑', area.x + area.w / 2, y + 1);
  }
  g.globalAlpha = 1;
  drawLineGlow(g, area);
  g.fillStyle = 'rgba(4,8,22,.85)';
  roundRect(g, area.x + 40, area.line + 44, area.w - 80, 32, 16);
  g.fill();
  g.fillStyle = '#c3cce6';
  g.font = `600 19px ${FONT}`;
  g.textAlign = 'center';
  g.fillText('화살표 방향으로 쓸어요', area.x + area.w / 2, area.line + 61);
}

function drawBell(g, part, area, t, view) {
  const cx = area.x + area.w / 2;
  const span = area.line - area.top;
  const swing = part.fx?.[0] ? Math.sin((view.now - part.fx[0]) * 26) * .35 * clamp(1 - (view.now - part.fx[0]) / .6) : 0;
  for (const note of part.notes) {
    const v = visible(part, note, t, view.look);
    if (!v || v.f < 0) continue;
    const y = area.line - v.f * span;
    const r = 26 + (1 - v.f) * 6;
    g.globalAlpha = v.ghost ? .3 : Math.min(1, 1.4 - v.f * .4);
    g.strokeStyle = '#ffe08a';
    g.lineWidth = v.ghost ? 3 : 7;
    g.beginPath(); g.arc(cx, y, r, 0, 7); g.stroke();
    if (!v.ghost) {
      g.fillStyle = rgba('#ffe08a', .25);
      g.beginPath(); g.arc(cx, y, r - 4, 0, 7); g.fill();
    }
  }
  g.globalAlpha = 1;
  drawLineGlow(g, area);
  g.save();
  g.translate(cx, area.line + 8);
  g.rotate(swing);
  drawIcon(g, 'bell', 0, 30, 92, '#f2c14e');
  g.restore();
  g.fillStyle = '#9aa6c6';
  g.font = `600 19px ${FONT}`;
  g.textAlign = 'center';
  g.fillText('고리가 종에 닿을 때 짤랑!', cx, area.line + 86);
}

// ── 위쪽 띠: 곡 이름, 합주 게이지 ───────────────────────────
function drawHeader(g, view) {
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#f7f9ff';
  g.font = `900 44px ${FONT}`;
  g.fillText(view.title, 48, 78);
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

export function createStage(canvas) {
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
    view.parts.forEach((part, i) => drawColumn(g, part, i, view.t, view));
    if (view.mode === 'gather') drawGather(g, view);
    if (view.mode === 'tune') drawTune(g, view);
    if (view.mode === 'play') drawCount(g, view);
    if (view.mode === 'finale') drawFinale(g, view);
  }
  return { draw, resize };
}
